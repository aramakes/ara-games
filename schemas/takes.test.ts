import { describe, expect, it } from 'vitest';
import { buildTakesReadiness, parseTakesFile, type TakesFileFacts } from './takes.ts';

const quickTakes = {
  kind: 'quick-takes',
  ep: 'ara_world',
  part: null,
  recorded: '2026-12-20T13:47:02.075Z',
  takes: {
    open: { audio: 'base64data', label: 'Intro / Hook', text: 'Hi! Welcome back!', mime: 'audio/webm;codecs=opus', at: '2026-12-20T13:47:00.706Z' },
    close: { audio: '', label: 'Outro', text: 'Thanks for watching', mime: 'audio/webm;codecs=opus' },
  },
};

const episodeTakes = {
  kind: 'episode-takes',
  ep: 'ara_world',
  verdicts: { open: 'keep', close: 'redo' },
  score: 0.8,
  lines: {
    open: { audio: 'base64data', label: 'Opening' },
    close: { audio: '', label: 'Closing' },
  },
};

describe('parseTakesFile', () => {
  it('parses a quick-takes file', () => {
    const facts = parseTakesFile('studio/recordings/takes/ara-world-takes.json', quickTakes);
    expect(facts).not.toBeNull();
    expect(facts!.format).toBe('quick-takes');
    expect(facts!.ep).toBe('ara_world');
    expect(facts!.lines).toHaveLength(2);
    expect(facts!.audioCount).toBe(1);
    expect(facts!.textCount).toBe(2);
    const open = facts!.lines.find((l) => l.key === 'open')!;
    expect(open.hasAudio).toBe(true);
    expect(open.label).toBe('Intro / Hook');
    expect(open.text).toBe('Hi! Welcome back!');
    const close = facts!.lines.find((l) => l.key === 'close')!;
    expect(close.hasAudio).toBe(false);
  });

  it('parses an episode-takes file', () => {
    const facts = parseTakesFile('studio/recordings/takes/ara-world-takes.json', episodeTakes);
    expect(facts).not.toBeNull();
    expect(facts!.format).toBe('episode-takes');
    expect(facts!.lines).toHaveLength(2);
    expect(facts!.audioCount).toBe(1);
  });

  it('returns null for non-takes files', () => {
    expect(parseTakesFile('foo.json', { kind: 'something-else' })).toBeNull();
    expect(parseTakesFile('foo.json', null)).toBeNull();
    expect(parseTakesFile('foo.json', 'not an object')).toBeNull();
    expect(parseTakesFile('foo.json', { noKind: true })).toBeNull();
  });

  it('derives ep from the filename when missing', () => {
    const facts = parseTakesFile('studio/recordings/takes/my-game-takes.json', { kind: 'quick-takes', takes: {} });
    expect(facts!.ep).toBe('my_game');
  });

  it('handles a quick-takes file with no takes object', () => {
    const facts = parseTakesFile('foo.json', { kind: 'quick-takes', ep: 'test_game' });
    expect(facts!.lines).toHaveLength(0);
    expect(facts!.audioCount).toBe(0);
  });
});

