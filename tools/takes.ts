// Gathers the facts behind the takes readiness dashboard (schemas/takes.ts) for the dev server's /__studio/takes:
// it reads studio/recordings/takes/*.json and public/games.json. Reads only, never changes anything. Dev only.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTakesReadiness, parseTakesFile, type TakesFileFacts, type TakesReadiness } from '../schemas/takes.ts';
import type { GameCard } from '../schemas/game.ts';

const TAKES_DIR = join('studio', 'recordings', 'takes');

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

/** Read every *.json takes file under studio/recordings/takes/ and parse each into facts. */
export function gatherTakesFiles(root: string): { files: TakesFileFacts[]; problems: string[] } {
  const dir = join(root, TAKES_DIR);
  const problems: string[] = [];
  const files: TakesFileFacts[] = [];
  if (!existsSync(dir)) {
    problems.push('No studio/recordings/takes/ folder yet.');
    return { files, problems };
  }
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { problems.push('Could not read studio/recordings/takes/.'); return { files, problems }; }
  for (const name of names) {
    if (!name.toLowerCase().endsWith('.json')) continue;
    const rel = `${TAKES_DIR.replace(/\\/g, '/')}/${name}`;
    try {
      const data = readJson<unknown>(join(dir, name));
      const facts = parseTakesFile(rel, data);
      if (facts) files.push(facts);
      else problems.push(`${rel}: not a recognised takes file (kind must be "quick-takes" or "episode-takes")`);
    } catch (e) {
      problems.push(`${rel}: ${(e as Error).message}`);
    }
  }
  return { files, problems };
}

/** The full readiness answer for /__studio/takes. */
export function gatherTakesReadiness(root: string): TakesReadiness {
  const asOf = new Date().toISOString();
  let cards: GameCard[] = [];
  const problems: string[] = [];
  try { cards = readJson<GameCard[]>(join(root, 'public', 'games.json')); }
  catch { problems.push('Could not read public/games.json'); }
  const { files, problems: takeProblems } = gatherTakesFiles(root);
  problems.push(...takeProblems);
  const games = cards.map((c) => ({ id: c.id, name: c.name }));
  return buildTakesReadiness(asOf, games, files, problems);
}
