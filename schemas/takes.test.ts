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

  it('adds a row for takes files whose ep is not in games.json', () => {
    const orphan = { ...quickFacts, ep: 'unknown_game' };
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [orphan]);
    const row = r.games.find((g) => g.id === 'unknown_game')!;
    expect(row).toBeDefined();
    expect(row.name).toBe('unknown game');
    expect(row.missing).toContain('Not in public/games.json');
  });

  it('passes through problems', () => {
    const r = buildTakesReadiness('2026-12-24T00:00:00Z', games, [], ['some problem']);
    expect(r.problems).toContain('some problem');
  });
});
