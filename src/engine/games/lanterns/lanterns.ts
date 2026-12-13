/**
 * Lantern Links: draw paths that connect each pair of matching lanterns.
 * Paths cannot cross. Connecting every pair lights the garden; also filling
 * every cell earns a quiet "perfect" glow. No timer, unlimited undo.
 *
 * Generation: a random Hamiltonian path over the whole grid (backbite moves)
 * is cut into segments; the segment ends become lanterns. That guarantees at
 * least one solution that fills the board.
 */
import { Rng } from '../../core/rng';

export const LANTERN_COLORS = [
  { id: 0, name: 'Ember', hex: '#FF8A65', symbol: '●' },
  { id: 1, name: 'Jade', hex: '#66BB6A', symbol: '▲' },
  { id: 2, name: 'Sky', hex: '#4FC3F7', symbol: '■' },
  { id: 3, name: 'Honey', hex: '#FFD54F', symbol: '◆' },
  { id: 4, name: 'Plum', hex: '#BA68C8', symbol: '★' },
  { id: 5, name: 'Rose', hex: '#F06292', symbol: '♥' },
  { id: 6, name: 'Mint', hex: '#4DB6AC', symbol: '✚' },
  { id: 7, name: 'Dusk', hex: '#7986CB', symbol: '▼' },
  { id: 8, name: 'Peach', hex: '#FFB74D', symbol: '◇' },
  { id: 9, name: 'Lime', hex: '#AED581', symbol: '○' },
  { id: 10, name: 'Snow', hex: '#ECEFF1', symbol: '✦' },
  { id: 11, name: 'Clay', hex: '#A1887F', symbol: '☾' },
] as const;

export interface LanternParams {
  width: number;
  height: number;
  pairs: number;
}

export interface LanternPuzzle {
  seed: string;
  width: number;
  height: number;
  /** endpoints[color] = [cellA, cellB]; cell = row * width + col */
  endpoints: [number, number][];
  /** One known full-fill solution, per colour from endpoints[c][0] to [1]. */
  solution: number[][];
}

export function lanternParamsForLevel(level: number): LanternParams {
  const l = Math.max(1, Math.floor(level));
  const size = Math.min(9, 5 + Math.floor((l - 1) / 6)); // 5x5 .. 9x9
  const base = size - 1; // 5x5 -> 4 pairs
  const pairs = Math.min(LANTERN_COLORS.length, base + ((l - 1) % 3 === 2 ? 1 : 0));
  return { width: size, height: size, pairs };
}

// ---------------------------------------------------------------- grid helpers

export function neighbors(cell: number, w: number, h: number): number[] {
  const r = Math.floor(cell / w);
  const c = cell % w;
  const out: number[] = [];
  if (r > 0) out.push(cell - w);
  if (r < h - 1) out.push(cell + w);
  if (c > 0) out.push(cell - 1);
  if (c < w - 1) out.push(cell + 1);
  return out;
}

export function isAdjacent(a: number, b: number, w: number): boolean {
  const ra = Math.floor(a / w),
    ca = a % w,
    rb = Math.floor(b / w),
    cb = b % w;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

/** Random Hamiltonian path covering the full grid, via backbite moves. */
export function randomHamiltonianPath(w: number, h: number, rng: Rng, steps = w * h * 40): number[] {
  let path: number[] = [];
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) path.push(r * w + (r % 2 === 0 ? c : w - 1 - c));
  }
  const pos = new Int32Array(w * h);
  const reindex = () => path.forEach((cell, i) => (pos[cell] = i));
  reindex();
  for (let s = 0; s < steps; s++) {
    const atStart = rng.chance(0.5);
    const end = atStart ? path[0]! : path[path.length - 1]!;
    const n = rng.pick(neighbors(end, w, h));
    const i = pos[n]!;
    if (atStart) {
      if (i === 1) continue;
      path = path.slice(0, i).reverse().concat(path.slice(i));
    } else {
      if (i === path.length - 2) continue;
      path = path.slice(0, i + 1).concat(path.slice(i + 1).reverse());
    }
    reindex();
  }
  return path;
}

