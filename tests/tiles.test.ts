import { Rng } from '../src/engine/core/rng';
import {
  TILES_DISCOVERY_CATALOGUE,
  TILE_FACES,
  TILE_FACE_BY_ID,
  TILE_FAMILIES,
  TILE_LAYOUTS,
  TILE_LAYOUT_BY_ID,
  TILE_MATCH_KEYS,
  TilesGame,
  checkTileOrder,
  constructTileOrder,
  generateTilesDaily,
  generateTilesPuzzle,
  isTileFree,
  parseTileLayout,
  solveTiles,
  tileFacesMatch,
  tileGeometry,
  tilesDailyParams,
  tilesParamsForLevel,
  validateTileLayout,
  validateTilesPuzzle,
  type TileGeometry,
  type TilesEvent,
  type TilesPuzzle,
} from '../src/engine/games/tiles/tiles';

/** Match key per tile computed independently of the engine (family or own id). */
const keysOf = (faces: readonly string[]): number[] => {
  const ids = new Map<string, number>();
  return faces.map((f) => {
    const k = TILE_FACE_BY_ID[f]!.family ?? f;
    if (!ids.has(k)) ids.set(k, ids.size);
    return ids.get(k)!;
  });
};

/** Brute-force freeness straight from the geometry definition. */
function bruteFree(g: TileGeometry, alive: ArrayLike<number>, i: number): boolean {
  if (!alive[i]) return false;
  const p = g.positions[i]!;
  let left = false,
    right = false;
  for (let j = 0; j < g.positions.length; j++) {
    if (j === i || !alive[j]) continue;
    const q = g.positions[j]!;
    if (Math.abs(q.y - p.y) >= 2) continue;
    if (q.z > p.z && Math.abs(q.x - p.x) < 2) return false;
    if (q.z === p.z && q.x === p.x - 2) left = true;
    if (q.z === p.z && q.x === p.x + 2) right = true;
  }
  return !(left && right);
}

const ofType = <T extends TilesEvent['type']>(ev: TilesEvent[], type: T) => ev.filter((e): e is Extract<TilesEvent, { type: T }> => e.type === type);

function newGame(seed = 'g', level = 1): TilesGame {
  return new TilesGame(generateTilesPuzzle(seed, tilesParamsForLevel(level)));
}

/** Plays random available pairs until stuck or solved. */
function playRandomly(g: TilesGame, seed: string): void {
  const rng = new Rng(seed);
  for (;;) {
    const p = g.availablePairs();
    if (p.length === 0) return;
    const [a, b] = rng.pick(p);
    g.match(a, b);
  }
}

/** Finds a game that random play leaves stuck. */
function stuckGame(level: number, wantRestore = false): TilesGame {
  for (let s = 0; s < 400; s++) {
    const g = newGame(`stuck${s}`, level);
    playRandomly(g, `play${s}`);
    if (g.solved) continue;
    if (wantRestore) {
      const probe = TilesGame.fromSave(g.toSave());
      const e = probe.shuffle()[0] as { restored: number };
      if (e.restored === 0) continue;
    }
    return g;
  }
  throw new Error('no stuck game found');
}

