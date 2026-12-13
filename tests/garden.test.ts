import { DAY, HOUR, MINUTE, ManualClock } from '../src/engine/core/time';
import {
  DECORATIONS,
  GardenGame,
  MAX_PLOTS,
  SPECIES,
  SPECIES_BY_ID,
  STARTING_PLOTS,
  WATER_BOOST,
  WATER_DURATION,
  emptyPlot,
  growthBetween,
  msToBloom,
  plotCost,
  stageFor,
  type GardenSave,
} from '../src/engine/games/garden/garden';

const cham = SPECIES_BY_ID['chamomile']!; // 10 min
const lav = SPECIES_BY_ID['lavender']!; // 30 min
const T0 = Date.UTC(2026, 0, 1, 9, 0, 0);

describe('growthBetween', () => {
  it('unwatered growth is linear', () => {
    expect(growthBetween(cham, 0, 10 * MINUTE, 0)).toBeCloseTo(1);
    expect(growthBetween(cham, 0, 5 * MINUTE, 0)).toBeCloseTo(0.5);
    expect(growthBetween(cham, 5, 5, 0)).toBe(0);
    expect(growthBetween(cham, 10, 5, 0)).toBe(0);
  });

  it('fully boosted growth is doubled', () => {
    expect(growthBetween(cham, 0, 5 * MINUTE, 10 * MINUTE)).toBeCloseTo(WATER_BOOST * 0.5);
    expect(growthBetween(cham, 0, 5 * MINUTE, 5 * MINUTE)).toBeCloseTo(1);
  });

  it('boost window partially overlapping the interval', () => {
    // 4 boosted minutes (x2) + 6 normal minutes = 14 minute-equivalents of a 10 minute plant
    expect(growthBetween(cham, 0, 10 * MINUTE, 4 * MINUTE)).toBeCloseTo((4 * 2 + 6) / 10);
    // boost expired before the interval starts
    expect(growthBetween(cham, 10 * MINUTE, 15 * MINUTE, 5 * MINUTE)).toBeCloseTo(0.5);
    // boost ends exactly at t0
    expect(growthBetween(cham, 10 * MINUTE, 15 * MINUTE, 10 * MINUTE)).toBeCloseTo(0.5);
    // boost much longer than interval
    expect(growthBetween(cham, 0, MINUTE, 99 * HOUR)).toBeCloseTo(0.2);
  });

  it('is additive across split intervals', () => {
    const wu = 7 * MINUTE;
    const whole = growthBetween(lav, 0, 20 * MINUTE, wu);
    const parts = growthBetween(lav, 0, 3 * MINUTE, wu) + growthBetween(lav, 3 * MINUTE, 9 * MINUTE, wu) + growthBetween(lav, 9 * MINUTE, 20 * MINUTE, wu);
    expect(parts).toBeCloseTo(whole, 10);
  });
});

describe('stageFor', () => {
  it('thresholds', () => {
    expect(stageFor(0, false)).toBe('empty');
    expect(stageFor(1, false)).toBe('empty');
    expect(stageFor(0, true)).toBe('seed');
    expect(stageFor(0.119, true)).toBe('seed');
    expect(stageFor(0.12, true)).toBe('sprout');
    expect(stageFor(0.399, true)).toBe('sprout');
    expect(stageFor(0.4, true)).toBe('young');
    expect(stageFor(0.699, true)).toBe('young');
    expect(stageFor(0.7, true)).toBe('budding');
    expect(stageFor(0.999, true)).toBe('budding');
    expect(stageFor(1, true)).toBe('bloom');
    expect(stageFor(5, true)).toBe('bloom');
  });
});

