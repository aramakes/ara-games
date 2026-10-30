import { describe, expect, it } from 'vitest';
import reg from '../public/games.json';
import { gameCardErrors, type GameCard } from './game.ts';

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
});