describe('catalogue', () => {
  it('has ~18 nature faces in 5 suits plus 2 season families of 4', () => {
    const plain = TILE_FACES.filter((f) => f.family === null);
    expect(plain.length).toBe(18);
    expect(new Set(plain.map((f) => f.suit))).toEqual(new Set(['leaves', 'shells', 'flowers', 'stones', 'birds']));
    for (const fam of TILE_FAMILIES) expect(TILE_FACES.filter((f) => f.family === fam.id).length).toBe(4);
    expect(TILE_MATCH_KEYS).toBe(20);
    expect(new Set(TILE_FACES.map((f) => f.id)).size).toBe(TILE_FACES.length);
    expect(TILE_FACES.every((f) => f.name.length > 0)).toBe(true);
  });

  it('matching: same face, or any two of one family; never across families', () => {
    expect(tileFacesMatch('leaf-oak', 'leaf-oak')).toBe(true);
    expect(tileFacesMatch('leaf-oak', 'leaf-maple')).toBe(false);
    expect(tileFacesMatch('blossom-spring', 'blossom-winter')).toBe(true);
    expect(tileFacesMatch('sky-spring', 'sky-autumn')).toBe(true);
    expect(tileFacesMatch('blossom-spring', 'sky-spring')).toBe(false);
    expect(tileFacesMatch('__proto__', '__proto__')).toBe(false);
    expect(tileFacesMatch('constructor', 'leaf-oak')).toBe(false);
  });

  it('discovery catalogue lists every face and layout with unique prefixed ids', () => {
    expect(TILES_DISCOVERY_CATALOGUE.length).toBe(TILE_FACES.length + TILE_LAYOUTS.length);
    expect(new Set(TILES_DISCOVERY_CATALOGUE.map((d) => d.id)).size).toBe(TILES_DISCOVERY_CATALOGUE.length);
    expect(TILES_DISCOVERY_CATALOGUE.every((d) => /^(face|layout):/.test(d.id) && d.name.length > 0)).toBe(true);
    expect('__proto__' in TILE_FACE_BY_ID).toBe(false);
  });
});

describe('layouts', () => {
  it('six hand-authored layouts with the intended sizes', () => {
    expect(TILE_LAYOUTS.map((l) => [l.id, parseTileLayout(l).length])).toEqual([
      ['pebble', 24],
      ['lotus', 36],
      ['bridge', 48],
      ['pagoda', 72],
      ['moon', 96],
      ['turtle', 112],
    ]);
    expect(Object.keys(TILE_LAYOUT_BY_ID).length).toBe(6);
  });

  it('every layout is valid: even count, no overlaps, nothing floating, uses half steps', () => {
    for (const l of TILE_LAYOUTS) {
      expect(validateTileLayout(l)).toBeNull();
      const pos = parseTileLayout(l);
      const keys = new Set(pos.map((p) => `${p.x},${p.y},${p.z}`));
      expect(keys.size).toBe(pos.length);
      expect(Math.max(...pos.map((p) => p.z))).toBeGreaterThanOrEqual(2);
    }
    // Half-step offsets exist somewhere (odd x or odd y).
    expect(TILE_LAYOUTS.flatMap((l) => parseTileLayout(l)).some((p) => p.x % 2 === 1 || p.y % 2 === 1)).toBe(true);
  });

  it('validateTileLayout catches overlap, odd counts and floating tiles', () => {
    expect(validateTileLayout({ id: 'x', name: 'x', layers: [['oo']] })).toMatch(/even|overlap/);
    expect(validateTileLayout({ id: 'x', name: 'x', layers: [['ooo.']] })).toMatch(/overlap|even/);
    expect(validateTileLayout({ id: 'x', name: 'x', layers: [['o.o.o.']] })).toMatch(/even/);
    expect(validateTileLayout({ id: 'x', name: 'x', layers: [['o.o.'], ['', '', 'o.o.']] })).toMatch(/floating/);
    expect(validateTileLayout({ id: 'x', name: 'x', layers: [['o.o.o.o.'], ['.o...o..']] })).toBeNull();
    expect(validateTileLayout({ id: 'x', name: 'x', layers: [] })).toMatch(/even/);
  });

  it('geometry relations are symmetric and positions are in draw order', () => {
    for (const l of TILE_LAYOUTS) {
      const g = tileGeometry(l.id);
      expect(tileGeometry(l.id)).toBe(g); // cached
      g.positions.forEach((_, i) => {
        for (const j of g.above[i]!) expect(g.below[j]).toContain(i);
        for (const j of g.left[i]!) expect(g.right[j]).toContain(i);
      });
      for (let i = 1; i < g.positions.length; i++) expect(g.positions[i]!.z).toBeGreaterThanOrEqual(g.positions[i - 1]!.z);
    }
    expect(tileGeometry('__proto__').layout).toBe('pebble');
  });

  it('isTileFree matches a brute-force definition on random boards', () => {
    const rng = new Rng('free');
    for (const l of TILE_LAYOUTS) {
      const g = tileGeometry(l.id);
      for (let t = 0; t < 20; t++) {
        const alive = Uint8Array.from(g.positions, () => (rng.chance(0.7) ? 1 : 0));
        for (let i = 0; i < alive.length; i++) expect(isTileFree(g, alive, i)).toBe(bruteFree(g, alive, i));
      }
    }
  });

  it('a full board: top tile and row ends are free, covered and middle tiles are not', () => {
    const g = tileGeometry('pebble');
    const all = new Uint8Array(g.positions.length).fill(1);
    const top = g.positions.findIndex((p) => p.z === 2);
    expect(isTileFree(g, all, top)).toBe(true);
    const leftEnd = g.positions.findIndex((p) => p.z === 0 && p.x === 0);
    expect(isTileFree(g, all, leftEnd)).toBe(true);
    const middle = g.positions.findIndex((p) => p.z === 0 && p.x === 4 && p.y === 2);
    expect(isTileFree(g, all, middle)).toBe(false);
  });
});

