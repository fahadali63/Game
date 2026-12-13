/**
 * Player progress shared across games: petals (the only currency, earned by
 * playing, never bought), stats, gentle milestones, daily puzzles, themes.
 *
 * Relaxation rules baked in here:
 * - No streak can be "lost". We count total days played, not consecutive ones.
 * - Daily puzzles never expire with a penalty; missing a day costs nothing.
 * - Rewards are small, frequent and never time-limited.
 */
import { dayKey, isDayKey } from '../core/time';
import { isRecord } from '../core/util';

export const GAME_IDS = ['tidepools', 'lanterns', 'meadow', 'garden', 'sandstone', 'breathe', 'soundscape', 'starlight', 'koi', 'colorcalm', 'tiles'] as const;
export type GameId = (typeof GAME_IDS)[number];

export interface GameStats {
  sessions: number;
  /** Puzzles solved / blooms harvested / gardens saved, depending on the game. */
  completions: number;
  /** Total foreground play time in ms. */
  timeMs: number;
  /** Puzzle games: solved without hints. */
  pureSolves: number;
  /** Lantern Links: boards fully filled. */
  perfects: number;
  best: number;
}

export interface Progress {
  petals: number;
  lifetimePetals: number;
  stats: Record<GameId, GameStats>;
  /** Distinct calendar days the app was opened. */
  daysPlayed: number;
  lastDay: string | null;
  firstDay: string | null;
  /** dayKey -> games completed that day as daily puzzle. Last 90 days kept. */
  dailies: Record<string, GameId[]>;
  milestones: string[];
  themes: string[];
  /** Puzzle level progression per game. */
  levels: { tidepools: number; lanterns: number; starlight: number; tiles: number };
  /** Sand objects unlocked with petals. */
  sandObjects: string[];
}

const emptyStats = (): GameStats => ({ sessions: 0, completions: 0, timeMs: 0, pureSolves: 0, perfects: 0, best: 0 });

export function defaultProgress(): Progress {
  return {
    petals: 0,
    lifetimePetals: 0,
    stats: Object.fromEntries(GAME_IDS.map((g) => [g, emptyStats()])) as Record<GameId, GameStats>,
    daysPlayed: 0,
    lastDay: null,
    firstDay: null,
    dailies: {},
    milestones: [],
    themes: ['tide'],
    levels: { tidepools: 1, lanterns: 1, starlight: 1, tiles: 1 },
    sandObjects: [],
  };
}

const nonNeg = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : d);
const strList = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length < 60))] : []);

export function sanitizeProgress(raw: unknown): Progress {
  const d = defaultProgress();
  if (!isRecord(raw)) return d;
  const stats = isRecord(raw.stats) ? raw.stats : {};
  const dailies: Record<string, GameId[]> = {};
  if (isRecord(raw.dailies)) {
    for (const [k, v] of Object.entries(raw.dailies)) {
      if (isDayKey(k)) dailies[k] = strList(v).filter((g): g is GameId => (GAME_IDS as readonly string[]).includes(g));
    }
  }
  const levels = isRecord(raw.levels) ? raw.levels : {};
  const themes = strList(raw.themes);
  if (!themes.includes('tide')) themes.unshift('tide');
  return {
    petals: nonNeg(raw.petals),
    lifetimePetals: Math.max(nonNeg(raw.lifetimePetals), nonNeg(raw.petals)),
    stats: Object.fromEntries(
      GAME_IDS.map((g) => {
        const s = isRecord(stats[g]) ? (stats[g] as Record<string, unknown>) : {};
        return [g, { sessions: nonNeg(s.sessions), completions: nonNeg(s.completions), timeMs: nonNeg(s.timeMs), pureSolves: nonNeg(s.pureSolves), perfects: nonNeg(s.perfects), best: nonNeg(s.best) }];
      }),
    ) as Record<GameId, GameStats>,
    daysPlayed: nonNeg(raw.daysPlayed),
    lastDay: isDayKey(raw.lastDay) ? raw.lastDay : null,
    firstDay: isDayKey(raw.firstDay) ? raw.firstDay : null,
    dailies,
    milestones: strList(raw.milestones),
    themes,
    levels: {
      tidepools: Math.max(1, nonNeg(levels.tidepools, 1)),
      lanterns: Math.max(1, nonNeg(levels.lanterns, 1)),
      starlight: Math.max(1, nonNeg(levels.starlight, 1)),
      tiles: Math.max(1, nonNeg(levels.tiles, 1)),
    },
    sandObjects: strList(raw.sandObjects),
  };
}

// ---------------------------------------------------------------- wallet

export class Wallet {
  constructor(private p: Progress) {}

  get balance(): number {
    return this.p.petals;
  }

