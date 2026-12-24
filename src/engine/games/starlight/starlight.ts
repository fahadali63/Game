/**
 * Starlight: a calm picross (nonogram). Light stars on a night-sky grid from
 * the row and column clues to reveal a constellation picture.
 *
 * Rules
 * - Each clue lists the lengths of the runs of stars in that row/column, in
 *   order, with at least one dark cell between runs. An empty clue ([]) means
 *   the line holds no stars (the UI shows it as "0").
 * - Cells are 'empty' (untouched), 'star' (filled) or 'dark' (the player's own
 *   "no star here" note). Dark marks are only notes: they never count against
 *   the player and are ignored by `solved`.
 * - Solved when the stars exactly match the picture.
 *
 * Every puzzle is uniquely solvable by line logic alone (no guessing): the
 * line solver below (per-line intersection of all placements, iterated to a
 * fixpoint) must determine every cell. Authored pictures are verified in the
 * tests; generated "wandering stars" patterns are repaired until they pass.
 *
 * No timer, no mistakes counter, unlimited undo and hints. `mistakes()` is an
 * optional "gentle check" the UI only shows when the player asks for it.
 */
import { Rng } from '../../core/rng';
import { History } from '../../core/undo';
import { dict, hasOwn, isRecord } from '../../core/util';

// ---------------------------------------------------------------- catalogue

export interface Constellation {
  id: string;
  name: string;
  /** ASCII bitmap, '#' = star, '.' = dark sky. All rows have equal length. */
  rows: readonly string[];
}

/**
 * Hand-authored pictures, ordered by size (5x5, 7x7, 10x10, 12x12). Levels
 * 1..16 walk through them in this order; every one is line-solvable.
 */
export const CONSTELLATIONS: readonly Constellation[] = [
  // ---- 5x5
  { id: 'crescent', name: 'Crescent', rows: ['.###.', '##..#', '#....', '##..#', '.###.'] },
  { id: 'leaf', name: 'Leaf', rows: ['..###', '.##.#', '##.##', '#.##.', '#....'] },
  { id: 'shell', name: 'Shell', rows: ['.###.', '#.#.#', '#.#.#', '#####', '.###.'] },
  { id: 'lantern', name: 'Lantern', rows: ['..#..', '#####', '#.#.#', '#####', '.###.'] },
  // ---- 7x7
  { id: 'snail', name: 'Snail', rows: ['...###.', '..#...#', '..#.#.#', '..#..##', '#..###.', '#######', '.......'] },
  { id: 'teapot', name: 'Teapot', rows: ['...#...', '.#####.', '#######', '#.###.#', '.#####.', '..###..', '.#####.'] },
  { id: 'little-bear', name: 'Little Bear', rows: ['##.....', '.#.....', '.##....', '..##...', '...####', '...#..#', '...####'] },
  { id: 'pine', name: 'Pine', rows: ['...#...', '..###..', '.#####.', '..###..', '.#####.', '#######', '...#...'] },
  // ---- 10x10
  {
    id: 'koi',
    name: 'Koi',
    rows: ['..........', '....###...', '..#######.', '.###.#####', '##########', '.#########', '..######..', '...####...', '..##..##..', '.##....##.'],
  },
  {
    id: 'mountain',
    name: 'Mountain',
    rows: ['....#.....', '...###....', '...####...', '..##.##.#.', '.##...####', '.##..#####', '##########', '##########', '..........', '##########'],
  },
  {
    id: 'wave',
    name: 'Wave',
    rows: ['....####..', '..###..##.', '.##.....##', '##..###..#', '#..##.#...', '#.##..#...', '#.#..##..#', '##..###.##', '.#######..', '##########'],
  },
  {
    id: 'butterfly',
    name: 'Butterfly',
    rows: ['.#......#.', '..#....#..', '###.##.###', '####..####', '##########', '.########.', '..##..##..', '.###..###.', '.##.##.##.', '..........'],
  },
  // ---- 12x12
  {
    id: 'swan',
    name: 'Swan',
    rows: [
      '...##.......',
      '..####......',
      '..#..#......',
      '.....#......',
      '.....#......',
      '....##......',
      '....#...####',
      '...##.######',
      '..##########',
      '.###########',
      '..#########.',
      '............',
    ],
  },
  {
    id: 'heron',
    name: 'Heron',
    rows: [
      '.....###....',
      '###.#####...',
      '.....####...',
      '......##....',
      '......##....',
      '.....###....',
      '....######..',
      '...#########',
      '....######..',
      '.....#..#...',
      '.....#..#...',
      '....##..##..',
    ],
  },
  {
    id: 'owl',
    name: 'Owl',
    rows: [
      '.#........#.',
      '.##......##.',
      '.##########.',
      '##..####..##',
      '#.##.##.##.#',
      '##..#..#..##',
      '.####..####.',
      '.##.####.##.',
      '.#.#.##.#.#.',
      '.##.####.##.',
      '..########..',
      '..##....##..',
    ],
  },
  {
    id: 'lotus',
    name: 'Lotus',
    rows: [
      '.....##.....',
      '....####....',
      '....####....',
      '.#..####..#.',
      '.##.####.##.',
      '.###.##.###.',
      '..###..###..',
      '##.######.##',
      '##..####..##',
      '.##########.',
      '...######...',
      '############',
    ],
  },
];

