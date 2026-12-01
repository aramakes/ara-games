import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildChecklist, checklistConfigErrors, type GameFacts } from './checklist.ts';

// studio/ is git-ignored, so this only runs on the PC that has it.
const ON_DISK = 'studio/checklist.json';
it.skipIf(!existsSync(ON_DISK))('accepts studio/checklist.json on this PC', () => {
  expect(checklistConfigErrors(JSON.parse(readFileSync(ON_DISK, 'utf8')))).toEqual([]);
});

const complete: GameFacts = {
  id: 'particle_sandbox',
  name: 'Particle Sandbox',
  repo: { found: true, unpushed: [], dirty: 0, tests: 3, readme: true },
  site: { url: 'https://aramakes.github.io/particle-sandbox/', status: 200 },
  hub: { status: 'live', video: true },
  studio: { group: true, notebookPages: 2, sideBySide: true, notebookVsGame: true, episodeLines: 13, howIMadeIt: true, uploadText: true, timeline: true, broll: 4, finalVideos: 1 },
};

const state = (f: GameFacts, id: string) => buildChecklist(f).items.find((i) => i.id === id);

describe('checklist config', () => {
  it('accepts a good config', () => {
    expect(checklistConfigErrors({ games: [
      { id: 'ara_world', repo: '../ARA World', studio: 'ara-world', group: 'ARA World' },
      { id: 'hub', name: 'ARA Games (hub)', repo: '.', repoOnly: true },
    ] })).toEqual([]);
  });

  it('catches a missing list, bad ids, repeats, bad folders and a repoOnly with a studio', () => {
    expect(checklistConfigErrors({} as never)).toEqual(['checklist config needs a "games" list']);
    const errs = checklistConfigErrors({ games: [
      { id: 'Bad Id', repo: '' },
      { id: 'a', repo: 'x', studio: 'Ara World' },
      { id: 'a', repo: 'y' },
      { id: 'b', repo: 'z', repoOnly: true, studio: 'b' },
    ] }).join('\n');
    expect(errs).toMatch(/snake_case/);
    expect(errs).toMatch(/repo must be a folder path/);
    expect(errs).toMatch(/studio must be a folder name/);
    expect(errs).toMatch(/used twice/);
    expect(errs).toMatch(/repoOnly entry has no studio/);
  });
});

describe('buildChecklist', () => {
  it('ticks everything for a finished game', () => {
    const c = buildChecklist(complete);
    expect(c.items.filter((i) => i.state !== 'done')).toEqual([]);
    expect(c.done).toBe(c.total);
    expect(c.total).toBe(18);
  });

  it('warns about work that is only on this PC, and uncommitted changes', () => {
    const f = { ...complete, repo: { ...complete.repo, unpushed: ['people-figures', 'tag rev-1'], dirty: 2 } };
    expect(state(f, 'pushed')).toMatchObject({ state: 'warn', detail: 'Only on this PC: people-figures, tag rev-1' });
    expect(state(f, 'clean')).toMatchObject({ state: 'warn', detail: '2 uncommitted changes' });
  });

  it('only checks the repo when the folder is missing', () => {
    const f = { ...complete, repo: { ...complete.repo, found: false } };
    const repo = buildChecklist(f).items.filter((i) => i.area === 'repo');
    expect(repo).toEqual([{ id: 'repo', area: 'repo', label: 'Repo on this PC', state: 'todo', detail: 'Folder not found' }]);
  });

  it('flags a hub card that says soon for a site that is up, and live for one that is down', () => {
    expect(state({ ...complete, hub: { status: 'soon', video: false } }, 'status')?.state).toBe('warn');
    expect(state({ ...complete, site: { status: 404 } }, 'status')).toMatchObject({ state: 'warn', detail: 'The hub says live, but the site answers 404' });
    expect(state({ ...complete, site: { status: 404 } }, 'site')).toMatchObject({ state: 'todo', detail: 'Answers 404' });
    expect(state({ ...complete, site: { status: 404 }, hub: { status: 'soon', video: false } }, 'status')?.state).toBe('done');
  });

  it('marks a site it could not check as unknown, and does not count it as done', () => {
    const f = { ...complete, site: { status: null, note: 'Hosted outside GitHub Pages' } };
    expect(state(f, 'site')).toMatchObject({ state: 'unknown', detail: 'Hosted outside GitHub Pages' });
    expect(state(f, 'status')?.state).toBe('unknown');
    expect(buildChecklist(f).done).toBe(buildChecklist(complete).done - 2);
  });

  it('lists a game with no hub card and no studio folder as all to do there', () => {
    const c = buildChecklist({ ...complete, hub: null, studio: null });
    expect(c.items.find((i) => i.id === 'card')).toMatchObject({ state: 'todo', detail: 'Not in games.json' });
    const studio = c.items.filter((i) => i.area === 'studio');
    expect(studio.length).toBe(9);
    for (const i of studio) expect(i).toMatchObject({ state: 'todo', detail: 'No studio folder' });
  });

  it('says what is missing in the studio', () => {
    const f = { ...complete, studio: { ...complete.studio!, notebookPages: 0, sideBySide: false, finalVideos: 0 } };
    expect(state(f, 'notebook')).toMatchObject({ state: 'todo', detail: 'None in its img folder' });
    expect(state(f, 'side-by-side')).toMatchObject({ state: 'todo', detail: 'No compare image yet' });
    expect(state(f, 'final')?.state).toBe('todo');
    expect(state(complete, 'notebook')?.detail).toBe('2 pages');
  });

  it('does not show a to-do note on an item that is done', () => {
    expect(state(complete, 'group')).toEqual({ id: 'group', area: 'studio', label: 'In the studio list', state: 'done', detail: undefined });
    expect(state(complete, 'side-by-side')?.detail).toBeUndefined();
    expect(state(complete, 'broll')?.detail).toBe('4 clips');
    expect(state({ ...complete, studio: { ...complete.studio!, group: false } }, 'group')?.detail).toBe('Not in studio/episodes.json');
  });

  it('counts an episode only when it has lines, not just links to its screens', () => {
    expect(state(complete, 'episode')).toMatchObject({ state: 'done', detail: '13 lines' });
    const empty = { ...complete, studio: { ...complete.studio!, episodeLines: 0 } };
    expect(state(empty, 'episode')).toMatchObject({ state: 'todo', detail: 'Screens linked, but episode.js has no lines yet' });
    const unlinked = { ...complete, studio: { ...complete.studio!, notebookVsGame: false } };
    expect(state(unlinked, 'episode')).toMatchObject({ state: 'todo', detail: 'No episode screens in studio/episodes.json' });
  });

  it('checks only the repo for a repo-only entry', () => {
    const c = buildChecklist({ ...complete, repoOnly: true });
    expect(new Set(c.items.map((i) => i.area))).toEqual(new Set(['repo']));
    expect(c.total).toBe(5);
  });
});
