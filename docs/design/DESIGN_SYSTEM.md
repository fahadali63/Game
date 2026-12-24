# Stillwater Design System

Version 1.0. Source of truth for colour, type, layout, components, motion and feedback.
Machine-readable tokens live in [`tokens.json`](./tokens.json). Screen-by-screen layouts live in [`SCREENS.md`](./SCREENS.md).
Every name used here for games, colours, milestones, haptics and sounds comes from `src/` so the UI and the engine never drift.

---

## 1. Principles

1. **Still water first.** The default state of every screen is calm: one focal element, generous space, nothing blinking. Motion only answers the player; it never asks for attention.
2. **One gentle accent.** Each theme has exactly one accent colour (Aurora adds a second only for gradients). The accent marks the single most useful action on a screen. Everything else is glass and type.
3. **Glass with depth, not glare.** Cards are frosted panels over a softly lit water background. Depth comes from blur, a 1 px top highlight and a low inner glow, never from hard drop shadows or neon edges.
4. **Big, friendly numbers.** Petals, days visited and level numbers are set large and round (Nunito ExtraBold). In Zen mode they disappear entirely and the layout still balances.
5. **Nothing can go wrong.** No timers, lives, energy, fail screens, ads or red. A move that cannot happen gets a soft wobble, the `gentleNo` haptic and `ui.softNo`; never an error colour or a message that blames.
6. **Card within card.** Hierarchy is built by nesting: a 28 px outer glass card holds 20 px inner tiles. Inner radius = outer radius minus padding, so curves stay concentric.
7. **Thumb first, one hand.** Primary actions sit in the bottom third. Left-handed mode mirrors the in-game action rail. Every target is at least 48 x 48 pt.
8. **Accessible by default.** All text meets WCAG 2.2 AA on every theme and mode (checked in section 2.4). Colour is never the only signal: each game colour has a symbol, and selection states always change shape or lift as well as colour.

---

## 2. Colour

### 2.1 Structure

Colour is defined as **roles**, resolved per **theme** (6) and **mode** (dark, light). Components only ever reference roles. Mode follows `settings.colorScheme` (`system`, `dark`, `light`); theme follows `settings.theme` using the ids in `progress.ts THEMES`.

| Role | Use |
|---|---|
| `bg` | Screen background base. |
| `bgDeep` | Bottom stop of the background gradient. |
| `bgGlow` | Soft radial light at top of screen (moon on water). 120 px blur, 60 % opacity. |
| `surface` | Solid equivalent of `glass` over `bg`. Use when blur is unavailable or Reduce Transparency is on. |
| `surfaceRaised` | Solid equivalent of `glassStrong`. Used for contrast checks. |
| `glass` | Default card fill (translucent). Always paired with backdrop blur `blur.glass`. |
| `glassStrong` | Inner tiles, selected cards, sheets, bottom nav. |
| `glassSunken` | Wells: input tracks, game board wells, progress tracks. |
| `stroke` | 1 px card border. |
| `strokeStrong` | Selected and focused borders, dividers in light mode. |
| `innerGlow` | Top highlight line and inner glow on glass. |
| `textPrimary` | Titles, numbers, body. |
| `textSecondary` | Supporting text, inactive tab labels. |
| `textTertiary` | Captions, metadata, placeholders. Passes 4.5:1, so it can be small. |
| `accent` | The one action colour: primary buttons, selected nav icon, progress fills, links. |
| `accentSoft` | Tinted fill behind accent content: selected chips, hint highlights, active rows. |
| `onAccent` | Text and icons placed on `accent`. |
| `petal` | Petal currency glyph and counters. |
| `successSoft` / `successText` | Gentle completion: pool complete, daily done, harvest ready. Never shouted. |
| `neutralSoft` | Feedback for things that cannot happen (replaces any error colour). |
| `scrim` | Behind sheets and modals. |
| `focusRing` | 2 px keyboard/switch focus ring, offset 2 px. |

There is intentionally **no error or danger role**. Destructive but recoverable actions (clear sand, delete a saved garden) use a secondary button plus a confirm sheet and an undo toast. Save import problems use `neutralSoft` with plain language.

### 2.2 Background recipe

```
Screen background (top to bottom)
  linear-gradient(180deg, bg 0%, bgDeep 100%)
  + radial-gradient(60% 40% at 50% 0%, bgGlow 0%, transparent 100%)   (the "moon")
  + optional theme texture at 4 % opacity (ripple lines, moss grain, sand grain)
Glass card
  fill glass, backdrop-filter blur(24px) saturate(140%)
  border 1px stroke
  inner: 1px top highlight innerGlow, inset glow (shadow.innerGlow)
  shadow e1
```

Aurora adds a slow 40 s drifting ribbon gradient (accent to accent2) at 10 % opacity behind the glow. It stops when Reduced motion is on.

### 2.3 Theme tokens

Hex values for translucent roles are composited over `bg` in `surface` and `surfaceRaised`, which are what contrast is measured against.

#### Night Tide (`tide`)

| Role | Dark | Light |
|---|---|---|
| `bg` | `#0B1420` | `#EAF1F5` |
| `bgDeep` | `#060C14` | `#D9E6EE` |
| `bgGlow` | `#16314A` | `#FFFFFF` |
| `surface` | `#16202C` | `#F7FAFB` |
| `surfaceRaised` | `#1D2835` | `#FBFCFD` |
| `glass` | `rgba(191,217,238,0.06)` | `rgba(255,255,255,0.62)` |
| `glassStrong` | `rgba(191,217,238,0.1)` | `rgba(255,255,255,0.82)` |
| `glassSunken` | `rgba(0,0,0,0.22)` | `rgba(20,40,60,0.05)` |
| `stroke` | `rgba(191,217,238,0.1)` | `rgba(255,255,255,0.70)` |
| `strokeStrong` | `rgba(191,217,238,0.18)` | `rgba(20,40,60,0.12)` |
| `innerGlow` | `rgba(255,255,255,0.12)` | `rgba(255,255,255,0.9)` |
| `textPrimary` | `#EEF4F8` | `#0E1C28` |
| `textSecondary` | `#A9BCCB` | `#425666` |
| `textTertiary` | `#7F93A4` | `#566A7A` |
| `accent` | `#8FD3E0` | `#1B6676` |
| `accentSoft` | `rgba(143,211,224,0.16)` | `rgba(27,102,118,0.12)` |
| `accentSoftSolid` | `#20333F` | `#D1E0E6` |
| `onAccent` | `#06212A` | `#FFFFFF` |
| `petal` | `#F4B6C2` | `#A8445C` |
| `successSoft` | `rgba(155,216,180,0.16)` | `rgba(47,122,82,0.12)` |
| `successText` | `#9BD8B4` | `#2F7A52` |
| `neutralSoft` | `rgba(255,255,255,0.08)` | `rgba(20,40,60,0.06)` |
| `scrim` | `rgba(3,7,12,0.56)` | `rgba(14,28,40,0.28)` |
| `focusRing` | `#8FD3E0` | `#1B6676` |

