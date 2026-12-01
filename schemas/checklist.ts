// The studio checklist: for each game, what its repo, hub card and studio folder have, and what is still missing.
// The dev server gathers the facts (tools/checklist.ts: git, files, the live site); buildChecklist turns them into
// the list the studio column shows. studio/checklist.json says where each game's repo and studio folder are, and
// checklistConfigErrors checks it. Dev only: studio/ is git-ignored and the public site never shows this.

export type CheckState = 'done' | 'todo' | 'warn' | 'unknown';
export type CheckArea = 'repo' | 'hub' | 'studio';
export type CheckItem = { id: string; area: CheckArea; label: string; state: CheckState; detail?: string };
export type GameChecklist = { id: string; name: string; items: CheckItem[]; done: number; total: number };
/** What /__studio/checklist answers. */
export type ChecklistResult = { asOf: string; problems: string[]; games: GameChecklist[] };

/** One line of studio/checklist.json. */
export type ChecklistGame = {
  id: string; // the game's id in public/games.json, or any snake_case id for a repo-only entry
  name?: string; // shown in the list; defaults to the games.json name
  repo: string; // the repo folder, relative to this hub (for example "../ARA World")
  studio?: string; // the game's folder under studio/ (for example "ara-world")
  group?: string; // its group name in studio/episodes.json; defaults to the name
  repoOnly?: true; // only check the repo (the hub itself)
};
export type ChecklistConfig = { games: ChecklistGame[] };

/** What the dev server found for one game. */
export type GameFacts = {
  id: string;
  name: string;
  repoOnly?: boolean;
  repo: { found: boolean; unpushed: string[]; dirty: number; tests: number; readme: boolean };
  // status null: not checked (no URL, not on GitHub Pages, or no answer); note says why
  site: { url?: string; status: number | null; note?: string };
  hub: { status: 'live' | 'soon'; video: boolean } | null; // null: no card in games.json
  studio: {
    group: boolean;
    notebookPages: number;
    sideBySide: boolean;
    notebookVsGame: boolean; // the studio list links its Notebook vs Game screens
    episodeLines: number; // lines in <game>/episode.js (0 when it has none, or there is no file)
    howIMadeIt: boolean;
    uploadText: boolean;
    timeline: boolean;
    broll: number;
    finalVideos: number;
  } | null; // null: no studio folder for this game
};

const ID = /^[a-z][a-z0-9_]*$/;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

