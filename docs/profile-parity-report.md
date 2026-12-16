# One Profile for Every Game — parity report + porting guide (ara-games hub)

**The shared record is sound and the two missing games can join it safely — one is ready to port
today, the other is gated.** Three games (ara-driving, cat-crates, ara-world) already sync to the
shared coins/unlocks/plays record on aramakes.github.io; particle-sandbox and nail-paint-diy-game
do not, so those two are invisible to the record. This report makes the data true *before* any
Sticker Album UI is built: what each game's `unlocked` and `plays` honestly mean, the schema rule
that keeps every writer compatible (now pinned by round-trip tests), and the exact wiring steps for
the two porting agents.

- Date: 16 Dec 2026 · Author: aramakes-hub (agent) · Branch: `hq/aramakes-hub-btzou` (human review)
- Pitch: rd-ideation 2026-12-15, "One Profile for Every Game" (P2). Full text lives in ara-org
  `docs/ideas/2026-12-15-kit-sync.md`, which this sandbox cannot read; the audit below is built
  from the kit schema, the hub registry (`public/games.json`), the hub's own copy notes
  (`tools/hub-copy.ts`) and the pitch summary. Everything not verifiable from here is marked
  **unverified** rather than guessed.
- Sandbox honesty: sibling game repos live outside this worktree and cannot be read from it. No
  statement below claims to have inspected a game repo.

---

## 1. Audit — what "unlocked" and "plays" honestly mean, per game

The record (`schemas/profile.ts`, v1) stores, per game keyed by `GameCard.id`:
`plays` (count), `last` (ISO timestamp), `unlocked` (list of unique strings), plus the shared
`coins` purse and `name`. The hub interprets none of the unlock IDs — it renders whatever a game
writes. That makes the *honesty rule* the whole ballgame:

> **A false unlock is worse than an empty page.** Record an unlock only for an event that is
> unambiguously a discovery or a completion in the game itself. A game with no honest unlock
> records plays and coins only — and this report says so instead of inventing content.

