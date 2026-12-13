/**
 * Koi Pond: a calm idle pond, sibling to Pocket Garden. Koi grow in real
 * time, even while the app is closed, through five stages from fry to legend.
 * Feeding is optional and free: it doubles growth for a while and has a
 * gentle per-fish rest afterwards. Nothing dies, gets hungry or decays; a
 * pond left alone for a month is simply full of legends when you return.
 *
 * Time model: `now` is always passed in. The game keeps a high-water `clock`
 * (the latest time it has accounted for). Every fish's growth is valid at
 * `clock`; every action ticks to `now` first and returns any stage events it
 * produced ahead of its own event, so the app must pay petals for every event
 * it receives. If the device clock goes backwards (now < clock) nothing is
 * granted and nothing is taken: the pond simply rests until real time catches
 * up again (`view().paused`).
 */
import { Rng, type RngState } from '../../core/rng';
import { HOUR } from '../../core/time';
import { dict, hasOwn, isRecord } from '../../core/util';

// ---------------------------------------------------------------- catalogue

export type KoiRarity = 'common' | 'uncommon' | 'rare' | 'mythic';

export const KOI_RARITY_WEIGHT: Readonly<Record<KoiRarity, number>> = { common: 10, uncommon: 6, rare: 3, mythic: 1 };
/** Multiplier on stage petal drops, so rarer fish are a little more generous. */
export const KOI_RARITY_BONUS: Readonly<Record<KoiRarity, number>> = { common: 1, uncommon: 1.25, rare: 1.5, mythic: 2 };

export interface KoiVariety {
  id: string;
  name: string;
  rarity: KoiRarity;
  blurb: string;
}

export const KOI_VARIETIES: readonly KoiVariety[] = [
  { id: 'kohaku', name: 'Kohaku', rarity: 'common', blurb: 'Red islands on snow white. The classic.' },
  { id: 'sanke', name: 'Sanke', rarity: 'common', blurb: 'Red and white with a few ink-black brush strokes.' },
  { id: 'showa', name: 'Showa', rarity: 'common', blurb: 'Black, red and white, bold as a thundercloud.' },
  { id: 'chagoi', name: 'Chagoi', rarity: 'common', blurb: 'Tea brown, friendly, first to the surface.' },
  { id: 'asagi', name: 'Asagi', rarity: 'uncommon', blurb: 'Blue net scales over a warm orange belly.' },
  { id: 'shusui', name: 'Shusui', rarity: 'uncommon', blurb: 'Scaleless and sky blue, like autumn water.' },
  { id: 'ogon', name: 'Ogon', rarity: 'uncommon', blurb: 'One solid shimmer of gold.' },
  { id: 'utsuri', name: 'Utsuri', rarity: 'uncommon', blurb: 'Ink black with a reflection of colour.' },
  { id: 'kujaku', name: 'Kujaku', rarity: 'rare', blurb: 'A peacock of metallic net and orange.' },
  { id: 'goshiki', name: 'Goshiki', rarity: 'rare', blurb: 'Five colours, softly blended.' },
  { id: 'tancho', name: 'Tancho', rarity: 'rare', blurb: 'Pure white with a single red sun on its head.' },
  { id: 'moonscale', name: 'Moonscale', rarity: 'mythic', blurb: 'Pale silver that glows faintly after dusk.' },
];

export const KOI_BY_ID: Readonly<Record<string, KoiVariety>> = dict(KOI_VARIETIES.map((v) => [v.id, v]));

export type KoiStage = 'fry' | 'young' | 'grown' | 'elder' | 'legend';
export const KOI_STAGES: readonly KoiStage[] = ['fry', 'young', 'grown', 'elder', 'legend'];
export const KOI_STAGE_NAMES: Readonly<Record<KoiStage, string>> = { fry: 'Fry', young: 'Young', grown: 'Grown', elder: 'Elder', legend: 'Legend' };
/** Unboosted growth time (ms) needed to reach each stage from adoption: 6h, +12h, +24h, +48h. */
export const KOI_STAGE_AT: readonly number[] = [0, 6 * HOUR, 18 * HOUR, 42 * HOUR, 90 * HOUR];
export const KOI_LEGEND_AT = KOI_STAGE_AT[KOI_STAGE_AT.length - 1]!;
/** Base petals a fish drops on reaching each stage (index = stage), before rarity bonus. */
export const KOI_STAGE_PETALS: readonly number[] = [0, 5, 10, 20, 40];