#### Moss Garden (`moss`)

| Role | Dark | Light |
|---|---|---|
| `bg` | `#0C1611` | `#EEF3EC` |
| `bgDeep` | `#060D09` | `#DFE9DB` |
| `bgGlow` | `#1E3A2A` | `#FFFFFF` |
| `surface` | `#18231D` | `#F9FAF8` |
| `surfaceRaised` | `#202B25` | `#FCFDFC` |
| `glass` | `rgba(207,232,214,0.06)` | `rgba(255,255,255,0.62)` |
| `glassStrong` | `rgba(207,232,214,0.1)` | `rgba(255,255,255,0.82)` |
| `glassSunken` | `rgba(0,0,0,0.22)` | `rgba(20,40,60,0.05)` |
| `stroke` | `rgba(207,232,214,0.1)` | `rgba(255,255,255,0.70)` |
| `strokeStrong` | `rgba(207,232,214,0.18)` | `rgba(20,40,60,0.12)` |
| `innerGlow` | `rgba(255,255,255,0.12)` | `rgba(255,255,255,0.9)` |
| `textPrimary` | `#EEF5EF` | `#13221A` |
| `textSecondary` | `#A9C0AF` | `#46594C` |
| `textTertiary` | `#80978A` | `#5A6D61` |
| `accent` | `#A3D39A` | `#33663A` |
| `accentSoft` | `rgba(163,211,154,0.16)` | `rgba(51,102,58,0.12)` |
| `accentSoftSolid` | `#243427` | `#D8E2D7` |
| `onAccent` | `#0C2410` | `#FFFFFF` |
| `petal` | `#F2C1CB` | `#A8495E` |
| `successSoft` | `rgba(163,211,154,0.16)` | `rgba(51,102,58,0.12)` |
| `successText` | `#A3D39A` | `#33663A` |
| `neutralSoft` | `rgba(255,255,255,0.08)` | `rgba(20,40,60,0.06)` |
| `scrim` | `rgba(3,7,12,0.56)` | `rgba(14,28,40,0.28)` |
| `focusRing` | `#A3D39A` | `#33663A` |

#### First Light (`dawn`)

| Role | Dark | Light |
|---|---|---|
| `bg` | `#18121A` | `#FBF2EA` |
| `bgDeep` | `#0E0A10` | `#F4E3D4` |
| `bgGlow` | `#3D2630` | `#FFFFFF` |
| `surface` | `#251E25` | `#FDFAF7` |
| `surfaceRaised` | `#2E262C` | `#FEFDFB` |
| `glass` | `rgba(246,220,203,0.06)` | `rgba(255,255,255,0.62)` |
| `glassStrong` | `rgba(246,220,203,0.1)` | `rgba(255,255,255,0.82)` |
| `glassSunken` | `rgba(0,0,0,0.22)` | `rgba(20,40,60,0.05)` |
| `stroke` | `rgba(246,220,203,0.1)` | `rgba(255,255,255,0.70)` |
| `strokeStrong` | `rgba(246,220,203,0.18)` | `rgba(20,40,60,0.12)` |
| `innerGlow` | `rgba(255,255,255,0.12)` | `rgba(255,255,255,0.9)` |
| `textPrimary` | `#FBF1EA` | `#2A1A14` |
| `textSecondary` | `#CDB6AA` | `#674F44` |
| `textTertiary` | `#A69289` | `#7F675C` |
| `accent` | `#F6BE8F` | `#8E4B1A` |
| `accentSoft` | `rgba(246,190,143,0.16)` | `rgba(142,75,26,0.12)` |
| `accentSoftSolid` | `#3C2E2D` | `#EEDED1` |
| `onAccent` | `#2E1608` | `#FFFFFF` |
| `petal` | `#F7C9C0` | `#A6455A` |
| `successSoft` | `rgba(185,216,162,0.16)` | `rgba(74,122,54,0.12)` |
| `successText` | `#B9D8A2` | `#4A7A36` |
| `neutralSoft` | `rgba(255,255,255,0.08)` | `rgba(20,40,60,0.06)` |
| `scrim` | `rgba(3,7,12,0.56)` | `rgba(14,28,40,0.28)` |
| `focusRing` | `#F6BE8F` | `#8E4B1A` |

#### Sakura (`sakura`)

| Role | Dark | Light |
|---|---|---|
| `bg` | `#161014` | `#F9EEF2` |
| `bgDeep` | `#0C080B` | `#F1DDE5` |
| `bgGlow` | `#3A1F2E` | `#FFFFFF` |
| `surface` | `#231C20` | `#FDF9FA` |
| `surfaceRaised` | `#2C2428` | `#FEFCFD` |
| `glass` | `rgba(243,211,224,0.06)` | `rgba(255,255,255,0.62)` |
| `glassStrong` | `rgba(243,211,224,0.1)` | `rgba(255,255,255,0.82)` |
| `glassSunken` | `rgba(0,0,0,0.22)` | `rgba(20,40,60,0.05)` |
| `stroke` | `rgba(243,211,224,0.1)` | `rgba(255,255,255,0.70)` |
| `strokeStrong` | `rgba(243,211,224,0.18)` | `rgba(20,40,60,0.12)` |
| `innerGlow` | `rgba(255,255,255,0.12)` | `rgba(255,255,255,0.9)` |
| `textPrimary` | `#FAF0F4` | `#2A141E` |
| `textSecondary` | `#C9AEBB` | `#6A4A58` |
| `textTertiary` | `#A68F9C` | `#826270` |
| `accent` | `#F3A9C4` | `#A83A65` |
| `accentSoft` | `rgba(243,169,196,0.16)` | `rgba(168,58,101,0.12)` |
| `accentSoftSolid` | `#392830` | `#EFD8E1` |
| `onAccent` | `#3A0F22` | `#FFFFFF` |
| `petal` | `#F3A9C4` | `#A83A65` |
| `successSoft` | `rgba(181,217,176,0.16)` | `rgba(63,118,70,0.12)` |
| `successText` | `#B5D9B0` | `#3F7646` |
| `neutralSoft` | `rgba(255,255,255,0.08)` | `rgba(20,40,60,0.06)` |
| `scrim` | `rgba(3,7,12,0.56)` | `rgba(14,28,40,0.28)` |
| `focusRing` | `#F3A9C4` | `#A83A65` |

