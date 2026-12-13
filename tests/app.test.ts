import { ManualClock, DAY } from '../src/engine/core/time';
import { solve } from '../src/engine/games/tidepools/tidepools';
import { MeadowGame } from '../src/engine/games/meadow/meadow';
import { DAILY_REWARD, MILESTONES } from '../src/engine/meta/progress';
import { PERFECT_BONUS, PURE_BONUS, SOLVE_REWARD, createStillwater, type AppEvents, type Stillwater } from '../src/app/stillwater';
import { gardenCue, lanternCue, meadowCue, sandCue, tideCue, type Cue } from '../src/app/feedback';
import { SOUNDS } from '../src/platform/audio/manifest';
import { HAPTICS, NoopHaptics } from '../src/platform/haptics';
import { MemoryStore } from '../src/platform/storage';
import type { GardenEvent } from '../src/engine/games/garden/garden';
import type { LanternEvent } from '../src/engine/games/lanterns/lanterns';
import type { MeadowEvent } from '../src/engine/games/meadow/meadow';
import type { SandEvent } from '../src/engine/games/sandstone/sandstone';
import type { TideEvent } from '../src/engine/games/tidepools/tidepools';

async function boot(storage = new MemoryStore(), clock = new ManualClock()) {
  const app = await createStillwater({ storage, audio: null, haptics: new NoopHaptics(), clock });
  const rewards: AppEvents['reward'][] = [];
  app.events.on('reward', (r) => rewards.push(r));
  return { app, storage, clock, rewards };
}

/** Solve the current tide puzzle through the app's own pour(). */
function solveTide(app: Stillwater) {
  const g = app.tide.game;
  const r = solve(g.state, g.capacity);
  if (r.status !== 'solved') throw new Error('unsolvable');
  for (const m of r.moves) expect(app.tide.pour(m.from, m.to)[0]!.type).not.toBe('invalid');
  expect(g.solved).toBe(true);
}

const paidFor = (rewards: AppEvents['reward'][], reason: string) => rewards.filter((r) => r.reason === reason).reduce((n, r) => n + r.amount, 0);

describe('app: boot', () => {
  it('fresh boot: source fresh, one day played, starter state', async () => {
    const { app } = await boot();
    expect(app.loadedFrom).toBe('fresh');
    expect(app.progress.daysPlayed).toBe(1);
    expect(app.petals).toBe(0);
    expect(app.progress.levels).toEqual({ tidepools: 1, lanterns: 1, starlight: 1, tiles: 1 });
    expect(app.tide.game.solved).toBe(false);
  });
});