export function koiStagePetals(variety: string, stage: number): number {
  const v = hasOwn(KOI_BY_ID, variety) ? KOI_BY_ID[variety] : undefined;
  const base = KOI_STAGE_PETALS[stage] ?? 0;
  return v ? Math.round(base * KOI_RARITY_BONUS[v.rarity]) : base;
}

/** Discovery album: every variety, plus each variety raised to legend. */
export interface KoiDiscovery {
  id: string;
  name: string;
}
export const KOI_DISCOVERIES: readonly KoiDiscovery[] = [
  ...KOI_VARIETIES.map((v) => ({ id: v.id, name: v.name })),
  ...KOI_VARIETIES.map((v) => ({ id: `${v.id}:legend`, name: `Legend ${v.name}` })),
];

export interface LilyDecor {
  id: string;
  name: string;
  cost: number;
}

export const LILY_DECOR: readonly LilyDecor[] = [
  { id: 'lily-pad', name: 'Lily pad', cost: 20 },
  { id: 'reeds', name: 'Reeds', cost: 40 },
  { id: 'stepping-stones', name: 'Stepping stones', cost: 60 },
  { id: 'lotus', name: 'Lotus', cost: 90 },
  { id: 'stone-lantern', name: 'Stone lantern', cost: 140 },
  { id: 'fireflies', name: 'Fireflies', cost: 180 },
  { id: 'bridge', name: 'Wooden bridge', cost: 300 },
  { id: 'moon-reflection', name: 'Moon reflection', cost: 450 },
];

export const LILY_DECOR_BY_ID: Readonly<Record<string, LilyDecor>> = dict(LILY_DECOR.map((d) => [d.id, d]));

// ---------------------------------------------------------------- tuning

export const KOI_STARTING_POND = 3;
export const KOI_MAX_POND = 9;
export const FEED_BOOST = 2;
export const FEED_DURATION = HOUR;
/** A fish can be fed again this long after its last feeding (no penalty for ignoring it). */
export const FEED_COOLDOWN = 3 * HOUR;
export const RIPPLE_PETALS_PER_FISH_HOUR = 1;
/** Ripples stop accruing after this much unattended time. */
export const RIPPLE_CAP = 12 * HOUR;
export const MAX_PLACED_DECOR = 24;
export const KOI_NAME_MAX = 16;

/** Petals to widen the pond to hold one more koi (index = current capacity). */
export function pondCost(capacity: number): number {
  return capacity >= KOI_MAX_POND ? Infinity : 80 * (Math.max(KOI_STARTING_POND, capacity) - KOI_STARTING_POND + 1) ** 2;
}

/** Petals to adopt a koi, given how many have been adopted so far. The first is free. */
export function adoptCost(adoptions: number): number {
  return adoptions <= 0 ? 0 : Math.min(200, 15 + 15 * adoptions);
}

// ---------------------------------------------------------------- types

export interface Koi {
  id: number;
  variety: string;
  name: string;
  /** Effective growth (ms) at the game's clock. */
  growth: number;
  /** Highest stage already announced (and paid). */
  stage: number;
  /** Feeding boost lasts until this time. */
  fedUntil: number;
  /** Time of the last feeding (-Infinity never stored: 0 means never). */
  lastFedAt: number;
  adoptedAt: number;
  /** Deterministic uint32 the UI uses to animate this fish's swimming. */
  swimSeed: number;
}

export interface PlacedLilyDecor {
  uid: number;
  decor: string;
  /** Normalised 0..1 position in the pond scene. */
  x: number;
  y: number;
}

export interface KoiSave {
  clock: number;
  rng: RngState;
  capacity: number;
  fish: Koi[];
  nextId: number;
  adoptions: number;
  seen: string[];
  legends: string[];
  ownedDecor: string[];
  placed: PlacedLilyDecor[];
  nextDecorUid: number;
  rippleBank: number;
}

