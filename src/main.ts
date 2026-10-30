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
