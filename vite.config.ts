// ARA Games hub: a tiny card grid that links to each game. Same origin on GitHub Pages
// (aramakes.github.io), so hub and games share one IndexedDB profile via kit/profile.ts.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { gatherChecklist, type ChecklistResult } from './tools/checklist.ts';
import { CALLBACK, youtube } from './tools/youtube.ts';

const THIS_PC = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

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

export default defineConfig({
  base: './',
  plugins: [clearOldServiceWorker(), studioVideos(), studioYouTube(), studioChecklist()],
  test: { include: ['schemas/**/*.test.ts', 'kit/**/*.test.ts', 'tools/**/*.test.ts'] },
});
