// The building blocks of the studio column: a collapsible box (remembers whether it is open) and a link row.
export type StudioLink = { label: string; path: string; note?: string };
// A game's links: the ones for the whole game first, then each episode (video) with its own links indented under it.
export type StudioEpisode = { name: string; note?: string; links: StudioLink[] };
export type StudioGroup = { name: string; icon?: string; accent?: string; note?: string; links: StudioLink[]; episodes?: StudioEpisode[] };

// Which boxes are open is remembered in this browser only (a convenience: everything works without it).
const OPEN_KEY = 'ara-hub-studio-open';
export const readOpen = (): string[] => {
  try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '["Checklist","Flow & Veo Studio","Finished videos"]'); } catch { return []; }
};
const saveOpen = (names: string[]) => { try { localStorage.setItem(OPEN_KEY, JSON.stringify(names)); } catch { /* fine */ } };

/** A small element with a class and text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export const plural = (n: number, word: string) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;

/** A collapsible box with an icon, a title and a one-line note. Its contents go after the summary. */
export function studioBox(g: Pick<StudioGroup, 'name' | 'icon' | 'note' | 'accent'>, openNames = readOpen()): HTMLDetailsElement {
  const box = el('details', 'studio-group');
  if (g.accent) box.style.setProperty('--accent', g.accent);
  box.open = openNames.includes(g.name);
  box.addEventListener('toggle', () => {
    const now = new Set(readOpen());
    if (box.open) now.add(g.name); else now.delete(g.name);
    saveOpen([...now]);
  });
  const head = el('summary', 'head');
  if (g.icon) { const img = el('img'); img.src = g.icon; img.alt = ''; head.appendChild(img); }
  const title = el('div', 'title');
  title.append(el('h2', '', g.name), el('p', 'note', g.note ?? ''));
  head.appendChild(title);
  box.appendChild(head);
  return box;
}

export function studioLink(l: StudioLink): HTMLAnchorElement {
  const a = el('a', 'link');
  a.href = l.path;
  a.append(el('b', '', l.label), el('span', '', l.note ?? ''));
  return a;
}

/** A game's box from studio/episodes.json: its own links, then each episode with its links under it. */
export function groupBox(g: StudioGroup, openNames: string[]): HTMLDetailsElement {
  const box = studioBox(g, openNames);
  for (const l of g.links) box.appendChild(studioLink(l));
  for (const ep of g.episodes ?? []) {
    const wrap = el('div', 'episode');
    wrap.appendChild(el('h3', '', ep.name));
    if (ep.note) wrap.appendChild(el('p', 'episode-note', ep.note));
    for (const l of ep.links) {
      const a = studioLink(l);
      a.classList.add('child');
      wrap.appendChild(a);
    }
    box.appendChild(wrap);
  }
  return box;
}

/** A sub-heading inside a box. */
export const subhead = (text: string) => el('h3', 'sub', text);

/** A muted line of text inside a box. */
export const noteLine = (text: string, cls = '') => el('p', `line ${cls}`.trim(), text);

/** A "Refresh" link that runs `again` and swaps the box for the new one. */
export function refreshLink(box: HTMLElement, again: () => Promise<HTMLElement>): HTMLAnchorElement {
  const a = el('a', 'refresh', 'Refresh');
  a.href = '#';
  a.addEventListener('click', async (e) => {
    e.preventDefault();
    a.textContent = 'Fetching…';
    try { box.replaceWith(await again()); } catch { a.textContent = 'Refresh (failed)'; }
  });
  return a;
}
