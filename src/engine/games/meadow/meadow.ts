/**
 * Merge Meadow: sow seeds, drag two identical plants together to grow the next
 * bloom. No energy, no timers, no losing. A full meadow can always be eased by
 * gathering a bouquet (top tier) or returning a plant to the soil.
 */
import { Rng, type RngState } from '../../core/rng';
import { isRecord } from '../../core/util';

export interface MeadowTier {
  tier: number;
  name: string;
  /** Petals earned the first time this tier is created in a merge. */
  petals: number;
}

/** The bloom chain. Tier 1 is what the seed basket gives you. */
export const MEADOW_CHAIN: readonly MeadowTier[] = [
  { tier: 1, name: 'Seed', petals: 0 },
  { tier: 2, name: 'Sprout', petals: 1 },
  { tier: 3, name: 'Clover', petals: 1 },
  { tier: 4, name: 'Daisy', petals: 2 },
  { tier: 5, name: 'Buttercup', petals: 2 },
  { tier: 6, name: 'Poppy', petals: 3 },
  { tier: 7, name: 'Bluebell', petals: 4 },
  { tier: 8, name: 'Tulip', petals: 5 },
  { tier: 9, name: 'Peony', petals: 7 },
  { tier: 10, name: 'Lotus', petals: 9 },
  { tier: 11, name: 'Moonflower', petals: 12 },
  { tier: 12, name: 'Starbloom', petals: 16 },
];

export const MEADOW_MAX_TIER = MEADOW_CHAIN.length;
/** Petals for gathering a top-tier bouquet. */
export const BOUQUET_PETALS = 40;

export interface MeadowConfig {
  cols: number;
  rows: number;
}

export const DEFAULT_MEADOW: MeadowConfig = { cols: 5, rows: 6 };

/** Undo steps kept in memory. Plenty for "unlimited" in practice. */
export const MEADOW_UNDO_LIMIT = 200;

export type MeadowCell = number; // 0 = empty, otherwise tier

export type MeadowEvent =
  | { type: 'sow'; cell: number; tier: number }
  | { type: 'full' }
  | { type: 'move'; from: number; to: number }
  | { type: 'swap'; a: number; b: number }
  | { type: 'merge'; from: number; to: number; tier: number; petals: number; discovered: boolean }
  | { type: 'bouquet'; cell: number; petals: number }
  | { type: 'compost'; cell: number; tier: number; petals: number }
  | { type: 'invalid' }
  | { type: 'undo' };

export interface MeadowSave {
  cols: number;
  rows: number;
  cells: number[];
  rng: RngState;
  discovered: number[];
  merges: number;
  bouquets: number;
  sown: number;
  petalDebt?: number;
}

export class MeadowGame {
  readonly cols: number;
  readonly rows: number;
  private cells: number[];
  private rng: Rng;
  private discoveredSet: Set<number>;
  /**
   * Unlimited undo (capped for memory). Each step remembers how much debt the
   * action consumed and how many petals it paid out, so undoing any number of
   * steps adds exactly what those actions gave back to the debt.
   */
  private history: { cells: number[]; rng: RngState; merges: number; bouquets: number; sown: number; consumed: number; paid: number }[] = [];
  /**
   * Petals that were paid for an action the player then undid. They are
   * subtracted from future rewards, so undo can never be used to farm petals
   * and the wallet never goes negative.
   */
  private petalDebt = 0;
  merges = 0;
  bouquets = 0;
  sown = 0;

  constructor(config: MeadowConfig = DEFAULT_MEADOW, seed: string | RngState = Rng.randomSeed()) {
    if (config.cols < 2 || config.rows < 2 || config.cols * config.rows > 100) throw new RangeError('meadow size out of range');
    this.cols = config.cols;
    this.rows = config.rows;
    this.cells = new Array<number>(this.cols * this.rows).fill(0);
    this.rng = typeof seed === 'string' ? new Rng(`meadow:${seed}`) : Rng.fromState(seed);
    this.discoveredSet = new Set([1]);
  }

  static fromSave(s: MeadowSave): MeadowGame {
    const size = (v: unknown, d: number) => (Number.isInteger(v) && (v as number) >= 2 && (v as number) <= 10 ? (v as number) : d);
    const rngOk = isRecord(s.rng) && ['a', 'b', 'c', 'd'].every((k) => Number.isInteger((s.rng as unknown as Record<string, unknown>)[k]));
    const g = new MeadowGame({ cols: size(s.cols, DEFAULT_MEADOW.cols), rows: size(s.rows, DEFAULT_MEADOW.rows) }, rngOk ? s.rng : Rng.randomSeed());
    const n = g.cols * g.rows;
    const cells = Array.isArray(s.cells) ? s.cells : [];
    g.cells = Array.from({ length: n }, (_, i) => {
      const v = cells[i] ?? 0;
      return Number.isInteger(v) && v >= 0 && v <= MEADOW_MAX_TIER ? v : 0;
    });
    g.discoveredSet = new Set([1, ...(Array.isArray(s.discovered) ? s.discovered : []).filter((t) => Number.isInteger(t) && t >= 1 && t <= MEADOW_MAX_TIER)]);
    g.merges = Math.max(0, s.merges | 0);
    g.bouquets = Math.max(0, s.bouquets | 0);
    g.sown = Math.max(0, s.sown | 0);
    g.petalDebt = Math.max(0, (s.petalDebt ?? 0) | 0);
    return g;
  }