#### Dune (`dune`)

| Role | Dark | Light |
|---|---|---|
| `bg` | `#17120D` | `#F6EFE4` |
| `bgDeep` | `#0D0A07` | `#ECDFCB` |
| `bgGlow` | `#3B2A18` | `#FFFFFF` |
| `surface` | `#241E18` | `#FCF9F5` |
| `surfaceRaised` | `#2C261F` | `#FDFCFA` |
| `glass` | `rgba(238,220,194,0.06)` | `rgba(255,255,255,0.62)` |
| `glassStrong` | `rgba(238,220,194,0.1)` | `rgba(255,255,255,0.82)` |
| `glassSunken` | `rgba(0,0,0,0.22)` | `rgba(20,40,60,0.05)` |
| `stroke` | `rgba(238,220,194,0.1)` | `rgba(255,255,255,0.70)` |
| `strokeStrong` | `rgba(238,220,194,0.18)` | `rgba(20,40,60,0.12)` |
| `innerGlow` | `rgba(255,255,255,0.12)` | `rgba(255,255,255,0.9)` |
| `textPrimary` | `#F8F0E4` | `#2A1F14` |
| `textSecondary` | `#C8B59C` | `#65513C` |
| `textTertiary` | `#A6937C` | `#7D6853` |
| `accent` | `#E6B87E` | `#7C4F17` |
| `accentSoft` | `rgba(230,184,126,0.16)` | `rgba(124,79,23,0.12)` |
| `accentSoftSolid` | `#382D1F` | `#E7DCCB` |
| `onAccent` | `#2D1A06` | `#FFFFFF` |
| `petal` | `#F0C3B4` | `#9E4A3C` |
| `successSoft` | `rgba(183,210,154,0.16)` | `rgba(75,114,48,0.12)` |
| `successText` | `#B7D29A` | `#4B7230` |
| `neutralSoft` | `rgba(255,255,255,0.08)` | `rgba(20,40,60,0.06)` |
| `scrim` | `rgba(3,7,12,0.56)` | `rgba(14,28,40,0.28)` |
| `focusRing` | `#E6B87E` | `#7C4F17` |

#### Aurora (`aurora`)

| Role | Dark | Light |
|---|---|---|
| `bg` | `#0B1120` | `#ECF0F8` |
| `bgDeep` | `#060912` | `#DCE3F1` |
| `bgGlow` | `#1C2D4A` | `#FFFFFF` |
| `surface` | `#171E2D` | `#F8F9FC` |
| `surfaceRaised` | `#1F2635` | `#FCFCFE` |
| `glass` | `rgba(207,228,242,0.06)` | `rgba(255,255,255,0.62)` |
| `glassStrong` | `rgba(207,228,242,0.1)` | `rgba(255,255,255,0.82)` |
| `glassSunken` | `rgba(0,0,0,0.22)` | `rgba(20,40,60,0.05)` |
| `stroke` | `rgba(207,228,242,0.1)` | `rgba(255,255,255,0.70)` |
| `strokeStrong` | `rgba(207,228,242,0.18)` | `rgba(20,40,60,0.12)` |
| `innerGlow` | `rgba(255,255,255,0.12)` | `rgba(255,255,255,0.9)` |
| `textPrimary` | `#EEF3FA` | `#101827` |
| `textSecondary` | `#A8B6CE` | `#465167` |
| `textTertiary` | `#8795AE` | `#606B82` |
| `accent` | `#9EE6C4` | `#1A6A4E` |
| `accentSoft` | `rgba(158,230,196,0.16)` | `rgba(26,106,78,0.12)` |
| `accentSoftSolid` | `#23333A` | `#D3E0E4` |
| `onAccent` | `#06261A` | `#FFFFFF` |
| `petal` | `#C7B5F5` | `#5B47B5` |
| `successSoft` | `rgba(158,230,196,0.16)` | `rgba(26,106,78,0.12)` |
| `successText` | `#9EE6C4` | `#1A6A4E` |
| `neutralSoft` | `rgba(255,255,255,0.08)` | `rgba(20,40,60,0.06)` |
| `scrim` | `rgba(3,7,12,0.56)` | `rgba(14,28,40,0.28)` |
| `focusRing` | `#9EE6C4` | `#1A6A4E` |
| `accent2` | `#B9A6F2` | `#5B47B5` |

Theme personality notes:

| Theme | Feeling | Texture | Accent use |
|---|---|---|---|
| Night Tide (default) | Moonlit harbour | Fine ripple lines | Moon aqua `#8FD3E0` |
| Moss Garden | Forest after rain | Soft moss grain | Fern green |
| First Light | Early morning | Paper grain | Peach glow |
| Sakura | Blossom on dark bark | Petal scatter at 3 % | Blossom pink (accent and petal share it) |
| Dune | Late sun on sand | Sand grain | Warm clay gold |
| Aurora | Polar night | Drifting ribbon | Green with violet `accent2` gradients only |

### 2.4 Contrast (WCAG 2.2, computed)

Ratios are computed with the WCAG relative luminance formula against `bg` and against `surfaceRaised` (the most opaque glass). Thresholds: primary 7:1 (AAA), secondary, tertiary, accent text and on-accent 4.5:1 (AA). Every cell passes; the script that produced them is reproducible from `tokens.json`.

