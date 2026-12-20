# ARA Games

The home page for the ARA games: one card per game, linking out to where each game lives.

**Play:** https://aramakes.github.io/ara-games/ · **Watch:** [ARA Makes on YouTube](https://www.youtube.com/@ARA_Makes)

Ara writes game ideas in her notebook, they're made into real games, and on ARA Makes she checks whether each game
matches her page. This hub is where the games are played.

## The games

Each game is its own project with its own repo and site; the hub only shows a card and links to it.

| Game | What you do | Where it lives |
|---|---|---|
| Particle Sandbox | Paint sand, water, fire and walls, and watch them mix | [particle-sandbox](https://github.com/aramakes/particle-sandbox) |
| ARA World | Walk around a town, dress up and feed pets | [ara-world](https://github.com/aramakes/ara-world) |
| ARA Driving | Take jobs, buy fuel and style your own car | [ara-driving](https://github.com/aramakes/ara-driving) |
| Nail Paint DIY Game | Paint claws, paws and nails with colours and stickers | [nail-paint-diy-game](https://github.com/aramakes/nail-paint-diy-game) |
| Case Studio | Make a colourful phone cover to show off | [case-studio](https://github.com/aramakes/case-studio) |
| Cat Crates | Be a cat, do quests and open surprise crates | [cat-crates](https://github.com/aramakes/cat-crates) |

**A game opens on the hub once its video is out.** Before that, its card says "coming soon". A card can be opened
early on purpose (`openEarly`), as Particle Sandbox was.

## Shared coins

Every ARA game on `aramakes.github.io` reads and writes one player record in the browser (IndexedDB, database
`ara-games`), so coins and unlocks carry from game to game, and the hub shows the coins at the top. Nothing is sent
anywhere and no game asks for a name.

A game joins in by copying [`kit/profile.ts`](kit/profile.ts) and [`schemas/profile.ts`](schemas/profile.ts) into
itself (same layout) and calling `getPlayer` / `putPlayer`. It only works when the game and the hub share a host, so
two dev servers on different ports don't share coins.

## Run it

Needs Node.js 22 or later.

```
npm install
npm run dev      # the hub at the address Vite prints
npm run check    # type-check and run the tests
npm run build    # the site, in dist/ (relative paths, so it works under /ara-games/)
```

Every push to `main` is checked, built and published to GitHub Pages by [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

## Adding a game

Add a card to [`public/games.json`](public/games.json) and its icon (SVG or PNG) to `public/`:

```json
{
  "id": "cat_crates",
  "name": "Cat Crates",
  "tagline": "Be a cat, do quests and open surprise crates.",
  "url": "https://aramakes.github.io/cat-crates/",
  "icon": "cat-crates.svg",
  "status": "soon",
  "accent": "#ffb454"
}
```

- `id`: snake_case, and the game's key in the shared profile.
- `tagline`: one sentence ending in a full stop, 8 to 60 characters, no emoji or quotes.
- `status`: `soon` or `live`. Add `video` (a YouTube link) once the video is out; that's what opens it to players.

[`schemas/game.ts`](schemas/game.ts) checks every card, and `npm run check` fails on a card that breaks a rule, so a bad
card never gets published.

## The footer for parents

[`public/links.json`](public/links.json) holds two optional links for grown-ups: `dropListUrl` (new game drops) and
`supporterUrl` (a supporter pack). Both start blank and the footer stays hidden until they are filled in — only `http(s)`
links are ever shown, so a broken entry hides instead of linking nowhere. [`schemas/links.ts`](schemas/links.ts) checks
the file, and `npm run check` tests it.

## What's where

| Path | What it is |
|---|---|
| `index.html`, `src/main.ts` | The hub page and its cards |
| `public/` | `games.json`, `links.json`, the icons and the background art |
| `schemas/` | The rules: game cards, the shared player, the parent links, YouTube numbers, the studio checklist (each with tests) |
| `kit/profile.ts` | The shared profile store the games copy |
| `public/manifest.webmanifest`, `public/sw.js`, `docs/offline-spike-report.md` | The offline spike below: home-screen install + offline cache (evaluation, pending the owner's device measurements) |
| `tools/seo.ts` | Build-time prerendered game cards, `VideoObject` + `CollectionPage` JSON-LD, `robots.txt`, `sitemap.xml`, `feed.xml`, `llms.txt`, `llms-full.txt`, and IndexNow key |
| `src/studio/`, `tools/` | The studio column, below |
| `prompts/`, `tools/hub-copy.ts`, `tools/llm.ts` | An earlier way of writing taglines with a local model. That model is no longer available, so taglines are written by hand to the card rules |

## Offline (spike, evaluation)

On the public site the hub now registers a service worker (`public/sw.js`) and ships a web app
manifest (`public/manifest.webmanifest`), so after its first online visit it survives a dropped
connection and installs to a home screen. This is a spike, not a product commitment: device
numbers are pending the owner's measurements. `npm run spike:offline` reproduces the automated
measurements; [`docs/offline-spike-report.md`](docs/offline-spike-report.md) holds the go/no-go
report, the caching-strategy comparison and the forced-refresh escape hatch. Dev (`npm run dev`)
never registers the worker.

## The studio column (local only)

Under `npm run dev`, a studio column for making the ARA Makes videos appears beside the cards: a checklist of what
each game has and is missing, the channel's YouTube numbers, finished videos, and links to the recording screens. It
reads a private `studio/` folder that isn't in this repo, and the dev server only answers it on the same computer.
`npm run build` leaves it out, so the published site never has it.

## Rules

- "Ara" only: no full names, school or home anywhere in the code, the site or the commits.
- The games are for children: no ads, no purchases, and no accounts.
