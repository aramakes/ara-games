import { describe, expect, it } from 'vitest';
import type { Player } from './profile.ts';
import { emptyPlayer, playerErrors, touch } from './profile.ts';
import { credit, spend, unlock } from './profile.ts';

describe('shared player profile', () => {
  it('starts empty and valid', () => {
    expect(playerErrors(emptyPlayer())).toEqual([]);
  });

  it('records a play, coins and unlocks', () => {
    const p = touch(emptyPlayer(), 'ara_world', '2026-10-30T09:00:00.000Z', { coins: 5, unlocked: ['beret_hair'] });
    expect(p.coins).toBe(5);
    expect(p.games.ara_world.plays).toBe(1);
    expect(playerErrors(p)).toEqual([]);
  });

  it('adds plays and keeps unlocks unique and coins >= 0', () => {
    let p = touch(emptyPlayer(), 'ara_world', '2026-10-30T09:00:00.000Z', { coins: 3, unlocked: ['a'] });
    p = touch(p, 'ara_world', '2026-10-30T10:00:00.000Z', { coins: -10, unlocked: ['a', 'b'] });
    expect(p.games.ara_world.plays).toBe(2);
    expect(p.games.ara_world.unlocked).toEqual(['a', 'b']);
    expect(p.coins).toBe(0);
    expect(playerErrors(p)).toEqual([]);
  });

  it('rejects broken saves', () => {
    expect(playerErrors({ v: 2, name: 'x', coins: 0, games: {} }).join()).toMatch(/version 1/);
    expect(playerErrors({ v: 1, name: 'x', coins: -2, games: {} }).join()).toMatch(/coins/);
    expect(playerErrors({ v: 1, name: 'x', coins: 0, games: { 'Bad Key': { plays: 1, last: 'nope', unlocked: [] } } }).join()).toMatch(/snake_case|last/);
    expect(playerErrors({ v: 1, name: 'x', coins: 0, games: { g: { plays: 1, last: '2026-10-30', unlocked: ['a', 'a'] } } }).join()).toMatch(/unique/);
  });
});

