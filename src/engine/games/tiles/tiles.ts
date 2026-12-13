/**
 * Tile Garden: relaxed mahjong-solitaire-style matching with nature tiles.
 * Tap two free matching tiles to clear them. No timer, unlimited undo and
 * hints, and a free shuffle whenever the garden runs out of moves.
 *
 * Geometry
 * - Positions use half-tile units: a tile at (x, y, z) covers [x, x+2) x [y, y+2)
 *   on layer z, so layouts can use the classic half-step offsets.
 * - A tile is covered when any tile on a higher layer overlaps it.
 * - Its left neighbours sit on the same layer at x - 2 with |dy| < 2 (right: x + 2).
 * - A tile is free when it is not covered and at least one side has no neighbour.
 *
 * Solvable deals only
 * - Deals are built by reverse construction: pairs are placed onto positions
 *   that would be free at that moment, so removing the pairs in reverse order
 *   is always a full clear. The generator replays that order to verify it.
 * - `shuffle()` uses the same construction on the remaining positions. If no
 *   arrangement of faces can clear the remaining shape (for example two tiles
 *   stacked on each other), it gently returns the fewest most recent pairs
 *   needed so that one can, then reshuffles. Nothing is ever lost.
 *
 * Rewards: `solved` is emitted once per game object (persisted in the save as
 * `everSolved`), so undo + re-solve or restart + re-solve never repeats it.
 */
import { Rng } from '../../core/rng';
import { clamp, dict, hasOwn, isRecord } from '../../core/util';

// ---------------------------------------------------------------- catalogue

export type TileSuit = 'leaves' | 'shells' | 'flowers' | 'stones' | 'birds' | 'seasons';

export interface TileFace {
  id: string;
  name: string;
  suit: TileSuit;
  /** Season wildcard family: any two faces of one family match. null = matches only itself. */
  family: string | null;
}

export const TILE_FAMILIES = [
  { id: 'blossoms', name: 'Season Blossoms' },
  { id: 'skies', name: 'Season Skies' },
] as const;

export const TILE_FACES: readonly TileFace[] = [
  { id: 'leaf-oak', name: 'Oak Leaf', suit: 'leaves', family: null },
  { id: 'leaf-maple', name: 'Maple Leaf', suit: 'leaves', family: null },
  { id: 'leaf-fern', name: 'Fern', suit: 'leaves', family: null },
  { id: 'leaf-ginkgo', name: 'Ginkgo Leaf', suit: 'leaves', family: null },
  { id: 'shell-scallop', name: 'Scallop', suit: 'shells', family: null },
  { id: 'shell-conch', name: 'Conch', suit: 'shells', family: null },
  { id: 'shell-nautilus', name: 'Nautilus', suit: 'shells', family: null },
  { id: 'shell-cowrie', name: 'Cowrie', suit: 'shells', family: null },
  { id: 'flower-lotus', name: 'Lotus', suit: 'flowers', family: null },
  { id: 'flower-daisy', name: 'Daisy', suit: 'flowers', family: null },
  { id: 'flower-iris', name: 'Iris', suit: 'flowers', family: null },
  { id: 'flower-poppy', name: 'Poppy', suit: 'flowers', family: null },
  { id: 'stone-pebble', name: 'River Pebble', suit: 'stones', family: null },
  { id: 'stone-jade', name: 'Jade', suit: 'stones', family: null },
  { id: 'stone-quartz', name: 'Quartz', suit: 'stones', family: null },
  { id: 'bird-wren', name: 'Wren', suit: 'birds', family: null },
  { id: 'bird-heron', name: 'Heron', suit: 'birds', family: null },
  { id: 'bird-kingfisher', name: 'Kingfisher', suit: 'birds', family: null },
  { id: 'blossom-spring', name: 'Cherry Blossom', suit: 'seasons', family: 'blossoms' },
  { id: 'blossom-summer', name: 'Water Lily', suit: 'seasons', family: 'blossoms' },
  { id: 'blossom-autumn', name: 'Chrysanthemum', suit: 'seasons', family: 'blossoms' },
  { id: 'blossom-winter', name: 'Camellia', suit: 'seasons', family: 'blossoms' },
  { id: 'sky-spring', name: 'Spring Rain', suit: 'seasons', family: 'skies' },
  { id: 'sky-summer', name: 'Summer Sun', suit: 'seasons', family: 'skies' },
  { id: 'sky-autumn', name: 'Autumn Wind', suit: 'seasons', family: 'skies' },
  { id: 'sky-winter', name: 'Winter Snow', suit: 'seasons', family: 'skies' },
];

export const TILE_FACE_BY_ID: Readonly<Record<string, TileFace>> = dict(TILE_FACES.map((f) => [f.id, f]));
const FACE_INDEX: Readonly<Record<string, number>> = dict(TILE_FACES.map((f, i) => [f.id, i]));

/** Match keys: plain faces get their own key, each family shares one key. */
const PLAIN_FACES = TILE_FACES.map((f, i) => ({ f, i })).filter((x) => x.f.family === null);
/** Number of distinct match keys (18 plain faces + 2 families = 20). */
export const TILE_MATCH_KEYS = PLAIN_FACES.length + TILE_FAMILIES.length;
const FACE_KEY: readonly number[] = TILE_FACES.map((f, i) =>
  f.family === null ? PLAIN_FACES.findIndex((x) => x.i === i) : PLAIN_FACES.length + TILE_FAMILIES.findIndex((fam) => fam.id === f.family),
);
/** Faces belonging to each match key. */
const KEY_FACES: readonly number[][] = Array.from({ length: TILE_MATCH_KEYS }, (_, k) => TILE_FACES.map((_, i) => i).filter((i) => FACE_KEY[i] === k));