const CONSTELLATION_BY_ID = dict(CONSTELLATIONS.map((c) => [c.id, c] as [string, Constellation]));

export function isConstellationId(id: unknown): id is string {
  return typeof id === 'string' && hasOwn(CONSTELLATION_BY_ID, id);
}

export function constellationById(id: string): Constellation | undefined {
  return hasOwn(CONSTELLATION_BY_ID, id) ? CONSTELLATION_BY_ID[id] : undefined;
}

/** Display name of procedurally generated (endless / daily) puzzles. */
export const WANDERING_STARS_NAME = 'Wandering Stars';

export const STARLIGHT_MAX_SIZE = 12;
const MIN_SIZE = 2;

// ---------------------------------------------------------------- clues

/** Run lengths of `on` values in a line (default: 1 = star). [] for no runs. */
export function lineClue(line: ArrayLike<number>, on = 1): number[] {
  const out: number[] = [];
  let run = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === on) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

/** Row and column clues of a 0/1 picture stored row-major. */
export function cluesFor(solution: ArrayLike<number>, width: number, height: number): { rows: number[][]; cols: number[][] } {
  const rows: number[][] = [];
  const cols: number[][] = [];
  const buf: number[] = [];
  for (let r = 0; r < height; r++) {
    buf.length = 0;
    for (let c = 0; c < width; c++) buf.push(solution[r * width + c]!);
    rows.push(lineClue(buf));
  }
  for (let c = 0; c < width; c++) {
    buf.length = 0;
    for (let r = 0; r < height; r++) buf.push(solution[r * width + c]!);
    cols.push(lineClue(buf));
  }
  return { rows, cols };
}

// ---------------------------------------------------------------- line solver

/** Solver cell values: -1 unknown, 0 known dark, 1 known star. */
export type Known = -1 | 0 | 1;

/**
 * Deduces everything one line can tell on its own: a cell becomes known when
 * it has the same value in every placement of the clue's runs that agrees
 * with the cells already known. Returns the refined line (a new array), or
 * null when no placement fits (contradiction). O(n * runs).
 */
