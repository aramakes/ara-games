// The hub: one card per registry entry, plus the shared player's coins/plays on top.
import type { GameCard } from '../schemas/game.ts';
import { getPlayer } from '../kit/profile.ts';

const grid = document.getElementById('grid')!;
const playerLine = document.getElementById('player')!;

const games = (await fetch('games.json').then((r) => r.json())) as GameCard[];
const player = await getPlayer();

playerLine.textContent = [
  player.name || 'no name yet',
  player.coins ? `${player.coins} coins` : '',
].filter(Boolean).join(' · ');

for (const g of games) {
  const a = document.createElement('a');
  a.className = `card ${g.status === 'soon' ? 'soon' : ''}`;
  a.style.setProperty('--accent', g.accent);
  if (g.status === 'live') a.href = g.url;
  else a.href = '#';
  const play = player.games[g.id];
  a.innerHTML = `<img src="${g.icon}" alt="" />
    <h2>${g.name}</h2>
    <p>${g.tagline}</p>
    <span class="meta">${g.status === 'soon' ? 'coming soon' : play ? `played ${play.plays} time${play.plays === 1 ? '' : 's'}` : 'new'}</span>`;
  grid.appendChild(a);
}

// The studio: recording screens for the ARA Makes videos. It only exists under `npm run dev` on this PC: the build
// drops this block, and the screens and their list live in studio/, which git ignores, so the notebook photos in
// them never reach the public site. studio/episodes.json lists the pages, grouped by game.
type StudioLink = { label: string; path: string; note?: string };
type StudioGroup = { name: string; icon?: string; accent?: string; note?: string; links: StudioLink[] };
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