| Theme | Mode | Primary on bg / raised | Secondary on bg / raised | Tertiary on bg / raised | Accent text on bg / raised | On-accent on accent | Accent on accent-soft |
|---|---|---|---|---|---|---|---|
| Night Tide | dark | 16.68 / 13.5 | 9.46 / 7.66 | 5.82 / 4.71 | 11.07 / 8.96 | 9.98 | 7.86 |
| Night Tide | light | 15.14 / 16.88 | 6.68 / 7.45 | 4.92 / 5.49 | 5.73 / 6.39 | 6.54 | 4.85 |
| Moss Garden | dark | 16.64 / 13.23 | 9.53 / 7.58 | 5.9 / 4.69 | 10.84 / 8.62 | 9.68 | 7.71 |
| Moss Garden | light | 14.68 / 16.18 | 6.68 / 7.36 | 4.92 / 5.42 | 6.02 / 6.63 | 6.77 | 5.08 |
| First Light | dark | 16.55 / 13.17 | 9.53 / 7.58 | 6.22 / 4.95 | 11.12 / 8.85 | 10.27 | 7.88 |
| First Light | light | 15.12 / 16.42 | 6.83 / 7.42 | 4.75 / 5.16 | 5.99 / 6.5 | 6.62 | 5.04 |
| Sakura | dark | 16.84 / 13.6 | 9.17 / 7.4 | 6.29 / 5.08 | 10.09 / 8.15 | 8.88 | 7.38 |
| Sakura | light | 15.23 / 16.88 | 6.78 / 7.52 | 4.72 / 5.23 | 5.36 / 5.94 | 6.07 | 4.52 |
| Dune | dark | 16.46 / 13.18 | 9.34 / 7.48 | 6.28 / 5.03 | 10.21 / 8.18 | 9.13 | 7.4 |
| Dune | light | 14.09 / 15.72 | 6.58 / 7.34 | 4.62 / 5.16 | 6.15 / 6.87 | 7.03 | 5.19 |
| Aurora | dark | 16.89 / 13.58 | 9.19 / 7.39 | 6.22 / 5.0 | 13.06 / 10.5 | 11.21 | 9.07 |
| Aurora | light | 15.56 / 17.35 | 6.98 / 7.79 | 4.69 / 5.23 | 5.72 / 6.38 | 6.53 | 4.83 |

Non-text UI (borders of inputs, toggle tracks, slider thumbs, focus ring) must reach 3:1 against the adjacent colour. `accent` against `bg` exceeds 5:1 in every theme, so accent-filled controls qualify. Glass card borders are decorative and exempt; cards are also separated by fill and spacing.

### 2.5 Game palettes

Piece colours come from the engine (`SEA_GLASS`, `LANTERN_COLORS`) and **do not change with theme**. Players learn colours; themes must not re-teach them. Only board chrome (wells, grid, glow) follows the theme.

Board wells use a deep water tone in both modes: `#08111B` in dark, `#2B4053` in light (an inset pool inside the light UI). This keeps pastel pieces legible in light mode. Pieces below 3:1 against a well get a 1.5 px `rgba(255,255,255,0.55)` rim, and every piece always has a top gloss highlight so shape reads before colour.

With **colour-blind symbols** on, the engine `symbol` is drawn centred on each piece at 45 % of piece size, in `rgba(8,17,27,0.72)` on light pieces and `rgba(255,255,255,0.85)` on Deep, Moss, Ink, Plum and Dusk.

| # | Sea glass | Hex | Symbol | vs dark well | vs light well | Rim |
|---|---|---|---|---|---|---|
| 0 | Coral | `#F28B82` | ● | 7.95 | 4.48 | none |
| 1 | Kelp | `#81C995` | ▲ | 9.69 | 5.47 | none |
| 2 | Lagoon | `#78D9EC` | ■ | 11.69 | 6.6 | none |
| 3 | Sand | `#FDD663` | ◆ | 13.54 | 7.64 | none |
| 4 | Urchin | `#C58AF9` | ★ | 7.57 | 4.27 | none |
| 5 | Deep | `#4E7AC7` | ✚ | 4.46 | 2.52 | light-1.5px |
| 6 | Shell | `#FCAD70` | ♥ | 10.26 | 5.79 | none |
| 7 | Foam | `#E8EAED` | ○ | 15.75 | 8.88 | none |
| 8 | Moss | `#5E8C61` | ▼ | 4.88 | 2.75 | light-1.5px |
| 9 | Pearl | `#F6AEA9` | ◇ | 10.44 | 5.89 | none |
| 10 | Driftwood | `#A1887F` | ☾ | 5.73 | 3.23 | none |
| 11 | Ink | `#5F6368` | ✦ | 3.14 | 1.77 | light-1.5px |

| # | Lantern | Hex | Symbol | vs dark well | vs light well | Rim |
|---|---|---|---|---|---|---|
| 0 | Ember | `#FF8A65` | ● | 8.2 | 4.63 | none |
| 1 | Jade | `#66BB6A` | ▲ | 8.03 | 4.53 | none |
| 2 | Sky | `#4FC3F7` | ■ | 9.47 | 5.35 | none |
| 3 | Honey | `#FFD54F` | ◆ | 13.45 | 7.59 | none |
| 4 | Plum | `#BA68C8` | ★ | 5.33 | 3.01 | none |
| 5 | Rose | `#F06292` | ♥ | 6.21 | 3.5 | none |
| 6 | Mint | `#4DB6AC` | ✚ | 7.78 | 4.39 | none |
| 7 | Dusk | `#7986CB` | ▼ | 5.5 | 3.1 | none |
| 8 | Peach | `#FFB74D` | ◇ | 10.97 | 6.19 | none |
| 9 | Lime | `#AED581` | ○ | 11.42 | 6.44 | none |
| 10 | Snow | `#ECEFF1` | ✦ | 16.44 | 9.27 | none |
| 11 | Clay | `#A1887F` | ☾ | 5.73 | 3.23 | none |

**Merge Meadow chain tints** (illustration base colours, tiers from `MEADOW_CHAIN`): Seed `#B9A27E`, Sprout `#9FD08A`, Clover `#6FBF7E`, Daisy `#F4F1E6`, Buttercup `#F7D65A`, Poppy `#F08A6E`, Bluebell `#7FA6F0`, Tulip `#F28BB0`, Peony `#F4A6C8`, Lotus `#F7C6DA`, Moonflower `#D9D4FF`, Starbloom `#FFE9A8`. Each tier also carries a tier number badge (hidden in Zen mode) and a distinct silhouette, so tiers never rely on tint alone.

**Pocket Garden** uses one illustration per species (`SPECIES`) per growth stage (`empty, seed, sprout, young, budding, bloom`). Soil `#3A2C22` (dark) and `#6B5443` (light), watered soil darkens 18 % with a soft sheen while `wateredUntil` is in the future.

**Sand & Stone** sand colours per `SAND_THEMES` are in `tokens.json game.sandThemes`. Grooves are drawn as a light edge plus a dark edge 1 px apart, angle from the top-left light.

---

## 3. Typography

### 3.1 Families

