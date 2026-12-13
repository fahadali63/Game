# Stillwater: build brief for the frontend

You are building the UI for **Stillwater**, an offline phone app that bundles calm, relaxing games. The engine, save system, sound and haptics are done and tested. Your job is to make it look and feel like a premium, professionally designed game.

Read this file first, then:

- `docs/design/DESIGN_SYSTEM.md`: tokens, components, motion spec, sound and haptic pairing
- `docs/design/tokens.json`: machine-readable design tokens (import these, do not hardcode colours)
- `docs/design/SCREENS.md`: every screen and state, with wireframes
- The Figma kit "Stillwater App Kit": https://www.figma.com/design/F5WczEgriGxIMwgQWWuMkr (still being completed; see section 8)

---

## 1. What we're building

One app, seven calm experiences, fully offline.

| Experience | What the player does | Engine |
|---|---|---|
| **Tide Pools** | Sort sea glass between rock pools until each holds one colour | `app.tide` |
| **Lantern Links** | Draw paths connecting matching lanterns on a grid; filling every cell gives a "perfect" glow | `app.lanterns` |
| **Merge Meadow** | Sow seeds, drag identical plants together to grow the next of 12 blooms | `app.meadow` |
| **Pocket Garden** | Plant flowers that grow in real time, water them, harvest blooms, decorate | `app.garden` |
| **Sand & Stone** | Zen garden sandbox: rake patterns, place stones, save to a gallery | `app.sand` |
| **Breathe** | Guided breathing (Calm, Box, Even, Sleep) with an expanding shape and haptic pulses | `app.breathe` |
| **Soundscape** | Mix rain, waves, wind, stream, birds and crickets with generative music; sleep timer | `app.soundscape` |

Shared systems: **petals** (the only currency, earned by playing, never bought), a **daily calm puzzle** for Tide Pools and Lantern Links, **milestones**, a **journal** (blooms discovered, flowers grown, saved gardens), **themes** bought with petals, and **settings**.

### Who it's for

Someone who opens the app for five minutes on the bus or before sleep and wants to feel calmer when they close it.

### The relaxation rules (non-negotiable)

1. No timers, no fail states, no lives, no energy, no ads, no accounts.
2. No streaks that can be lost. Show "days visited", never "streak broken".
3. No red error states. A move that isn't allowed gets a soft shake and a gentle haptic, never a buzzer.
4. Undo and hints are unlimited and always visible.
5. Nothing ever dies or wilts. A garden left for a month is simply in full bloom.
6. Zen mode hides every number (moves, petals, counters).
7. Rewards are small and frequent, never time limited.

---

## 2. Visual direction

The user's references: dark glassy cards with soft inner glow, big 24 to 32 px radii, pill segmented tabs, a floating rounded bottom nav, oversized bold numerals, one strong accent colour and generous spacing. **Keep that premium structure, but make it calm**: deep night-water base, frosted glass, soft gradients and one gentle accent per theme. No neon and no harsh contrast.

Six themes (ids in `THEMES`): `tide` (default, Night Tide), `moss`, `dawn`, `sakura`, `dune`, `aurora`. Each has dark and light modes (`settings.colorScheme`: system, dark or light). All colours come from `docs/design/tokens.json`.

**Motion is a feature, not decoration.** Every interaction has a matching transition, sound and haptic, and the engine already plays the sound and haptic for you. Follow the motion spec in `DESIGN_SYSTEM.md`. When `settings.reducedMotion` is on, replace movement with fades.

---

## 3. Tech setup

- **Stack:** Vite 8 + TypeScript (strict), packaged as a native app with Capacitor 9 (Android now, iOS ready). **Node 24+** is required by the Capacitor CLI.
- **Entry:** `index.html` → `src/main.ts`. `src/main.ts` is a placeholder you replace.
- **Framework:** your choice. Recommended: **Svelte 5** or **Solid**, because both are small and fast in a WebView. Keep the bundle lean, since this runs on mid-range Android phones.
- **Rendering game boards:** use SVG for Tide Pools, Lantern Links and Meadow (crisp, easy to animate). Use `<canvas>` for Sand & Stone raking (hundreds of strokes).
- **Animation:** CSS transitions and the Web Animations API first. Add a small spring library only if needed (for example `motion`). Animate only `transform` and `opacity` to hold 60 fps.
- **Fonts:** bundle them locally (offline app, so no Google Fonts CDN at runtime).
- **Safe areas:** use `env(safe-area-inset-*)`. The app is portrait only.
- **Commands:** `npm run dev` (browser), `npm test`, `npm run build`, `npm run android:sync`. The APK is built by GitHub Actions; see `docs/BUILD.md`.

