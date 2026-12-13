import { DAY, HOUR, MINUTE } from '../src/engine/core/time';
import {
  FEED_BOOST,
  FEED_COOLDOWN,
  FEED_DURATION,
  KOI_BY_ID,
  KOI_DISCOVERIES,
  KOI_LEGEND_AT,
  KOI_MAX_POND,
  KOI_NAME_MAX,
  KOI_STAGES,
  KOI_STAGE_AT,
  KOI_STARTING_POND,
  KOI_VARIETIES,
  KoiGame,
  LILY_DECOR,
  MAX_PLACED_DECOR,
  RIPPLE_CAP,
  RIPPLE_PETALS_PER_FISH_HOUR,
  adoptCost,
  koiGrowthBetween,
  koiMsToGrowth,
  koiStageIndex,
  koiStagePetals,
  koiStageProgress,
  pondCost,
  sanitizeKoiName,
  type KoiEvent,
} from '../src/engine/games/koi/koi';

const T0 = Date.UTC(2026, 0, 1, 9, 0, 0);
const stagePetals = (ev: KoiEvent[]) => ev.reduce((n, e) => n + (e.type === 'stage' ? e.petals : 0), 0);
const ofType = <T extends KoiEvent['type']>(ev: KoiEvent[], t: T) => ev.filter((e): e is Extract<KoiEvent, { type: T }> => e.type === t);

function pondWith(n: number, seed = 'pond', now = T0): KoiGame {
  const g = new KoiGame(now, seed);
  while (g.pondCapacity < n) g.expandPond(now);
  for (let i = 0; i < n; i++) g.adopt(now);
  return g;
}

describe('catalogues', () => {
  it('has ~12 unique varieties, 8 decor, discoveries for every variety and legend', () => {
    expect(KOI_VARIETIES.length).toBe(12);
    expect(new Set(KOI_VARIETIES.map((v) => v.id)).size).toBe(12);
    expect(LILY_DECOR.length).toBe(8);
    expect(KOI_DISCOVERIES.length).toBe(24);
    expect(KOI_DISCOVERIES.map((d) => d.id)).toContain('moonscale:legend');
    expect(KOI_BY_ID['__proto__']).toBeUndefined();
    expect(KOI_BY_ID['constructor']).toBeUndefined();
  });

  it('pondCost grows like plotCost and is Infinity at max', () => {
    expect(pondCost(3)).toBe(80);
    expect(pondCost(4)).toBe(320);
    for (let c = 3; c < KOI_MAX_POND - 1; c++) expect(pondCost(c + 1)).toBeGreaterThan(pondCost(c));
    expect(pondCost(KOI_MAX_POND)).toBe(Infinity);
  });

  it('adoptCost: first is free, then gentle and capped', () => {
    expect(adoptCost(0)).toBe(0);
    expect(adoptCost(1)).toBe(30);
    expect(adoptCost(100)).toBe(200);
  });

  it('stage petals scale with stage and rarity', () => {
    expect(koiStagePetals('kohaku', 0)).toBe(0);
    expect(koiStagePetals('kohaku', 4)).toBe(40);
    expect(koiStagePetals('moonscale', 4)).toBe(80);
    expect(koiStagePetals('nope', 2)).toBe(10);
  });
});