export function generateLanternPuzzle(seed: string, params: LanternParams): LanternPuzzle {
  const { width: w, height: h, pairs } = params;
  const cells = w * h;
  if (w < 3 || h < 3 || w > 12 || h > 12) throw new RangeError('grid size out of range');
  if (pairs < 2 || pairs > LANTERN_COLORS.length || pairs * 3 > cells) throw new RangeError('pairs out of range');
  const rng = new Rng(`lantern:${seed}`);

  for (let attempt = 0; attempt < 400; attempt++) {
    const path = randomHamiltonianPath(w, h, rng);
    // Random segment lengths >= 3 that add up to the full path.
    const lengths = new Array<number>(pairs).fill(3);
    for (let left = cells - pairs * 3; left > 0; left--) lengths[rng.int(0, pairs - 1)]!++;
    rng.shuffle(lengths);
    // Avoid one huge snake dominating the board.
    if (Math.max(...lengths) > Math.ceil(cells / 2)) continue;

    const solution: number[][] = [];
    let at = 0;
    for (const len of lengths) {
      solution.push(path.slice(at, at + len));
      at += len;
    }
    // Lanterns that sit next to each other are a trivial pair; reroll.
    if (solution.some((seg) => isAdjacent(seg[0]!, seg[seg.length - 1]!, w))) continue;
    const endpoints = solution.map((seg) => [seg[0]!, seg[seg.length - 1]!] as [number, number]);
    return { seed, width: w, height: h, endpoints, solution };
  }
  throw new Error(`could not generate a Lantern Links board for seed ${seed}`);
}

export function validateLanternPuzzle(p: LanternPuzzle): string | null {
  const cells = p.width * p.height;
  const seen = new Set<number>();
  for (const [a, b] of p.endpoints) {
    for (const x of [a, b]) {
      if (!Number.isInteger(x) || x < 0 || x >= cells) return 'endpoint out of range';
      if (seen.has(x)) return 'two lanterns on one cell';
      seen.add(x);
    }
  }
  if (p.solution.length !== p.endpoints.length) return 'solution/endpoints length mismatch';
  return null;
}

// ---------------------------------------------------------------- session

export type LanternEvent =
  | { type: 'step'; color: number; cell: number }
  | { type: 'backtrack'; color: number; cell: number }
  | { type: 'blocked'; cell: number }
  | { type: 'connect'; color: number }
  | { type: 'disconnect'; color: number }
  | { type: 'cut'; color: number }
  | { type: 'solved'; perfect: boolean; moves: number }
  | { type: 'hint'; color: number }
  | { type: 'undo' }
  | { type: 'restart' };

export interface LanternSave {
  puzzle: LanternPuzzle;
  paths: number[][];
  moves: number;
  hintsUsed: number;
}

type Paths = number[][]; // paths[color] = ordered cells starting at one endpoint ([] = none)

export class LanternGame {
  private committed: Paths;
  private history: { paths: Paths; moves: number }[] = [];
  private endpointColor = new Map<number, number>();
  private drag: { color: number; path: number[]; before: Paths } | null = null;
  private wasSolved = false;
  moves = 0;
  hintsUsed = 0;

  constructor(readonly puzzle: LanternPuzzle) {
    const err = validateLanternPuzzle(puzzle);
    if (err) throw new Error(`invalid Lantern puzzle: ${err}`);
    puzzle.endpoints.forEach(([a, b], color) => {
      this.endpointColor.set(a, color);
      this.endpointColor.set(b, color);
    });
    this.committed = puzzle.endpoints.map(() => []);
  }

  static fromSave(s: LanternSave): LanternGame {
    const g = new LanternGame(s.puzzle);
    // Only accept saved paths that are still structurally valid.
    (Array.isArray(s.paths) ? s.paths : []).forEach((p, color) => {
      if (color < g.committed.length && Array.isArray(p) && g.isValidPath(color, p)) g.committed[color] = p.slice();
    });
    g.removeOverlaps(g.committed);
    g.moves = Math.max(0, s.moves | 0);
    g.hintsUsed = Math.max(0, s.hintsUsed | 0);
    g.wasSolved = g.solved;
    return g;
  }

  toSave(): LanternSave {
    return { puzzle: this.puzzle, paths: this.committed.map((p) => p.slice()), moves: this.moves, hintsUsed: this.hintsUsed };
  }

  get width(): number {
    return this.puzzle.width;
  }
  get height(): number {
    return this.puzzle.height;
  }
  get colors(): number {
    return this.puzzle.endpoints.length;
  }

  /** Paths as they should be drawn right now (includes an active drag). */
  get paths(): readonly (readonly number[])[] {
    return this.drag ? this.viewDuringDrag() : this.committed;
  }

  get activeColor(): number | null {
    return this.drag?.color ?? null;
  }

  lanternAt(cell: number): number | undefined {
    return this.endpointColor.get(cell);
  }

  /** Colour occupying each cell (-1 = empty), for rendering. */
  grid(): Int16Array {
    const g = new Int16Array(this.width * this.height).fill(-1);
    for (const [cell, color] of this.endpointColor) g[cell] = color;
    this.paths.forEach((p, color) => p.forEach((cell) => (g[cell] = color)));
    return g;
  }

