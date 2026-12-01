// The channel's numbers from YouTube, via the dev server (tools/youtube.ts). Public counts come with the API key;
// watch time, retention and where views came from need the owner's Google sign-in, and are 2-3 days behind.
import { clock, type YtStats } from '../../schemas/youtube.ts';
import { noteLine, plural, readOpen, refreshLink, studioBox, studioLink, subhead } from './box.ts';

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

export async function fetchYouTube(fresh = false): Promise<YtStats | undefined> {
  const r = await fetch(`__studio/yt${fresh ? '?fresh' : ''}`, { cache: 'no-store' });
  return r.ok ? r.json() : undefined;
}

export function youTubeBox(s: YtStats, openNames = readOpen()): HTMLDetailsElement {
  const c = s.channel;
  const note = c ? [c.subscribers !== undefined ? plural(c.subscribers, 'subscriber') : '', plural(c.views, 'view'), plural(c.videoCount, 'video')].filter(Boolean).join(' · ')
    : s.configured ? 'Could not reach YouTube' : 'Not set up yet';
  const box = studioBox({ name: 'YouTube', icon: 'icon.svg', note }, openNames);
  for (const p of s.problems) box.appendChild(noteLine(p, 'problem'));
  if (s.configured && !s.connected) {
    // Google only takes the sign-in back on localhost, so go there even if this page was opened another way.
    box.appendChild(studioLink({ label: '🔑 Connect YouTube Analytics', path: `http://localhost:${location.port}/__studio/yt/connect`,
      note: 'Sign in as the channel to add watch time, retention and where views come from. Asks again about once a week.' }));
  }
  if (s.videos.length) box.appendChild(subhead('Videos'));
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
      box.appendChild(noteLine(`Still watching: ${pct(v.retention[0])} at the start, ${pct(v.retention[Math.floor(v.retention.length / 2)])} halfway, ${pct(v.retention.at(-1)!)} at the end`));
      box.appendChild(retentionCurve(v.retention, v.seconds));
    }
  }
  if (s.traffic?.length) {
    box.appendChild(subhead('Where views came from'));
    for (const t of s.traffic) box.appendChild(noteLine(`${t.source}: ${plural(t.views, 'view')}`));
  }
  const when = new Date(s.asOf).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const foot = noteLine(`Fetched at ${when}${s.connected ? '. Analytics run 2-3 days behind.' : '.'} `);
  foot.appendChild(refreshLink(box, async () => {
    const again = await fetchYouTube(true);
    if (!again) throw new Error('no answer');
    return youTubeBox(again);
  }));
  box.appendChild(foot);
  return box;
}