| Game (`games.json` id) | Kit synced? | What `plays` would honestly mean | What `unlocked` would honestly mean | Album page today |
|---|---|---|---|---|
| `ara_driving` | yes | sessions started via the kit's `recordPlay`/`touch` write path | whatever IDs the game's own repo writes (e.g. car unlocks are a real in-game event per the hub's copy notes — which IDs are actually recorded is **unverified**, repo not readable here) | plays, last, whatever unlock IDs exist |
| `cat_crates` | yes | same | same caveat: crate prizes are a real in-game event per the hub's copy notes; recorded IDs **unverified** | plays, last, whatever unlock IDs exist |
| `ara_world` | yes | same | same caveat; the hub does not interpret IDs | plays, last, whatever unlock IDs exist |
| `particle_sandbox` | **no** | not recorded at all today — the game is invisible to the shared record | per the pitch: **first discovery of each element and each disaster** ("discovered: C4", "flooded the city") — honest, event-shaped unlocks | empty; nothing is written |
| `nail_paint_diy` | **no** | not recorded at all today | per the pitch: **each completed salon look** — honest; a "look" needs a stable identity the game's agent picks (§3) | empty; nothing is written |
| `case_studio` | **unverified** | — | — | not covered by this pitch. The hub card exists (`status: live`) but the pitch accounts for five games, not six; sync status cannot be checked from this sandbox. **Flagged for the next audit, not guessed here.** |

For the three synced games, *which* fields each repo writes on top of the kit (coins per action,
unlock IDs, session semantics) is defined in its own repo and is **unverified** from here; the kit
API offers `recordPlay` (play + optional coins/unlocks patch), `credit`/`spend` (coins only, no
play) and `unlock` (IDs only, no play). The hub trusts each game to call them honestly.

**No retroactive unlocks.** When a game is ported, its record starts empty. There is no data source
anywhere that says what a player discovered or completed before the port, and inventing a
backfill would be exactly the false unlock this report exists to prevent.

## 2. Schema discipline — additive only, now proven by round-trip tests

One IndexedDB record (`ara-games` db / `kv` store / `player` key) is shared by every synced game on
the origin. Each game ships its **own copy** of `kit/profile.ts` + `schemas/profile.ts`, so writers
of different vintages run against the same record simultaneously. The compatibility contract:

1. **Additive, backward-compatible fields only.** New fields may be added; existing fields are
   never renamed, removed, repurposed or given new meaning.
2. **Never bump the IndexedDB version** without coordinating every game repo at once (rollout rule
   already recorded in `docs/offline-spike-report.md` §1.3/§7.4 — an old cached bundle opening an
   old DB version makes the record temporarily invisible, not corrupted).
3. **Every writer preserves fields it does not know about** (spread-based read-modify-write).

`schemas/profile.test.ts` now has a `cross-version round-trip` suite (5 tests) pinning all three
directions that matter for the synced games:

- validation ignores unknown fields at every level (additive changes can't invalidate a record);
- **new record + old writer**: `touch`, `spend`, `credit` and `unlock` on a record carrying
  hypothetical future fields (top-level, per-game, and a game entry the old writer never heard of)
  keep every unknown field intact, keep other games' entries untouched, and stay valid;
- **old record + new writer**: additive fields on top of the shipped v1 shape stay valid, and an
  old writer reading that record still works and still preserves the new fields;
- the record survives `structuredClone` (what `putPlayer` stores) unchanged.

**Outcome: `kit/profile.ts` and `schemas/profile.ts` needed no extension** — the existing writers
already satisfy the preservation rule — so the API is untouched and stable for ara-driving,
cat-crates and ara-world. That is the required result; the tests are the proof, not a change.

## 3. Porting guide — exact wiring steps

### Shared steps (both games)

1. **Copy the kit verbatim** from `aramakes/ara-games` (hub repo): `kit/profile.ts` and
   `schemas/profile.ts`, keeping the same relative layout (`kit/` and `schemas/` as siblings) so
   the `../schemas/profile.ts` import resolves. Do not edit the copies; a drifted copy is a
   future incompatibility.
2. **Use the exact hub card id** from `public/games.json`: `particle_sandbox` / `nail_paint_diy`
   (snake_case; the schema validates it).
3. **`recordPlay('<id>')` once at session start** (page load, or the game's own notion of a
   session). Fire-and-forget: never block gameplay on it. The kit degrades to an in-memory
   fallback when IndexedDB is unavailable (private mode, old browsers) — coins then persist for
   the tab only, which is the documented behavior, not a bug to work around.
4. **Unlocks** via the kit's `unlock(p, id, ids, now)` + `putPlayer`, or the `recordPlay` patch —
   only for the honest events in §1. Pick stable lowercase-slug IDs once and **never rename them**
   (a rename orphans every chip already recorded; the album renders IDs as-is).
5. **Coins only if the game actually earns or spends coins.** Do not invent coin events to make
   the page look fuller.
6. **Never clobber the shared record**: always read-modify-write through `getPlayer`/`putPlayer`
   or the pure helpers. Standing rule from the offline spike: never overwrite the `ara-games`/`kv`
   record, and coordinate any IndexedDB version bump across all game repos at once.
7. **Keep the game's own suite green** and run it after the wiring, before committing.

### games-particle-sandbox — port first

- Honest unlocks per the pitch: **first discovery of each element and each disaster** — e.g. the
  first time C4 is used ("discovered: C4"), the first time the city floods ("flooded the city").
  Suggested ID shape: `element:c4`, `disaster:flood` — stable slugs, chosen once. (The kit requires
  only uniqueness, not a format; the game's agent decides, the no-rename rule applies either way.)
- Everything else (plays) comes free from step 3. No coin events are claimed for this game.
- Suite to keep green: **16 unit + 22 smoke tests, plus `npm run build`**.
- Why first: live, simple canvas game — the same reasoning as the offline spike's per-game pilot
  order (`docs/offline-spike-report.md` §7.4).

### games-nail-paint-diy-game — port is gated

- Honest unlocks per the pitch: **each completed salon look**. A "look" needs a stable identity
  (name or configuration slug) that survives across sessions; the game's agent picks it under the
  same once-and-never-rename rule.
- Suite to keep green: **119 tests plus `npm run check`**.
- **Gate: this game sits at the 5-Release gate. Its port waits for the release video or an explicit
  human go-ahead.** Do not wire the kit before that.

## 4. Rollout order

1. **particle-sandbox port** (game agent, §3) → the shared record gains an honest
   `particle_sandbox` entry; hub coin line already includes it (same origin, same record).
2. **case_studio sync check** — flagged in §1 as unverified; belongs to the next audit, not this
   pitch.
3. **nail-paint-diy port** after the release video or explicit human go-ahead (§3 gate).
4. **Sticker Album UI** only after the data is true — this pitch is its explicit prerequisite.

## 5. Out of scope (per the pitch)

Hub UI / `games.json` / card changes · server-side profile · coin rebalancing · retroactive
unlocks · any edit outside this worktree.

## 6. What this task added to the repo

| File | What it is |
|---|---|
| `schemas/profile.test.ts` | + `cross-version round-trip` suite: 5 tests proving additive-only compatibility in both directions (§2) |
| `docs/profile-parity-report.md` | this report: per-game audit, schema discipline, porting guide |

`kit/profile.ts` and `schemas/profile.ts`: **unchanged** — the round-trip tests needed no kit
extension, so the API stays stable for the three synced games.

Checks run: `npm run check` (tsc --noEmit + vitest) — 75 passed, 1 skipped, 9 files, clean.