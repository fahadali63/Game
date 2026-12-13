/**
 * Tide Pools: a calm sorting puzzle. Pour sea glass between rock pools until
 * every pool holds one colour. No timer, unlimited undo, always solvable.
 *
 * Rules
 * - A pool holds up to `capacity` pieces (bottom -> top).
 * - You may pour from A to B when A is not empty and B has room, and B is empty
 *   or B's top colour equals A's top colour.
 * - A pour moves the whole run of same coloured pieces on top of A, limited by
 *   the free space in B.
 * - Solved when every pool is empty or full of a single colour.
 */
import { Rng } from '../../core/rng';

export type TideDifficulty = 'gentle' | 'easy' | 'medium' | 'deep' | 'vast';

export interface TideParams {
  colors: number;
  capacity: number;
  empties: number;
}

export const TIDE_DIFFICULTY: Record<TideDifficulty, TideParams> = {
  gentle: { colors: 3, capacity: 4, empties: 2 },
  easy: { colors: 5, capacity: 4, empties: 2 },
  medium: { colors: 7, capacity: 4, empties: 2 },
  deep: { colors: 9, capacity: 4, empties: 2 },
  vast: { colors: 12, capacity: 4, empties: 2 },
};

/** Colours of sea glass. `symbol` is shown when colour-blind symbols are on. */
export const SEA_GLASS = [
  { id: 0, name: 'Coral', hex: '#F28B82', symbol: '●' },
  { id: 1, name: 'Kelp', hex: '#81C995', symbol: '▲' },
  { id: 2, name: 'Lagoon', hex: '#78D9EC', symbol: '■' },
  { id: 3, name: 'Sand', hex: '#FDD663', symbol: '◆' },
  { id: 4, name: 'Urchin', hex: '#C58AF9', symbol: '★' },
  { id: 5, name: 'Deep', hex: '#4E7AC7', symbol: '✚' },
  { id: 6, name: 'Shell', hex: '#FCAD70', symbol: '♥' },
  { id: 7, name: 'Foam', hex: '#E8EAED', symbol: '○' },
  { id: 8, name: 'Moss', hex: '#5E8C61', symbol: '▼' },
  { id: 9, name: 'Pearl', hex: '#F6AEA9', symbol: '◇' },
  { id: 10, name: 'Driftwood', hex: '#A1887F', symbol: '☾' },
  { id: 11, name: 'Ink', hex: '#5F6368', symbol: '✦' },
] as const;

export interface TidePuzzle {
  seed: string;
  colors: number;
  capacity: number;
  /** Initial pools, bottom -> top. Empty pools are []. */
  pools: number[][];
}

export interface TideMove {
  from: number;
  to: number;
  color: number;
  amount: number;
}

export type Pools = readonly (readonly number[])[];

// ---------------------------------------------------------------- rules

export function topColor(pool: readonly number[]): number | undefined {
  return pool[pool.length - 1];
}

/** Length of the run of identical colours on top of the pool. */
export function topRun(pool: readonly number[]): number {
  const n = pool.length;
  if (n === 0) return 0;
  const c = pool[n - 1];
  let run = 1;
  while (run < n && pool[n - 1 - run] === c) run++;
  return run;
}

export function isUniform(pool: readonly number[]): boolean {
  return pool.length > 0 && topRun(pool) === pool.length;
}

export function isPoolComplete(pool: readonly number[], capacity: number): boolean {
  return pool.length === capacity && isUniform(pool);
}

/** Pieces a pour would move, or 0 when the pour is not allowed. */
export function pourAmount(pools: Pools, from: number, to: number, capacity: number): number {
  if (from === to) return 0;
  const a = pools[from];
  const b = pools[to];
  if (!a || !b || a.length === 0 || b.length >= capacity) return 0;
  const c = topColor(a)!;
  if (b.length > 0 && topColor(b) !== c) return 0;
  return Math.min(topRun(a), capacity - b.length);
}

export function applyPour(pools: Pools, from: number, to: number, capacity: number): { pools: number[][]; move: TideMove } | null {
  const amount = pourAmount(pools, from, to, capacity);
  if (amount === 0) return null;
  const next = pools.map((p) => p.slice());
  const color = topColor(next[from]!)!;
  next[from]!.length -= amount;
  for (let i = 0; i < amount; i++) next[to]!.push(color);
  return { pools: next, move: { from, to, color, amount } };
}

export function isSolved(pools: Pools, capacity: number): boolean {
  return pools.every((p) => p.length === 0 || isPoolComplete(p, capacity));
}

/** Validates structure: counts per colour must equal capacity. */
export function validatePuzzle(p: TidePuzzle): string | null {
  if (p.capacity < 2 || p.capacity > 8) return 'capacity out of range';
  if (p.colors < 1 || p.colors > SEA_GLASS.length) return 'colors out of range';
  const counts = new Array<number>(p.colors).fill(0);
  for (const pool of p.pools) {
    if (pool.length > p.capacity) return 'pool over capacity';
    for (const c of pool) {
      if (!Number.isInteger(c) || c < 0 || c >= p.colors) return `bad colour ${c}`;
      counts[c]!++;
    }
  }
  if (counts.some((n) => n !== p.capacity)) return 'each colour must appear exactly `capacity` times';
  return null;
}