/** True when two face ids can be cleared together. */
export function tileFacesMatch(a: string, b: string): boolean {
  if (!hasOwn(FACE_INDEX, a) || !hasOwn(FACE_INDEX, b)) return false;
  return FACE_KEY[FACE_INDEX[a]!] === FACE_KEY[FACE_INDEX[b]!];
}

// ---------------------------------------------------------------- layouts

export interface TilePos {
  x: number;
  y: number;
  z: number;
}

export interface TileLayout {
  id: string;
  name: string;
  /**
   * One string array per layer (z = index). Each string is a tile row
   * (y = 2 * row), each character one half-tile column (x = column).
   * 'o' marks a tile's top-left corner, 'v' the same but half a row lower
   * (y = 2 * row + 1). Anything else is empty.
   */
  layers: readonly (readonly string[])[];
}

export const TILE_LAYOUTS: readonly TileLayout[] = [
  {
    id: 'pebble',
    name: 'Pebble',
    layers: [
      ['..o.o.o...', 'o.o.o.o.o.', 'o.o.o.o.o.', '..o.o.o...'],
      ['', '..o.o.o...', '..o.o.o...'],
      ['', '...v.v....'],
    ],
  },
  {
    id: 'lotus',
    name: 'Lotus',
    layers: [
      ['....o.o.....', '..o.o.o.o...', 'o.o.o.o.o.o.', 'o.o.o.o.o.o.', '..o.o.o.o...', '....o.o.....'],
      ['', '....o.o.....', '...o.o.o....', '...o.o.o....', '....o.o.....'],
      ['', '', '....v.v.....'],
    ],
  },
  {
    id: 'bridge',
    name: 'Bridge',
    layers: [
      ['o.o.o.o.o.o.o.o.o.o.', 'o.o.o.o.o.o.o.o.o.o.', 'o.o.o.o.o.o.o.o.o.o.'],
      ['......o.o.o.o.......', '..o.o.o.o.o.o.o.o...', '......o.o.o.o.......'],
      ['', '........o.o.........'],
    ],
  },
  {
    id: 'pagoda',
    name: 'Pagoda',
    layers: [
      ['o.o.o.o.o.o.o.o.', 'o.o.o.o.o.o.o.o.', 'o.o.o.o.o.o.o.o.', 'o.o.o.o.o.o.o.o.', 'o.o.o.o.o.o.o.o.', 'o.o.o.o.o.o.o.o.'],
      ['', '...o.o.o.o.o....', '...o.o.o.o.o....', '...o.o.o.o.o....', '...o.o.o.o.o....'],
      ['', '', '......o.o.......', '......o.o.......'],
    ],
  },
  {
    id: 'moon',
    name: 'Moon',
    layers: [
      [
        '....o.o.o.o.....',
        '..o.o.o.o.o.o...',
        'o.o.o.o.o.o.o.o.',
        'o.o.o.o.o.o.o.o.',
        'o.o.o.o.o.o.o.o.',
        'o.o.o.o.o.o.o.o.',
        '..o.o.o.o.o.o...',
        '....o.o.o.o.....',
      ],
      ['', '....o.o.o.o.....', '..o.o.o.o.o.o...', '..o.o.o.o.o.o...', '..o.o.o.o.o.o...', '..o.o.o.o.o.o...', '....o.o.o.o.....'],
      ['', '', '......o.o.......', '....o.o.o.o.....', '....o.o.o.o.....', '......o.o.......'],
    ],
  },
  {
    id: 'turtle',
    name: 'Turtle',
    layers: [
      [
        '..o.o.o.o.o.o.o.o.o.o...',
        '....o.o.o.o.o.o.o.o.....',
        '..o.o.o.o.o.o.o.o.o.o...',
        'v.o.o.o.o.o.o.o.o.o.o.v.',
        '..o.o.o.o.o.o.o.o.o.o...',
        '....o.o.o.o.o.o.o.o.....',
        '..o.o.o.o.o.o.o.o.o.o...',
      ],
      ['', '......o.o.o.o.o.o.......', '......o.o.o.o.o.o.......', '......o.o.o.o.o.o.......', '......o.o.o.o.o.o.......', '......o.o.o.o.o.o.......'],
      ['', '', '........o.o.o.o.........', '........o.o.o.o.........', '........o.o.o.o.........'],
      ['', '', '..........v.v...........'],
    ],
  },
];

export const TILE_LAYOUT_BY_ID: Readonly<Record<string, TileLayout>> = dict(TILE_LAYOUTS.map((l) => [l.id, l]));

/** Parses a layout into positions sorted by z, then y, then x (draw order). Tile id = index. */
export function parseTileLayout(layout: TileLayout): TilePos[] {
  const out: TilePos[] = [];
  layout.layers.forEach((rows, z) =>
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === 'o') out.push({ x: c, y: 2 * r, z });
        else if (ch === 'v') out.push({ x: c, y: 2 * r + 1, z });
      }
    }),
  );
  return out.sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
}

/** Precomputed neighbourhoods for one layout. */
export interface TileGeometry {
  layout: string;
  positions: readonly TilePos[];
  /** Tiles on higher layers that overlap (cover) each tile. */
  above: readonly (readonly number[])[];
  /** Tiles on lower layers that each tile rests on. */
  below: readonly (readonly number[])[];
  left: readonly (readonly number[])[];
  right: readonly (readonly number[])[];
}

const geometryCache = new Map<string, TileGeometry>();