describe('app: tide pools rewards', () => {
  it('solving a level pays SOLVE_REWARD (+pure bonus) and advances the level', async () => {
    const { app, rewards } = await boot();
    const colors = app.tide.game.puzzle.colors;
    solveTide(app);
    expect(paidFor(rewards, 'solve')).toBe(SOLVE_REWARD.tidepools(colors));
    expect(paidFor(rewards, 'pure')).toBe(PURE_BONUS);
    expect(app.progress.levels.tidepools).toBe(2);
    expect(app.stats('tidepools')).toMatchObject({ completions: 1, pureSolves: 1, best: 1 });
    // first-pour milestone paid too
    expect(app.progress.milestones).toContain('first-pour');
    const first = MILESTONES.find((m) => m.id === 'first-pour')!.reward;
    expect(app.petals).toBe(SOLVE_REWARD.tidepools(colors) + PURE_BONUS + first);
  });

  it('using a hint removes the pure bonus', async () => {
    const { app, rewards } = await boot();
    app.tide.hint();
    solveTide(app);
    expect(paidFor(rewards, 'pure')).toBe(0);
    expect(app.stats('tidepools').pureSolves).toBe(0);
    expect(paidFor(rewards, 'solve')).toBeGreaterThan(0);
  });

  it('playLevel after solving serves the next level (different puzzle) and solving it advances again', async () => {
    const { app } = await boot();
    const first = JSON.stringify(app.tide.game.puzzle.pools);
    solveTide(app);
    app.tide.playLevel();
    expect(app.tide.level).toBe(2);
    expect(JSON.stringify(app.tide.game.puzzle.pools)).not.toBe(first);
    solveTide(app);
    expect(app.progress.levels.tidepools).toBe(3);
  });

  it('replaying an old level pays but does not move the ladder backwards or skip', async () => {
    const { app } = await boot();
    solveTide(app);
    app.tide.game.restart();
    expect(app.progress.levels.tidepools).toBe(2);
  });

  // BUG (high, economy): rewards are keyed on the engine's 'solved' event, which fires again after
  // undo() + re-pour on an already solved board. Each undo/redo of the last move pays SOLVE_REWARD (+pure bonus) again
  // and bumps completions, so petals can be farmed indefinitely. Fix: remember solved-state per puzzle (e.g. a
  // `rewarded` flag on the controller reset in playLevel/playDaily/restart) and pay once per puzzle.
  it('undo + re-pour after solving does not pay the solve reward again', async () => {
    const { app, rewards } = await boot();
    const g = app.tide.game;
    solveTide(app);
    const after1 = paidFor(rewards, 'solve');
    const last = g.toSave().moves.at(-1)!;
    app.tide.undo();
    app.tide.pour(last.from, last.to);
    expect(g.solved).toBe(true);
    expect(paidFor(rewards, 'solve')).toBe(after1);
    expect(app.stats('tidepools').completions).toBe(1);
  });

  it('daily completion pays DAILY_REWARD exactly once per day', async () => {
    const { app, rewards, clock } = await boot();
    expect(app.isDailyDone('tidepools')).toBe(false);
    app.tide.playDaily();
    expect(app.tide.mode).toBe('daily');
    solveTide(app);
    expect(paidFor(rewards, 'daily')).toBe(DAILY_REWARD);
    expect(app.isDailyDone('tidepools')).toBe(true);
    expect(app.progress.levels.tidepools).toBe(1); // daily does not move the ladder
    // replaying the same daily the same day: no second daily reward
    app.tide.playDaily();
    solveTide(app);
    expect(paidFor(rewards, 'daily')).toBe(DAILY_REWARD);
    // next day: available again
    clock.advance(DAY);
    expect(app.isDailyDone('tidepools')).toBe(false);
    app.tide.playDaily();
    solveTide(app);
    expect(paidFor(rewards, 'daily')).toBe(DAILY_REWARD * 2);
  });

  it('daily puzzle is the same for the same date and independent per game', async () => {
    const a = await boot();
    const b = await boot();
    expect(JSON.stringify(a.app.tide.playDaily().puzzle)).toBe(JSON.stringify(b.app.tide.playDaily().puzzle));
    expect(a.app.lanterns.playDaily().puzzle.seed).toContain('lanterns');
    expect(a.app.completeDaily('meadow')).toBe(true);
    expect(a.app.completeDaily('meadow')).toBe(false);
  });

  it('tap flow: select, switch selection, pour, deselect', async () => {
    const { app } = await boot();
    const st = app.tide.game.state;
    const empty = st.findIndex((p) => p.length === 0);
    expect(app.tide.tap(empty)).toEqual([]);
    expect(app.tide.selected).toBeNull();
    const first = st.findIndex((p) => p.length > 0);
    app.tide.tap(first);
    expect(app.tide.selected).toBe(first);
    app.tide.tap(first);
    expect(app.tide.selected).toBeNull();
    app.tide.tap(first);
    const ev = app.tide.tap(empty);
    expect(ev[0]!.type).toBe('pour');
    expect(app.tide.selected).toBeNull();
    expect(app.tide.game.moveCount).toBe(1);
  });
});