describe('plotCost / catalogue', () => {
  it('plotCost grows quadratically and is Infinity at MAX_PLOTS', () => {
    expect(plotCost(STARTING_PLOTS)).toBe(60);
    expect(plotCost(STARTING_PLOTS + 1)).toBe(240);
    expect(plotCost(STARTING_PLOTS + 2)).toBe(540);
    expect(plotCost(MAX_PLOTS)).toBe(Infinity);
    expect(plotCost(MAX_PLOTS + 3)).toBe(Infinity);
  });

  it('species catalogue is sane', () => {
    expect(SPECIES.filter((s) => s.cost === 0).length).toBeGreaterThanOrEqual(1);
    expect(new Set(SPECIES.map((s) => s.id)).size).toBe(SPECIES.length);
    for (const s of SPECIES) {
      expect(s.growMinutes).toBeGreaterThan(0);
      expect(s.yield).toBeGreaterThan(0);
    }
  });
});

describe('GardenGame lifecycle', () => {
  it('starts with STARTING_PLOTS empty plots and starter species unlocked', () => {
    const g = new GardenGame(T0);
    expect(g.plotCount).toBe(STARTING_PLOTS);
    expect(g.isUnlocked('chamomile')).toBe(true);
    expect(g.isUnlocked('lavender')).toBe(true);
    expect(g.isUnlocked('tulip')).toBe(false);
    expect(g.view(0, T0)).toMatchObject({ species: null, stage: 'empty', progress: 0, watered: false, msToBloom: 0 });
    expect(() => g.view(99, T0)).toThrow(RangeError);
  });

  it('plant -> grow -> harvest with a manual clock; firstBloom only the first time', () => {
    const clock = new ManualClock(T0);
    const g = new GardenGame(clock.now());
    expect(g.plant(0, 'chamomile', clock.now())).toEqual([{ type: 'plant', plot: 0, species: 'chamomile' }]);
    expect(g.plant(0, 'chamomile', clock.now())[0]).toMatchObject({ type: 'invalid', reason: 'plot is not empty' });
    expect(g.plant(1, 'tulip', clock.now())[0]).toMatchObject({ type: 'invalid', reason: 'seed packet locked' });
    expect(g.plant(99, 'chamomile', clock.now())[0]).toMatchObject({ type: 'invalid' });
    expect(g.plant(1, 'bogus', clock.now())[0]).toMatchObject({ type: 'invalid' });

    // harvest before bloom is invalid and does not consume the plant
    clock.advance(5 * MINUTE);
    expect(g.harvest(0, clock.now())[0]).toMatchObject({ type: 'invalid', reason: 'not in bloom yet' });
    expect(g.view(0, clock.now()).species).toBe('chamomile');
    expect(g.view(0, clock.now()).progress).toBeCloseTo(0.5);

    clock.advance(5 * MINUTE);
    expect(g.view(0, clock.now()).stage).toBe('bloom');
    expect(g.harvest(0, clock.now())).toEqual([{ type: 'harvest', plot: 0, species: 'chamomile', petals: cham.yield, firstBloom: true }]);
    expect(g.view(0, clock.now()).species).toBeNull();
    expect(g.harvests['chamomile']).toBe(1);
    expect(g.harvest(0, clock.now())[0]).toMatchObject({ type: 'invalid', reason: 'nothing to harvest' });

    g.plant(0, 'chamomile', clock.now());
    clock.advance(10 * MINUTE);
    expect(g.harvest(0, clock.now())[0]).toMatchObject({ type: 'harvest', firstBloom: false });
    expect(g.harvests['chamomile']).toBe(2);
  });

  it('stage events fire as time passes; tick is idempotent', () => {
    const g = new GardenGame(T0);
    g.plant(0, 'chamomile', T0);
    const stages = [] as string[];
    // Note: summing 10 one-minute increments gives 0.9999999999999999 (float accumulation), so tick 1ms past bloom.
    for (let m = 1; m <= 10; m++) for (const e of g.tick(T0 + m * MINUTE + (m === 10 ? 1 : 0))) if (e.type === 'stage') stages.push(e.stage);
    expect(stages).toEqual(['sprout', 'young', 'budding', 'bloom']);
    expect(g.tick(T0 + 10 * MINUTE)).toEqual([]);
  });

  it('offline progress after days: everything is in bloom, nothing wilts, progress capped at 1', () => {
    const g = new GardenGame(T0);
    g.plant(0, 'chamomile', T0);
    g.plant(1, 'lavender', T0);
    g.water(1, T0);
    const later = T0 + 30 * DAY;
    const ev = g.tick(later);
    expect(ev.filter((e) => e.type === 'stage' && e.stage === 'bloom')).toHaveLength(2);
    expect(g.view(0, later).progress).toBe(1);
    expect(g.view(1, later).progress).toBe(1);
    expect(g.harvestAll(later).filter((e) => e.type === 'harvest')).toHaveLength(2);
  });

  it('harvest ticks internally (no explicit tick needed)', () => {
    const g = new GardenGame(T0);
    g.plant(0, 'lavender', T0);
    expect(g.harvest(0, T0 + 2 * HOUR)[0]).toMatchObject({ type: 'harvest', petals: lav.yield });
  });

  it('clock moving backwards never reduces progress and the plant just waits', () => {
    const g = new GardenGame(T0);
    g.plant(0, 'lavender', T0);
    g.tick(T0 + 15 * MINUTE);
    const p = g.view(0, T0 + 15 * MINUTE).progress;
    expect(p).toBeCloseTo(0.5);
    expect(g.tick(T0)).toEqual([]);
    expect(g.view(0, T0).progress).toBeCloseTo(p);
    expect(g.view(0, T0 - DAY).progress).toBeCloseTo(p);
    // time resumes past the previous high-water mark
    g.tick(T0 + 20 * MINUTE);
    expect(g.view(0, T0 + 20 * MINUTE).progress).toBeGreaterThan(p);
    // no free growth while the clock catches up (only time beyond updatedAt counts)
    const g2 = new GardenGame(T0);
    g2.plant(0, 'lavender', T0);
    g2.tick(T0 + 15 * MINUTE);
    g2.tick(T0 + 1 * MINUTE); // backwards
    g2.tick(T0 + 16 * MINUTE);
    expect(g2.view(0, T0 + 16 * MINUTE).progress).toBeCloseTo(16 / 30);
  });

  it('empty plots never go backwards in updatedAt', () => {
    const g = new GardenGame(T0);
    g.tick(T0 + HOUR);
    g.tick(T0);
    expect(g.toSave().plots[0]!.updatedAt).toBe(T0 + HOUR);
  });

  it('watering doubles speed for WATER_DURATION, refreshes, and expires', () => {
    const g = new GardenGame(T0);
    g.unlockSpecies('peony');
    g.plant(0, 'peony', T0); // 240 min
    expect(g.water(0, T0)).toEqual([{ type: 'water', plot: 0, until: T0 + WATER_DURATION }]);
    expect(g.view(0, T0).watered).toBe(true);
    expect(g.view(0, T0 + WATER_DURATION - 1).watered).toBe(true);
    expect(g.view(0, T0 + WATER_DURATION).watered).toBe(false);
    // 2h boosted = 4h worth => full bloom after exactly 2 hours
    expect(g.view(0, T0 + 2 * HOUR).progress).toBeCloseTo(1);
    g.tick(T0 + HOUR);
    expect(g.view(0, T0 + HOUR).progress).toBeCloseTo(0.5);
    // refresh at +1h extends until +3h
    expect(g.water(0, T0 + HOUR)[0]).toMatchObject({ until: T0 + 3 * HOUR });
    // invalid watering
    expect(g.water(1, T0)[0]).toMatchObject({ type: 'invalid', reason: 'nothing to water' });
    expect(g.water(99, T0)[0]).toMatchObject({ type: 'invalid' });
  });

  it('cannot water a plant that is already in bloom', () => {
    const g = new GardenGame(T0);
    g.plant(0, 'chamomile', T0);
    expect(g.water(0, T0 + HOUR)[0]).toMatchObject({ type: 'invalid', reason: 'already in bloom' });
  });

  it('waterAll waters only growing plants; harvestAll only blooms', () => {
    const g = new GardenGame(T0);
    g.unlockSpecies('peony');
    g.plant(0, 'chamomile', T0);
    g.plant(1, 'peony', T0);
    const now = T0 + 20 * MINUTE; // chamomile is in bloom, peony is not
    const w = g.waterAll(now);
    expect(w.filter((e) => e.type === 'water')).toHaveLength(1);
    expect(w[0]).toMatchObject({ plot: 1 });
    const h = g.harvestAll(now);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ type: 'harvest', plot: 0 });
  });

  it('msToBloom accuracy: ticking exactly msToBloom ms later is in bloom, 2 ms earlier is not', () => {
    for (const [id, wateredAt, offset] of [['chamomile', null, 3 * MINUTE], ['lavender', 0, 7 * MINUTE], ['peony', 0, 10 * MINUTE], ['peony', 0, 90 * MINUTE], ['tulip', 0, 0]] as const) {
      const g = new GardenGame(T0);
      g.unlockSpecies(id);
      g.plant(0, id, T0);
      if (wateredAt !== null) g.water(0, T0);
      const now = T0 + offset;
      const view = g.view(0, now);
      expect(view.msToBloom).toBeGreaterThan(0);
      const sim = new GardenGame(T0);
      sim.unlockSpecies(id);
      sim.plant(0, id, T0);
      if (wateredAt !== null) sim.water(0, T0);
      sim.tick(now);
      // msToBloom is ceil()ed and may overshoot the exact instant by 1ms of float noise, so allow 2ms slack
      sim.tick(now + view.msToBloom - 2);
      expect(sim.view(0, now + view.msToBloom - 2).stage).not.toBe('bloom');
      sim.tick(now + view.msToBloom);
      expect(sim.view(0, now + view.msToBloom).stage).toBe('bloom');
    }
  });

  it('msToBloom pure function', () => {
    expect(msToBloom(cham, 1, 0, 0)).toBe(0);
    expect(msToBloom(cham, 0, 0, 0)).toBe(10 * MINUTE);
    expect(msToBloom(cham, 0.5, 0, 0)).toBe(5 * MINUTE);
    expect(msToBloom(cham, 0, 0, 100 * HOUR)).toBe(5 * MINUTE); // fully boosted
    expect(msToBloom(cham, 0, 1000, 500)).toBe(10 * MINUTE); // boost already over
    // 2 min boost = 4 min growth, remaining 6 min normal
    expect(msToBloom(cham, 0, 0, 2 * MINUTE)).toBe(2 * MINUTE + 6 * MINUTE);
  });

  it('nextBloomAt returns the earliest bloom or null', () => {
    const g = new GardenGame(T0);
    expect(g.nextBloomAt(T0)).toBeNull();
    g.plant(0, 'lavender', T0);
    g.plant(1, 'chamomile', T0);
    expect(g.nextBloomAt(T0)).toBe(T0 + 10 * MINUTE);
    expect(g.nextBloomAt(T0 + HOUR)).toBeNull(); // all in bloom
  });
});

