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
  // Her ARA Makes video about this game, once it's posted. The public hub only lets a game be played once its video
  // is out (owner's rule, 22 Nov 2026); at home (npm run dev) every live game plays.
  video?: string;
  // Open on the public hub before its video is out (owner's choice per game: Particle Sandbox, 22 Nov 2026).
  openEarly?: true;
};

const VIDEO = /^https:\/\/(www\.youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[A-Za-z0-9_-]+$/;

/** Can this card be clicked to play? `home` is true under npm run dev, false on the public site. */
export function isPlayable(c: GameCard, home: boolean): boolean {
  return c.status === 'live' && (home || !!c.video || c.openEarly === true);
}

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
  if (c.video !== undefined && !VIDEO.test(c.video)) out.push(`${c.id}: video must be a YouTube link (youtube.com/watch?v=, /shorts/ or youtu.be/)`);
  if (c.openEarly !== undefined && c.openEarly !== true) out.push(`${c.id}: openEarly is true or left out`);
  if (c.video !== undefined && c.status !== 'live') out.push(`${c.id}: a video link needs status live, so people can play what they watched`);
  return out;
}