  earn(amount: number): number {
    if (!Number.isFinite(amount)) return 0;
    const n = Math.max(0, Math.floor(amount));
    this.p.petals += n;
    this.p.lifetimePetals += n;
    return n;
  }

  canAfford(cost: number): boolean {
    return Number.isFinite(cost) && cost >= 0 && this.p.petals >= Math.ceil(cost);
  }

  /** Atomic: returns false and changes nothing if the balance is too low. */
  spend(cost: number): boolean {
    if (!this.canAfford(cost)) return false;
    this.p.petals -= Math.ceil(cost);
    return true;
  }
}

// ---------------------------------------------------------------- days & dailies

/** Call on app open/resume. Returns true when this is a new calendar day. */
export function recordVisit(p: Progress, now: number): boolean {
  const today = dayKey(now);
  // Same day, or the clock moved back to a day already counted: nothing new.
  if (p.lastDay !== null && today <= p.lastDay) return false;
  p.daysPlayed++;
  p.lastDay = today;
  p.firstDay ??= today;
  return true;
}

/** Seed for today's daily puzzle of a game; the same for everyone on that date. */
export function dailySeed(game: GameId, now: number): string {
  return `daily:${game}:${dayKey(now)}`;
}

export function isDailyDone(p: Progress, game: GameId, now: number): boolean {
  return p.dailies[dayKey(now)]?.includes(game) ?? false;
}

/** Marks today's daily done. Returns false if it already was (no double reward). */
export function markDailyDone(p: Progress, game: GameId, now: number): boolean {
  const k = dayKey(now);
  // A date older than the 90 days we keep can never be claimed (clock tricks).
  const kept = Object.keys(p.dailies).sort();
  if (kept.length >= 90 && k < kept[kept.length - 90]!) return false;
  const list = (p.dailies[k] ??= []);
  if (list.includes(game)) return false;
  list.push(game);
  // Keep the last 90 days only.
  const keys = Object.keys(p.dailies).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - 90))) delete p.dailies[old];
  return true;
}

export const DAILY_REWARD = 15;

// ---------------------------------------------------------------- themes

export interface Theme {
  id: string;
  name: string;
  cost: number;
  description: string;
}

/** Colour themes for the whole app. The frontend maps ids to palettes. */
export const THEMES: readonly Theme[] = [
  { id: 'tide', name: 'Night Tide', cost: 0, description: 'Deep blue water under a quiet moon.' },
  { id: 'moss', name: 'Moss Garden', cost: 120, description: 'Soft greens after rain.' },
  { id: 'dawn', name: 'First Light', cost: 200, description: 'Warm peach and pale gold.' },
  { id: 'sakura', name: 'Sakura', cost: 300, description: 'Blossom pink on dark bark.' },
  { id: 'dune', name: 'Dune', cost: 350, description: 'Sand and clay in late sun.' },
  { id: 'aurora', name: 'Aurora', cost: 500, description: 'Green and violet ribbons in the sky.' },
];

// ---------------------------------------------------------------- milestones

export interface Milestone {
  id: string;
  name: string;
  description: string;
  reward: number;
  test: (p: Progress, ctx: MilestoneContext) => boolean;
}

export interface MilestoneContext {
  meadowDiscovered: number;
  gardenSpeciesBloomed: number;
  galleryCount: number;
  /** Optional so older callers keep working; missing counts as 0. */
  constellations?: number;
  koiLegends?: number;
  albumFound?: number;
  albumTotal?: number;
}

const s = (p: Progress, g: GameId) => p.stats[g];

