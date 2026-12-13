# Engine audit

Date: 2026-12-13. Scope: everything under `src/` (game engines, meta systems, saves, audio, haptics, app facade) and the audio assets.

## Result

| Check | Result |
|---|---|
| Type check (`tsc --noEmit`, strict) | Clean |
| Unit and integration tests | 345 passing across 14 files, about 1.5 s |
| Engine line coverage | 97 to 100 % (games, core, saves) |
| App facade coverage | about 90 % |
| Audio assets decode and play (headless Chromium) | 86/86 effect files, 14/14 ambience files, 32/32 cues, 7/7 layers |
| Ambience loop seams | Continuous, levels within 1.5 LU of -24 LUFS |
| Generative music render | All 3 moods audible, peaks below -2 dBFS before the limiter |
| Android APK build (GitHub Actions) | Passing, 12.9 MB debug APK |
| npm audit | 0 vulnerabilities |

## Findings fixed

**High**

1. **Solve rewards could be farmed.** Undoing the winning move and replaying it paid the solve reward again. Rewards are now paid once per puzzle, and that is stored in the save.
2. **Tide Pools hints could go in circles.** Each hint searched from scratch, so following hints could repeat positions (11 of 20 sampled boards). Hints now follow one cached plan, so every hint makes progress.
3. **Meadow undo slowly leaked petals.** Repeating merge, undo, merge burned the "petal debt" that stops farming. Undo now restores the exact debt.

**Medium**

4. **Untrusted keys such as `constructor` passed lookups.** They gave NaN growth or radii. All lookup tables are now prototype-free or checked with own-key tests.
5. **A partial save record crashed a game.** The game then silently reset to fresh, losing progress. Every game now repairs missing fields and keeps what it can.
6. **`NaN` or `Infinity` petal amounts could corrupt the wallet.** These are now ignored.

**Low**

7. Fractional costs rounded down to free. They now round up.
8. Moving the clock back could add extra "days visited" or claim old dailies again. Both are now blocked.
9. `off()` could not cancel a `once()` listener. Fixed.
10. Undoing a sow did not restore the sown counter. Fixed.
11. The Breathe done frame showed "1 second left", and 0 cycles reported cycle -1. Fixed.
12. Off-grid cells were accepted in Lantern drags. They are now ignored.
13. Many small garden ticks could leave a plant at 99.99999 %. It now snaps to bloom.
14. Debounced save failures were not reported to the UI. Every failed write now emits `saveError`.

## Design checks against the relaxation rules

- **No lose states:** no game has one. Meadow's only "stuck" state (board full, no merges) always has gather or compost available.
- **Undo is always available:** in every game except Garden, where there is nothing to undo.
- **Hints never dead-end:** Tide Pools suggests how far to undo when a position becomes unsolvable.
- **Streaks:** days visited only ever count up, and dailies never penalise a missed day.
- **Petals:** earned only. Spending is atomic and the balance can never go negative.
- **Garden:** nothing wilts. Offline growth is unlimited, and a clock moved backwards never un-grows a plant.

## Known limits (accepted)

- The Tide Pools solver finds *a* solution, not the shortest. Hints are correct but not always optimal.
- The garden water boost has no cooldown. Watering is an invitation to come back, not a resource.
- Audio and native adapters (Capacitor haptics and preferences) are verified in a browser and by the Android build, not by unit tests. They need a short manual pass on a real phone.
- The iOS project is not generated yet. It needs a Mac with Xcode (`npx cap add ios`).
