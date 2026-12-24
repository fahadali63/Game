import { describe, expect, it } from 'vitest';
import { createStillwater, ManualClock, MemoryStore, NoopHaptics } from '../src/index';

async function make() {
  const clock = new ManualClock();
  const storage = new MemoryStore();
  const app = await createStillwater({ storage, audio: null, haptics: new NoopHaptics(), clock, saveDebounceMs: 1 });
  return { app, clock, storage };
}

describe('app: support for the screens', () => {
  it('a paused breathing session stands still and does not count the pause', async () => {
    const { app, clock } = await make();
    const s = app.breathe.start('calm', 10);
    clock.advance(3000);
    const before = s.frame();
    s.pause();
    clock.advance(60_000);
    expect(s.frame()).toEqual(before);
    s.pause(); // pausing twice changes nothing
    s.resume();
    expect(s.frame()).toEqual(before);
    clock.advance(2000);
    s.frame();
    s.stop();
    expect(app.stats('breathe').timeMs).toBe(5000);
  });

  it('the sand colour changes and is saved', async () => {
    const { app, storage, clock } = await make();
    const other = app.sand.game.garden.theme === 'dusk' ? 'white' : 'dusk';
    app.sand.setTheme(other);
    const chosen = app.sand.game.garden.theme;
    expect(chosen).toBe(other);
    await app.flush();
    const again = await createStillwater({ storage, audio: null, haptics: new NoopHaptics(), clock });
    expect(again.sand.game.garden.theme).toBe(chosen);
  });

  it('starting over puts haptic strength back to the default', async () => {
    const { app } = await make();
    app.updateSettings({ haptics: 'off' });
    expect(app.haptics.strength).toBe('off');
    await app.resetAll();
    expect(app.haptics.strength).toBe(app.settings.haptics);
    expect(app.haptics.strength).not.toBe('off');
  });
});