Do not change files in `src/engine`, `src/platform` or `src/app` without a clear reason. They are covered by tests. Put UI code in `src/ui/`.

---

## 4. Using the engine

```ts
import { createStillwater } from './index';

const app = await createStillwater();          // loads the save, sets up audio and haptics
app.events.on('change', ({ game }) => render(game));
app.events.on('reward', ({ amount, reason }) => showPetalBurst(amount, reason));
app.events.on('milestone', (m) => showMilestoneToast(m));
app.events.on('saveError', () => showGentleBanner('Progress could not be saved'));

// On the first tap anywhere (browsers need a gesture to start audio):
document.addEventListener('pointerdown', () => { app.audio?.unlock(); app.audio?.preloadSfx(); }, { once: true });

// App lifecycle (Capacitor App plugin):
import { App } from '@capacitor/app';
App.addListener('pause', () => app.pause());
App.addListener('resume', () => app.resume());
```

The rules for every screen:

- **Call `app.enter('<gameId>')` when a game screen opens and `app.leave()` when it closes.** This tracks calm time played.
- **Every game action returns engine events and already plays the right sound and haptic.** Use the events to drive animations (for example a `pour` event carries `{from, to, color, amount}`).
- **Re-render on `change`.** State is read straight from the controllers.
- **Saving is automatic** (debounced, checksummed, with a backup copy). Never call storage yourself.
- For UI chrome, call `app.ui()` for a tap, or `app.ui('ui.toggle', 'select')` and similar for other sounds.
- `app.loadedFrom === 'backup'` means the main save was damaged and recovered. Show a gentle note once.

### Tide Pools: `app.tide`

| Read | Do |
|---|---|
| `tide.game.state`: pools, bottom to top, colour ids | `tide.tap(i)`: tap to select a pool, tap another to pour (handles select, switch and pour) |
| `tide.selected`: picked up pool or `null` | `tide.undo()`, `tide.restart()` |
| `tide.game.targetsFor(i)`: pools you can pour into (highlight them) | `tide.hint()` → `{kind:'move',from,to}` or `{kind:'undo',steps}` |
| `tide.game.capacity`, `tide.game.moveCount`, `tide.game.solved` | `tide.playLevel()`, `tide.playDaily()` |
| `tide.mode` (`level` or `daily`), `tide.level` | |

Colours: `SEA_GLASS[id]` gives `{name, hex, symbol}`. Show `symbol` when `settings.colorSymbols` is on. Events: `pour`, `poolComplete`, `solved`, `invalid`, `undo`, `restart`.

**Animation:** lift the selected pool's top run, arc it across, pour. Glow on `poolComplete`. On `solved`, tide-wash celebration and petal burst.

### Lantern Links: `app.lanterns`

| Read | Do |
|---|---|
| `lanterns.game.width/height` (cell = `row * width + col`) | `beginDrag(cell)`, `dragTo(cell)` on pointer move, `endDrag()`, `cancelDrag()` |
| `lanterns.game.puzzle.endpoints[color]`: the two lantern cells | `hint()`, `undo()`, `restart()`, `clearColor(c)` |
| `lanterns.game.paths`: live paths, including the drag in progress | `playLevel()`, `playDaily()` |
| `lanterns.game.grid()`: colour per cell, -1 for empty | |
| `isConnected(c)`, `connectedCount()`, `fill()`, `solved`, `perfect` | |

Colours: `LANTERN_COLORS`. Fast swipes along a row or column are filled in for you. Events: `step`, `backtrack`, `blocked`, `connect`, `cut`, `disconnect`, `solved {perfect}`, `hint`.

**Animation:** paths draw as glowing ribbons, a connected pair's lanterns light up, and a perfect board blooms with soft light across every cell.

### Merge Meadow: `app.meadow`

| Read | Do |
|---|---|
| `meadow.game.board`: tier per cell, 0 for empty (5 cols × 6 rows) | `sow()`: the seed basket fills a random empty cell |
| `MEADOW_CHAIN[tier-1]`: `{name, petals}` | `drop(from, to)`: drag one plant onto another (merge, move or swap) |
| `meadow.game.discovered`, `hasMergeAvailable()`, `mergeablePairs()`, `isFull()` | `gather(cell)` (top tier, gives a bouquet), `compost(cell)`, `undo()` (one step) |

Events: `sow`, `full`, `move`, `swap`, `merge {tier, petals, discovered}`, `bouquet`, `compost`. A `discovered` merge deserves a "new bloom" card for the journal. When `hasMergeAvailable()` is false and the board is full, gently suggest gathering or composting. That is the only "stuck" state, and it is never a loss.

