# Stillwater

A calm, offline app of quiet games: four puzzles, a garden, a pond, a meadow, a sand tray, colouring, breathing and a soundscape you can mix. No timers, no losing, no ads, no account.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open the address Vite prints. `npm test` runs the tests and `npm run build` makes the web build in `dist/`.

For the Android app, see [docs/BUILD.md](docs/BUILD.md). Every push also builds a debug APK in GitHub Actions.

## How it is put together

- `src/engine/`: rules, levels, saving, sound and haptics. No screen code.
- `src/app/`: the facade the screens talk to (`createStillwater`).
- `src/ui/`: every screen, in Preact. See [docs/design/UI.md](docs/design/UI.md).
- `android/`: the Capacitor project.
