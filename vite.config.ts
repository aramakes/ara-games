// ARA Games hub: a tiny card grid that links to each game. Same origin on GitHub Pages
// (aramakes.github.io), so hub and games share one IndexedDB profile via kit/profile.ts.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import type { GameCard } from './schemas/game.ts';
import { autoCaptureGame, type AutoCaptureRequest } from './tools/capture.ts';
import { gatherChecklist, type ChecklistResult } from './tools/checklist.ts';
import { gatherTakesReadiness, type TakesReadiness } from './tools/takes.ts';
import {
  INDEXNOW_KEY,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRobotsTxt,
  buildRssFeed,
  buildSitemapXml,
  injectSeoIntoHtml,
} from './tools/seo.ts';
import {
  GAME_URLS,
  STARTER_PRESETS,
  deleteAsset,
  deleteShot,
  draftFlowPrompt,
  listAssets,
  listFlowModels,
  readAssetFile,
  readShots,
  saveAsset,
  saveShot,
  type FlowAssetKind,
  type FlowDraftRequest,
  type FlowShot,
} from './tools/flow.ts';
import { CALLBACK, youtube } from './tools/youtube.ts';

const THIS_PC = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

const isLocalOrPrivate = (addr?: string): boolean => {
  if (!addr) return false;
  if (THIS_PC.includes(addr)) return true;
  const ip = addr.startsWith('::ffff:') ? addr.slice(7) : addr;
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  const m = /^100\.(\d+)\./.exec(ip);
  return m ? Number(m[1]) >= 64 && Number(m[1]) <= 127 : false;
};

// ARA World is an offline app (vite-plugin-pwa): run locally on the same address (localhost:5173), it leaves a service
// worker behind that keeps serving ARA World's saved page here, so the hub only loads on a hard reload (Shift+R). Under
// `npm run dev` the hub answers the browser's routine check of /sw.js with a worker that removes itself and reloads
// the page. Dev only: the public site never serves this.
const KILL_SW = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));`;

const clearOldServiceWorker = (): Plugin => ({
  name: 'clear-old-service-worker',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url !== '/sw.js' && req.url !== '/service-worker.js') return next();
      res.setHeader('Content-Type', 'text/javascript');
      res.setHeader('Cache-Control', 'no-store');
      res.end(KILL_SW);
    });
  },
});

// The finished ARA Makes videos and Shorts on this PC, listed straight from the folders, so new ones show in the hub's
// studio column without anyone editing a list. Dev only, and studio/ is git-ignored: nothing here reaches the public site.
const FINAL = ['studio/recordings/final', 'studio/recordings/final/shorts'];
export const listVideos = (root: string) =>
  FINAL.flatMap((dir) => {
    let names: string[] = [];
    try { names = readdirSync(join(root, dir)); } catch { return []; }
    return names
      .filter((n) => n.toLowerCase().endsWith('.mp4'))
      .map((n) => {
        const st = statSync(join(root, dir, n));
        return { kind: dir.endsWith('shorts') ? 'short' : 'video', name: n, path: `${dir}/${n}`, mb: +(st.size / 1e6).toFixed(1), made: st.mtime.toISOString() };
      });
  });

const studioVideos = (): Plugin => ({
  name: 'studio-videos',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__studio/videos', (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(listVideos(server.config.root)));
    });
  },
});

// YouTube numbers for the studio column: /__studio/yt (the numbers), /connect (Google sign-in), /callback (back from
// it). Answers this PC only, even though `vite --host` puts the dev server on the home network. See tools/youtube.ts.
const studioYouTube = (): Plugin => ({
  name: 'studio-youtube',
  apply: 'serve',
  configureServer(server) {
    const yt = youtube(server.config.root);
    const redirect = () => {
      const a = server.httpServer?.address();
      return `http://localhost:${a && typeof a === 'object' ? a.port : 5173}${CALLBACK}`;
    };
    server.middlewares.use('/__studio/yt', (req, res) => {
      if (!THIS_PC.includes(req.socket.remoteAddress ?? '')) { res.statusCode = 403; res.end('this PC only'); return; }
      const url = new URL(req.url ?? '/', 'http://localhost');
      const send = (status: number, body: string, type = 'text/plain; charset=utf-8') => {
        res.statusCode = status; res.setHeader('Content-Type', type); res.setHeader('Cache-Control', 'no-store'); res.end(body);
      };
      if (url.pathname === '/connect') {
        const to = yt.connectUrl(redirect());
        if (!to) return send(400, 'Set up studio/.youtube.json first (see studio/YOUTUBE.md).');
        res.statusCode = 302; res.setHeader('Location', to); res.end(); return;
      }
      if (url.pathname === '/callback') {
        if (url.searchParams.get('error')) return send(400, `Google said: ${url.searchParams.get('error')}`);
        void yt.finish(redirect(), url.searchParams.get('code') ?? '', url.searchParams.get('state') ?? '').then((err) => {
          if (err) send(400, `Could not connect: ${err}`);
          else { res.statusCode = 302; res.setHeader('Location', '/'); res.end(); }
        });
        return;
      }
      void yt.stats(url.searchParams.has('fresh'))
        .then((s) => send(200, JSON.stringify(s), 'application/json'))
        .catch((e) => send(500, String(e)));
    });
  },
});