export function tileGeometry(layoutId: string): TileGeometry {
  const cached = geometryCache.get(layoutId);
  if (cached) return cached;
  const layout = hasOwn(TILE_LAYOUT_BY_ID, layoutId) ? TILE_LAYOUT_BY_ID[layoutId]! : TILE_LAYOUTS[0]!;
  const positions = parseTileLayout(layout);
  const n = positions.length;
  const above: number[][] = positions.map(() => []);
  const below: number[][] = positions.map(() => []);
  const left: number[][] = positions.map(() => []);
  const right: number[][] = positions.map(() => []);
  for (let i = 0; i < n; i++) {
    const p = positions[i]!;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const q = positions[j]!;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      if (Math.abs(dy) >= 2) continue;
      if (q.z > p.z && Math.abs(dx) < 2) above[i]!.push(j);
      else if (q.z < p.z && Math.abs(dx) < 2) below[i]!.push(j);
      else if (q.z === p.z && dx === -2) left[i]!.push(j);
      else if (q.z === p.z && dx === 2) right[i]!.push(j);
    }
  }
  const g: TileGeometry = { layout: layout.id, positions, above, below, left, right };
  geometryCache.set(layout.id, g);
  return g;
}

/** Structural problems with a layout (overlaps, odd count, floating tiles), or null. */
export function validateTileLayout(layout: TileLayout): string | null {
  const pos = parseTileLayout(layout);
  if (pos.length === 0 || pos.length % 2 !== 0) return 'tile count must be even and positive';
  for (let i = 0; i < pos.length; i++) {
    for (let j = i + 1; j < pos.length; j++) {
      const a = pos[i]!,
        b = pos[j]!;
      if (a.z === b.z && Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2) return `overlap at ${a.x},${a.y},${a.z}`;
    }
    const p = pos[i]!;
    if (p.z > 0 && !pos.some((q) => q.z === p.z - 1 && Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2)) return `floating tile at ${p.x},${p.y},${p.z}`;
  }
  return null;
}

// ---------------------------------------------------------------- rules

function anyAlive(list: readonly number[], alive: ArrayLike<number>): boolean {
  for (const j of list) if (alive[j]) return true;
  return false;
}

/** A tile is free when nothing covers it and at least one side is open. */
export function isTileFree(g: TileGeometry, alive: ArrayLike<number>, i: number): boolean {
  if (!alive[i]) return false;
  if (anyAlive(g.above[i]!, alive)) return false;
  return !(anyAlive(g.left[i]!, alive) && anyAlive(g.right[i]!, alive));
}

function aliveKey(alive: ArrayLike<number>): string {
  let s = '';
  for (let i = 0; i < alive.length; i += 16) {
    let w = 0;
    for (let b = 0; b < 16 && i + b < alive.length; b++) if (alive[i + b]) w |= 1 << b;
    s += String.fromCharCode(w);
  }
  return s;
}

// ---------------------------------------------------------------- solver

export type TilesSolveResult = { status: 'solved'; pairs: [number, number][] } | { status: 'unsolvable' } | { status: 'unknown' };

/**
 * Depth first search with memo on the set of remaining tiles. Applies "safe"
 * clears without branching (a match key whose remaining 2 or 4 tiles are all
 * free) and orders other pairs by how much they unblock.
 * `keys[i]` is the match key of tile i (any integers; equal keys match).
 */
export function solveTiles(g: TileGeometry, keys: ArrayLike<number>, aliveIn: ArrayLike<number>, maxNodes = 50_000): TilesSolveResult {
  // Restarts with growing budgets and a little seeded noise in the move order
  // tame the heavy tail of plain DFS on large layouts.
  let budget = Math.min(maxNodes, 400);
  let spent = 0;
  for (let run = 0; spent < maxNodes; run++) {
    const limit = Math.min(budget, maxNodes - spent);
    const r = solveOnce(g, keys, aliveIn, limit, run === 0 ? null : new Rng(`tiles-solve:${run}`));
    if (r.status !== 'unknown') return r;
    spent += limit;
    budget = Math.ceil(budget * 1.25);
  }
  return { status: 'unknown' };
}

