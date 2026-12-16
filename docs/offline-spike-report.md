# Offline & On the Home Screen — spike report (ara-games hub)

**Verdict: GO, with two conditions.** The hub can work offline and install to a home screen; the
automated measurements below confirm it, and the shared coin/profile record survives every cycle.
Conditions before this ships to players:

1. **Owner device pass** — every device row in §5 is still *pending owner measurement* (an agent
   cannot run phones). The named missing measurement: install + offline cold start + update cycle on
   the current iPhone (iOS Safari), a current Android phone/tablet (Chrome), **and the oldest device
   in the house (owner to name the model)**. Steps to run are in §5 and printed by the script.
2. **Replace `public/icon-512.png`** — it is a generated stand-in (the face from `icon.svg`, no
   "ARA" text; this repo has no image tooling). Rasterise `icon.svg` properly before rollout.

Scope honesty: **hub-offline ≠ games-offline.** The hub's worker only controls the hub's own folder
(`/ara-games/` on GitHub Pages). Each game is its own repo and deploy with its own worker (ARA World
already ships one via vite-plugin-pwa). An offline hub shows the menu and the coins; whether a game
opens offline depends on that game's repo. Game repos are out of scope for this spike.

- Date: 16 Dec 2026 · Author: aramakes-hub (agent) · Branch: `hq/aramakes-hub-70rcp` (human review)
- Toolchain recorded as the pitch asked: **Vite 8.3.5** installed (package.json declares `^8.3.4`),
  TypeScript 7.0.2, Vitest 5.0.5, Playwright 1.66.0 (Chromium 160.0.8195.19), Node 24.22.3.
- Reproduce everything automated here: `npm run spike:offline` (exit code non-zero on any failure).

---

## 1. Audit — what the hub looked like before the spike

**1.1 No manifest, no service worker — and a known conflict point.** The hub shipped no web app
manifest and no worker. It actively *fought* workers in dev instead: `vite.config.ts` answers
`/sw.js` and `/service-worker.js` with a self-removing stub (`clearOldServiceWorker`), because ARA
World's vite-plugin-pwa worker lingers on `localhost:5173` and would otherwise serve ARA World's
page over the hub; `src/studio/studio.ts` unregisters workers under dev too. The spike therefore
registers its worker **only when `import.meta.env.PROD`** (`src/main.ts`), leaving dev behaviour
untouched. The production worker is scoped to the hub's folder, so it can never reach a game's path
even on the shared `aramakes.github.io` origin.

**1.2 How the Vite build emits assets.** `base: './'` (works under the `/ara-games/` subpath and at
a root). Bundled JS/CSS is content-hashed; everything in `public/` is copied verbatim, unhashed.
This build (16 Dec 2026): `dist/index.html` 6.43 kB (all CSS is inline in it — there is no separate
CSS file), `dist/assets/index-I5HnGT7G.js` 4.85 kB (the only hashed file; its name changes on every
code change), and 13 unhashed public files (`games.json`, `links.json`, `icon.svg`, `neon-bg.svg`,
`presenter.webp`, six game-card SVGs, plus the spike's `manifest.webmanifest`, `sw.js`,
`icon-512.png`). dist total: 102.2 kB uncompressed. Consequence for caching: the hashed bundle can
be cached forever (a new deploy renames it), while the unhashed public files are the only ones that
can go stale — which is exactly what the strategy in §2 treats differently.

**1.3 Does the shared player record survive a cache-first strategy? Yes — it lives outside the
cache.** The coin/profile record is IndexedDB (database `ara-games`, store `kv`, key `player`, see
`kit/profile.ts`), per-origin and completely separate from Cache Storage. No service worker caching
strategy can clobber it; the spike's update-then-offline cycle (§4) measured the record intact
through a deploy. The real staleness risk is not data loss but **stale code meeting a new record**:
if a future `kit/profile.ts` bumps the IndexedDB version, an old cached bundle would open the old
version, `open()` would fail, and `profile.ts`'s in-memory fallback would make coins *temporarily
invisible* (not corrupted) until the bundle refreshes. Two mitigations already in place: navigations
are network-first (§2), so an online user gets the current bundle on their next load; and any schema
bump must be coordinated across game repos (separate agents) — noted as a rollout rule in §7.

**1.4 The hub was fully broken offline before this spike.** `src/main.ts` awaits `fetch('games.json')`
at top level with no catch: with no network and no worker, that rejection kills the module and the
page renders header-only over an empty grid. After the spike, the same visit is served from cache
(§4, "offline cold start").

## 2. Strategies compared, and the one chosen

| | (a) Precache keyed on a build-hash manifest | (b) skipWaiting on activate | (c) Stale-while-revalidate |
|---|---|---|---|
| What it is | Build emits a manifest of hashed assets; worker precaches everything at install | Update policy, not a caching strategy: a new worker takes over immediately instead of waiting behind open tabs | Serve from cache instantly, refresh the cache from the network in the background |
| Offline ready from | Visit 1 (after install) | — (needs a caching strategy beside it) | Visit 2 (visit 1 installs, visit 2 fills the cache) |
| Staleness while online | Bounded by install; open tabs can hold the old precache until closed | Minimises it for whatever strategy it accompanies | One load for SWR-cached files; zero if navigations are network-first |
| Build cost | Real: plugin/post-build step to emit + version the hash manifest | None | None — no build integration at all |
| Main risk | Precache manifest itself going stale; cache versioning bugs | None alone; with a bad cache it propagates fast | First-ever visit still needs network; slow-but-alive networks wait on the network |

