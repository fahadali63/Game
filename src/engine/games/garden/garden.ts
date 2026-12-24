/**
 * Pocket Garden: plant seeds that grow in real time, even while the app is
 * closed. Watering doubles growth speed for a while. Nothing ever wilts or
 * dies: a garden left alone for a month is simply in full bloom when you
 * return. Harvesting blooms pays petals and fills the journal.
 */
import { HOUR, MINUTE } from '../../core/time';
import { dict, isRecord } from '../../core/util';

export type GrowthStage = 'empty' | 'seed' | 'sprout' | 'young' | 'budding' | 'bloom';

export interface Species {
  id: string;
  name: string;
  /** Real minutes to reach bloom without watering. */
  growMinutes: number;
  /** Petals on harvest. */
  yield: number;
  /** Petals to unlock the seed packet (0 = starter). */
  cost: number;
  blurb: string;
}

export const SPECIES: readonly Species[] = [
  { id: 'chamomile', name: 'Chamomile', growMinutes: 10, yield: 4, cost: 0, blurb: 'Small, bright and quick to say hello.' },
  { id: 'lavender', name: 'Lavender', growMinutes: 30, yield: 9, cost: 0, blurb: 'Smells like a deep breath.' },
  { id: 'sunflower', name: 'Sunflower', growMinutes: 60, yield: 16, cost: 40, blurb: 'Follows the light around the garden.' },
  { id: 'forget-me-not', name: 'Forget-me-not', growMinutes: 90, yield: 22, cost: 70, blurb: 'Tiny blue stars close to the ground.' },
  { id: 'tulip', name: 'Tulip', growMinutes: 120, yield: 28, cost: 100, blurb: 'Opens slowly, one petal at a time.' },
  { id: 'peony', name: 'Peony', growMinutes: 240, yield: 50, cost: 180, blurb: 'Generous, round, worth the wait.' },
  { id: 'water-lily', name: 'Water Lily', growMinutes: 360, yield: 70, cost: 260, blurb: 'Floats on its own calm.' },
  { id: 'night-jasmine', name: 'Night Jasmine', growMinutes: 480, yield: 90, cost: 350, blurb: 'Blooms while you sleep.' },
  { id: 'cherry-blossom', name: 'Cherry Blossom', growMinutes: 720, yield: 130, cost: 500, blurb: 'A small tree with a soft pink cloud.' },
  { id: 'moon-orchid', name: 'Moon Orchid', growMinutes: 1440, yield: 240, cost: 800, blurb: 'Rare and patient. A whole day of growing.' },
];

export const SPECIES_BY_ID: Readonly<Record<string, Species>> = dict(SPECIES.map((s) => [s.id, s]));

export const WATER_BOOST = 2; // growth speed multiplier while watered
export const WATER_DURATION = 2 * HOUR;
export const STARTING_PLOTS = 4;
export const MAX_PLOTS = 9;
/** Petals to open plot n (index = number of plots already open). */
export function plotCost(openPlots: number): number {
  return openPlots >= MAX_PLOTS ? Infinity : 60 * (openPlots - STARTING_PLOTS + 1) ** 2;
}

export interface Plot {
  species: string | null;
  /** 0..1 growth progress at `updatedAt`. */
  progress: number;
  updatedAt: number;
  plantedAt: number;
  /** Watering boost lasts until this time. */
  wateredUntil: number;
}

export interface Decoration {
  id: string;
  name: string;
  cost: number;
}

export const DECORATIONS: readonly Decoration[] = [
  { id: 'stone-path', name: 'Stone path', cost: 30 },
  { id: 'bird-bath', name: 'Bird bath', cost: 80 },
  { id: 'wind-chime', name: 'Wind chime', cost: 120 },
  { id: 'lantern', name: 'Paper lantern', cost: 150 },
  { id: 'bench', name: 'Wooden bench', cost: 200 },
  { id: 'koi-pond', name: 'Koi pond', cost: 400 },
  { id: 'arch', name: 'Rose arch', cost: 600 },
];