| Role | Family | Why |
|---|---|---|
| Display and numerals | **Nunito** (600 to 900) | Rounded terminals feel soft and friendly without becoming childish. ExtraBold numerals are wide and heavy, giving the "oversized number" look from the references while staying gentle. Tabular figures available for counters. |
| Text and UI | **Figtree** (400 to 700) | A clean geometric sans with open apertures and a generous x-height. Highly legible at 12 to 15 px on phones, pairs with Nunito's roundness without competing. |

Both are on Google Fonts under the SIL Open Font License 1.1, so they can be bundled in the app. Stillwater is offline, so ship them as local `woff2` files (latin plus latin-ext subsets) and never load from a CDN. Fallback: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.

### 3.2 Scale

| Token | Family | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|---|
| `numeralXL` | Nunito | 64 / 64 | 800 | -1.5 | Petal total on reward, breath countdown |
| `numeralL` | Nunito | 44 / 48 | 800 | -1 | Days visited, level number in intro |
| `numeralM` | Nunito | 28 / 32 | 800 | -0.5 | Stat tiles |
| `displayL` | Nunito | 34 / 40 | 800 | -0.6 | Screen hero titles ("Good evening") |
| `displayM` | Nunito | 28 / 34 | 800 | -0.4 | Game titles |
| `title` | Nunito | 22 / 28 | 700 | -0.2 | Section and sheet titles |
| `headline` | Nunito | 18 / 24 | 700 | 0 | Card titles |
| `bodyL` | Figtree | 17 / 24 | 400 | 0 | Intro copy, breathing instructions |
| `body` | Figtree | 15 / 22 | 400 | 0 | Default text |
| `bodyStrong` | Figtree | 15 / 22 | 600 | 0 | Row titles, button labels |
| `label` | Figtree | 13 / 18 | 600 | 0.1 | Tabs, chips, nav labels |
| `caption` | Figtree | 12 / 16 | 500 | 0.2 | Metadata |
| `overline` | Figtree | 11 / 14 | 700 | 1.2, uppercase | Section eyebrows ("TODAY") |

Rules: sentence case everywhere except `overline`. Never below 11 px. Support Dynamic Type up to 200 % for Figtree roles; numerals cap at 130 % and wrap layouts into two rows if needed. Use `font-variant-numeric: tabular-nums` for any number that changes in place (petal counter, timer of the sleep timer, mixer percentages).

---

## 4. Layout, spacing, radius, elevation, blur

**Canvas:** 390 x 844 pt reference (iPhone 14/15). Safe area top 47, bottom 34. Screen gutter 20. Content max width 430; on larger phones the column centres.

**Spacing scale (pt):** 0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80. Card padding 20. Gap between cards 12. Gap between sections 32. Bottom content clearance above floating nav 112.

**Radius:**

| Token | Value | Use |
|---|---|---|
| `xs` | 8 | Small chips inside tiles, piece corners on tiny boards |
| `sm` | 12 | Sea glass pieces, lantern cells, input fields |
| `md` | 16 | Small buttons, list row highlights |
| `lg` | 24 | Stat tiles, game board wells |
| `cardInner` | 20 | Tiles inside a card (28 outer minus 8 inset) |
| `cardOuter` / `xl` | 28 | Primary glass cards, game cards |
| `sheet` / `2xl` | 32 | Bottom sheets (top corners), reward modal |
| `pill` | 999 | Buttons, tabs, segmented controls, nav bar, toasts |

**Elevation:** `e0` flat (inner tiles), `e1` cards, `e2` floating nav, toasts, raised selected piece, `e3` sheets and modals. In dark mode elevation is mostly an inset top highlight plus a deep soft shadow; in light mode it is a cool blue-grey shadow. Values are in `tokens.json shadow`.

**Blur:** glass 24, glassStrong 32, nav 28, sheet 40, scrim 8, background glow 120. When the OS reports Reduce Transparency, or on low-end Android where `backdrop-filter` is slow, swap glass fills to `surface` / `surfaceRaised` solids. The look must survive without blur.

**Grid in games:** boards are centred in the space between the top bar (56) and the action rail (88). Cell size = floor((390 - 2 x 20 - (n - 1) x gap) / n). Gaps: Lantern Links 4, Merge Meadow 8, Tide Pools pools 12.

---

## 5. Iconography

- Set: **Phosphor Icons** (MIT licence), bundled as SVG. Regular weight (1.5 to 1.75 px stroke at 24) for chrome; Fill weight for the selected bottom-nav item only.
- Sizes: 16 (inline), 20 (rows, chips), 24 (buttons, nav), 32 (empty states, feature icons).
- Corners and caps rounded to match Nunito.
- Custom glyphs (drawn in the same style, 24 grid, 1.75 stroke, round joins): petal, sea glass, lantern, sprout, watering can, rake, stone, breath wave, sound waves, moon timer, bouquet, compost.
- Game icons on the home hub are small illustrated scenes (not line icons) inside a 64 px rounded square with an inner glow.
- Icons never carry meaning alone: icon buttons have an accessible label, and bottom nav shows text labels.

Core mapping:

| Meaning | Icon |
|---|---|
| Home | `house-simple` |
| Journal | `book-open-text` |
| Breathe | custom breath wave |
| Sound | custom sound waves |
| Settings | `gear-six` |
| Undo / redo | `arrow-u-up-left` / `arrow-u-up-right` |
| Hint | `lightbulb` |
| Restart | `arrow-counter-clockwise` |
| Back | `caret-left` |
| Close | `x` |
| Petals | custom petal |
| Sleep timer | `moon-stars` |
| Days visited | `sun-horizon` |

---

## 6. Components

Every component below exists in the Figma kit with the listed variants. States apply across all: **default, pressed, disabled, focused** (2 px `focusRing`, 2 px offset) unless noted. Disabled = 38 % opacity, no shadow, no haptic.

### 6.1 Buttons

| Variant | Spec |
|---|---|
| Primary | Pill, height 56 (L) / 48 (M) / 36 (S). Fill `accent`, label `onAccent` `bodyStrong`. Shadow `accentGlow`. Optional leading icon 20. Pressed: scale 0.97, glow halves, fill darkens 6 %. |
| Secondary | Pill, fill `glassStrong`, 1 px `stroke`, label `textPrimary`. Pressed: fill `glass` + 8 % overlay. |
| Ghost | No fill, label `accent`. Pressed: `accentSoft` fill fades in. |
| Petal cost | Secondary with trailing petal glyph and number in `petal` colour, e.g. "Unlock  120". When unaffordable: secondary style, label "Need 40 more", not disabled-looking grey, so it reads as "later", not "no". |