export type KoiEvent =
  | { type: 'adopt'; fish: number; variety: string; cost: number; firstOfVariety: boolean; swimSeed: number }
  | { type: 'feed'; fish: number; until: number; nextFeedAt: number }
  | { type: 'stage'; fish: number; variety: string; stage: KoiStage; petals: number; discovery: string | null }
  | { type: 'ripples'; petals: number }
  | { type: 'pondExpanded'; capacity: number; cost: number }
  | { type: 'decorBought'; decor: string; cost: number }
  | { type: 'decorPlaced'; uid: number; decor: string; x: number; y: number; moved: boolean }
  | { type: 'decorRemoved'; uid: number; decor: string }
  | { type: 'rename'; fish: number; name: string }
  | { type: 'release'; fish: number; variety: string; name: string }
  | { type: 'invalid'; reason: string };

export interface KoiFishView {
  id: number;
  variety: string;
  name: string;
  stage: KoiStage;
  stageIndex: number;
  /** 0..1 progress through the current stage (1 at legend). */
  progress: number;
  boosted: boolean;
  fedUntil: number;
  canFeed: boolean;
  msToFeed: number;
  /** 0 at legend. */
  msToNextStage: number;
  swimSeed: number;
}

export interface KoiView {
  fish: KoiFishView[];
  capacity: number;
  /** Whole petals ready to collect from ripples. */
  ripples: number;
  /** True while the device clock is behind the pond's clock (rewound). */
  paused: boolean;
}

// ---------------------------------------------------------------- pure helpers

/** Effective growth (ms) gained between t0 and t1, honouring a feeding boost until `fedUntil`. */
export function koiGrowthBetween(t0: number, t1: number, fedUntil: number): number {
  if (!(t1 > t0)) return 0;
  const boostedEnd = Math.min(t1, Math.max(t0, fedUntil));
  const boosted = boostedEnd - t0;
  return boosted * FEED_BOOST + (t1 - t0 - boosted);
}

export function koiStageIndex(growth: number): number {
  let s = 0;
  for (let i = 1; i < KOI_STAGE_AT.length; i++) if (growth >= KOI_STAGE_AT[i]! - 1e-6) s = i;
  return s;
}

export function koiStageProgress(growth: number): number {
  const s = koiStageIndex(growth);
  if (s >= KOI_STAGES.length - 1) return 1;
  const a = KOI_STAGE_AT[s]!;
  const b = KOI_STAGE_AT[s + 1]!;
  return Math.min(1, Math.max(0, (growth - a) / (b - a)));
}

/** Real ms from `t` until `growth` reaches `target`, with a boost until `fedUntil`. */
export function koiMsToGrowth(growth: number, target: number, t: number, fedUntil: number): number {
  const remaining = target - growth;
  if (remaining <= 0) return 0;
  const window = Math.max(0, fedUntil - t);
  if (window * FEED_BOOST >= remaining) return Math.ceil(remaining / FEED_BOOST);
  return Math.ceil(window + (remaining - window * FEED_BOOST));
}

const CONTROL_CHARS = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u206f\\ufeff]', 'g');

/** Trims, strips control / invisible direction characters, collapses spaces, caps at 16 characters. */
export function sanitizeKoiName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.slice(0, 1000).replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim();
  return Array.from(cleaned).slice(0, KOI_NAME_MAX).join('').trim();
}

// ---------------------------------------------------------------- game

export class KoiGame {
  private clock: number;
  private rng: Rng;
  private capacity = KOI_STARTING_POND;
  private pond: Koi[] = [];
  private nextId = 1;
  private seen = new Set<string>();
  private legends = new Set<string>();
  private ownedDecor = new Set<string>();
  private placedDecor: PlacedLilyDecor[] = [];
  private nextDecorUid = 1;
  /** Fractional petals accrued from ripples, valid at `clock`. */
  private rippleBank = 0;
  adoptions = 0;

  constructor(now: number, seed: string | RngState = Rng.randomSeed()) {
    this.clock = Number.isFinite(now) ? now : 0;
    this.rng = typeof seed === 'string' ? new Rng(`koi:${seed}`) : Rng.fromState(seed);
  }