export function solveLine(line: ArrayLike<number>, clue: readonly number[]): Int8Array | null {
  const n = line.length;
  const k = clue.length;
  const W = k + 1;
  // darkBefore[i] = known darks in [0, i): a run fits on [s, s+L) when none are dark.
  const darkBefore = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) darkBefore[i + 1] = darkBefore[i]! + (line[i] === 0 ? 1 : 0);
  const fits = (s: number, L: number) => darkBefore[s + L]! - darkBefore[s]! === 0;
  const isStar = (i: number) => line[i] === 1;

  // pre[i][j]: cells [0, i) can host exactly runs 0..j-1.
  const pre = new Uint8Array((n + 1) * W);
  pre[0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      let ok = !isStar(i - 1) && pre[(i - 1) * W + j] === 1;
      if (!ok && j > 0) {
        const L = clue[j - 1]!;
        const s = i - L;
        if (s >= 0 && fits(s, L)) {
          if (j === 1) ok = pre[s * W] === 1;
          else ok = s >= 1 && !isStar(s - 1) && pre[(s - 1) * W + (j - 1)] === 1;
        }
      }
      if (ok) pre[i * W + j] = 1;
    }
  }
  if (pre[n * W + k] !== 1) return null;

  // suf[i][j]: cells [i, n) can host exactly runs j..k-1.
  const suf = new Uint8Array((n + 1) * W);
  suf[n * W + k] = 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = k; j >= 0; j--) {
      let ok = !isStar(i) && suf[(i + 1) * W + j] === 1;
      if (!ok && j < k) {
        const L = clue[j]!;
        const e = i + L;
        if (e <= n && fits(i, L)) {
          if (j === k - 1) ok = suf[e * W + k] === 1;
          else ok = e < n && !isStar(e) && suf[(e + 1) * W + (j + 1)] === 1;
        }
      }
      if (ok) suf[i * W + j] = 1;
    }
  }

  const canDark = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (isStar(c)) continue;
    for (let j = 0; j <= k; j++) {
      if (pre[c * W + j] === 1 && suf[(c + 1) * W + j] === 1) {
        canDark[c] = 1;
        break;
      }
    }
  }
  const diff = new Int32Array(n + 1);
  for (let j = 0; j < k; j++) {
    const L = clue[j]!;
    for (let s = 0; s + L <= n; s++) {
      if (!fits(s, L)) continue;
      const left = j === 0 ? pre[s * W] === 1 : s >= 1 && !isStar(s - 1) && pre[(s - 1) * W + j] === 1;
      if (!left) continue;
      const e = s + L;
      const right = j === k - 1 ? suf[e * W + k] === 1 : e < n && !isStar(e) && suf[(e + 1) * W + (j + 1)] === 1;
      if (!right) continue;
      diff[s]!++;
      diff[e]!--;
    }
  }
  const out = new Int8Array(n);
  let acc = 0;
  for (let c = 0; c < n; c++) {
    acc += diff[c]!;
    const canStar = acc > 0;
    const canD = canDark[c] === 1;
    if (canStar && canD) out[c] = -1;
    else if (canStar) out[c] = 1;
    else if (canD) out[c] = 0;
    else return null;
  }
  return out;
}

export interface LineSolveResult {
  /** Row-major cells: -1 unknown, 0 dark, 1 star. */
  grid: Int8Array;
  /** Every cell determined (implies the solution is unique). */
  complete: boolean;
  contradiction: boolean;
}

/**
 * Line logic to a fixpoint: re-solves every line whose cells changed until
 * nothing new follows. `known` (optional) seeds cells already decided.
 */
export function lineSolve(rows: readonly (readonly number[])[], cols: readonly (readonly number[])[], known?: ArrayLike<number>): LineSolveResult {
  const h = rows.length;
  const w = cols.length;
  const grid = new Int8Array(w * h).fill(-1);
  if (known) for (let i = 0; i < grid.length; i++) grid[i] = known[i] === 1 ? 1 : known[i] === 0 ? 0 : -1;
  const rowDirty = new Uint8Array(h).fill(1);
  const colDirty = new Uint8Array(w).fill(1);
  const rowBuf = new Int8Array(w);
  const colBuf = new Int8Array(h);
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < h; r++) {
      if (!rowDirty[r]) continue;
      rowDirty[r] = 0;
      for (let c = 0; c < w; c++) rowBuf[c] = grid[r * w + c]!;
      const res = solveLine(rowBuf, rows[r]!);
      if (!res) return { grid, complete: false, contradiction: true };
      for (let c = 0; c < w; c++) {
        if (res[c] !== rowBuf[c]) {
          grid[r * w + c] = res[c]!;
          colDirty[c] = 1;
          changed = true;
        }
      }
    }
    for (let c = 0; c < w; c++) {
      if (!colDirty[c]) continue;
      colDirty[c] = 0;
      for (let r = 0; r < h; r++) colBuf[r] = grid[r * w + c]!;
      const res = solveLine(colBuf, cols[c]!);
      if (!res) return { grid, complete: false, contradiction: true };
      for (let r = 0; r < h; r++) {
        if (res[r] !== colBuf[r]) {
          grid[r * w + c] = res[r]!;
          rowDirty[r] = 1;
          changed = true;
        }
      }
    }
  }
  return { grid, complete: grid.every((v) => v !== -1), contradiction: false };
}

/** True when line logic alone fully determines the picture. */
export function isLineSolvable(solution: ArrayLike<number>, width: number, height: number): boolean {
  const { rows, cols } = cluesFor(solution, width, height);
  const r = lineSolve(rows, cols);
  if (!r.complete) return false;
  for (let i = 0; i < r.grid.length; i++) if (r.grid[i] !== solution[i]) return false;
  return true;
}

// ---------------------------------------------------------------- puzzles

export interface StarlightPuzzle {
  seed: string;
  width: number;
  height: number;
  /** Constellation id, or null for a procedurally generated "wandering stars" sky. */
  constellation: string | null;
  /** Row-major picture, '1' = star, '0' = dark sky; length width * height. */
  solution: string;
}