describe('GardenGame unlocks and decorations', () => {
  it('unlockSpecies', () => {
    const g = new GardenGame(T0);
    expect(g.unlockSpecies('tulip')).toEqual([{ type: 'unlockSpecies', species: 'tulip', cost: SPECIES_BY_ID['tulip']!.cost }]);
    expect(g.isUnlocked('tulip')).toBe(true);
    expect(g.unlockSpecies('tulip')[0]).toMatchObject({ type: 'invalid', reason: 'already unlocked' });
    expect(g.unlockSpecies('nope')[0]).toMatchObject({ type: 'invalid', reason: 'unknown species' });
    expect(g.plant(0, 'tulip', T0)[0]).toMatchObject({ type: 'plant' });
  });

  it('unlockPlot up to MAX_PLOTS then refuses; costs follow plotCost', () => {
    const g = new GardenGame(T0);
    let expectedIdx = STARTING_PLOTS;
    while (g.plotCount < MAX_PLOTS) {
      const cost = g.nextPlotCost();
      expect(cost).toBe(plotCost(g.plotCount));
      expect(g.unlockPlot(T0)).toEqual([{ type: 'unlockPlot', plot: expectedIdx, cost }]);
      expectedIdx++;
    }
    expect(g.plotCount).toBe(MAX_PLOTS);
    expect(g.nextPlotCost()).toBe(Infinity);
    expect(g.unlockPlot(T0)[0]).toMatchObject({ type: 'invalid', reason: 'all plots open' });
    expect(g.plotCount).toBe(MAX_PLOTS);
    // new plot is usable
    expect(g.plant(MAX_PLOTS - 1, 'chamomile', T0)[0]).toMatchObject({ type: 'plant' });
  });

  it('decorations: buy, place (clamped), move, remove', () => {
    const g = new GardenGame(T0);
    const id = DECORATIONS[0]!.id;
    expect(g.buyDecoration('nope')[0]).toMatchObject({ type: 'invalid' });
    expect(g.placeDecoration(id, 0.5, 0.5)).toBe(false); // not owned
    expect(g.buyDecoration(id)).toEqual([{ type: 'buyDecoration', id, cost: DECORATIONS[0]!.cost }]);
    expect(g.ownsDecoration(id)).toBe(true);
    expect(g.buyDecoration(id)[0]).toMatchObject({ type: 'invalid', reason: 'already owned' });
    expect(g.placeDecoration(id, 2, -1)).toBe(true);
    expect(g.placed).toEqual([{ id, x: 1, y: 0 }]);
    expect(g.placeDecoration(id, 0.2, 0.3)).toBe(true); // moves, does not duplicate
    expect(g.placed).toEqual([{ id, x: 0.2, y: 0.3 }]);
    expect(g.placeDecoration(id, NaN, Infinity)).toBe(true);
    expect(g.placed[0]!.x).toBe(0.5);
    expect(g.removeDecoration(id)).toBe(true);
    expect(g.removeDecoration(id)).toBe(false);
    expect(g.ownsDecoration(id)).toBe(true); // still owned
  });
});