export interface PlacedDecoration {
  id: string;
  /** Normalised 0..1 position in the garden scene. */
  x: number;
  y: number;
}

export interface GardenSave {
  plots: Plot[];
  unlockedSpecies: string[];
  ownedDecorations: string[];
  placed: PlacedDecoration[];
  harvests: Record<string, number>;
}

export type GardenEvent =
  | { type: 'plant'; plot: number; species: string }
  | { type: 'water'; plot: number; until: number }
  | { type: 'harvest'; plot: number; species: string; petals: number; firstBloom: boolean }
  | { type: 'stage'; plot: number; stage: GrowthStage }
  | { type: 'unlockSpecies'; species: string; cost: number }
  | { type: 'unlockPlot'; plot: number; cost: number }
  | { type: 'buyDecoration'; id: string; cost: number }
  | { type: 'invalid'; reason: string };

export function emptyPlot(now: number): Plot {
  return { species: null, progress: 0, updatedAt: now, plantedAt: now, wateredUntil: 0 };
}

/** Growth gained between t0 and t1 for a species, honouring the water boost. */
export function growthBetween(species: Species, t0: number, t1: number, wateredUntil: number): number {
  if (t1 <= t0) return 0;
  const perMs = 1 / (species.growMinutes * MINUTE);
  const boostedEnd = Math.min(t1, Math.max(t0, wateredUntil));
  const boosted = Math.max(0, boostedEnd - t0);
  const normal = t1 - t0 - boosted;
  return (boosted * WATER_BOOST + normal) * perMs;
}

export function stageFor(progress: number, planted: boolean): GrowthStage {
  if (!planted) return 'empty';
  if (progress >= 1) return 'bloom';
  if (progress >= 0.7) return 'budding';
  if (progress >= 0.4) return 'young';
  if (progress >= 0.12) return 'sprout';
  return 'seed';
}

export class GardenGame {
  private plots: Plot[];
  private unlocked: Set<string>;
  private owned: Set<string>;
  placed: PlacedDecoration[];
  harvests: Record<string, number>;

  constructor(now: number, save?: GardenSave) {
    if (save) {
      // Every field is optional here: a partial or damaged save keeps what it can.
      const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
      this.plots = arr<Plot>(save.plots).slice(0, MAX_PLOTS).map((p) => sanitizePlot(p, now));
      while (this.plots.length < STARTING_PLOTS) this.plots.push(emptyPlot(now));
      this.unlocked = new Set(arr<string>(save.unlockedSpecies).filter((id) => typeof id === 'string' && id in SPECIES_BY_ID));
      this.owned = new Set(arr<string>(save.ownedDecorations).filter((id) => DECORATIONS.some((d) => d.id === id)));
      this.placed = arr<PlacedDecoration>(save.placed)
        .filter((p) => isRecord(p) && this.owned.has(p.id))
        .map((p) => ({ id: p.id, x: clamp01(p.x), y: clamp01(p.y) }));
      this.harvests = Object.fromEntries(
        Object.entries(isRecord(save.harvests) ? save.harvests : {}).filter(([k, v]) => k in SPECIES_BY_ID && typeof v === 'number' && Number.isFinite(v) && v >= 0),
      ) as Record<string, number>;
    } else {
      this.plots = Array.from({ length: STARTING_PLOTS }, () => emptyPlot(now));
      this.unlocked = new Set();
      this.owned = new Set();
      this.placed = [];
      this.harvests = {};
    }
    for (const s of SPECIES) if (s.cost === 0) this.unlocked.add(s.id);
  }

  toSave(): GardenSave {
    return {
      plots: this.plots.map((p) => ({ ...p })),
      unlockedSpecies: [...this.unlocked],
      ownedDecorations: [...this.owned],
      placed: this.placed.map((p) => ({ ...p })),
      harvests: { ...this.harvests },
    };
  }

