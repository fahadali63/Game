<p align="center">
  <img src="docs/images/banner.webp" alt="Stillwater: quiet games, slow breathing and a soundscape you can mix. Shown on three phones: a raked sand garden, a flower garden and a sea glass puzzle." width="100%">
</p>

<p align="center">
  <a href="https://github.com/fahadali63/Game/releases/latest"><b>Download for Android</b></a>
  &nbsp;·&nbsp; <a href="#the-games">The games</a>
  &nbsp;·&nbsp; <a href="#run-it-yourself">Run it yourself</a>
  &nbsp;·&nbsp; <a href="#how-it-is-built">How it is built</a>
</p>

Stillwater is a place to put your phone to good use for five quiet minutes. Sort some sea glass, water a garden, rake sand around a stone. You cannot lose, nothing runs out, and nothing wilts while you are away.

It works without a connection. There are no ads, no accounts and no tracking, and everything you do stays on your device.

## The games

### Puzzles

Levels get gently harder, undo and hints are always free, and there is a new daily for each.

| Tide Pools | Lantern Links | Starlight | Tile Garden |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/tide.webp" alt="Tide Pools: coloured sea glass stacked in eight pools" width="180"> | <img src="docs/images/lanterns.webp" alt="Lantern Links: glowing ribbons joining pairs of lanterns" width="180"> | <img src="docs/images/starlight.webp" alt="Starlight: a finished constellation called Koi" width="180"> | <img src="docs/images/tiles.webp" alt="Tile Garden: a layered pile of picture tiles" width="180"> |
| Sort the glass so every pool holds one colour | Join each pair, and fill the board if you like | Follow the number clues to find a constellation | Match free tiles until the garden is clear |

### Grow

These move at their own pace. Come back in ten minutes or ten days.

| Pocket Garden | Koi Pond | Merge Meadow |
|:---:|:---:|:---:|
| <img src="docs/images/garden.webp" alt="Pocket Garden: six plots with flowers in bloom" width="180"> | <img src="docs/images/koi.webp" alt="Koi Pond: three koi swimming among lilies" width="180"> | <img src="docs/images/meadow.webp" alt="Merge Meadow: a grid of plants at different stages" width="180"> |
| Plant, water, and pick blooms when it suits you | Koi grow slowly and never go hungry | Two of a kind grow into the next plant |

### Make, and rest

| Sand & Stone | Color Calm | Breathe | Soundscape |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/sand.webp" alt="Sand and Stone: circles raked around a river stone" width="180"> | <img src="docs/images/color.webp" alt="Color Calm: a partly painted mandala" width="180"> | <img src="docs/images/breathe.webp" alt="Breathe: a circle that swells and settles with each breath" width="180"> | <img src="docs/images/sounds.webp" alt="Soundscape: sliders for rain, wind and waves" width="180"> |
| Rake patterns, place stones, keep the ones you love | Paint a mandala with no wrong colours | Four rhythms, from one minute to ten | Rain, wind, waves, birds and quiet music |

## Made to fit you

<img src="docs/images/desktop.webp" alt="Stillwater on a desktop in the light theme" width="100%">

- **Six themes**, each in light and dark, unlocked with petals you earn by playing.
- **Zen mode** hides every number.
- **Easier to see and hold:** colour symbols, reduced motion, larger text, a left-handed layout and full keyboard play.
- **Yours to keep:** save everything to one backup file and restore it on another device.

## Install on Android

1. Download the `.apk` from the [latest release](https://github.com/fahadali63/Game/releases/latest) on your phone.
2. Open it, and allow installs from your browser when Android asks.

It is not in the Play Store yet. The release page also has a web version you can put on any static host.

## Run it yourself

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints. `npm test` runs the tests, and `npm run build` makes the web version in `dist/`. For Android and iOS builds, see [docs/BUILD.md](docs/BUILD.md).

## How it is built

TypeScript and [Preact](https://preactjs.com), wrapped for phones with [Capacitor](https://capacitorjs.com). The rules of every game live apart from the screens, so they can be tested without a browser.

| Folder | What is in it |
|---|---|
| `src/engine/` | Rules, levels, saving, sound and haptics |
| `src/app/` | The one object the screens talk to |
| `src/ui/` | Every screen ([notes](docs/design/UI.md)) |
| `tests/` | Tests for all of the above |
| `android/` | The Android project |

## Credits

Sounds are public domain recordings, type is Figtree and icons are Phosphor. Everyone is thanked by name in [CREDITS.md](CREDITS.md).
