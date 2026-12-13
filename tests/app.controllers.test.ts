import { createStillwater, ManualClock, MemoryStore, NoopHaptics, HOUR, MINUTE, DAY, type Cue } from '../src/index';

async function make() {
  const storage = new MemoryStore();
  const clock = new ManualClock();
  const haptics = new NoopHaptics();
  const app = await createStillwater({ storage, audio: null, haptics, clock, saveDebounceMs: 1 });
  const cues: Cue[] = [];
  app.events.on('cue', (c) => cues.push(c));
  return { app, storage, clock, haptics, cues };
}

describe('app: breathe controller', () => {
  it('a full session pays once, records time and fires phase haptics', async () => {
    const { app, clock, cues } = await make();
    const s = app.breathe.start('box', 2); // 16 s per cycle
    for (let t = 0; t < 40; t++) {
      clock.advance(1000);
      s.frame();
    }
    const st = app.stats('breathe');
    expect(st.completions).toBe(1);
    expect(st.timeMs).toBe(32_000);
    expect(cues.filter((c) => c.haptic === 'breathIn').length).toBeGreaterThanOrEqual(2);
    const petals = app.petals;
    s.frame();
    s.stop();
    expect(app.petals).toBe(petals);
    expect(app.stats('breathe').completions).toBe(1);
  });

  it('stopping early records time but pays nothing', async () => {
    const { app, clock } = await make();
    const before = app.petals;
    const s = app.breathe.start('calm', 10);
    clock.advance(15_000);
    s.frame();
    s.stop();
    expect(app.stats('breathe').completions).toBe(0);
    expect(app.stats('breathe').timeMs).toBe(15_000);
    expect(app.petals).toBe(before);
  });

  it('an unknown pattern id falls back to calm (no prototype keys)', async () => {
    const { app } = await make();
    expect(app.breathe.start('constructor').pattern.id).toBe('calm');
  });
});

describe('app: soundscape controller', () => {
  it('layers, silence and sleep timer go through settings and persist', async () => {
    const { app, storage, clock } = await make();
    app.soundscape.setLayer('waves', 0.7);
    expect(app.soundscape.mix.waves).toBe(0.7);
    app.soundscape.setSleepTimer(30);
    expect(app.settings.sleepTimer).toBe(30);
    app.soundscape.setSleepTimer(17); // not an option: falls back to default
    expect(app.settings.sleepTimer).toBe(0);
    app.soundscape.silence();
    expect(Object.values(app.soundscape.mix).every((v) => v === 0)).toBe(true);
    app.soundscape.setLayer('rain', 2); // clamped
    expect(app.soundscape.mix.rain).toBe(1);
    await app.flush();
    const again = await createStillwater({ storage, audio: null, haptics: new NoopHaptics(), clock });
    expect(again.soundscape.mix.rain).toBe(1);
    expect(again.soundscape.mix.waves).toBe(0);
  });
});

describe('app: lifecycle', () => {
  it('pause saves immediately and resume counts a new day and grows the garden', async () => {
    const { app, storage, clock } = await make();
    app.enter('garden');
    app.garden.plant(0, 'lavender');
    clock.advance(10 * MINUTE);
    await app.pause();
    expect(storage.map.get('stillwater.save')).toBeTruthy();
    expect(app.stats('garden').timeMs).toBe(10 * MINUTE);
    clock.advance(DAY);
    const days = app.progress.daysPlayed;
    await app.resume();
    expect(app.progress.daysPlayed).toBe(days + 1);
    expect(app.garden.view(0).stage).toBe('bloom');
    // Time in the background is not counted as play time.
    clock.advance(5 * MINUTE);
    app.leave();
    expect(app.stats('garden').timeMs).toBe(15 * MINUTE);
  });

  it('play time per session is capped so a forgotten screen cannot inflate stats', async () => {
    const { app, clock } = await make();
    app.enter('soundscape');
    clock.advance(30 * HOUR);
    app.leave();
    expect(app.stats('soundscape').timeMs).toBe(6 * HOUR);
  });
});

describe('app: garden cues and sand gallery', () => {
  it('reaching bloom during tick plays the stage cue', async () => {
    const { app, clock, cues } = await make();
    app.garden.plant(1, 'chamomile');
    clock.advance(11 * MINUTE);
    const events = app.garden.tick();
    expect(events.some((e) => e.type === 'stage' && e.stage === 'bloom')).toBe(true);
    expect(cues.some((c) => c.sound === 'garden.stage')).toBe(true);
  });

  it('gallery save, load, rename and delete persist through the app', async () => {
    const { app, storage, clock } = await make();
    app.sand.place('stone-round', 0.3, 0.3);
    const r = app.sand.saveToGallery('Quiet');
    expect(r.ok).toBe(true);
    app.sand.reset();
    expect(app.sand.game.garden.objects.length).toBe(0);
    expect(app.sand.loadFromGallery(r.id!)).toBe(true);
    expect(app.sand.game.garden.objects.length).toBe(1);
    expect(app.sand.renameInGallery(r.id!, 'Still')).toBe(true);
    await app.flush();
    const again = await createStillwater({ storage, audio: null, haptics: new NoopHaptics(), clock });
    expect(again.sand.gallery.items[0]!.name).toBe('Still');
    expect(again.progress.milestones).toContain('first-garden');
    expect(again.sand.deleteFromGallery(r.id!)).toBe(true);
    expect(again.sand.gallery.items.length).toBe(0);
  });

  it('locked sand objects cannot be placed until bought', async () => {
    const { app } = await make();
    expect(app.sand.place('bonsai', 0.5, 0.5)[0]!.type).toBe('blocked');
    expect(app.sand.buyObject('bonsai')).toBe(false); // no petals yet
    app.wallet.earn(500);
    expect(app.sand.buyObject('bonsai')).toBe(true);
    expect(app.sand.place('bonsai', 0.5, 0.5)[0]!.type).toBe('place');
  });
});

describe('app: themes and reset', () => {
  it('themes cost petals, cannot be activated before purchase, and reset wipes progress', async () => {
    const { app } = await make();
    expect(app.setTheme('moss')).toBe(false);
    expect(app.buyTheme('moss')).toBe(false);
    app.wallet.earn(200);
    expect(app.buyTheme('moss')).toBe(true);
    expect(app.petals).toBe(80);
    expect(app.setTheme('moss')).toBe(true);
    expect(app.settings.theme).toBe('moss');
    await app.resetAll();
    expect(app.petals).toBe(0);
    expect(app.settings.theme).toBe('tide');
    expect(app.progress.daysPlayed).toBe(1);
  });
});

describe('app: save errors', () => {
  it('a failing storage write emits saveError even for debounced saves', async () => {
    const storage = new MemoryStore();
    const clock = new ManualClock();
    const app = await createStillwater({ storage, audio: null, haptics: new NoopHaptics(), clock, saveDebounceMs: 1 });
    await app.flush();
    const errors: number[] = [];
    app.events.on('saveError', (e) => errors.push(e.errors));
    storage.set = async () => {
      throw new Error('disk full');
    };
    const err = console.error;
    console.error = () => {};
    app.updateSettings({ zenMode: true }); // debounced save
    await new Promise((r) => setTimeout(r, 20));
    console.error = err;
    expect(errors.length).toBeGreaterThanOrEqual(1);
  });
});