describe('growth math', () => {
  it('unboosted growth is linear real time', () => {
    expect(koiGrowthBetween(0, HOUR, 0)).toBe(HOUR);
    expect(koiGrowthBetween(5, 5, 0)).toBe(0);
    expect(koiGrowthBetween(10, 5, 0)).toBe(0);
    expect(koiGrowthBetween(0, NaN, 0)).toBe(0);
  });

  it('boost doubles only inside the window', () => {
    expect(koiGrowthBetween(0, HOUR, HOUR)).toBe(FEED_BOOST * HOUR);
    expect(koiGrowthBetween(0, 3 * HOUR, HOUR)).toBe(4 * HOUR);
    expect(koiGrowthBetween(2 * HOUR, 3 * HOUR, HOUR)).toBe(HOUR);
  });

  it('stage thresholds 6h, +12h, +24h, +48h', () => {
    expect(KOI_STAGE_AT).toEqual([0, 6 * HOUR, 18 * HOUR, 42 * HOUR, 90 * HOUR]);
    expect(koiStageIndex(0)).toBe(0);
    expect(koiStageIndex(6 * HOUR - 1)).toBe(0);
    expect(koiStageIndex(6 * HOUR)).toBe(1);
    expect(koiStageIndex(KOI_LEGEND_AT)).toBe(4);
    expect(koiStageProgress(3 * HOUR)).toBeCloseTo(0.5);
    expect(koiStageProgress(12 * HOUR)).toBeCloseTo(0.5);
    expect(koiStageProgress(KOI_LEGEND_AT)).toBe(1);
  });

  it('msToGrowth accounts for the boost window', () => {
    expect(koiMsToGrowth(0, 6 * HOUR, 0, 0)).toBe(6 * HOUR);
    expect(koiMsToGrowth(0, 6 * HOUR, 0, HOUR)).toBe(5 * HOUR);
    expect(koiMsToGrowth(0, HOUR, 0, HOUR)).toBe(HOUR / 2);
    expect(koiMsToGrowth(10, 5, 0, 0)).toBe(0);
  });
});

describe('names', () => {
  it('sanitizes', () => {
    expect(sanitizeKoiName('  Bubbles  ')).toBe('Bubbles');
    expect(sanitizeKoiName('a\u0000b\u0007c\nd\u202Ee\u200Bf')).toBe('abcdef');
    expect(sanitizeKoiName('x'.repeat(50))).toHaveLength(KOI_NAME_MAX);
    expect(sanitizeKoiName('a    b')).toBe('a b');
    expect(sanitizeKoiName(42)).toBe('');
    expect(sanitizeKoiName('\u0001\u0002')).toBe('');
    // Never splits a surrogate pair.
    const fishy = sanitizeKoiName('\u{1F41F}'.repeat(20));
    expect(Array.from(fishy)).toHaveLength(KOI_NAME_MAX);
    expect(fishy).toBe('\u{1F41F}'.repeat(KOI_NAME_MAX));
  });

  it('rename event; empty resets to variety name; unknown fish invalid', () => {
    const g = pondWith(1);
    const f = g.fish[0]!;
    expect(g.rename(f.id, '  Sunny\u0000 ')).toEqual([{ type: 'rename', fish: f.id, name: 'Sunny' }]);
    expect(g.fish[0]!.name).toBe('Sunny');
    expect(g.rename(f.id, '   ')[0]).toMatchObject({ name: KOI_BY_ID[f.variety]!.name });
    expect(g.rename(999, 'x')[0]!.type).toBe('invalid');
  });
});

