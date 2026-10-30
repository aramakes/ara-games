// ARA Games hub: a tiny card grid that links to each game. Same origin on GitHub Pages
// (aramakes.github.io), so hub and games share one IndexedDB profile via kit/profile.ts.
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  test: { include: ['schemas/**/*.test.ts', 'kit/**/*.test.ts'] },
});