// The studio checklist: what each game's repo, hub card and studio folder have and are missing (tools/checklist.ts).
// It runs git and asks each site, so the answer is kept for a minute unless ?fresh asks again. This PC only: it lists
// repo and branch names.
const studioChecklist = (): Plugin => ({
  name: 'studio-checklist',
  apply: 'serve',
  configureServer(server) {
    let cached: { at: number; result: Promise<ChecklistResult> } | undefined;
    server.middlewares.use('/__studio/checklist', (req, res) => {
      if (!THIS_PC.includes(req.socket.remoteAddress ?? '')) { res.statusCode = 403; res.end('this PC only'); return; }
      const fresh = new URL(req.url ?? '/', 'http://localhost').searchParams.has('fresh');
      if (fresh || !cached || Date.now() - cached.at > 60_000) cached = { at: Date.now(), result: gatherChecklist(server.config.root) };
      cached.result
        .then((r) => { res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(r)); })
        .catch((e) => { cached = undefined; res.statusCode = 500; res.end(String(e)); });
    });
  },
});

// The takes readiness dashboard: which games have voice-recording takes files, what format they are, and what is
// still missing before a video can be assembled (tools/takes.ts → schemas/takes.ts). Reads only. This PC only.
const studioTakes = (): Plugin => ({
  name: 'studio-takes',
  apply: 'serve',
  configureServer(server) {
    let cached: { at: number; result: TakesReadiness } | undefined;
    server.middlewares.use('/__studio/takes', (req, res) => {
      if (!THIS_PC.includes(req.socket.remoteAddress ?? '')) { res.statusCode = 403; res.end('this PC only'); return; }
      const fresh = new URL(req.url ?? '/', 'http://localhost').searchParams.has('fresh');
      if (fresh || !cached || Date.now() - cached.at > 60_000) cached = { at: Date.now(), result: gatherTakesReadiness(server.config.root) };
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(cached.result));
    });
  },
});

const readJsonBody = (req: import('node:http').IncomingMessage, limit = 65_536): Promise<Record<string, unknown>> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });

// Flow & Veo Studio companion: model listing, AI prompt drafting (Local Brain + Google), and local shot list.
// This PC only, dev only: never included in `npm run build`.
const studioFlow = (): Plugin => ({
  name: 'studio-flow',
  apply: 'serve',
  configureServer(server) {
    const root = server.config.root;
    server.middlewares.use('/__studio/flow', (req, res) => {
      if (!isLocalOrPrivate(req.socket.remoteAddress)) { res.statusCode = 403; res.end('local or private network only'); return; }
      const url = new URL(req.url ?? '/', 'http://localhost');
      const sendJson = (status: number, body: unknown) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(body));
      };

      if (req.method === 'GET' && url.pathname === '/init') {
        sendJson(200, {
          models: listFlowModels(root),
          presets: STARTER_PRESETS,
          shots: readShots(root),
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/draft') {
        void readJsonBody(req)
          .then((body) => draftFlowPrompt(root, body as unknown as FlowDraftRequest))
          .then((result) => sendJson(200, { ok: true, ...result }))
          .catch((e) => sendJson(502, { ok: false, error: (e as Error).message }));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/shots') {
        void readJsonBody(req)
          .then((body) => {
            const shot = saveShot(root, body as Partial<FlowShot>);
            sendJson(200, { ok: true, shot, shots: readShots(root) });
          })
          .catch((e) => sendJson(400, { ok: false, error: (e as Error).message }));
        return;
      }

      if (req.method === 'DELETE' && url.pathname === '/shots') {
        const id = url.searchParams.get('id') ?? '';
        if (!id) { sendJson(400, { ok: false, error: 'Missing shot id' }); return; }
        deleteShot(root, id);
        sendJson(200, { ok: true, shots: readShots(root) });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/assets') {
        const gameId = url.searchParams.get('gameId') ?? undefined;
        sendJson(200, { ok: true, assets: listAssets(root, gameId) });
        return;
      }

      if (req.method === 'GET' && url.pathname.startsWith('/assets/')) {
        const filename = decodeURIComponent(url.pathname.slice('/assets/'.length));
        const file = readAssetFile(root, filename);
        if (!file) { sendJson(404, { ok: false, error: 'Asset not found' }); return; }
        res.statusCode = 200;
        res.setHeader('Content-Type', file.mimeType);
        res.setHeader('Cache-Control', 'no-store');
        res.end(file.buffer);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/assets') {
        void readJsonBody(req, 25 * 1024 * 1024)
          .then((body) => {
            const asset = saveAsset(root, {
              gameId: String(body.gameId ?? ''),
              kind: (body.kind as FlowAssetKind) ?? 'still',
              mimeType: String(body.mimeType ?? 'image/png'),
              base64: String(body.base64 ?? ''),
            });
            sendJson(200, { ok: true, asset, assets: listAssets(root) });
          })
          .catch((e) => sendJson(400, { ok: false, error: (e as Error).message }));
        return;
      }

      if (req.method === 'DELETE' && url.pathname === '/assets') {
        const filename = url.searchParams.get('filename') ?? '';
        if (!filename) { sendJson(400, { ok: false, error: 'Missing filename' }); return; }
        deleteAsset(root, filename);
        sendJson(200, { ok: true, assets: listAssets(root) });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/capture') {
        void readJsonBody(req)
          .then((body) => autoCaptureGame(root, body as unknown as AutoCaptureRequest))
          .then((captured) => sendJson(200, { ok: true, captured, assets: listAssets(root) }))
          .catch((e) => sendJson(502, { ok: false, error: (e as Error).message }));
        return;
      }

      sendJson(404, { ok: false, error: 'Not found' });
    });

    // Same-origin proxy for live ARA games so the Studio iframe can capture canvas frames/clips directly.
    server.middlewares.use('/__studio/game', (req, res) => {
      if (!isLocalOrPrivate(req.socket.remoteAddress)) { res.statusCode = 403; res.end('local or private network only'); return; }
      const rawUrl = req.url ?? '/';
      const parsed = new URL(rawUrl, 'http://localhost');
      const parts = parsed.pathname.replace(/^\/+/, '').split('/');
      const gameId = parts[0] ?? '';
      const base = GAME_URLS[gameId];
      if (!base) { res.statusCode = 404; res.end('Unknown game'); return; }

      if (parts.length === 1 && !parsed.pathname.endsWith('/')) {
        res.statusCode = 302;
        res.setHeader('Location', `/__studio/game/${gameId}/`);
        res.end();
        return;
      }

      const restPath = parts.slice(1).join('/');
      const target = `${base}${restPath}${parsed.search}`;
      void fetch(target)
        .then(async (upstream) => {
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.statusCode = upstream.status;
          res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-store');
          res.end(buf);
        })
        .catch((e) => {
          res.statusCode = 502;
          res.end(`Upstream game fetch failed: ${(e as Error).message}`);
        });
    });
  },
});

// Build-time SEO & AI-engine discovery: prerender live game cards and JSON-LD into dist/index.html,
// and emit robots.txt, sitemap.xml, and llms.txt alongside the static bundle.
const araGamesSeo = (): Plugin => {
  let root = process.cwd();
  const readGames = (): GameCard[] =>
    JSON.parse(readFileSync(join(root, 'public/games.json'), 'utf8')) as GameCard[];

  return {
    name: 'ara-games-seo',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml(html) {
      return injectSeoIntoHtml(html, readGames());
    },
    generateBundle() {
      const games = readGames();
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: buildRobotsTxt() });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: buildSitemapXml(games) });
      this.emitFile({ type: 'asset', fileName: 'llms.txt', source: buildLlmsTxt(games) });
      this.emitFile({ type: 'asset', fileName: 'llms-full.txt', source: buildLlmsFullTxt(games) });
      this.emitFile({ type: 'asset', fileName: 'feed.xml', source: buildRssFeed(games) });
      this.emitFile({ type: 'asset', fileName: `${INDEXNOW_KEY}.txt`, source: `${INDEXNOW_KEY}\n` });
    },
  };
};

export default defineConfig({
  base: './',
  plugins: [clearOldServiceWorker(), studioVideos(), studioYouTube(), studioChecklist(), studioTakes(), studioFlow(), araGamesSeo()],
  test: { include: ['schemas/**/*.test.ts', 'kit/**/*.test.ts', 'tools/**/*.test.ts'] },
});
