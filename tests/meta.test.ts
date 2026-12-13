import { DAY } from '../src/engine/core/time';
import {
  AMBIENCE_IDS,
  SLEEP_TIMER_OPTIONS,
  defaultSettings,
  sanitizeSettings,
} from '../src/engine/meta/settings';
import {
  DAILY_REWARD,
  GAME_IDS,
  MILESTONES,
  THEMES,
  Wallet,
  checkMilestones,
  dailySeed,
  defaultProgress,
  isDailyDone,
  markDailyDone,
  recordVisit,
  sanitizeProgress,
  type MilestoneContext,
  type Progress,
} from '../src/engine/meta/progress';

/** Local-noon timestamp for a calendar day, immune to the machine time zone. */
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0).getTime();

describe('sanitizeSettings', () => {
  it('garbage -> defaults (fresh object each time)', () => {
    for (const bad of [null, undefined, 5, 'x', [], true]) {
      expect(sanitizeSettings(bad)).toEqual(defaultSettings());
    }
    expect(sanitizeSettings({})).toEqual(defaultSettings());
    expect(sanitizeSettings(null)).not.toBe(sanitizeSettings(null));
  });

  it('valid values pass through; round trip is stable', () => {
    const s = defaultSettings();
    s.volume = { master: 0.1, music: 0, sfx: 1, ambience: 0.33 };
    s.muted = true;
    s.haptics = 'soft';
    s.colorScheme = 'dark';
    s.theme = 'moss';
    s.sleepTimer = 45;
    s.ambienceMix.rain = 1;
    s.zenMode = true;
    expect(sanitizeSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('clamps volumes and ambience levels to 0..1; rejects NaN/Infinity/strings', () => {
    const s = sanitizeSettings({
      volume: { master: 7, music: -3, sfx: NaN, ambience: '0.5' },
      ambienceMix: { rain: 99, birds: -1, wind: Infinity, waves: 'x', stream: 0.4 },
    });
    expect(s.volume).toEqual({ master: 1, music: 0, sfx: defaultSettings().volume.sfx, ambience: defaultSettings().volume.ambience });
    expect(s.ambienceMix.rain).toBe(1);
    expect(s.ambienceMix.birds).toBe(0);
    expect(s.ambienceMix.wind).toBe(defaultSettings().ambienceMix.wind);
    expect(s.ambienceMix.waves).toBe(defaultSettings().ambienceMix.waves);
    expect(s.ambienceMix.stream).toBe(0.4);
    expect(Object.keys(s.ambienceMix).sort()).toEqual([...AMBIENCE_IDS].sort());
  });

  it('enums, booleans, sleepTimer and theme are validated', () => {
    const d = defaultSettings();
    const s = sanitizeSettings({
      haptics: 'loud',
      colorScheme: 'neon',
      theme: 'x'.repeat(40),
      sleepTimer: 17,
      muted: 'yes',
      zenMode: 1,
      leftHanded: null,
      keepAwake: false,
      bloomReminders: true,
    });
    expect(s.haptics).toBe(d.haptics);
    expect(s.colorScheme).toBe(d.colorScheme);
    expect(s.theme).toBe(d.theme);
    expect(s.sleepTimer).toBe(0);
    expect(s.muted).toBe(false);
    expect(s.zenMode).toBe(false);
    expect(s.leftHanded).toBe(false);
    expect(s.keepAwake).toBe(false);
    expect(s.bloomReminders).toBe(true);
    for (const opt of SLEEP_TIMER_OPTIONS) expect(sanitizeSettings({ sleepTimer: opt }).sleepTimer).toBe(opt);
    expect(sanitizeSettings({ theme: 5 }).theme).toBe(d.theme);
  });

  it('ignores unknown keys and prototype pollution attempts', () => {
    const s = sanitizeSettings(JSON.parse('{"__proto__":{"polluted":1},"extra":1,"volume":{"__proto__":{"master":0}}}'));
    expect(s).toEqual(defaultSettings());
    expect((s as unknown as Record<string, unknown>)['extra']).toBeUndefined();
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});

describe('sanitizeProgress', () => {
  it('garbage -> defaults', () => {
    for (const bad of [null, undefined, 3, 'x', []]) expect(sanitizeProgress(bad)).toEqual(defaultProgress());
  });

  it('round trip', () => {
    const p = defaultProgress();
    p.petals = 50;
    p.lifetimePetals = 120;
    p.daysPlayed = 3;
    p.lastDay = '2026-02-02';
    p.firstDay = '2026-01-01';
    p.dailies['2026-02-02'] = ['tidepools'];
    p.milestones = ['first-pour'];
    p.themes = ['tide', 'moss'];
    p.levels = { tidepools: 5, lanterns: 3, starlight: 2, tiles: 4 };
    p.stats.tidepools.completions = 4;
    expect(sanitizeProgress(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('cleans numbers, days, lists; keeps lifetime >= petals; always has tide theme', () => {
    const p = sanitizeProgress({
      petals: -5.7,
      lifetimePetals: 'x',
      daysPlayed: 3.9,
      lastDay: '2026-1-1',
      firstDay: 5,
      dailies: { '2026-01-01': ['tidepools', 'bogus', 'tidepools', 5], 'bad': ['meadow'] },
      milestones: ['a', 5, 'a', 'x'.repeat(100)],
      themes: ['moss'],
      levels: { tidepools: 0, lanterns: -3 },
      stats: { tidepools: { completions: 4.8, timeMs: -1, sessions: NaN }, meadow: 'x' },
      sandObjects: 'no',
    });
    expect(p.petals).toBe(0);
    expect(p.lifetimePetals).toBe(0);
    expect(p.daysPlayed).toBe(3);
    expect(p.lastDay).toBeNull();
    expect(p.firstDay).toBeNull();
    expect(p.dailies).toEqual({ '2026-01-01': ['tidepools'] });
    expect(p.milestones).toEqual(['a']);
    expect(p.themes).toEqual(['tide', 'moss']);
    expect(p.levels).toEqual({ tidepools: 1, lanterns: 1, starlight: 1, tiles: 1 });
    expect(p.stats.tidepools.completions).toBe(4);
    expect(p.stats.tidepools.timeMs).toBe(0);
    expect(p.stats.meadow.completions).toBe(0);
    expect(p.sandObjects).toEqual([]);
    expect(Object.keys(p.stats).sort()).toEqual([...GAME_IDS].sort());
    expect(sanitizeProgress({ petals: 100, lifetimePetals: 10 }).lifetimePetals).toBe(100);
  });
});

describe('Wallet', () => {
  it('earn / spend / canAfford', () => {
    const p = defaultProgress();
    const w = new Wallet(p);
    expect(w.earn(10.9)).toBe(10);
    expect(w.balance).toBe(10);
    expect(p.lifetimePetals).toBe(10);
    expect(w.earn(-5)).toBe(0);
    expect(w.balance).toBe(10);
    expect(w.canAfford(10)).toBe(true);
    expect(w.canAfford(11)).toBe(false);
    expect(w.canAfford(0)).toBe(true);
    expect(w.canAfford(-1)).toBe(false);
    expect(w.canAfford(NaN)).toBe(false);
    expect(w.canAfford(Infinity)).toBe(false);
  });

  it('spend is atomic: failure changes nothing, success deducts exactly', () => {
    const p = defaultProgress();
    p.petals = 30;
    p.lifetimePetals = 30;
    const w = new Wallet(p);
    expect(w.spend(31)).toBe(false);
    expect(w.balance).toBe(30);
    expect(w.spend(NaN)).toBe(false);
    expect(w.spend(-5)).toBe(false);
    expect(w.spend(Infinity)).toBe(false);
    expect(w.balance).toBe(30);
    expect(w.spend(30)).toBe(true);
    expect(w.balance).toBe(0);
    expect(p.lifetimePetals).toBe(30); // spending never lowers lifetime
    expect(w.spend(1)).toBe(false);
    expect(w.spend(0)).toBe(true);
  });

  it('balance stays a non-negative integer through random operations', () => {
    const p = defaultProgress();
    const w = new Wallet(p);
    let x = 12345;
    const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 2000; i++) {
      if (rnd() < 0.5) w.earn(Math.floor(rnd() * 50));
      else w.spend(Math.floor(rnd() * 60));
      expect(Number.isInteger(w.balance) && w.balance >= 0).toBe(true);
    }
  });

  // Fixed bug (medium): earn(NaN) => Math.max(0, NaN) is NaN, so the balance becomes NaN permanently (and Infinity
  // gives an infinite balance). Fix: `const n = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0`.
  it('earn ignores NaN and Infinity', () => {
    const p = defaultProgress();
    const w = new Wallet(p);
    w.earn(NaN);
    expect(w.balance).toBe(0);
    w.earn(Infinity);
    expect(Number.isFinite(w.balance)).toBe(true);
  });

  // Fixed bug (low): fractional costs are checked against the full value but deducted floored (0.5 is free).
  it('spend of a fractional cost deducts at least what was checked', () => {
    const p = defaultProgress();
    p.petals = 5;
    const w = new Wallet(p);
    expect(w.spend(0.5)).toBe(true);
    expect(w.balance).toBeLessThan(5);
  });
});

describe('recordVisit', () => {
  it('counts distinct days only', () => {
    const p = defaultProgress();
    expect(recordVisit(p, day(2026, 3, 1))).toBe(true);
    expect(p).toMatchObject({ daysPlayed: 1, lastDay: '2026-03-01', firstDay: '2026-03-01' });
    expect(recordVisit(p, day(2026, 3, 1) + 3600_000)).toBe(false);
    expect(recordVisit(p, day(2026, 3, 1))).toBe(false);
    expect(p.daysPlayed).toBe(1);
    expect(recordVisit(p, day(2026, 3, 2))).toBe(true);
    expect(recordVisit(p, day(2026, 3, 10))).toBe(true); // skipping days costs nothing
    expect(p.daysPlayed).toBe(3);
    expect(p.firstDay).toBe('2026-03-01');
    expect(p.lastDay).toBe('2026-03-10');
  });

  // Fixed bug (low): only lastDay is compared, so a clock/timezone change that revisits an earlier day counts it again
  // (days: D1, D2, D1 => daysPlayed 3). Fix: also ignore days <= lastDay (string compare), or keep a visited set.
  it('revisiting an earlier day (clock moved back) does not add a day', () => {
    const p = defaultProgress();
    recordVisit(p, day(2026, 3, 1));
    recordVisit(p, day(2026, 3, 2));
    recordVisit(p, day(2026, 3, 1));
    expect(p.daysPlayed).toBe(2);
  });
});

describe('dailies', () => {
  it('seed is stable per game/day and differs across games and days', () => {
    const t = day(2026, 5, 5);
    expect(dailySeed('tidepools', t)).toBe(dailySeed('tidepools', t + 1000));
    expect(dailySeed('tidepools', t)).not.toBe(dailySeed('lanterns', t));
    expect(dailySeed('tidepools', t)).not.toBe(dailySeed('tidepools', t + DAY));
  });

  it('markDailyDone pays once per game per day', () => {
    const p = defaultProgress();
    const t = day(2026, 5, 5);
    expect(isDailyDone(p, 'tidepools', t)).toBe(false);
    expect(markDailyDone(p, 'tidepools', t)).toBe(true);
    expect(isDailyDone(p, 'tidepools', t)).toBe(true);
    expect(markDailyDone(p, 'tidepools', t)).toBe(false);
    expect(markDailyDone(p, 'lanterns', t)).toBe(true);
    expect(isDailyDone(p, 'meadow', t)).toBe(false);
    expect(isDailyDone(p, 'tidepools', t + DAY)).toBe(false);
    expect(markDailyDone(p, 'tidepools', t + DAY)).toBe(true);
    expect(DAILY_REWARD).toBeGreaterThan(0);
  });

  it('prunes to the most recent 90 days', () => {
    const p = defaultProgress();
    const start = day(2026, 1, 1);
    for (let i = 0; i < 120; i++) markDailyDone(p, 'tidepools', start + i * DAY);
    const keys = Object.keys(p.dailies).sort();
    expect(keys).toHaveLength(90);
    expect(keys[0]).toBe(new Date(start + 30 * DAY).toLocaleDateString('en-CA'));
    expect(isDailyDone(p, 'tidepools', start)).toBe(false);
    expect(isDailyDone(p, 'tidepools', start + 119 * DAY)).toBe(true);
    expect(isDailyDone(p, 'tidepools', start + 30 * DAY)).toBe(true);
  });

  // Fixed bug (low): pruning runs after inserting; marking a day older than all 90 kept days returns true
  // but immediately deletes it, so isDailyDone stays false and the reward can be claimed repeatedly.
  it('marking a very old day (clock rolled back >90 days) is not claimable twice', () => {
    const p = defaultProgress();
    const start = day(2026, 6, 1);
    for (let i = 0; i < 90; i++) markDailyDone(p, 'tidepools', start + i * DAY);
    const old = start - 200 * DAY;
    const first = markDailyDone(p, 'tidepools', old);
    const second = markDailyDone(p, 'tidepools', old);
    expect(first && second).toBe(false);
  });
});

describe('themes and milestones', () => {
  it('theme catalogue', () => {
    expect(THEMES[0]!.id).toBe('tide');
    expect(THEMES[0]!.cost).toBe(0);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
  });

  const ctx = (o: Partial<MilestoneContext> = {}): MilestoneContext => ({ meadowDiscovered: 0, gardenSpeciesBloomed: 0, galleryCount: 0, ...o });

  it('ids are unique and rewards positive', () => {
    expect(new Set(MILESTONES.map((m) => m.id)).size).toBe(MILESTONES.length);
    for (const m of MILESTONES) expect(m.reward).toBeGreaterThan(0);
  });

  it('nothing unlocked on a fresh profile', () => {
    const p = defaultProgress();
    expect(checkMilestones(p, ctx(), new Wallet(p))).toEqual([]);
    expect(p.petals).toBe(0);
  });

  it('pays each milestone exactly once', () => {
    const p = defaultProgress();
    const w = new Wallet(p);
    p.stats.tidepools.completions = 1;
    const first = checkMilestones(p, ctx(), w);
    expect(first.map((m) => m.id)).toEqual(['first-pour']);
    expect(p.petals).toBe(10);
    expect(p.milestones).toEqual(['first-pour']);
    expect(checkMilestones(p, ctx(), w)).toEqual([]);
    expect(p.petals).toBe(10);
    expect(p.lifetimePetals).toBe(10);
  });

  it('multiple at once; context-driven ones; daily-10 and days-7', () => {
    const p = defaultProgress();
    const w = new Wallet(p);
    p.stats.tidepools.completions = 30;
    p.stats.garden.completions = 1;
    p.daysPlayed = 8;
    for (let i = 0; i < 10; i++) p.dailies[`2026-01-${String(i + 1).padStart(2, '0')}`] = ['tidepools'];
    const got = checkMilestones(p, ctx({ meadowDiscovered: 4, galleryCount: 1, gardenSpeciesBloomed: 5 }), w).map((m) => m.id);
    for (const id of ['first-pour', 'tide-25', 'first-bloom', 'days-7', 'daily-10', 'meadow-daisy', 'first-garden', 'garden-5']) expect(got).toContain(id);
    expect(got).not.toContain('tide-100');
    expect(got).not.toContain('meadow-lotus');
    expect(got).not.toContain('days-30');
    const expected = got.reduce((n, id) => n + MILESTONES.find((m) => m.id === id)!.reward, 0);
    expect(p.petals).toBe(expected);
    expect(checkMilestones(p, ctx({ meadowDiscovered: 4, galleryCount: 1, gardenSpeciesBloomed: 5 }), w)).toEqual([]);
  });

  it('time-based milestones use timeMs thresholds', () => {
    const p = defaultProgress();
    p.stats.breathe.timeMs = 3_599_999;
    p.stats.soundscape.timeMs = 3_600_000;
    const got = checkMilestones(p, ctx(), new Wallet(p)).map((m) => m.id);
    expect(got).toContain('listen-hour');
    expect(got).not.toContain('breathe-hour');
  });

  it('milestones already in the save are never repaid', () => {
    const p: Progress = sanitizeProgress({ milestones: ['first-pour'], stats: { tidepools: { completions: 5 } } });
    expect(checkMilestones(p, ctx(), new Wallet(p)).map((m) => m.id)).not.toContain('first-pour');
  });
});
