# Stillwater Screens

Every screen, its states and an ASCII wireframe at the 390 x 844 reference size. Components and tokens are defined in [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md). Copy shown here is final unless marked as a variable in `{braces}`.

Legend used in wireframes:

```
╭──╮ ╰──╯   glass card (radius 24 to 32)        ( Label )   pill button / chip
[ ]         icon button                          ◉ ○         selected / unselected
▓▓▓░░░      slider or progress                   ✿ 128       petal counter
···         repeats / scroll continues           ⟨ ⟩         pill tab group
```

Global rules
- Status bar 47, home indicator 34. Screen gutter 20.
- Bottom nav (Home, Journal, Breathe, Sound, Settings) is shown on the five top-level screens only.
- Games are full screen with a top bar (back, title, petal counter) and a bottom action rail (undo, hint, restart, plus game tools). Left-handed mode mirrors the rail.
- Zen mode hides: petal numbers (glyph stays), move counts, level numbers, timers, tier badges.

## Navigation map

```
Splash ─► First launch intro (3 steps) ─► Home
Home ─┬─► Daily calm ─► (game in daily mode) ─► Solved reward ─► Home
      ├─► Tide Pools intro ─► Tide Pools play ─► Solved reward ─► next level
      ├─► Lantern Links intro ─► Lantern Links play ─► Solved reward
      ├─► Merge Meadow (direct play) ─► Bloom chain sheet
      ├─► Pocket Garden ─► Seed packets sheet / Decorations sheet / Plot sheet
      ├─► Sand & Stone ─► Gallery ─► Saved garden detail
      ├─► Milestones (from petal counter or Journal)
      └─► Themes (from Settings or Journal)
Nav: Home | Journal | Breathe ─► Session ─► Summary | Sound (mixer) | Settings ─► Backup
```

---

## 1. Splash and first launch

### 1.1 Splash
Shown for at most 1.2 s while saves load. Background gradient only, wordmark fades in (360 ms), a single ripple ring expands from the centre. No spinner.

```
┌──────────────────────────────────┐
│                                  │
│                                  │
│                                  │
│               ◯                  │  ripple ring, 1.2 s, accent at 30 %
│           Stillwater             │  displayL, textPrimary
│                                  │
│                                  │
│                                  │
└──────────────────────────────────┘
```

### 1.2 Gentle intro (3 steps, first launch only)
Swipeable, with "Skip" top-right on every step. Each step is one illustration, one title, one line. Step dots at bottom.

```
Step 1                              Step 2                              Step 3
┌──────────────────────────────┐    ┌──────────────────────────────┐    ┌──────────────────────────────┐
│                      Skip    │    │                      Skip    │    │                      Skip    │
│   ╭────────────────────────╮ │    │   ╭────────────────────────╮ │    │   ╭────────────────────────╮ │
│   │  moonlit pool scene    │ │    │   │  5 game tiles floating │ │    │   │  breath circle + rain  │ │
│   │  (illustration 280)    │ │    │   │  on water              │ │    │   │                        │ │
│   ╰────────────────────────╯ │    │   ╰────────────────────────╯ │    │   ╰────────────────────────╯ │
│  A quiet place to unwind     │    │  Play at your own pace       │    │  Breathe and listen          │
│  No timers. No losing.       │    │  Undo anything. Hints are    │    │  Guided breathing and a      │
│  Nothing to keep up with.    │    │  always free. Earn petals    │    │  soundscape you can mix.     │
│                              │    │  just by playing.            │    │                              │
│                              │    │                              │    │  Haptics   ⟨Off Soft ◉Normal⟩│
│                              │    │                              │    │  Theme     ⟨◉Dark Light Auto⟩│
│          ● ○ ○               │    │          ○ ● ○               │    │          ○ ○ ●               │
│  (        Continue         )  │    │  (        Continue         )  │    │  (      Find your calm     ) │
└──────────────────────────────┘    └──────────────────────────────┘    └──────────────────────────────┘
```
States: step 1 to 3; step 3 offers two quick preferences (haptics, scheme) so the first session already feels right. Reduced motion: steps crossfade.

---

## 2. Home hub

Top-level. Greeting changes with time of day ("Good morning", "Good afternoon", "Good evening", "Still up? Take it slow").

