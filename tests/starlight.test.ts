import { Rng } from '../src/engine/core/rng';
import {
  CONSTELLATIONS,
  STARLIGHT_DAILY_PARAMS,
  STARLIGHT_MAX_SIZE,
  StarlightGame,
  WANDERING_STARS_NAME,
  clueProgress,
  cluesFor,
  constellationById,
  constellationPuzzle,
  generateStarlightPuzzle,
  isConstellationId,
  isLineSolvable,
  lineClue,
  lineSolve,
  solveLine,
  starlightDailyPuzzle,
  starlightParamsForLevel,
  validateStarlightPuzzle,
  type StarlightEvent,
  type StarlightPuzzle,
} from '../src/engine/games/starlight/starlight';

const types = (ev: StarlightEvent[]) => ev.map((e) => e.type);
const solIdx = (p: StarlightPuzzle, v: '0' | '1') => [...p.solution].flatMap((c, i) => (c === v ? [i] : []));

/** Tiny hand-made puzzle: a plus sign (line-solvable). */
const PLUS: StarlightPuzzle = { seed: 'plus', width: 3, height: 3, constellation: null, solution: '010111010' };

/** Brute force: every 0/1 assignment of a line consistent with known cells and clue. */
function bruteLine(line: number[], clue: number[]): Int8Array | null {
  const n = line.length;
  let canStar = new Array<boolean>(n).fill(false);
  let canDark = new Array<boolean>(n).fill(false);
  let any = false;
  for (let m = 0; m < 1 << n; m++) {
    const cells = Array.from({ length: n }, (_, i) => (m >> i) & 1);
    if (cells.some((v, i) => line[i] !== -1 && line[i] !== v)) continue;
    const c = lineClue(cells);
    if (c.length !== clue.length || c.some((v, i) => v !== clue[i])) continue;
    any = true;
    cells.forEach((v, i) => (v ? (canStar[i] = true) : (canDark[i] = true)));
  }
  if (!any) return null;
  return Int8Array.from(canStar.map((s, i) => (s && canDark[i] ? -1 : s ? 1 : 0)));
}

