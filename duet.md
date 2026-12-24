# Stillwater: handoff to Duet

> **Status:** the frontend described here is built. See `docs/design/UI.md`. This file stays as the reference for the engine API.

You are taking over **design and frontend** for Stillwater, an offline phone app of calm, relaxing games. The backend is finished, wired and tested (560 tests, CI green, Android debug APK built by GitHub Actions). Your job has two parts:

1. **Finish the Figma kit**: screens, motion and prototype.
2. **Build the entire frontend** on top of the existing engine, matching the kit.

Repo: `fahadali63/Game`, branch `claude/focused-wozniak-gi0mbx` (draft PR #1). Work on that branch or a branch from it.

Read in this order:

1. This file.
2. `idea.md`: product brief, relaxation rules, the API of the original seven experiences, quality bar. Everything there still applies. Where it conflicts with this file, this file wins.
3. `docs/design/DESIGN_SYSTEM.md`, `docs/design/tokens.json` and `docs/design/SCREENS.md`.
4. The Figma file: https://www.figma.com/design/F5WczEgriGxIMwgQWWuMkr

---

## 1. The product in one screen

Eleven calm experiences in one offline app. There is no account, no ads and no purchases. Petals are the only currency, and the only way to get them is by playing.

| Experience | Facade | Type |
|---|---|---|
| Tide Pools | `app.tide` | Puzzle (sort sea glass), levels plus a daily |
| Lantern Links | `app.lanterns` | Puzzle (connect lanterns), levels plus a daily |
| Merge Meadow | `app.meadow` | Merge board |
| Pocket Garden | `app.garden` | Real-time idle garden |
| Sand & Stone | `app.sand` | Zen sandbox with a gallery |
| Breathe | `app.breathe` | Guided breathing |
| Soundscape | `app.soundscape` | Ambience mixer, music, sleep timer |
| **Starlight** (new) | `app.starlight` | Picross that reveals constellations, levels plus a daily |
| **Koi Pond** (new) | `app.koi` | Real-time idle pond |
| **Color Calm** (new) | `app.colorcalm` | Paint-by-region with a gallery, plus a daily mandala |
| **Tile Garden** (new) | `app.tiles` | Relaxed tile matching, levels plus a daily |
| **Album** (new) | `app.album` | Everything found across all games |

**Relaxation rules (non-negotiable):** no timers, fail states, lives, energy or ads. No streaks that can be lost. No red error states. Unlimited undo and hints, always visible. Nothing dies or wilts. Zen mode hides every number. The engine already enforces all of this. Your UI must not add pressure back in, so: no countdowns, no "only 2 moves left", no shaming copy.

---

## 2. Part one: finish the Figma kit

**Done in the file:**

- **Foundations page:** 6 themes × dark and light (15 colour roles each), game colours, 13 text styles, effects, spacing and radius.
- **Components page, all bound to variables:**
  - **Icons:** 34 icons.
  - **Controls:** Button, Icon Button, Chip, Pill Tabs, Segmented Control, Toggle, Slider, Petal Counter, Level Badge.
  - **Surfaces:** Game Art (all 9 games), Game Card, Stat Tile, Progress Ring, Bottom Nav, Top Bar, Toast, List Row, Daily Calm Card, Empty State, Bottom Sheet, Reward Popup.
  - **Game pieces:**
    - Tide Pools and Lantern Links: Sea Glass, Rock Pool, Lantern, Lantern Cell.
    - Merge Meadow: Meadow Plant (12 tiers), Meadow Cell.
    - Pocket Garden: Garden Plot (stage × watered).
    - Sand & Stone: Sand Tool, Sand Object.
    - Starlight: Star Cell and Clue.
    - Koi Pond: Koi (12 varieties).
    - Color Calm: Paint Swatch.
    - Tile Garden: Tile and Tile Face.
    - Album: Album Entry.

**Still to do:**

1. **Cover page.**
2. **Screens page:** every screen at 390 × 844, dark and light for the main theme. Use `SCREENS.md` for layouts and states. These were never built:
   - Home hub, first launch, and the daily calm card.
   - All 11 game screens, including solved, empty and stuck states.
   - The Koi and Garden shops, and the Sand and Color Calm galleries.
   - Breathe (picker and session), and the Soundscape mixer.
   - **Album**, which replaces "Journal" in `SCREENS.md` §12.
   - Milestones, Themes, Settings and Backup.
   - The Solved reward popup and shared overlays.
3. **Home grid cards** for Starlight, Koi Pond, Color Calm and Tile Garden. The Game Art for them exists but no home screen uses it yet.
4. **Motion page:** Smart Animate examples for every transition in `DESIGN_SYSTEM.md` §7, plus a clickable prototype flow (Home, into a game, solved, back home).
5. **Small fixes:**
   - Stat Tile and Toast variants all show the same sample label; give them real copy.
   - Add the Phosphor `wind` (Breathe) and `waveform` (Sound) icons to `DESIGN_SYSTEM.md` §5, as already used in the kit.

`DESIGN_SYSTEM.md` and `SCREENS.md` predate the four new games and the album. Add their screens in the same style (see §4 below for what each screen needs), and update both docs as you go.

---

## 3. Part two: build the frontend

### Setup

- **Tooling:**
  - Vite 8, TypeScript strict, Capacitor 9 (Android now, iOS ready).
  - **Node 24+** is required by the Capacitor CLI.
- **Framework:** your call. Svelte 5 or Solid are recommended: small, fast in a WebView, and good with fine-grained updates. Keep the bundle lean for mid-range Android phones.
- **Where code goes:** UI code goes in `src/ui/`. `index.html` loads `src/main.ts`, which is a placeholder for you to replace.
- **Rendering:**
  - SVG for the board games (Tide Pools, Lantern Links, Meadow, Starlight, Tile Garden, and Color Calm regions, which are SVG paths in a 0..100 viewBox).
  - `<canvas>` for Sand & Stone raking.
- **Animation:**
  - Use CSS and the Web Animations API, and only animate `transform` and `opacity`.
  - Respect `settings.reducedMotion` by swapping movement for fades.
- **Fonts:** bundle fonts locally, since the app runs offline.
- **Commands:**
  - `npm run dev`, `npm test`, `npm run build` and `npm run android:sync`.
  - The CI workflow (`.github/workflows/android.yml`) runs tests, builds the web app and produces the APK artifact `stillwater-debug-apk`.

**Do not edit `src/engine`, `src/platform` or `src/app`** unless you find a real bug. They are covered by tests. If you change them, run `npm test` and keep it green.

### Booting

```ts
import { createStillwater } from './index';

const app = await createStillwater();         // loads the save, sets up audio, haptics and storage
app.events.on('change', ({ game }) => render(game));
app.events.on('reward', ({ amount, reason, game }) => animatePetals(amount));
app.events.on('milestone', (m) => showToast(m.name));
app.events.on('album', (e) => e.type === 'found' ? showAlbumToast(e.name) : showSectionDone(e.name));
app.events.on('sleep', () => dimScreen());
app.events.on('saveError', () => showGentleStorageWarning());

// Audio can only start after a user gesture (browser rule):
document.addEventListener('pointerdown', () => app.audio?.unlock(), { once: true });

// Capacitor lifecycle:
App.addListener('pause', () => app.pause());
App.addListener('resume', () => app.resume());

// Screens:
app.enter('starlight');  // when a game screen opens (tracks calm time and sessions)
app.leave();             // when it closes
```

Every action runs the engine and plays the right sound and haptic. It also pays petals, updates stats, milestones and the album, then saves. **Don't play sounds or haptics yourself for game actions; the engine already does it.** For UI chrome (buttons, sheets, toggles), call `app.ui()` or `app.ui('ui.open')`. Each action returns its engine events, so you can drive animations from them.

---

## 4. Facade API for the new games and the album

The original seven are documented in `idea.md` §4. Every new controller also exposes `.game` (the engine object) for reading state.

### Starlight: `app.starlight`

A calm picross: fill cells to match the row and column clues, and a constellation is revealed.

- **Actions:**
  - `tap(i)` cycles a cell: empty, then star, then dark.
  - `paint(cells, 'star' | 'dark' | 'empty')` for drag strokes. A stroke is one undo step.
  - `setCell(i, state)`, `undo()`, `redo()`, `restart()`.
- **Hints and checks:**
  - `hint()` returns `{kind:'wrong', cell}`, `{kind:'cell', cell, state, line, cells}` or `{kind:'solved'}`. Highlight the cell and its line softly.
  - `mistakes()` is a gentle check, shown **only when the player asks**.
- **Puzzles:** `playLevel()` and `playDaily()`. Read `mode` and `level`.
- **Reading state (on `app.starlight.game`):**
  - Board: `width`, `height`, `cells` (`'empty'|'star'|'dark'`), `rowClues`, `colClues`.
  - Clue progress: `rowProgress(r)` and `colProgress(c)` return `{satisfied[], done}`. Dim finished clue numbers.
  - Puzzle: `name`, `constellation`, `solved`, `discoveries`.
- **Events:** `fill`, `mark`, `clear`, `lineDone`, `solved {constellation, name, firstDiscovery}`, `undo`, `redo`, `restart`, `invalid`.
- **Screen:**
  - A square board with clues on the top and left.
  - A tool toggle (Star / Dark) for drag painting.
  - On solve, fade the grid into the constellation drawing with its name.
  - Grids go up to 12×12, so cells must stay 24 px or larger. Allow pinch-zoom on small phones.

### Koi Pond: `app.koi`

A real-time idle pond. Koi grow over days from fry to young, grown, elder and legend. Nothing dies.

- **Real time:**
  - Call `tick()` every few seconds while the pond is visible. `resume()` already ticks it.
  - `view()` returns `{fish[], capacity, ripples, paused}`. Each fish has `{id, variety, name, stage, progress 0..1, boosted, canFeed, msToFeed, msToNextStage, swimSeed}`. Use `swimSeed` so each fish swims the same way every time.
  - `nextEventAt()` is for the optional local notification.
- **Actions:**
  - `adopt()`: the first koi is free; the cost after that is `adoptCost()`.
  - `feed(id)` and `feedAll()`: free, 2x growth for an hour, then the fish rests for 3 hours.
  - `rename(id, name)`, `release(id)` (makes room; album entries stay), `collectRipples()` (small petal gifts, capped at 12 h).
  - `expandPond()` (cost `pondCost()`), `buyDecor(id)` (see `LILY_DECOR`).
  - Decor placement: `placeDecor(id, x, y)`, `moveDecor(uid, x, y)`, `removeDecor(uid)`. Positions are 0..1 and normalised.
- **Events:** `adopt`, `feed`, `stage {stage, petals}`, `ripples`, `pondExpanded`, `decorBought`, `decorPlaced`, `decorRemoved`, `rename`, `release`, `invalid {reason}`.
- **Screen:**
  - A full-bleed water surface with gently swimming koi. Lily decor floats on top.
  - Tapping a fish opens a small card with its name, stage, a progress ring, Feed and Rename.
  - There is a shop sheet.
  - A legend fish gets a soft glow.

### Color Calm: `app.colorcalm`

Paint-by-region. There is no wrong colour.

- **Reading state (on `app.colorcalm.game`):**
  - `artwork` is `{id, name, category, regions: [{id, path, suggested}]}`. Paths are SVG `d` strings in a 0..100 viewBox. Later regions are drawn on top, so hit-test from the end backwards.
  - `colorOf(regionId)` returns a hex colour or null. Also `palette`, `progress`, `complete`.
- **Choosing a piece:**
  - `open(artworkId)` for a piece from `ARTWORKS` (10 authored), `openMandala()` for an endless mandala, `openDaily()` for the daily mandala.
- **Painting:**
  - `fill(regionId, colorIndexOrHex)`, `fillMany(ids, color)` (a brush sweep, one undo step), `clear(id)`.
  - `autoFill()` is gentle mode: it fills the suggested colours as one undo step.
  - `undo()`, `redo()`, `restart()`, `hint()`.
  - `setMirror(on)` fills symmetric siblings on mandalas.
- **Palettes:** `setPalette(id)` and `buyPalette(id)`, from `PALETTES` (8 palettes; 4 free).
- **Gallery:** `saveToGallery()`, `loadFromGallery(id)`, `deleteFromGallery(id)`, and `gallery.items`.
- **Rewards:** only the first finish of an authored artwork pays. Endless mandalas pay nothing, so gentle mode can't be farmed. The daily mandala pays the daily gift.

### Tile Garden: `app.tiles`

Mahjong-style matching. Every deal can be cleared.

- **Reading state (on `app.tiles.game`):**
  - `tiles` is `[{id, x, y, z, face, alive, free}]`. x and y are in half-tile steps and z is the layer. Draw higher layers offset up and left with a soft shadow.
  - Also `selected`, `remaining`, `solved`.
  - Faces come from `TILE_FACES`, which gives the name, suit and family.
- **Actions:**
  - `select(id)`: the first tap picks a tile, the second matches it or switches the pick.
  - `shuffle()` is free and can be undone. `undo()`, `restart()`.
  - `hint()` returns `{kind:'pair', a, b}`, `{kind:'shuffle'}` or `{kind:'solved'}`.
- **Puzzles:** `playLevel()` and `playDaily()`.
- **Events:** `select`, `deselect`, `match`, `mismatchSoft`, `blocked` (a soft shake, never red), `stuck` (offer the free shuffle softly), `shuffle`, `solved`, `undo`, `restart`.

### Album: `app.album`

One place for everything found. It replaces the old "Journal" tab.

- **Reading:**
  - `view()` returns sections `[{id, name, game, found, total, complete, entries: [{id, name, hint, color?, found, foundAt}]}]`.
  - Also `completion` (0..1), `foundCount`, `totalCount`, and `recent(6)` for a "recently found" strip.
- **Sections:** Sea Glass, Meadow Blooms, Garden Flowers, Breaths, Constellations, Koi, Paintings and Garden Tiles (120 entries in all). Each section has a `game` so a card can deep-link to that game.
- **Behaviour:**
  - Finds are recorded automatically by the engine. The UI only reads.
  - The `album` app event fires for new finds; show a quiet toast.
  - Completing a section pays a one-off petal gift.
- **Screen:**
  - A segmented header (by game), then a grid of entry cards.
  - Found entries show art and name. Unfound ones show a soft silhouette and the gentle `hint`.
  - At the top: a progress ring and the recently-found strip.

### Shared additions

- **Daily puzzles:** `app.isDailyDone(game)` works for `'tidepools' | 'lanterns' | 'starlight' | 'tiles' | 'colorcalm'`. The Home daily card can rotate between them or show all five as small chips.
- **Levels:** `app.progress.levels` is `{tidepools, lanterns, starlight, tiles}`.
- **Milestones:** `MILESTONES` gained 10 entries for the new games and the album.
- **Reward reasons:** these now include `'grow'`, `'ripples'` and `'album'`.

---

## 5. Navigation

Bottom nav: **Home · Album · Sounds · Settings**. Breathe and Soundscape stay in the Home wellbeing row as well.

Home groups the games:

- **Puzzles:** Tide Pools, Lantern Links, Starlight, Tile Garden.
- **Grow:** Pocket Garden, Koi Pond, Merge Meadow.
- **Create:** Sand & Stone, Color Calm.
- **Wellbeing:** Breathe, Soundscape.

---

## 6. Definition of done

- Every screen in Figma, plus a clickable prototype.
- Every screen built, using tokens only (no hard-coded colours), dark and light, with all 6 themes switchable.
- Every action animated, with sound and haptics coming from the engine.
- Holds 60 fps on a mid-range Android phone with CPU throttling.
- Every tap target is at least 44 px, contrast meets WCAG AA, and layouts hold at 130% font scaling.
- An empty state for every list: galleries, the album, milestones and the pond.
- Zen mode hides every number, and left-handed mode mirrors the tool rows.
- `npm test` and `npm run build` stay green. CI produces a working APK, and you've tested it on a real Android phone.
- Copy is warm, brief and plain. "Nicely done", never "AMAZING!!!". No exclamation marks in system text.

## 7. What not to build

No online features, accounts, leaderboards, analytics, purchases or ads. No push notifications, except optional local ones (off by default): "your garden bloomed" (`app.garden.game.nextBloomAt`) and "a koi grew" (`app.koi.nextEventAt()`).