describe('levels and generation', () => {
  it('tilesParamsForLevel cycles layouts and grows face variety', () => {
    const ids = TILE_LAYOUTS.map((l) => l.id);
    for (let level = 1; level <= 36; level++) {
      const p = tilesParamsForLevel(level);
      expect(p.layout).toBe(ids[(level - 1) % ids.length]);
      expect(p.kinds).toBeGreaterThanOrEqual(4);
      expect(p.kinds).toBeLessThanOrEqual(Math.min(TILE_MATCH_KEYS, tileGeometry(p.layout).positions.length / 2));
      if (level > 6) expect(p.kinds).toBeGreaterThanOrEqual(tilesParamsForLevel(level - 6).kinds);
    }
    expect(tilesParamsForLevel(7).kinds).toBeGreaterThan(tilesParamsForLevel(1).kinds);
    for (const bad of [0, -5, NaN, Infinity, 2.7]) expect(TILE_LAYOUT_BY_ID[tilesParamsForLevel(bad).layout]).toBeDefined();
  });

  it('every deal across 200+ seeds and all layouts is valid and solved by an independent DFS solver', () => {
    let deals = 0;
    for (const l of TILE_LAYOUTS) {
      const g = tileGeometry(l.id);
      for (let s = 0; s < 210; s++) {
        const kinds = 4 + (s % 17);
        const p = generateTilesPuzzle(`seed-${s}`, { layout: l.id, kinds });
        expect(validateTilesPuzzle(p)).toBeNull();
        const keys = keysOf(p.faces);
        expect(new Set(keys).size).toBe(Math.min(kinds, g.positions.length / 2));
        const counts = new Map<number, number>();
        keys.forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));
        expect([...counts.values()].every((c) => c % 2 === 0)).toBe(true);
        const r = solveTiles(g, keys, new Uint8Array(keys.length).fill(1), 200_000);
        expect(r.status).toBe('solved');
        if (r.status === 'solved') expect(checkTileOrder(g, keys, new Uint8Array(keys.length).fill(1), r.pairs)).toBe(true);
        deals++;
      }
    }
    expect(deals).toBe(6 * 210);
  }, 120_000);

  it('family tiles show distinct members where possible', () => {
    const p = generateTilesPuzzle('fam', { layout: 'turtle', kinds: 20 });
    for (const fam of TILE_FAMILIES) {
      const members = p.faces.filter((f) => TILE_FACE_BY_ID[f]!.family === fam.id);
      expect(members.length).toBeGreaterThan(0);
      expect(new Set(members).size).toBe(Math.min(4, members.length));
    }
  });

  it('is deterministic by seed and varies between seeds', () => {
    const params = tilesParamsForLevel(4);
    expect(generateTilesPuzzle('same', params)).toEqual(generateTilesPuzzle('same', params));
    expect(generateTilesPuzzle('a', params).faces).not.toEqual(generateTilesPuzzle('b', params).faces);
  });

  it('daily deal: same for everyone on a date, mid-sized layout', () => {
    const seed = 'daily:tiles:2026-12-13';
    expect(generateTilesDaily(seed)).toEqual(generateTilesDaily(seed));
    for (let d = 1; d <= 28; d++) {
      const s = `daily:tiles:2026-02-${String(d).padStart(2, '0')}`;
      const p = tilesDailyParams(s);
      expect(['lotus', 'bridge', 'pagoda', 'moon']).toContain(p.layout);
      expect(validateTilesPuzzle(generateTilesDaily(s))).toBeNull();
    }
  });

  it('rejects unknown layouts and clamps kinds', () => {
    expect(() => generateTilesPuzzle('x', { layout: 'nope', kinds: 5 })).toThrow(RangeError);
    expect(() => generateTilesPuzzle('x', { layout: '__proto__', kinds: 5 })).toThrow(RangeError);
    expect(generateTilesPuzzle('x', { layout: 'pebble', kinds: 999 }).kinds).toBe(12);
    expect(generateTilesPuzzle('x', { layout: 'pebble', kinds: NaN }).kinds).toBe(1);
  });

  it('validateTilesPuzzle rejects broken puzzles', () => {
    const p = generateTilesPuzzle('v', tilesParamsForLevel(1));
    expect(validateTilesPuzzle({ ...p, layout: 'nope' })).toMatch(/layout/);
    expect(validateTilesPuzzle({ ...p, faces: p.faces.slice(1) })).toMatch(/length/);
    expect(validateTilesPuzzle({ ...p, faces: ['bogus', ...p.faces.slice(1)] })).toMatch(/face/);
    const odd = p.faces.slice();
    odd[0] = odd[0] === 'bird-wren' ? 'bird-heron' : 'bird-wren';
    expect(validateTilesPuzzle({ ...p, faces: odd })).toMatch(/even|solution/);
    expect(validateTilesPuzzle({ ...p, solution: p.solution.slice().reverse() })).toMatch(/solution/);
    expect(() => new TilesGame({ ...p, layout: 'nope' })).toThrow();
  });

  it('constructTileOrder refuses odd sets and handles empty sets', () => {
    const g = tileGeometry('pebble');
    const rng = new Rng('c');
    expect(constructTileOrder(g, new Uint8Array(g.positions.length), rng)).toEqual([]);
    const one = new Uint8Array(g.positions.length);
    one[0] = 1;
    expect(constructTileOrder(g, one, rng)).toBeNull();
    // Two tiles stacked directly on each other can never be cleared.
    const top = g.positions.findIndex((p) => p.z === 1);
    const under = g.below[top]![0]!;
    const stack = new Uint8Array(g.positions.length);
    stack[top] = 1;
    stack[under] = 1;
    expect(constructTileOrder(g, stack, rng, 5)).toBeNull();
    expect(solveTiles(g, Array.from(stack, () => 0), stack).status).toBe('unsolvable');
  });

  it('solver reports unsolvable for odd key counts and handles an empty board', () => {
    const g = tileGeometry('pebble');
    const n = g.positions.length;
    expect(solveTiles(g, Array.from({ length: n }, (_, i) => i), new Uint8Array(n).fill(1)).status).toBe('unsolvable');
    expect(solveTiles(g, new Array<number>(n).fill(0), new Uint8Array(n))).toEqual({ status: 'solved', pairs: [] });
  });

  it('generation plus solvability check averages under 20 ms for the 112 tile Turtle', () => {
    const params = tilesParamsForLevel(6);
    expect(tileGeometry(params.layout).positions.length).toBe(112);
    generateTilesPuzzle('warm', params);
    const N = 40;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      const p = generateTilesPuzzle(`perf-${i}`, params);
      expect(solveTiles(tileGeometry(p.layout), keysOf(p.faces), new Uint8Array(p.faces.length).fill(1)).status).toBe('solved');
    }
    const avg = (performance.now() - t0) / N;
    expect(avg).toBeLessThan(20);
  });
});

