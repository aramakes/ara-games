// The registry card for one game in the ARA Games hub (data/games.json). The hub only knows how to
// show a card and link out; the game itself lives in its own repo and deploy.
export type GameStatus = 'live' | 'soon';

export type GameCard = {
  id: string; // snake_case, also the key in the shared profile
  name: string; // shown on the card
  tagline: string; // one short line under the name
  url: string; // where the game lives (https, or /repo/ under the same Pages host)
  icon: string; // svg/png next to the card, in this hub's public/
  status: GameStatus;
  accent: string; // #rrggbb card colour
};

export const GAME_STATUSES: readonly GameStatus[] = ['live', 'soon'];
const ID = /^[a-z][a-z0-9_]*$/;
const HEX = /^#[0-9a-f]{6}$/;

export function gameCardErrors(c: GameCard, all: GameCard[]): string[] {
  const out: string[] = [];
  if (!c || typeof c !== 'object') return ['card is not an object'];
  if (!ID.test(c.id)) out.push(`id "${c.id}": snake_case, letters/digits/underscore, starting with a letter`);
  if (all.filter((g) => g.id === c.id).length > 1) out.push(`${c.id}: id is used twice`);
  if (typeof c.name !== 'string' || c.name.trim().length < 2 || c.name.length > 24) out.push(`${c.id}: name should be 2-24 characters`);
  if (typeof c.tagline !== 'string' || c.tagline.trim().length < 8 || c.tagline.length > 60 || !c.tagline.endsWith('.') || /["\p{Extended_Pictographic}]/u.test(c.tagline))
    out.push(`${c.id}: tagline should be one sentence (ends in .), 8-60 characters, no emoji or quotes`);
  if (!/^(https?:\/\/[a-z0-9.-]+(\/[a-z0-9._~%+/@-]*)*\/?|\/[a-z0-9._/-]*\/?)$/i.test(c.url ?? '')) out.push(`${c.id}: url must be http(s)://... or a /path/ on the same host`);
  if (!/\.(svg|png)$/.test(c.icon ?? '')) out.push(`${c.id}: icon should end in .svg or .png`);
  if (!GAME_STATUSES.includes(c.status)) out.push(`${c.id}: status must be ${GAME_STATUSES.join(' or ')}`);
  if (!HEX.test(c.accent ?? '')) out.push(`${c.id}: accent must be #rrggbb`);
  return out;
}