function solveOnce(g: TileGeometry, keys: ArrayLike<number>, aliveIn: ArrayLike<number>, maxNodes: number, noise: Rng | null): TilesSolveResult {
  const n = g.positions.length;
  const alive = new Uint8Array(n);
  let remaining = 0;
  const count = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if (!aliveIn[i]) continue;
    alive[i] = 1;
    remaining++;
    count.set(keys[i]!, (count.get(keys[i]!) ?? 0) + 1);
  }
  for (const c of count.values()) if (c % 2 !== 0) return { status: 'unsolvable' };
  const visited = new Set<string>();
  const path: [number, number][] = [];
  let nodes = 0;
  let exhausted = false;

  const remove = (a: number, b: number) => {
    alive[a] = 0;
    alive[b] = 0;
    remaining -= 2;
    count.set(keys[a]!, count.get(keys[a]!)! - 2);
    path.push([a, b]);
  };
  const restore = (a: number, b: number) => {
    alive[a] = 1;
    alive[b] = 1;
    remaining += 2;
    count.set(keys[a]!, count.get(keys[a]!)! + 2);
    path.pop();
  };
  /** Alive tiles reachable sideways from t in one direction (the row it is holding up). */
  const chain = (t: number, side: readonly (readonly number[])[]) => {
    let len = 0;
    let cur = t;
    for (;;) {
      let next = -1;
      for (const j of side[cur]!) if (alive[j]) next = j;
      if (next < 0 || len > n) return len;
      len++;
      cur = next;
    }
  };
  const blocks = (t: number) => {
    let s = g.positions[t]!.z * 2;
    for (const j of g.below[t]!) if (alive[j]) s += 3;
    s += chain(t, g.left) + chain(t, g.right);
    return s;
  };

  const mark = new Uint8Array(n);
  const coversOwnMatch = (i: number): boolean => {
    mark.fill(0);
    const stack = [i];
    while (stack.length) {
      const t = stack.pop()!;
      for (const j of g.above[t]!) {
        if (!alive[j] || mark[j]) continue;
        if (keys[j] === keys[i]) return true;
        mark[j] = 1;
        stack.push(j);
      }
    }
    return false;
  };

  const dfs = (): boolean => {
    if (remaining === 0) return true;
    if (++nodes > maxNodes) {
      exhausted = true;
      return false;
    }
    const k = aliveKey(alive);
    if (visited.has(k)) return false;
    visited.add(k);

    // Prune: the last two tiles of a key where one (transitively) covers the other.
    for (let i = 0; i < n; i++) {
      if (!alive[i] || count.get(keys[i]!) !== 2) continue;
      if (coversOwnMatch(i)) return false;
    }
    const freeBy = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      if (!isTileFree(g, alive, i)) continue;
      const list = freeBy.get(keys[i]!);
      if (list) list.push(i);
      else freeBy.set(keys[i]!, [i]);
    }
    // Safe clears: every remaining tile of this key is free.
    for (const [key, list] of freeBy) {
      const c = count.get(key)!;
      if (list.length === c && (c === 2 || c === 4)) {
        remove(list[0]!, list[1]!);
        if (c === 4) remove(list[2]!, list[3]!);
        if (dfs()) return true;
        if (c === 4) restore(list[2]!, list[3]!);
        restore(list[0]!, list[1]!);
        return false;
      }
    }
    const cands: { a: number; b: number; score: number }[] = [];
    for (const [key, list] of freeBy) {
      if (list.length < 2) continue;
      const closes = count.get(key) === 2 ? 4 : 0;
      for (let x = 0; x < list.length; x++)
        for (let y = x + 1; y < list.length; y++) cands.push({ a: list[x]!, b: list[y]!, score: blocks(list[x]!) + blocks(list[y]!) + closes + (noise ? noise.next() * 10 : 0) });
    }
    cands.sort((p, q) => q.score - p.score);
    for (const c of cands) {
      remove(c.a, c.b);
      if (dfs()) return true;
      restore(c.a, c.b);
      if (exhausted) return false;
    }
    return false;
  };

  if (dfs()) return { status: 'solved', pairs: path.slice() };
  return exhausted ? { status: 'unknown' } : { status: 'unsolvable' };
}

// ---------------------------------------------------------------- reverse construction