describe('adoption', () => {
  it('first adoption is free, pond caps at capacity', () => {
    const g = new KoiGame(T0, 'adopt');
    expect(g.pondCapacity).toBe(KOI_STARTING_POND);
    const first = g.adopt(T0);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ type: 'adopt', cost: 0, firstOfVariety: true });
    expect(g.nextAdoptCost()).toBe(30);
    expect(g.adopt(T0)[0]).toMatchObject({ cost: 30 });
    g.adopt(T0);
    expect(g.adopt(T0)).toEqual([{ type: 'invalid', reason: 'pond is full' }]);
    expect(g.fish).toHaveLength(3);
  });

  it('never duplicates a variety until all 12 have been owned', () => {
    for (let s = 0; s < 60; s++) {
      const g = new KoiGame(T0, `dupe-${s}`);
      while (g.pondCapacity < KOI_MAX_POND) g.expandPond(T0);
      const got: string[] = [];
      for (let i = 0; i < 12; i++) {
        if (g.fish.length >= g.pondCapacity) g.release(g.fish[0]!.id, T0);
        const e = ofType(g.adopt(T0), 'adopt')[0]!;
        expect(e.firstOfVariety).toBe(true);
        got.push(e.variety);
      }
      expect(new Set(got).size).toBe(12);
      expect(g.discoveries).toHaveLength(12);
      // All owned once: repeats are allowed now, but never one already in the pond.
      expect(g.fish).toHaveLength(KOI_MAX_POND);
      expect(g.adopt(T0)).toEqual([{ type: 'invalid', reason: 'pond is full' }]);
      g.release(g.fish[0]!.id, T0);
      const e = ofType(g.adopt(T0), 'adopt')[0]!;
      expect(e.firstOfVariety).toBe(false);
      expect(g.fish.slice(0, -1).map((f) => f.variety)).not.toContain(e.variety);
    }
  });

  it('rarity weights show up statistically in first picks', () => {
    const counts: Record<string, number> = {};
    for (let s = 0; s < 3000; s++) {
      const v = ofType(new KoiGame(T0, `w${s}`).adopt(T0), 'adopt')[0]!.variety;
      counts[v] = (counts[v] ?? 0) + 1;
    }
    // weights: common 10 (x4), uncommon 6 (x4), rare 3 (x3), mythic 1 => total 74
    expect((counts['kohaku'] ?? 0) / 3000).toBeGreaterThan(0.1);
    expect((counts['moonscale'] ?? 0) / 3000).toBeLessThan(0.03);
    expect((counts['moonscale'] ?? 0)).toBeGreaterThan(0);
  });

  it('is deterministic by seed, including swim seeds', () => {
    const run = (seed: string) => {
      const g = pondWith(3, seed);
      return g.fish.map((f) => `${f.variety}:${f.swimSeed}`).join('|');
    };
    expect(run('a')).toBe(run('a'));
    expect(run('a')).not.toBe(run('b'));
    const g = pondWith(3, 'swim');
    for (const f of g.fish) expect(Number.isInteger(f.swimSeed) && f.swimSeed >= 0 && f.swimSeed <= 0xffffffff).toBe(true);
    expect(new Set(g.fish.map((f) => f.swimSeed)).size).toBe(3);
  });

  it('adoption continues the rng after a save round trip', () => {
    const a = pondWith(1, 'rt');
    const b = KoiGame.fromSave(JSON.parse(JSON.stringify(a.toSave())), T0);
    a.adopt(T0);
    b.adopt(T0);
    expect(b.toSave()).toEqual(a.toSave());
  });
});