**Chosen: (c) stale-while-revalidate, with (b) folded in as the update policy, plus two deliberate
network-first exceptions.** (b) is not an alternative to (a)/(c) — it is the update half of either —
so the worker does `skipWaiting()` on install and `clients.claim()` on activate, and drops older
caches. On top of that, `public/sw.js` treats same-origin GETs as:

- **Navigations and `*.json` → network-first.** The page and the game list are never stale while
  online (this also honours what `main.ts` already asks for: `cache: 'no-cache'`); the cache is
  only the offline fallback. Hashed JS needs no exception: a new deploy renames it, so a cache hit
  is only ever possible for the current bundle.
- **Everything else (SVGs, webp, icons) → stale-while-revalidate.** Serve now, refresh in the
  background; cosmetic files lagging one load is acceptable.
- Cross-origin (Google Fonts) and non-GETs are left alone; the worker never touches IndexedDB.

**Resulting staleness accounting:** HTML/JS bundle 0 loads while online · `games.json`/`links.json`
0 loads · cosmetic assets ≤ 1 load · offline = state of the last online visit (by design).
**Why not (a):** the whole same-origin payload is ~79 kB (§4); a build-hash precache would add a
Vite plugin and cache-versioning machinery to buy offline-on-the-very-first-visit. Revisit (a) only
if "offline from the first visit ever" becomes a product promise. Known trade-off of network-first:
it has no timeout, so a black-hole network (captive portal that accepts but never answers) delays
the fallback until the browser's own network timeout gives up — acceptable for a home/kids site; a
timeout race is the follow-up if it ever matters.

## 3. Escape hatch — forced refresh when something is stuck stale

A stale worker serving last week's game is the primary product risk; here is the ladder, cheapest
first:

1. **Automatic (the normal case):** reload while online. Network-first means the HTML and JSON are
   the current deploy immediately; SWR files self-heal on the same or next load; `skipWaiting` +
   `clients.claim` mean the new worker takes over on the next navigation without closing tabs.
2. **DevTools:** Application → Service Workers → *Update on reload* / *Bypass for network*, or
   *Unregister* → hard reload.
3. **Console one-liner** (the true forced refresh, works even if the worker is wedged):
   `navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).then(() => location.reload())`
4. **Never "Clear site data"** as an escape hatch: it also wipes the IndexedDB player record — the
   shared coins. Unregister the worker only.

Worst realistic case after a deploy: a player who never reloads keeps the claimed worker's view
until their next navigation — the same window a browser tab already has without any worker.

## 4. Measurements — automated, run 16 Dec 2026 on this machine

Method: `npm run spike:offline` builds the hub, serves `dist/` from a local stand-in for GitHub
Pages (`Cache-Control: no-cache`, so every request reaches the server and the numbers measure the
worker, not the HTTP cache), and drives headless Chromium through the cycles. "Airplane mode" is
the browser-level stand-in (`context.setOffline`) — real-device runs are §5. The player record was
seeded exactly as `kit/profile.ts` stores it (`ara-games`/`kv`/`player`, coins 42, cat_crates
plays 3) and read back after each cycle.

| Metric | Value | Measured on | Status |
|---|---|---|---|
| First load online: same-origin body bytes | 78.9 kB | headless Chromium 160.0.8195.19, macOS arm64 (this machine) | measured |
| First load online: cross-origin body bytes (Google Fonts) | 33.5 kB | same | measured |
| First load online: same-origin wire bytes (resource timing, incl. headers) | 83.6 kB | same | measured |
| First load online: DOM content loaded / load event | 194 ms / 264 ms | same (localhost server — a device on a real network will be slower) | measured |
| dist/ total (uncompressed, all files) | 102.2 kB across 16 files; hashed: `assets/index-I5HnGT7G.js` | this build | measured |
| Service worker registered + took control | yes — active after visit 1, controls visit 2 | same | measured |
| Offline cold start (after one online visit) | hub renders: 6 cards + coins shown, ~51 ms | same | measured |
| Update deploy → online reload | new HTML + new `games.json` win **on the same load** (network-first) | same | measured |
| Update deploy → offline reload | v2 served from cache; shared record intact (coins 42, plays 3) | same | measured |

Reading: the offline cache fill is trivial (~79 kB). Offline works from the **second** visit on
(visit 1 installs the worker, visit 2 fills the cache) — the very first visit ever cannot work
offline under any cache-first-less strategy; that is the one thing option (a) would buy (§2).
Content updates reach an online player on the same load; only cosmetic assets can lag one load.

## 5. Device matrix — pending owner measurement