/** Unplaced horizontal component containing q must contain a tile with an empty side. */
function componentViable(g: TileGeometry, inSet: ArrayLike<number>, placed: Uint8Array, q: number, seen: Uint8Array): boolean {
  const stack = [q];
  seen[q] = 1;
  let viable = false;
  while (stack.length) {
    const t = stack.pop()!;
    let leftAny = false,
      rightAny = false;
    for (const j of g.left[t]!) {
      if (!inSet[j]) continue;
      leftAny = true;
      if (!placed[j] && !seen[j]) {
        seen[j] = 1;
        stack.push(j);
      }
    }
    for (const j of g.right[t]!) {
      if (!inSet[j]) continue;
      rightAny = true;
      if (!placed[j] && !seen[j]) {
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (!leftAny || !rightAny) viable = true;
  }
  return viable;
}

function noDeadEnds(g: TileGeometry, inSet: ArrayLike<number>, placed: Uint8Array, touched: number[]): boolean {
  const seen = new Uint8Array(placed.length);
  for (const t of touched) {
    for (const q of [...g.left[t]!, ...g.right[t]!]) {
      if (!inSet[q] || placed[q] || seen[q]) continue;
      if (!componentViable(g, inSet, placed, q, seen)) return false;
    }
  }
  return true;
}

function placeable(g: TileGeometry, inSet: ArrayLike<number>, placed: Uint8Array, i: number): boolean {
  if (!inSet[i] || placed[i]) return false;
  for (const j of g.below[i]!) if (inSet[j] && !placed[j]) return false;
  return true;
}

/**
 * Builds a removal order for the positions in `inSet` (a full clear, pairs in
 * play order) by placing pairs that would be free in reverse. null if the
 * shape could not be built in `attempts` tries.
 */
export function constructTileOrder(g: TileGeometry, inSet: ArrayLike<number>, rng: Rng, attempts = 40): [number, number][] | null {
  const n = g.positions.length;
  let total = 0;
  for (let i = 0; i < n; i++) if (inSet[i]) total++;
  if (total % 2 !== 0) return null;
  if (total === 0) return [];
  for (let attempt = 0; attempt < attempts; attempt++) {
    const placed = new Uint8Array(n);
    const order: [number, number][] = [];
    let left = total;
    let ok = true;
    while (left > 0) {
      const cands: number[] = [];
      for (let i = 0; i < n; i++) if (placeable(g, inSet, placed, i)) cands.push(i);
      rng.shuffle(cands);
      let done = false;
      for (const p1 of cands) {
        placed[p1] = 1;
        if (!isTileFree(g, placed, p1)) {
          placed[p1] = 0;
          continue;
        }
        const seconds: number[] = [];
        for (let j = 0; j < n; j++) if (placeable(g, inSet, placed, j)) seconds.push(j);
        rng.shuffle(seconds);
        let p2 = -1;
        for (const j of seconds) {
          placed[j] = 1;
          const ok = isTileFree(g, placed, j) && isTileFree(g, placed, p1) && noDeadEnds(g, inSet, placed, [p1, j]);
          placed[j] = 0;
          if (ok) {
            p2 = j;
            break;
          }
        }
        if (p2 >= 0) {
          placed[p2] = 1;
          order.push([p1, p2]);
          left -= 2;
          done = true;
          break;
        }
        placed[p1] = 0;
      }
      if (!done) {
        ok = false;
        break;
      }
    }
    if (ok) return order.reverse();
  }
  return null;
}

/** Replays a removal order: every pair must be free and matching when removed, ending empty. */
export function checkTileOrder(g: TileGeometry, keys: ArrayLike<number>, aliveIn: ArrayLike<number>, order: readonly (readonly [number, number])[]): boolean {
  const alive = Uint8Array.from({ length: g.positions.length }, (_, i) => (aliveIn[i] ? 1 : 0));
  for (const [a, b] of order) {
    if (a === b || keys[a] !== keys[b] || !isTileFree(g, alive, a) || !isTileFree(g, alive, b)) return false;
    alive[a] = 0;
    alive[b] = 0;
  }
  return alive.every((v) => v === 0);
}

// ---------------------------------------------------------------- generator

export interface TilesParams {
  layout: string;
  /** Number of distinct match keys in the deal (face variety), 1..20. */
  kinds: number;
}

export interface TilesPuzzle {
  seed: string;
  layout: string;
  kinds: number;
  /** Face id per tile (tile id = index into the layout's positions). */
  faces: string[];
  /** A known full clear, pairs in play order. */
  solution: [number, number][];
}

export function tilesParamsForLevel(level: number): TilesParams {
  const l = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  const idx = (l - 1) % TILE_LAYOUTS.length;
  const cycle = Math.floor((l - 1) / TILE_LAYOUTS.length);
  const layout = TILE_LAYOUTS[idx]!;
  const pairs = parseTileLayout(layout).length / 2;
  const kinds = clamp(5 + idx * 3 + cycle * 2, 4, Math.min(TILE_MATCH_KEYS, pairs));
  return { layout: layout.id, kinds };
}

/** Daily deal parameters, picked from the seed (a mid-sized layout, full-ish variety). */
export function tilesDailyParams(seed: string): TilesParams {
  const rng = new Rng(`tiles-daily:${seed}`);
  const layout = rng.pick(['lotus', 'bridge', 'pagoda', 'moon']);
  const pairs = tileGeometry(layout).positions.length / 2;
  return { layout, kinds: Math.min(TILE_MATCH_KEYS, pairs, 14) };
}

/** Face pairs for `pairs` pairs over `keys`; family pairs cycle through distinct members. */
function facePairs(keys: readonly number[], pairs: number): [number, number][] {
  const out: [number, number][] = [];
  const used = new Map<number, number>();
  for (let i = 0; i < pairs; i++) {
    const k = keys[i % keys.length]!;
    const members = KEY_FACES[k]!;
    const u = used.get(k) ?? 0;
    used.set(k, u + 1);
    out.push([members[(2 * u) % members.length]!, members[(2 * u + 1) % members.length]!]);
  }
  return out;
}

function assignFaces(order: readonly [number, number][], pairs: [number, number][], faces: number[], rng: Rng): void {
  rng.shuffle(pairs);
  order.forEach(([a, b], i) => {
    const [f1, f2] = pairs[i]!;
    const swap = rng.chance(0.5);
    faces[a] = swap ? f2 : f1;
    faces[b] = swap ? f1 : f2;
  });
}

export function generateTilesPuzzle(seed: string, params: TilesParams): TilesPuzzle {
  if (!hasOwn(TILE_LAYOUT_BY_ID, params.layout)) throw new RangeError(`unknown layout ${String(params.layout)}`);
  const g = tileGeometry(params.layout);
  const n = g.positions.length;
  const kinds = clamp(Math.floor(params.kinds) || 1, 1, Math.min(TILE_MATCH_KEYS, n / 2));
  const rng = new Rng(`tiles:${seed}:${params.layout}:${kinds}`);
  const all = new Uint8Array(n).fill(1);
  for (let attempt = 0; attempt < 20; attempt++) {
    const order = constructTileOrder(g, all, rng);
    if (!order) continue;
    const keys = rng.shuffle(Array.from({ length: TILE_MATCH_KEYS }, (_, k) => k)).slice(0, kinds);
    const faces = new Array<number>(n).fill(0);
    assignFaces(order, facePairs(keys, n / 2), faces, rng);
    if (!checkTileOrder(g, faces.map((f) => FACE_KEY[f]!), all, order)) continue;
    return { seed, layout: g.layout, kinds, faces: faces.map((f) => TILE_FACES[f]!.id), solution: order.map(([a, b]) => [a, b]) };
  }
  throw new Error(`could not generate a Tile Garden deal for seed ${seed}`);
}

export function generateTilesDaily(seed: string): TilesPuzzle {
  return generateTilesPuzzle(seed, tilesDailyParams(seed));
}

export function validateTilesPuzzle(p: TilesPuzzle): string | null {
  if (!isRecord(p) || !hasOwn(TILE_LAYOUT_BY_ID, p.layout)) return 'unknown layout';
  const g = tileGeometry(p.layout);
  if (!Array.isArray(p.faces) || p.faces.length !== g.positions.length) return 'faces length mismatch';
  if (!p.faces.every((f) => hasOwn(FACE_INDEX, f))) return 'unknown face';
  const keys = p.faces.map((f) => FACE_KEY[FACE_INDEX[f]!]!);
  const counts = new Map<number, number>();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  if ([...counts.values()].some((c) => c % 2 !== 0)) return 'each match key needs an even count';
  if (!Array.isArray(p.solution) || !checkTileOrder(g, keys, new Uint8Array(keys.length).fill(1), p.solution)) return 'solution does not clear the board';
  return null;
}

// ---------------------------------------------------------------- discoveries

/** Album entries: `face:<faceId>` (cleared at least once) and `layout:<layoutId>` (completed). */
export const TILES_DISCOVERY_CATALOGUE: readonly { id: string; name: string }[] = [
  ...TILE_FACES.map((f) => ({ id: `face:${f.id}`, name: f.name })),
  ...TILE_LAYOUTS.map((l) => ({ id: `layout:${l.id}`, name: l.name })),
];

export interface TilesDiscoveries {
  faces: string[];
  layouts: string[];
}

// ---------------------------------------------------------------- session

export type TilesAction = { type: 'match'; a: number; b: number } | { type: 'shuffle'; n: number };

export type TilesEvent =
  | { type: 'select'; id: number }
  | { type: 'deselect'; id: number }
  | { type: 'match'; a: number; b: number; faceA: string; faceB: string; remaining: number; discovered: string[] }
  | { type: 'mismatchSoft'; from: number; id: number }
  | { type: 'blocked'; id: number }
  | { type: 'stuck'; remaining: number }
  | { type: 'shuffle'; remaining: number; restored: number }
  | { type: 'solved'; layout: string; moves: number; hintsUsed: number; newLayout: boolean }
  | { type: 'undo'; action: TilesAction }
  | { type: 'restart' }
  | { type: 'invalid' };

export type TilesHint = { kind: 'pair'; a: number; b: number } | { kind: 'shuffle' } | { kind: 'solved' };

export interface TileView {
  id: number;
  x: number;
  y: number;
  z: number;
  face: string;
  alive: boolean;
  free: boolean;
}

export interface TilesSave {
  seed: string;
  layout: string;
  kinds: number;
  /** The current line of play (what undo walks back through). */
  actions: TilesAction[];
  /** Shuffles ever made, so every new shuffle deals differently. */
  shuffles: number;
  matches: number;
  hintsUsed: number;
  everSolved: boolean;
  discoveredFaces: string[];
  completedLayouts: string[];
}

interface Snapshot {
  alive: Uint8Array;
  faces: Int16Array;
  removed: [number, number][];
}

const MAX_SAVED_ACTIONS = 1000;
const MAX_SEED_LENGTH = 200;

export class TilesGame {
  readonly geometry: TileGeometry;
  private alive: Uint8Array;
  private faces: Int16Array;
  private removed: [number, number][] = [];
  private history: { snap: Snapshot; action: TilesAction }[] = [];
  private selectedId: number | null = null;
  private plan: { keys: string[]; pairs: [number, number][] } | null = null;
  private faceSet: Set<string>;
  private layoutSet: Set<string>;
  private shuffleCounter = 0;
  /** True once `solved` has been emitted for this deal; never emitted again. */
  everSolved = false;
  /** Pairs cleared in total (undone ones included), for stats. */
  matches = 0;
  hintsUsed = 0;

  constructor(
    readonly puzzle: TilesPuzzle,
    discoveries: Partial<TilesDiscoveries> = {},
  ) {
    const err = validateTilesPuzzle(puzzle);
    if (err) throw new Error(`invalid Tile Garden puzzle: ${err}`);
    this.geometry = tileGeometry(puzzle.layout);
    const n = this.geometry.positions.length;
    this.alive = new Uint8Array(n).fill(1);
    this.faces = Int16Array.from(puzzle.faces.map((f) => FACE_INDEX[f]!));
    this.faceSet = new Set(cleanIds(discoveries.faces, TILE_FACE_BY_ID));
    this.layoutSet = new Set(cleanIds(discoveries.layouts, TILE_LAYOUT_BY_ID));
    this.setPlan(puzzle.solution);
  }

  /** Never throws: garbage falls back to a fresh default deal. */
  static fromSave(data: unknown): TilesGame {
    const s = isRecord(data) ? data : {};
    const seed = typeof s.seed === 'string' && s.seed.length <= MAX_SEED_LENGTH ? s.seed : 'tiles';
    const layout = typeof s.layout === 'string' && hasOwn(TILE_LAYOUT_BY_ID, s.layout) ? s.layout : TILE_LAYOUTS[0]!.id;
    const kinds = Number.isInteger(s.kinds) ? (s.kinds as number) : tilesParamsForLevel(1).kinds;
    const disc = { faces: cleanIds(s.discoveredFaces, TILE_FACE_BY_ID), layouts: cleanIds(s.completedLayouts, TILE_LAYOUT_BY_ID) };
    let g: TilesGame;
    try {
      g = new TilesGame(generateTilesPuzzle(seed, { layout, kinds }), disc);
    } catch {
      g = new TilesGame(generateTilesPuzzle('tiles', tilesParamsForLevel(1)), disc);
    }
    const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, 1e9) : 0);
    g.shuffleCounter = count(s.shuffles);
    const actions = Array.isArray(s.actions) ? s.actions.slice(0, MAX_SAVED_ACTIONS) : [];
    for (const a of actions) {
      if (!isRecord(a)) break;
      if (a.type === 'match' && Number.isInteger(a.a) && Number.isInteger(a.b)) {
        if (!g.canMatch(a.a as number, a.b as number)) break;
        g.applyMatch(a.a as number, a.b as number);
      } else if (a.type === 'shuffle' && Number.isInteger(a.n) && (a.n as number) >= 0 && (a.n as number) < 1e9) {
        if (g.remaining === 0) break;
        g.applyShuffle(a.n as number);
        g.shuffleCounter = Math.max(g.shuffleCounter, (a.n as number) + 1);
      } else break;
    }
    g.selectedId = null;
    g.matches = Math.max(count(s.matches), g.removed.length);
    g.hintsUsed = count(s.hintsUsed);
    g.everSolved = s.everSolved === true || g.solved;
    if (g.solved) g.layoutSet.add(g.puzzle.layout);
    return g;
  }

  toSave(): TilesSave {
    return {
      seed: this.puzzle.seed,
      layout: this.puzzle.layout,
      kinds: this.puzzle.kinds,
      actions: this.history.map((h) => ({ ...h.action })),
      shuffles: this.shuffleCounter,
      matches: this.matches,
      hintsUsed: this.hintsUsed,
      everSolved: this.everSolved,
      discoveredFaces: this.discoveredFaces,
      completedLayouts: this.completedLayouts,
    };
  }

  // ---- queries ------------------------------------------------------------

  get size(): number {
    return this.alive.length;
  }

  get remaining(): number {
    let r = 0;
    for (const v of this.alive) r += v;
    return r;
  }

  get solved(): boolean {
    return this.remaining === 0;
  }

  get selected(): number | null {
    return this.selectedId;
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  get discoveredFaces(): string[] {
    return TILE_FACES.filter((f) => this.faceSet.has(f.id)).map((f) => f.id);
  }

  get completedLayouts(): string[] {
    return TILE_LAYOUTS.filter((l) => this.layoutSet.has(l.id)).map((l) => l.id);
  }

  /** Album ids, see TILES_DISCOVERY_CATALOGUE. */
  get discoveries(): string[] {
    return [...this.discoveredFaces.map((f) => `face:${f}`), ...this.completedLayouts.map((l) => `layout:${l}`)];
  }

  get tiles(): TileView[] {
    return this.geometry.positions.map((p, id) => ({ id, ...p, face: this.faceOf(id)!, alive: this.alive[id] === 1, free: this.isFree(id) }));
  }

  faceOf(id: number): string | undefined {
    const f = Number.isInteger(id) ? this.faces[id] : undefined;
    return f === undefined ? undefined : TILE_FACES[f]?.id;
  }

  isAlive(id: number): boolean {
    return Number.isInteger(id) && this.alive[id] === 1;
  }

  isFree(id: number): boolean {
    return this.isAlive(id) && isTileFree(this.geometry, this.alive, id);
  }

  private keyOf(id: number): number {
    return FACE_KEY[this.faces[id]!]!;
  }

  canMatch(a: number, b: number): boolean {
    return a !== b && this.isFree(a) && this.isFree(b) && this.keyOf(a) === this.keyOf(b);
  }

  /** Every free matching pair right now. */
  availablePairs(): [number, number][] {
    const byKey = new Map<number, number[]>();
    for (let i = 0; i < this.size; i++) {
      if (!this.isFree(i)) continue;
      const k = this.keyOf(i);
      byKey.set(k, [...(byKey.get(k) ?? []), i]);
    }
    const out: [number, number][] = [];
    for (const list of byKey.values()) for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) out.push([list[x]!, list[y]!]);
    return out;
  }

  hasMoves(): boolean {
    const seen = new Set<number>();
    for (let i = 0; i < this.size; i++) {
      if (!this.isFree(i)) continue;
      const k = this.keyOf(i);
      if (seen.has(k)) return true;
      seen.add(k);
    }
    return false;
  }

  private keysArray(): number[] {
    return Array.from(this.faces, (f) => FACE_KEY[f]!);
  }

  private stateKey(alive: ArrayLike<number> = this.alive): string {
    return `${aliveKey(alive)}|${this.faces.join(',')}`;
  }

  /** Is the current position still clearable? (bounded search; 'unknown' when too deep) */
  solveFromHere(maxNodes = 50_000): TilesSolveResult {
    return solveTiles(this.geometry, this.keysArray(), this.alive, maxNodes);
  }

  // ---- actions ------------------------------------------------------------

  /** Tap a tile: select, deselect, match, or softly switch selection. */
  select(id: number): TilesEvent[] {
    if (!this.isAlive(id)) return [{ type: 'invalid' }];
    if (!this.isFree(id)) return [{ type: 'blocked', id }];
    const cur = this.selectedId;
    if (cur === null || !this.isFree(cur)) {
      this.selectedId = id;
      return [{ type: 'select', id }];
    }
    if (cur === id) {
      this.selectedId = null;
      return [{ type: 'deselect', id }];
    }
    if (!this.canMatch(cur, id)) {
      this.selectedId = id;
      return [{ type: 'mismatchSoft', from: cur, id }];
    }
    this.selectedId = null;
    return this.match(cur, id);
  }

  /** Clear two tiles directly (used by select and by hint-driven UIs). */
  match(a: number, b: number): TilesEvent[] {
    if (!this.canMatch(a, b)) return [{ type: 'invalid' }];
    const faceA = this.faceOf(a)!;
    const faceB = this.faceOf(b)!;
    const discovered = [...new Set([faceA, faceB])].filter((f) => !this.faceSet.has(f));
    this.applyMatch(a, b);
    this.matches++;
    this.selectedId = null;
    const remaining = this.remaining;
    const events: TilesEvent[] = [{ type: 'match', a, b, faceA, faceB, remaining, discovered }];
    if (remaining === 0) {
      const newLayout = !this.layoutSet.has(this.puzzle.layout);
      this.layoutSet.add(this.puzzle.layout);
      if (!this.everSolved) {
        this.everSolved = true;
        events.push({ type: 'solved', layout: this.puzzle.layout, moves: this.matches, hintsUsed: this.hintsUsed, newLayout });
      }
    } else if (!this.hasMoves()) events.push({ type: 'stuck', remaining });
    return events;
  }

  private snapshot(): Snapshot {
    return { alive: this.alive.slice(), faces: this.faces.slice(), removed: this.removed.map(([a, b]) => [a, b]) };
  }

  private applyMatch(a: number, b: number): void {
    this.history.push({ snap: this.snapshot(), action: { type: 'match', a, b } });
    this.alive[a] = 0;
    this.alive[b] = 0;
    this.removed.push([a, b]);
    this.faceSet.add(this.faceOf(a)!);
    this.faceSet.add(this.faceOf(b)!);
  }

  /**
   * Free shuffle: redistributes the remaining faces so the position can be
   * cleared again. Allowed at any time while tiles remain (most useful after
   * a `stuck` event). Undoable.
   */
  shuffle(): TilesEvent[] {
    if (this.solved) return [{ type: 'invalid' }];
    const n = this.shuffleCounter++;
    const restored = this.applyShuffle(n);
    this.selectedId = null;
    return [{ type: 'shuffle', remaining: this.remaining, restored }];
  }

  /** Returns how many pairs had to be returned to the board (usually 0). */
  private applyShuffle(n: number): number {
    const snap = this.snapshot();
    const rng = new Rng(`tiles:${this.puzzle.seed}:shuffle:${n}`);
    const g = this.geometry;
    let restored = 0;
    let order: [number, number][] | null = null;
    const inSet = this.alive.slice();
    for (;;) {
      order = constructTileOrder(g, inSet, rng, restored === 0 ? 40 : 12);
      if (order || restored >= this.removed.length) break;
      // This shape cannot be cleared by any faces: return the latest pair.
      const [a, b] = this.removed[this.removed.length - 1 - restored]!;
      inSet[a] = 1;
      inSet[b] = 1;
      restored++;
    }
    if (!order) order = this.puzzle.solution.map(([a, b]) => [a, b]); // whole board: always clearable
    if (restored > 0) {
      this.removed.length -= restored;
      this.alive = inSet;
    }
    // Pair the remaining faces within their match keys, then redeal them.
    const byKey = new Map<number, number[]>();
    for (let i = 0; i < this.size; i++) if (this.alive[i]) byKey.set(this.keyOf(i), [...(byKey.get(this.keyOf(i)) ?? []), this.faces[i]!]);
    const pairs: [number, number][] = [];
    for (const list of byKey.values()) for (let i = 0; i + 1 < list.length; i += 2) pairs.push([list[i]!, list[i + 1]!]);
    const faces = Array.from(this.faces);
    assignFaces(order, pairs, faces, rng);
    this.faces = Int16Array.from(faces);
    this.history.push({ snap, action: { type: 'shuffle', n } });
    this.setPlan(order);
    return restored;
  }

  /** Unlimited undo: restores the last cleared pair (or reverts a shuffle). */
  undo(): TilesEvent[] {
    const h = this.history.pop();
    if (!h) return [];
    this.alive = h.snap.alive;
    this.faces = h.snap.faces;
    this.removed = h.snap.removed;
    this.selectedId = null;
    return [{ type: 'undo', action: { ...h.action } }];
  }

  restart(): TilesEvent[] {
    this.alive = new Uint8Array(this.size).fill(1);
    this.faces = Int16Array.from(this.puzzle.faces.map((f) => FACE_INDEX[f]!));
    this.removed = [];
    this.history = [];
    this.selectedId = null;
    this.setPlan(this.puzzle.solution);
    return [{ type: 'restart' }];
  }

  private setPlan(pairs: readonly (readonly [number, number])[]): void {
    const keys: string[] = [];
    const alive = this.alive.slice();
    for (const [a, b] of pairs) {
      keys.push(this.stateKey(alive));
      alive[a] = 0;
      alive[b] = 0;
    }
    this.plan = { keys, pairs: pairs.map(([a, b]) => [a, b]) };
  }

  /**
   * A free matching pair that keeps the garden clearable. Follows one cached
   * plan while the player follows it, so hints never ping-pong. When the
   * position can no longer be cleared, suggests the free shuffle.
   */
  hint(maxNodes = 30_000): TilesHint {
    if (this.solved) return { kind: 'solved' };
    this.hintsUsed++;
    const key = this.stateKey();
    const at = this.plan?.keys.indexOf(key) ?? -1;
    if (this.plan && at >= 0) {
      const [a, b] = this.plan.pairs[at]!;
      if (this.canMatch(a, b)) return { kind: 'pair', a, b };
    }
    const r = this.solveFromHere(maxNodes);
    if (r.status === 'solved' && r.pairs[0]) {
      this.setPlan(r.pairs);
      return { kind: 'pair', a: r.pairs[0][0], b: r.pairs[0][1] };
    }
    if (r.status === 'unknown') {
      // Search too deep to be sure: offer the best-looking available pair.
      const first = this.availablePairs()[0];
      if (first) return { kind: 'pair', a: first[0], b: first[1] };
    }
    return { kind: 'shuffle' };
  }
}

function cleanIds(v: unknown, table: Readonly<Record<string, unknown>>): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const id of v.slice(0, 500)) if (typeof id === 'string' && hasOwn(table, id)) out.add(id);
  return [...out];
}
