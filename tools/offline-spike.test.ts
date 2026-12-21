// Unit tests for the offline spike artefacts: the checked-in manifest and service worker must keep
// passing the spike's own criteria, and the measurement helpers must behave. These tests guard the
// spike's files; they do not make the spike a product (docs/offline-spike-report.md).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  HASHED_ASSET,
  manifestProblems,
  renderTable,
  resolveProjectRoot,
  summarizeDist,
  swProblems,
  type ManifestLike,
} from './offline-spike.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

describe('public/manifest.webmanifest', () => {
  it('parses and meets the install criteria the spike checks', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as ManifestLike;
    expect(manifestProblems(manifest)).toEqual([]);
  });

  it('keeps start_url and scope inside the hub folder (works under /ara-games/ and at a root)', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as ManifestLike;
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
  });

  it('is linked from index.html with an apple-touch-icon and a theme colour', () => {
    const html = read('index.html');
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('manifest.webmanifest');
    expect(html).toContain('apple-touch-icon');
    expect(html).toContain('icon-512.png');
    expect(html).toContain('theme-color');
  });

  it('the raster icon it points at exists and is a PNG', () => {
    const png = readFileSync(new URL('../public/icon-512.png', import.meta.url));
    expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(512); // IHDR width
    expect(png.readUInt32BE(20)).toBe(512); // IHDR height
  });
});

describe('public/sw.js', () => {
  it('contains the chosen strategy: network-first for navigations/JSON, SWR otherwise, skipWaiting + claim', () => {
    expect(swProblems(read('public/sw.js'))).toEqual([]);
  });

  it('never intercepts cross-origin requests or non-GETs', () => {
    const sw = read('public/sw.js');
    expect(sw).toContain("req.method !== 'GET'");
    expect(sw).toContain('url.origin !== self.location.origin');
  });

  it('is registered from the hub code, public site only', () => {
    const main = read('src/main.ts');
    expect(main).toContain('serviceWorker.register');
    expect(main).toMatch(/import\.meta\.env\.PROD[\s\S]{0,400}serviceWorker\.register/);
  });
});

describe('resolveProjectRoot', () => {
  it('resolves the project root from tools/offline-spike.ts rather than its parent', () => {
    const spikeScriptUrl = new URL('./offline-spike.ts', import.meta.url).href;
    const root = resolveProjectRoot(spikeScriptUrl);
    expect(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).toBeTruthy();
    expect(root).toBe(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  });
});

describe('formatBytes', () => {
  it('formats bytes, kilobytes and megabytes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(553)).toBe('553 B');
    expect(formatBytes(6063)).toBe('6.1 kB');
    expect(formatBytes(1_500_000)).toBe('1.50 MB');
  });
});

describe('HASHED_ASSET / summarizeDist', () => {
  it('matches Vite content-hashed bundles only', () => {
    expect(HASHED_ASSET.test('assets/index-XJ1ns3EZ.js')).toBe(true);
    expect(HASHED_ASSET.test('assets/style-DsKr2xWa.css')).toBe(true);
    expect(HASHED_ASSET.test('icon.svg')).toBe(false);
    expect(HASHED_ASSET.test('games.json')).toBe(false);
    expect(HASHED_ASSET.test('assets/index.js')).toBe(false);
  });

  it('totals a dist folder and lists its hashed assets', () => {
    const dir = join(tmpdir(), `ara-spike-test-${process.pid}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), 'x'.repeat(100));
    writeFileSync(join(dir, 'assets', 'index-AbCd1234.js'), 'y'.repeat(50));
    writeFileSync(join(dir, 'icon.svg'), 'z'.repeat(10));
    try {
      const summary = summarizeDist(dir);
      expect(summary.totalBytes).toBe(160);
      expect(summary.hashedAssets).toEqual(['assets/index-AbCd1234.js']);
      expect(summary.files.map((f) => f.path)).toEqual(['assets/index-AbCd1234.js', 'icon.svg', 'index.html']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('manifestProblems / swProblems catch regressions', () => {
  it('flags a manifest without icons, maskable or raster', () => {
    const problems = manifestProblems({ name: 'ARA Games', start_url: './', display: 'standalone', background_color: '#120a26', theme_color: '#120a26', icons: [] });
    expect(problems.some((p) => p.includes('icons are missing'))).toBe(true);
    expect(problems.some((p) => p.includes('maskable'))).toBe(true);
    expect(problems.some((p) => p.includes('PNG'))).toBe(true);
  });

  it('flags an sw.js that dropped the update policy or the strategy', () => {
    const problems = swProblems('// an empty worker\n');
    expect(problems.some((p) => p.includes('skipWaiting'))).toBe(true);
    expect(problems.some((p) => p.includes('staleWhileRevalidate'))).toBe(true);
  });

  it('flags a worker that quietly became a precache manifest loader', () => {
    expect(swProblems("fetch('precache.json')").some((p) => p.includes('precache'))).toBe(true);
  });
});

describe('renderTable', () => {
  it('renders measurement rows and plain rows as one markdown table', () => {
    const table = renderTable([
      { metric: 'm|1', value: 'v', measuredOn: 'here', status: 'measured' },
      ['a', 'b', 'c', 'd'],
    ]);
    const lines = table.split('\n');
    expect(lines[0]).toBe('| Metric | Value | Measured on | Status |');
    expect(lines[2]).toBe('| m\\|1 | v | here | measured |');
    expect(lines[3]).toBe('| a | b | c | d |');
  });
});