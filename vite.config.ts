// ARA Games hub: a tiny card grid that links to each game. Same origin on GitHub Pages
// (aramakes.github.io), so hub and games share one IndexedDB profile via kit/profile.ts.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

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

export default defineConfig({
  base: './',
  plugins: [clearOldServiceWorker(), studioVideos()],
  test: { include: ['schemas/**/*.test.ts', 'kit/**/*.test.ts'] },
});
