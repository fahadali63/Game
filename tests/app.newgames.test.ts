import {
  ALBUM_SECTIONS,
  DAILY_REWARD,
  KOI_LEGEND_AT,
  ManualClock,
  MemoryStore,
  NEW_GAME_REWARDS,
  NoopHaptics,
  PALETTES,
  SAVE_KEY,
  createStillwater,
  encodeSave,
  defaultSave,
  type AlbumEvent,
  type Cue,
  type Stillwater,
} from '../src/index';

async function make(storage = new MemoryStore(), clock = new ManualClock()) {
  const app = await createStillwater({ storage, audio: null, haptics: new NoopHaptics(), clock, saveDebounceMs: 1 });
  const cues: Cue[] = [];
  const album: AlbumEvent[] = [];
  const rewards: { amount: number; reason: string }[] = [];
  app.events.on('reward', (r) => rewards.push(r));
  app.events.on('cue', (c) => cues.push(c));
  app.events.on('album', (e) => album.push(e));
  return { app, storage, clock, cues, album, rewards, earned: (reason: string) => rewards.filter((r) => r.reason === reason).reduce((n, r) => n + r.amount, 0) };
}

function solveStarlight(app: Stillwater) {
  const sol = app.starlight.game.puzzle.solution;
  const stars = [...sol].flatMap((c, i) => (c === '1' ? [i] : []));
  return app.starlight.paint(stars, 'star');
}

function solveTiles(app: Stillwater) {
  const events = [];
  for (let guard = 0; guard < 500 && !app.tiles.game.solved; guard++) {
    const h = app.tiles.game.hint();
    if (h.kind === 'pair') events.push(...app.tiles.match(h.a, h.b));
    else if (h.kind === 'shuffle') events.push(...app.tiles.shuffle());
    else break;
  }
  return events;
}

describe('app: new games boot', () => {
  it('a fresh app has every new controller, save slot and an empty album', async () => {
    const { app } = await make();
    expect(app.starlight.game.solved).toBe(false);
    expect(app.tiles.game.remaining).toBeGreaterThan(0);
    expect(app.koi.view().fish).toEqual([]);
    expect(app.colorcalm.game.progress).toBe(0);
    expect(app.album.totalCount).toBe(ALBUM_SECTIONS.reduce((n, s) => n + s.entries.length, 0));
    // The meadow starts with a seed, so the first bloom is already in the album.
    expect(app.album.foundCount).toBe(app.meadow.game.discovered.length);
    const g = app.save_.games;
    expect(g.starlight).not.toBeNull();
    expect(g.koi).not.toBeNull();
    expect(g.colorcalm.current).not.toBeNull();
    expect(g.tiles).not.toBeNull();
    expect(app.progress.levels).toMatchObject({ starlight: 1, tiles: 1 });
  });
});

describe('app: starlight controller', () => {
  it('pays once per puzzle, climbs a level and puts the constellation in the album', async () => {
    const { app, album } = await make();
    const name = app.starlight.game.constellation;
    expect(name).toBeTruthy();
    const ev = solveStarlight(app);
    expect(ev.some((e) => e.type === 'solved')).toBe(true);
    const cells = app.starlight.game.width * app.starlight.game.height;
    expect(app.petals).toBeGreaterThanOrEqual(NEW_GAME_REWARDS.starlight(cells) + 2);
    expect(app.stats('starlight')).toMatchObject({ completions: 1, pureSolves: 1 });
    expect(app.progress.levels.starlight).toBe(2);
    expect(app.album.has('constellations', name!)).toBe(true);
    expect(album.some((e) => e.type === 'found' && e.section === 'constellations')).toBe(true);
    expect(app.progress.milestones).toContain('first-star');

    const petals = app.petals;
    app.starlight.undo();
    solveStarlight(app);
    expect(app.petals).toBe(petals);
    expect(app.stats('starlight').completions).toBe(1);

    app.starlight.playLevel();
    expect(app.starlight.game.solved).toBe(false);
    expect(app.starlight.game.discoveries).toContain(name);
  });

  it('the daily pays the daily gift once and does not move the level ladder', async () => {
    const { app } = await make();
    app.starlight.playDaily();
    solveStarlight(app);
    expect(app.isDailyDone('starlight')).toBe(true);
    expect(app.progress.levels.starlight).toBe(1);
    const petals = app.petals;
    app.starlight.playDaily();
    solveStarlight(app);
    expect(app.petals - petals).toBeLessThan(DAILY_REWARD);
  });

  it('hints are counted, so a hinted solve is not pure', async () => {
    const { app } = await make();
    app.starlight.hint();
    solveStarlight(app);
    expect(app.stats('starlight')).toMatchObject({ completions: 1, pureSolves: 0 });
  });
});