  get plotCount(): number {
    return this.plots.length;
  }

  isUnlocked(speciesId: string): boolean {
    return this.unlocked.has(speciesId);
  }

  ownsDecoration(id: string): boolean {
    return this.owned.has(id);
  }

  /** Brings every plot's progress up to `now`. Returns stage-change events. */
  tick(now: number): GardenEvent[] {
    const events: GardenEvent[] = [];
    this.plots.forEach((p, i) => {
      if (!p.species) {
        p.updatedAt = Math.max(p.updatedAt, now);
        return;
      }
      const species = SPECIES_BY_ID[p.species]!;
      // A clock that jumped backwards never un-grows a plant; it just waits.
      if (now <= p.updatedAt) return;
      const before = stageFor(p.progress, true);
      p.progress = snap(p.progress + growthBetween(species, p.updatedAt, now, p.wateredUntil));
      p.updatedAt = now;
      const after = stageFor(p.progress, true);
      if (after !== before) events.push({ type: 'stage', plot: i, stage: after });
    });
    return events;
  }

  /** Read-only view of a plot at `now` (does not mutate). */
  view(plot: number, now: number) {
    const p = this.plots[plot];
    if (!p) throw new RangeError(`no plot ${plot}`);
    const species = p.species ? SPECIES_BY_ID[p.species]! : null;
    const progress = species && now > p.updatedAt ? snap(p.progress + growthBetween(species, p.updatedAt, now, p.wateredUntil)) : p.progress;
    return {
      species: p.species,
      progress,
      stage: stageFor(progress, !!species),
      watered: now < p.wateredUntil,
      wateredUntil: p.wateredUntil,
      msToBloom: species ? msToBloom(species, progress, now, p.wateredUntil) : 0,
    };
  }

  plant(plot: number, speciesId: string, now: number): GardenEvent[] {
    const p = this.plots[plot];
    if (!p) return [{ type: 'invalid', reason: 'no such plot' }];
    if (p.species) return [{ type: 'invalid', reason: 'plot is not empty' }];
    if (!this.unlocked.has(speciesId)) return [{ type: 'invalid', reason: 'seed packet locked' }];
    this.plots[plot] = { species: speciesId, progress: 0, updatedAt: now, plantedAt: now, wateredUntil: 0 };
    return [{ type: 'plant', plot, species: speciesId }];
  }

  /** Watering is always allowed and simply refreshes the boost window. */
  water(plot: number, now: number): GardenEvent[] {
    const p = this.plots[plot];
    if (!p || !p.species) return [{ type: 'invalid', reason: 'nothing to water' }];
    this.tick(now);
    if (p.progress >= 1) return [{ type: 'invalid', reason: 'already in bloom' }];
    p.wateredUntil = now + WATER_DURATION;
    return [{ type: 'water', plot, until: p.wateredUntil }];
  }

  waterAll(now: number): GardenEvent[] {
    const out: GardenEvent[] = [];
    this.plots.forEach((p, i) => {
      if (p.species && this.view(i, now).progress < 1) out.push(...this.water(i, now));
    });
    return out;
  }

  harvest(plot: number, now: number): GardenEvent[] {
    this.tick(now);
    const p = this.plots[plot];
    if (!p || !p.species) return [{ type: 'invalid', reason: 'nothing to harvest' }];
    if (p.progress < 1) return [{ type: 'invalid', reason: 'not in bloom yet' }];
    const species = SPECIES_BY_ID[p.species]!;
    const firstBloom = !this.harvests[species.id];
    this.harvests[species.id] = (this.harvests[species.id] ?? 0) + 1;
    this.plots[plot] = emptyPlot(now);
    return [{ type: 'harvest', plot, species: species.id, petals: species.yield, firstBloom }];
  }