Width: full width in sheets and intros; hug content in cards. One primary per screen.

### 6.2 Icon buttons

Circle 44 (M) or 56 (L), `glassStrong` fill, 1 px `stroke`, icon 20/24 `textPrimary`. Variants: default, pressed (scale 0.94), selected (`accentSoft` fill, `accent` icon), disabled. Badge variant: 8 px dot in `accent` at top-right for "new". Hit area always 48.

### 6.3 Pill tabs and segmented controls

- **Pill tabs** (top of Journal, Breathe, Shop): track `glassSunken`, radius pill, height 40, padding 4. Selected pill: `glassStrong` fill with `innerGlow` and e1, label `textPrimary` `label`. Unselected: label `textSecondary`. Indicator slides between items (motion `tabSwitch`). 2 to 4 items.
- **Segmented control** (settings: haptics off/soft/normal, colour scheme): same as pill tabs but height 36 and equal-width segments. Selected segment uses `accentSoft` fill and `accent` label for settings so the chosen value stands out.

### 6.4 Game card (home hub)

Outer glass card, radius 28, padding 20, min height 132. Content: illustrated game tile 64 (radius 20), title `headline`, one-line status `caption` (e.g. "Level 14", "3 blooms ready", "Gallery of 5"), trailing chevron or a "Daily" chip. Variants: **default**, **pressed** (scale 0.97, glow up), **featured** (large hero version, 100 % width, 220 tall, scene illustration fills the top with a fade into glass, oversized level number `numeralL` bottom-left), **daily done** (small `successSoft` chip "Done today" with check).

### 6.5 Stat tile

Inner tile, radius 20, `glassStrong`, padding 16. Overline label, `numeralM` value, optional caption. Variants: default, accent (value in `accent`), petal (value in `petal` with glyph), zen (value hidden, label and icon only, centred).

### 6.6 Petal counter

Pill, height 36, `glassStrong`, petal glyph 20 in `petal` colour, number `label` with tabular figures. States: **idle**, **earning** (number rolls up digit by digit over 560 ms, glyph does a 6 degree wobble, soft pulse ring), **spending** (number rolls down, no wobble). Hidden in Zen mode (glyph only).

### 6.7 Bottom navigation

Floating pill bar, width 350 (gutter 20), height 72, inset 16 from bottom safe area, radius pill, `glassStrong` with `blur.nav` and e2. Five items: **Home, Journal, Breathe, Sound, Settings**. Each item 64 wide: icon 24 above `caption` label. Selected: icon fill weight in `accent`, a 40 x 32 `accentSoft` pill behind the icon, label `textPrimary`. Unselected: `textSecondary`. Hidden inside games and during a breathing session.

### 6.8 Top bar

Height 56. Left: back icon button (44). Centre: `headline` title (or game title). Right: petal counter or a menu icon button. Transparent over the background; after 8 pt of scroll it gains `glass` and a bottom `stroke` (crossfade 160 ms).

### 6.9 Sheets and modals

- **Bottom sheet:** radius 32 top corners, `glassStrong` over `blur.sheet`, e3, grabber 36 x 5 at top in `strokeStrong`. Heights: auto (content), half (50 %), full (92 %). Scrim `scrim`. Dismiss by drag or tap outside. Used for: seed packets, decorations, pattern details, confirmations, sleep timer.
- **Centre modal:** radius 32, max width 350, used only for the reward popup and backup import confirmation.

### 6.10 Toasts

Pill, max width 350, height 48, `glassStrong`, e2, positioned 16 above the nav (or above the action rail in games). Leading icon, `bodyStrong` text, optional trailing ghost action ("Undo"). Variants: **info**, **success-soft** (`successSoft` leading dot), **gentle no** (`neutralSoft`, used for "That pool is full" style messages; text only, no warning icon). Auto-dismiss 3 s, 5 s if it has an action. One at a time.

### 6.11 Sliders

Track 6 high in `glassSunken`, radius pill. Fill `accent`. Thumb 28 circle, white (dark mode) or `surfaceRaised` with 1 px `strokeStrong` (light), e1. Pressed thumb grows to 32. Variants: **default**, **mixer** (vertical label row above: icon + layer name + value percent in tabular figures; when value is 0 the icon and label drop to `textTertiary` and the fill disappears), **disabled**. Haptic `tick` at every 10 %.

### 6.12 Toggles

Track 52 x 32, radius pill. Off: `glassSunken` with 1 px `strokeStrong`, knob 26 white at left. On: `accent` track, knob right. Spring `settle`. Haptic `tap`, sound `ui.toggle`.

### 6.13 List rows

Height 56 (single line) or 72 (two line). Leading icon in a 36 circle (`glassStrong`), title `bodyStrong`, subtitle `caption textSecondary`, trailing: chevron, toggle, value text, or segmented control below the row. Rows are grouped in glass cards with 1 px `stroke` dividers inset 64. Pressed: `neutralSoft` fill.

### 6.14 Progress ring

Sizes 40, 64, 160. Track 4 / 6 / 10 `glassSunken`, fill `accent` with round caps; growing plots use `successText`. Centre slot: icon, number or nothing. Indeterminate never used. In Zen mode the ring stays, numbers go.

### 6.15 Level badge

Pill 28 high: `overline` "LEVEL" + number in `label`. Variants: **current** (`accentSoft`, `accent` text), **completed** (`glassStrong`, small check), **locked** (shows a small dot, never a padlock; levels unlock by playing the previous one), **daily** (sun icon, `petal` tint).

### 6.16 Reward popup

Centre modal over scrim. Top: illustration slot 120 (bloom, sea glass, lantern). Title `title` ("Pool sorted"), subtitle `body` ("12 moves, no hints"), reward row: petal glyph + `numeralXL` "+15" in `petal`, then primary "Next level" and ghost "Back to home". Milestone variant adds a ribbon chip with the milestone name. Motion `rewardBurst`.

### 6.17 Empty states

Centred within a glass card: 96 illustration at 70 % opacity, `headline` sentence, one `body` line and one secondary button. Copy is inviting, never scolding: "Your gallery is waiting. Rake a garden and save it here."

### 6.18 Chips

Height 32, pill, `glassStrong`, `label`. Variants: default, selected (`accentSoft` + `accent` text), success ("Done today"), petal (cost).

### 6.19 Daily calm card