describe('app: lanterns', () => {
  it('solving pays solve + pure + perfect bonuses and advances', async () => {
    const { app, rewards } = await boot();
    const p = app.lanterns.game.puzzle;
    for (const seg of p.solution) {
      app.lanterns.beginDrag(seg[0]!);
      for (const c of seg.slice(1)) app.lanterns.dragTo(c);
      app.lanterns.endDrag();
    }
    expect(app.lanterns.game.solved).toBe(true);
    expect(paidFor(rewards, 'solve')).toBe(SOLVE_REWARD.lanterns(p.endpoints.length));
    expect(paidFor(rewards, 'pure')).toBe(PURE_BONUS);
    expect(paidFor(rewards, 'perfect')).toBe(PERFECT_BONUS);
    expect(app.progress.levels.lanterns).toBe(2);
    expect(app.stats('lanterns')).toMatchObject({ completions: 1, perfects: 1, pureSolves: 1 });
  });

  it('undo + redraw after solving does not pay the solve reward again', async () => {
    const { app, rewards } = await boot();
    const p = app.lanterns.game.puzzle;
    const draw = (seg: number[]) => {
      app.lanterns.beginDrag(seg[0]!);
      for (const c of seg.slice(1)) app.lanterns.dragTo(c);
      app.lanterns.endDrag();
    };
    p.solution.forEach(draw);
    const paid = paidFor(rewards, 'solve');
    app.lanterns.undo();
    draw(p.solution.at(-1)!);
    expect(paidFor(rewards, 'solve')).toBe(paid);
  });
});

describe('app: meadow & garden', () => {
  it('a meadow merge pays petals (first discovery 3x) and tracks best tier', async () => {
    const { app, rewards } = await boot();
    const base = new MeadowGame({ cols: 3, rows: 3 }, 'x').toSave();
    app.meadow.game = MeadowGame.fromSave({ ...base, cells: [3, 3, 0, 0, 0, 0, 0, 0, 0] });
    const ev = app.meadow.drop(0, 1);
    expect(ev[0]).toMatchObject({ type: 'merge', tier: 4 });
    expect(paidFor(rewards, 'merge')).toBe(2 * 3);
    expect(app.stats('meadow').best).toBe(4);
    expect(app.save_.games.meadow!.cells[1]).toBe(4);
  });

  it('meadow undo then merge again does not pay twice', async () => {
    const { app, rewards } = await boot();
    const base = new MeadowGame({ cols: 3, rows: 3 }, 'x').toSave();
    app.meadow.game = MeadowGame.fromSave({ ...base, cells: [3, 3, 0, 0, 0, 0, 0, 0, 0] });
    app.meadow.drop(0, 1);
    app.meadow.undo();
    app.meadow.drop(0, 1);
    expect(paidFor(rewards, 'merge')).toBe(6);
  });

  it('bouquet pays BOUQUET_PETALS and counts a completion', async () => {
    const { app, rewards } = await boot();
    const base = new MeadowGame({ cols: 3, rows: 3 }, 'x').toSave();
    app.meadow.game = MeadowGame.fromSave({ ...base, cells: [12, 0, 0, 0, 0, 0, 0, 0, 0] });
    app.meadow.gather(0);
    expect(paidFor(rewards, 'bouquet')).toBe(40);
    expect(app.stats('meadow').completions).toBe(1);
  });

  it('garden: buySpecies fails without petals and succeeds (spending exactly the cost) with them', async () => {
    const { app } = await boot();
    const ev = app.garden.buySpecies('sunflower');
    expect(ev[0]).toMatchObject({ type: 'invalid', reason: 'not enough petals' });
    expect(app.garden.game.isUnlocked('sunflower')).toBe(false);
    expect(app.petals).toBe(0);
    app.wallet.earn(45);
    const ok = app.garden.buySpecies('sunflower');
    expect(ok[0]).toMatchObject({ type: 'unlockSpecies', species: 'sunflower' });
    expect(app.petals).toBe(5);
    expect(app.garden.game.isUnlocked('sunflower')).toBe(true);
    // buying again or buying unknown costs nothing
    expect(app.garden.buySpecies('sunflower')).toEqual([]);
    expect(app.garden.buySpecies('bogus')[0]).toMatchObject({ type: 'invalid' });
    expect(app.petals).toBe(5);
  });

  it('garden: plots and decorations need petals; a failed purchase never spends', async () => {
    const { app } = await boot();
    expect(app.garden.buyPlot()[0]).toMatchObject({ type: 'invalid' });
    expect(app.garden.game.plotCount).toBe(4);
    expect(app.garden.buyDecoration('stone-path')[0]).toMatchObject({ type: 'invalid' });
    app.wallet.earn(60);
    expect(app.garden.buyPlot()[0]).toMatchObject({ type: 'unlockPlot' });
    expect(app.petals).toBe(0);
    expect(app.garden.game.plotCount).toBe(5);
    app.wallet.earn(30);
    expect(app.garden.buyDecoration('stone-path')[0]).toMatchObject({ type: 'buyDecoration' });
    expect(app.petals).toBe(0);
    expect(app.garden.buyDecoration('stone-path')[0]).toMatchObject({ type: 'invalid' }); // already owned, not charged twice
  });

  it('garden: plant, offline growth through the clock, harvest pays the yield', async () => {
    const { app, rewards, clock } = await boot();
    app.garden.plant(0, 'chamomile');
    expect(app.garden.harvest(0)[0]).toMatchObject({ type: 'invalid' });
    clock.advance(11 * 60_000);
    const ev = app.garden.harvest(0);
    expect(ev[0]).toMatchObject({ type: 'harvest', firstBloom: true });
    expect(paidFor(rewards, 'harvest')).toBe(4);
    expect(app.progress.milestones).toContain('first-bloom');
  });
});