describe('TilesGame selection', () => {
  it('select, deselect, blocked and invalid taps', () => {
    const g = newGame('sel');
    const free = g.tiles.filter((t) => t.free);
    const blocked = g.tiles.find((t) => !t.free)!;
    expect(g.select(blocked.id)).toEqual([{ type: 'blocked', id: blocked.id }]);
    expect(g.selected).toBeNull();
    for (const bad of [-1, 999, 1.5, NaN, Infinity]) expect(g.select(bad)).toEqual([{ type: 'invalid' }]);
    expect(g.select(free[0]!.id)).toEqual([{ type: 'select', id: free[0]!.id }]);
    expect(g.selected).toBe(free[0]!.id);
    // A blocked tap keeps the selection.
    expect(g.select(blocked.id)).toEqual([{ type: 'blocked', id: blocked.id }]);
    expect(g.selected).toBe(free[0]!.id);
    expect(g.select(free[0]!.id)).toEqual([{ type: 'deselect', id: free[0]!.id }]);
    expect(g.selected).toBeNull();
  });

  it('two free non-matching tiles just switch the selection (soft)', () => {
    const g = newGame('soft', 3);
    const free = g.tiles.filter((t) => t.free);
    const a = free[0]!;
    const b = free.find((t) => !tileFacesMatch(t.face, a.face))!;
    g.select(a.id);
    expect(g.select(b.id)).toEqual([{ type: 'mismatchSoft', from: a.id, id: b.id }]);
    expect(g.selected).toBe(b.id);
    expect(g.remaining).toBe(g.size);
  });

  it('tapping a matching free tile clears the pair and reports new discoveries once', () => {
    const g = newGame('match');
    const [a, b] = g.availablePairs()[0]!;
    g.select(a);
    const ev = g.select(b);
    const m = ofType(ev, 'match')[0]!;
    expect(m).toMatchObject({ a, b, remaining: g.size - 2 });
    expect(m.discovered.length).toBeGreaterThan(0);
    expect(g.isAlive(a) || g.isAlive(b)).toBe(false);
    expect(g.selected).toBeNull();
    expect(g.select(a)).toEqual([{ type: 'invalid' }]); // cleared tiles are gone
    expect(g.discoveredFaces).toEqual(expect.arrayContaining(m.discovered));
    // Undo then redo the same match: nothing new to discover.
    g.undo();
    expect(ofType(g.match(a, b), 'match')[0]!.discovered).toEqual([]);
  });

  it('match() refuses non-free, non-matching, same or removed tiles', () => {
    const g = newGame('refuse', 2);
    const blocked = g.tiles.find((t) => !t.free)!.id;
    const free = g.tiles.filter((t) => t.free);
    const mismatch = free.find((t) => !tileFacesMatch(t.face, free[0]!.face))!;
    expect(g.match(free[0]!.id, free[0]!.id)).toEqual([{ type: 'invalid' }]);
    expect(g.match(free[0]!.id, mismatch.id)).toEqual([{ type: 'invalid' }]);
    expect(g.match(free[0]!.id, blocked)).toEqual([{ type: 'invalid' }]);
    expect(g.match(-1, 5000)).toEqual([{ type: 'invalid' }]);
    expect(g.remaining).toBe(g.size);
  });
});