export interface StarlightParams {
  /** Grid edge (square). Ignored when `constellation` names a catalogue picture. */
  size: number;
  constellation: string | null;
}

/** Bitmap -> puzzle. */
export function constellationPuzzle(id: string, seed = id): StarlightPuzzle | null {
  const c = constellationById(id);
  if (!c) return null;
  const solution = c.rows.map((r) => r.replace(/#/g, '1').replace(/[^1]/g, '0')).join('');
  return { seed, width: c.rows[0]!.length, height: c.rows.length, constellation: c.id, solution };
}

/**
 * Levels 1..16 walk the catalogue (5x5 -> 7x7 -> 10x10 -> 12x12). After that
 * the sky is endless "wandering stars": 12x12 (the cap), with a gentler 10x10
 * breather every fourth level.
 */
export function starlightParamsForLevel(level: number): StarlightParams {
  const l = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  const c = CONSTELLATIONS[l - 1];
  if (c) return { size: c.rows.length, constellation: c.id };
  const endless = l - CONSTELLATIONS.length - 1;
  return { size: endless % 4 === 3 ? 10 : STARLIGHT_MAX_SIZE, constellation: null };
}

/** The daily puzzle: a 10x10 wandering-stars sky from `dailySeed('starlight', now)`. */
export const STARLIGHT_DAILY_PARAMS: StarlightParams = Object.freeze({ size: 10, constellation: null });

function mirrorIndex(i: number, n: number): number {
  const r = Math.floor(i / n);
  return r * n + (n - 1 - (i % n));
}

/**
 * Random sky: noise smoothed into soft clusters, often mirrored, then repaired
 * until line-solvable (an undetermined cell is lit, which always converges:
 * a fully lit grid is trivially solvable).
 */
function wanderingStars(n: number, rng: Rng): Uint8Array {
  let last: Uint8Array | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    const raw = new Uint8Array(n * n);
    const p = 0.48 + rng.next() * 0.14;
    for (let i = 0; i < raw.length; i++) raw[i] = rng.chance(p) ? 1 : 0;
    // One smoothing pass: a cell follows the majority of its 3x3 neighbourhood.
    const g = new Uint8Array(n * n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        let count = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr,
              cc = c + dc;
            if (rr >= 0 && rr < n && cc >= 0 && cc < n) count += raw[rr * n + cc]!;
          }
        }
        const i = r * n + c;
        g[i] = count >= 5 ? 1 : count <= 3 ? 0 : raw[i]!;
      }
    }
    const mirror = rng.chance(0.5);
    if (mirror) for (let i = 0; i < g.length; i++) if (i % n >= Math.ceil(n / 2)) g[i] = g[mirrorIndex(i, n)]!;

    // Repair until line logic determines everything.
    let ok = false;
    for (let guard = 0; guard <= n * n; guard++) {
      const { rows, cols } = cluesFor(g, n, n);
      const res = lineSolve(rows, cols);
      if (res.complete) {
        ok = true;
        break;
      }
      const open: number[] = [];
      for (let i = 0; i < res.grid.length; i++) if (res.grid[i] === -1 && g[i] === 0) open.push(i);
      if (open.length === 0) break; // cannot happen for a consistent sky, but stay safe
      const i = rng.pick(open);
      g[i] = 1;
      if (mirror) g[mirrorIndex(i, n)] = 1;
    }
    if (!ok) continue;
    last = g;
    let lit = 0;
    for (const v of g) lit += v;
    const density = lit / g.length;
    // Keep skies that are neither nearly empty nor nearly solid.
    if (density >= 0.35 && density <= 0.75) return g;
  }
  // Practically unreachable; a lit-up sky is always solvable.
  return last ?? new Uint8Array(n * n).fill(1);
}

export function generateStarlightPuzzle(seed: string, params: StarlightParams): StarlightPuzzle {
  if (params.constellation !== null) {
    const p = constellationPuzzle(params.constellation, seed);
    if (p) return p;
  }
  const size = Number.isFinite(params.size) ? Math.min(STARLIGHT_MAX_SIZE, Math.max(5, Math.floor(params.size))) : 10;
  const rng = new Rng(`starlight:${seed}:${size}`);
  const g = wanderingStars(size, rng);
  return { seed, width: size, height: size, constellation: null, solution: Array.from(g).join('') };
}

/** Today's puzzle; pass `dailySeed('starlight', now)`. */
export function starlightDailyPuzzle(seed: string): StarlightPuzzle {
  return generateStarlightPuzzle(seed, STARLIGHT_DAILY_PARAMS);
}

