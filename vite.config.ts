// ARA Games hub: a tiny card grid that links to each game. Same origin on GitHub Pages
// (aramakes.github.io), so hub and games share one IndexedDB profile via kit/profile.ts.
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

export default defineConfig({
  base: './',
  plugins: [clearOldServiceWorker()],
  test: { include: ['schemas/**/*.test.ts', 'kit/**/*.test.ts'] },
});
