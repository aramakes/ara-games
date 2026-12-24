// The studio: recording screens, checklist and channel numbers for the ARA Makes videos. It only exists under
// `npm run dev` on this PC: main.ts imports it only in dev, so the build leaves it out, and its pages and lists live
// in studio/, which git ignores, so the notebook photos in them never reach the public site.
// studio/episodes.json lists the pages, grouped by game; the dev server (vite.config.ts) answers the rest.
import './studio.css';
import { groupBox, el, readOpen, type StudioGroup } from './box.ts';
import { checklistBox, fetchChecklist } from './checklist.ts';
import { fetchFlowInit, flowBox, type HubGame } from './flow.ts';
import { videosBox, type StudioVideo } from './videos.ts';
import { fetchTakes, takesBox } from './takes.ts';
import { fetchYouTube, youTubeBox } from './youtube.ts';

// A service worker left on this address by another app run locally (ARA World is an offline app) would keep
// serving its own saved page here; the hub never installs one, so on this PC any it finds is removed.
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
}

const quiet = <T>(p: Promise<T>): Promise<T | undefined> => p.catch(() => undefined);

const [groups, videos, yt, checklist, flow, takes, games] = await Promise.all([
  quiet(fetch('studio/episodes.json').then((r) => r.json()).then((j) => (j.groups ?? []) as StudioGroup[])),
  quiet(fetch('__studio/videos', { cache: 'no-store' }).then((r) => r.json() as Promise<StudioVideo[]>)),
  quiet(fetchYouTube()),
  quiet(fetchChecklist()),
  quiet(fetchFlowInit()),
  quiet(fetchTakes()),
  quiet(fetch('games.json').then((r) => r.json() as Promise<HubGame[]>)),
]);

if (groups?.length || videos?.length || yt || checklist || flow || takes) {
  const col = document.getElementById('studio-col')!;
  col.appendChild(el('h2', 'studio-title', 'Studio · only on this PC'));
  const openNames = readOpen();
  if (checklist) col.appendChild(checklistBox(checklist, openNames));
  if (takes) col.appendChild(takesBox(takes, openNames));
  if (flow) col.appendChild(flowBox(flow, games ?? [], openNames));
  if (yt) col.appendChild(youTubeBox(yt, openNames));
  if (videos?.length) col.appendChild(videosBox(videos, openNames));
  if (groups?.length) {
    col.appendChild(el('h2', 'studio-title', 'Games'));
    for (const g of groups) col.appendChild(groupBox(g, openNames));
  }
  col.hidden = false;
  document.getElementById('layout')!.classList.add('with-studio');
}