export function validateStarlightPuzzle(p: StarlightPuzzle): string | null {
  const { width: w, height: h } = p;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < MIN_SIZE || h < MIN_SIZE || w > STARLIGHT_MAX_SIZE || h > STARLIGHT_MAX_SIZE) return 'size out of range';
  if (typeof p.solution !== 'string' || p.solution.length !== w * h || !/^[01]*$/.test(p.solution)) return 'bad solution';
  if (p.constellation !== null) {
    const c = constellationPuzzle(p.constellation);
    if (!c) return 'unknown constellation';
    if (c.solution !== p.solution || c.width !== w || c.height !== h) return 'constellation picture mismatch';
  }
  if (!isLineSolvable(Array.from(p.solution, Number), w, h)) return 'not line-solvable';
  return null;
}

// ---------------------------------------------------------------- clue progress

export interface ClueProgress {
  clue: readonly number[];
  /** Per clue number: true when that run is clearly finished (dim it). */
  satisfied: boolean[];
  /** The line's stars form exactly the clue's runs. */
  done: boolean;
}

/**
 * Per-clue progress for one line of player cells (0 empty, 1 star, 2 dark).
 * The whole clue is satisfied when the star runs equal it. Otherwise runs are
 * matched from each edge for as long as they are closed in (edge or dark mark
 * on both sides) and no untouched cell has been crossed.
 */
export function clueProgress(line: ArrayLike<number>, clue: readonly number[]): ClueProgress {
  const runs = lineClue(line);
  const done = runs.length === clue.length && runs.every((v, i) => v === clue[i]);
  const satisfied = clue.map(() => done);
  if (done) return { clue, satisfied, done };
  const n = line.length;
  const scan = (dir: 1 | -1) => {
    let i = dir === 1 ? 0 : n - 1;
    let ci = dir === 1 ? 0 : clue.length - 1;
    const inside = (x: number) => x >= 0 && x < n;
    while (inside(i) && ci >= 0 && ci < clue.length) {
      if (line[i] === 2) {
        i += dir;
        continue;
      }
      if (line[i] !== 1) return; // untouched cell: nothing beyond it is certain
      let run = 0;
      while (inside(i) && line[i] === 1) {
        run++;
        i += dir;
      }
      if (inside(i) && line[i] !== 2) return; // run not closed in yet
      if (run !== clue[ci]) return;
      satisfied[ci] = true;
      ci += dir;
    }
  };
  scan(1);
  scan(-1);
  return { clue, satisfied, done };
}

// ---------------------------------------------------------------- session

export type StarCell = 'empty' | 'star' | 'dark';
const CODE: Readonly<Record<StarCell, number>> = { empty: 0, star: 1, dark: 2 };
const CELL_OF: readonly StarCell[] = ['empty', 'star', 'dark'];

export function isStarCell(v: unknown): v is StarCell {
  return v === 'empty' || v === 'star' || v === 'dark';
}

export type LineAxis = 'row' | 'col';

export type StarlightEvent =
  | { type: 'fill'; cells: number[] }
  | { type: 'mark'; cells: number[] }
  | { type: 'clear'; cells: number[] }
  /** A row/column's stars now form exactly its clue (it was not before). */
  | { type: 'lineDone'; axis: LineAxis; index: number }
  /** Emitted at most once per puzzle (see `rewarded`), never on undo/redo. */
  | { type: 'solved'; constellation: string | null; name: string; firstDiscovery: boolean; hintsUsed: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'restart' }
  | { type: 'invalid' };

export type StarlightHint =
  /** A star that is not in the picture: point at it softly first. */
  | { kind: 'wrong'; cell: number }
  /**
   * `cell` is forced to `state` by the clue of `line`, given the correct stars
   * and dark marks on the board. `cells` lists everything that line forces now.
   */
  | { kind: 'cell'; cell: number; state: 'star' | 'dark'; line: { axis: LineAxis; index: number }; cells: { cell: number; state: 'star' | 'dark' }[] }
  | { kind: 'solved' };

export interface StarlightSave {
  puzzle: StarlightPuzzle;
  /** Row-major cells: '0' empty, '1' star, '2' dark. */
  cells: string;
  hintsUsed: number;
  /** The current puzzle already emitted its 'solved' event. */
  rewarded: boolean;
  /** Constellation ids completed, in catalogue order. */
  discoveries: string[];
  /** Total puzzles solved (constellations and wandering skies). */
  solvedCount: number;
}

