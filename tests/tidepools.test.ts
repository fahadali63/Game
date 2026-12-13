import { Rng } from '../src/engine/core/rng';
import {
  TIDE_DIFFICULTY,
  TidePoolsGame,
  applyPour,
  generateTidePuzzle,
  isPoolComplete,
  isSolved,
  isUniform,
  tideParamsForLevel as paramsForLevel,
  pourAmount,
  solve,
  topColor,
  topRun,
  validatePuzzle,
  type TideDifficulty,
  type TideEvent,
  type TidePuzzle,
  type Pools,
} from '../src/engine/games/tidepools/tidepools';

const CAP = 4;

describe('tide pool rules', () => {
  it('topColor / topRun / isUniform / isPoolComplete', () => {
    expect(topColor([])).toBeUndefined();
    expect(topColor([1, 2, 3])).toBe(3);
    expect(topRun([])).toBe(0);
    expect(topRun([1, 2, 2, 2])).toBe(3);
    expect(topRun([2, 2, 2, 2])).toBe(4);
    expect(topRun([2, 1])).toBe(1);
    expect(isUniform([])).toBe(false);
    expect(isUniform([3, 3])).toBe(true);
    expect(isUniform([3, 4])).toBe(false);
    expect(isPoolComplete([1, 1, 1, 1], 4)).toBe(true);
    expect(isPoolComplete([1, 1, 1], 4)).toBe(false);
    expect(isPoolComplete([1, 1, 1, 2], 4)).toBe(false);
  });

  it('pourAmount: legal and illegal pours', () => {
    const pools: Pools = [[0, 1, 1], [2, 1], [], [3, 3, 3, 3], [1, 1, 1], [0, 0, 0, 1]];
    expect(pourAmount(pools, 0, 1, CAP)).toBe(2); // run of 2 onto matching top, room for 2
    expect(pourAmount(pools, 0, 2, CAP)).toBe(2); // into empty
    expect(pourAmount(pools, 0, 0, CAP)).toBe(0); // self
    expect(pourAmount(pools, 2, 0, CAP)).toBe(0); // from empty
    expect(pourAmount(pools, 0, 3, CAP)).toBe(0); // target full
    expect(pourAmount(pools, 1, 0, CAP)).toBe(1); // top 1 onto top 1 (limited by run 1)
    expect(pourAmount(pools, 0, 4, CAP)).toBe(1); // limited by free space 1
    expect(pourAmount(pools, 3, 2, CAP)).toBe(4);
    expect(pourAmount(pools, 5, 1, CAP)).toBe(1);
    expect(pourAmount(pools, 1, 5, CAP)).toBe(0); // target [0,0,0,1] is full
    expect(pourAmount(pools, 4, 1, CAP)).toBe(2); // 3 ones onto [2,1]: only 2 free slots
    // out of range indices
    expect(pourAmount(pools, -1, 0, CAP)).toBe(0);
    expect(pourAmount(pools, 0, 99, CAP)).toBe(0);
    // mismatching colours
    expect(pourAmount([[0], [1]], 0, 1, CAP)).toBe(0);
  });

  it('applyPour does not mutate its input and reports the move', () => {
    const pools: number[][] = [[0, 1, 1], [1], []];
    const snap = JSON.stringify(pools);
    const r = applyPour(pools, 0, 1, CAP)!;
    expect(JSON.stringify(pools)).toBe(snap);
    expect(r.pools).toEqual([[0], [1, 1, 1], []]);
    expect(r.move).toEqual({ from: 0, to: 1, color: 1, amount: 2 });
    expect(applyPour(pools, 2, 0, CAP)).toBeNull();
  });

  it('isSolved', () => {
    expect(isSolved([[1, 1, 1, 1], [], [2, 2, 2, 2]], 4)).toBe(true);
    expect(isSolved([[1, 1, 1], [1], []], 4)).toBe(false);
    expect(isSolved([[1, 1, 1, 1], [2, 2, 2, 1]], 4)).toBe(false);
    expect(isSolved([[], []], 4)).toBe(true);
  });

  it('validatePuzzle', () => {
    const good: TidePuzzle = { seed: 's', colors: 2, capacity: 2, pools: [[0, 1], [1, 0], []] };
    expect(validatePuzzle(good)).toBeNull();
    expect(validatePuzzle({ ...good, capacity: 1 })).toMatch(/capacity/);
    expect(validatePuzzle({ ...good, capacity: 9 })).toMatch(/capacity/);
    expect(validatePuzzle({ ...good, colors: 0 })).toMatch(/colors/);
    expect(validatePuzzle({ ...good, colors: 13 })).toMatch(/colors/);
    expect(validatePuzzle({ ...good, pools: [[0, 1, 0], [1], []] })).toMatch(/over capacity/);
    expect(validatePuzzle({ ...good, pools: [[0, 5], [1, 0], []] })).toMatch(/bad colour/);
    expect(validatePuzzle({ ...good, pools: [[0, 1.5], [1, 0], []] })).toMatch(/bad colour/);
    expect(validatePuzzle({ ...good, pools: [[0, 0], [1, 0], []] })).toMatch(/exactly/);
    expect(validatePuzzle({ ...good, pools: [[0], [1, 0], []] })).toMatch(/exactly/);
  });
});

