import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import reg from '../public/games.json';
import { gameCardErrors, isPlayable, type GameCard } from './game.ts';

const ok: GameCard = {
  id: 'ara_world',
  name: 'ARA World',
  tagline: 'A town to explore, dress up and look after.',
  url: 'https://aramakes.github.io/ara-world/',
  icon: 'world.svg',
  status: 'live',
  accent: '#ff8fb8',
};

describe('game cards', () => {
  it('accepts the registry as it is on disk', () => {
    const cards = reg as GameCard[];
    expect(cards.length).toBeGreaterThan(0);
    for (const g of cards) expect(gameCardErrors(g, cards), g.id).toEqual([]);
  });

  // The schema only checks the icon's name; this checks the file is really there and is an image, so a card
  // with a missing or typo'd icon fails npm run check instead of publishing a broken picture.
  it('every card names an icon that is really in public/', () => {
    for (const g of reg as GameCard[]) {
      const file = fileURLToPath(new URL(`../public/${g.icon}`, import.meta.url));
      expect(existsSync(file) && statSync(file).isFile(), `${g.id}: icon "${g.icon}" is not in public/`).toBe(true);
      const data = readFileSync(file, 'utf8');
      expect(data.trim().length, `${g.id}: icon "${g.icon}" is empty`).toBeGreaterThan(0);
      if (g.icon.endsWith('.svg')) expect(data, `${g.id}: icon "${g.icon}" is not an SVG`).toMatch(/<svg[\s>]/i);
    }
  });

  it('accepts a good card', () => {
    expect(gameCardErrors(ok, [ok])).toEqual([]);
  });

  it('catches bad ids, urls, taglines and colours', () => {
    const bad: GameCard = { ...ok, id: 'Bad ID', url: 'javascript:alert(1)', tagline: 'hi 😂', status: 'soon' as GameCard['status'], accent: 'pink' };
    const errs = gameCardErrors(bad, [ok, bad]);
    expect(errs.join()).toMatch(/snake_case/);
    expect(errs.join()).toMatch(/url/);
    expect(errs.join()).toMatch(/tagline/);
    expect(errs.join()).toMatch(/#rrggbb/);
    expect(gameCardErrors({ ...ok, tagline: 'No full stop at the end' }, [ok]).join()).toMatch(/tagline/);
  });

  it('catches a duplicated id', () => {
    expect(gameCardErrors(ok, [ok, { ...ok }]).join()).toMatch(/used twice/);
  });

  it('takes a YouTube link for her video, and nothing else', () => {
    expect(gameCardErrors({ ...ok, video: 'https://www.youtube.com/watch?v=abc_DEF-123' }, [ok])).toEqual([]);
    expect(gameCardErrors({ ...ok, video: 'https://youtu.be/abc_DEF-123' }, [ok])).toEqual([]);
    expect(gameCardErrors({ ...ok, video: 'https://example.com/v' }, [ok]).join()).toMatch(/video/);
    expect(gameCardErrors({ ...ok, video: 'https://www.youtube.com/watch?v=x', status: 'soon' }, [ok]).join()).toMatch(/video/);
  });
});

describe('the Shape Shot card', () => {
  // Staged 19 Dec 2026 from the 2026-12-17 pitch, verify-then-stage: the audit found six games on the hub and
  // none of them an arcade or aim game, and the id shape_shot free. The card stays closed until the game's own
  // repo exists, its stack is measured and her video is out; opening it is a deliberate commit that updates this.
  const shot = (reg as GameCard[]).find((g) => g.id === 'shape_shot');

  it('is on the hub as soon, and not playable anywhere until then', () => {
    expect(shot, 'shape_shot is missing from public/games.json').toBeDefined();
    expect(shot!.status).toBe('soon');
    expect(isPlayable(shot!, false)).toBe(false); // the public site
    expect(isPlayable(shot!, true)).toBe(false); // and home, while it is soon
  });
});

describe('who can play', () => {
  const vid = { ...ok, video: 'https://youtu.be/abc' };
  it('on the public site, only a live game with her video out', () => {
    expect(isPlayable(vid, false)).toBe(true);
    expect(isPlayable(ok, false)).toBe(false);
    expect(isPlayable({ ...vid, status: 'soon' }, false)).toBe(false);
  });
  it('on the public site, a live game marked openEarly before its video', () => {
    expect(isPlayable({ ...ok, openEarly: true }, false)).toBe(true);
    expect(isPlayable({ ...ok, openEarly: true, status: 'soon' }, false)).toBe(false);
  });
  it('openEarly is true or left out', () => {
    expect(gameCardErrors({ ...ok, openEarly: true }, [ok])).toEqual([]);
    expect(gameCardErrors({ ...ok, openEarly: 'yes' as unknown as true }, [ok]).join()).toMatch(/openEarly/);
  });
  it('at home (npm run dev), every live game', () => {
    expect(isPlayable(ok, true)).toBe(true);
    expect(isPlayable({ ...ok, status: 'soon' }, true)).toBe(false);
  });
});