describe('real-time growth', () => {
  it('reaches each stage at 6h, 18h, 42h, 90h and drops petals once each', () => {
    const g = pondWith(1, 'stages');
    const id = g.fish[0]!.id;
    const variety = g.fish[0]!.variety;
    expect(g.tick(T0 + 6 * HOUR - 1)).toEqual([]);
    const e1 = g.tick(T0 + 6 * HOUR);
    expect(e1).toEqual([{ type: 'stage', fish: id, variety, stage: 'young', petals: koiStagePetals(variety, 1), discovery: null }]);
    expect(g.tick(T0 + 6 * HOUR)).toEqual([]);
    expect(ofType(g.tick(T0 + 18 * HOUR), 'stage')[0]!.stage).toBe('grown');
    expect(ofType(g.tick(T0 + 42 * HOUR), 'stage')[0]!.stage).toBe('elder');
    const legend = ofType(g.tick(T0 + 90 * HOUR), 'stage');
    expect(legend[0]).toMatchObject({ stage: 'legend', discovery: `${variety}:legend` });
    expect(g.discoveries).toContain(`${variety}:legend`);
    expect(g.tick(T0 + 400 * DAY)).toEqual([]);
    expect(g.view(T0 + 400 * DAY).fish[0]).toMatchObject({ stage: 'legend', progress: 1, msToNextStage: 0 });
  });

  it('offline catch-up across many stages emits every stage once with the same total petals', () => {
    const a = pondWith(3, 'offline');
    const b = KoiGame.fromSave(a.toSave(), T0);
    const big = a.tick(T0 + 30 * DAY);
    expect(ofType(big, 'stage')).toHaveLength(12);
    let small = 0;
    for (let t = T0; t <= T0 + 30 * DAY; t += 17 * MINUTE) small += stagePetals(b.tick(t));
    small += stagePetals(b.tick(T0 + 30 * DAY));
    expect(stagePetals(big)).toBe(small);
    // Second legend of the same variety would not be a discovery; here varieties are unique.
    expect(ofType(big, 'stage').filter((e) => e.discovery)).toHaveLength(3);
  });

  it('chunked ticking equals one big tick (offline integrates across boost windows)', () => {
    const mk = () => {
      const g = pondWith(2, 'chunks');
      g.feed(g.fish[0]!.id, T0 + 2 * HOUR);
      return g;
    };
    const a = mk();
    const b = mk();
    a.tick(T0 + 20 * HOUR);
    for (let t = T0 + 2 * HOUR; t <= T0 + 20 * HOUR; t += 7 * MINUTE) b.tick(t);
    b.tick(T0 + 20 * HOUR);
    a.fish.forEach((f, i) => expect(b.fish[i]!.growth).toBeCloseTo(f.growth, 3));
    // fed fish gained exactly one extra hour
    expect(a.fish[0]!.growth - a.fish[1]!.growth).toBeCloseTo(FEED_DURATION, 3);
  });

  it('feeding gives 2x growth for 1h, has a gentle cooldown, is free and optional', () => {
    const g = pondWith(2, 'feed');
    const [f, other] = [g.fish[0]!.id, g.fish[1]!.id];
    const ev = g.feed(f, T0 + HOUR);
    expect(ev).toEqual([{ type: 'feed', fish: f, until: T0 + 2 * HOUR, nextFeedAt: T0 + HOUR + FEED_COOLDOWN }]);
    const v = g.view(T0 + 90 * MINUTE).fish;
    expect(v[0]!.boosted).toBe(true);
    expect(v[1]!.boosted).toBe(false);
    expect(v[0]!.canFeed).toBe(false);
    expect(v[0]!.msToFeed).toBe(FEED_COOLDOWN - 30 * MINUTE);
    expect(g.feed(f, T0 + 2 * HOUR)).toEqual([{ type: 'invalid', reason: 'resting' }]);
    expect(g.feed(f, T0 + HOUR + FEED_COOLDOWN)[0]!.type).toBe('feed');
    expect(g.feed(999, T0)).toEqual([{ type: 'invalid', reason: 'no such koi' }]);
    // the unfed fish loses nothing
    expect(g.view(T0 + 6 * HOUR).fish[1]!.stage).toBe('young');
    expect(other).toBeGreaterThan(0);
  });

  it('feeding reaches young sooner and view predicts it exactly', () => {
    const g = pondWith(1, 'predict');
    const id = g.fish[0]!.id;
    g.feed(id, T0);
    const v = g.view(T0).fish[0]!;
    expect(v.msToNextStage).toBe(5 * HOUR);
    expect(g.nextEventAt(T0)).toBe(T0 + 5 * HOUR);
    expect(g.tick(T0 + 5 * HOUR - 1)).toEqual([]);
    expect(ofType(g.tick(T0 + 5 * HOUR), 'stage')).toHaveLength(1);
  });

  it('feedAll feeds those not resting', () => {
    const g = pondWith(3, 'all');
    expect(ofType(g.feedAll(T0), 'feed')).toHaveLength(3);
    expect(g.feedAll(T0 + MINUTE)).toEqual([{ type: 'invalid', reason: 'everyone is resting' }]);
  });

  it('actions that tick return pending stage events first', () => {
    const g = pondWith(1, 'pending');
    const id = g.fish[0]!.id;
    const ev = g.feed(id, T0 + 7 * HOUR);
    expect(ev.map((e) => e.type)).toEqual(['stage', 'feed']);
  });

  it('view does not mutate', () => {
    const g = pondWith(2, 'pure');
    const before = JSON.stringify(g.toSave());
    g.view(T0 + 10 * DAY);
    g.nextEventAt(T0 + DAY);
    expect(JSON.stringify(g.toSave())).toBe(before);
  });

  it('view reports stage, progress, boosted and ms to next stage', () => {
    const g = pondWith(1, 'view');
    const v = g.view(T0 + 3 * HOUR);
    expect(v.capacity).toBe(3);
    expect(v.paused).toBe(false);
    expect(v.fish[0]).toMatchObject({ stage: 'fry', stageIndex: 0, boosted: false, canFeed: true, msToFeed: 0, msToNextStage: 3 * HOUR });
    expect(v.fish[0]!.progress).toBeCloseTo(0.5);
  });

  it('nextEventAt is null with no fish or only legends', () => {
    const g = new KoiGame(T0, 'n');
    expect(g.nextEventAt(T0)).toBeNull();
    g.adopt(T0);
    g.tick(T0 + 100 * HOUR);
    expect(g.nextEventAt(T0 + 100 * HOUR)).toBeNull();
  });
});

