import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTakesMiddleware,
  gatherTakesReadiness,
  type TakesReadiness,
  type TakesResponse,
} from './takes.ts';

const tempDirs: string[] = [];

function makeRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ara-takes-test-'));
  tempDirs.push(dir);
  mkdirSync(join(dir, 'public'), { recursive: true });
  mkdirSync(join(dir, 'studio', 'recordings', 'takes'), { recursive: true });
  return dir;
}

function makeRes() {
  const headers = new Map<string, string>();
  let body: string | undefined;
  const res: TakesResponse = {
    statusCode: 200,
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    end(chunk) { body = chunk; },
  };
  return {
    res,
    headers,
    getBody: () => body,
    json: () => JSON.parse(body ?? '') as Record<string, unknown>,
  };
}

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe('gatherTakesReadiness', () => {
  it('gathers multiple takes files in sorted order without contradictory missing messages', () => {
    const root = makeRoot();
    writeFileSync(join(root, 'public', 'games.json'), JSON.stringify([{ id: 'ara_world', name: 'ARA World' }]));
    const takesDir = join(root, 'studio', 'recordings', 'takes');
    writeFileSync(join(takesDir, 'ara-world-b-takes.json'), JSON.stringify({
      kind: 'episode-takes',
      ep: 'ara_world',
      lines: { open: { audio: 'base64data', label: 'Opening' } },
    }));
    writeFileSync(join(takesDir, 'ara-world-a-takes.json'), JSON.stringify({
      kind: 'episode-takes',
      ep: 'ara_world',
      lines: {},
    }));

    const r = gatherTakesReadiness(root);
    expect(r.problems).toEqual([]);
    const game = r.games.find((g) => g.id === 'ara_world')!;
    expect(game.files.map((f) => f.path)).toEqual([
      'studio/recordings/takes/ara-world-a-takes.json',
      'studio/recordings/takes/ara-world-b-takes.json',
    ]);
    expect(game.readyForAssembly).toBe(true);
    expect(game.missing).toEqual([]);
  });

  it('reports malformed non-array games.json as a problem instead of throwing', () => {
    const root = makeRoot();
    writeFileSync(join(root, 'public', 'games.json'), JSON.stringify({ not: 'an array' }));
    writeFileSync(join(root, 'studio', 'recordings', 'takes', 'ara-world-takes.json'), JSON.stringify({
      kind: 'quick-takes',
      ep: 'ara_world',
      takes: { open: { audio: 'abc', text: 'Hi' } },
    }));

    const r = gatherTakesReadiness(root);
    expect(r.problems.some((p) => p.includes('Malformed public/games.json'))).toBe(true);
    expect(r.games.map((g) => g.id)).toEqual(['ara_world']);
  });

  it('skips invalid entries inside games.json and reports them as problems', () => {
    const root = makeRoot();
    writeFileSync(join(root, 'public', 'games.json'), JSON.stringify([
      null,
      { id: '', name: 'Blank' },
      { id: 'ara_world', name: 'ARA World' },
    ]));

    const r = gatherTakesReadiness(root);
    expect(r.problems).toHaveLength(2);
    expect(r.problems[0]).toContain('games[0]');
    expect(r.problems[1]).toContain('games[1]');
    expect(r.games.map((g) => g.id)).toEqual(['ara_world']);
  });

  it('reports invalid JSON syntax in games.json and invalid takes files', () => {
    const root = makeRoot();
    writeFileSync(join(root, 'public', 'games.json'), '{bad json');
    writeFileSync(join(root, 'studio', 'recordings', 'takes', 'broken-takes.json'), '{nope');
    writeFileSync(join(root, 'studio', 'recordings', 'takes', 'other.json'), JSON.stringify({ kind: 'other' }));

    const r = gatherTakesReadiness(root);
    expect(r.problems.some((p) => p.includes('Could not read public/games.json'))).toBe(true);
    expect(r.problems.some((p) => p.includes('broken-takes.json'))).toBe(true);
    expect(r.problems.some((p) => p.includes('not a recognised takes file'))).toBe(true);
  });

  it('reports when studio/recordings/takes/ is missing', () => {
    const root = makeRoot();
    rmSync(join(root, 'studio', 'recordings', 'takes'), { recursive: true, force: true });
    writeFileSync(join(root, 'public', 'games.json'), JSON.stringify([]));

    const r = gatherTakesReadiness(root);
    expect(r.problems).toContain('No studio/recordings/takes/ folder yet.');
  });
});

