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
// them never reach the public site.
type Episode = { name: string; path: string; note?: string; accent?: string };
if (import.meta.env.DEV) {
  let episodes: Episode[] = [];
  try { episodes = await fetch('studio/episodes.json').then((r) => r.json()); } catch { /* no studio on this PC */ }
  if (episodes.length) {
    const h = document.createElement('h2');
    h.className = 'studio-title';
    h.textContent = 'Studio · only on this PC';
    const list = document.createElement('main');
    list.id = 'studio';
    for (const ep of episodes) {
      const a = document.createElement('a');
      a.className = 'card';
      a.href = ep.path;
      a.style.setProperty('--accent', ep.accent ?? '#8b4fd8');
      a.innerHTML = `<h2></h2><p></p><span class="meta">recording screen</span>`;
      a.querySelector('h2')!.textContent = ep.name;
      a.querySelector('p')!.textContent = ep.note ?? '';
      list.appendChild(a);
    }
    grid.after(h, list);
  }
}