// ---------------------------------------------------------------- solver

export type SolveResult =
  | { status: 'solved'; moves: { from: number; to: number }[] }
  | { status: 'unsolvable' }
  | { status: 'unknown' };

function exactKey(pools: Pools): string {
  return pools.map((p) => p.join(',')).join('|');
}

function canonicalKey(pools: Pools): string {
  return pools
    .map((p) => p.join(','))
    .sort()
    .join('|');
}

/**
 * Depth first search with a visited set on the canonical (order independent)
 * state. Not guaranteed shortest, but fast; used for generation and hints.
 */
export function solve(pools: Pools, capacity: number, maxNodes = 150_000): SolveResult {
  const visited = new Set<string>();
  const path: { from: number; to: number }[] = [];
  let nodes = 0;
  let exhausted = false;

  const dfs = (state: number[][]): boolean => {
    if (isSolved(state, capacity)) return true;
    if (++nodes > maxNodes) {
      exhausted = true;
      return false;
    }
    const key = canonicalKey(state);
    if (visited.has(key)) return false;
    visited.add(key);

    const candidates: { from: number; to: number; score: number }[] = [];
    const firstEmpty = state.findIndex((p) => p.length === 0);
    for (let from = 0; from < state.length; from++) {
      const a = state[from]!;
      if (a.length === 0 || isPoolComplete(a, capacity)) continue;
      const uniform = isUniform(a);
      for (let to = 0; to < state.length; to++) {
        if (to === from) continue;
        const b = state[to]!;
        if (b.length === 0) {
          // Pointless: moving a pool that is already one colour into an empty pool.
          if (uniform) continue;
          if (to !== firstEmpty) continue; // empties are interchangeable
        }
        const amt = pourAmount(state, from, to, capacity);
        if (amt === 0) continue;
        // Prefer moves that finish runs / build on matching tops.
        let score = b.length > 0 ? 10 : 0;
        if (amt === topRun(a)) score += 5;
        if (b.length + amt === capacity && (b.length === 0 || isUniform(b))) score += 20;
        candidates.push({ from, to, score });
      }
    }
    candidates.sort((x, y) => y.score - x.score);
    for (const c of candidates) {
      const r = applyPour(state, c.from, c.to, capacity)!;
      path.push({ from: c.from, to: c.to });
      if (dfs(r.pools)) return true;
      path.pop();
      if (exhausted) return false;
    }
    return false;
  };

  const ok = dfs(pools.map((p) => p.slice()));
  if (ok) return { status: 'solved', moves: path.slice() };
  return exhausted ? { status: 'unknown' } : { status: 'unsolvable' };
}

// ---------------------------------------------------------------- generator

export function tideParamsForLevel(level: number): TideParams {
  // A slow, gentle ramp: 3 colours for the first levels, never more than 12.
  const colors = Math.min(12, 3 + Math.floor(Math.max(0, level - 1) / 4));
  return { colors, capacity: 4, empties: 2 };
}

export function generateTidePuzzle(seed: string, params: TideParams): TidePuzzle {
  const { colors, capacity, empties } = params;
  if (colors < 1 || colors > SEA_GLASS.length) throw new RangeError('colors out of range');
  const rng = new Rng(`tide:${seed}`);
  for (let attempt = 0; attempt < 200; attempt++) {
    const units: number[] = [];
    for (let c = 0; c < colors; c++) for (let i = 0; i < capacity; i++) units.push(c);
    rng.shuffle(units);
    const pools: number[][] = [];
    for (let i = 0; i < colors; i++) pools.push(units.slice(i * capacity, (i + 1) * capacity));
    for (let i = 0; i < empties; i++) pools.push([]);

    // Reject boards that start too tidy: no pool may already be complete, and
    // avoid long runs that make the level trivial.
    if (pools.some((p) => isPoolComplete(p, capacity))) continue;
    const runs = pools.reduce((s, p) => s + (p.length > 0 && topRun(p) >= capacity - 1 ? 1 : 0), 0);
    if (colors > 2 && runs > Math.max(1, Math.floor(colors / 4))) continue;

    const r = solve(pools, capacity);
    if (r.status === 'solved') return { seed, colors, capacity, pools };
  }
  throw new Error(`could not generate a solvable Tide Pools board for seed ${seed}`);
}

// ---------------------------------------------------------------- session

export type TideEvent =
  | { type: 'pour'; move: TideMove }
  | { type: 'poolComplete'; pool: number; color: number }
  | { type: 'solved'; moves: number }
  | { type: 'invalid'; from: number; to: number }
  | { type: 'undo'; move: TideMove }
  | { type: 'restart' };

