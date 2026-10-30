// Hub copy: generate each card's tagline with the local model, validate it against the card schema,
// repair up to 2 times, merge only what passes into public/games.json.
//   node --env-file=.env.llm tools/hub-copy.ts ara_world
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chat, parseJson } from './llm.ts';
import { gameCardErrors, type GameCard } from '../schemas/game.ts';

const REG = 'public/games.json';
const cards = JSON.parse(readFileSync(REG, 'utf8')) as GameCard[];
const ids = process.argv.slice(2);
const prompt = readFileSync('prompts/hub-copy.txt', 'utf8');

// Facts the model cannot know: what you actually do in each game.
const NOTES: Record<string, string> = {
  ara_world: 'a town game: walk a map, visit shops and a home, dress characters up, grow things, feed pets, open the post box',
  ara_driving: 'a 3D free-roam driving game: take delivery, passenger and time trial jobs around a town, earn points, buy fuel at petrol stations, unlock cars, and paint and customise your car and driver',
};

function taglineErrors(card: GameCard): string[] {
  return gameCardErrors(card, cards).filter((e) => e.includes('tagline'));
}

const ts = new Date().toISOString().replace(/[:.]/g, '-');
mkdirSync('.qwen-runs', { recursive: true });
const attempts: Record<string, unknown[]> = {};
let changed = 0;

for (const id of ids) {
  const card = cards.find((c) => c.id === id);
  if (!card) { console.error(`${id}: not in the registry`); continue; }
  const asks: { raw: string; errs: string[] }[] = [];
  let msgs = [
    { role: 'system' as const, content: prompt },
    { role: 'user' as const, content: `game id: ${id}\ngame name: ${card.name}\nwhat you do in it: ${NOTES[id] ?? 'unknown - ask'}\nold tagline: ${card.tagline}` },
  ];
  let best: { tagline: string } | null = null;
  for (let tryNo = 0; tryNo < 3 && !best; tryNo++) {
    const raw = await chat(msgs, { maxTokens: 3000, temperature: 0.8 });
    const obj = parseJson(raw, 'object') as { id?: string; tagline?: string } | null;
    const errs = obj && obj.id === id ? taglineErrors({ ...card, tagline: String(obj.tagline ?? '') }) : ['no usable tagline in reply'];
    asks.push({ raw, errs });
    if (!errs.length) best = { tagline: String(obj!.tagline) };
    else msgs = [...msgs, { role: 'assistant' as const, content: raw }, { role: 'user' as const, content: `Fix these and answer the whole JSON again:\n${errs.join('\n')}` }];
  }
  attempts[id] = asks;
  if (!best) { console.error(`${id}: no usable tagline after 3 tries`); continue; }
  card.tagline = best.tagline;
  changed++;
  console.log(`${id}: ${best.tagline}`);
}

writeFileSync(`.qwen-runs/hub-copy-${ts}.json`, JSON.stringify(attempts, null, 2));
if (changed) {
  for (const c of cards) { const e = gameCardErrors(c, cards); if (e.length) { console.error(`${c.id}: ${e[0]}`); process.exit(1); } }
  writeFileSync(REG, `${JSON.stringify(cards, null, 2)}\n`);
  console.log(`registry updated (${changed} tagline(s))`);
}
