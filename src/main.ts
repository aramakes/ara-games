// The hub: one card per registry entry, plus the shared player's coins/plays on top.
import { isPlayable, type GameCard } from '../schemas/game.ts';
import { getPlayer } from '../kit/profile.ts';
import { clock, type YtStats } from '../schemas/youtube.ts';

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
// A game's links: the ones for the whole game first, then each episode (video) with its own links indented under it.
type StudioEpisode = { name: string; note?: string; links: StudioLink[] };
type StudioGroup = { name: string; icon?: string; accent?: string; note?: string; links: StudioLink[]; episodes?: StudioEpisode[] };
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
  for (const ep of g.episodes ?? []) {
    const wrap = document.createElement('div');
    wrap.className = 'episode';
    const h = document.createElement('h3');
    h.textContent = ep.name;
    wrap.appendChild(h);
    if (ep.note) {
      const p = document.createElement('p');
      p.className = 'episode-note';
      p.textContent = ep.note;
      wrap.appendChild(p);
    }
    for (const l of ep.links) {
      const a = studioLink(l);
      a.className = 'child';
      wrap.appendChild(a);
    }
    box.appendChild(wrap);
  }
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

const plural = (n: number, word: string) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;

// How much of the video people watched: one line, 0% to 100% of the video along, viewers still watching up the side
// (1.0 = everyone who started; above it means some watched that part again). Hover a point for its number.
function retentionCurve(points: number[], seconds: number): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 360, H = 46, top = Math.max(1.2, ...points);
  const x = (i: number) => (i / Math.max(1, points.length - 1)) * W;
  const y = (w: number) => H - 2 - (w / top) * (H - 4);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'yt-curve');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  const end = Math.round((points.at(-1) ?? 0) * 100);
  svg.setAttribute('aria-label', `Retention: ${Math.round(points[0] * 100)}% at the start, ${end}% at the end`);
  const base = document.createElementNS(NS, 'line');
  Object.entries({ x1: 0, x2: W, y1: y(1), y2: y(1), class: 'yt-full' }).forEach(([k, v]) => base.setAttribute(k, String(v)));
  svg.appendChild(base);
  const line = document.createElementNS(NS, 'polyline');
  line.setAttribute('points', points.map((w, i) => `${x(i).toFixed(1)},${y(w).toFixed(1)}`).join(' '));
  line.setAttribute('class', 'yt-line');
  svg.appendChild(line);
  const step = W / Math.max(1, points.length);
  points.forEach((w, i) => {
    const hit = document.createElementNS(NS, 'rect');
    Object.entries({ x: x(i) - step / 2, y: 0, width: step, height: H, class: 'yt-hit' }).forEach(([k, v]) => hit.setAttribute(k, String(v)));
    const t = document.createElementNS(NS, 'title');
    t.textContent = `At ${clock((i / Math.max(1, points.length - 1)) * seconds)}: ${Math.round(w * 100)}% still watching`;
    hit.appendChild(t);
    svg.appendChild(hit);
  });
  return svg;
}

// The channel's numbers from YouTube, via the dev server (tools/youtube.ts). Public counts come with the API key;
// watch time, retention and where views came from need the owner's Google sign-in, and are 2-3 days behind.
function youTubeBox(s: YtStats, openNames: string[]): HTMLDetailsElement {
  const c = s.channel;
  const note = c ? [c.subscribers !== undefined ? plural(c.subscribers, 'subscriber') : '', plural(c.views, 'view'), plural(c.videoCount, 'video')].filter(Boolean).join(' · ')
    : s.configured ? 'Could not reach YouTube' : 'Not set up yet';
  const box = studioBox({ name: 'YouTube', icon: 'icon.svg', note, links: [] }, openNames);
  const para = (text: string, cls = 'yt-note') => { const p = document.createElement('p'); p.className = cls; p.textContent = text; box.appendChild(p); };
  for (const p of s.problems) para(p, 'yt-note yt-problem');
  if (s.configured && !s.connected) {
    // Google only takes the sign-in back on localhost, so go there even if this page was opened another way.
    box.appendChild(studioLink({ label: '🔑 Connect YouTube Analytics', path: `http://localhost:${location.port}/__studio/yt/connect`,
      note: 'Sign in as the channel to add watch time, retention and where views come from. Asks again about once a week.' }));
  }
  if (s.videos.length) {
    const sub = document.createElement('h3');
    sub.textContent = 'Videos';
    box.appendChild(sub);
  }
  for (const v of s.videos) {
    const bits = [plural(v.views, 'view')];
    if (v.likes !== undefined) bits.push(plural(v.likes, 'like'));
    if (v.avgViewSeconds !== undefined) bits.push(`watched ${clock(v.avgViewSeconds)} of ${clock(v.seconds)}${v.avgViewPercent !== undefined ? ` (${Math.round(v.avgViewPercent)}%)` : ''}`);
    if (v.minutesWatched !== undefined) bits.push(`${plural(Math.round(v.minutesWatched), 'minute')} in all`);
    if (v.subsGained) bits.push(`+${plural(v.subsGained, 'subscriber')}`);
    const a = studioLink({ label: v.title, path: `https://youtu.be/${v.id}`, note: bits.join(' · ') });
    a.target = '_blank';
    a.rel = 'noopener';
    box.appendChild(a);
    if (v.retention?.length) {
      const pct = (w: number) => `${Math.round(w * 100)}%`;
      para(`Still watching: ${pct(v.retention[0])} at the start, ${pct(v.retention[Math.floor(v.retention.length / 2)])} halfway, ${pct(v.retention.at(-1)!)} at the end`);
      box.appendChild(retentionCurve(v.retention, v.seconds));
    }
  }
  if (s.traffic?.length) {
    const sub = document.createElement('h3');
    sub.textContent = 'Where views came from';
    box.appendChild(sub);
    for (const t of s.traffic) para(`${t.source}: ${plural(t.views, 'view')}`);
  }
  const when = new Date(s.asOf).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const foot = document.createElement('p');
  foot.className = 'yt-note';
  foot.textContent = `Fetched at ${when}${s.connected ? '. Analytics run 2-3 days behind.' : '.'} `;
  const again = document.createElement('a');
  again.href = '#';
  again.className = 'yt-refresh';
  again.textContent = 'Refresh';
  again.addEventListener('click', async (e) => {
    e.preventDefault();
    again.textContent = 'Fetching…';
    try { box.replaceWith(youTubeBox(await fetch('__studio/yt?fresh', { cache: 'no-store' }).then((r) => r.json()), readOpen())); }
    catch { again.textContent = 'Refresh (failed)'; }
  });
  foot.appendChild(again);
  box.appendChild(foot);
  return box;
}

if (import.meta.env.DEV) {
  let groups: StudioGroup[] = [];
  let videos: StudioVideo[] = [];
  let yt: YtStats | undefined;
  try { groups = (await fetch('studio/episodes.json').then((r) => r.json())).groups ?? []; } catch { /* no studio on this PC */ }
  try { videos = await fetch('__studio/videos', { cache: 'no-store' }).then((r) => r.json()); } catch { /* no videos yet */ }
  try { const r = await fetch('__studio/yt', { cache: 'no-store' }); if (r.ok) yt = await r.json(); } catch { /* not on this PC */ }
  if (groups.length || videos.length || yt) {
    const col = document.getElementById('studio-col')!;
    const h = document.createElement('h2');
    h.className = 'studio-title';
    h.textContent = 'Studio · only on this PC';
    col.appendChild(h);
    const openNames = readOpen();
    if (yt) col.appendChild(youTubeBox(yt, openNames));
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