  /** Rebuilds a pond from any save, however damaged. Never throws. */
  static fromSave(data: unknown, now: number): KoiGame {
    const s = isRecord(data) ? data : {};
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    const int = (v: unknown, d: number, lo: number, hi: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : d);
    const arr = (v: unknown, cap: number): unknown[] => (Array.isArray(v) ? v.slice(0, cap) : []);
    const safeNow = Number.isFinite(now) ? now : 0;

    const rngRaw = s.rng;
    const rngOk = isRecord(rngRaw) && ['a', 'b', 'c', 'd'].every((k) => Number.isInteger(rngRaw[k]) && (rngRaw[k] as number) >= 0 && (rngRaw[k] as number) <= 0xffffffff);
    // The clock is a high-water mark: a save "from the future" keeps it, so a rewound device clock grants nothing.
    const clock = num(s.clock, safeNow);
    const g = new KoiGame(clock, rngOk ? (rngRaw as unknown as RngState) : `recovered:${clock}`);

    g.capacity = int(s.capacity, KOI_STARTING_POND, KOI_STARTING_POND, KOI_MAX_POND);
    const ids = new Set<number>();
    let maxId = 0;
    for (const raw of arr(s.fish, KOI_MAX_POND)) {
      if (!isRecord(raw) || !hasOwn(KOI_BY_ID, raw.variety)) continue;
      const variety = raw.variety as string;
      let id = int(raw.id, 0, 1, 1e9);
      if (id === 0 || ids.has(id)) id = 0; // reassigned below
      const growth = Math.min(KOI_LEGEND_AT, Math.max(0, num(raw.growth, 0)));
      const stageNow = koiStageIndex(growth);
      const fish: Koi = {
        id,
        variety,
        name: sanitizeKoiName(raw.name) || KOI_BY_ID[variety]!.name,
        growth,
        // Never re-announce (or re-pay) a stage, never announce beyond the real stage.
        stage: Math.min(stageNow, int(raw.stage, stageNow, 0, KOI_STAGES.length - 1)),
        fedUntil: Math.min(clock + FEED_DURATION, Math.max(0, num(raw.fedUntil, 0))),
        lastFedAt: Math.min(clock, Math.max(0, num(raw.lastFedAt, 0))),
        adoptedAt: Math.min(clock, num(raw.adoptedAt, clock)),
        swimSeed: int(raw.swimSeed, 0, 0, 0xffffffff) || (g.rng.nextUint32() >>> 0),
      };
      if (id) {
        ids.add(id);
        maxId = Math.max(maxId, id);
      }
      g.pond.push(fish);
      g.seen.add(variety);
      if (stageNow === KOI_STAGES.length - 1 && fish.stage === stageNow) g.legends.add(variety);
    }
    for (const f of g.pond) if (!f.id) f.id = ++maxId;
    g.capacity = Math.max(g.capacity, g.pond.length);
    g.nextId = Math.max(maxId + 1, int(s.nextId, 1, 1, 1e9));

    for (const v of arr(s.seen, 64)) if (hasOwn(KOI_BY_ID, v)) g.seen.add(v as string);
    for (const v of arr(s.legends, 64)) if (hasOwn(KOI_BY_ID, v)) g.legends.add(v as string);
    g.adoptions = Math.max(int(s.adoptions, 0, 0, 1e6), g.seen.size);

    for (const d of arr(s.ownedDecor, 64)) if (hasOwn(LILY_DECOR_BY_ID, d)) g.ownedDecor.add(d as string);
    const uids = new Set<number>();
    let maxUid = 0;
    for (const raw of arr(s.placed, MAX_PLACED_DECOR)) {
      if (!isRecord(raw) || !hasOwn(LILY_DECOR_BY_ID, raw.decor) || !g.ownedDecor.has(raw.decor as string)) continue;
      let uid = int(raw.uid, 0, 1, 1e9);
      if (uids.has(uid)) uid = 0;
      const p: PlacedLilyDecor = { uid, decor: raw.decor as string, x: clampPos(raw.x), y: clampPos(raw.y) };
      if (uid) {
        uids.add(uid);
        maxUid = Math.max(maxUid, uid);
      }
      g.placedDecor.push(p);
    }
    for (const p of g.placedDecor) if (!p.uid) p.uid = ++maxUid;
    g.nextDecorUid = Math.max(maxUid + 1, int(s.nextDecorUid, 1, 1, 1e9));

    g.rippleBank = Math.min(g.rippleCap(), Math.max(0, num(s.rippleBank, 0)));
    return g;
  }