describe('clock rewind', () => {
  it('grants no growth or petals for rewound time, then resumes from the high-water mark', () => {
    const g = pondWith(2, 'rewind');
    g.tick(T0 + 5 * HOUR);
    const save = JSON.stringify(g.toSave());
    expect(g.tick(T0 - 10 * DAY)).toEqual([]);
    expect(JSON.stringify(g.toSave())).toBe(save);
    expect(g.view(T0).paused).toBe(true);
    expect(g.view(T0).fish[0]!.progress).toBeCloseTo(5 / 6);
    expect(g.collectRipples(T0 - DAY).at(-1)).toMatchObject({ type: 'ripples', petals: 10 });
    // going back to "now" again must not re-grant the same 5 hours
    expect(g.tick(T0 + 5 * HOUR)).toEqual([]);
    expect(g.collectRipples(T0 + 5 * HOUR).at(-1)!.type).toBe('invalid');
    expect(ofType(g.tick(T0 + 6 * HOUR), 'stage')).toHaveLength(2);
  });

  it('feeding during a rewind uses the pond clock and cannot stack boosts', () => {
    const g = pondWith(1, 'rwfeed');
    g.tick(T0 + 10 * HOUR);
    const id = g.fish[0]!.id;
    expect(g.feed(id, T0)[0]).toMatchObject({ type: 'feed', until: T0 + 11 * HOUR });
    expect(g.feed(id, T0 - DAY)[0]!.type).toBe('invalid');
    expect(g.lastTick).toBe(T0 + 10 * HOUR);
  });

  it('a save from the future keeps its clock (paused) rather than granting time', () => {
    const g = pondWith(1, 'future', T0 + DAY);
    const back = KoiGame.fromSave(g.toSave(), T0);
    expect(back.lastTick).toBe(T0 + DAY);
    expect(back.view(T0).paused).toBe(true);
    expect(back.tick(T0)).toEqual([]);
  });

  it('non-finite now is ignored', () => {
    const g = pondWith(1, 'nan');
    expect(g.tick(NaN)).toEqual([]);
    expect(g.tick(Infinity)).toEqual([]);
    expect(g.lastTick).toBe(T0);
    expect(g.view(NaN).paused).toBe(false);
  });
});

describe('ripples', () => {
  it('accrue per fish per hour, fractional remainder kept', () => {
    const g = pondWith(3, 'rip');
    expect(g.collectRipples(T0)).toEqual([{ type: 'invalid', reason: 'no ripples yet' }]);
    expect(g.view(T0 + 90 * MINUTE).ripples).toBe(4);
    expect(g.collectRipples(T0 + 90 * MINUTE)).toEqual([{ type: 'ripples', petals: 4 }]);
    // 0.5 left over + 0.5 more after 10 minutes
    expect(g.collectRipples(T0 + 100 * MINUTE)).toEqual([{ type: 'ripples', petals: 1 }]);
  });

  it('cap at 12h of accrual; long absence is fine, not exploitable', () => {
    const g = pondWith(2, 'cap');
    const ev = g.collectRipples(T0 + 30 * DAY);
    expect(ofType(ev, 'ripples')[0]!.petals).toBe(2 * RIPPLE_PETALS_PER_FISH_HOUR * (RIPPLE_CAP / HOUR));
    // many tiny ticks reach the same cap
    const h = pondWith(2, 'cap');
    for (let t = T0; t < T0 + 2 * DAY; t += 13 * MINUTE) h.tick(t);
    expect(ofType(h.collectRipples(T0 + 30 * DAY), 'ripples')[0]!.petals).toBe(24);
  });

  it('releasing a fish never takes away ripples already earned', () => {
    const g = pondWith(3, 'rel');
    g.tick(T0 + 12 * HOUR);
    g.release(g.fish[0]!.id, T0 + 12 * HOUR);
    g.release(g.fish[0]!.id, T0 + 12 * HOUR);
    expect(ofType(g.collectRipples(T0 + 13 * HOUR), 'ripples')[0]!.petals).toBe(36);
  });

  it('empty pond accrues nothing', () => {
    const g = new KoiGame(T0, 'empty');
    expect(g.collectRipples(T0 + DAY)).toEqual([{ type: 'invalid', reason: 'no ripples yet' }]);
  });
});