```
┌──────────────────────────────────┐
│ 9:41                        ▮▮▮  │
│ Good evening                ✿ 128│  displayL left, petal counter right
│ Day 23 with Stillwater           │  caption textSecondary ("23 days visited")
│                                  │
│╭────────────────────────────────╮│  DAILY CALM CARD (featured)
││ TODAY'S CALM               23  ││  overline              numeralL
││ Lantern Links         days     ││  headline              caption
││ ╭──────────╮          visited  ││
││ │ ▫▪▫▫ mini│                   ││
││ │ board    │   ( Play today )  ││  primary S
││ ╰──────────╯                   ││
│╰────────────────────────────────╯│
│                                  │
│ GAMES                            │  overline
│╭───────────────╮╭───────────────╮│  2-col grid of game cards, 170 x 168
││ ╭───╮         ││ ╭───╮         ││
││ │ ≋ │ Tide    ││ │ ✺ │ Lantern ││
││ ╰───╯ Pools   ││ ╰───╯ Links   ││
││ Level 14      ││ Level 9  Daily││
│╰───────────────╯╰───────────────╯│
│╭───────────────╮╭───────────────╮│
││ ✿ Merge       ││ ❀ Pocket      ││
││   Meadow      ││   Garden      ││
││ Tulip found   ││ 3 ready       ││  status uses successText when ready
│╰───────────────╯╰───────────────╯│
│╭────────────────────────────────╮│
││ ◌ Sand & Stone    Gallery of 5 ││  full width
│╰────────────────────────────────╯│
│ FOR A MOMENT                     │
│╭───────────────╮╭───────────────╮│
││ Breathe       ││ Soundscape    ││
││ Calm · 4 in 6 ││ Rain, Birds   ││
│╰───────────────╯╰───────────────╯│
│ ···                              │
│  ╭──────────────────────────╮    │  floating nav
│  │ ⌂    ▤     ≈     ♪    ⚙ │    │
│  │Home Journal Breathe Sound Set│ │
│  ╰──────────────────────────╯    │
└──────────────────────────────────┘
```

States
- **First visit:** daily card reads "Your first calm puzzle"; game cards show "Start" instead of levels.
- **Daily done:** card shows `successSoft` chip "Done today, +15 petals" and a "Play again" ghost button (no extra reward).
- **Garden ready:** Pocket Garden status "3 blooms ready" in `successText`, small dot on the icon.
- **Milestone just earned:** a toast "Milestone: Tidekeeper  +40" slides above the nav.
- **Zen mode:** petal counter shows glyph only, "Day 23" line hidden, levels hidden.
- **Light mode:** same layout, glass becomes frosted white.

---

## 3. Daily calm card (detail)

Tapping the card opens the day's puzzle directly. The card itself has three states:

```
Available                          In progress                        Done
╭──────────────────────────────╮   ╭──────────────────────────────╮   ╭──────────────────────────────╮
│ TODAY'S CALM            23   │   │ TODAY'S CALM            23   │   │ TODAY'S CALM            23   │
│ Lantern Links      days      │   │ Lantern Links      days      │   │ Lantern Links      days      │
│ Same puzzle for everyone     │   │ ◔ 3 of 5 lanterns lit        │   │ ( ✓ Done today  +15 ✿ )      │
│              ( Play today )  │   │              ( Continue )    │   │              ( Play again )  │
╰──────────────────────────────╯   ╰──────────────────────────────╯   ╰──────────────────────────────╯
```
The daily game rotates through Tide Pools, Lantern Links and Merge Meadow (a "grow a Daisy" goal). Missing a day changes nothing; there is no streak.

---

## 4. Game intro and level select

Used by Tide Pools and Lantern Links (level-based). Merge Meadow, Pocket Garden and Sand & Stone open straight into play.