  toSave(): KoiSave {
    return {
      clock: this.clock,
      rng: this.rng.state(),
      capacity: this.capacity,
      fish: this.pond.map((f) => ({ ...f })),
      nextId: this.nextId,
      adoptions: this.adoptions,
      // Catalogue order, so equal ponds always serialise identically.
      seen: KOI_VARIETIES.filter((v) => this.seen.has(v.id)).map((v) => v.id),
      legends: KOI_VARIETIES.filter((v) => this.legends.has(v.id)).map((v) => v.id),
      ownedDecor: LILY_DECOR.filter((d) => this.ownedDecor.has(d.id)).map((d) => d.id),
      placed: this.placedDecor.map((p) => ({ ...p })),
      nextDecorUid: this.nextDecorUid,
      rippleBank: this.rippleBank,
    };
  }

  // ------------------------------------------------------------ getters

  get fish(): readonly Readonly<Koi>[] {
    return this.pond;
  }

  get pondCapacity(): number {
    return this.capacity;
  }

  get placed(): readonly Readonly<PlacedLilyDecor>[] {
    return this.placedDecor;
  }

  /** The latest time the pond has accounted for. */
  get lastTick(): number {
    return this.clock;
  }

  ownsDecor(id: string): boolean {
    return this.ownedDecor.has(id);
  }

  /** Variety ids ever adopted, plus `${variety}:legend` for each variety raised to legend. */
  get discoveries(): string[] {
    const out = KOI_VARIETIES.filter((v) => this.seen.has(v.id)).map((v) => v.id);
    for (const v of KOI_VARIETIES) if (this.legends.has(v.id)) out.push(`${v.id}:legend`);
    return out;
  }

  nextPondCost(): number {
    return pondCost(this.capacity);
  }

  nextAdoptCost(): number {
    return adoptCost(this.adoptions);
  }

  // ------------------------------------------------------------ time

  /** Pond time for a wall-clock `now`: never earlier than what was already counted. */
  private at(now: number): number {
    return Number.isFinite(now) ? Math.max(now, this.clock) : this.clock;
  }

  private rippleRate(): number {
    return (this.pond.length * RIPPLE_PETALS_PER_FISH_HOUR) / HOUR;
  }

  private rippleCap(): number {
    return this.rippleRate() * RIPPLE_CAP;
  }

  private rippleBankAt(t: number): number {
    const add = Math.max(0, t - this.clock) * this.rippleRate();
    // A shrinking pond never takes ripples away, it just stops adding past the cap.
    return Math.min(this.rippleBank + add, Math.max(this.rippleBank, this.rippleCap()));
  }

  /** Brings every fish up to `now`. Returns stage events (each with petals to pay). */
  tick(now: number): KoiEvent[] {
    const t = this.at(now);
    const events: KoiEvent[] = [];
    if (t > this.clock) {
      this.rippleBank = this.rippleBankAt(t);
      for (const f of this.pond) f.growth = Math.min(KOI_LEGEND_AT, f.growth + koiGrowthBetween(this.clock, t, f.fedUntil));
      this.clock = t;
    }
    for (const f of this.pond) {
      const target = koiStageIndex(f.growth);
      while (f.stage < target) {
        f.stage++;
        const stage = KOI_STAGES[f.stage]!;
        let discovery: string | null = null;
        if (stage === 'legend' && !this.legends.has(f.variety)) {
          this.legends.add(f.variety);
          discovery = `${f.variety}:legend`;
        }
        events.push({ type: 'stage', fish: f.id, variety: f.variety, stage, petals: koiStagePetals(f.variety, f.stage), discovery });
      }
    }
    return events;
  }

