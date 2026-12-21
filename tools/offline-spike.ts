// Measurement script for the "Offline & On the Home Screen" spike (docs/offline-spike-report.md).
// Run it with:  npm run spike:offline
// It builds the hub, serves dist/ from a local stand-in for GitHub Pages, and drives headless
// Chromium through the cycles the pitch asks about:
//   1. first-load bytes + timings, online, fresh profile;
//   2. service worker registration/takeover, then an offline cold start (the airplane-mode
//      stand-in a desktop browser can give: context.setOffline — a real device run is still
//      pending owner measurement, see the report's device matrix);
//   3. an update-then-offline cycle: the hub is rebuilt with changed content, the update must win
//      online, and the shared IndexedDB player record (coins/plays) must survive the offline reload.
// Everything it cannot measure without hardware is printed as "pending owner measurement" with the
// exact steps, so the report never hides a gap. Exit code is non-zero if any automated check fails.
import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in tools/offline-spike.test.ts)
// ---------------------------------------------------------------------------

export function resolveProjectRoot(metaUrl: string = import.meta.url): string {
  return resolve(dirname(fileURLToPath(metaUrl)), '..');
}

export function formatBytes(n: number): string {
  if (n < 1000) return `${n} B`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)} kB`;
  return `${(n / 1_000_000).toFixed(2)} MB`;
}

/** Vite content-hashes bundled assets as name-<hash>.js / .css; public/ files keep their names. */
export const HASHED_ASSET = /-[A-Za-z0-9_-]{8,}\.(?:js|css)$/;

export type DistSummary = {
  totalBytes: number;
  files: { path: string; bytes: number }[];
  hashedAssets: string[];
};

export function summarizeDist(dir: string): DistSummary {
  const files: { path: string; bytes: number }[] = [];
  const walk = (d: string) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) walk(p);
      else files.push({ path: relativeTo(dir, p), bytes: statSync(p).size });
    }
  };
  walk(dir);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return {
    totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
    files,
    hashedAssets: files.filter((f) => HASHED_ASSET.test(f.path)).map((f) => f.path),
  };
}

// node:path relative() is not import-safe under type stripping in every runner, keep a tiny one.
function relativeTo(base: string, p: string): string {
  const b = base.endsWith(sep) ? base : base + sep;
  return p.startsWith(b) ? p.slice(b.length) : p;
}

export type ManifestLike = {
  name?: unknown;
  start_url?: unknown;
  scope?: unknown;
  display?: unknown;
  background_color?: unknown;
  theme_color?: unknown;
  icons?: unknown;
};

/** The install criteria this spike cares about, checked against public/manifest.webmanifest. */
export function manifestProblems(m: ManifestLike): string[] {
  const out: string[] = [];
  if (typeof m.name !== 'string' || m.name.trim().length < 2) out.push('name is missing or too short');
  if (typeof m.start_url !== 'string' || !m.start_url) out.push('start_url is missing');
  if (m.display !== 'standalone' && m.display !== 'fullscreen' && m.display !== 'minimal-ui')
    out.push(`display "${String(m.display)}" should be standalone (or fullscreen) for a game hub`);
  const hex = /^#[0-9a-f]{6}$/i;
  if (typeof m.background_color !== 'string' || !hex.test(m.background_color))
    out.push('background_color should be #rrggbb (the splash screen colour)');
  if (typeof m.theme_color !== 'string' || !hex.test(m.theme_color)) out.push('theme_color should be #rrggbb');
  const icons = Array.isArray(m.icons) ? (m.icons as Record<string, unknown>[]) : [];
  if (!icons.length) out.push('icons are missing');
  const px = (sizes: unknown) => {
    const s = String(sizes ?? '');
    return s === 'any' ? 1024 : parseInt(s, 10) || 0;
  };
  if (!icons.some((i) => px(i.sizes) >= 192)) out.push('need an icon of at least 192px (or sizes "any") to be installable');
  if (!icons.some((i) => String(i.purpose ?? 'any').includes('maskable')))
    out.push('no maskable icon: Android crops installed icons to a circle/squircle');
  if (!icons.some((i) => String(i.type ?? '').includes('png')))
    out.push('no PNG icon: iOS home-screen icons need a raster (SVG is ignored)');
  return out;
}

/** Structural checks on public/sw.js: the strategy the spike chose must actually be in the file. */
export function swProblems(source: string): string[] {
  const out: string[] = [];
  const need: [string, string][] = [
    ['skipWaiting()', 'a new deploy must never wait behind an open tab (option b in the report)'],
    ['clients.claim()', 'the new worker must take control of open tabs on activate'],
    ["addEventListener('fetch'", 'the fetch handler is where the caching strategy lives'],
    ['caches.open', 'the worker needs a Cache Storage to serve from'],
    ['Response.error()', 'an offline miss must fail cleanly, not hang the page'],
    ['networkFirst', 'navigations and games.json/links.json are network-first in the chosen strategy'],
    ['staleWhileRevalidate', 'the chosen strategy is stale-while-revalidate for everything else'],
  ];
  for (const [needle, why] of need) if (!source.includes(needle)) out.push(`sw.js is missing "${needle}": ${why}`);
  if (/precache\.json|manifest-precache|workbox/i.test(source))
    out.push('sw.js references a precache manifest/workbox: this spike chose stale-while-revalidate, not build-hash precache');
  return out;
}

export type Measurement = {
  metric: string;
  value: string;
  measuredOn: string;
  status: 'measured' | 'pending owner measurement';
};

export function renderTable(rows: (string[] | Measurement)[]): string {
  const lines = ['| Metric | Value | Measured on | Status |', '|---|---|---|---|'];
  for (const row of rows) {
    const cells = 'value' in (row as Measurement) && 'metric' in (row as Measurement)
      ? [row.metric, row.value, row.measuredOn, row.status]
      : (row as string[]);
    lines.push(`| ${cells.map((c) => String(c).replace(/\|/g, '\\|')).join(' | ')} |`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// The runner
// ---------------------------------------------------------------------------

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.css': 'text/css; charset=utf-8',
};

/** Serves a directory like a revalidating host: Cache-Control no-cache means every request reaches
 *  the server (GitHub Pages sends ETags, so real browsers revalidate too). That isolates the
 *  service worker's behaviour from the HTTP cache, which is what the spike measures. */
function startServer(getDir: () => string): Promise<{ server: Server; port: number }> {
  return new Promise((resPort, fail) => {
    const server = createServer((req, res) => {
      try {
        const base = getDir();
        const url = new URL(req.url ?? '/', 'http://localhost');
        let pathname = decodeURIComponent(url.pathname);
        if (pathname.endsWith('/')) pathname += 'index.html';
        const file = join(base, pathname);
        if (file !== base && !file.startsWith(base + sep)) {
          res.statusCode = 403;
          res.end('forbidden');
          return;
        }
        const buf = readFileSync(file);
        res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(buf);
      } catch {
        res.statusCode = 404;
        res.end('not found');
      }
    });
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') resPort({ server, port: address.port });
      else fail(new Error('could not bind a port'));
    });
  });
}

/** Seeds the shared player record exactly the way kit/profile.ts stores it, so the update cycle
 *  proves the real record survives (not a test-only shape). */
const SEED_PLAYER = { v: 1, name: '', coins: 42, games: { cat_crates: { plays: 3, last: '2026-12-01T12:00:00.000Z', unlocked: [] } } };

const seedScript = `
  (async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('ara-games', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    await new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(${JSON.stringify(SEED_PLAYER)}, 'player');
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  })()
`;

const readPlayerScript = `
  (async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('ara-games', 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const p = await new Promise((res, rej) => {
      const req = db.transaction('kv').objectStore('kv').get('player');
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    db.close();
    return p;
  })()
`;

type RunResult = { failures: string[]; rows: Measurement[]; notes: string[] };

async function run(root: string): Promise<RunResult> {
  const failures: string[] = [];
  const notes: string[] = [];
  const rows: Measurement[] = [];
  const check = (ok: boolean, label: string) => {
    if (!ok) failures.push(label);
    return ok;
  };

  // Build once; the numbers below are for exactly this dist/.
  const build = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) throw new Error('npm run build failed');
  const dist = join(root, 'dist');
  const summary = summarizeDist(dist);

  // v1 = dist as built; v2 = a copy with changed content (title + one tagline) to simulate a deploy.
  const tmp = mkdtempSync(join(tmpdir(), 'ara-offline-spike-'));
  const dirV1 = join(tmp, 'v1');
  const dirV2 = join(tmp, 'v2');
  cpSync(dist, dirV1, { recursive: true });
  cpSync(dist, dirV2, { recursive: true });
  const indexPath = join(dirV2, 'index.html');
  const html = readFileSync(indexPath, 'utf8');
  if (!html.includes('<title>ARA Games</title>')) throw new Error('v2 spike: index.html title not found, update the spike script');
  writeFileSync(indexPath, html.replace('<title>ARA Games</title>', '<title>ARA Games v2</title>'));
  const gamesPath = join(dirV2, 'games.json');
  const games = JSON.parse(readFileSync(gamesPath, 'utf8')) as { tagline: string }[];
  games[0]!.tagline = 'Spike v2: the update-cycle tagline.';
  writeFileSync(gamesPath, JSON.stringify(games, null, 2));

  let currentDir = dirV1;
  const { server, port } = await startServer(() => currentDir);
  const origin = `http://127.0.0.1:${port}`;

  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const machine = `headless Chromium ${browser.version()} on ${process.platform} ${process.arch} (this machine)`;

  try {
    // --- 1. First load, online, fresh profile -------------------------------
    const page = await context.newPage();
    const bodies: { url: string; bytes: number; sameOrigin: boolean }[] = [];
    page.on('response', (r) => {
      void r
        .body()
        .then((b) => bodies.push({ url: r.url(), bytes: b.length, sameOrigin: new URL(r.url()).origin === origin }))
        .catch(() => {});
    });
    await page.goto(`${origin}/`, { waitUntil: 'load' });
    const timing = (await page.evaluate(`(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource');
      return {
        dcl: nav.domContentLoadedEventEnd,
        load: nav.loadEventEnd,
        wire: nav.transferSize + res.reduce((s, r) => s + (r.transferSize || 0), 0),
      };
    })()`)) as { dcl: number; load: number; wire: number };
    await page.waitForTimeout(800); // let response bodies + SWR stores settle
    const sameOriginBytes = bodies.filter((b) => b.sameOrigin).reduce((s, b) => s + b.bytes, 0);
    const crossOriginBytes = bodies.filter((b) => !b.sameOrigin).reduce((s, b) => s + b.bytes, 0);
    rows.push({ metric: 'First load online: same-origin body bytes', value: formatBytes(sameOriginBytes), measuredOn: machine, status: 'measured' });
    rows.push({ metric: 'First load online: cross-origin body bytes (Google Fonts)', value: crossOriginBytes ? formatBytes(crossOriginBytes) : '0 B (fonts unreachable — page still renders)', measuredOn: machine, status: 'measured' });
    rows.push({ metric: 'First load online: same-origin wire bytes (resource timing)', value: formatBytes(timing.wire), measuredOn: machine, status: 'measured' });
    rows.push({ metric: 'First load online: DOM content loaded / load event', value: `${Math.round(timing.dcl)} ms / ${Math.round(timing.load)} ms`, measuredOn: machine, status: 'measured' });
    rows.push({ metric: 'dist/ total (uncompressed, all files)', value: `${formatBytes(summary.totalBytes)} across ${summary.files.length} files; hashed: ${summary.hashedAssets.join(', ') || 'none'}`, measuredOn: 'this build', status: 'measured' });

    // --- 2. Service worker takeover + offline cold start --------------------
    const registered = await page
      .evaluate(`Promise.race([navigator.serviceWorker.ready.then((r) => !!r.active), new Promise((res) => setTimeout(() => res(false), 5000))])`)
      .catch(() => false);
    check(registered === true, 'service worker did not become active after the first visit');
    await page.reload({ waitUntil: 'load' });
    const controlled = await page.evaluate(`navigator.serviceWorker.controller !== null`);
    check(controlled === true, 'second visit was not controlled by the service worker');
    await page.waitForTimeout(600); // SWR background stores finish

    await page.evaluate(seedScript);
    await page.reload({ waitUntil: 'load' });
    const coinsOnline = (await page.textContent('#player')) ?? '';
    check(coinsOnline.includes('42'), `hub did not show the seeded coins online (got "${coinsOnline}")`);
    await page.waitForTimeout(600);

    await context.setOffline(true);
    const cold = await context.newPage(); // cold start: fresh page, same profile (airplane-mode stand-in)
    const coldStart = Date.now();
    let coldOk = true;
    let coldTitle = '';
    let coldCards = 0;
    let coldCoins = '';
    try {
      await cold.goto(`${origin}/`, { waitUntil: 'load', timeout: 15_000 });
      coldTitle = await cold.title();
      coldCards = await cold.locator('a.card').count();
      coldCoins = (await cold.textContent('#player')) ?? '';
    } catch (err) {
      coldOk = false;
      notes.push(`offline cold start threw: ${String(err)}`);
    }
    const coldMs = Date.now() - coldStart;
    check(coldOk, 'offline cold start could not load the hub at all');
    check(coldOk && coldCards === 6, `offline cold start rendered ${coldCards} cards, expected 6`);
    check(coldOk && coldCoins.includes('42'), `offline cold start lost the coins (got "${coldCoins}")`);
    rows.push({ metric: 'Offline cold start (airplane-mode stand-in, after one online visit)', value: coldOk ? `hub renders: ${coldCards} cards, coins shown; page loaded in ~${coldMs} ms` : 'FAILED — hub did not load', measuredOn: machine, status: 'measured' });
    await cold.close();
    await context.setOffline(false);
    rows.push({ metric: 'Service worker registered + took control', value: registered === true && controlled === true ? 'yes (active after visit 1, controls visit 2)' : 'NO', measuredOn: machine, status: 'measured' });

    // --- 3. Update-then-offline cycle ---------------------------------------
    currentDir = dirV2; // simulate a deploy: new HTML title + new games.json
    await page.goto(`${origin}/`, { waitUntil: 'load' });
    const titleV2 = await page.title();
    const taglineV2 = (await page.locator('a.card').first().locator('p').textContent()) ?? '';
    check(titleV2 === 'ARA Games v2', `after the update, online reload still served "${titleV2}" (expected the v2 title)`);
    check(taglineV2.includes('Spike v2'), `after the update, games.json was stale on the same load (tagline: "${taglineV2}")`);
    await page.waitForTimeout(600);

    await context.setOffline(true);
    const after = await context.newPage();
    let afterOk = true;
    let afterTitle = '';
    let afterCoins = '';
    let playerRecord: { coins: number; games: Record<string, { plays: number }> } | null = null;
    try {
      await after.goto(`${origin}/`, { waitUntil: 'load', timeout: 15_000 });
      afterTitle = await after.title();
      afterCoins = (await after.textContent('#player')) ?? '';
      playerRecord = (await after.evaluate(readPlayerScript)) as typeof playerRecord;
    } catch (err) {
      afterOk = false;
      notes.push(`offline reload after the update threw: ${String(err)}`);
    }
    check(afterOk && afterTitle === 'ARA Games v2', `offline after the update served "${afterTitle}" (expected the v2 title)`);
    check(afterOk && afterCoins.includes('42'), `offline after the update lost the coins (got "${afterCoins}")`);
    check(playerRecord?.coins === 42 && playerRecord?.games?.cat_crates?.plays === 3, 'the shared IndexedDB player record was clobbered by the update cycle');
    rows.push({ metric: 'Update deploy → online reload', value: titleV2 === 'ARA Games v2' && taglineV2.includes('Spike v2') ? 'new HTML + new games.json win on the same load (network-first)' : `STALE: title "${titleV2}", tagline "${taglineV2}"`, measuredOn: machine, status: 'measured' });
    rows.push({ metric: 'Update deploy → offline reload', value: afterOk && afterTitle === 'ARA Games v2' ? 'v2 served from cache; shared player record intact (coins 42, cat_crates plays 3)' : `FAILED (title "${afterTitle}")`, measuredOn: machine, status: 'measured' });
    await after.close();
    await context.setOffline(false);
  } finally {
    await browser.close().catch(() => {});
    await new Promise((res) => server.close(res));
    rmSync(tmp, { recursive: true, force: true });
  }

  return { failures, rows, notes };
}

const DEVICE_STEPS = `Pending owner measurement — the numbers above are headless Chromium on this machine,
a proxy, not a device. Run these on each real device and fill the report's matrix:

  iOS Safari (current iPhone/iPad AND the oldest device in the house):
    1. Open https://aramakes.github.io/ara-games/ online; note first-load feel.
    2. Share → Add to Home Screen. The icon should be the ARA face, the app should open
       standalone (no Safari bars). On iOS < 16.4 the manifest is ignored; the
       apple-touch-icon + apple-mobile-web-app-capable tags still give a home-screen icon.
    3. Airplane mode ON, kill Safari, reopen from the home screen: the hub must render
       cards + coins (after at least one online visit).
    4. Airplane mode OFF, wait for a deploy (or the next one), reload once online, then
       airplane mode ON again: coins/plays must be unchanged and content must be current.

  Android Chrome (current phone/tablet):
    1. Open the hub online; Chrome should offer "Add to home screen" / install (manifest +
       512px maskable icon meet the criteria; first visit may need the menu instead of a prompt).
    2. Install, open standalone, airplane mode ON, cold start: hub must render.
    3. Update-then-offline cycle as above; coins must survive.

  Oldest device in the house (owner to name the model): same steps as its platform. What it
  answers: the oldest iOS Safari / ChromeWebView that still runs on aramakes.github.io — if its
  service worker or manifest support is missing, the hub simply stays online-first there (the
  page never depends on the worker to work online).`;

async function main(): Promise<void> {
  const root = resolveProjectRoot(import.meta.url);
  console.log('== ARA Games offline spike: automated measurements ==\n');
  const { failures, rows, notes } = await run(root);
  console.log(renderTable(rows));
  for (const note of notes) console.log(`\nnote: ${note}`);
  console.log(`\n${DEVICE_STEPS}\n`);
  if (failures.length) {
    console.error(`SPIKE FAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    console.log('All automated checks passed. Device rows remain pending owner measurement.');
  }
}

const invokedDirectly = process.argv[1] ? import.meta.url === pathToFileURL(resolve(process.argv[1])).href : false;
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}