describe('clues and the line solver', () => {
  it('lineClue', () => {
    expect(lineClue([])).toEqual([]);
    expect(lineClue([0, 0, 0])).toEqual([]);
    expect(lineClue([1, 1, 0, 1])).toEqual([2, 1]);
    expect(lineClue([0, 1, 1, 1, 0])).toEqual([3]);
    expect(lineClue([1, 2, 2, 1], 2)).toEqual([2]);
  });

  it('cluesFor', () => {
    const { rows, cols } = cluesFor([0, 1, 0, 1, 1, 1, 0, 1, 0], 3, 3);
    expect(rows).toEqual([[1], [3], [1]]);
    expect(cols).toEqual([[1], [3], [1]]);
  });

  it('solveLine: classic overlaps', () => {
    expect(Array.from(solveLine([-1, -1, -1, -1, -1], [3])!)).toEqual([-1, -1, 1, -1, -1]);
    expect(Array.from(solveLine([-1, -1, -1, -1, -1], [5])!)).toEqual([1, 1, 1, 1, 1]);
    expect(Array.from(solveLine([-1, -1, -1, -1, -1], [])!)).toEqual([0, 0, 0, 0, 0]);
    expect(Array.from(solveLine([-1, -1, -1, -1, -1], [2, 2])!)).toEqual([1, 1, 0, 1, 1]);
    expect(Array.from(solveLine([1, -1, -1, -1, -1], [2])!)).toEqual([1, 1, 0, 0, 0]);
    expect(Array.from(solveLine([-1, -1, 0, -1, -1, -1], [3])!)).toEqual([0, 0, 0, 1, 1, 1]);
  });

  it('solveLine: contradictions return null', () => {
    expect(solveLine([1, 1, 1], [2])).toBeNull();
    expect(solveLine([-1, -1], [3])).toBeNull();
    expect(solveLine([1, -1, -1], [])).toBeNull();
    expect(solveLine([0, -1, 0], [2])).toBeNull();
  });

  it('solveLine matches brute force on 3000 random lines', () => {
    const rng = new Rng('brute');
    for (let t = 0; t < 3000; t++) {
      const n = rng.int(1, 10);
      const truth = Array.from({ length: n }, () => (rng.chance(0.55) ? 1 : 0));
      // Sometimes use a clue from a different line to exercise contradictions.
      const clue = rng.chance(0.85) ? lineClue(truth) : lineClue(Array.from({ length: n }, () => (rng.chance(0.5) ? 1 : 0)));
      const line = truth.map((v) => (rng.chance(0.3) ? v : rng.chance(0.1) ? 1 - v : -1));
      const got = solveLine(line, clue);
      const want = bruteLine(line, clue);
      expect(got === null ? null : Array.from(got)).toEqual(want === null ? null : Array.from(want));
    }
  });

  it('lineSolve solves a line-solvable picture and reports incomplete ones', () => {
    const { rows, cols } = cluesFor([0, 1, 0, 1, 1, 1, 0, 1, 0], 3, 3);
    const r = lineSolve(rows, cols);
    expect(r.complete).toBe(true);
    expect(Array.from(r.grid)).toEqual([0, 1, 0, 1, 1, 1, 0, 1, 0]);
    // A 2x2 diagonal has two solutions: line logic cannot decide.
    expect(isLineSolvable([1, 0, 0, 1], 2, 2)).toBe(false);
    const d = cluesFor([1, 0, 0, 1], 2, 2);
    const dr = lineSolve(d.rows, d.cols);
    expect(dr.complete).toBe(false);
    expect(dr.contradiction).toBe(false);
    // Inconsistent clues are a contradiction.
    expect(lineSolve([[2], [2]], [[1], [1]]).contradiction).toBe(true);
  });
});