describe('pond and decor', () => {
  it('expands to 9 with the cost curve', () => {
    const g = new KoiGame(T0, 'grow');
    const costs: number[] = [];
    for (let c = KOI_STARTING_POND; c < KOI_MAX_POND; c++) {
      expect(g.nextPondCost()).toBe(pondCost(c));
      const e = ofType(g.expandPond(T0), 'pondExpanded')[0]!;
      expect(e.capacity).toBe(c + 1);
      costs.push(e.cost);
    }
    expect(costs).toEqual([80, 320, 720, 1280, 2000, 2880]);
    expect(g.expandPond(T0)[0]!.type).toBe('invalid');
    expect(g.pondCapacity).toBe(9);
  });

  it('buy, place (copies), move, remove, cap, clamp', () => {
    const g = new KoiGame(T0, 'decor');
    expect(g.placeDecor('lotus', 0.5, 0.5)[0]!.type).toBe('invalid');
    expect(g.buyDecor('lotus')).toEqual([{ type: 'decorBought', decor: 'lotus', cost: 90 }]);
    expect(g.buyDecor('lotus')[0]!.type).toBe('invalid');
    expect(g.buyDecor('__proto__')[0]!.type).toBe('invalid');
    expect(g.buyDecor('toString')[0]!.type).toBe('invalid');
    const p = g.placeDecor('lotus', 2, -1)[0]!;
    expect(p).toMatchObject({ type: 'decorPlaced', decor: 'lotus', x: 1, y: 0, moved: false });
    const uid = (p as { uid: number }).uid;
    expect(g.moveDecor(uid, NaN, 0.25)[0]).toMatchObject({ x: 0.5, y: 0.25, moved: true });
    expect(g.moveDecor(999, 0, 0)[0]!.type).toBe('invalid');
    for (let i = 1; i < MAX_PLACED_DECOR; i++) expect(g.placeDecor('lotus', 0.1, 0.1)[0]!.type).toBe('decorPlaced');
    expect(g.placeDecor('lotus', 0.1, 0.1)[0]!.type).toBe('invalid');
    expect(g.removeDecor(uid)).toEqual([{ type: 'decorRemoved', uid, decor: 'lotus' }]);
    expect(g.removeDecor(uid)[0]!.type).toBe('invalid');
    expect(g.placed).toHaveLength(MAX_PLACED_DECOR - 1);
  });
});

describe('release', () => {
  it('frees space, keeps discoveries', () => {
    const g = pondWith(3, 'free');
    const f = g.fish[1]!;
    expect(g.release(f.id, T0).at(-1)).toEqual({ type: 'release', fish: f.id, variety: f.variety, name: f.name });
    expect(g.fish).toHaveLength(2);
    expect(g.discoveries).toContain(f.variety);
    expect(g.release(f.id, T0)[0]!.type).toBe('invalid');
    expect(g.adopt(T0).at(-1)!.type).toBe('adopt');
  });
});