describe('app: persistence', () => {
  it('settings update persists across a new app on the same store after flush', async () => {
    const storage = new MemoryStore();
    const { app } = await boot(storage);
    app.updateSettings({ haptics: 'soft', reducedMotion: true, volume: { master: 0.3 } as never });
    expect(app.haptics.strength).toBe('soft');
    await app.flush();
    const { app: app2 } = await boot(storage);
    expect(app2.loadedFrom).toBe('main');
    expect(app2.settings.haptics).toBe('soft');
    expect(app2.settings.reducedMotion).toBe(true);
    expect(app2.settings.volume.master).toBe(0.3);
    expect(app2.settings.volume.music).toBe(app.settings.volume.music);
    expect(app2.haptics.strength).toBe('soft');
  });

  it('updateSettings sanitises invalid patches', async () => {
    const { app } = await boot();
    app.updateSettings({ haptics: 'loud' as never, volume: { master: 9 } as never });
    expect(app.settings.haptics).toBe('normal');
    expect(app.settings.volume.master).toBe(1);
  });

  it('progress, game state and petals survive a restart', async () => {
    const storage = new MemoryStore();
    const { app } = await boot(storage);
    solveTide(app);
    app.garden.plant(0, 'lavender');
    app.wallet.earn(7);
    await app.flush();
    const { app: b } = await boot(storage);
    expect(b.petals).toBe(app.petals);
    expect(b.progress.levels.tidepools).toBe(2);
    expect(b.garden.game.view(0, b.clock.now()).species).toBe('lavender');
    expect(b.tide.level).toBe(app.tide.level);
  });

  it('a new day on resume counts a visit once', async () => {
    const { app, clock } = await boot();
    expect(app.progress.daysPlayed).toBe(1);
    await app.resume();
    expect(app.progress.daysPlayed).toBe(1);
    clock.advance(DAY);
    await app.resume();
    await app.resume();
    expect(app.progress.daysPlayed).toBe(2);
  });

  it('importSave(exportSave()) round trips progress, settings and games into a different app', async () => {
    const a = await boot();
    solveTide(a.app);
    a.app.wallet.earn(33);
    a.app.updateSettings({ colorSymbols: true });
    const base = new MeadowGame({ cols: 3, rows: 3 }, 'x').toSave();
    a.app.meadow.game = MeadowGame.fromSave({ ...base, cells: [5, 0, 0, 0, 0, 0, 0, 0, 0] });
    a.app.meadow.sow(); // persists the board
    const text = a.app.exportSave();

    const b = await boot(new MemoryStore());
    expect(b.app.petals).toBe(0);
    expect(await b.app.importSave(text)).toBe(true);
    expect(b.app.petals).toBe(a.app.petals);
    expect(b.app.progress.levels.tidepools).toBe(2);
    expect(b.app.settings.colorSymbols).toBe(true);
    expect(b.app.meadow.game.board[0]).toBe(5);
    expect(b.app.wallet.balance).toBe(a.app.petals); // wallet rebound to imported progress
    b.app.wallet.earn(1);
    expect(b.app.progress.petals).toBe(a.app.petals + 1);
    // it was persisted
    await b.app.flush();
    const c = await boot(b.storage);
    expect(c.app.petals).toBe(a.app.petals + 1);
    expect(b.app.exportSave().startsWith('SW1:')).toBe(true);
  });

  it('importSave rejects garbage and changes nothing', async () => {
    const { app } = await boot();
    app.wallet.earn(5);
    for (const bad of ['', 'nonsense', 'SW1:@@@', 'SW1:' + btoa('{"v":1}')]) expect(await app.importSave(bad)).toBe(false);
    expect(app.petals).toBe(5);
  });

  it('resetAll wipes progress and storage', async () => {
    const { app, storage } = await boot();
    app.wallet.earn(50);
    await app.flush();
    await app.resetAll();
    expect(app.petals).toBe(0);
    expect(app.progress.daysPlayed).toBe(1);
    const { app: b } = await boot(storage);
    expect(b.petals).toBe(0);
  });

  it('theme purchase spends exactly once; setTheme requires ownership', async () => {
    const { app } = await boot();
    expect(app.buyTheme('moss')).toBe(false);
    expect(app.setTheme('moss')).toBe(false);
    app.wallet.earn(130);
    expect(app.buyTheme('moss')).toBe(true);
    expect(app.petals).toBe(10);
    expect(app.buyTheme('moss')).toBe(false);
    expect(app.petals).toBe(10);
    expect(app.setTheme('moss')).toBe(true);
    expect(app.settings.theme).toBe('moss');
    expect(app.buyTheme('nope')).toBe(false);
  });

  it('session time is tracked per game and bounded', async () => {
    const { app, clock } = await boot();
    app.enter('breathe');
    expect(app.currentGame).toBe('breathe');
    clock.advance(90_000);
    app.leave();
    expect(app.stats('breathe')).toMatchObject({ sessions: 1, timeMs: 90_000 });
    app.enter('breathe');
    clock.advance(30 * 3_600_000);
    app.leave();
    expect(app.stats('breathe').timeMs).toBe(90_000 + 6 * 3_600_000); // capped at 6h per session
  });

  it('change and reward events are emitted', async () => {
    const { app } = await boot();
    const changes: string[] = [];
    app.events.on('change', (c) => changes.push(c.game));
    app.garden.plant(0, 'chamomile');
    expect(changes).toContain('garden');
  });
});