describe('constellation catalogue', () => {
  it('has the 16 named shapes with unique ids and rectangular bitmaps', () => {
    expect(CONSTELLATIONS.map((c) => c.name)).toEqual(
      expect.arrayContaining(['Swan', 'Little Bear', 'Lantern', 'Koi', 'Crescent', 'Lotus', 'Heron', 'Teapot', 'Mountain', 'Pine', 'Wave', 'Owl', 'Snail', 'Butterfly', 'Leaf', 'Shell']),
    );
    expect(CONSTELLATIONS.length).toBe(16);
    expect(new Set(CONSTELLATIONS.map((c) => c.id)).size).toBe(16);
    for (const c of CONSTELLATIONS) {
      expect(c.rows.every((r) => r.length === c.rows[0]!.length && /^[#.]+$/.test(r))).toBe(true);
      expect([5, 7, 10, 12]).toContain(c.rows.length);
      expect(c.rows[0]!.length).toBe(c.rows.length);
    }
  });

  it.each(CONSTELLATIONS.map((c) => [c.id]))('%s is uniquely solvable by line logic alone', (id) => {
    const p = constellationPuzzle(id)!;
    expect(validateStarlightPuzzle(p)).toBeNull();
    expect(isLineSolvable(Array.from(p.solution, Number), p.width, p.height)).toBe(true);
    // Not blank, not solid.
    const lit = solIdx(p, '1').length;
    expect(lit).toBeGreaterThan(p.width);
    expect(lit).toBeLessThan(p.width * p.height);
  });

  it('lookups are prototype safe', () => {
    expect(isConstellationId('swan')).toBe(true);
    for (const bad of ['__proto__', 'constructor', 'toString', '', 3, null, undefined]) expect(isConstellationId(bad)).toBe(false);
    expect(constellationById('__proto__')).toBeUndefined();
    expect(constellationPuzzle('hasOwnProperty')).toBeNull();
  });
});

describe('levels and generation', () => {
  it('levels walk the catalogue by size, then endless wandering stars capped at 12', () => {
    let prev = 0;
    for (let l = 1; l <= 16; l++) {
      const p = starlightParamsForLevel(l);
      expect(p.constellation).toBe(CONSTELLATIONS[l - 1]!.id);
      expect(p.size).toBeGreaterThanOrEqual(prev);
      prev = p.size;
    }
    expect(starlightParamsForLevel(1).size).toBe(5);
    expect(starlightParamsForLevel(5).size).toBe(7);
    expect(starlightParamsForLevel(9).size).toBe(10);
    expect(starlightParamsForLevel(13).size).toBe(12);
    for (let l = 17; l < 200; l++) {
      const p = starlightParamsForLevel(l);
      expect(p.constellation).toBeNull();
      expect([10, 12]).toContain(p.size);
      expect(p.size).toBeLessThanOrEqual(STARLIGHT_MAX_SIZE);
    }
    for (const bad of [0, -5, NaN, Infinity, 1.7]) expect(starlightParamsForLevel(bad)).toEqual(starlightParamsForLevel(1));
  });

  it('wandering skies are line-solvable across 240 seeds and sizes', () => {
    const sizes = [5, 7, 10, 12];
    for (let i = 0; i < 240; i++) {
      const size = sizes[i % 4]!;
      const p = generateStarlightPuzzle(`seed-${i}`, { size, constellation: null });
      expect(p.width).toBe(size);
      expect(p.height).toBe(size);
      expect(p.constellation).toBeNull();
      expect(validateStarlightPuzzle(p)).toBeNull();
      const density = solIdx(p, '1').length / (size * size);
      expect(density).toBeGreaterThan(0.2);
      expect(density).toBeLessThan(0.9);
    }
  });

  it('every level 1..60 produces a valid puzzle', () => {
    for (let l = 1; l <= 60; l++) {
      const p = generateStarlightPuzzle(`lvl-${l}`, starlightParamsForLevel(l));
      expect(validateStarlightPuzzle(p)).toBeNull();
    }
  });

  it('is deterministic by seed and varies between seeds', () => {
    const a = generateStarlightPuzzle('same', { size: 12, constellation: null });
    const b = generateStarlightPuzzle('same', { size: 12, constellation: null });
    expect(a).toEqual(b);
    const sols = new Set(Array.from({ length: 20 }, (_, i) => generateStarlightPuzzle(`v${i}`, { size: 10, constellation: null }).solution));
    expect(sols.size).toBe(20);
  });

  it('daily puzzle comes from the seed', () => {
    const d = starlightDailyPuzzle('daily:starlight:2026-12-13');
    expect(d).toEqual(generateStarlightPuzzle('daily:starlight:2026-12-13', STARLIGHT_DAILY_PARAMS));
    expect(d.width).toBe(10);
    expect(starlightDailyPuzzle('daily:starlight:2026-12-14').solution).not.toBe(d.solution);
  });

  it('unknown constellation falls back to wandering stars; odd sizes are clamped', () => {
    expect(generateStarlightPuzzle('x', { size: 7, constellation: '__proto__' }).constellation).toBeNull();
    expect(generateStarlightPuzzle('x', { size: 99, constellation: null }).width).toBe(12);
    expect(generateStarlightPuzzle('x', { size: 1, constellation: null }).width).toBe(5);
    expect(generateStarlightPuzzle('x', { size: NaN, constellation: null }).width).toBe(10);
  });

  it('validateStarlightPuzzle rejects bad puzzles', () => {
    expect(validateStarlightPuzzle(PLUS)).toBeNull();
    expect(validateStarlightPuzzle({ ...PLUS, width: 13 })).toMatch(/size/);
    expect(validateStarlightPuzzle({ ...PLUS, solution: '0101' })).toMatch(/solution/);
    expect(validateStarlightPuzzle({ ...PLUS, solution: '01011101x' })).toMatch(/solution/);
    expect(validateStarlightPuzzle({ seed: 'd', width: 2, height: 2, constellation: null, solution: '1001' })).toMatch(/line-solvable/);
    expect(validateStarlightPuzzle({ ...PLUS, constellation: 'swan' })).toMatch(/mismatch/);
    expect(validateStarlightPuzzle({ ...PLUS, constellation: 'nope' })).toMatch(/unknown/);
    expect(() => new StarlightGame({ ...PLUS, solution: '1' })).toThrow();
  });

  it('generation is fast (< 20 ms per puzzle on average)', () => {
    const t0 = performance.now();
    const N = 100;
    for (let i = 0; i < N; i++) generateStarlightPuzzle(`perf-${i}`, { size: 12, constellation: null });
    const avg = (performance.now() - t0) / N;
    expect(avg).toBeLessThan(20);
  });
});

describe('StarlightGame play', () => {
  it('tap cycles empty -> star -> dark -> empty with fill/mark/clear events', () => {
    const g = new StarlightGame(PLUS);
    // Row 0 and column 0 each want one star, so this also completes both lines.
    expect(g.tap(0)).toEqual([
      { type: 'fill', cells: [0] },
      { type: 'lineDone', axis: 'row', index: 0 },
      { type: 'lineDone', axis: 'col', index: 0 },
    ]);
    expect(g.cell(0)).toBe('star');
    expect(g.tap(0)).toEqual([{ type: 'mark', cells: [0] }]);
    expect(g.cell(0)).toBe('dark');
    expect(g.tap(0)).toEqual([{ type: 'clear', cells: [0] }]);
    expect(g.cell(0)).toBe('empty');
  });

  it('setCell sets explicitly; same state is a no-op without an undo step', () => {
    const g = new StarlightGame(PLUS);
    expect(types(g.setCell(4, 'dark'))).toEqual(['mark']);
    expect(g.setCell(4, 'dark')).toEqual([]);
    g.undo();
    expect(g.cell(4)).toBe('empty');
    expect(g.canUndo()).toBe(false);
  });

  it('invalid input returns [{type:"invalid"}] and never throws or changes state', () => {
    const g = new StarlightGame(PLUS);
    const snap = JSON.stringify(g.toSave());
    for (const i of [-1, 9, 1.5, NaN, Infinity]) {
      expect(g.tap(i)).toEqual([{ type: 'invalid' }]);
      expect(g.setCell(i, 'star')).toEqual([{ type: 'invalid' }]);
    }
    expect(g.setCell(0, 'sun' as never)).toEqual([{ type: 'invalid' }]);
    expect(g.paint([0, 99], 'star')).toEqual([{ type: 'invalid' }]);
    expect(g.paint('0,1' as never, 'star')).toEqual([{ type: 'invalid' }]);
    expect(g.paint(new Array(1000).fill(0), 'star')).toEqual([{ type: 'invalid' }]);
    expect(g.cell(99)).toBeUndefined();
    expect(JSON.stringify(g.toSave())).toBe(snap);
  });

  it('paint is one undo step, dedupes, skips unchanged cells, emits lineDone', () => {
    const g = new StarlightGame(PLUS);
    g.setCell(3, 'star');
    const ev = g.paint([3, 4, 5, 4], 'star');
    expect(ev[0]).toEqual({ type: 'fill', cells: [4, 5] });
    expect(ev).toContainEqual({ type: 'lineDone', axis: 'row', index: 1 });
    // Column 0 was already done by the first star; column 2 ([1]) is newly done; column 1 ([3]) is not.
    expect(ev).not.toContainEqual({ type: 'lineDone', axis: 'col', index: 0 });
    expect(ev).toContainEqual({ type: 'lineDone', axis: 'col', index: 2 });
    expect(ev).not.toContainEqual({ type: 'lineDone', axis: 'col', index: 1 });
    expect(types(g.undo())).toEqual(['undo']);
    expect(g.cells).toEqual(['empty', 'empty', 'empty', 'star', 'empty', 'empty', 'empty', 'empty', 'empty']);
    expect(types(g.redo())).toEqual(['redo']);
    expect(g.cell(5)).toBe('star');
    expect(g.paint([3, 4, 5], 'star')).toEqual([]);
    // lineDone is not repeated for a line that stays done.
    expect(g.paint([0], 'dark').some((e) => e.type === 'lineDone')).toBe(false);
  });

  it('solving emits solved once, adds the discovery, dark marks are ignored', () => {
    const p = constellationPuzzle('crescent')!;
    const g = new StarlightGame(p);
    g.paint(solIdx(p, '0').slice(0, 3), 'dark');
    const ev = g.paint(solIdx(p, '1'), 'star');
    expect(g.solved).toBe(true);
    const solved = ev.filter((e) => e.type === 'solved');
    expect(solved).toEqual([{ type: 'solved', constellation: 'crescent', name: 'Crescent', firstDiscovery: true, hintsUsed: 0 }]);
    expect(g.discoveries).toEqual(['crescent']);
    expect(g.rewarded).toBe(true);
    expect(g.solvedCount).toBe(1);
    // Board is locked while solved.
    expect(g.tap(0)).toEqual([{ type: 'invalid' }]);
    // Undo then re-solve: no second solved event, no double count.
    g.undo();
    expect(g.solved).toBe(false);
    const again = g.paint(solIdx(p, '1'), 'star');
    expect(types(again)).not.toContain('solved');
    expect(g.solvedCount).toBe(1);
    g.undo();
    g.redo();
    expect(g.solved).toBe(true);
    // Solving the same constellation again later is not a first discovery.
    g.load(p);
    expect(g.solved).toBe(false);
    const ev2 = g.paint(solIdx(p, '1'), 'star');
    expect(ev2.find((e) => e.type === 'solved')).toMatchObject({ firstDiscovery: false });
    expect(g.solvedCount).toBe(2);
  });

  it('wandering skies solve with constellation null and no discovery', () => {
    const p = generateStarlightPuzzle('w', { size: 7, constellation: null });
    const g = new StarlightGame(p);
    const ev = g.paint(solIdx(p, '1'), 'star');
    expect(ev.find((e) => e.type === 'solved')).toMatchObject({ constellation: null, name: WANDERING_STARS_NAME, firstDiscovery: false });
    expect(g.discoveries).toEqual([]);
  });

  it('mistakes() lists wrong stars only', () => {
    const p = constellationPuzzle('shell')!;
    const g = new StarlightGame(p);
    const dark = solIdx(p, '0');
    const lit = solIdx(p, '1');
    g.paint([dark[0]!, dark[1]!, lit[0]!], 'star');
    g.setCell(lit[1]!, 'dark'); // wrong dark is not a "mistake"
    expect(g.mistakes()).toEqual([dark[0], dark[1]]);
  });

  it('restart clears the board, is undoable, keeps discoveries', () => {
    const g = new StarlightGame(PLUS, ['koi']);
    expect(g.restart()).toEqual([]);
    g.paint([0, 1], 'star');
    expect(types(g.restart())).toEqual(['restart']);
    expect(g.cells.every((c) => c === 'empty')).toBe(true);
    g.undo();
    expect(g.cell(1)).toBe('star');
    expect(g.discoveries).toEqual(['koi']);
  });

  it('exposes clues and per-clue satisfied flags', () => {
    const p = constellationPuzzle('crescent')!;
    const g = new StarlightGame(p);
    const { rows, cols } = cluesFor(Array.from(p.solution, Number), 5, 5);
    expect(g.rowClues).toEqual(rows);
    expect(g.colClues).toEqual(cols);
    const st = g.clueState();
    expect(st.rows.length).toBe(5);
    expect(st.cols.length).toBe(5);
    expect(st.rows.every((r) => r.satisfied.every((s) => !s) && !r.done)).toBe(true);
  });

  it('clueProgress: whole-line and edge-closed runs', () => {
    // codes: 0 empty, 1 star, 2 dark
    expect(clueProgress([1, 1, 0, 1, 0], [2, 1])).toEqual({ clue: [2, 1], satisfied: [true, true], done: true });
    expect(clueProgress([0, 0, 0], [])).toMatchObject({ satisfied: [], done: true });
    expect(clueProgress([1, 1, 2, 0, 0, 0, 0], [2, 1, 1]).satisfied).toEqual([true, false, false]);
    expect(clueProgress([1, 1, 0, 0, 0, 0, 0], [2, 1, 1]).satisfied).toEqual([false, false, false]); // not closed
    expect(clueProgress([0, 0, 0, 0, 2, 1, 1], [1, 2]).satisfied).toEqual([false, true]);
    expect(clueProgress([1, 2, 0, 0, 0, 2, 1, 1], [1, 3, 2]).satisfied).toEqual([true, false, true]);
    expect(clueProgress([1, 1, 1, 2, 0], [2, 1]).satisfied).toEqual([false, false]); // wrong length
    expect(clueProgress([1, 0, 0], []).satisfied).toEqual([]);
  });
});

describe('hints', () => {
  it('points at a wrong star first', () => {
    const p = constellationPuzzle('lantern')!;
    const g = new StarlightGame(p);
    const bad = solIdx(p, '0')[2]!;
    g.setCell(bad, 'star');
    expect(g.hint()).toEqual({ kind: 'wrong', cell: bad });
    expect(g.hintsUsed).toBe(1);
  });

  it('a hint is logically forced by its line and correct', () => {
    const p = constellationPuzzle('koi')!;
    const g = new StarlightGame(p);
    const h = g.hint();
    expect(h.kind).toBe('cell');
    if (h.kind !== 'cell') return;
    expect(p.solution[h.cell]).toBe(h.state === 'star' ? '1' : '0');
    for (const c of h.cells) expect(p.solution[c.cell]).toBe(c.state === 'star' ? '1' : '0');
    const inLine = h.line.axis === 'row' ? Math.floor(h.cell / p.width) === h.line.index : h.cell % p.width === h.line.index;
    expect(inLine).toBe(true);
  });

  it('same board gives the same hint (no ping-pong)', () => {
    const p = constellationPuzzle('owl')!;
    const g = new StarlightGame(p);
    expect(g.hint()).toEqual(g.hint());
  });

  it('following hints alone solves every constellation and many wandering skies', () => {
    const puzzles = [...CONSTELLATIONS.map((c) => constellationPuzzle(c.id)!), ...Array.from({ length: 40 }, (_, i) => generateStarlightPuzzle(`h${i}`, { size: [5, 7, 10, 12][i % 4]!, constellation: null }))];
    for (const p of puzzles) {
      const g = new StarlightGame(p);
      // Start with a wrong star and a wrong dark mark to make it interesting.
      g.setCell(solIdx(p, '0')[0]!, 'star');
      g.setCell(solIdx(p, '1')[0]!, 'dark');
      let steps = 0;
      let solvedEvents = 0;
      while (!g.solved && steps < 1000) {
        const h = g.hint();
        const ev = h.kind === 'wrong' ? g.setCell(h.cell, 'empty') : h.kind === 'cell' ? g.setCell(h.cell, h.state) : [];
        expect(ev.length).toBeGreaterThan(0); // every hint makes progress
        solvedEvents += ev.filter((e) => e.type === 'solved').length;
        steps++;
      }
      expect(g.solved).toBe(true);
      expect(solvedEvents).toBe(1);
      expect(g.hint()).toEqual({ kind: 'solved' });
    }
  });

  it('solved event reports hints used', () => {
    const g = new StarlightGame(PLUS);
    g.hint();
    const ev = g.paint(solIdx(PLUS, '1'), 'star');
    expect(ev.find((e) => e.type === 'solved')).toMatchObject({ hintsUsed: 1 });
  });
});

describe('saves', () => {
  it('round-trips through JSON', () => {
    const p = constellationPuzzle('pine')!;
    const g = new StarlightGame(p, ['swan', 'koi']);
    g.paint([0, 1, 2], 'dark');
    g.setCell(3, 'star');
    g.hint();
    const save = JSON.parse(JSON.stringify(g.toSave()));
    const h = StarlightGame.fromSave(save);
    expect(h.toSave()).toEqual(g.toSave());
    expect(h.cells).toEqual(g.cells);
    expect(h.discoveries).toEqual(['koi', 'swan']);
    expect(h.hintsUsed).toBe(1);
  });

  it('round-trips a wandering sky and a solved board without re-rewarding', () => {
    const p = generateStarlightPuzzle('rt', { size: 10, constellation: null });
    const g = new StarlightGame(p);
    g.paint(solIdx(p, '1'), 'star');
    const h = StarlightGame.fromSave(JSON.parse(JSON.stringify({ ...g.toSave(), rewarded: false })));
    expect(h.puzzle).toEqual(p);
    expect(h.solved).toBe(true);
    expect(h.rewarded).toBe(true);
    h.undo(); // no history after load
    expect(h.solved).toBe(true);
  });

  it('tolerates garbage and hostile input', () => {
    const fallback = generateStarlightPuzzle('fallback', starlightParamsForLevel(1));
    const inputs: unknown[] = [
      null,
      undefined,
      42,
      'save',
      [],
      {},
      { puzzle: null, cells: 7, discoveries: 'swan' },
      { puzzle: { width: NaN, height: 'x', solution: 5 } },
      { puzzle: { width: 1000, height: 1000, solution: '1'.repeat(10) } },
      { puzzle: { seed: 'd', width: 2, height: 2, constellation: null, solution: '1001' } }, // ambiguous
      { puzzle: { ...PLUS, constellation: '__proto__' }, cells: '1'.repeat(1e6) },
      JSON.parse('{"__proto__": {"solved": true}, "puzzle": {"__proto__": {"width": 3}}, "discoveries": ["__proto__", "constructor", "swan", 5, null]}'),
      { puzzle: PLUS, cells: 'zz9\u0000', hintsUsed: -5, solvedCount: NaN, rewarded: 'yes' },
      { puzzle: PLUS, hintsUsed: Infinity, solvedCount: 1e99, discoveries: new Array(100000).fill('koi') },
    ];
    for (const input of inputs) {
      const g = StarlightGame.fromSave(input);
      expect(validateStarlightPuzzle(g.puzzle)).toBeNull();
      expect(g.cells.length).toBe(g.width * g.height);
      expect(g.cells.every((c) => c === 'empty' || c === 'star' || c === 'dark')).toBe(true);
      expect(Number.isFinite(g.hintsUsed) && g.hintsUsed >= 0).toBe(true);
      expect(Number.isFinite(g.solvedCount) && g.solvedCount >= 0).toBe(true);
      expect(g.discoveries.every((d) => isConstellationId(d))).toBe(true);
      JSON.stringify(g.toSave());
      expect(() => g.hint()).not.toThrow();
    }
    expect(StarlightGame.fromSave(null).puzzle).toEqual(fallback);
    expect(StarlightGame.fromSave(inputs[11]).discoveries).toEqual(['swan']);
    expect(StarlightGame.fromSave(inputs[12]).rewarded).toBe(false);
    expect(StarlightGame.fromSave(inputs[13]).hintsUsed).toBe(0);
    expect(StarlightGame.fromSave(inputs[13]).solvedCount).toBe(1_000_000_000);
  });

  it('a save cannot pass off a fake picture as a constellation', () => {
    const fake = { puzzle: { seed: 's', width: 3, height: 3, constellation: 'swan', solution: PLUS.solution }, cells: '010111010' };
    const g = StarlightGame.fromSave(fake);
    expect(g.puzzle).toEqual(constellationPuzzle('swan', 's'));
    expect(g.solved).toBe(false);
  });
});