describe('save', () => {
  it('round-trips through JSON exactly', () => {
    const g = pondWith(4, 'save');
    g.feed(g.fish[0]!.id, T0 + HOUR);
    g.rename(g.fish[1]!.id, 'Mochi');
    g.buyDecor('reeds');
    g.placeDecor('reeds', 0.3, 0.7);
    g.tick(T0 + 50 * HOUR);
    const json = JSON.parse(JSON.stringify(g.toSave()));
    const back = KoiGame.fromSave(json, T0 + 50 * HOUR);
    expect(back.toSave()).toEqual(g.toSave());
    expect(back.discoveries).toEqual(g.discoveries);
    expect(back.view(T0 + 60 * HOUR)).toEqual(g.view(T0 + 60 * HOUR));
    // stages already announced are not paid again after loading
    expect(back.tick(T0 + 50 * HOUR)).toEqual([]);
  });

  const hostile: unknown[] = [
    null,
    undefined,
    42,
    'x',
    [],
    { clock: NaN, fish: 'nope', rng: { a: 1.5 } },
    { fish: [null, 1, 'a', { variety: '__proto__' }, { variety: 'constructor' }, { variety: 'kohaku', growth: 1e30, stage: 99, name: 7, id: -3 }] },
    { fish: Array.from({ length: 10_000 }, (_, i) => ({ variety: 'kohaku', id: 1 })), capacity: 1e9 },
    { placed: Array.from({ length: 10_000 }, () => ({ decor: 'lotus', x: 'a', y: Infinity, uid: 1 })), ownedDecor: ['lotus', '__proto__'] },
    JSON.parse('{"__proto__": {"polluted": true}, "seen": ["__proto__", "kohaku"], "legends": ["toString"]}'),
    { rippleBank: 1e12, fish: [{ variety: 'ogon' }] },
    { rng: { a: -1, b: 2 ** 40, c: 0, d: 0 }, nextId: 'x', adoptions: -5 },
  ];

  it.each(hostile.map((h, i) => [i, h]))('tolerates hostile save #%i', (_i, h) => {
    const g = KoiGame.fromSave(h, T0);
    expect(g.fish.length).toBeLessThanOrEqual(g.pondCapacity);
    expect(g.pondCapacity).toBeLessThanOrEqual(KOI_MAX_POND);
    expect(g.placed.length).toBeLessThanOrEqual(MAX_PLACED_DECOR);
    expect(new Set(g.fish.map((f) => f.id)).size).toBe(g.fish.length);
    expect(new Set(g.placed.map((p) => p.uid)).size).toBe(g.placed.length);
    for (const f of g.fish) {
      expect(f.growth).toBeGreaterThanOrEqual(0);
      expect(f.growth).toBeLessThanOrEqual(KOI_LEGEND_AT);
      expect(typeof f.name).toBe('string');
      expect(f.name.length).toBeGreaterThan(0);
    }
    for (const p of g.placed) expect(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1).toBe(true);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    for (const d of g.discoveries) expect(KOI_DISCOVERIES.some((x) => x.id === d)).toBe(true);
    // still fully playable
    g.tick(T0 + DAY);
    g.view(T0 + DAY);
    g.collectRipples(T0 + DAY);
    g.adopt(T0 + DAY);
    expect(() => JSON.stringify(g.toSave())).not.toThrow();
    const again = KoiGame.fromSave(JSON.parse(JSON.stringify(g.toSave())), T0 + DAY);
    expect(again.toSave()).toEqual(g.toSave());
  });

  it('a damaged stage field never re-pays or over-announces', () => {
    const g = pondWith(1, 'dmg');
    g.tick(T0 + 20 * HOUR);
    const s = g.toSave();
    const raw = { ...s, fish: [{ ...s.fish[0]!, stage: 4 }] };
    const back = KoiGame.fromSave(raw, T0 + 20 * HOUR);
    expect(back.fish[0]!.stage).toBe(2);
    expect(back.tick(T0 + 20 * HOUR)).toEqual([]);
    const missing = { ...s, fish: [{ ...s.fish[0]!, stage: undefined }] };
    expect(KoiGame.fromSave(missing, T0 + 20 * HOUR).tick(T0 + 20 * HOUR)).toEqual([]);
  });

  it('fedUntil in a save cannot exceed one boost window past the clock', () => {
    const g = pondWith(1, 'fed');
    const s = g.toSave();
    const back = KoiGame.fromSave({ ...s, fish: [{ ...s.fish[0]!, fedUntil: T0 + 100 * DAY }] }, T0);
    expect(back.fish[0]!.fedUntil).toBe(T0 + FEED_DURATION);
  });
});

describe('performance', () => {
  it('ticks and views a full pond quickly', () => {
    const g = pondWith(9, 'perf');
    const start = performance.now();
    for (let i = 0; i < 20_000; i++) {
      g.tick(T0 + i * MINUTE);
      g.view(T0 + i * MINUTE);
    }
    expect(performance.now() - start).toBeLessThan(1000);
    expect(KOI_STAGES).toHaveLength(5);
  });
});
