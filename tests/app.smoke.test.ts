import { createStillwater, MemoryStore, NoopHaptics, ManualClock, solve, HOUR, DAY, MEADOW_MAX_TIER } from '../src/index';
test('smoke: full app flow', async () => {
  const storage = new MemoryStore(); const clock = new ManualClock(); const haptics = new NoopHaptics();
  const app = await createStillwater({ storage, audio: null, haptics, clock, saveDebounceMs: 5 });
  const rewards: any[] = []; app.events.on('reward', r => rewards.push(r));
  const ms: string[] = []; app.events.on('milestone', m => ms.push(m.id));
  // tide: solve 3 levels via solver using tap()
  for (let i = 0; i < 3; i++) {
    const r = solve(app.tide.game.state, app.tide.game.capacity);
    if (r.status !== 'solved') throw new Error('unsolvable');
    for (const m of r.moves) { app.tide.tap(m.from); app.tide.tap(m.to); }
    expect(app.tide.game.solved).toBe(true);
    app.tide.playLevel();
  }
  expect(app.progress.levels.tidepools).toBe(4);
  // daily
  app.tide.playDaily();
  const d = solve(app.tide.game.state, app.tide.game.capacity);
  if (d.status === 'solved') for (const m of d.moves) app.tide.pour(m.from, m.to);
  expect(app.isDailyDone('tidepools')).toBe(true);
  // lanterns via solution drawing
  const g = app.lanterns.game;
  for (const path of g.puzzle.solution) { app.lanterns.beginDrag(path[0]!); for (const c of path.slice(1)) app.lanterns.dragTo(c); app.lanterns.endDrag(); }
  expect(app.lanterns.game.solved).toBe(true);
  expect(app.stats('lanterns').perfects).toBe(1);
  // meadow
  for (let i = 0; i < 30; i++) app.meadow.sow();
  for (let k = 0; k < 200; k++) { const p = app.meadow.game.mergeablePairs()[0]; if (!p) break; app.meadow.drop(p[0], p[1]); }
  // garden
  app.garden.plant(0, 'chamomile'); app.garden.water(0); clock.advance(HOUR); app.garden.tick();
  expect(app.garden.view(0).stage).toBe('bloom'); app.garden.harvest(0);
  clock.advance(DAY); await app.resume();
  // sand
  app.sand.beginStroke('rake3', 0.1, 0.1); for (let i = 1; i < 50; i++) app.sand.extendStroke(0.1 + i * 0.01, 0.1 + Math.sin(i / 5) * 0.05); app.sand.endStroke();
  app.sand.place('stone-round', 0.5, 0.5); expect(app.sand.saveToGallery('Morning').ok).toBe(true);
  // breathe
  const s = app.breathe.start('calm', 2); clock.advance(10_000); s.frame(); clock.advance(10_500); const f = s.frame(); expect(f.done).toBe(true);
  // settings + theme
  app.updateSettings({ volume: { master: 0.3 } as any, zenMode: true });
  console.log('petals', app.petals, 'milestones', ms.join(','), 'rewards', rewards.length, 'haptic calls', haptics.calls.length);
  await app.flush();
  const app2 = await createStillwater({ storage, audio: null, haptics: new NoopHaptics(), clock });
  expect(app2.loadedFrom).toBe('main');
  expect(app2.petals).toBe(app.petals);
  expect(app2.settings.volume.master).toBe(0.3);
  expect(app2.settings.volume.music).toBe(0.5);
  expect(app2.sand.gallery.items.length).toBe(1);
  expect(app2.meadow.game.board).toEqual(app.meadow.game.board);
  const exp = app.exportSave(); expect(await app2.importSave(exp)).toBe(true);
  expect(await app2.importSave('garbage')).toBe(false);
});