describe('createTakesMiddleware', () => {
  const sample: TakesReadiness = { asOf: '2026-12-24T00:00:00.000Z', problems: [], games: [] };

  it('rejects non-local requests with 403', () => {
    const gather = vi.fn(() => sample);
    const handler = createTakesMiddleware('/tmp', { gather });
    const out = makeRes();

    handler({ method: 'GET', url: '/', socket: { remoteAddress: '203.0.113.10' } }, out.res);

    expect(out.res.statusCode).toBe(403);
    expect(out.getBody()).toBe('this PC only');
    expect(gather).not.toHaveBeenCalled();
  });

  it('rejects unsupported HTTP methods with 405 and Allow header', () => {
    const gather = vi.fn(() => sample);
    const handler = createTakesMiddleware('/tmp', { gather });

    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const out = makeRes();
      handler({ method, url: '/', socket: { remoteAddress: '127.0.0.1' } }, out.res);
      expect(out.res.statusCode).toBe(405);
      expect(out.headers.get('allow')).toBe('GET, HEAD');
      expect(out.json()).toEqual({ error: 'Method not allowed' });
    }
    expect(gather).not.toHaveBeenCalled();
  });

  it('supports HEAD without sending a body', () => {
    const gather = vi.fn(() => sample);
    const handler = createTakesMiddleware('/tmp', { gather });
    const out = makeRes();

    handler({ method: 'HEAD', url: '/', socket: { remoteAddress: '127.0.0.1' } }, out.res);

    expect(out.res.statusCode).toBe(200);
    expect(out.headers.get('content-type')).toBe('application/json');
    expect(out.headers.get('cache-control')).toBe('no-store');
    expect(out.getBody()).toBeUndefined();
    expect(gather).toHaveBeenCalledTimes(1);
  });

  it('caches GET responses until TTL expires or ?fresh is requested', () => {
    let time = 1_000;
    let count = 0;
    const gather = vi.fn(() => ({ ...sample, problems: [`run ${++count}`] }));
    const handler = createTakesMiddleware('/tmp', { gather, now: () => time, ttlMs: 60_000 });

    const r1 = makeRes();
    handler({ method: 'GET', url: '/', socket: { remoteAddress: '127.0.0.1' } }, r1.res);
    expect(r1.json().problems).toEqual(['run 1']);

    time += 10_000;
    const r2 = makeRes();
    handler({ method: 'GET', url: '/', socket: { remoteAddress: '127.0.0.1' } }, r2.res);
    expect(r2.json().problems).toEqual(['run 1']);
    expect(gather).toHaveBeenCalledTimes(1);

    const r3 = makeRes();
    handler({ method: 'GET', url: '/?fresh', socket: { remoteAddress: '127.0.0.1' } }, r3.res);
    expect(r3.json().problems).toEqual(['run 2']);
    expect(gather).toHaveBeenCalledTimes(2);
  });

  it('catches gather errors, returns 500 JSON problems, clears cache, and recovers', () => {
    let shouldThrow = true;
    const gather = vi.fn(() => {
      if (shouldThrow) throw new Error('disk offline');
      return sample;
    });
    const handler = createTakesMiddleware('/tmp', {
      gather,
      now: () => Date.parse('2026-12-24T08:00:00.000Z'),
    });

    const fail = makeRes();
    handler({ method: 'GET', url: '/', socket: { remoteAddress: '127.0.0.1' } }, fail.res);
    expect(fail.res.statusCode).toBe(500);
    expect(fail.headers.get('content-type')).toBe('application/json');
    expect(fail.headers.get('cache-control')).toBe('no-store');
    expect(fail.json()).toEqual({
      asOf: '2026-12-24T08:00:00.000Z',
      problems: ['Could not read takes readiness: disk offline'],
      games: [],
    });

    shouldThrow = false;
    const ok = makeRes();
    handler({ method: 'GET', url: '/', socket: { remoteAddress: '127.0.0.1' } }, ok.res);
    expect(ok.res.statusCode).toBe(200);
    expect(ok.json()).toEqual(sample);
    expect(gather).toHaveBeenCalledTimes(2);
  });

  it('catches malformed request URLs instead of crashing', () => {
    const gather = vi.fn(() => sample);
    const handler = createTakesMiddleware('/tmp', { gather });
    const out = makeRes();

    handler({ method: 'GET', url: 'http://[invalid', socket: { remoteAddress: '127.0.0.1' } }, out.res);

    expect(out.res.statusCode).toBe(500);
    expect((out.json().problems as string[])[0]).toContain('Could not read takes readiness:');
    expect(gather).not.toHaveBeenCalled();
  });
});
