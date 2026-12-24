// The takes readiness box: for each game, which voice takes exist, what format, and what is still missing.
// The dev server works it out (tools/takes.ts → schemas/takes.ts); this only draws it.
import type { TakeLine, TakesFileFacts, TakesGameReadiness, TakesReadiness } from '../../schemas/takes.ts';
import { el, noteLine, plural, readOpen, refreshLink, studioBox } from './box.ts';

export async function fetchTakes(fresh = false): Promise<TakesReadiness | undefined> {
  const r = await fetch(`__studio/takes${fresh ? '?fresh' : ''}`, { cache: 'no-store' });
  return r.ok ? r.json() : undefined;
}

const FORMAT_LABEL: Record<TakesFileFacts['format'], string> = {
  'quick-takes': 'quick-takes',
  'episode-takes': 'episode-takes',
  unknown: 'unknown',
};

function lineRow(l: TakeLine): HTMLLIElement {
  const li = el('li', `take-line ${l.hasAudio ? 'has-audio' : 'no-audio'}`);
  const mark = el('span', 'mark', l.hasAudio ? '✓' : '○');
  mark.title = l.hasAudio ? 'Has audio' : 'No audio';
  const words = el('span', 'words');
  words.appendChild(el('span', 'label', l.label ?? l.key));
  if (l.text) words.appendChild(el('span', 'detail', `“${l.text}”`));
  else if (!l.hasAudio) words.appendChild(el('span', 'detail', 'no audio recorded'));
  li.append(mark, words);
  return li;
}

function fileBlock(f: TakesFileFacts): HTMLDetailsElement {
  const row = el('details', 'takes-file');
  const head = el('summary');
  head.appendChild(el('span', 'format', FORMAT_LABEL[f.format]));
  head.appendChild(el('span', 'path', f.path));
  const counts = el('span', 'count', `${f.audioCount}/${f.lines.length} audio`);
  head.appendChild(counts);
  row.appendChild(head);
  const ul = el('ul', 'take-lines');
  for (const l of f.lines) ul.appendChild(lineRow(l));
  row.appendChild(ul);
  if (f.recorded) {
    const when = new Date(f.recorded).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    row.appendChild(noteLine(`Recorded ${when}`));
  }
  return row;
}

function gameRow(g: TakesGameReadiness): HTMLDetailsElement {
  const row = el('details', 'takes-game');
  const head = el('summary');
  head.appendChild(el('span', 'name', g.name));
  const badges = el('span', 'badges');
  if (g.hasQuickTakes) badges.appendChild(el('span', 'pill quick', 'quick-takes'));
  if (g.hasEpisodeTakes) badges.appendChild(el('span', 'pill episode', 'episode-takes'));
  if (g.readyForAssembly) badges.appendChild(el('span', 'pill ready', 'ready to assemble'));
  head.appendChild(badges);
  row.appendChild(head);
  if (g.missing.length) {
    for (const m of g.missing) row.appendChild(noteLine(m, 'missing'));
  }
  for (const f of g.files) row.appendChild(fileBlock(f));
  if (!g.files.length) row.appendChild(noteLine('No takes files found for this game.'));
  return row;
}

export function takesBox(r: TakesReadiness, openNames = readOpen()): HTMLDetailsElement {
  const totalFiles = r.games.reduce((n, g) => n + g.files.length, 0);
  const ready = r.games.filter((g) => g.readyForAssembly).length;
  const note = totalFiles
    ? `${plural(totalFiles, 'takes file')} · ${ready} ready to assemble`
    : 'No takes files yet';
  const box = studioBox({ name: 'Takes readiness', icon: 'icon.svg', note }, openNames);
  box.classList.add('takes-readiness');
  for (const p of r.problems) box.appendChild(noteLine(p, 'problem'));
  for (const g of r.games) box.appendChild(gameRow(g));
  const when = new Date(r.asOf).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const foot = noteLine(`Checked at ${when}. `);
  foot.appendChild(refreshLink(box, async () => {
    const again = await fetchTakes(true);
    if (!again) throw new Error('no answer');
    return takesBox(again);
  }));
  box.appendChild(foot);
  return box;
}