describe('TilesGame play', () => {
  it('playing the known solution clears the board and emits solved exactly once', () => {
    const g = newGame('solve', 2);
    const events: TilesEvent[] = [];
    for (const [a, b] of g.puzzle.solution) events.push(...g.match(a, b));
    expect(g.solved).toBe(true);
    const solved = ofType(events, 'solved');
    expect(solved).toEqual([{ type: 'solved', layout: 'lotus', moves: g.size / 2, hintsUsed: 0, newLayout: true }]);
    expect(ofType(events, 'stuck')).toEqual([]);
    expect(g.completedLayouts).toEqual(['lotus']);
    expect(g.discoveries).toContain('layout:lotus');
    // Undo + re-solve, and restart + re-solve: no duplicate solved event.
    g.undo();
    expect(g.solved).toBe(false);
    const [a, b] = g.puzzle.solution[g.puzzle.solution.length - 1]!;
    expect(ofType(g.match(a, b), 'solved')).toEqual([]);
    expect(g.restart()).toEqual([{ type: 'restart' }]);
    const again: TilesEvent[] = [];
    for (const [x, y] of g.puzzle.solution) again.push(...g.match(x, y));
    expect(ofType(again, 'solved')).toEqual([]);
    expect(g.everSolved).toBe(true);
    expect(g.shuffle()).toEqual([{ type: 'invalid' }]);
    expect(g.hint()).toEqual({ kind: 'solved' });
  });

  it('undo is unlimited and restores pairs in reverse order', () => {
    const g = newGame('undo', 3);
    const start = JSON.stringify(g.tiles);
    const sol = g.puzzle.solution.slice(0, 10);
    for (const [a, b] of sol) g.match(a, b);
    expect(g.remaining).toBe(g.size - 20);
    for (let i = sol.length - 1; i >= 0; i--) {
      const ev = g.undo();
      expect(ev).toEqual([{ type: 'undo', action: { type: 'match', a: sol[i]![0], b: sol[i]![1] } }]);
    }
    expect(JSON.stringify(g.tiles)).toBe(start);
    expect(g.canUndo).toBe(false);
    expect(g.undo()).toEqual([]);
  });

  it('restart returns to the original deal and clears selection and history', () => {
    const g = newGame('restart');
    const start = JSON.stringify(g.tiles);
    const [a, b] = g.puzzle.solution[0]!;
    g.match(a, b);
    g.shuffle();
    g.select(g.tiles.find((t) => t.free)!.id);
    g.restart();
    expect(JSON.stringify(g.tiles)).toBe(start);
    expect(g.selected).toBeNull();
    expect(g.canUndo).toBe(false);
  });

  it('a dead end emits stuck; the free shuffle makes it clearable again', () => {
    let checked = 0;
    for (let s = 0; s < 120 && checked < 40; s++) {
      const g = newGame(`dead${s}`, 1 + (s % 6));
      const rng = new Rng(`walk${s}`);
      let last: TilesEvent[] = [];
      for (;;) {
        const p = g.availablePairs();
        if (p.length === 0) break;
        const [a, b] = rng.pick(p);
        last = g.match(a, b);
      }
      if (g.solved) continue;
      checked++;
      expect(g.hasMoves()).toBe(false);
      expect(ofType(last, 'stuck')).toEqual([{ type: 'stuck', remaining: g.remaining }]);
      expect(g.hint()).toEqual({ kind: 'shuffle' });
      const before = g.remaining;
      const ev = g.shuffle();
      const sh = ofType(ev, 'shuffle')[0]!;
      expect(sh.remaining).toBe(before + 2 * sh.restored);
      expect(g.remaining).toBe(sh.remaining);
      expect(g.hasMoves()).toBe(true);
      expect(g.solveFromHere(200_000).status).toBe('solved');
      // Following hints from here clears the garden.
      for (let i = 0; i < g.size && !g.solved; i++) {
        const h = g.hint();
        expect(h.kind).toBe('pair');
        if (h.kind === 'pair') g.match(h.a, h.b);
      }
      expect(g.solved).toBe(true);
    }
    expect(checked).toBeGreaterThanOrEqual(20);
  }, 60_000);

  it('shuffle keeps the multiset of remaining faces and is undoable', () => {
    const g = newGame('shuf', 4);
    for (const [a, b] of g.puzzle.solution.slice(0, 6)) g.match(a, b);
    const before = g.tiles;
    const faces = (ts: typeof before) => ts.filter((t) => t.alive).map((t) => t.face).sort();
    const ev = g.shuffle();
    expect(ev).toEqual([{ type: 'shuffle', remaining: g.remaining, restored: 0 }]);
    expect(faces(g.tiles)).toEqual(faces(before));
    expect(g.tiles.map((t) => t.alive)).toEqual(before.map((t) => t.alive));
    expect(g.undo()).toEqual([{ type: 'undo', action: { type: 'shuffle', n: 0 } }]);
    expect(g.tiles).toEqual(before);
    // A second shuffle uses a new counter, so it deals differently.
    g.shuffle();
    expect(g.toSave().shuffles).toBe(2);
  });

  it('an unclearable shape gets gently loosened: recent pairs return, nothing is lost', () => {
    const g = stuckGame(1, true);
    const before = g.remaining;
    const discoveries = g.discoveries;
    const ev = g.shuffle();
    const sh = ofType(ev, 'shuffle')[0]!;
    expect(sh.restored).toBeGreaterThan(0);
    expect(g.remaining).toBe(before + 2 * sh.restored);
    expect(g.solveFromHere(200_000).status).toBe('solved');
    expect(g.discoveries).toEqual(discoveries);
    g.undo();
    expect(g.remaining).toBe(before);
  });
});