export function checklistConfigErrors(c: ChecklistConfig): string[] {
  if (!c || typeof c !== 'object' || !Array.isArray(c.games)) return ['checklist config needs a "games" list'];
  const out: string[] = [];
  const seen = new Set<string>();
  c.games.forEach((g, i) => {
    const at = `games[${i}]${g && typeof g.id === 'string' ? ` (${g.id})` : ''}`;
    if (!g || typeof g !== 'object') { out.push(`${at}: not an object`); return; }
    if (typeof g.id !== 'string' || !ID.test(g.id)) out.push(`${at}: id must be snake_case`);
    else if (seen.has(g.id)) out.push(`${at}: id is used twice`);
    else seen.add(g.id);
    if (typeof g.repo !== 'string' || !g.repo.trim()) out.push(`${at}: repo must be a folder path`);
    if (g.studio !== undefined && (typeof g.studio !== 'string' || !SLUG.test(g.studio))) out.push(`${at}: studio must be a folder name like "ara-world"`);
    if (g.name !== undefined && (typeof g.name !== 'string' || !g.name.trim())) out.push(`${at}: name must be text`);
    if (g.group !== undefined && (typeof g.group !== 'string' || !g.group.trim())) out.push(`${at}: group must be text`);
    if (g.repoOnly !== undefined && g.repoOnly !== true) out.push(`${at}: repoOnly is true or left out`);
    if (g.repoOnly && g.studio !== undefined) out.push(`${at}: a repoOnly entry has no studio folder`);
  });
  return out;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const yes = (ok: boolean, detail?: string): Pick<CheckItem, 'state' | 'detail'> => ({ state: ok ? 'done' : 'todo', detail });

function repoItems(f: GameFacts): CheckItem[] {
  const r = f.repo;
  if (!r.found) return [{ id: 'repo', area: 'repo', label: 'Repo on this PC', state: 'todo', detail: 'Folder not found' }];
  return [
    { id: 'repo', area: 'repo', label: 'Repo on this PC', state: 'done' },
    { id: 'pushed', area: 'repo', label: 'Everything on GitHub',
      ...(r.unpushed.length ? { state: 'warn' as const, detail: `Only on this PC: ${r.unpushed.join(', ')}` } : { state: 'done' as const }) },
    { id: 'clean', area: 'repo', label: 'No uncommitted changes',
      ...(r.dirty ? { state: 'warn' as const, detail: plural(r.dirty, 'uncommitted change') } : { state: 'done' as const }) },
    { id: 'tests', area: 'repo', label: 'Tests', ...yes(r.tests > 0, r.tests ? plural(r.tests, 'test file') : 'No test files') },
    { id: 'readme', area: 'repo', label: 'README', ...yes(r.readme) },
  ];
}

function hubItems(f: GameFacts): CheckItem[] {
  const live = f.site.status === 200;
  const site: CheckItem = f.site.status === null
    ? { id: 'site', area: 'hub', label: 'Site is up', state: 'unknown', detail: f.site.note ?? 'Not checked' }
    : { id: 'site', area: 'hub', label: 'Site is up', ...yes(live, live ? undefined : `Answers ${f.site.status}`) };
  if (!f.hub) return [{ id: 'card', area: 'hub', label: 'Card in the hub', state: 'todo', detail: 'Not in games.json' }, site];
  let status: CheckItem = { id: 'status', area: 'hub', label: 'Hub status matches the site', state: 'done', detail: `Marked ${f.hub.status}` };
  if (f.site.status === null) status = { ...status, state: 'unknown' };
  else if (live && f.hub.status === 'soon') status = { ...status, state: 'warn', detail: 'The site is up, but the hub says soon' };
  else if (!live && f.hub.status === 'live') status = { ...status, state: 'warn', detail: `The hub says live, but the site answers ${f.site.status}` };
  return [
    { id: 'card', area: 'hub', label: 'Card in the hub', state: 'done' },
    site,
    status,
    { id: 'video', area: 'hub', label: 'Video link on the card', ...yes(f.hub.video, f.hub.video ? undefined : 'No video in games.json yet') },
  ];
}

function studioItems(f: GameFacts): CheckItem[] {
  const s = f.studio;
  // `done` is shown when the item is done (a count), `todo` when it isn't; with no studio folder every item says so.
  const item = (id: string, label: string, ok: boolean, text: { done?: string; todo?: string } = {}): CheckItem =>
    ({ id, area: 'studio', label, ...yes(ok, s === null ? 'No studio folder' : ok ? text.done : text.todo) });
  return [
    item('group', 'In the studio list', !!s?.group, { todo: 'Not in studio/episodes.json' }),
    item('notebook', 'Her notebook pages', (s?.notebookPages ?? 0) > 0,
      { done: plural(s?.notebookPages ?? 0, 'page'), todo: 'None in its img folder' }),
    item('side-by-side', 'Notebook vs game side-by-side', !!s?.sideBySide, { todo: 'No compare image yet' }),
    // done only when the screens are linked AND episode.js has her lines: links alone are just an empty episode
    item('episode', 'Notebook vs Game episode', !!s?.notebookVsGame && (s?.episodeLines ?? 0) > 0, {
      done: plural(s?.episodeLines ?? 0, 'line'),
      todo: !s?.notebookVsGame ? 'No episode screens in studio/episodes.json'
        : 'Screens linked, but episode.js has no lines yet',
    }),
    item('how', 'How I made it episode', !!s?.howIMadeIt),
    item('upload', 'Upload text', !!s?.uploadText),
    item('timeline', 'Timeline recording', !!s?.timeline),
    item('broll', 'B-roll clips', (s?.broll ?? 0) > 0, { done: plural(s?.broll ?? 0, 'clip') }),
    item('final', 'Finished video', (s?.finalVideos ?? 0) > 0, { done: plural(s?.finalVideos ?? 0, 'video') }),
  ];
}

export function buildChecklist(f: GameFacts): GameChecklist {
  const items = f.repoOnly ? repoItems(f) : [...repoItems(f), ...hubItems(f), ...studioItems(f)];
  return { id: f.id, name: f.name, items, done: items.filter((i) => i.state === 'done').length, total: items.length };
}
