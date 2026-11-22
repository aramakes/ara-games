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
type StudioVideo = { kind: 'video' | 'short'; name: string; path: string; mb: number; made: string };

// Which boxes are open is remembered in this browser only (a convenience: everything works without it).
const OPEN_KEY = 'ara-hub-studio-open';
const readOpen = (): string[] => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '["Finished videos"]'); } catch { return []; } };
const saveOpen = (names: string[]) => { try { localStorage.setItem(OPEN_KEY, JSON.stringify(names)); } catch { /* fine */ } };

function studioBox(g: StudioGroup, openNames: string[]): HTMLDetailsElement {
  const box = document.createElement('details');
  box.className = 'studio-group';
  box.open = openNames.includes(g.name);
  box.addEventListener('toggle', () => {
    const now = new Set(readOpen());
    if (box.open) now.add(g.name); else now.delete(g.name);
    saveOpen([...now]);
  });
  const head = document.createElement('summary');
  head.className = 'head';
  if (g.icon) { const img = document.createElement('img'); img.src = g.icon; img.alt = ''; head.appendChild(img); }
  const title = document.createElement('div');
  title.innerHTML = '<h2></h2><p></p>';
  title.querySelector('h2')!.textContent = g.name;
  title.querySelector('p')!.textContent = g.note ?? '';
  head.appendChild(title);
  box.appendChild(head);
  for (const l of g.links) box.appendChild(studioLink(l));
  return box;
}

function studioLink(l: StudioLink): HTMLAnchorElement {
  const a = document.createElement('a');
  a.href = l.path;
  a.innerHTML = '<b></b><span></span>';
  a.querySelector('b')!.textContent = l.label;
  a.querySelector('span')!.textContent = l.note ?? '';
  return a;
}

// "particle-sandbox-lava.mp4" → "Particle sandbox lava"
const videoLabel = (name: string) => {
  const t = name.replace(/\.mp4$/i, '').replace(/[-_]+/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

if (import.meta.env.DEV) {
  let groups: StudioGroup[] = [];
  let videos: StudioVideo[] = [];
  try { groups = (await fetch('studio/episodes.json').then((r) => r.json())).groups ?? []; } catch { /* no studio on this PC */ }
  try { videos = await fetch('__studio/videos', { cache: 'no-store' }).then((r) => r.json()); } catch { /* no videos yet */ }
  if (groups.length || videos.length) {
    const col = document.getElementById('studio-col')!;
    const h = document.createElement('h2');
    h.className = 'studio-title';
    h.textContent = 'Studio · only on this PC';
    col.appendChild(h);
    const openNames = readOpen();
    if (videos.length) {
      // The finished videos and Shorts, straight from studio/recordings/final (and its shorts folder).
      const shorts = videos.filter((v) => v.kind === 'short');
      const box = studioBox({ name: 'Finished videos', icon: 'icon.svg',
        note: `${videos.length - shorts.length} video${videos.length - shorts.length === 1 ? '' : 's'} and ${shorts.length} Short${shorts.length === 1 ? '' : 's'}, ready to upload`, links: [] }, openNames);
      for (const [kind, label] of [['video', 'Videos'], ['short', 'Shorts']] as const) {
        const list = videos.filter((v) => v.kind === kind);
        if (!list.length) continue;
        const sub = document.createElement('h3');
        sub.textContent = label;
        box.appendChild(sub);
        for (const v of list) {
          const made = new Date(v.made).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
          box.appendChild(studioLink({ label: videoLabel(v.name), path: v.path, note: `${v.mb} MB · made ${made}` }));
        }
      }
      col.appendChild(box);
    }
    for (const g of groups) col.appendChild(studioBox(g, openNames));
    col.hidden = false;
    document.getElementById('layout')!.classList.add('with-studio');
  }
}