function replay(p: TidePuzzle, moves: { from: number; to: number }[]): { game: TidePoolsGame; events: TideEvent[] } {
  const game = new TidePoolsGame(p);
  const events: TideEvent[] = [];
  for (const m of moves) {
    const r = game.pour(m.from, m.to);
    expect(r.ok).toBe(true);
    events.push(...r.events);
  }
  return { game, events };
}

describe('generator', () => {
  for (const diff of Object.keys(TIDE_DIFFICULTY) as TideDifficulty[]) {
    it(`difficulty "${diff}": validates, solvable, replays to a single 'solved' event`, () => {
      for (const seed of ['a', 'b', 'c']) {
        const params = TIDE_DIFFICULTY[diff];
        const p = generateTidePuzzle(`${diff}-${seed}`, params);
        expect(validatePuzzle(p)).toBeNull();
        expect(p.pools.length).toBe(params.colors + params.empties);
        expect(p.pools.filter((x) => x.length === 0).length).toBe(params.empties);
        expect(p.pools.some((pool) => isPoolComplete(pool, p.capacity))).toBe(false);
        const r = solve(p.pools, p.capacity);
        expect(r.status).toBe('solved');
        if (r.status !== 'solved') return;
        const { game, events } = replay(p, r.moves);
        expect(game.solved).toBe(true);
        expect(events.filter((e) => e.type === 'solved')).toHaveLength(1);
        expect(events[events.length - 1]!.type).toBe('solved');
        expect(game.moveCount).toBe(r.moves.length);
        // every colour got a poolComplete event
        expect(new Set(events.flatMap((e) => (e.type === 'poolComplete' ? [e.color] : []))).size).toBe(params.colors);
      }
    });
  }

  it('paramsForLevel(1..60): valid, monotone, capped, puzzle validates and solves', () => {
    let prev = 0;
    for (let level = 1; level <= 60; level++) {
      const params = paramsForLevel(level);
      expect(params.colors).toBeGreaterThanOrEqual(prev);
      expect(params.colors).toBeGreaterThanOrEqual(3);
      expect(params.colors).toBeLessThanOrEqual(12);
      prev = params.colors;
      const p = generateTidePuzzle(`level:${level}`, params);
      expect(validatePuzzle(p)).toBeNull();
      const r = solve(p.pools, p.capacity);
      expect(r.status).toBe('solved');
      if (r.status === 'solved') expect(replay(p, r.moves).game.solved).toBe(true);
    }
    expect(paramsForLevel(1).colors).toBe(3);
    expect(paramsForLevel(0).colors).toBe(3);
    expect(paramsForLevel(-5).colors).toBe(3);
    expect(paramsForLevel(1000).colors).toBe(12);
  });

  it('same seed => identical puzzle; different seed => (almost surely) different', () => {
    const a = generateTidePuzzle('same', TIDE_DIFFICULTY.medium);
    const b = generateTidePuzzle('same', TIDE_DIFFICULTY.medium);
    expect(b).toEqual(a);
    const c = generateTidePuzzle('other', TIDE_DIFFICULTY.medium);
    expect(c.pools).not.toEqual(a.pools);
  });

  it('rejects out-of-range colour counts', () => {
    expect(() => generateTidePuzzle('x', { colors: 0, capacity: 4, empties: 2 })).toThrow(RangeError);
    expect(() => generateTidePuzzle('x', { colors: 13, capacity: 4, empties: 2 })).toThrow(RangeError);
  });
});

describe('solver', () => {
  it('reports unsolvable for a stuck position (no empty pool, no legal pour)', () => {
    const pools: number[][] = [[0, 1], [1, 0]];
    expect(solve(pools, 2).status).toBe('unsolvable');
  });

  it('returns unknown when the node budget runs out', () => {
    const p = generateTidePuzzle('budget', TIDE_DIFFICULTY.vast);
    expect(solve(p.pools, p.capacity, 3).status).toBe('unknown');
  });

  it('already solved => solved with zero moves', () => {
    expect(solve([[0, 0], [], [1, 1]], 2)).toEqual({ status: 'solved', moves: [] });
  });

  it('does not mutate the input', () => {
    const p = generateTidePuzzle('mut', TIDE_DIFFICULTY.easy);
    const snap = JSON.stringify(p.pools);
    solve(p.pools, p.capacity);
    expect(JSON.stringify(p.pools)).toBe(snap);
  });
});

