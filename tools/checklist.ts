// Gathers the facts behind the studio checklist (schemas/checklist.ts) for the dev server's /__studio/checklist:
// each game's repo (git), its hub card (public/games.json), its studio folder and recordings, and whether its site is up.
// Reads only: it runs git status / for-each-ref / ls-remote and never changes a repo. Dev only.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { runInNewContext } from 'node:vm';
import { buildChecklist, checklistConfigErrors, type ChecklistConfig, type ChecklistGame, type ChecklistResult, type GameFacts } from '../schemas/checklist.ts';
import type { GameCard } from '../schemas/game.ts';

const run = promisify(execFile);
const SKIP = new Set(['node_modules', '.git', 'dist', 'out', '.next', 'coverage']);

type Link = { label: string };
type Group = { name: string; links: Link[]; episodes?: { name: string; links: Link[] }[] };

export type { ChecklistResult };

const git = async (dir: string, ...args: string[]) =>
  (await run('git', ['-C', dir, ...args], { timeout: 15000, windowsHide: true })).stdout;

/** Files under `dir` (skipping node_modules and build folders) whose name matches. */
function countFiles(dir: string, match: RegExp, depth = 6): number {
  let n = 0;
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return 0; }
  for (const name of names) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    let isDir = false;
    try { isDir = statSync(p).isDirectory(); } catch { continue; }
    if (isDir) { if (depth > 0) n += countFiles(p, match, depth - 1); }
    else if (match.test(name)) n++;
  }
  return n;
}

const listDir = (dir: string) => { try { return readdirSync(dir); } catch { return []; } };

/** How many lines (items) a studio episode.js has. It only sets window.EPISODE, so it runs in an empty sandbox. */
export function episodeLines(file: string): number {
  try {
    const sandbox: { window: { EPISODE?: { items?: unknown } } } = { window: {} };
    runInNewContext(readFileSync(file, 'utf8'), sandbox, { timeout: 1000 });
    const items = sandbox.window.EPISODE?.items;
    return Array.isArray(items) ? items.length : 0;
  } catch {
    return 0; // missing or not readable: no lines
  }
}

async function repoFacts(dir: string): Promise<GameFacts['repo']> {
  if (!existsSync(join(dir, '.git'))) return { found: false, unpushed: [], dirty: 0, tests: 0, readme: false };
  const unpushed: string[] = [];
  let dirty = 0;
  try {
    const refs = await git(dir, 'for-each-ref', '--format=%(refname:short)|%(upstream:short)|%(upstream:track)', 'refs/heads');
    for (const line of refs.split('\n').filter(Boolean)) {
      const [name, upstream, track] = line.split('|');
      if (!upstream) unpushed.push(name);
      else if (track.includes('ahead')) unpushed.push(`${name} ${track.replace(/[[\]]/g, '')}`);
    }
    dirty = (await git(dir, 'status', '--porcelain')).split('\n').filter(Boolean).length;
  } catch { /* not readable: leave as found, nothing listed */ }
  try {
    // tags that GitHub does not have (asks GitHub, so it can be slow or offline: then tags are skipped)
    const local = (await git(dir, 'tag')).split('\n').filter(Boolean);
    if (local.length) {
      const remote = new Set((await git(dir, 'ls-remote', '--tags', 'origin')).split('\n').map((l) => l.split('refs/tags/')[1]?.replace(/\^\{\}$/, '')).filter(Boolean));
      for (const t of local) if (!remote.has(t)) unpushed.push(`tag ${t}`);
    }
  } catch { /* offline */ }
  return { found: true, unpushed, dirty, tests: countFiles(dir, /\.test\.[cm]?[jt]sx?$/), readme: existsSync(join(dir, 'README.md')) };
}

async function siteFacts(url: string | undefined): Promise<GameFacts['site']> {
  if (!url) return { status: null, note: 'No site address' };
  if (!/^https:\/\/[a-z0-9-]+\.github\.io\//i.test(url)) return { url, status: null, note: 'Hosted outside GitHub Pages: not checked' };
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8000), cache: 'no-store' });
    return { url, status: r.status };
  } catch {
    return { url, status: null, note: 'No answer (offline?)' };
  }
}

function studioFacts(root: string, slug: string | undefined, group: Group | undefined): GameFacts['studio'] {
  if (!slug || !existsSync(join(root, 'studio', slug))) return null;
  const links = [...(group?.links ?? []), ...(group?.episodes ?? []).flatMap((e) => e.links)];
  const episode = (name: string) => !!group?.episodes?.some((e) => e.name.toLowerCase() === name.toLowerCase() && e.links.length > 0);
  const rec = join(root, 'studio', 'recordings');
  const starts = (dir: string) => listDir(dir).filter((n) => n.startsWith(slug) && n.toLowerCase().endsWith('.mp4')).length;
  return {
    group: !!group,
    notebookPages: listDir(join(root, 'studio', slug, 'img')).filter((n) => /^(page\d+|nb-[^.]+)\.(jpe?g|png)$/i.test(n)).length,
    sideBySide: countFiles(join(root, 'studio', slug), /^compare[^.]*\.png$/i, 2) > 0,
    notebookVsGame: episode('Notebook vs Game'),
    episodeLines: episodeLines(join(root, 'studio', slug, 'episode.js')),
    howIMadeIt: episode('How I made it'),
    uploadText: links.some((l) => /upload text/i.test(l.label)),
    timeline: existsSync(join(rec, `timeline-${slug}.mp4`)),
    broll: starts(join(rec, 'broll')),
    finalVideos: starts(join(rec, 'final')) + starts(join(rec, 'final', 'shorts')),
  };
}

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

export async function gatherChecklist(root: string): Promise<ChecklistResult> {
  const asOf = new Date().toISOString();
  let config: ChecklistConfig;
  try { config = readJson<ChecklistConfig>(join(root, 'studio', 'checklist.json')); }
  catch { return { asOf, problems: ['No studio/checklist.json yet: it lists each game\'s repo and studio folder.'], games: [] }; }
  const problems = checklistConfigErrors(config);
  if (problems.length) return { asOf, problems, games: [] };
  let cards: GameCard[] = [];
  let groups: Group[] = [];
  try { cards = readJson<GameCard[]>(join(root, 'public', 'games.json')); } catch { problems.push('Could not read public/games.json'); }
  try { groups = readJson<{ groups: Group[] }>(join(root, 'studio', 'episodes.json')).groups ?? []; } catch { problems.push('Could not read studio/episodes.json'); }
  const games = await Promise.all(config.games.map(async (g: ChecklistGame) => {
    const card = cards.find((c) => c.id === g.id);
    const name = g.name ?? card?.name ?? g.id;
    const group = groups.find((x) => x.name === (g.group ?? name));
    const [repo, site] = await Promise.all([repoFacts(resolve(root, g.repo)), g.repoOnly ? Promise.resolve({ status: null }) : siteFacts(card?.url)]);
    return buildChecklist({
      id: g.id, name, repoOnly: g.repoOnly, repo, site,
      hub: card ? { status: card.status, video: !!card.video } : null,
      studio: studioFacts(root, g.studio, group),
    });
  }));
  return { asOf, problems, games };
}
