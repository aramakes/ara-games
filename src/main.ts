// The hub: one card per registry entry, plus the shared player's coins/plays on top.
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import { isPlayable, type GameCard } from '../schemas/game.ts';
import { bannerLinks, linksErrors, type HubLinks } from '../schemas/links.ts';
import { getPlayer } from '../kit/profile.ts';

const grid = document.getElementById('grid')!;
const playerLine = document.getElementById('player')!;

// no-cache: always ask the server if the list changed (GitHub Pages lets browsers reuse it for 10 minutes otherwise).
const games = (await fetch('games.json', { cache: 'no-cache' }).then((r) => r.json())) as GameCard[];
const player = await getPlayer();

// Coins only, once there are some: no game asks for a name, and a children's site shouldn't (owner's choice, 22 Nov).
playerLine.textContent = player.coins ? `🪙 ${player.coins} coins` : '';

// Public site: a game opens only once Ara's video about it is out. At home (npm run dev) every live game opens, and the
// ones still waiting for a video say so.
const home = import.meta.env.DEV;
grid.replaceChildren();
for (const g of games) {
  const open = isPlayable(g, home);
  const a = document.createElement('a');
  a.className = `card ${open ? '' : 'soon'}`;
  a.style.setProperty('--accent', g.accent);
  a.href = open ? g.url : '#';
  const play = player.games[g.id];
  const meta = !open
    ? 'coming soon'
    : home && !g.video
      ? 'no video yet: hidden on the public site'
      : play ? `played ${play.plays} time${play.plays === 1 ? '' : 's'}` : 'new';
  a.innerHTML = `<img src="${g.icon}" alt="" />
    <h2>${g.name}</h2>
    <p>${g.tagline}</p>
    <span class="meta">${meta}</span>`;
  grid.appendChild(a);
  if (open) {
    // Two clear buttons: Play (the card's own link: the whole card opens the game) and, once it's out, the video.
    // Spans, not links: a link can't sit inside the card's own link.
    const row = document.createElement('div');
    row.className = 'actions';
    const playBtn = document.createElement('span');
    playBtn.className = 'btn play-game';
    playBtn.textContent = '🎮 Play';
    row.appendChild(playBtn);
    if (g.video) {
      const v = document.createElement('span');
      v.className = 'btn watch';
      v.setAttribute('role', 'link');
      v.tabIndex = 0;
      v.textContent = '▶ Watch the video';
      const watch = (e: Event) => { e.preventDefault(); e.stopPropagation(); window.open(g.video, '_blank', 'noopener'); };
      v.addEventListener('click', watch);
      v.addEventListener('keydown', (e) => { if (e.key === 'Enter') watch(e); });
      row.appendChild(v);
    }
    a.querySelector('.meta')!.after(row);
  }
}

// The footer for parents reads public/links.json: "New game drops" and "Supporter pack". Both links start blank,
// so the footer stays hidden until the owner fills them in; a missing or broken file hides it too, and only
// http(s) links are ever shown. See schemas/links.ts.
const parents = document.getElementById('parents')!;
let links: HubLinks = {};
try {
  const res = await fetch('links.json', { cache: 'no-cache' });
  if (res.ok) links = (await res.json()) as HubLinks;
} catch { /* no links file: the footer stays hidden */ }
for (const err of linksErrors(links)) console.warn(`ara-games links.json: ${err}`);
const PARENT_LINKS: Record<'dropListUrl' | 'supporterUrl', [string, string]> = {
  dropListUrl: ['New game drops', 'See which games are coming next'],
  supporterUrl: ['Supporter pack', 'Ways for grown-ups to support ARA Makes'],
};
const shown = bannerLinks(links);
if (shown.length) {
  const tag = document.createElement('span');
  tag.className = 'tag';
  tag.textContent = 'For parents';
  parents.appendChild(tag);
  for (const { field, url } of shown) {
    const [label, hint] = PARENT_LINKS[field];
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    const b = document.createElement('b');
    b.textContent = label;
    const hintEl = document.createElement('span');
    hintEl.textContent = hint;
    a.append(b, hintEl);
    parents.appendChild(a);
  }
  parents.hidden = false;
}

// The studio column (recording screens, checklist, channel numbers) is only for this PC: it loads under `npm run dev`,
// and the build drops it. See src/studio/studio.ts.
if (import.meta.env.DEV) await import('./studio/studio.ts');

// Offline spike (docs/offline-spike-report.md): the public site registers the hub's service worker, so the hub
// survives a dropped connection after its first online visit. Dev never registers: the dev server answers /sw.js
// with a worker that removes itself (vite.config.ts), because a game's worker can linger on localhost. A failed
// registration must never break the hub, hence the catch.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('sw.js').catch((err: unknown) => {
      console.warn('ara-games: service worker not registered:', err);
    });
  });
}