Featured glass card on the home hub. Overline "TODAY'S CALM", game name `headline`, small board preview, `caption` "Same puzzle for everyone today". Right side: `numeralL` days visited with "days visited" caption. States: **available**, **in progress** (ring shows progress), **done** (`successSoft` chip, "+15 petals collected").

### 6.20 Game boards and pieces

**Tide Pools**
- Pool: rounded rock basin 64 x 196 (capacity 4), radius 24, `glassSunken` + well colour, 1 px top highlight. Layout 2 rows when pools > 6.
- Piece (sea glass): 48 x 40 pebble, radius 12, engine hex, top gloss ellipse at 30 % white, optional symbol.
- Pool states: **idle**, **selected** (lifts 8 pt, top run of pieces rises a further 12 pt, accent rim 2 px), **valid target** (soft `accentSoft` glow at the rim, 1.2 s breathing pulse), **not a target** (no change; never greyed), **complete** (foam ring on top, `successSoft` glow, pieces settle), **hint source/target** (dotted accent arc between the two pools).
- Piece states: default, lifted, pouring (in flight), settled, symbol on.

**Lantern Links**
- Grid well radius 24, cells square, gap 4, cell radius 10, empty cell `glassSunken`.
- Lantern (endpoint): circle 70 % of cell, engine hex, inner warm glow, paper ribs at 15 %, symbol on top when enabled.
- Cell states: **empty**, **path** (colour at 55 % with 30 % glow), **path head** (brighter, 1.1 scale), **lantern unlit**, **lantern lit** (connected: full glow bloom 1.4x radius), **blocked bump** (gentle wobble, no colour change), **hint** (path of the hinted colour drawn as a dotted ghost at 40 %).
- Path: rounded stroke 36 % of cell width, round joins.

**Merge Meadow**
- Board 5 x 6, gap 8, cell radius 16, soil tile with a faint grass edge.
- Plant tile: illustration of tier, tier number badge top-left (hidden in Zen).
- States: **empty soil**, **plant**, **lifted** (scale 1.08, e2 shadow), **merge candidate** (identical tier tiles get a soft accent ring while dragging), **merge pop**, **newly discovered** (sparkle once + "New bloom" chip), **max tier ready for bouquet** (gentle gold shimmer), **board full** (no alarm; the seed basket button shows "Meadow is full, gather a bouquet or return a plant").
- Seed basket button: large circular 72 at bottom centre; tap sows a Seed.

**Pocket Garden**
- Plot grid up to 9 (3 x 3), each plot a rounded soil bed 104 x 104, radius 24.
- Plot states: **locked** (dashed outline, "Open for 60" petal cost), **empty**, **seed / sprout / young / budding** (illustration + progress ring 40 with time to bloom caption, e.g. "About 20 min"), **watered** (darker soil, water droplet chip "Watered"), **bloom ready** (soft glow and bobbing flower, chip "Harvest").
- Decorations sit on a scene layer behind the plots.

**Sand & Stone**
- Full-bleed sand tray with 24 radius, inner wooden frame 6 pt.
- Tool rail (bottom, or left side in left-handed mode): 5 rake tools from `RAKE_TOOLS` + objects + undo/redo. Selected tool: `accentSoft` circle, 1.06 scale.
- Object states: **placed**, **selected** (dashed accent ring with rotate and scale handles), **dragging** (lifted shadow), **blocked** (gentle wobble when overlapping).

---

## 7. Motion

### 7.1 Tokens