  /** Read-only view of the pond at `now` (does not mutate). */
  view(now: number): KoiView {
    const t = this.at(now);
    return {
      fish: this.pond.map((f) => {
        const growth = Math.min(KOI_LEGEND_AT, f.growth + koiGrowthBetween(this.clock, t, f.fedUntil));
        const stageIndex = koiStageIndex(growth);
        const next = KOI_STAGE_AT[stageIndex + 1];
        const nextFeedAt = f.lastFedAt > 0 ? f.lastFedAt + FEED_COOLDOWN : -Infinity;
        return {
          id: f.id,
          variety: f.variety,
          name: f.name,
          stage: KOI_STAGES[stageIndex]!,
          stageIndex,
          progress: koiStageProgress(growth),
          boosted: t < f.fedUntil,
          fedUntil: f.fedUntil,
          canFeed: t >= nextFeedAt,
          msToFeed: Math.max(0, nextFeedAt - t),
          msToNextStage: next === undefined ? 0 : koiMsToGrowth(growth, next, t, f.fedUntil),
          swimSeed: f.swimSeed,
        };
      }),
      capacity: this.capacity,
      ripples: Math.floor(this.rippleBankAt(t) + 1e-9),
      paused: Number.isFinite(now) && now < this.clock,
    };
  }

  /** Earliest upcoming stage change, for an optional gentle local notification. */
  nextEventAt(now: number): number | null {
    const t = this.at(now);
    let best: number | null = null;
    for (const f of this.view(now).fish) {
      if (f.msToNextStage <= 0) continue;
      const when = t + f.msToNextStage;
      if (best === null || when < best) best = when;
    }
    return best;
  }

  // ------------------------------------------------------------ fish

  private find(id: number): Koi | undefined {
    return this.pond.find((f) => f.id === id);
  }

  private pickVariety(): string {
    const unseen = KOI_VARIETIES.filter((v) => !this.seen.has(v.id));
    let pool = unseen;
    if (pool.length === 0) {
      const inPond = new Set(this.pond.map((f) => f.variety));
      pool = KOI_VARIETIES.filter((v) => !inPond.has(v.id));
      if (pool.length === 0) pool = KOI_VARIETIES.slice();
    }
    return this.rng.weighted(pool, pool.map((v) => KOI_RARITY_WEIGHT[v.rarity])).id;
  }

  /**
   * Welcomes a new koi. The app checks and deducts `nextAdoptCost()` petals
   * before calling. Never repeats a variety until every variety has been owned once.
   */
  adopt(now: number): KoiEvent[] {
    if (this.pond.length >= this.capacity) return [{ type: 'invalid', reason: 'pond is full' }];
    const events = this.tick(now);
    const cost = adoptCost(this.adoptions);
    const variety = this.pickVariety();
    const firstOfVariety = !this.seen.has(variety);
    const fish: Koi = {
      id: this.nextId++,
      variety,
      name: KOI_BY_ID[variety]!.name,
      growth: 0,
      stage: 0,
      fedUntil: 0,
      lastFedAt: 0,
      adoptedAt: this.clock,
      swimSeed: this.rng.nextUint32() >>> 0,
    };
    this.pond.push(fish);
    this.seen.add(variety);
    this.adoptions++;
    events.push({ type: 'adopt', fish: fish.id, variety, cost, firstOfVariety, swimSeed: fish.swimSeed });
    return events;
  }

  /** Optional, free. Doubles growth for an hour; the fish then rests a little before the next meal. */
  feed(id: number, now: number): KoiEvent[] {
    const f = this.find(id);
    if (!f) return [{ type: 'invalid', reason: 'no such koi' }];
    const t = this.at(now);
    if (f.lastFedAt > 0 && t < f.lastFedAt + FEED_COOLDOWN) return [{ type: 'invalid', reason: 'resting' }];
    const events = this.tick(now);
    f.fedUntil = this.clock + FEED_DURATION;
    f.lastFedAt = this.clock;
    events.push({ type: 'feed', fish: f.id, until: f.fedUntil, nextFeedAt: f.lastFedAt + FEED_COOLDOWN });
    return events;
  }

