// The hub: one card per registry entry, plus the shared player's coins/plays on top.
import { isPlayable, type GameCard } from '../schemas/game.ts';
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

// The studio: recording screens for the ARA Makes videos. It only exists under `npm run dev` on this PC: the build
// drops this block, and the screens and their list live in studio/, which git ignores, so the notebook photos in
// them never reach the public site. studio/episodes.json lists the pages, grouped by game.
type StudioLink = { label: string; path: string; note?: string };
type StudioGroup = { name: string; icon?: string; accent?: string; note?: string; links: StudioLink[] };
// A service worker left on this address by another app run locally (ARA World is an offline app) would keep
// serving its own saved page here; the hub never installs one, so on this PC any it finds is removed.
if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
}
if (import.meta.env.DEV) {
  let groups: StudioGroup[] = [];
  try { groups = (await fetch('studio/episodes.json').then((r) => r.json())).groups ?? []; } catch { /* no studio on this PC */ }
  if (groups.length) {
    const h = document.createElement('h2');
    h.className = 'studio-title';
    h.textContent = 'Studio · only on this PC';
    const list = document.createElement('main');
    list.id = 'studio';
    for (const g of groups) {
      const box = document.createElement('section');
      box.className = 'studio-group';
      box.style.setProperty('--accent', g.accent ?? '#8b4fd8');
      const head = document.createElement('div');
      head.className = 'head';
      if (g.icon) { const img = document.createElement('img'); img.src = g.icon; img.alt = ''; head.appendChild(img); }
      const title = document.createElement('div');
      title.innerHTML = '<h2></h2><p></p>';
      title.querySelector('h2')!.textContent = g.name;
      title.querySelector('p')!.textContent = g.note ?? '';
      head.appendChild(title);
      box.appendChild(head);
      for (const l of g.links) {
        const a = document.createElement('a');
        a.href = l.path;
        a.innerHTML = '<b></b><span></span>';
        a.querySelector('b')!.textContent = l.label;
        a.querySelector('span')!.textContent = l.note ?? '';
        box.appendChild(a);
      }
      list.appendChild(box);
    }
    grid.after(h, list);
  }
}
