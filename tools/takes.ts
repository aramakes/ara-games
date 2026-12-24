// Gathers the facts behind the takes readiness dashboard (schemas/takes.ts) for the dev server's /__studio/takes:
// it reads studio/recordings/takes/*.json and public/games.json. Reads only, never changes anything. Dev only.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTakesReadiness, parseTakesFile, type TakesFileFacts, type TakesReadiness } from '../schemas/takes.ts';

export type { TakesReadiness };

export type TakesRequest = {
  method?: string;
  url?: string;
  socket: { remoteAddress?: string };
};

export type TakesResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

export type TakesMiddlewareOptions = {
  isLocal?: (addr?: string) => boolean;
  gather?: (root: string) => TakesReadiness;
  now?: () => number;
  ttlMs?: number;
};

const TAKES_DIR = join('studio', 'recordings', 'takes');
const LOCAL_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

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
  try { names = readdirSync(dir).sort(); } catch { problems.push('Could not read studio/recordings/takes/.'); return { files, problems }; }
  for (const name of names) {
    if (!name.toLowerCase().endsWith('.json')) continue;
    const rel = `${TAKES_DIR.replace(/\\/g, '/')}/${name}`;
    try {
      const data = readJson(join(dir, name));
      const facts = parseTakesFile(rel, data);
      if (facts) files.push(facts);
      else problems.push(`${rel}: not a recognised takes file (kind must be "quick-takes" or "episode-takes")`);
    } catch (e) {
      problems.push(`${rel}: ${(e as Error).message}`);
    }
  }
  return { files, problems };
}

function readGamesList(root: string, problems: string[]): { id: string; name: string }[] {
  let raw: unknown;
  try {
    raw = readJson(join(root, 'public', 'games.json'));
  } catch {
    problems.push('Could not read public/games.json');
    return [];
  }
  if (!Array.isArray(raw)) {
    problems.push('Malformed public/games.json: expected a JSON array of games');
    return [];
  }
  const games: { id: string; name: string }[] = [];
  raw.forEach((entry, i) => {
    if (!entry || typeof entry !== 'object') {
      problems.push(`Malformed public/games.json: games[${i}] is not an object`);
      return;
    }
    const { id, name } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || !id || typeof name !== 'string') {
      problems.push(`Malformed public/games.json: games[${i}] must have string id and name`);
      return;
    }
    games.push({ id, name });
  });
  return games;
}

/** The full readiness answer for /__studio/takes. */
export function gatherTakesReadiness(root: string): TakesReadiness {
  const asOf = new Date().toISOString();
  const problems: string[] = [];
  const games = readGamesList(root, problems);
  const { files, problems: takeProblems } = gatherTakesFiles(root);
  problems.push(...takeProblems);
  return buildTakesReadiness(asOf, games, files, problems);
}

/** Request handler for the read-only, localhost-only /__studio/takes endpoint. */
export function createTakesMiddleware(root: string, options: TakesMiddlewareOptions = {}) {
  const isLocal = options.isLocal ?? ((addr?: string) => LOCAL_ADDRS.has(addr ?? ''));
  const gather = options.gather ?? gatherTakesReadiness;
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? 60_000;
  let cached: { at: number; result: TakesReadiness } | undefined;

  const sendJson = (res: TakesResponse, status: number, body: unknown, headOnly = false) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(headOnly ? undefined : JSON.stringify(body));
  };

  return (req: TakesRequest, res: TakesResponse): void => {
    if (!isLocal(req.socket.remoteAddress)) {
      res.statusCode = 403;
      res.end('this PC only');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }
    const headOnly = req.method === 'HEAD';
    try {
      const fresh = new URL(req.url ?? '/', 'http://localhost').searchParams.has('fresh');
      const currentTime = now();
      if (fresh || !cached || currentTime - cached.at > ttlMs) {
        cached = { at: currentTime, result: gather(root) };
      }
      sendJson(res, 200, cached.result, headOnly);
    } catch (e) {
      cached = undefined;
      const message = e instanceof Error ? e.message : String(e);
      const fallback: TakesReadiness = {
        asOf: new Date(now()).toISOString(),
        problems: [`Could not read takes readiness: ${message}`],
        games: [],
      };
      sendJson(res, 500, fallback, headOnly);
    }
  };
}