### Pocket Garden: `app.garden`

| Read | Do |
|---|---|
| `garden.plots()`: per plot `{species, progress 0..1, stage, watered, msToBloom}` | `plant(plot, speciesId)`, `water(plot)`, `waterAll()` |
| stages: `empty, seed, sprout, young, budding, bloom` | `harvest(plot)`, `harvestAll()` |
| `SPECIES` (10 flowers), `garden.game.isUnlocked(id)` | `buySpecies(id)`, `buyPlot()` (4 open, up to 9) |
| `DECORATIONS`, `garden.game.placed` (normalised x/y) | `buyDecoration(id)`, `placeDecoration(id,x,y)`, `removeDecoration(id)` |
| `garden.game.nextPlotCost()`, `garden.game.harvests` | `tick()`: call every ~5 s while visible |

Watering doubles growth speed for 2 hours. **Animation:** each stage change morphs the plant, watering shows droplets and a darker soil ring, and harvest sends petals flying to the counter.

### Sand & Stone: `app.sand`

Coordinates are normalised: x from 0 to 1, y from 0 to `garden.aspect`.

| Read | Do |
|---|---|
| `sand.game.garden`: `{aspect, theme, objects[], strokes[]}` | `beginStroke(tool,x,y)`, `extendStroke(x,y)`, `endStroke()` |
| `sand.game.activeStroke` (draw on top while raking) | `place(kind,x,y)`, `move(id,x,y)`, `transform(id,scale,rot)`, `remove(id)` |
| `RAKE_TOOLS`, `OBJECT_KINDS`, `SAND_THEMES` | `clearSand()`, `reset()`, `undo()`, `redo()` |
| `sand.gallery.items` (max 24) | `saveToGallery(name)`, `loadFromGallery(id)`, `deleteFromGallery(id)`, `renameInGallery(id,name)` |
| `sand.isObjectUnlocked(kind)` | `buyObject(kind)` |

Rendering: draw each stroke as `tines` parallel grooves (`RAKE_TOOLS[tool].tines`, total width `.width`) with a soft shadow and highlight. `smooth` strokes paint flat sand. Rake sound and grain haptics follow finger speed automatically.

### Breathe: `app.breathe`

```ts
const s = app.breathe.start('calm', 8);   // patterns: calm, box, coherent, 478
function loop() { const f = s.frame(); draw(f); if (!f.done) requestAnimationFrame(loop); }
```

A frame gives `{phase:{kind,label}, phaseProgress, scale 0..1, secondsLeft, cycle, done}`. Size the breathing shape from `scale` (already eased). Haptics and a soft bowl cue fire on phase changes. Call `s.stop()` if the player leaves early.

### Soundscape: `app.soundscape`

`soundscape.mix` holds levels per layer (`AMBIENCE` gives display names). Use `setLayer(id, 0..1)`, `silence()`, `setSleepTimer(minutes)` (0, 15, 30, 45, 60, 90 or 120), and `setMusic(enabled, mood?)` with moods `still`, `night` or `dawn`. Listen for `app.events.on('sleep', ...)` to dim the screen. Audio keeps playing in the background while Soundscape or Breathe is open.

### Meta

- **Petals:** `app.petals`. Animate the counter on every `reward` event.
- **Daily:** `app.isDailyDone('tidepools' | 'lanterns')`, started with `playDaily()`. The reward is paid once.
- **Milestones:** `MILESTONES` and `app.progress.milestones` (unlocked ids).
- **Themes:** `app.themes()` (`{id,name,cost,owned,active}`), `app.buyTheme(id)`, `app.setTheme(id)`.
- **Stats:** `app.stats(gameId)` gives `{sessions, completions, timeMs, pureSolves, perfects, best}`. Also `app.progress.daysPlayed`.
- **Settings:** `app.settings` and `app.updateSettings(patch)`. Volumes are master, music, sfx and ambience; plus `haptics`, `colorScheme`, `reducedMotion`, `colorSymbols`, `zenMode`, `leftHanded`, `keepAwake` and `bloomReminders`.
- **Backup:** `app.exportSave()` gives a string (offer share or copy). `app.importSave(text)` returns a boolean. `app.resetAll()` must sit behind a two-step confirm.

---

## 5. Screens to build

Full list and wireframes are in `docs/design/SCREENS.md`. Summary:

1. **First launch:** three quiet intro cards, then home. Ask nothing.
2. **Home hub:** greeting by time of day, petal counter, today's daily calm card, big game cards (current level and progress), wellbeing row (Breathe, Soundscape), floating bottom nav (Home, Journal, Sounds, Settings).
3. **Game screens:** a top bar (back, title, petals hidden in zen mode), the board, and a bottom tool row (undo, hint, restart or game tools) placed for one thumb. Mirror it when `leftHanded` is on.
4. **Solved sheet:** soft celebration, petals earned, and "Next" or "Back home". Never "You lost".
5. **Garden shop:** seed packets, plots and decorations.
6. **Sand gallery.**
7. **Breathe:** pattern picker, then a full-screen session.
8. **Soundscape mixer:** a card per layer with a vertical slider, the music toggle and mood, and the sleep timer.
9. **Journal:** blooms, flowers and gardens. **Milestones.** **Themes.**
10. **Settings and backup.**

---

## 6. Quality bar

- 60 fps on a mid-range Android phone. Test with CPU throttling.
- Every tap target is at least 44 px. Text contrast meets WCAG AA.
- Works with system font scaling up to 130 %.
- Every interactive element has a pressed state and feedback.
- Loading never shows a spinner longer than 300 ms. Puzzles generate in under 5 ms.
- Ship with an empty-state design for every list (gallery, journal, milestones).
- Writing tone: warm, brief and plain. "Nicely done" over "AMAZING!!!". No exclamation marks in system messages.

## 7. What not to build

- No online features, accounts, leaderboards or analytics.
- No purchases or ads.
- No push notifications except the optional local "your garden has bloomed" notice (off by default). `garden.game.nextBloomAt(now)` gives the time to schedule it.

---

## 8. Work in progress (read before you start)

These were added after the rest of this brief. Check `git log` and the files below for the latest state.

### Figma kit

https://www.figma.com/design/F5WczEgriGxIMwgQWWuMkr. Foundations, core components and most screens are in. Game board pieces and the screens for the new games below were still being built at handoff. Where Figma and `docs/design/` disagree, follow `docs/design/`.

### Four new games

Each is a pure engine module with its own tests, using the same patterns as the existing games: actions return events, there is a `toSave()` / `fromSave()` pair, and a `discoveries` list feeds the album. **None of them is wired into `createStillwater()` yet.** Wire each one the way `app.garden` and `app.tide` are wired: a controller in `src/app/stillwater.ts`, a save slot in `src/engine/save/store.ts`, a cue mapper in `src/app/feedback.ts`, a `GameId` in `src/engine/meta/progress.ts`, and exports in `src/index.ts`.

| Game | What the player does | Engine | Status |
|---|---|---|---|
| **Koi Pond** | Idle pond. Adopt koi that grow over real days (fry to legend), feed them for free, place lily decor, collect petal ripples | `src/engine/games/koi/koi.ts` | Engine done, 52 tests |
| **Starlight** | Calm picross. Fill cells from number clues to reveal a constellation; every puzzle is solvable by logic alone | `src/engine/games/starlight/starlight.ts` | Engine done, 51 tests. 16 constellations, then endless "wandering skies"; `solved` fires once per puzzle |
| **Color Calm** | Paint-by-region mandalas and nature scenes; there is no wrong answer; finished pieces go to a gallery | `src/engine/games/colorcalm/colorcalm.ts` | Engine done, 44 tests. Pay petals only when `completed.first && completed.catalogued`, because generated mandalas can be finished in one tap |
| **Tile Garden** | Relaxed tile matching. Every deal can be cleared, and a free reshuffle is offered when stuck | `src/engine/games/tiles/tiles.ts` | Engine done, 38 tests. Every deal can be cleared; `shuffle()` is free, can be undone and may put back a few pairs when the leftover shape cannot be cleared |

The koi engine's header comment and exports document its API. Follow its rule that every action taking `now` first brings the pond up to date and returns `stage` events ahead of its own; pay petals for every event it returns.

### Collection album

`src/engine/meta/album.ts` (7 tests) is one album for everything found across the app. Build it with `new Album(sections, saved)`, where each section comes from a game catalogue: `SEA_GLASS`, `MEADOW_CHAIN`, `SPECIES`, `BREATH_PATTERNS`, `KOI_DISCOVERIES`, and the new games' catalogues. Call `album.record(section, id, now)` on the matching game events. It returns `found` and `sectionComplete` events; pay `SECTION_REWARD` petals on `sectionComplete` and show a soft "New in your album" toast on `found`. Persist `album.toSave()` in the save data. The UI is a fifth bottom-nav tab, or replaces Journal, showing sections as grids of found and locked cards with gentle hints.