export const MILESTONES: readonly Milestone[] = [
  { id: 'first-pour', name: 'First Pour', description: 'Solve your first Tide Pool.', reward: 10, test: (p) => s(p, 'tidepools').completions >= 1 },
  { id: 'tide-25', name: 'Tidekeeper', description: 'Solve 25 Tide Pools.', reward: 40, test: (p) => s(p, 'tidepools').completions >= 25 },
  { id: 'tide-100', name: 'Sea Glass Collector', description: 'Solve 100 Tide Pools.', reward: 120, test: (p) => s(p, 'tidepools').completions >= 100 },
  { id: 'first-light', name: 'First Light', description: 'Connect your first Lantern board.', reward: 10, test: (p) => s(p, 'lanterns').completions >= 1 },
  { id: 'perfect-glow', name: 'Perfect Glow', description: 'Fill every cell of a Lantern board.', reward: 20, test: (p) => s(p, 'lanterns').perfects >= 1 },
  { id: 'lantern-50', name: 'Lamplighter', description: 'Light 50 Lantern boards.', reward: 80, test: (p) => s(p, 'lanterns').completions >= 50 },
  { id: 'meadow-daisy', name: 'Daisy Chain', description: 'Grow a Daisy in the Meadow.', reward: 10, test: (_p, c) => c.meadowDiscovered >= 4 },
  { id: 'meadow-lotus', name: 'Lotus Pond', description: 'Grow a Lotus in the Meadow.', reward: 60, test: (_p, c) => c.meadowDiscovered >= 10 },
  { id: 'meadow-star', name: 'Starbloom', description: 'Grow the rare Starbloom.', reward: 150, test: (_p, c) => c.meadowDiscovered >= 12 },
  { id: 'first-bloom', name: 'Green Thumb', description: 'Harvest your first bloom.', reward: 10, test: (p) => s(p, 'garden').completions >= 1 },
  { id: 'garden-5', name: 'Gardener', description: 'Bloom five different flowers.', reward: 60, test: (_p, c) => c.gardenSpeciesBloomed >= 5 },
  { id: 'garden-all', name: 'Botanist', description: 'Bloom every flower in the catalogue.', reward: 200, test: (_p, c) => c.gardenSpeciesBloomed >= 10 },
  { id: 'first-garden', name: 'Still Sand', description: 'Save a zen garden to your gallery.', reward: 10, test: (_p, c) => c.galleryCount >= 1 },
  { id: 'breathe-1', name: 'One Breath', description: 'Finish a breathing session.', reward: 10, test: (p) => s(p, 'breathe').completions >= 1 },
  { id: 'breathe-hour', name: 'Deep Calm', description: 'Breathe for a total of one hour.', reward: 80, test: (p) => s(p, 'breathe').timeMs >= 3_600_000 },
  { id: 'listen-hour', name: 'Good Listener', description: 'Listen to the soundscape for an hour.', reward: 40, test: (p) => s(p, 'soundscape').timeMs >= 3_600_000 },
  { id: 'first-star', name: 'First Star', description: 'Reveal your first Starlight picture.', reward: 10, test: (p) => s(p, 'starlight').completions >= 1 },
  { id: 'star-all', name: 'Stargazer', description: 'Reveal all sixteen constellations.', reward: 150, test: (_p, c) => (c.constellations ?? 0) >= 16 },
  { id: 'first-koi', name: 'Pond Friend', description: 'Welcome your first koi.', reward: 10, test: (p) => s(p, 'koi').completions >= 1 },
  { id: 'koi-legend', name: 'Old Friend', description: 'Watch a koi grow into a legend.', reward: 100, test: (_p, c) => (c.koiLegends ?? 0) >= 1 },
  { id: 'first-paint', name: 'First Colours', description: 'Finish your first Color Calm piece.', reward: 10, test: (p) => s(p, 'colorcalm').completions >= 1 },
  { id: 'paint-10', name: 'Painter', description: 'Finish ten Color Calm pieces.', reward: 60, test: (p) => s(p, 'colorcalm').completions >= 10 },
  { id: 'first-tiles', name: 'Clear Ground', description: 'Clear your first Tile Garden.', reward: 10, test: (p) => s(p, 'tiles').completions >= 1 },
  { id: 'tiles-25', name: 'Tile Tender', description: 'Clear 25 Tile Gardens.', reward: 80, test: (p) => s(p, 'tiles').completions >= 25 },
  { id: 'album-half', name: 'Keepsakes', description: 'Fill half of your album.', reward: 100, test: (_p, c) => (c.albumTotal ?? 0) > 0 && (c.albumFound ?? 0) * 2 >= (c.albumTotal ?? 0) },
  { id: 'album-full', name: 'Treasure Keeper', description: 'Fill every page of your album.', reward: 300, test: (_p, c) => (c.albumTotal ?? 0) > 0 && (c.albumFound ?? 0) >= (c.albumTotal ?? 0) },
  { id: 'days-7', name: 'Familiar Place', description: 'Visit on seven different days.', reward: 50, test: (p) => p.daysPlayed >= 7 },
  { id: 'days-30', name: 'Regular', description: 'Visit on thirty different days.', reward: 150, test: (p) => p.daysPlayed >= 30 },
  { id: 'daily-10', name: 'Daily Ritual', description: 'Finish ten daily puzzles.', reward: 60, test: (p) => Object.values(p.dailies).reduce((n, l) => n + l.length, 0) >= 10 },
];

/** Unlocks any newly met milestones and pays their rewards. */
export function checkMilestones(p: Progress, ctx: MilestoneContext, wallet: Wallet): Milestone[] {
  const got: Milestone[] = [];
  for (const m of MILESTONES) {
    if (p.milestones.includes(m.id)) continue;
    if (m.test(p, ctx)) {
      p.milestones.push(m.id);
      wallet.earn(m.reward);
      got.push(m);
    }
  }
  return got;
}