describe('app: tile garden controller', () => {
  it('a full clear pays once, climbs a level and fills the album with faces and the layout', async () => {
    const { app } = await make();
    const layout = app.tiles.game.puzzle.layout;
    const ev = solveTiles(app);
    expect(app.tiles.game.solved).toBe(true);
    expect(ev.filter((e) => e.type === 'solved')).toHaveLength(1);
    expect(app.stats('tiles').completions).toBe(1);
    expect(app.progress.levels.tiles).toBe(2);
    expect(app.album.has('tiles', `layout:${layout}`)).toBe(true);
    expect(app.album.view().find((s) => s.id === 'tiles')!.found).toBeGreaterThan(1);
    const petals = app.petals;
    app.tiles.undo();
    solveTiles(app);
    expect(app.petals).toBe(petals);
    expect(app.stats('tiles').completions).toBe(1);
  });

  it('next level keeps discoveries; daily pays the daily gift', async () => {
    const { app } = await make();
    solveTiles(app);
    const faces = app.tiles.game.discoveredFaces.length;
    app.tiles.playLevel();
    expect(app.tiles.game.discoveredFaces.length).toBe(faces);
    app.tiles.playDaily();
    solveTiles(app);
    expect(app.isDailyDone('tiles')).toBe(true);
  });
});

describe('app: color calm controller', () => {
  it('finishing an authored piece pays once and adds it to the album', async () => {
    const { app } = await make();
    const id = app.colorcalm.game.artwork.id;
    const before = app.petals;
    app.colorcalm.autoFill();
    expect(app.colorcalm.game.complete).toBe(true);
    expect(app.petals - before).toBeGreaterThanOrEqual(NEW_GAME_REWARDS.colorcalm);
    expect(app.album.has('artworks', id)).toBe(true);
    expect(app.stats('colorcalm').completions).toBe(1);

    const after = app.petals;
    app.colorcalm.restart();
    app.colorcalm.autoFill();
    expect(app.petals).toBe(after);
  });

  it('endless mandalas pay nothing (one-tap gentle fill cannot farm petals); the daily mandala pays once', async () => {
    const { app, earned } = await make();
    app.colorcalm.openMandala();
    app.colorcalm.autoFill();
    expect(app.colorcalm.game.complete).toBe(true);
    expect(earned('solve')).toBe(0);
    expect(earned('daily')).toBe(0);

    app.colorcalm.openDaily();
    app.colorcalm.autoFill();
    expect(app.isDailyDone('colorcalm')).toBe(true);
    expect(earned('daily')).toBe(DAILY_REWARD);
    app.colorcalm.openDaily();
    app.colorcalm.restart();
    app.colorcalm.autoFill();
    expect(earned('daily')).toBe(DAILY_REWARD);
    expect(earned('solve')).toBe(0);
  });

  it('palettes cost petals and refusals cost nothing', async () => {
    const { app } = await make();
    const paid = PALETTES.find((p) => p.cost > 0)!;
    expect(app.colorcalm.buyPalette(paid.id)[0]).toMatchObject({ type: 'invalid' });
    expect(app.petals).toBe(0);
    app.reward(paid.cost, 'solve', 'app');
    expect(app.colorcalm.buyPalette(paid.id).some((e) => e.type === 'unlockPalette')).toBe(true);
    expect(app.petals).toBe(0);
    expect(app.colorcalm.buyPalette(paid.id)[0]).toMatchObject({ type: 'invalid' });
    expect(app.colorcalm.buyPalette('__proto__')[0]).toMatchObject({ type: 'invalid' });
  });

  it('gallery save, load and delete', async () => {
    const { app } = await make();
    app.colorcalm.autoFill();
    const r = app.colorcalm.saveToGallery();
    expect(r.ok).toBe(true);
    app.colorcalm.open('calm-waves');
    expect(app.colorcalm.loadFromGallery(r.id!).some((e) => e.type === 'open')).toBe(true);
    expect(app.colorcalm.game.complete).toBe(true);
    expect(app.colorcalm.deleteFromGallery(r.id!)).toBe(true);
    expect(app.colorcalm.gallery.items).toHaveLength(0);
  });
});