  toSave(): MeadowSave {
    return {
      cols: this.cols,
      rows: this.rows,
      cells: this.cells.slice(),
      rng: this.rng.state(),
      discovered: [...this.discoveredSet].sort((a, b) => a - b),
      merges: this.merges,
      bouquets: this.bouquets,
      sown: this.sown,
      petalDebt: this.petalDebt,
    };
  }

  get board(): readonly number[] {
    return this.cells;
  }

  get discovered(): readonly number[] {
    return [...this.discoveredSet].sort((a, b) => a - b);
  }

  get highestTier(): number {
    return Math.max(0, ...this.cells);
  }

  emptyCells(): number[] {
    const out: number[] = [];
    this.cells.forEach((v, i) => v === 0 && out.push(i));
    return out;
  }

  isFull(): boolean {
    return this.cells.every((v) => v !== 0);
  }

  /** True when no two plants share a tier (only bouquet/compost would help). */
  hasMergeAvailable(): boolean {
    const seen = new Set<number>();
    for (const v of this.cells) {
      if (v === 0 || v === MEADOW_MAX_TIER) continue;
      if (seen.has(v)) return true;
      seen.add(v);
    }
    return false;
  }

  /** Pairs of cells that can merge, for gentle hint glows. */
  mergeablePairs(): [number, number][] {
    const byTier = new Map<number, number[]>();
    this.cells.forEach((v, i) => {
      if (v > 0 && v < MEADOW_MAX_TIER) byTier.set(v, [...(byTier.get(v) ?? []), i]);
    });
    const out: [number, number][] = [];
    for (const list of byTier.values()) if (list.length >= 2) out.push([list[0]!, list[1]!]);
    return out;
  }

  private snapshot(): void {
    this.history.push({ cells: this.cells.slice(), rng: this.rng.state(), merges: this.merges, bouquets: this.bouquets, sown: this.sown, consumed: 0, paid: 0 });
    if (this.history.length > MEADOW_UNDO_LIMIT) this.history.shift();
  }

  /** Applies outstanding debt to a reward and records what was paid for undo. */
  private pay(amount: number): number {
    const fromDebt = Math.min(this.petalDebt, amount);
    this.petalDebt -= fromDebt;
    const paid = amount - fromDebt;
    const step = this.history[this.history.length - 1];
    if (step) {
      step.consumed += fromDebt;
      step.paid += paid;
    }
    return paid;
  }

  /** Sow a seed into a random empty cell (or a chosen one). 1 in 8 sow a sprout. */
  sow(cell?: number): MeadowEvent[] {
    const empty = this.emptyCells();
    if (empty.length === 0) return [{ type: 'full' }];
    if (cell !== undefined && this.cells[cell] !== 0) return [{ type: 'invalid' }];
    this.snapshot();
    const at = cell ?? this.rng.pick(empty);
    const tier = this.rng.chance(1 / 8) ? 2 : 1;
    this.cells[at] = tier;
    this.sown++;
    this.discoveredSet.add(tier);
    return [{ type: 'sow', cell: at, tier }];
  }

  /** Drag a plant from one cell onto another. Merges, moves or swaps. */
  drop(from: number, to: number): MeadowEvent[] {
    const n = this.cells.length;
    if (from === to || from < 0 || to < 0 || from >= n || to >= n) return [{ type: 'invalid' }];
    const a = this.cells[from]!;
    const b = this.cells[to]!;
    if (a === 0) return [{ type: 'invalid' }];
    this.snapshot();
    if (b === 0) {
      this.cells[to] = a;
      this.cells[from] = 0;
      return [{ type: 'move', from, to }];
    }
    if (a === b && a < MEADOW_MAX_TIER) {
      const tier = a + 1;
      this.cells[to] = tier;
      this.cells[from] = 0;
      this.merges++;
      const discovered = !this.discoveredSet.has(tier);
      this.discoveredSet.add(tier);
      const info = MEADOW_CHAIN[tier - 1]!;
      // First discovery pays 3x, later merges pay the base amount.
      const petals = this.pay(discovered ? info.petals * 3 : info.petals);
      return [{ type: 'merge', from, to, tier, petals, discovered }];
    }
    this.cells[to] = a;
    this.cells[from] = b;
    return [{ type: 'swap', a: from, b: to }];
  }

  /** Gather a top-tier bloom into a bouquet: frees the cell and pays petals. */
  gather(cell: number): MeadowEvent[] {
    if (this.cells[cell] !== MEADOW_MAX_TIER) return [{ type: 'invalid' }];
    this.snapshot();
    this.cells[cell] = 0;
    this.bouquets++;
    return [{ type: 'bouquet', cell, petals: this.pay(BOUQUET_PETALS) }];
  }

  /** Return a plant to the soil. Never punishing: pays back a little. */
  compost(cell: number): MeadowEvent[] {
    const tier = this.cells[cell];
    if (!tier) return [{ type: 'invalid' }];
    this.snapshot();
    this.cells[cell] = 0;
    return [{ type: 'compost', cell, tier, petals: this.pay(Math.floor(tier / 2)) }];
  }

  /** One step of undo (the last action). Petals already earned are kept. */
  undo(): MeadowEvent[] {
    const step = this.history.pop();
    if (!step) return [];
    this.cells = step.cells;
    this.rng = Rng.fromState(step.rng);
    this.merges = step.merges;
    this.bouquets = step.bouquets;
    this.sown = step.sown;
    // Give back the debt the action consumed, and owe what it paid out.
    this.petalDebt += step.consumed + step.paid;
    return [{ type: 'undo' }];
  }

  canUndo(): boolean {
    return this.history.length > 0;
  }
}