describe('buildTakesReadiness', () => {
  const games = [
    { id: 'ara_world', name: 'ARA World' },
    { id: 'case_studio', name: 'Case Studio' },
  ];

  const quickFacts: TakesFileFacts = parseTakesFile('studio/recordings/takes/ara-world-takes.json', quickTakes)!;
  const episodeFacts: TakesFileFacts = parseTakesFile('studio/recordings/takes/ara-world-takes.json', episodeTakes)!;

  it('marks a game with no takes files', () => {
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, []);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.files).toHaveLength(0);
    expect(araWorld.hasQuickTakes).toBe(false);
    expect(araWorld.hasEpisodeTakes).toBe(false);
    expect(araWorld.readyForAssembly).toBe(false);
    expect(araWorld.missing).toContain('No takes file yet');
  });

  it('marks a game with only quick-takes as not ready for assembly', () => {
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [quickFacts]);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.hasQuickTakes).toBe(true);
    expect(araWorld.hasEpisodeTakes).toBe(false);
    expect(araWorld.readyForAssembly).toBe(false);
    expect(araWorld.missing.some((m) => m.includes('quick-takes only'))).toBe(true);
  });

  it('marks a game with episode-takes with audio as ready', () => {
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [episodeFacts]);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.hasEpisodeTakes).toBe(true);
    expect(araWorld.readyForAssembly).toBe(true);
  });

  it('marks a game with episode-takes but no audio as not ready', () => {
    const noAudio = { ...episodeFacts, audioCount: 0, lines: episodeFacts.lines.map((l) => ({ ...l, hasAudio: false })) };
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [noAudio]);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.readyForAssembly).toBe(false);
    expect(araWorld.missing.some((m) => m.includes('no audio'))).toBe(true);
  });

  it('does not emit contradictory missing messages when a later episode-takes file is ready', () => {
    const emptyEpisode: TakesFileFacts = {
      ...episodeFacts,
      path: 'studio/recordings/takes/ara-world-part1-takes.json',
      lines: [],
      audioCount: 0,
    };
    const readyEpisode: TakesFileFacts = {
      ...episodeFacts,
      path: 'studio/recordings/takes/ara-world-part2-takes.json',
    };
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [emptyEpisode, readyEpisode]);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.files).toHaveLength(2);
    expect(araWorld.hasEpisodeTakes).toBe(true);
    expect(araWorld.readyForAssembly).toBe(true);
    expect(araWorld.missing).toEqual([]);
  });

  it('does not report missing lines when one episode-takes file has lines and another is empty', () => {
    const emptyNoLines: TakesFileFacts = {
      ...episodeFacts,
      path: 'studio/recordings/takes/ara-world-empty-takes.json',
      lines: [],
      audioCount: 0,
    };
    const linesNoAudio: TakesFileFacts = {
      ...episodeFacts,
      path: 'studio/recordings/takes/ara-world-draft-takes.json',
      audioCount: 0,
      lines: episodeFacts.lines.map((l) => ({ ...l, hasAudio: false })),
    };
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [emptyNoLines, linesNoAudio]);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.readyForAssembly).toBe(false);
    expect(araWorld.missing).toEqual(['episode-takes has no audio']);
  });

  it('reports when lines and audio are split across different episode-takes files', () => {
    const linesOnly: TakesFileFacts = {
      ...episodeFacts,
      path: 'studio/recordings/takes/ara-world-lines-takes.json',
      audioCount: 0,
      lines: episodeFacts.lines.map((l) => ({ ...l, hasAudio: false })),
    };
    const audioNoLines: TakesFileFacts = {
      ...episodeFacts,
      path: 'studio/recordings/takes/ara-world-audio-takes.json',
      audioCount: 1,
      lines: [],
    };
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [linesOnly, audioNoLines]);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.readyForAssembly).toBe(false);
    expect(araWorld.missing).toEqual(['No single episode-takes file has both lines and audio']);
  });

  it('marks a game with both quick-takes and ready episode-takes as ready with no missing items', () => {
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [quickFacts, episodeFacts]);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.hasQuickTakes).toBe(true);
    expect(araWorld.hasEpisodeTakes).toBe(true);
    expect(araWorld.readyForAssembly).toBe(true);
    expect(araWorld.missing).toEqual([]);
  });

  it('adds a row for takes files whose ep is not in games.json', () => {
    const orphan = { ...quickFacts, ep: 'unknown_game' };
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [orphan]);
    const row = r.games.find((g) => g.id === 'unknown_game')!;
    expect(row).toBeDefined();
    expect(row.name).toBe('unknown game');
    expect(row.missing).toContain('Not in public/games.json');
    expect(row.missing.some((m) => m.includes('quick-takes only'))).toBe(true);
  });

  it('applies multi-file readiness rules consistently to orphan games', () => {
    const emptyOrphan: TakesFileFacts = {
      ...episodeFacts,
      ep: 'unknown_ep',
      path: 'studio/recordings/takes/unknown-ep-1-takes.json',
      lines: [],
      audioCount: 0,
    };
    const readyOrphan: TakesFileFacts = {
      ...episodeFacts,
      ep: 'unknown_ep',
      path: 'studio/recordings/takes/unknown-ep-2-takes.json',
    };
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [emptyOrphan, readyOrphan]);
    const row = r.games.find((g) => g.id === 'unknown_ep')!;
    expect(row.readyForAssembly).toBe(true);
    expect(row.missing).toEqual(['Not in public/games.json']);
  });

  it('reports unrecognised takes formats', () => {
    const unknown: TakesFileFacts = {
      path: 'studio/recordings/takes/ara-world-takes.json',
      format: 'unknown',
      ep: 'ara_world',
      part: null,
      lines: [],
      audioCount: 0,
      textCount: 0,
    };
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [unknown]);
    const araWorld = r.games.find((g) => g.id === 'ara_world')!;
    expect(araWorld.missing).toEqual(['No recognised takes format']);
  });

  it('passes through problems', () => {
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [], ['some problem']);
    expect(r.problems).toContain('some problem');
  });
});
