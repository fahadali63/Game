# The interface

The screens follow the **Redesign, Sage Glass** and **Redesign, Sage Desktop** pages of the Figma kit, in light and dark. Those pages replace the older "Screens" page, so where `SCREENS.md` or `DESIGN_SYSTEM.md` differ in look from what is built, Sage Glass wins. Their rules on tone, access and calm still hold.

## Where things live

| Path in `src/ui/` | What it holds |
|---|---|
| `start.tsx` | Boot, saving on pause, unlocking sound on first touch |
| `App.tsx` | Which screen shows, bottom bar, desktop sidebar, toasts |
| `state.ts` | The app instance, page history, one overlay at a time, calm time |
| `theme.ts`, `themes.json` | The six themes, light and dark |
| `native.ts` | Reminders, backup files, screen awake |
| `components.tsx` | Buttons, cards, sliders, sheets and the frame around each game |
| `art.tsx`, `assets/` | Art from the kit, and shapes the kit did not have |
| `screens/`, `games/` | One file per area |

`state.ts` redraws the root on any engine change. Read `app.x` fresh each time: restoring a backup replaces the controllers.

## Choices that differ from the kit

- Sage Glass is the `tide` theme, the default. The other five themes keep their own colours on the new layout.
- "Streak" became "days visited". It only goes up, because nothing here can be lost.
- Names and numbers in the kit are samples. The app shows only real ones, and the name is whatever the player types.

## Layouts

Phones first. Below 520 px of height the board sits beside its tools. From 1100 px wide there is a sidebar, and a rail beside each game.