export type TideHint =
  | { kind: 'move'; from: number; to: number }
  | { kind: 'undo'; steps: number }
  | { kind: 'solved' }
  | { kind: 'none' };

export interface TideSave {
  puzzle: TidePuzzle;
  moves: { from: number; to: number }[];
  hintsUsed: number;
}

export class TidePoolsGame {
  private pools: number[][];
  private stack: TideMove[] = [];
  private plan: { keys: string[]; moves: { from: number; to: number }[] } | null = null;
  hintsUsed = 0;

  constructor(readonly puzzle: TidePuzzle) {
    const err = validatePuzzle(puzzle);
    if (err) throw new Error(`invalid Tide Pools puzzle: ${err}`);
    this.pools = puzzle.pools.map((p) => p.slice());
  }

  static fromSave(save: TideSave): TidePoolsGame {
    const g = new TidePoolsGame(save.puzzle);
    for (const m of save.moves) {
      if (!g.pour(m.from, m.to).ok) break; // stop at the first move that no longer applies
    }
    g.hintsUsed = Math.max(0, save.hintsUsed | 0);
    return g;
  }

  toSave(): TideSave {
    return {
      puzzle: this.puzzle,
      moves: this.stack.map((m) => ({ from: m.from, to: m.to })),
      hintsUsed: this.hintsUsed,
    };
  }

  get capacity(): number {
    return this.puzzle.capacity;
  }

  get state(): Pools {
    return this.pools;
  }

  get moveCount(): number {
    return this.stack.length;
  }

  get solved(): boolean {
    return isSolved(this.pools, this.capacity);
  }

  canPour(from: number, to: number): boolean {
    return !this.solved && pourAmount(this.pools, from, to, this.capacity) > 0;
  }

  /** Pools that the selected pool can pour into (for highlighting targets). */
  targetsFor(from: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.pools.length; i++) if (this.canPour(from, i)) out.push(i);
    return out;
  }

  pour(from: number, to: number): { ok: boolean; events: TideEvent[] } {
    if (this.solved) return { ok: false, events: [] };
    const r = applyPour(this.pools, from, to, this.capacity);
    if (!r) return { ok: false, events: [{ type: 'invalid', from, to }] };
    this.pools = r.pools;
    this.stack.push(r.move);
    const events: TideEvent[] = [{ type: 'pour', move: r.move }];
    const target = this.pools[to]!;
    if (isPoolComplete(target, this.capacity)) events.push({ type: 'poolComplete', pool: to, color: r.move.color });
    if (this.solved) events.push({ type: 'solved', moves: this.stack.length });
    return { ok: true, events };
  }

  undo(): { ok: boolean; events: TideEvent[] } {
    const m = this.stack.pop();
    if (!m) return { ok: false, events: [] };
    const next = this.pools.map((p) => p.slice());
    next[m.to]!.length -= m.amount;
    for (let i = 0; i < m.amount; i++) next[m.from]!.push(m.color);
    this.pools = next;
    return { ok: true, events: [{ type: 'undo', move: m }] };
  }

  restart(): TideEvent[] {
    this.pools = this.puzzle.pools.map((p) => p.slice());
    this.stack = [];
    return [{ type: 'restart' }];
  }

  /**
   * Suggests the next move. If the player has painted themselves into a
   * corner, suggests how many steps to undo instead (never a dead end).
   */
  hint(maxNodes = 150_000): TideHint {
    if (this.solved) return { kind: 'solved' };
    this.hintsUsed++;
    // Follow one cached plan while the player follows it, so consecutive
    // hints always make progress (a fresh search could suggest undoing the
    // previous hint, which made hints ping-pong).
    const key = exactKey(this.pools);
    const cached = this.plan?.keys.indexOf(key) ?? -1;
    if (this.plan && cached >= 0 && cached < this.plan.moves.length) return { kind: 'move', ...this.plan.moves[cached]! };
    const now = solve(this.pools, this.capacity, maxNodes);
    if (now.status === 'solved' && now.moves[0]) {
      const keys: string[] = [];
      let state: number[][] = this.pools.map((p) => p.slice());
      for (const m of now.moves) {
        keys.push(exactKey(state));
        state = applyPour(state, m.from, m.to, this.capacity)!.pools;
      }
      this.plan = { keys, moves: now.moves };
      return { kind: 'move', ...now.moves[0] };
    }
    // Walk back through history until the position is solvable again.
    const probe = new TidePoolsGame(this.puzzle);
    const replay = this.stack.map((m) => ({ from: m.from, to: m.to }));
    for (let back = 1; back <= replay.length; back++) {
      probe.restart();
      for (const m of replay.slice(0, replay.length - back)) probe.pour(m.from, m.to);
      if (solve(probe.pools, this.capacity, maxNodes).status === 'solved') return { kind: 'undo', steps: back };
    }
    return { kind: 'undo', steps: replay.length };
  }
}