| Duration | ms | | Easing | cubic-bezier |
|---|---|---|---|---|
| `instant` | 90 | | `standard` | (0.2, 0, 0, 1) |
| `quick` | 160 | | `decelerate` | (0.05, 0.7, 0.1, 1) |
| `base` | 240 | | `accelerate` | (0.3, 0, 0.8, 0.15) |
| `gentle` | 360 | | `calm` | (0.4, 0, 0.2, 1) |
| `slow` | 560 | | `breath` | (0.37, 0, 0.63, 1) (matches the engine's cosine ease) |
| `slower` | 800 | | `pour` | (0.45, 0.05, 0.25, 1) |
| `ambient` | 1200 | | | |

| Spring | stiffness | damping | mass | settles in about |
|---|---|---|---|---|
| `gentle` | 170 | 26 | 1 | 420 ms |
| `soft` | 120 | 20 | 1 | 520 ms |
| `settle` | 260 | 30 | 1 | 320 ms |
| `pop` | 320 | 18 | 1 | 380 ms (one small overshoot) |
| `sheet` | 220 | 28 | 1 | 400 ms |

Calm rule: no animation faster than 90 ms, no overshoot above 18 % (only `pop`), nothing loops faster than once per 1.2 s.

### 7.2 Named transitions

| Name | Trigger | Spec | Reduced motion |
|---|---|---|---|
| **Screen push** | Open a game or detail | Incoming: x +24 to 0, opacity 0 to 1, 360 ms `decelerate`. Outgoing: x 0 to -12, opacity 1 to 0.6. Shared element: the game card illustration morphs into the game header (Smart Animate by layer name). | 160 ms crossfade |
| **Screen pop** | Back | Reverse, 280 ms `accelerate`. Edge swipe tracks the finger 1:1. | 160 ms crossfade |
| **Sheet open** | Seed packets, timer | y 100 % to 0 with spring `sheet`; scrim 0 to 1 over 240 ms. | Fade in 160 ms, no slide |
| **Sheet close** | Drag down, tap scrim | y to 100 %, 240 ms `accelerate`, velocity carried from drag. | Fade out 160 ms |
| **Card press** | Press any card | Down: scale 0.97, inner glow +50 %, 90 ms `standard`. Up: spring `settle` back. | Glow change only |
| **Tab switch** | Pill tabs, nav | Indicator morphs x and width with spring `gentle`; labels crossfade 160 ms; content crossfades with 8 pt x shift in direction of travel. | Instant indicator, 160 ms content fade |
| **Reward burst** | Solved, milestone | Modal scales 0.92 to 1 with `gentle`; 12 petals emit radially 40 to 96 pt with random rotation, fade the last 320 ms (800 ms total `decelerate`); petal counter rolls 560 ms. | Modal fades in; counter updates without rolling; no particles |
| **Pour** | Tide Pools pour | Selected top run lifts 8 pt (120 ms), travels in an arc to the target (280 ms `pour`), settles with spring `settle` (160 ms); water ripple ring on target 400 ms. Pieces pour one after another, 40 ms stagger. | Pieces crossfade from source to target, 160 ms |
| **Merge pop** | Meadow merge | Dragged tile snaps onto target (160 ms `standard`), both scale to 0, new tier scales 0 to 1.18 to 1 with spring `pop`, a soft ring expands 0 to 1.6x and fades. | Crossfade to new tier 160 ms, no ring |
| **Path draw** | Lantern drag | Each new cell segment grows from the previous over 90 ms `standard`; glow travels with the head. On connect, both lanterns bloom 1 to 1.4x glow over 360 ms `decelerate`. | Segment appears instantly; connect glow without scale |
| **Bloom growth** | Garden stage change | Old stage crossfades to new over 1200 ms `decelerate` with scale 0.9 to 1 and three slow leaf sways (2.4 s each). Bloom ready: gentle bob 3 pt every 3 s. | Crossfade only, no bob |
| **Breathing** | Breathe session | Shape scale follows engine `BreathFrame.scale` mapped to 0.55 to 1.0 with `breath` easing; inhale also brightens glow 60 to 100 %; hold keeps size with a 2 % shimmer; label crossfades on each phase. | Range 0.75 to 1.0 or a filling ring (the shape is the content, so it stays) |
| **Toast in/out** | Any toast | y 16 to 0, opacity, spring `gentle`; out 160 ms. | Fade |
| **Toggle** | Settings | Knob slides with `settle`, track colour 160 ms. | Instant knob, colour fade |
| **Gentle no** | Invalid move | Target wobbles x 0, -4, 4, -2, 0 over 240 ms `calm`. No colour change. | Brief 120 ms opacity dip to 0.7 |

### 7.3 Reduced motion

When `settings.reducedMotion` is on (or the OS asks): all movement becomes 160 ms opacity crossfades with `calm`, no particles, no parallax, no ambient loops (Aurora ribbon, water shimmer and bobbing flowers stop on a pleasant frame), no scale above 1.0. Haptics and sounds still play so feedback stays rich.

### 7.4 Haptics and sound pairing

Names are from `src/platform/haptics.ts HAPTICS` and `src/platform/audio/manifest.ts SOUNDS`. Haptic strength follows settings (`off`, `soft` maps one step lighter, `normal`).

| Moment | Haptic | Sound | Visual |
|---|---|---|---|
| Tap any button or card | `tap` | `ui.tap` | Card press |
| Select tab, chip, segment | `select` | `ui.select` | Tab switch |
| Toggle a setting | `tap` | `ui.toggle` | Toggle |
| Open sheet / modal | `tap` | `ui.open` | Sheet open |
| Close sheet / modal | none | `ui.close` | Sheet close |
| Back | none | `ui.back` | Screen pop |
| Confirm (save, unlock, buy) | `complete` | `ui.confirm` | Button press then success chip |
| Not possible (any game) | `gentleNo` | `ui.softNo` | Gentle no |
| Reward / milestone | `success` | `ui.reward` | Reward burst |
| Tide Pools: pick up glass | `select` | `tide.pick` | Lift |
| Tide Pools: pour | `pour` | `tide.pour` then `tide.clink` on landing | Pour |
| Tide Pools: pool complete | `complete` | `tide.poolComplete` | Foam ring |
| Tide Pools: solved | `success` | `stinger.solved` | Reward burst |
| Lantern Links: step into cell | `tick` | `lantern.tick` | Path draw |
| Lantern Links: pair connected | `connect` | `lantern.connect` | Lantern bloom |
| Lantern Links: path cut by another | `tick` | `lantern.cut` | Cut segment fades 240 ms |
| Lantern Links: solved | `success` | `stinger.solved` | Reward burst (perfect adds "Perfect Glow" chip) |
| Merge Meadow: sow seed | `drop` | `meadow.sow` | Seed drops from basket, `settle` |
| Merge Meadow: move / swap | `select` | `meadow.move` | Tile slides `gentle` |
| Merge Meadow: merge | `merge` | `meadow.merge` | Merge pop |
| Merge Meadow: bouquet | `success` | `meadow.bouquet` | Bloom lifts into a bouquet, petals burst |
| Merge Meadow: return to soil | `drop` | `meadow.move` | Tile sinks and fades |
| Pocket Garden: plant | `drop` | `garden.plant` | Seed drops into plot |
| Pocket Garden: water | `pour` | `garden.water` | Droplets arc, soil darkens |
| Pocket Garden: stage change (visible) | none | `garden.stage` | Bloom growth |
| Pocket Garden: harvest | `complete` | `garden.harvest` | Flower lifts, petals to counter |
| Sand & Stone: rake stroke | `tick` (rate limited) | `sand.rake` | Groove draws under finger |
| Sand & Stone: pick object | `select` | `sand.pick` | Lift |
| Sand & Stone: place stone | `drop` | `sand.stone` | Settle with sand ripple |
| Sand & Stone: save to gallery | `complete` | `stinger.chime` | Tray shrinks into gallery thumbnail |
| Breathe: inhale starts | `breathIn` | `breathe.cue` | Shape grows |
| Breathe: hold | `breathHold` | none | Shimmer |
| Breathe: exhale starts | `breathOut` | `breathe.cue` | Shape shrinks |
| Breathe: session start / end | `complete` | `breathe.bowl` / `stinger.end` | Fade in / summary card |
| Daily calm completed | `success` | `stinger.chime` | Daily card turns done |

The haptics player rate limits identical haptics to one per 35 ms, so a fast lantern swipe never buzzes.

---

## 8. Content and tone

- Short, warm, specific. "Pool sorted." "Three blooms are ready." "Take your time."
- No exclamation marks in system copy, no urgency words (hurry, last chance, streak), no em dashes.
- Numbers are optional information: every sentence still works in Zen mode without them.
- Petals are described as "earned by playing". There is no store and no price in money anywhere.

---

## 9. Accessibility checklist

- Contrast tables above pass in all 12 theme and mode combinations.
- Targets 48 x 48 minimum; game cells smaller than 48 (9 x 9 Lantern boards) get pinch-free drag tolerance of half a cell and a 1.6x magnifier loupe above the finger.
- Colour-blind symbols for all 24 game colours.
- Screen reader labels for every piece: "Pool 3, Coral, Coral, Kelp. Tap to pick up two Kelp" and lantern states "Ember lantern, connected".
- Reduced motion, Reduce Transparency and Dynamic Type supported.
- Left-handed mode mirrors action rails, tool rails and the seed basket offset.
- Zen mode hides move counters, petal numbers, level numbers and timers; layouts are designed for both.