  harvestAll(now: number): GardenEvent[] {
    const out: GardenEvent[] = [];
    for (let i = 0; i < this.plots.length; i++) if (this.view(i, now).stage === 'bloom') out.push(...this.harvest(i, now));
    return out;
  }

  /** The caller checks and deducts petals (see Wallet) before calling these. */
  unlockSpecies(speciesId: string): GardenEvent[] {
    const s = SPECIES_BY_ID[speciesId];
    if (!s) return [{ type: 'invalid', reason: 'unknown species' }];
    if (this.unlocked.has(speciesId)) return [{ type: 'invalid', reason: 'already unlocked' }];
    this.unlocked.add(speciesId);
    return [{ type: 'unlockSpecies', species: speciesId, cost: s.cost }];
  }

  nextPlotCost(): number {
    return plotCost(this.plots.length);
  }

  unlockPlot(now: number): GardenEvent[] {
    if (this.plots.length >= MAX_PLOTS) return [{ type: 'invalid', reason: 'all plots open' }];
    const cost = this.nextPlotCost();
    this.plots.push(emptyPlot(now));
    return [{ type: 'unlockPlot', plot: this.plots.length - 1, cost }];
  }

  buyDecoration(id: string): GardenEvent[] {
    const d = DECORATIONS.find((x) => x.id === id);
    if (!d) return [{ type: 'invalid', reason: 'unknown decoration' }];
    if (this.owned.has(id)) return [{ type: 'invalid', reason: 'already owned' }];
    this.owned.add(id);
    return [{ type: 'buyDecoration', id, cost: d.cost }];
  }

  placeDecoration(id: string, x: number, y: number): boolean {
    if (!this.owned.has(id)) return false;
    const existing = this.placed.find((p) => p.id === id);
    if (existing) {
      existing.x = clamp01(x);
      existing.y = clamp01(y);
    } else this.placed.push({ id, x: clamp01(x), y: clamp01(y) });
    return true;
  }

  removeDecoration(id: string): boolean {
    const before = this.placed.length;
    this.placed = this.placed.filter((p) => p.id !== id);
    return this.placed.length !== before;
  }

  /** Earliest upcoming bloom, for an optional gentle "your garden bloomed" notice. */
  nextBloomAt(now: number): number | null {
    let best: number | null = null;
    for (let i = 0; i < this.plots.length; i++) {
      const v = this.view(i, now);
      if (v.species && v.progress < 1) {
        const at = now + v.msToBloom;
        if (best === null || at < best) best = at;
      }
    }
    return best;
  }
}

export function msToBloom(species: Species, progress: number, now: number, wateredUntil: number): number {
  if (progress >= 1) return 0;
  const perMs = 1 / (species.growMinutes * MINUTE);
  let remaining = 1 - progress;
  const boostWindow = Math.max(0, wateredUntil - now);
  const boostedGrowth = boostWindow * perMs * WATER_BOOST;
  if (boostedGrowth >= remaining) return Math.ceil(remaining / (perMs * WATER_BOOST));
  remaining -= boostedGrowth;
  return Math.ceil(boostWindow + remaining / perMs);
}

/** Caps at 1 and absorbs floating point drift from many small ticks. */
function snap(v: number): number {
  return v >= 1 - 1e-9 ? 1 : v;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
}

function sanitizePlot(p: Plot, now: number): Plot {
  const valid = isRecord(p) && (p.species === null || (typeof p.species === 'string' && p.species in SPECIES_BY_ID));
  if (!valid) return emptyPlot(now);
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    species: p.species,
    progress: Math.min(1, Math.max(0, num(p.progress, 0))),
    // A save from the "future" (clock changed) is pulled back to now.
    updatedAt: Math.min(now, num(p.updatedAt, now)),
    plantedAt: Math.min(now, num(p.plantedAt, now)),
    wateredUntil: Math.min(now + WATER_DURATION, num(p.wateredUntil, 0)),
  };
}