```
┌──────────────────────────────────┐
│ [‹]        Tide Pools      ✿ 128 │
│╭────────────────────────────────╮│  hero scene, 220 tall
││   rock pools with sea glass    ││
││                                ││
││  LEVEL                         ││
││  14                            ││  numeralL
│╰────────────────────────────────╯│
│ Sort the sea glass so every pool │  body
│ holds one colour.                │
│                                  │
│ ⟨ ◉Levels   Daily   Stats ⟩      │  pill tabs
│                                  │
│ ╭────╮╭────╮╭────╮╭────╮╭────╮   │  level badges grid (5 per row)
│ │ 10✓││ 11✓││ 12✓││ 13✓││ 14 │   │  14 = current (accentSoft)
│ ╰────╯╰────╯╰────╯╰────╯╰────╯   │
│ ╭────╮╭────╮╭────╮···            │  15+ = dot, not padlock
│ │ 15·││ 16·││ 17·│               │
│ ╰────╯╰────╯╰────╯               │
│                                  │
│ (          Play level 14       ) │  primary L
└──────────────────────────────────┘
```
States: **Levels** tab (default), **Daily** tab (today's puzzle card and the last 7 days as small done/not done dots, both neutral colours), **Stats** tab (stat tiles: Solved, Without hints, Time played; Lantern Links adds Perfect boards). Completed levels can be replayed. Zen mode: no numbers on badges, just "Continue".

---

## 5. Tide Pools

```
Playing                                       Pool selected + targets
┌──────────────────────────────────┐          ┌──────────────────────────────────┐
│ [‹]   Tide Pools · 14    ✿ 128   │          │ [‹]   Tide Pools · 14    ✿ 128   │
│                         12 moves │          │                                  │
│                                  │          │       ▲▲  lifted run             │
│  ╭──╮ ╭──╮ ╭──╮ ╭──╮ ╭──╮        │          │  ╭──╮ ╭──╮ ╭──╮ ╭──╮ ╭──╮        │
│  │● │ │▲ │ │■ │ │◆ │ │  │        │          │  │● │ │  │ │■ │ │◆ │ │  │        │
│  │▲ │ │● │ │◆ │ │■ │ │  │        │          │  │▲ │ │● │ │◆ │ │■ │ │  │ glow  │
│  │■ │ │◆ │ │● │ │▲ │ │  │        │          │  │■ │ │◆ │ │● │ │▲ │ │  │ =target│
│  │◆ │ │■ │ │▲ │ │● │ │  │        │          │  │◆ │ │■ │ │▲ │ │● │ │  │        │
│  ╰──╯ ╰──╯ ╰──╯ ╰──╯ ╰──╯        │          │  ╰──╯ ╰──╯ ╰──╯ ╰──╯ ╰──╯        │
│  ╭──╮ ╭──╮                       │          │  ...                             │
│  │  │ │  │  (2 empty pools)      │          │                                  │
│  ╰──╯ ╰──╯                       │          │                                  │
│                                  │          │                                  │
│ ╭──────────────────────────────╮ │          │                                  │
│ │ [↶ Undo] [💡 Hint] [⟲ Restart]│ │          │  action rail                     │
│ ╰──────────────────────────────╯ │          │                                  │
└──────────────────────────────────┘          └──────────────────────────────────┘
```
Interaction: tap a pool to pick up its top run, tap another to pour. Tap the same pool again to put it down.

States
- **Playing:** pools in 1 or 2 rows (more than 6 pools wraps), move count top-right (hidden in Zen).
- **Pool selected:** top run lifts; valid targets glow softly; invalid pools do not change.
- **Invalid pour:** target wobbles, `gentleNo` + `ui.softNo`, toast only on the third try in a row: "That pool needs a matching colour on top."
- **Pool complete:** foam ring settles on the full pool, `tide.poolComplete`.
- **Hint shown:** dotted accent arc from source pool to target pool, both pools get `accentSoft` rims, caption above the rail: "Try pouring from the third pool into the empty one." If the best hint is to step back, hint reads "A few steps back opens things up" and the Undo button pulses once.
- **Solved:** pieces shimmer once, then the reward popup (section 13).
- **Colour-blind symbols on:** shapes drawn on each pebble (shown above).

---

## 6. Lantern Links

```
Playing (6 x 6)                               Hint shown
┌──────────────────────────────────┐          ┌──────────────────────────────────┐
│ [‹]  Lantern Links · 9   ✿ 128   │          │ [‹]  Lantern Links · 9   ✿ 128   │
│ 3 of 5 lit           Filled 72 % │          │ 3 of 5 lit           Filled 72 % │
│ ╭──────────────────────────────╮ │          │ ╭──────────────────────────────╮ │
│ │ ●━━━━━━━●  ·    ·    ▲   ·   │ │          │ │ ●━━━━━━━●  ·    ·    ▲   ·   │ │
│ │ ·    ·    ·    ■━━━━┓    ·   │ │          │ │ ·    ·    ·    ■━━━━┓    ·   │ │
│ │ ◆    ·    ·    ·    ┃    ·   │ │          │ │ ◆┄┄┄┄┄┄┄┄┐    ·    ┃    ·   │ │  dotted ghost
│ │ ┃    ★    ·    ·    ■    ·   │ │          │ │ ┃    ★    ┆    ·    ■    ·   │ │  path for ◆
│ │ ┃    ·    ·    ·    ·    ▲   │ │          │ │ ┃    ·    ┆    ·    ·    ▲   │ │
│ │ ◆    ·    ★    ·    ·    ·   │ │          │ │ ◆    ·    ★    ·    ·    ·   │ │
│ ╰──────────────────────────────╯ │          │ ╰──────────────────────────────╯ │
│                                  │          │  Ember connects around the edge. │
│ ╭──────────────────────────────╮ │          │ ╭──────────────────────────────╮ │
│ │ [↶ Undo] [💡 Hint] [⟲ Restart]│ │          │ │ [↶ Undo] [💡 Hint] [⟲ Restart]│ │
│ ╰──────────────────────────────╯ │          │ ╰──────────────────────────────╯ │
└──────────────────────────────────┘          └──────────────────────────────────┘
```
Interaction: drag from a lantern to draw a path; drag back to shorten; crossing another path cuts it. Lifting the finger keeps the path.

States
- **Drawing:** head cell brighter, `tick` per cell, magnifier loupe on boards 8 x 8 and above.
- **Connected:** both lanterns glow fully, `connect`.
- **Blocked:** dragging into a lantern of another colour gives a bump and `gentleNo`.
- **Hint shown:** ghost path of one colour (from the engine's solution) at 40 % with a caption.
- **Solved:** all lanterns pulse once in sequence (60 ms stagger), then reward. If every cell is filled, the reward shows the "Perfect Glow" chip.
- **Zen mode:** counters row hidden.

---

## 7. Merge Meadow

```
Playing                                       Merge (drag)
┌──────────────────────────────────┐          ┌──────────────────────────────────┐
│ [‹]   Merge Meadow       ✿ 128   │          │ [‹]   Merge Meadow       ✿ 128   │
│ Next bloom: Peony  ⟨ Chain ›⟩    │          │                                  │
│ ╭──────────────────────────────╮ │          │ ╭──────────────────────────────╮ │
│ │ ╭──╮╭──╮╭──╮╭──╮╭──╮         │ │          │ │ ╭──╮╭──╮╭──╮╭──╮╭──╮         │ │
│ │ │s1││s2││  ││c3││d4│         │ │          │ │ │s1││◌ ││  ││c3││d4│         │ │
│ │ ╰──╯╰──╯╰──╯╰──╯╰──╯         │ │          │ │ ╰──╯╰──╯╰──╯╰──╯╰──╯   ╭──╮  │ │
│ │ ╭──╮╭──╮╭──╮╭──╮╭──╮         │ │          │ │ ╭──╮╭──╮╭──╮╭──╮╭──╮   │s2│ dragged
│ │ │  ││s2││b5││  ││s1│         │ │          │ │ │  ││◎ ││b5││  ││s1│   ╰──╯  │ │
│ │ ╰──╯╰──╯╰──╯╰──╯╰──╯   5x6   │ │          │ │ ╰──╯╰──╯╰──╯╰──╯╰──╯         │ │
│ │ ... 4 more rows              │ │          │ │ ◎ = matching Sprout ringed    │ │
│ ╰──────────────────────────────╯ │          │ ╰──────────────────────────────╯ │
│                                  │          │                                  │
│  [↶ Undo]     ( ◍ Sow )   [⌧]    │          │                                  │
│              seed basket  return │          │                                  │
└──────────────────────────────────┘          └──────────────────────────────────┘
```
Tiles show tier illustrations; small number badges (1 to 12) top-left, hidden in Zen.

States
- **Sow:** tap the seed basket, a Seed drops into a random empty cell.
- **Merge:** drag onto an identical plant; merge pop; petals float to the counter on first discovery.
- **New bloom discovered:** chip "New bloom: Tulip" and the Journal gets a dot.
- **Starbloom ready:** tile shimmers gold; tap shows a small popover "Gather bouquet  +40 ✿".
- **Meadow full:** seed basket shows "Meadow is full" caption; the hint glow (engine `mergeablePairs`) highlights any pairs; if none, caption suggests "Gather a bouquet or return a plant to the soil." Never a fail state.
- **Return to soil:** drag a plant onto the return button (or long-press then "Return to soil"), small petal refund.
- **Undo:** steps back the last action only (engine provides one level of undo for this game). The button label reads "Undo" and dims after use until the next action.
- **Bloom chain sheet:** half sheet listing all 12 tiers from `MEADOW_CHAIN`; undiscovered tiers show a soft silhouette and "Not yet grown".

---

## 8. Pocket Garden

```
Garden                                        Seed packets sheet
┌──────────────────────────────────┐          ┌──────────────────────────────────┐
│ [‹]   Pocket Garden      ✿ 128   │          │  (garden dimmed under scrim)     │
│ 3 blooms ready      ( Harvest all)│         │╭────────────────────────────────╮│
│ ╭──────────────────────────────╮ │          ││            ───                 ││
│ │  scene: fence, bird bath,    │ │          ││ Seed packets                   ││
│ │  lantern (decorations)       │ │          ││ ⟨ ◉Seeds  Decorations ⟩        ││
│ │ ╭──────╮╭──────╮╭──────╮     │ │          ││ ╭────────────╮╭────────────╮   ││
│ │ │ ✿    ││ ⌁    ││ ✿    │     │ │          ││ │ Chamomile  ││ Lavender   │   ││
│ │ │Harvest││ ◔ 20m││Harvest│    │ │          ││ │ 10 min     ││ 30 min     │   ││
│ │ ╰──────╯╰──────╯╰──────╯     │ │          ││ │ +4 ✿ yield ││ +9 ✿ yield │   ││
│ │ ╭──────╮╭──────╮╭──────╮     │ │          ││ │ ( Plant )  ││ ( Plant )  │   ││
│ │ │ ✿    ││ empty││ ┄60✿┄│     │ │          ││ ╰────────────╯╰────────────╯   ││
│ │ │Harvest││  +   ││ open │     │ │          ││ ╭────────────╮╭────────────╮   ││
│ │ ╰──────╯╰──────╯╰──────╯     │ │          ││ │ Sunflower  ││ Forget-me- │   ││
│ ╰──────────────────────────────╯ │          ││ │ 1 hr       ││ not 1.5 hr │   ││
│                                  │          ││ │(Unlock 40✿)││(Unlock 70✿)│   ││
│ [💧 Water all] [🌱 Seeds] [🪑 Decor]│        ││ ╰────────────╯╰────────────╯   ││
└──────────────────────────────────┘          │╰────────────────────────────────╯│
                                              └──────────────────────────────────┘
```
Plots: 4 open at start (`STARTING_PLOTS`), up to 9 (`MAX_PLOTS`); the next locked plot shows its cost from `plotCost`.

States
- **Empty plot:** tap opens the seed packets sheet pre-targeted to that plot.
- **Growing:** stage illustration (seed, sprout, young, budding), ring with "About 20 min" (hidden in Zen, ring stays).
- **Watered:** darker soil + "Watered" chip; growth runs twice as fast for 2 hours (`WATER_BOOST`, `WATER_DURATION`). Watering again while watered: gentle no, toast "Already watered. It will stay moist for a while."
- **Bloom ready:** bobbing flower, "Harvest" chip; "Harvest all" appears in the header.
- **Harvest:** flower lifts, petals fly to the counter; first bloom of a species adds "New in your journal".
- **Coming back after days away:** everything is in full bloom; a calm header line "Your garden kept growing while you were away." Nothing has wilted.
- **Shop (seed packets / decorations):** packets show grow time, yield and blurb from `SPECIES`; locked packets have a petal-cost secondary button; unaffordable shows "Need {n} more" without disabling the look. Decorations tab lists `DECORATIONS` with cost; owned items show "Place" which enters placement mode (drag on the scene, tap to confirm).
- **Bloom reminders:** if enabled in settings, an optional local notification "Your Lavender has bloomed." Off by default.

---

## 9. Sand & Stone and gallery

```
Raking                                        Gallery
┌──────────────────────────────────┐          ┌──────────────────────────────────┐
│ [‹]   Sand & Stone   [▢ Gallery] │          │ [‹]   Gallery              5/24  │
│ ╭──────────────────────────────╮ │          │ ╭──────────────╮╭──────────────╮ │
│ │≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈│ │          │ │ ≈≈ ◍ ≈≈      ││  ◌◌ ≈≈ ●     │ │
│ │≈≈≈≈≈≈≈≈ ◜◝ ≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈│ │          │ │ Morning      ││ Rain garden  │ │
│ │≈≈≈≈≈≈≈ (●) ≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈│ │          │ │ 12 Dec       ││ 9 Dec        │ │
│ │≈≈≈≈≈≈≈≈ ◟◞ ≈≈≈≈≈ ◍ ≈≈≈≈≈≈≈≈≈≈│ │          │ ╰──────────────╯╰──────────────╯ │
│ │≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈│ │          │ ╭──────────────╮╭──────────────╮ │
│ │≈≈≈≈≈≈≈≈≈≈ full-bleed tray ≈≈≈│ │          │ │ ...          ││ ...          │ │
│ ╰──────────────────────────────╯ │          │ ╰──────────────╯╰──────────────╯ │
│ ╭──────────────────────────────╮ │          │                                  │
│ │ ◉rake3 rake5 comb finger smooth│ │        │  Empty: "Your gallery is waiting.│
│ │ [◍ Stones] [↶] [↷]  ( Save ) │ │          │  Rake a garden and save it here."│
│ ╰──────────────────────────────╯ │          │  ( Start raking )                │
└──────────────────────────────────┘          └──────────────────────────────────┘
```
Tools from `RAKE_TOOLS`: Three-tine rake, Wide rake, Fine comb, Fingertip, Smoothing board. Objects from `OBJECT_KINDS` open in a half sheet (free stones first, then petal-unlocked Moss mound, Sea shell, Bonsai, Stone lantern, Little bridge). Sand colour picker (white, warm, dusk, moon) in the "⋯" menu.

States
- **Raking:** groove draws under the finger, `sand.rake` with rate limit.
- **Object selected:** dashed ring, drag to move, two-finger rotate/scale, "Remove" mini button.
- **Blocked placement:** gentle wobble (overlap or object limit of 40); at the limit, toast "The tray is full. Remove a stone to add another."
- **Save:** sheet asks for a name (pre-filled "Garden {n}"), then the tray shrinks into a gallery thumbnail. At 24 saved gardens (`MAX_GALLERY`), the sheet offers to replace one instead.
- **Clear sand:** confirm sheet "Smooth all the sand? Stones stay where they are." with undo toast after.
- **Gallery detail:** full preview, actions: Open and continue, Rename, Delete (confirm sheet + undo toast).

---

## 10. Breathe

```
Pick a pattern                                Session (inhale)                     Summary
┌──────────────────────────────────┐          ┌──────────────────────────────┐     ┌──────────────────────────────┐
│ Breathe                          │          │ [✕]       Calm          ◷ 3m │     │                              │
│ Find a rhythm that suits you     │          │                              │     │   ╭────────────────────────╮ │
│╭────────────────────────────────╮│          │                              │     │   │ ✓ Session complete     │ │
││ ◉ Calm              4 · 6      ││          │          ╭────────╮          │     │   │ 5 minutes · 30 breaths │ │
││ In for 4, out for 6. A longer  ││          │       ╭──┤        ├──╮       │     │   │ +10 ✿  One Breath      │ │
││ out-breath helps you settle.   ││          │       │  │   4    │  │       │     │   ╰────────────────────────╯ │
│╰────────────────────────────────╯│          │       ╰──┤        ├──╯       │     │                              │
│╭────────────────────────────────╮│          │          ╰────────╯          │     │  ( Done )                    │
││ ○ Box             4 · 4 · 4 · 4││          │                              │     │  ( Breathe again )  ghost    │
│╰────────────────────────────────╯│          │         Breathe in           │     └──────────────────────────────┘
│╭────────────────────────────────╮│          │                              │
││ ○ Even            5.5 · 5.5    ││          │   ▓▓▓▓▓▓░░░░░░░ cycle 3 of 10│
│╰────────────────────────────────╯│          │                              │
│╭────────────────────────────────╮│          │   [⏸]                        │
││ ○ Sleep           4 · 7 · 8    ││          └──────────────────────────────┘
│╰────────────────────────────────╯│
│ Length ⟨ 1m ◉3m 5m 10m ⟩         │
│ Sound  ( Soft rain ▾ )  Haptics ●│
│ (          Begin             )   │
│  floating nav                    │
└──────────────────────────────────┘
```
Patterns from `BREATH_PATTERNS`: Calm, Box, Even, Sleep (with their descriptions). Phase labels from the engine: "Breathe in", "Hold", "Breathe out".

States
- **Pick:** one pattern selected (radio cards); length pills; optional ambience from the soundscape; haptic cue toggle.
- **Session:** nav hidden, screen kept awake (`keepAwake`). Shape scale from `breathAt().scale`; large countdown `numeralXL` (hidden in Zen, where the shape alone guides). Phase change fires `breathIn` / `breathHold` / `breathOut` and `breathe.cue`.
- **Paused:** shape freezes, overlay "Paused" with Resume and End.
- **End early:** no penalty; summary shows the time spent.
- **Summary:** total time, breaths, petals and any milestone (One Breath, Deep Calm).
- **Reduced motion:** shape range narrows to 0.75 to 1.0 or turns into a filling ring.

---

## 11. Soundscape mixer

```
┌──────────────────────────────────┐
│ Soundscape                       │
│ Mix your own quiet               │
│╭────────────────────────────────╮│  now playing card
││  ≋ ≋ ≋  (visualiser, slow)      ││
││  ( ⏸ Pause )      ◑ Sleep 30m  ││
│╰────────────────────────────────╯│
│ ⟨ ◉Mix   Presets ⟩               │
│╭────────────────────────────────╮│
││ ☂ Soft rain               50 % ││
││ ▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░          ││
││ ▢ Rain on the window       0 % ││  at 0 the row dims to tertiary
││ ░░░░░░░░░░░░░░░░░░░░          ││
││ ≈ Wind in the grass        0 % ││
││ ∿ Ocean waves              0 % ││
││ ⌇ Forest stream            0 % ││
││ ✦ Morning birds           25 % ││
││ ☾ Night crickets           0 % ││
│╰────────────────────────────────╯│
│╭────────────────────────────────╮│
││ ♪ Gentle music             [●] ││  toggle musicEnabled
││ Music volume  ▓▓▓▓▓░░░░░       ││
│╰────────────────────────────────╯│
│  floating nav                    │
└──────────────────────────────────┘
```
Layers and names exactly from `AMBIENCE`. Sleep timer sheet options from `SLEEP_TIMER_OPTIONS`: Off, 15, 30, 45, 60, 90, 120 minutes.

States
- **Playing / paused.**
- **Sleep timer running:** chip shows remaining time (hidden in Zen, chip shows a moon only); the last 60 s fade out; ends with `stinger.end` at low volume.
- **Presets tab:** Rainy study (rain + window), Seaside (waves + birds), Forest night (stream + crickets), Meadow wind (wind + birds). Selecting a preset animates sliders to new values (`gentle` spring).
- **Muted globally:** banner "Sound is muted in Settings" with a ghost "Unmute" action.

---

## 12. Journal (collection)

```
┌──────────────────────────────────┐
│ Journal                          │
│ ⟨ ◉Meadow  Garden  Sand  Stats ⟩ │
│╭────────────────────────────────╮│
││ BLOOMS DISCOVERED        8/12  ││
││ ╭────╮╭────╮╭────╮╭────╮       ││  4-col grid of tier tiles
││ │Seed││Sprt││Clvr││Dais│       ││
││ ╰────╯╰────╯╰────╯╰────╯       ││
││ ╭────╮╭────╮╭────╮╭────╮       ││
││ │Bttr││Popy││Blue││Tulp│       ││
││ ╰────╯╰────╯╰────╯╰────╯       ││
││ ╭────╮╭────╮╭────╮╭────╮       ││  silhouettes for undiscovered
││ │ ?  ││ ?  ││ ?  ││ ?  │       ││
││ ╰────╯╰────╯╰────╯╰────╯       ││
│╰────────────────────────────────╯│
│╭──────────────╮╭────────────────╮│
││ ✿ Milestones ││ ◐ Themes       ││  shortcuts
││ 7 of 19      ││ 2 of 6         ││
│╰──────────────╯╰────────────────╯│
│  floating nav                    │
└──────────────────────────────────┘
```
Tabs
- **Meadow:** 12 tiers of `MEADOW_CHAIN`, discovered in colour with name, others as silhouettes labelled "Not yet grown".
- **Garden:** 10 species from `SPECIES`, each with harvest count and blurb; unbloomed show the seed packet outline.
- **Sand:** saved zen gardens (links to Gallery).
- **Stats:** days visited (`numeralL`), total petals earned, time per game, daily puzzles finished. No streaks.
- Tapping a tile opens a detail sheet with the illustration large, name and where it came from.

---

## 13. Solved celebration (reward popup)

```
┌──────────────────────────────────┐
│  (game dimmed under scrim)       │
│                                  │
│ ╭──────────────────────────────╮ │
│ │        ✿   ✿    ✿            │ │  petal burst
│ │      ╭──────────────╮        │ │
│ │      │ sea glass art│        │ │
│ │      ╰──────────────╯        │ │
│ │        Pool sorted           │ │  title
│ │   12 moves, no hints used    │ │  body textSecondary (hidden in Zen)
│ │                              │ │
│ │          ✿ +15               │ │  numeralXL in petal
│ │  ( ★ Milestone: Tidekeeper ) │ │  optional chip
│ │                              │ │
│ │ (         Next level       ) │ │  primary
│ │        Back to home          │ │  ghost
│ ╰──────────────────────────────╯ │
└──────────────────────────────────┘
```
Titles per game: Tide Pools "Pool sorted", Lantern Links "All lanterns lit" (perfect: "Every cell aglow"), daily: "Today's calm, complete". Merge Meadow, Pocket Garden and Sand & Stone use toasts and small bursts instead of a modal, so play is never interrupted.

---

## 14. Milestones

```
┌──────────────────────────────────┐
│ [‹]   Milestones          7/19   │
│ ⟨ ◉All  Earned  Ahead ⟩          │
│╭────────────────────────────────╮│
││ ◉ First Pour              +10 ✿││  earned: accentSoft icon circle, check
││   Solve your first Tide Pool.  ││
││────────────────────────────────││
││ ◔ Tidekeeper              +40 ✿││  ahead: progress ring 40 "14/25"
││   Solve 25 Tide Pools.         ││
││────────────────────────────────││
││ ○ Sea Glass Collector    +120 ✿││
││   Solve 100 Tide Pools.        ││
││ ···                            ││
│╰────────────────────────────────╯│
└──────────────────────────────────┘
```
All 19 entries from `MILESTONES` grouped by game (Tide Pools, Lantern Links, Merge Meadow, Pocket Garden, Sand & Stone, Breathe and Sound, Visits). Progress rings show partial progress where it can be computed (for example days visited 5/7). Zen mode hides the numbers; rings remain.

---

## 15. Themes

```
┌──────────────────────────────────┐
│ [‹]   Themes                ✿ 128│
│ Scheme ⟨ Auto ◉Dark  Light ⟩     │
│╭──────────────╮╭────────────────╮│
││ ▒ preview ▒  ││ ▒ preview ▒    ││  2-col theme cards (live mini home)
││ Night Tide   ││ Moss Garden    ││
││ ( ✓ In use ) ││ ( Unlock 120 ✿)││
│╰──────────────╯╰────────────────╯│
│╭──────────────╮╭────────────────╮│
││ First Light  ││ Sakura         ││
││ (Unlock 200✿)││ (Need 172 more)││
│╰──────────────╯╰────────────────╯│
│╭──────────────╮╭────────────────╮│
││ Dune         ││ Aurora         ││
││ (Unlock 350✿)││ (Unlock 500✿)  ││
│╰──────────────╯╰────────────────╯│
└──────────────────────────────────┘
```
Names, costs and descriptions from `THEMES`. Tapping any theme previews it live for the whole screen (even if not owned) with a bottom bar "Previewing Sakura  ( Unlock 300 ✿ )  ( Cancel )". States per card: in use, owned, unlockable, need more petals.

---

## 16. Settings

```
┌──────────────────────────────────┐
│ Settings                         │
│ SOUND                            │
│╭────────────────────────────────╮│
││ Master      ▓▓▓▓▓▓▓▓░░   80 %  ││
││ Music       ▓▓▓▓▓░░░░░   50 %  ││
││ Effects     ▓▓▓▓▓▓▓▓░░   80 %  ││
││ Ambience    ▓▓▓▓▓▓░░░░   60 %  ││
││ Mute all                  [○]  ││
│╰────────────────────────────────╯│
│ FEEL                             │
│╭────────────────────────────────╮│
││ Haptics   ⟨ Off  Soft ◉Normal ⟩││
││ Colour scheme ⟨Auto ◉Dark Light⟩││
││ Theme                Night Tide›││
││ Reduced motion            [○]  ││
││ Colour-blind symbols      [○]  ││
││ Zen mode (hide numbers)   [○]  ││
││ Left-handed               [○]  ││
││ Keep screen awake         [●]  ││
│╰────────────────────────────────╯│
│ GENTLE NUDGES                    │
│╭────────────────────────────────╮│
││ Sleep timer default      Off  ›││
││ Bloom reminders           [○]  ││
│╰────────────────────────────────╯│
│ YOUR DATA                        │
│╭────────────────────────────────╮│
││ Backup and restore            ›││
││ About and credits             ›││
│╰────────────────────────────────╯│
│  floating nav                    │
└──────────────────────────────────┘
```
Every setting maps 1:1 to `Settings` in `settings.ts`. Changing haptics plays a sample `tap` at the new strength. Toggling Zen mode shows a one-line explanation under the row the first time.

---

## 17. Backup and restore

```
┌──────────────────────────────────┐
│ [‹]   Backup and restore         │
│╭────────────────────────────────╮│
││ ⬡  Everything stays on this    ││
││    phone. Make a backup file   ││
││    to move or keep your        ││
││    progress.                   ││
│╰────────────────────────────────╯│
│╭────────────────────────────────╮│
││ Export backup                  ││
││ Saves petals, games, gardens   ││
││ and settings to one file.      ││
││ ( ⤓ Save backup file )         ││
││ Last backup: 2 Dec             ││
│╰────────────────────────────────╯│
│╭────────────────────────────────╮│
││ Import backup                  ││
││ Replaces what is on this phone.││
││ ( ⤒ Choose a file )  secondary ││
│╰────────────────────────────────╯│
└──────────────────────────────────┘
```
States
- **Export success:** toast "Backup saved".
- **Import confirm:** centre modal showing what the file contains ("23 days visited, 1,240 petals, 5 gardens, saved 2 Dec") with "Replace my progress" (secondary, not red) and "Keep what I have" (primary).
- **Import problem:** `neutralSoft` card "This file does not look like a Stillwater backup. Nothing was changed." No error colour.
- **Import done:** toast "Welcome back. Your progress is restored."

---

## 18. Shared overlays

- **Confirm sheet** (clear sand, delete garden, restart level): title, one line, primary "Keep it", secondary action label. Always followed by an undo toast where the engine allows it.
- **Toasts:** see component spec.
- **Pause menu in games** (from the top bar menu): Resume, Restart, How to play, Sound, Settings. No "Quit" wording; back simply returns home and the game is saved.
- **How to play sheet:** three illustrated steps per game.