  isConnected(color: number, paths: readonly (readonly number[])[] = this.paths): boolean {
    const p = paths[color];
    if (!p || p.length < 2) return false;
    const [a, b] = this.puzzle.endpoints[color]!;
    const s = p[0]!,
      e = p[p.length - 1]!;
    return (s === a && e === b) || (s === b && e === a);
  }

  connectedCount(): number {
    let n = 0;
    for (let c = 0; c < this.colors; c++) if (this.isConnected(c)) n++;
    return n;
  }

  /** Fraction of cells covered by paths or lanterns. */
  fill(): number {
    const g = this.grid();
    let n = 0;
    for (const v of g) if (v >= 0) n++;
    return n / g.length;
  }

  get solved(): boolean {
    for (let c = 0; c < this.colors; c++) if (!this.isConnected(c, this.committed)) return false;
    return true;
  }

  get perfect(): boolean {
    return this.solved && this.fill() === 1;
  }

  // ---- drag lifecycle -------------------------------------------------

  /** Start drawing from a lantern or from any cell of an existing path. */
  beginDrag(cell: number): boolean {
    this.drag = null;
    const lantern = this.endpointColor.get(cell);
    if (lantern !== undefined) {
      this.drag = { color: lantern, path: [cell], before: this.clonePaths(this.committed) };
      return true;
    }
    for (let color = 0; color < this.colors; color++) {
      const p = this.committed[color]!;
      const i = p.indexOf(cell);
      if (i >= 0) {
        this.drag = { color, path: p.slice(0, i + 1), before: this.clonePaths(this.committed) };
        return true;
      }
    }
    return false;
  }

  /**
   * Move the finger to `cell`. Straight skips along a row or column are filled
   * in, so fast swipes still feel right. Returns feedback events.
   */
  dragTo(cell: number): LanternEvent[] {
    const d = this.drag;
    if (!d) return [];
    if (!Number.isInteger(cell) || cell < 0 || cell >= this.width * this.height) return [];
    const head = d.path[d.path.length - 1]!;
    if (cell === head) return [];
    const w = this.width;
    const steps: number[] = [];
    if (isAdjacent(head, cell, w)) steps.push(cell);
    else {
      const hr = Math.floor(head / w),
        hc = head % w,
        tr = Math.floor(cell / w),
        tc = cell % w;
      if (hr === tr) for (let c = hc; c !== tc; ) steps.push(hr * w + (c += Math.sign(tc - hc)));
      else if (hc === tc) for (let r = hr; r !== tr; ) steps.push((r += Math.sign(tr - hr)) * w + hc);
      else return [];
    }
    const events: LanternEvent[] = [];
    for (const s of steps) {
      const e = this.step(s);
      events.push(...e);
      if (e.some((x) => x.type === 'blocked')) break;
    }
    return events;
  }

  private step(cell: number): LanternEvent[] {
    const d = this.drag!;
    const color = d.color;
    const idx = d.path.indexOf(cell);
    if (idx >= 0) {
      d.path.length = idx + 1;
      return [{ type: 'backtrack', color, cell }];
    }
    const [a, b] = this.puzzle.endpoints[color]!;
    const start = d.path[0]!;
    const head = d.path[d.path.length - 1]!;
    const target = start === a ? b : start === b ? a : -1;
    // A finished path cannot keep growing past its lantern.
    if (d.path.length > 1 && head === target) return [{ type: 'blocked', cell }];
    const owner = this.endpointColor.get(cell);
    if (owner !== undefined && owner !== color) return [{ type: 'blocked', cell }];
    if (owner === color && cell !== target) return [{ type: 'blocked', cell }];
    // A drag that started mid-path must keep its original starting lantern.
    if (start !== a && start !== b) return [{ type: 'blocked', cell }];
    d.path.push(cell);
    const events: LanternEvent[] = [{ type: 'step', color, cell }];
    if (cell === target) events.push({ type: 'connect', color });
    return events;
  }

  /** Commit the drag. Returns events such as cuts, connections and solved. */
  endDrag(): LanternEvent[] {
    const d = this.drag;
    if (!d) return [];
    const next = this.viewDuringDrag();
    this.drag = null;
    if (this.samePaths(next, d.before)) return [];
    const events: LanternEvent[] = [];
    for (let c = 0; c < this.colors; c++) {
      if (c === d.color) continue;
      if ((d.before[c]?.length ?? 0) !== (next[c]?.length ?? 0)) events.push({ type: 'cut', color: c });
      if (this.isConnected(c, d.before) && !this.isConnected(c, next)) events.push({ type: 'disconnect', color: c });
    }
    if (this.isConnected(d.color, d.before) && !this.isConnected(d.color, next)) events.push({ type: 'disconnect', color: d.color });
    this.history.push({ paths: d.before, moves: this.moves });
    this.committed = next;
    this.moves++;
    events.push(...this.solvedEvents());
    return events;
  }