describe('TidePoolsGame', () => {
  const puzzle = () => generateTidePuzzle('game', TIDE_DIFFICULTY.gentle);

  it('rejects invalid puzzles', () => {
    expect(() => new TidePoolsGame({ seed: 'x', colors: 2, capacity: 2, pools: [[0, 0], [0, 1]] })).toThrow(/invalid Tide Pools puzzle/);
  });

  it('does not mutate the puzzle it was given', () => {
    const p = puzzle();
    const snap = JSON.stringify(p);
    const g = new TidePoolsGame(p);
    for (let i = 0; i < 20; i++) {
      const t = g.targetsFor(i % p.pools.length);
      if (t.length) g.pour(i % p.pools.length, t[0]!);
    }
    expect(JSON.stringify(p)).toBe(snap);
  });

  it('invalid pour emits an invalid event and changes nothing', () => {
    const g = new TidePoolsGame(puzzle());
    const empty = g.state.findIndex((p) => p.length === 0);
    const r = g.pour(empty, 0);
    expect(r.ok).toBe(false);
    expect(r.events).toEqual([{ type: 'invalid', from: empty, to: 0 }]);
    expect(g.moveCount).toBe(0);
  });

  it('undo reverses a pour exactly; undo with nothing is a no-op; restart resets', () => {
    const p = puzzle();
    const g = new TidePoolsGame(p);
    expect(g.undo()).toEqual({ ok: false, events: [] });
    const before = JSON.stringify(g.state);
    let n = 0;
    for (let from = 0; from < p.pools.length && n < 5; from++) {
      const t = g.targetsFor(from);
      if (t.length) {
        g.pour(from, t[0]!);
        n++;
      }
    }
    expect(g.moveCount).toBe(n);
    for (let i = 0; i < n; i++) expect(g.undo().ok).toBe(true);
    expect(JSON.stringify(g.state)).toBe(before);
    g.pour(g.state.findIndex((x) => x.length > 0), g.state.findIndex((x) => x.length === 0));
    expect(g.restart()).toEqual([{ type: 'restart' }]);
    expect(JSON.stringify(g.state)).toBe(before);
    expect(g.moveCount).toBe(0);
  });

  it('after solved no more pours are accepted, but undo still works', () => {
    const p = puzzle();
    const r = solve(p.pools, p.capacity);
    if (r.status !== 'solved') throw new Error('unsolvable');
    const { game } = replay(p, r.moves);
    expect(game.solved).toBe(true);
    expect(game.pour(0, 1)).toEqual({ ok: false, events: [] });
    expect(game.canPour(0, 1)).toBe(false);
    expect(game.hint()).toEqual({ kind: 'solved' });
    expect(game.undo().ok).toBe(true);
    expect(game.solved).toBe(false);
  });

  it('hint from a fresh puzzle gives a legal move that keeps it solvable', () => {
    for (const seed of ['h1', 'h2', 'h3', 'h4']) {
      const p = generateTidePuzzle(seed, TIDE_DIFFICULTY.medium);
      const g = new TidePoolsGame(p);
      const h = g.hint();
      expect(h.kind).toBe('move');
      if (h.kind !== 'move') continue;
      expect(g.canPour(h.from, h.to)).toBe(true);
      expect(g.hintsUsed).toBe(1);
      g.pour(h.from, h.to);
      expect(solve(g.state, g.capacity).status).toBe('solved');
    }
  });

  // BUG (high for UX): hint() re-runs a stateless DFS each call and returns the first move of an
  // arbitrary (non-shortest) path, so consecutive hints can ping-pong forever and never solve.
  // Repro: generateTidePuzzle('follow', TIDE_DIFFICULTY.gentle), pour every hint -> state repeats after 6 moves.
  it.fails('following hints repeatedly eventually solves the puzzle (no hint cycles)', () => {
    for (const [diff, seed] of [['gentle', 'follow'], ['gentle', 'b'], ['gentle', 'c'], ['medium', 'a']] as const) {
      const g = new TidePoolsGame(generateTidePuzzle(seed, TIDE_DIFFICULTY[diff]));
      for (let i = 0; i < 200 && !g.solved; i++) {
        const h = g.hint();
        if (h.kind === 'move') g.pour(h.from, h.to);
        else break;
      }
      expect(g.solved).toBe(true);
    }
  });

  it('hints from a fresh puzzle never cycle on the very first move, and each hint is legal', () => {
    // weaker property that does hold: every suggested move is legal and keeps the board solvable
    const g = new TidePoolsGame(generateTidePuzzle('follow', TIDE_DIFFICULTY.gentle));
    for (let i = 0; i < 6; i++) {
      const h = g.hint();
      expect(h.kind).toBe('move');
      if (h.kind !== 'move') return;
      expect(g.canPour(h.from, h.to)).toBe(true);
      g.pour(h.from, h.to);
      expect(solve(g.state, g.capacity).status).toBe('solved');
    }
  });

  it('hint returns "undo" for a dead end; undoing that many steps restores a solvable position (minimal)', () => {
    // Seeded fuzz: random play on medium boards until the position becomes unsolvable.
    let found = 0;
    for (let s = 0; s < 30 && found < 4; s++) {
      const p = generateTidePuzzle(`dead:${s}`, TIDE_DIFFICULTY.medium);
      const g = new TidePoolsGame(p);
      const rng = new Rng(`fuzz:${s}`);
      let dead = false;
      for (let i = 0; i < 80 && !g.solved; i++) {
        const legal: [number, number][] = [];
        for (let a = 0; a < g.state.length; a++) for (const b of g.targetsFor(a)) legal.push([a, b]);
        if (legal.length === 0) {
          dead = true;
          break;
        }
        const [a, b] = rng.pick(legal);
        g.pour(a, b);
        if (solve(g.state, g.capacity, 20_000).status === 'unsolvable') {
          dead = true;
          break;
        }
      }
      if (!dead) continue;
      found++;
      const moves = g.toSave().moves;
      const h = g.hint();
      expect(h.kind).toBe('undo');
      if (h.kind !== 'undo') continue;
      expect(h.steps).toBeGreaterThanOrEqual(1);
      expect(h.steps).toBeLessThanOrEqual(moves.length);
      // minimality: one fewer undo is still unsolvable
      if (h.steps > 1) {
        const almost = TidePoolsGame.fromSave({ puzzle: p, moves: moves.slice(0, moves.length - (h.steps - 1)), hintsUsed: 0 });
        expect(solve(almost.state, almost.capacity).status).not.toBe('solved');
      }
      for (let i = 0; i < h.steps; i++) expect(g.undo().ok).toBe(true);
      expect(solve(g.state, g.capacity).status).toBe('solved');
      // and the next hint is a normal move again
      expect(g.hint().kind).toBe('move');
    }
    expect(found).toBeGreaterThanOrEqual(3);
  });

  it('toSave / fromSave round trip (through JSON)', () => {
    const p = puzzle();
    const g = new TidePoolsGame(p);
    for (let from = 0; from < p.pools.length; from++) {
      const t = g.targetsFor(from);
      if (t.length) g.pour(from, t[0]!);
    }
    g.hint();
    const save = JSON.parse(JSON.stringify(g.toSave()));
    const g2 = TidePoolsGame.fromSave(save);
    expect(g2.state).toEqual(g.state);
    expect(g2.moveCount).toBe(g.moveCount);
    expect(g2.hintsUsed).toBe(g.hintsUsed);
    // undo works on the restored game
    expect(g2.undo().ok).toBe(g.moveCount > 0);
  });

  it('fromSave stops at the first invalid move and clamps hintsUsed', () => {
    const p = puzzle();
    const empty = p.pools.findIndex((x) => x.length === 0);
    const g = TidePoolsGame.fromSave({ puzzle: p, moves: [{ from: empty, to: 0 }, { from: 0, to: empty }], hintsUsed: -4 });
    expect(g.moveCount).toBe(0);
    expect(g.hintsUsed).toBe(0);
    expect(() => TidePoolsGame.fromSave({ puzzle: { ...p, capacity: 99 }, moves: [], hintsUsed: 0 })).toThrow();
  });

  it('fuzz: 300 random legal pours never break colour-count / capacity invariants', () => {
    for (const diff of ['gentle', 'medium', 'vast'] as TideDifficulty[]) {
      const p = generateTidePuzzle(`inv:${diff}`, TIDE_DIFFICULTY[diff]);
      const g = new TidePoolsGame(p);
      const rng = new Rng(`inv-fuzz:${diff}`);
      let done = 0;
      for (let i = 0; i < 300; i++) {
        const legal: [number, number][] = [];
        for (let a = 0; a < g.state.length; a++) for (const b of g.targetsFor(a)) legal.push([a, b]);
        if (legal.length === 0 || g.solved) {
          g.restart();
          continue;
        }
        const [a, b] = rng.pick(legal);
        const r = g.pour(a, b);
        expect(r.ok).toBe(true);
        done++;
        if (rng.chance(0.15)) g.undo();
        const counts = new Array(p.colors).fill(0);
        for (const pool of g.state) {
          expect(pool.length).toBeLessThanOrEqual(g.capacity);
          for (const c of pool) counts[c]++;
        }
        for (const c of counts) expect(c).toBe(g.capacity);
        expect(g.state.length).toBe(p.pools.length);
      }
      expect(done).toBeGreaterThan(100);
    }
  });
});