const MAX_SEED_LENGTH = 200;
const MAX_SAVED_DISCOVERIES = 256;
const MAX_COUNT = 1_000_000_000;

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_COUNT, Math.max(0, Math.floor(v))) : 0);

function sanitizePuzzle(v: unknown): StarlightPuzzle | null {
  if (!isRecord(v)) return null;
  const seed = typeof v['seed'] === 'string' ? v['seed'].slice(0, MAX_SEED_LENGTH) : '';
  const id = v['constellation'];
  // A named constellation is always rebuilt from the catalogue (a save cannot
  // claim a discovery with a different picture).
  if (isConstellationId(id)) return constellationPuzzle(id, seed);
  const p: StarlightPuzzle = {
    seed,
    width: typeof v['width'] === 'number' ? v['width'] : NaN,
    height: typeof v['height'] === 'number' ? v['height'] : NaN,
    constellation: null,
    solution: typeof v['solution'] === 'string' ? v['solution'].slice(0, STARLIGHT_MAX_SIZE * STARLIGHT_MAX_SIZE + 1) : '',
  };
  return validateStarlightPuzzle(p) === null ? p : null;
}

export class StarlightGame {
  private puzzleData!: StarlightPuzzle;
  private sol!: Uint8Array;
  private cellCodes!: Uint8Array;
  private clues!: { rows: number[][]; cols: number[][] };
  private history = new History<string>(10_000);
  private found: Set<string>;
  private wasRewarded = false;
  hintsUsed = 0;
  solvedCount = 0;

  /** Throws on an invalid puzzle (programmer error); use fromSave for untrusted data. */
  constructor(puzzle: StarlightPuzzle, discoveries: Iterable<string> = []) {
    this.found = new Set();
    for (const id of discoveries) if (isConstellationId(id)) this.found.add(id);
    this.load(puzzle);
  }

  /** Start a new puzzle on the same player (discoveries and solvedCount are kept). */
  load(puzzle: StarlightPuzzle): void {
    const err = validateStarlightPuzzle(puzzle);
    if (err) throw new Error(`invalid Starlight puzzle: ${err}`);
    this.puzzleData = { ...puzzle };
    this.sol = Uint8Array.from(puzzle.solution, Number);
    this.cellCodes = new Uint8Array(puzzle.width * puzzle.height);
    this.clues = cluesFor(this.sol, puzzle.width, puzzle.height);
    this.history.clear();
    this.wasRewarded = false;
    this.hintsUsed = 0;
  }

  static fromSave(data: unknown): StarlightGame {
    const s = isRecord(data) ? data : {};
    const puzzle = sanitizePuzzle(s['puzzle']) ?? generateStarlightPuzzle('fallback', starlightParamsForLevel(1));
    const ids = Array.isArray(s['discoveries']) ? (s['discoveries'] as unknown[]).slice(0, MAX_SAVED_DISCOVERIES).filter(isConstellationId) : [];
    const g = new StarlightGame(puzzle, ids);
    const cells = typeof s['cells'] === 'string' ? s['cells'].slice(0, g.cellCodes.length) : '';
    for (let i = 0; i < cells.length; i++) {
      const ch = cells[i];
      g.cellCodes[i] = ch === '1' ? 1 : ch === '2' ? 2 : 0;
    }
    g.hintsUsed = count(s['hintsUsed']);
    g.solvedCount = count(s['solvedCount']);
    // A board that is already solved has been paid for, whatever the save says.
    g.wasRewarded = s['rewarded'] === true || g.solved;
    return g;
  }

  toSave(): StarlightSave {
    return {
      puzzle: { ...this.puzzleData },
      cells: this.cellCodes.join(''),
      hintsUsed: this.hintsUsed,
      rewarded: this.wasRewarded,
      discoveries: this.discoveries.slice(),
      solvedCount: this.solvedCount,
    };
  }

  // ---- read-only views ------------------------------------------------