  /** Feeds every koi that is not resting. */
  feedAll(now: number): KoiEvent[] {
    const out: KoiEvent[] = [];
    for (const f of this.view(now).fish) if (f.canFeed) out.push(...this.feed(f.id, now));
    return out.length ? out : [{ type: 'invalid', reason: 'everyone is resting' }];
  }

  /** Renames a koi. An empty (after cleaning) name restores the variety name. */
  rename(id: number, name: unknown): KoiEvent[] {
    const f = this.find(id);
    if (!f) return [{ type: 'invalid', reason: 'no such koi' }];
    f.name = sanitizeKoiName(name) || KOI_BY_ID[f.variety]!.name;
    return [{ type: 'rename', fish: f.id, name: f.name }];
  }

  /**
   * Lets a koi swim on downstream to make room (player's choice, never forced).
   * Its variety and any legend stay in the album.
   */
  release(id: number, now: number): KoiEvent[] {
    const f = this.find(id);
    if (!f) return [{ type: 'invalid', reason: 'no such koi' }];
    const events = this.tick(now);
    this.pond = this.pond.filter((x) => x !== f);
    events.push({ type: 'release', fish: f.id, variety: f.variety, name: f.name });
    return events;
  }

  /** Small petal gifts that drift in over time, accrual capped at 12 hours. */
  collectRipples(now: number): KoiEvent[] {
    const events = this.tick(now);
    const petals = Math.floor(this.rippleBank + 1e-9);
    if (petals <= 0) {
      events.push({ type: 'invalid', reason: 'no ripples yet' });
      return events;
    }
    this.rippleBank = Math.max(0, this.rippleBank - petals);
    events.push({ type: 'ripples', petals });
    return events;
  }

  // ------------------------------------------------------------ pond & decor

  /** The app checks and deducts `nextPondCost()` petals before calling. */
  expandPond(now: number): KoiEvent[] {
    if (this.capacity >= KOI_MAX_POND) return [{ type: 'invalid', reason: 'pond is as wide as it gets' }];
    const events = this.tick(now);
    const cost = pondCost(this.capacity);
    this.capacity++;
    events.push({ type: 'pondExpanded', capacity: this.capacity, cost });
    return events;
  }

  /** The app checks and deducts the decor cost before calling. */
  buyDecor(id: string): KoiEvent[] {
    if (!hasOwn(LILY_DECOR_BY_ID, id)) return [{ type: 'invalid', reason: 'unknown decoration' }];
    if (this.ownedDecor.has(id)) return [{ type: 'invalid', reason: 'already owned' }];
    this.ownedDecor.add(id);
    return [{ type: 'decorBought', decor: id, cost: LILY_DECOR_BY_ID[id]!.cost }];
  }

  /** Places a copy of an owned decoration (copies are free) at a normalised position. */
  placeDecor(id: string, x: number, y: number): KoiEvent[] {
    if (!hasOwn(LILY_DECOR_BY_ID, id) || !this.ownedDecor.has(id)) return [{ type: 'invalid', reason: 'not owned' }];
    if (this.placedDecor.length >= MAX_PLACED_DECOR) return [{ type: 'invalid', reason: 'pond is nicely full' }];
    const p: PlacedLilyDecor = { uid: this.nextDecorUid++, decor: id, x: clampPos(x), y: clampPos(y) };
    this.placedDecor.push(p);
    return [{ type: 'decorPlaced', uid: p.uid, decor: id, x: p.x, y: p.y, moved: false }];
  }

  moveDecor(uid: number, x: number, y: number): KoiEvent[] {
    const p = this.placedDecor.find((d) => d.uid === uid);
    if (!p) return [{ type: 'invalid', reason: 'no such decoration' }];
    p.x = clampPos(x);
    p.y = clampPos(y);
    return [{ type: 'decorPlaced', uid, decor: p.decor, x: p.x, y: p.y, moved: true }];
  }

  removeDecor(uid: number): KoiEvent[] {
    const p = this.placedDecor.find((d) => d.uid === uid);
    if (!p) return [{ type: 'invalid', reason: 'no such decoration' }];
    this.placedDecor = this.placedDecor.filter((d) => d !== p);
    return [{ type: 'decorRemoved', uid, decor: p.decor }];
  }
}

function clampPos(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4 : 0.5;
}