// Schema discipline for the shared record: every synced game ships its own copy of these functions
// (kit/profile.ts + schemas/profile.ts), so writers of different vintages run against ONE record on
// aramakes.github.io. The contract that keeps them compatible: fields may only ever be added, and
// every writer must preserve fields it does not know about. The tests below pin both directions.
describe('cross-version round-trip', () => {
  // What a *future* writer's record looks like: the v1 shape plus declared additive fields — a
  // top-level one and a per-game one — that the current (old) writers have never heard of.
  type FutureGame = { plays: number; last: string; unlocked: string[]; stats?: { jobs?: number; outfits?: number } };
  type FuturePlayer = Omit<Player, 'games'> & { badges?: string[]; games: Record<string, FutureGame> };

  const futureRecord = (): FuturePlayer => ({
    ...emptyPlayer(),
    name: 'ara',
    coins: 7,
    badges: ['first_play'],
    games: {
      ara_driving: { plays: 2, last: '2026-12-01T00:00:00.000Z', unlocked: ['car_truck'], stats: { jobs: 4 } },
      cat_crates: { plays: 1, last: '2026-12-02T00:00:00.000Z', unlocked: [] },
      ara_world: { plays: 3, last: '2026-12-03T00:00:00.000Z', unlocked: ['beret_hair'] },
      particle_sandbox: { plays: 1, last: '2026-12-04T00:00:00.000Z', unlocked: ['element:c4'] },
    },
  });

  it('validation ignores fields it does not know (additive-only is safe)', () => {
    expect(playerErrors(futureRecord())).toEqual([]);
  });

  it('new record + old writer: touch keeps unknown fields and never invalidates the record', () => {
    const before = futureRecord();
    const after = touch(before, 'ara_driving', '2026-12-15T09:00:00.000Z', { coins: 3, unlocked: ['car_van'] });
    expect(playerErrors(after)).toEqual([]);
    // old writer's own bookkeeping is correct
    expect(after.games.ara_driving.plays).toBe(3);
    expect(after.games.ara_driving.unlocked).toEqual(['car_truck', 'car_van']);
    expect(after.coins).toBe(10);
    // unknown fields survive the spread-based write path, untouched
    expect((after as Record<string, unknown>).badges).toEqual(['first_play']);
    expect((after.games.ara_driving as Record<string, unknown>).stats).toEqual({ jobs: 4 });
    // entries of other games (including a game the old writer never heard of) are not clobbered
    expect(after.games.particle_sandbox).toEqual(before.games.particle_sandbox);
    expect(after.games.cat_crates).toEqual(before.games.cat_crates);
  });

  it('new record + old writer: spend, credit and unlock preserve unknown fields too', () => {
    const before = futureRecord();
    const spent = spend(before, 2)!;
    const credited = credit(spent, 5);
    const unlocked = unlock(credited, 'cat_crates', ['prize:bell'], '2026-12-15T10:00:00.000Z');
    expect(playerErrors(unlocked)).toEqual([]);
    expect(unlocked.coins).toBe(10);
    expect(unlocked.games.cat_crates.unlocked).toEqual(['prize:bell']);
    expect(unlocked.games.cat_crates.plays).toBe(1); // unlock counts no play
    expect((unlocked as Record<string, unknown>).badges).toEqual(['first_play']);
    expect((unlocked.games.ara_driving as Record<string, unknown>).stats).toEqual({ jobs: 4 });
  });

  it('old record + new writer: additive fields on top of the shipped shape stay valid', () => {
    // The record exactly as the three synced games write it today — no future fields anywhere.
    let p = touch(emptyPlayer(), 'ara_world', '2026-12-01T00:00:00.000Z', { coins: 5, unlocked: ['beret_hair'] });
    p = touch(p, 'ara_driving', '2026-12-02T00:00:00.000Z', { coins: 2 });
    expect(playerErrors(p)).toEqual([]);
    // A new writer adds fields additively, using the same spread discipline the kit uses.
    const next: FuturePlayer = {
      ...p,
      badges: [...((p as Record<string, unknown>).badges as string[] ?? []), 'first_sync'],
      games: {
        ...p.games,
        ara_world: { ...p.games.ara_world, stats: { outfits: 2 } },
        particle_sandbox: { plays: 0, last: '2026-12-03T00:00:00.000Z', unlocked: [] },
      },
    };
    expect(playerErrors(next)).toEqual([]);
    // ...and an old writer reading that record still works and still preserves the new fields.
    const old = touch(next, 'ara_driving', '2026-12-04T00:00:00.000Z');
    expect(playerErrors(old)).toEqual([]);
    expect(old.games.ara_driving.plays).toBe(2);
    expect((old as Record<string, unknown>).badges).toEqual(['first_sync']);
    expect((old.games.ara_world as Record<string, unknown>).stats).toEqual({ outfits: 2 });
  });

  it('the record survives the store round-trip (structuredClone, as putPlayer does)', () => {
    const p = touch(futureRecord(), 'ara_world', '2026-12-15T09:00:00.000Z', { unlocked: ['beret_hair', 'scarf'] });
    const cloned = structuredClone(p);
    expect(playerErrors(cloned)).toEqual([]);
    expect(cloned).toEqual(p);
  });
});

describe('per-action writes', () => {
  it('spend refuses a short balance and counts no play', () => {
    const p = { ...emptyPlayer(), coins: 10 };
    expect(spend(p, 11)).toBeNull();
    expect(spend(p, 10)?.coins).toBe(0);
    expect(spend(p, -1)).toBeNull();
  });
  it('credit adds whole coins, and unlock keeps plays', () => {
    expect(credit(emptyPlayer(), 12).coins).toBe(12);
    const p = touch(emptyPlayer(), 'g', '2026-01-01T00:00:00Z');
    const u = unlock(p, 'g', ['a', 'a'], '2026-01-02T00:00:00Z');
    expect(u.games.g.unlocked).toEqual(['a']);
    expect(u.games.g.plays).toBe(1);
    expect(playerErrors(u)).toEqual([]);
  });
});