  get puzzle(): Readonly<StarlightPuzzle> {
    return this.puzzleData;
  }
  get width(): number {
    return this.puzzleData.width;
  }
  get height(): number {
    return this.puzzleData.height;
  }
  get constellation(): string | null {
    return this.puzzleData.constellation;
  }
  /** Display name of the picture (shown after solving). */
  get name(): string {
    const id = this.puzzleData.constellation;
    return (id !== null && constellationById(id)?.name) || WANDERING_STARS_NAME;
  }
  get cells(): readonly StarCell[] {
    return Array.from(this.cellCodes, (v) => CELL_OF[v]!);
  }
  cell(i: number): StarCell | undefined {
    return this.inRange(i) ? CELL_OF[this.cellCodes[i]!] : undefined;
  }
  get rowClues(): readonly (readonly number[])[] {
    return this.clues.rows;
  }
  get colClues(): readonly (readonly number[])[] {
    return this.clues.cols;
  }
  /** Constellation ids completed, in catalogue order (for the album). */
  get discoveries(): string[] {
    return CONSTELLATIONS.filter((c) => this.found.has(c.id)).map((c) => c.id);
  }
  /** Stars exactly match the picture (dark marks are ignored). */
  get solved(): boolean {
    for (let i = 0; i < this.sol.length; i++) if ((this.cellCodes[i] === 1) !== (this.sol[i] === 1)) return false;
    return true;
  }
  /** This puzzle already emitted its one 'solved' event. */
  get rewarded(): boolean {
    return this.wasRewarded;
  }
  canUndo(): boolean {
    return this.history.canUndo();
  }
  canRedo(): boolean {
    return this.history.canRedo();
  }