// ------------------------------------------------------------------ feedback

describe('feedback cues', () => {
  const tide: TideEvent[] = [
    { type: 'pour', move: { from: 0, to: 1, color: 0, amount: 3 } },
    { type: 'poolComplete', pool: 0, color: 1 },
    { type: 'solved', moves: 5 },
    { type: 'invalid', from: 0, to: 1 },
    { type: 'undo', move: { from: 0, to: 1, color: 0, amount: 1 } },
    { type: 'restart' },
  ];
  const lantern: LanternEvent[] = [
    { type: 'step', color: 0, cell: 1 },
    { type: 'backtrack', color: 0, cell: 1 },
    { type: 'blocked', cell: 2 },
    { type: 'connect', color: 0 },
    { type: 'disconnect', color: 0 },
    { type: 'cut', color: 0 },
    { type: 'solved', perfect: true, moves: 3 },
    { type: 'hint', color: 0 },
    { type: 'undo' },
    { type: 'restart' },
  ];
  const meadow: MeadowEvent[] = [
    { type: 'sow', cell: 0, tier: 1 },
    { type: 'full' },
    { type: 'move', from: 0, to: 1 },
    { type: 'swap', a: 0, b: 1 },
    { type: 'merge', from: 0, to: 1, tier: 2, petals: 1, discovered: true },
    { type: 'merge', from: 0, to: 1, tier: 12, petals: 1, discovered: false },
    { type: 'bouquet', cell: 0, petals: 40 },
    { type: 'compost', cell: 0, tier: 3, petals: 1 },
    { type: 'invalid' },
    { type: 'undo' },
  ];
  const garden: GardenEvent[] = [
    { type: 'plant', plot: 0, species: 'chamomile' },
    { type: 'water', plot: 0, until: 1 },
    { type: 'harvest', plot: 0, species: 'chamomile', petals: 4, firstBloom: true },
    { type: 'harvest', plot: 0, species: 'chamomile', petals: 4, firstBloom: false },
    { type: 'stage', plot: 0, stage: 'bloom' },
    { type: 'stage', plot: 0, stage: 'young' },
    { type: 'unlockSpecies', species: 'tulip', cost: 1 },
    { type: 'unlockPlot', plot: 4, cost: 1 },
    { type: 'buyDecoration', id: 'bench', cost: 1 },
    { type: 'invalid', reason: 'x' },
  ];
  const sand: SandEvent[] = [
    { type: 'strokeStart', tool: 'rake3' },
    { type: 'strokeStart', tool: 'smooth' },
    { type: 'strokeMove', tool: 'rake3', speed: 0 },
    { type: 'strokeMove', tool: 'rake3', speed: 1 },
    { type: 'strokeEnd', tool: 'rake3' },
    { type: 'place', kind: 'moss' },
    { type: 'move', id: 'a' },
    { type: 'remove', id: 'a' },
    { type: 'blocked' },
    { type: 'clear' },
    { type: 'undo' },
    { type: 'redo' },
    { type: 'saved', id: 'a' },
    { type: 'loaded', id: 'a' },
  ];

  const check = (c: Cue) => {
    expect(c).toBeTypeOf('object');
    if (c.sound) expect(Object.keys(SOUNDS)).toContain(c.sound);
    if (c.haptic) expect(Object.keys(HAPTICS)).toContain(c.haptic);
    if (c.opts?.gain !== undefined) {
      expect(Number.isFinite(c.opts.gain)).toBe(true);
      expect(c.opts.gain).toBeGreaterThanOrEqual(0);
      expect(c.opts.gain).toBeLessThanOrEqual(1.5);
    }
    if (c.opts?.rate !== undefined) expect(c.opts.rate).toBeGreaterThan(0);
  };

  it('every tide event maps to a valid cue', () => tide.forEach((e) => check(tideCue(e))));
  it('every lantern event maps to a valid cue', () => lantern.forEach((e) => check(lanternCue(e))));
  it('every meadow event maps to a valid cue', () => meadow.forEach((e) => check(meadowCue(e))));
  it('every garden event maps to a valid cue', () => garden.forEach((e) => check(gardenCue(e))));
  it('every sand event maps to a valid cue', () => sand.forEach((e) => check(sandCue(e))));

  it('the example lists cover every event type of each union (guards against new events being untested)', () => {
    const types = (l: { type: string }[]) => new Set(l.map((e) => e.type));
    expect(types(tide)).toEqual(new Set(['pour', 'poolComplete', 'solved', 'invalid', 'undo', 'restart']));
    expect(types(lantern).size).toBe(10);
    expect(types(meadow).size).toBe(9);
    expect(types(garden).size).toBe(8);
    expect(types(sand).size).toBe(12);
  });

  it('sound/haptic choices that matter: errors are gentle, solves celebrate', () => {
    expect(tideCue({ type: 'invalid', from: 0, to: 1 }).haptic).toBe('gentleNo');
    expect(tideCue({ type: 'solved', moves: 1 }).haptic).toBe('success');
    expect(tideCue({ type: 'pour', move: { from: 0, to: 1, color: 0, amount: 4 } }).opts!.gain).toBeLessThanOrEqual(1);
    expect(meadowCue({ type: 'merge', from: 0, to: 1, tier: 12, petals: 0, discovered: false }).opts!.rate).toBeGreaterThanOrEqual(0.75);
    expect(gardenCue({ type: 'stage', plot: 0, stage: 'young' })).toEqual({});
  });
});