describe('TilesGame hints', () => {
  it('hint returns a free matching pair from the plan, and following hints clears every layout', () => {
    for (let level = 1; level <= 6; level++) {
      const g = newGame(`hint${level}`, level);
      let steps = 0;
      while (!g.solved) {
        const h = g.hint();
        expect(h.kind).toBe('pair');
        if (h.kind !== 'pair') break;
        expect(g.canMatch(h.a, h.b)).toBe(true);
        g.match(h.a, h.b);
        steps++;
      }
      expect(steps).toBe(g.size / 2); // never ping-pongs
      expect(g.hintsUsed).toBe(steps);
    }
  });

  it('repeated hints without moving give the same pair; deviating re-plans to a solvable pair', () => {
    const g = newGame('stable', 3);
    const h1 = g.hint();
    expect(g.hint()).toEqual(h1);
    // Make a different (random) move, then hints still lead to a full clear.
    const rng = new Rng('dev');
    const pick = rng.pick(g.availablePairs());
    g.match(pick[0], pick[1]);
    for (let i = 0; i < g.size && !g.solved; i++) {
      const h = g.hint();
      if (h.kind === 'shuffle') g.shuffle();
      else if (h.kind === 'pair') g.match(h.a, h.b);
    }
    expect(g.solved).toBe(true);
  });

  it('hint after undo is consistent with the plan (no ping-pong)', () => {
    const g = newGame('pp', 2);
    const h = g.hint();
    if (h.kind !== 'pair') throw new Error('expected pair');
    g.match(h.a, h.b);
    const next = g.hint();
    g.undo();
    expect(g.hint()).toEqual(h);
    g.match(h.a, h.b);
    expect(g.hint()).toEqual(next);
  });
});