describe('app: koi pond controller', () => {
  it('the first koi is free, the next one costs petals and a refusal costs nothing', async () => {
    const { app, album, earned } = await make();
    const first = app.koi.adopt();
    expect(first.some((e) => e.type === 'adopt')).toBe(true);
    expect(app.petals).toBe(earned('milestone')); // free: only the first-koi milestone gift
    expect(album.some((e) => e.type === 'found' && e.section === 'koi')).toBe(true);
    expect(app.progress.milestones).toContain('first-koi');

    const cost = app.koi.adoptCost();
    expect(cost).toBeGreaterThan(0);
    const petals = app.petals;
    expect(app.koi.adopt()[0]).toMatchObject({ type: 'invalid' });
    expect(app.petals).toBe(petals);
    app.reward(cost, 'solve', 'app');
    expect(app.koi.adopt().some((e) => e.type === 'adopt')).toBe(true);
    expect(app.petals).toBe(petals);
  });

  it('growth over real time pays stage petals and a legend lands in the album and milestones', async () => {
    const { app, clock } = await make();
    const [adopt] = app.koi.adopt();
    const variety = (adopt as { variety: string }).variety;
    clock.advance(KOI_LEGEND_AT + 1000);
    const ev = app.koi.tick();
    expect(ev.filter((e) => e.type === 'stage').length).toBe(4);
    expect(app.album.has('koi', `${variety}:legend`)).toBe(true);
    expect(app.progress.milestones).toContain('koi-legend');
    expect(app.petals).toBeGreaterThan(0);
    // Nothing more to grow: a second tick pays nothing.
    const p = app.petals;
    expect(app.koi.tick().filter((e) => e.type === 'stage')).toHaveLength(0);
    expect(app.petals).toBe(p);
  });

  it('resume() grows the pond while the app was away', async () => {
    const { app, clock } = await make();
    app.koi.adopt();
    clock.advance(7 * 3_600_000);
    await app.resume();
    expect(app.koi.view().fish[0]!.stage).not.toBe('fry');
  });

  it('decor is bought only with enough petals', async () => {
    const { app } = await make();
    expect(app.koi.buyDecor('lily-pad')[0]).toMatchObject({ type: 'invalid' });
    app.reward(20, 'solve', 'app');
    expect(app.koi.buyDecor('lily-pad').some((e) => e.type === 'decorBought')).toBe(true);
    expect(app.petals).toBe(0);
    expect(app.koi.buyDecor('lily-pad')[0]).toMatchObject({ type: 'invalid' });
    expect(app.koi.buyDecor('constructor')[0]).toMatchObject({ type: 'invalid' });
    expect(app.koi.placeDecor('lily-pad', 0.5, 0.5).some((e) => e.type === 'decorPlaced')).toBe(true);
  });
});