The rows below are the missing measurements, named. An agent cannot run devices; the owner runs the
steps (also printed by `npm run spike:offline`) and fills Value/Date.

| Device & browser | Install to home screen | Offline cold start | Update → offline: coins survive? | First-load feel | Status |
|---|---|---|---|---|---|
| Current iPhone — iOS Safari | Share → Add to Home Screen; icon = ARA face, opens standalone (no Safari bars). iOS ≥ 16.4 honours the manifest; older iOS uses `apple-touch-icon` + `apple-mobile-web-app-capable` (both present) → home-screen icon still works | Airplane mode ON, kill Safari, reopen from home screen after ≥ 1 online visit: cards + coins must render | Airplane OFF, reload once online after a deploy, airplane ON again: coins/plays unchanged | note seconds to cards | **pending owner measurement** |
| Current Android phone/tablet — Chrome | Menu → Add to home screen / install prompt (manifest + 512 px maskable PNG meet the criteria; the prompt may need a repeat visit — Chrome's engagement heuristic) | Airplane mode ON, cold start from the installed icon: hub must render | same cycle as iOS row | note seconds to cards | **pending owner measurement** |
| **Oldest device in the house** — owner to name the model (e.g. the oldest iPhone/iPad or Android still in use) | same steps as its platform | same | same | same | **pending owner measurement** — this is the row that decides the floor: if its Safari/Chrome lacks worker or manifest support, the hub simply stays online-first there (the page never depends on the worker to work online), and the report's verdict downgrades to "hub stays online-first" for that device class |
| Reference: headless Chromium 160, macOS arm64 | n/a (desktop) | measured §4 | measured §4 | measured §4 | measured (proxy, not a device) |

## 6. Install criteria (checked in code, confirmed by the lint in `npm run check`)

- **Android Chrome:** manifest present and linked ✓ · `start_url`/`scope` `./` (stays inside
  `/ara-games/`) ✓ · `display: standalone` ✓ · icons: SVG "any" + 512 px PNG `any` **and**
  `maskable` ✓ · HTTPS (GitHub Pages) ✓. `tools/offline-spike.test.ts` fails the build if any of
  this regresses.
- **iOS Safari:** home-screen install has always worked via `apple-touch-icon` (now present, PNG —
  iOS ignores SVG for this) plus the pre-existing `apple-mobile-web-app-capable`. iOS 16.4+ also
  honours the manifest (standalone display, splash colour `#120a26`). Service worker support on iOS
  is since iOS 11.3, so offline works on any device that can run the current hub at all — the
  oldest-device row in §5 confirms it in practice.
- `public/icon-512.png` is the generated stand-in named in the verdict conditions.

## 7. Rollout order (and the no-go fallback)

1. **Owner device pass** (§5). If the oldest device fails worker/manifest support, nothing breaks
   for it — it stays online-first — but the report's GO downgrades for that device class.
2. **Ship the hub as-is** from this branch after human review (manifest, worker, registration,
   icon replacement). No build changes were needed; the worker is a plain `public/` file.
3. **ARA World coexistence — no action, verify only:** same origin, different scope
   (`/ara-world/` vs `/ara-games/`), so the two workers coexist by design. Worth one manual check
   that hopping hub → ARA World → hub still shows the same coins (it must: one IndexedDB per origin).
4. **Per-game pilots, one repo at a time** (other agents' work): suggest Particle Sandbox first
   (live, simple canvas game). Each game repo decides its own strategy; the shared rule to carry
   over: *never clobber the `ara-games`/`kv` record, and coordinate any IndexedDB version bump
   across all game repos at once* (§1.3).
5. **Fallback if the owner decides the value is low — "hub stays online-first":** delete
   `public/sw.js` and the registration block in `src/main.ts` (two files, nothing else depends on
   them). Keeping `manifest.webmanifest` + `apple-touch-icon` still gives a home-screen icon and
   standalone display without offline. The value case for shipping: the menu, the cards and the
   coins survive a dropped connection (car rides, bad hotel wifi) for ~79 kB of cache and zero
   build machinery — but the gameplay payoff only arrives as game repos follow (§7.4).

## 8. Out of scope (unchanged from the pitch)

Other game repos (ara-world etc. are separate agents) · gameplay or shared-kit changes ·
background sync/push · native shells · any publish, deploy or push to main from this spike ·
caching Google Fonts (left to the browser cache; offline the hub falls back to system fonts —
follow-up option if the owner cares).

## 9. What this spike added to the repo

| File | What it is |
|---|---|
| `public/manifest.webmanifest` | Web app manifest (install + standalone + splash colours) |
| `public/sw.js` | The worker: network-first navigations/JSON, SWR for the rest, skipWaiting + claim |
| `public/icon-512.png` | Generated raster stand-in for the home-screen icon (replace before rollout) |
| `index.html` | Links: manifest, apple-touch-icon, theme-color |
| `src/main.ts` | Worker registration, production site only |
| `tools/offline-spike.ts` | `npm run spike:offline` — reproduces every number in §4 |
| `tools/offline-spike.test.ts` | Unit tests: manifest/worker criteria, helpers (part of `npm run check`) |