  cancelDrag(): void {
    this.drag = null;
  }

  private solvedEvents(): LanternEvent[] {
    const s = this.solved;
    const out: LanternEvent[] = [];
    if (s && !this.wasSolved) out.push({ type: 'solved', perfect: this.perfect, moves: this.moves });
    this.wasSolved = s;
    return out;
  }

  private viewDuringDrag(): Paths {
    const d = this.drag!;
    const occupied = new Set(d.path);
    const out = this.clonePaths(d.before);
    out[d.color] = d.path.length > 1 ? d.path.slice() : [];
    for (let c = 0; c < out.length; c++) {
      if (c === d.color) continue;
      const p = out[c]!;
      const cut = p.findIndex((cell) => occupied.has(cell));
      if (cut >= 0) out[c] = cut <= 1 ? [] : p.slice(0, cut);
    }
    return out;
  }

  // ---- other actions --------------------------------------------------

  clearColor(color: number): LanternEvent[] {
    if (!this.committed[color]?.length) return [];
    this.history.push({ paths: this.clonePaths(this.committed), moves: this.moves });
    this.committed[color] = [];
    this.moves++;
    this.wasSolved = this.solved;
    return [{ type: 'disconnect', color }];
  }

  undo(): LanternEvent[] {
    const prev = this.history.pop();
    if (!prev) return [];
    this.drag = null;
    this.committed = prev.paths;
    this.moves = prev.moves;
    this.wasSolved = this.solved;
    return [{ type: 'undo' }];
  }

  canUndo(): boolean {
    return this.history.length > 0;
  }

  restart(): LanternEvent[] {
    this.history = [];
    this.drag = null;
    this.committed = this.puzzle.endpoints.map(() => []);
    this.moves = 0;
    this.wasSolved = false;
    return [{ type: 'restart' }];
  }

  /** Lays down one colour from the known solution, preferring unfinished ones. */
  hint(): LanternEvent[] {
    if (this.solved) return [];
    const sol = this.puzzle.solution;
    let pick = -1;
    for (let c = 0; c < this.colors; c++) {
      if (!this.isConnected(c, this.committed)) {
        pick = c;
        break;
      }
    }
    if (pick < 0) {
      // Everything connected but not solved should not happen; fall back to any mismatch.
      pick = sol.findIndex((s, c) => s.join() !== this.committed[c]!.join());
      if (pick < 0) return [];
    }
    this.history.push({ paths: this.clonePaths(this.committed), moves: this.moves });
    const path = sol[pick]!.slice();
    const occupied = new Set(path);
    this.committed[pick] = path;
    for (let c = 0; c < this.colors; c++) {
      if (c === pick) continue;
      const p = this.committed[c]!;
      const cut = p.findIndex((cell) => occupied.has(cell));
      if (cut >= 0) this.committed[c] = cut <= 1 ? [] : p.slice(0, cut);
    }
    this.hintsUsed++;
    this.moves++;
    return [{ type: 'hint', color: pick }, { type: 'connect', color: pick }, ...this.solvedEvents()];
  }

  // ---- helpers ----------------------------------------------------------

  private isValidPath(color: number, p: readonly number[]): boolean {
    if (p.length === 0) return true;
    const [a, b] = this.puzzle.endpoints[color] ?? [-1, -1];
    if (p[0] !== a && p[0] !== b) return false;
    const seen = new Set<number>();
    for (let i = 0; i < p.length; i++) {
      const cell = p[i]!;
      if (!Number.isInteger(cell) || cell < 0 || cell >= this.width * this.height || seen.has(cell)) return false;
      seen.add(cell);
      const owner = this.endpointColor.get(cell);
      if (owner !== undefined && owner !== color) return false;
      if (i > 0 && !isAdjacent(p[i - 1]!, cell, this.width)) return false;
      if (i > 0 && i < p.length - 1 && owner === color) return false;
    }
    return true;
  }

  private removeOverlaps(paths: Paths): void {
    const taken = new Set<number>();
    paths.forEach((p, c) => {
      const cut = p.findIndex((cell) => taken.has(cell));
      if (cut >= 0) paths[c] = cut <= 1 ? [] : p.slice(0, cut);
      paths[c]!.forEach((cell) => taken.add(cell));
    });
  }

  private clonePaths(p: Paths): Paths {
    return p.map((x) => x.slice());
  }

  private samePaths(a: Paths, b: Paths): boolean {
    return a.length === b.length && a.every((p, i) => p.join() === b[i]!.join());
  }
}