describe('app: album across games', () => {
  it('existing games feed the album: sea glass, meadow blooms, garden flowers, breaths', async () => {
    const { app, clock } = await make();
    app.meadow.sow();
    expect(app.album.has('blooms', 1)).toBe(true);

    app.garden.plant(0, 'chamomile');
    clock.advance(11 * 60_000);
    app.garden.harvest(0);
    expect(app.album.has('flowers', 'chamomile')).toBe(true);

    const s = app.breathe.start('calm', 1);
    for (let t = 0; t < 12; t++) {
      clock.advance(1000);
      s.frame();
    }
    expect(app.album.has('breaths', 'calm')).toBe(true);

    const pools = app.tide.game.state;
    // Solve tide pools with hints until a pool completes.
    for (let i = 0; i < 400 && !app.album.view().find((x) => x.id === 'seaglass')!.found; i++) {
      const h = app.tide.game.hint();
      if (h.kind === 'move') app.tide.pour(h.from, h.to);
      else if (h.kind === 'undo') app.tide.undo();
      else break;
    }
    expect(pools.length).toBeGreaterThan(0);
    expect(app.album.view().find((x) => x.id === 'seaglass')!.found).toBeGreaterThan(0);
  });

  it('completing a section pays the section gift once', async () => {
    const { app, album } = await make();
    for (const b of ['calm', 'box', 'coherent', '478']) app.discover('breaths', b);
    const done = album.filter((e) => e.type === 'sectionComplete');
    expect(done).toHaveLength(1);
    expect(app.album.isComplete('breaths')).toBe(true);
    const p = app.petals;
    app.discover('breaths', 'calm');
    expect(app.petals).toBe(p);
  });

  it('backfills the album quietly from an older save', async () => {
    const storage = new MemoryStore();
    const old = defaultSave(0) as unknown as Record<string, unknown>;
    delete old.album;
    (old.games as Record<string, unknown>).meadow = { cols: 5, rows: 6, cells: Array(30).fill(0), rng: { a: 1, b: 2, c: 3, d: 4 }, discovered: [1, 2, 3], merges: 2, bouquets: 0, sown: 4 };
    await storage.set(SAVE_KEY, encodeSave(old as never));
    const { app, album } = await make(storage);
    expect(app.album.has('blooms', 3)).toBe(true);
    expect(album).toHaveLength(0); // quiet: no toasts at boot
  });
});

describe('app: new games persist', () => {
  it('reload keeps every new game, the album and the levels', async () => {
    const storage = new MemoryStore();
    const clock = new ManualClock();
    const a = await make(storage, clock);
    solveStarlight(a.app);
    a.app.koi.adopt();
    a.app.colorcalm.fill(a.app.colorcalm.game.artwork.regions[0]!.id, 2);
    a.app.tiles.hint();
    await a.app.flush();

    const b = await make(storage, clock);
    expect(b.app.progress.levels.starlight).toBe(2);
    expect(b.app.starlight.game.solved).toBe(true);
    expect(b.app.koi.view().fish).toHaveLength(1);
    expect(b.app.colorcalm.game.filledCount).toBe(1);
    expect(b.app.album.foundCount).toBe(a.app.album.foundCount);
    expect(b.app.petals).toBe(a.app.petals);
  });

  it('hostile slots for the new games never crash boot', async () => {
    const storage = new MemoryStore();
    const bad = defaultSave(0) as unknown as Record<string, unknown>;
    bad.games = {
      ...(bad.games as object),
      starlight: { puzzle: { constellation: '__proto__' }, cells: 5, mode: 'daily', day: 'x' },
      koi: { fish: [{ id: 'x' }], capacity: 1e9, ripples: NaN },
      colorcalm: { current: { artwork: 'constructor', fills: { __proto__: { x: 1 } } }, gallery: [1, null, { id: 'g' }] },
      tiles: { seed: 7, layout: 'nope', actions: 'x', mode: 'level', level: -3 },
    };
    bad.album = { koi: { kohaku: 'x' }, __proto__: { a: 1 }, nope: 5 };
    await storage.set(SAVE_KEY, encodeSave(bad as never));
    const { app } = await make(storage);
    expect(app.starlight.game.solved).toBe(false);
    expect(app.koi.view().capacity).toBeLessThanOrEqual(9);
    expect(app.tiles.level).toBeGreaterThanOrEqual(1);
    expect(app.album.has('koi', 'kohaku')).toBe(true);
  });

  it('export and import carry the album and new games', async () => {
    const a = await make();
    a.app.koi.adopt();
    const text = a.app.exportSave();
    const b = await make();
    expect(await b.app.importSave(text)).toBe(true);
    expect(b.app.koi.view().fish).toHaveLength(1);
    expect(b.app.album.foundCount).toBe(a.app.album.foundCount);
  });

  it('resetAll clears the new games and the album', async () => {
    const { app } = await make();
    app.koi.adopt();
    solveStarlight(app);
    await app.resetAll();
    expect(app.koi.view().fish).toHaveLength(0);
    expect(app.album.foundCount).toBe(app.meadow.game.discovered.length);
    expect(app.progress.levels.starlight).toBe(1);
  });
});