  /** Gentle check: stars that are not part of the picture. Show only on request. */
  mistakes(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.sol.length; i++) if (this.cellCodes[i] === 1 && this.sol[i] === 0) out.push(i);
    return out;
  }

  rowProgress(r: number): ClueProgress {
    return clueProgress(this.line('row', r), this.clues.rows[r] ?? []);
  }
  colProgress(c: number): ClueProgress {
    return clueProgress(this.line('col', c), this.clues.cols[c] ?? []);
  }
  /** Per-clue satisfied flags for every row and column, so the UI can dim them. */
  clueState(): { rows: ClueProgress[]; cols: ClueProgress[] } {
    const rows: ClueProgress[] = [];
    const cols: ClueProgress[] = [];
    for (let r = 0; r < this.height; r++) rows.push(this.rowProgress(r));
    for (let c = 0; c < this.width; c++) cols.push(this.colProgress(c));
    return { rows, cols };
  }

  // ---- actions ----------------------------------------------------------

  /** Tap cycles empty -> star -> dark -> empty. */
  tap(i: number): StarlightEvent[] {
    if (!this.inRange(i)) return [{ type: 'invalid' }];
    return this.setCell(i, CELL_OF[(this.cellCodes[i]! + 1) % 3]!);
  }

  setCell(i: number, state: StarCell): StarlightEvent[] {
    return this.paint([i], state);
  }

  /**
   * Set many cells (a drag stroke) to one state as a single undo step.
   * Cells already in that state are skipped; a stroke that changes nothing
   * returns [] and records no undo step.
   */
  paint(cells: readonly number[], state: StarCell): StarlightEvent[] {
    if (!Array.isArray(cells) || !isStarCell(state) || this.solved) return [{ type: 'invalid' }];
    const n = this.cellCodes.length;
    if (cells.length > n * 4) return [{ type: 'invalid' }];
    for (const i of cells) if (!this.inRange(i)) return [{ type: 'invalid' }];
    const code = CODE[state];
    const changed = [...new Set(cells)].filter((i) => this.cellCodes[i] !== code);
    if (changed.length === 0) return [];

    const rowsHit = new Set(changed.map((i) => Math.floor(i / this.width)));
    const colsHit = new Set(changed.map((i) => i % this.width));
    const doneBefore = new Map<string, boolean>();
    for (const r of rowsHit) doneBefore.set(`r${r}`, this.rowProgress(r).done);
    for (const c of colsHit) doneBefore.set(`c${c}`, this.colProgress(c).done);

    this.history.push(this.cellCodes.join(''));
    for (const i of changed) this.cellCodes[i] = code;

    const events: StarlightEvent[] = [{ type: state === 'star' ? 'fill' : state === 'dark' ? 'mark' : 'clear', cells: changed }];
    for (const r of [...rowsHit].sort((a, b) => a - b)) if (!doneBefore.get(`r${r}`) && this.rowProgress(r).done) events.push({ type: 'lineDone', axis: 'row', index: r });
    for (const c of [...colsHit].sort((a, b) => a - b)) if (!doneBefore.get(`c${c}`) && this.colProgress(c).done) events.push({ type: 'lineDone', axis: 'col', index: c });
    events.push(...this.solvedEvents());
    return events;
  }

  /** Clears the board. Undoable; discoveries are kept. */
  restart(): StarlightEvent[] {
    if (this.cellCodes.every((v) => v === 0)) return [];
    this.history.push(this.cellCodes.join(''));
    this.cellCodes.fill(0);
    return [{ type: 'restart' }];
  }

  undo(): StarlightEvent[] {
    const prev = this.history.undo(this.cellCodes.join(''));
    if (prev === undefined) return [];
    this.restore(prev);
    return [{ type: 'undo' }];
  }

  redo(): StarlightEvent[] {
    const next = this.history.redo(this.cellCodes.join(''));
    if (next === undefined) return [];
    this.restore(next);
    return [{ type: 'redo' }];
  }

  /**
   * A logically forced next step. Wrong stars come first (softly). Otherwise
   * the correct stars and dark marks are taken as known, and each line is
   * solved once on its own; the line that forces the most cells (stars before
   * darks) is suggested. Following a hint always makes progress, and the
   * same board always gets the same hint, so hints never ping-pong.
   */
  hint(): StarlightHint {
    if (this.solved) return { kind: 'solved' };
    this.hintsUsed++;
    const wrong = this.mistakes();
    if (wrong[0] !== undefined) return { kind: 'wrong', cell: wrong[0] };

    const known = new Int8Array(this.sol.length);
    for (let i = 0; i < known.length; i++) {
      const v = this.cellCodes[i];
      known[i] = v === 1 ? 1 : v === 2 && this.sol[i] === 0 ? 0 : -1;
    }
    type Found = { axis: LineAxis; index: number; cells: { cell: number; state: 'star' | 'dark' }[]; stars: number };
    let best: Found | null = null;
    const consider = (axis: LineAxis, index: number, idx: number[], clue: readonly number[]) => {
      const line = idx.map((i) => known[i]!);
      const res = solveLine(line, clue);
      if (!res) return;
      const cells: Found['cells'] = [];
      let stars = 0;
      idx.forEach((cell, k) => {
        if (line[k] !== -1 || res[k] === -1) return;
        const state = res[k] === 1 ? 'star' : 'dark';
        if (state === 'star') stars++;
        cells.push({ cell, state });
      });
      if (cells.length === 0) return;
      if (!best || stars > 0 !== best.stars > 0 ? stars > 0 : cells.length > best.cells.length) best = { axis, index, cells, stars };
    };
    for (let r = 0; r < this.height; r++) consider('row', r, this.lineIndices('row', r), this.clues.rows[r]!);
    for (let c = 0; c < this.width; c++) consider('col', c, this.lineIndices('col', c), this.clues.cols[c]!);

    const pick = best as Found | null;
    if (pick) {
      const first = pick.cells.find((x) => x.state === 'star') ?? pick.cells[0]!;
      return { kind: 'cell', cell: first.cell, state: first.state, line: { axis: pick.axis, index: pick.index }, cells: pick.cells };
    }
    // Unreachable for a line-solvable puzzle; still offer a real next star.
    const missing = Math.max(0, this.sol.findIndex((v, i) => v === 1 && this.cellCodes[i] !== 1));
    return {
      kind: 'cell',
      cell: missing,
      state: 'star',
      line: { axis: 'row', index: Math.floor(missing / this.width) },
      cells: [{ cell: missing, state: 'star' }],
    };
  }

  // ---- helpers ----------------------------------------------------------

  private solvedEvents(): StarlightEvent[] {
    if (this.wasRewarded || !this.solved) return [];
    this.wasRewarded = true;
    this.solvedCount++;
    const id = this.puzzleData.constellation;
    let firstDiscovery = false;
    if (id !== null) {
      firstDiscovery = !this.found.has(id);
      this.found.add(id);
    }
    return [{ type: 'solved', constellation: id, name: this.name, firstDiscovery, hintsUsed: this.hintsUsed }];
  }

  private restore(snapshot: string): void {
    for (let i = 0; i < this.cellCodes.length; i++) this.cellCodes[i] = Number(snapshot[i] ?? 0);
  }

  private inRange(i: unknown): i is number {
    return Number.isInteger(i) && (i as number) >= 0 && (i as number) < this.cellCodes.length;
  }

  private lineIndices(axis: LineAxis, index: number): number[] {
    const out: number[] = [];
    if (axis === 'row') for (let c = 0; c < this.width; c++) out.push(index * this.width + c);
    else for (let r = 0; r < this.height; r++) out.push(r * this.width + index);
    return out;
  }

  private line(axis: LineAxis, index: number): number[] {
    return this.lineIndices(axis, index).map((i) => this.cellCodes[i]!);
  }
}
