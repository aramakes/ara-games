// The checklist box: for each game, what its repo, hub card and studio folder have and what is still missing.
// The dev server works it out (tools/checklist.ts → schemas/checklist.ts); this only draws it.
import type { CheckArea, CheckItem, CheckState, ChecklistResult, GameChecklist } from '../../schemas/checklist.ts';
import { el, noteLine, plural, readOpen, refreshLink, studioBox } from './box.ts';

const AREAS: [CheckArea, string][] = [['repo', 'Repo'], ['hub', 'Hub and site'], ['studio', 'Studio']];
const ORDER: Record<CheckState, number> = { warn: 0, todo: 1, unknown: 2, done: 3 };
const MARK: Record<CheckState, string> = { done: '✓', todo: '○', warn: '!', unknown: '?' };
const SAY: Record<CheckState, string> = { done: 'Done', todo: 'To do', warn: 'Look at this', unknown: 'Not checked' };

const SHOW_DONE_KEY = 'ara-hub-checklist-show-done';
const showDone = () => { try { return localStorage.getItem(SHOW_DONE_KEY) === '1'; } catch { return false; } };

export async function fetchChecklist(fresh = false): Promise<ChecklistResult | undefined> {
  const r = await fetch(`__studio/checklist${fresh ? '?fresh' : ''}`, { cache: 'no-store' });
  return r.ok ? r.json() : undefined;
}

function itemRow(i: CheckItem): HTMLLIElement {
  const li = el('li', `check ${i.state}`);
  const mark = el('span', 'mark', MARK[i.state]);
  mark.title = SAY[i.state];
  mark.setAttribute('aria-label', SAY[i.state]);
  const words = el('span', 'words');
  words.appendChild(el('span', 'label', i.label));
  if (i.detail) words.appendChild(el('span', 'detail', i.detail));
  li.append(mark, words);
  return li;
}

function gameRow(g: GameChecklist): HTMLDetailsElement {
  const warn = g.items.filter((i) => i.state === 'warn').length;
  const row = el('details', 'check-game');
  const head = el('summary');
  head.appendChild(el('span', 'name', g.name));
  const bar = el('span', 'bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', `${g.done} of ${g.total} done`);
  const fill = el('span', 'fill');
  fill.style.width = `${Math.round((g.done / Math.max(1, g.total)) * 100)}%`;
  bar.appendChild(fill);
  head.appendChild(bar);
  head.appendChild(el('span', 'count', `${g.done}/${g.total}`));
  if (warn) head.appendChild(el('span', 'warn-badge', `! ${warn}`));
  row.appendChild(head);
  for (const [area, title] of AREAS) {
    const items = g.items.filter((i) => i.area === area).sort((a, b) => ORDER[a.state] - ORDER[b.state]);
    if (!items.length) continue;
    const left = items.filter((i) => i.state !== 'done').length;
    const section = el('div', `area${left ? '' : ' all-done'}`);
    section.appendChild(el('h4', '', left ? title : `${title} · all done`));
    const ul = el('ul');
    for (const i of items) ul.appendChild(itemRow(i));
    section.appendChild(ul);
    row.appendChild(section);
  }
  return row;
}

export function checklistBox(r: ChecklistResult, openNames = readOpen()): HTMLDetailsElement {
  const all = r.games.flatMap((g) => g.items);
  const done = all.filter((i) => i.state === 'done').length;
  const warn = all.filter((i) => i.state === 'warn').length;
  const note = r.games.length ? `${done} of ${all.length} done${warn ? ` · ${plural(warn, 'thing')} to look at` : ''}` : 'Not set up yet';
  const box = studioBox({ name: 'Checklist', icon: 'icon.svg', note }, openNames);
  box.classList.add('checklist');
  box.classList.toggle('show-done', showDone());
  for (const p of r.problems) box.appendChild(noteLine(p, 'problem'));
  if (r.games.length) {
    const toggle = el('label', 'toggle');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = showDone();
    input.addEventListener('change', () => {
      box.classList.toggle('show-done', input.checked);
      try { localStorage.setItem(SHOW_DONE_KEY, input.checked ? '1' : '0'); } catch { /* fine */ }
    });
    toggle.append(input, ' Show what is done');
    box.appendChild(toggle);
  }
  for (const g of r.games) box.appendChild(gameRow(g));
  const when = new Date(r.asOf).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const foot = noteLine(`Checked at ${when}. `);
  foot.appendChild(refreshLink(box, async () => {
    const again = await fetchChecklist(true);
    if (!again) throw new Error('no answer');
    return checklistBox(again);
  }));
  box.appendChild(foot);
  return box;
}