describe('TilesGame save', () => {
  it('round-trips mid-game state including shuffles, discoveries and counters', () => {
    const g = newGame('save', 5);
    for (const [a, b] of g.puzzle.solution.slice(0, 8)) g.match(a, b);
    g.shuffle();
    const h = g.hint();
    if (h.kind === 'pair') g.match(h.a, h.b);
    g.shuffle();
    g.undo();
    const save = JSON.parse(JSON.stringify(g.toSave())) as unknown;
    const r = TilesGame.fromSave(save);
    expect(r.tiles).toEqual(g.tiles);
    expect(r.toSave()).toEqual(g.toSave());
    expect(r.discoveries).toEqual(g.discoveries);
    expect(r.hintsUsed).toBe(g.hintsUsed);
    // Undo history survives the round trip.
    while (g.canUndo) {
      expect(r.undo()).toEqual(g.undo());
      expect(r.tiles).toEqual(g.tiles);
    }
  });

  it('a solved save stays solved without re-emitting solved', () => {
    const g = newGame('solvedsave');
    for (const [a, b] of g.puzzle.solution) g.match(a, b);
    const r = TilesGame.fromSave(JSON.parse(JSON.stringify(g.toSave())));
    expect(r.solved).toBe(true);
    expect(r.everSolved).toBe(true);
    expect(r.completedLayouts).toEqual(['pebble']);
    r.undo();
    const [a, b] = r.puzzle.solution[r.puzzle.solution.length - 1]!;
    expect(ofType(r.match(a, b), 'solved')).toEqual([]);
  });

  it('carries discoveries into a new deal', () => {
    const g = new TilesGame(generateTilesPuzzle('next', tilesParamsForLevel(2)), { faces: ['leaf-oak', 'bogus', '__proto__'], layouts: ['pebble', 'nope'] });
    expect(g.discoveries).toEqual(['face:leaf-oak', 'layout:pebble']);
  });

  it('tolerates garbage, partial and hostile saves without throwing', () => {
    const p = generateTilesPuzzle('h', tilesParamsForLevel(1));
    const huge = Array.from({ length: 50_000 }, () => ({ type: 'shuffle', n: 1 }));
    const inputs: unknown[] = [
      undefined,
      null,
      42,
      'save',
      [],
      {},
      { seed: 5, layout: 7, kinds: 'x' },
      { seed: 'x'.repeat(10_000) },
      { layout: '__proto__', kinds: NaN },
      { layout: 'constructor', kinds: Infinity },
      { layout: 'turtle', kinds: -50 },
      { seed: 'h', layout: 'pebble', kinds: p.kinds, actions: [{ type: 'match', a: -1, b: 2 }] },
      { seed: 'h', layout: 'pebble', kinds: p.kinds, actions: [{ type: 'match', a: 0.5, b: NaN }] },
      { seed: 'h', layout: 'pebble', kinds: p.kinds, actions: [null, 5, 'x'] },
      { seed: 'h', layout: 'pebble', kinds: p.kinds, actions: [{ type: 'shuffle', n: -3 }, { type: 'shuffle', n: 1e12 }] },
      { seed: 'h', layout: 'pebble', kinds: p.kinds, actions: huge },
      { seed: 'h', layout: 'pebble', actions: { length: 5 }, shuffles: -9, matches: NaN, hintsUsed: '3', everSolved: 'yes' },
      { discoveredFaces: ['__proto__', 'leaf-oak', 7, 'leaf-oak', 'constructor'], completedLayouts: 'pebble' },
      { discoveredFaces: new Array(100_000).fill('leaf-fern'), completedLayouts: ['toString', 'moon'] },
      JSON.parse('{"__proto__": {"polluted": true}, "seed": "p", "layout": "pebble", "kinds": 5}'),
    ];
    for (const input of inputs) {
      let g!: TilesGame;
      expect(() => (g = TilesGame.fromSave(input))).not.toThrow();
      expect(g.size % 2).toBe(0);
      expect(g.remaining).toBeGreaterThan(0);
      expect(g.hintsUsed).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(g.matches)).toBe(true);
      expect(g.discoveries.every((d) => TILES_DISCOVERY_CATALOGUE.some((c) => c.id === d))).toBe(true);
      expect(() => JSON.stringify(g.toSave())).not.toThrow();
      expect(g.toSave().actions.length).toBeLessThanOrEqual(1000);
      expect(g.hasMoves()).toBe(true);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(TilesGame.fromSave({ seed: 'x'.repeat(10_000) }).puzzle.seed).toBe('tiles');
    expect(TilesGame.fromSave({ discoveredFaces: ['__proto__', 'leaf-oak', 7, 'leaf-oak'] }).discoveredFaces).toEqual(['leaf-oak']);
    expect(TilesGame.fromSave({ completedLayouts: ['toString', 'moon'] }).completedLayouts).toEqual(['moon']);
    expect(TilesGame.fromSave({ shuffles: Infinity }).toSave().shuffles).toBe(0);
  });

  it('replay stops at the first move that no longer applies', () => {
    const g = newGame('replay');
    const [a, b] = g.puzzle.solution[0]!;
    const [c, d] = g.puzzle.solution[1]!;
    const save = { ...g.toSave(), actions: [{ type: 'match', a, b }, { type: 'match', a, b }, { type: 'match', a: c, b: d }] };
    const r = TilesGame.fromSave(save);
    expect(r.remaining).toBe(r.size - 2);
  });
});

describe('puzzle object', () => {
  it('constructor does not mutate the puzzle and game exposes plain views', () => {
    const p: TilesPuzzle = generateTilesPuzzle('pure', tilesParamsForLevel(1));
    const snap = JSON.stringify(p);
    const g = new TilesGame(p);
    for (const [a, b] of p.solution.slice(0, 3)) g.match(a, b);
    g.shuffle();
    expect(JSON.stringify(p)).toBe(snap);
    const t = g.tiles[0]!;
    expect(Object.keys(t).sort()).toEqual(['alive', 'face', 'free', 'id', 'x', 'y', 'z']);
  });
});