describe('GardenGame saves', () => {
  it('toSave/fromSave round trip', () => {
    const g = new GardenGame(T0);
    g.plant(0, 'lavender', T0);
    g.water(0, T0);
    g.plant(1, 'chamomile', T0);
    g.unlockSpecies('tulip');
    g.unlockPlot(T0);
    g.buyDecoration('bench');
    g.placeDecoration('bench', 0.3, 0.7);
    g.tick(T0 + 5 * MINUTE);
    g.harvests['chamomile'] = 3;
    const now = T0 + 6 * MINUTE;
    const g2 = new GardenGame(now, JSON.parse(JSON.stringify(g.toSave())));
    expect(g2.toSave()).toEqual(g.toSave());
    expect(g2.plotCount).toBe(5);
    expect(g2.view(0, now).progress).toBeCloseTo(g.view(0, now).progress);
  });

  it('toSave returns copies', () => {
    const g = new GardenGame(T0);
    const s = g.toSave();
    s.plots[0]!.species = 'lavender';
    s.harvests['x'] = 1;
    expect(g.toSave().plots[0]!.species).toBeNull();
    expect(g.harvests).toEqual({});
  });

  it('corrupted save: bad species, NaN, future timestamps, unknown ids', () => {
    const now = T0 + HOUR;
    const bad = {
      plots: [
        { species: 'zzz', progress: 0.5, updatedAt: now, plantedAt: now, wateredUntil: 0 },
        { species: 'lavender', progress: NaN, updatedAt: NaN, plantedAt: 'x', wateredUntil: Infinity },
        { species: 'lavender', progress: 7, updatedAt: now + 10 * DAY, plantedAt: now + 10 * DAY, wateredUntil: now + 99 * DAY },
        { species: 'chamomile', progress: -3, updatedAt: now - HOUR, plantedAt: now - HOUR, wateredUntil: -50 },
        null,
        42,
        { species: 5 },
      ],
      unlockedSpecies: ['tulip', 'zzz', 5, null],
      ownedDecorations: ['bench', 'bogus'],
      placed: [
        { id: 'bench', x: 5, y: -2 },
        { id: 'bogus', x: 0.1, y: 0.1 },
        { id: 'bench', x: NaN, y: 0.4 },
      ],
      harvests: { chamomile: 3, zzz: 9, tulip: -1, lavender: NaN, peony: Infinity },
    } as unknown as GardenSave;
    const g = new GardenGame(now, bad);
    const s = g.toSave();
    expect(s.plots).toHaveLength(7);
    expect(s.plots[0]!.species).toBeNull(); // bad species -> empty plot
    expect(s.plots[4]!.species).toBeNull();
    expect(s.plots[5]!.species).toBeNull();
    expect(s.plots[6]!.species).toBeNull();
    for (const p of s.plots) {
      expect(Number.isFinite(p.progress) && p.progress >= 0 && p.progress <= 1).toBe(true);
      expect(Number.isFinite(p.updatedAt) && p.updatedAt <= now).toBe(true);
      expect(Number.isFinite(p.plantedAt) && p.plantedAt <= now).toBe(true);
      expect(Number.isFinite(p.wateredUntil) && p.wateredUntil <= now + WATER_DURATION).toBe(true);
    }
    expect(s.plots[2]!.progress).toBe(1);
    expect(s.plots[3]!.progress).toBe(0);
    expect(g.isUnlocked('tulip')).toBe(true);
    expect(g.isUnlocked('zzz')).toBe(false);
    expect(s.ownedDecorations).toEqual(['bench']);
    expect(s.placed.every((p) => p.id === 'bench' && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true);
    expect(s.harvests).toEqual({ chamomile: 3 });
    // and the game keeps working
    for (let i = 0; i < g.plotCount; i++) {
      const v = g.view(i, now + DAY);
      expect(Number.isFinite(v.progress)).toBe(true);
      expect(Number.isFinite(v.msToBloom)).toBe(true);
    }
    expect(() => g.tick(now + DAY)).not.toThrow();
  });

  it('save with fewer than STARTING_PLOTS plots is padded; more than MAX_PLOTS truncated', () => {
    const base = new GardenGame(T0).toSave();
    expect(new GardenGame(T0, { ...base, plots: [] }).plotCount).toBe(STARTING_PLOTS);
    expect(new GardenGame(T0, { ...base, plots: Array.from({ length: 20 }, () => emptyPlot(T0)) }).plotCount).toBe(MAX_PLOTS);
  });

  it('starter species are always unlocked even if missing from the save', () => {
    const base = new GardenGame(T0).toSave();
    const g = new GardenGame(T0, { ...base, unlockedSpecies: [] });
    expect(g.isUnlocked('chamomile')).toBe(true);
  });

  // BUG (medium): species validity is checked with `id in SPECIES_BY_ID`, which is true for inherited
  // Object.prototype keys ('constructor', 'toString', '__proto__', ...). A tampered save with such a "species"
  // yields growMinutes undefined => NaN progress. Fix: use Object.hasOwn(SPECIES_BY_ID, id) (or a Map).
  it.fails('save with a prototype-key species ("constructor") is treated as invalid', () => {
    const now = T0 + HOUR;
    const base = new GardenGame(T0).toSave();
    const g = new GardenGame(now, {
      ...base,
      plots: [{ species: 'constructor', progress: 0.2, updatedAt: T0, plantedAt: T0, wateredUntil: 0 }, ...base.plots.slice(1)],
      unlockedSpecies: ['toString'],
    });
    expect(g.isUnlocked('toString')).toBe(false);
    g.tick(now);
    const p = g.toSave().plots[0]!;
    expect(p.species).toBeNull();
    expect(Number.isFinite(p.progress)).toBe(true);
  });

  // BUG (medium): the constructor dereferences save.plots / unlockedSpecies / ownedDecorations / placed
  // unguarded; SaveStore only guarantees "is an object", so a partial save record crashes at startup.
  it.fails('constructor tolerates a save record with missing arrays', () => {
    expect(() => new GardenGame(T0, {} as never)).not.toThrow();
  });
});
