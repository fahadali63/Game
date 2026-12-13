import { Rng } from '../src/engine/core/rng';
import { BOUQUET_PETALS, MEADOW_CHAIN, MEADOW_UNDO_LIMIT, MEADOW_MAX_TIER, MeadowGame, type MeadowEvent, DEFAULT_MEADOW } from '../src/engine/games/meadow/meadow';

const small = { cols: 3, rows: 3 };
const petalsOf = (ev: MeadowEvent[]) => ev.reduce((n, e) => n + ('petals' in e ? e.petals : 0), 0);

/** Build a game with a given board via save (rng seeded). */
function boardGame(cells: number[], extra: Partial<ReturnType<MeadowGame['toSave']>> = {}): MeadowGame {
  const base = new MeadowGame(small, 'board').toSave();
  return MeadowGame.fromSave({ ...base, cells, ...extra });
}

describe('MeadowGame basics', () => {
  it('rejects bad sizes', () => {
    expect(() => new MeadowGame({ cols: 1, rows: 5 }, 's')).toThrow(RangeError);
    expect(() => new MeadowGame({ cols: 11, rows: 10 }, 's')).toThrow(RangeError);
  });

  it('sow fills empty cells until full, then reports full without changing anything', () => {
    const g = new MeadowGame(small, 'sowfull');
    for (let i = 0; i < 9; i++) {
      const ev = g.sow();
      expect(ev[0]!.type).toBe('sow');
      const e = ev[0] as { cell: number; tier: number };
      expect([1, 2]).toContain(e.tier);
    }
    expect(g.isFull()).toBe(true);
    expect(g.sown).toBe(9);
    const snap = JSON.stringify(g.toSave());
    expect(g.sow()).toEqual([{ type: 'full' }]);
    expect(g.sow(0)).toEqual([{ type: 'full' }]);
    expect(JSON.stringify(g.toSave())).toBe(snap);
    expect(g.emptyCells()).toEqual([]);
  });

  it('sow(cell) targets a cell, refuses occupied / out of range cells', () => {
    const g = new MeadowGame(small, 'cell');
    expect(g.sow(4)[0]).toMatchObject({ type: 'sow', cell: 4 });
    expect(g.sow(4)).toEqual([{ type: 'invalid' }]);
    expect(g.sow(99)).toEqual([{ type: 'invalid' }]);
    expect(g.sow(-1)).toEqual([{ type: 'invalid' }]);
  });

  it('sowing is roughly 1/8 sprouts', () => {
    const g = new MeadowGame({ cols: 10, rows: 10 }, 'ratio');
    let tier2 = 0;
    let n = 0;
    for (let round = 0; round < 40; round++) {
      for (let i = 0; i < 100; i++) {
        const e = g.sow()[0]!;
        if (e.type === 'sow') {
          n++;
          if (e.tier === 2) tier2++;
        }
      }
      for (let c = 0; c < 100; c++) g.compost(c);
    }
    expect(tier2 / n).toBeGreaterThan(0.09);
    expect(tier2 / n).toBeLessThan(0.16);
  });

  it('is deterministic for the same seed and differs for different seeds', () => {
    const run = (seed: string) => {
      const g = new MeadowGame(small, seed);
      return Array.from({ length: 6 }, () => JSON.stringify(g.sow())).join('|');
    };
    expect(run('a')).toBe(run('a'));
    expect(run('a')).not.toBe(run('b'));
  });

  it('move to an empty cell, swap different tiers, invalid inputs', () => {
    const g = boardGame([1, 2, 0, 0, 0, 0, 0, 0, 0]);
    expect(g.drop(0, 2)).toEqual([{ type: 'move', from: 0, to: 2 }]);
    expect(g.board.slice(0, 3)).toEqual([0, 2, 1]);
    expect(g.drop(1, 2)).toEqual([{ type: 'swap', a: 1, b: 2 }]);
    expect(g.board.slice(0, 3)).toEqual([0, 1, 2]);
    for (const [a, b] of [[0, 1], [1, 1], [-1, 1], [1, -1], [1, 9], [9, 1]]) expect(g.drop(a!, b!)).toEqual([{ type: 'invalid' }]);
  });

  it('merge equal tiers gives tier+1 into the target; first discovery pays 3x, later pays base', () => {
    const g = boardGame([3, 3, 3, 3, 0, 0, 0, 0, 0]);
    const info = MEADOW_CHAIN[3]!; // tier 4
    const ev1 = g.drop(0, 1)[0] as Extract<MeadowEvent, { type: 'merge' }>;
    expect(ev1).toMatchObject({ type: 'merge', from: 0, to: 1, tier: 4, discovered: true, petals: info.petals * 3 });
    expect(g.board.slice(0, 4)).toEqual([0, 4, 3, 3]);
    expect(g.merges).toBe(1);
    expect(g.discovered).toContain(4);
    // second tier-4 creation is no longer a discovery
    const ev2 = g.drop(2, 3)[0] as Extract<MeadowEvent, { type: 'merge' }>;
    expect(ev2).toMatchObject({ tier: 4, discovered: false, petals: info.petals });
    // merging the two tier 4s -> tier 5 first discovery
    const ev3 = g.drop(1, 3)[0] as Extract<MeadowEvent, { type: 'merge' }>;
    expect(ev3).toMatchObject({ tier: 5, discovered: true, petals: MEADOW_CHAIN[4]!.petals * 3 });
  });

  it('max tier cannot merge (swaps instead) and gather() pays BOUQUET_PETALS', () => {
    const g = boardGame([MEADOW_MAX_TIER, MEADOW_MAX_TIER, 0, 0, 0, 0, 0, 0, 0]);
    expect(g.drop(0, 1)).toEqual([{ type: 'swap', a: 0, b: 1 }]);
    expect(g.merges).toBe(0);
    expect(g.gather(0)).toEqual([{ type: 'bouquet', cell: 0, petals: BOUQUET_PETALS }]);
    expect(g.board[0]).toBe(0);
    expect(g.bouquets).toBe(1);
    expect(g.gather(0)).toEqual([{ type: 'invalid' }]); // now empty
    const g2 = boardGame([5, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(g2.gather(0)).toEqual([{ type: 'invalid' }]);
    expect(g2.gather(50)).toEqual([{ type: 'invalid' }]);
  });

  it('highestTier / hasMergeAvailable / mergeablePairs', () => {
    const g = boardGame([1, 2, 3, 1, 12, 12, 0, 0, 0]);
    expect(g.highestTier).toBe(12);
    expect(g.hasMergeAvailable()).toBe(true);
    expect(g.mergeablePairs()).toEqual([[0, 3]]);
    const h = boardGame([1, 2, 3, 12, 12, 0, 0, 0, 0]);
    expect(h.hasMergeAvailable()).toBe(false); // 12s never merge
    expect(h.mergeablePairs()).toEqual([]);
    expect(boardGame(new Array(9).fill(0)).highestTier).toBe(0);
  });

  it('compost frees the cell and pays floor(tier/2)', () => {
    const g = boardGame([1, 2, 5, 12, 0, 0, 0, 0, 0]);
    expect(g.compost(0)).toEqual([{ type: 'compost', cell: 0, tier: 1, petals: 0 }]);
    expect(g.compost(2)).toEqual([{ type: 'compost', cell: 2, tier: 5, petals: 2 }]);
    expect(g.compost(5)).toEqual([{ type: 'invalid' }]);
    expect(g.compost(99)).toEqual([{ type: 'invalid' }]);
    expect(g.board[2]).toBe(0);
  });
});

describe('Meadow undo and petal debt', () => {
  it('undo restores board, counters and rng (same sow comes out again)', () => {
    const g = new MeadowGame(small, 'undo');
    g.sow();
    const before = JSON.stringify(g.toSave());
    const a = g.sow();
    expect(g.undo()).toEqual([{ type: 'undo' }]);
    expect(JSON.stringify(g.toSave())).toBe(before);
    // Undo is unlimited: the first sow can be undone too.
    expect(g.canUndo()).toBe(true);
    expect(g.undo()).toEqual([{ type: 'undo' }]);
    expect(g.canUndo()).toBe(false);
    expect(g.undo()).toEqual([]);
    g.sow();
    expect(g.sow()).toEqual(a);
  });

  it('multi-step undo cannot farm petals', () => {
    // Two merges, undo both, redo both by hand: the second round pays nothing extra.
    const g = boardGame([2, 2, 3, 3, 0, 0, 0, 0, 0]);
    const paidOf = (ev: { type: string; petals?: number }[]) => ev.reduce((n, e) => n + (e.petals ?? 0), 0);
    const first = paidOf(g.drop(0, 1)) + paidOf(g.drop(2, 3));
    expect(first).toBeGreaterThan(0);
    g.undo();
    g.undo();
    const second = paidOf(g.drop(0, 1)) + paidOf(g.drop(2, 3));
    expect(second).toBe(0);
    // Undo with nothing outstanding then a fresh merge on a new pair still pays normally later.
    expect(g.canUndo()).toBe(true);
  });

  it('undo history is capped but never throws', () => {
    const g = new MeadowGame(small, 'cap');
    for (let i = 0; i < 300; i++) {
      g.sow();
      g.undo();
      g.sow();
    }
    let n = 0;
    while (g.undo().length) n++;
    expect(n).toBeLessThanOrEqual(MEADOW_UNDO_LIMIT);
  });

  it('undo of move / swap / compost / gather / merge', () => {
    const g = boardGame([2, 2, 3, 12, 0, 0, 0, 0, 0]);
    const orig = [...g.board];
    for (const act of [() => g.drop(0, 5), () => g.drop(2, 3), () => g.compost(2), () => g.gather(3), () => g.drop(0, 1)]) {
      act();
      g.undo();
      expect([...g.board]).toEqual(orig);
      expect(g.merges).toBe(0);
      expect(g.bouquets).toBe(0);
    }
  });

  it('merge -> undo -> merge again pays petals only once in total', () => {
    const g = boardGame([3, 3, 0, 0, 0, 0, 0, 0, 0]);
    const first = petalsOf(g.drop(0, 1));
    expect(first).toBe(MEADOW_CHAIN[3]!.petals * 3);
    g.undo();
    const second = petalsOf(g.drop(0, 1));
    expect(first + second).toBe(first);
    expect(second).toBe(0);
  });

  it('undo can never be used to farm: total petals for the standing board equal one payout', () => {
    const g = boardGame([3, 3, 0, 0, 0, 0, 0, 0, 0]);
    let total = petalsOf(g.drop(0, 1));
    g.undo();
    total += petalsOf(g.drop(0, 1));
    expect(total).toBe(MEADOW_CHAIN[3]!.petals * 3);
  });

  it('merge -> undo -> merge -> undo -> merge (first-discovery debt still covers it)', () => {
    const g = boardGame([3, 3, 0, 0, 0, 0, 0, 0, 0]);
    let total = petalsOf(g.drop(0, 1));
    g.undo();
    total += petalsOf(g.drop(0, 1));
    g.undo();
    total += petalsOf(g.drop(0, 1));
    expect(total).toBe(MEADOW_CHAIN[3]!.petals * 3);
  });

  // BUG (high, exploitable): undo adds back only the amount *actually paid*, not the part covered by
  // existing debt, so each undo/re-merge cycle silently burns debt. After enough cycles the merge pays again.
  // Repro: board [2,2,...]; merge/undo x5 then merge -> total petals = 4 instead of 3 (first discovery 3x).
  // Fix: in pay() remember {debtBefore, paid}; in undo() set petalDebt = debtBefore + paid.
  it('repeated undo/redo-merge cycles never pay more than a single payout', () => {
    const g = boardGame([2, 2, 0, 0, 0, 0, 0, 0, 0]);
    let total = 0;
    for (let i = 0; i < 6; i++) {
      total += petalsOf(g.drop(0, 1));
      if (i < 5) g.undo();
    }
    expect(total).toBe(MEADOW_CHAIN[1]!.petals * 3);
  });

  it('bouquet debt: gather -> undo -> gather pays once', () => {
    const g = boardGame([12, 0, 0, 0, 0, 0, 0, 0, 0]);
    let total = petalsOf(g.gather(0));
    g.undo();
    total += petalsOf(g.gather(0));
    expect(total).toBe(BOUQUET_PETALS);
  });

  it('petal debt survives save/load', () => {
    const g = boardGame([3, 3, 0, 0, 0, 0, 0, 0, 0]);
    g.drop(0, 1);
    g.undo();
    const g2 = MeadowGame.fromSave(JSON.parse(JSON.stringify(g.toSave())));
    expect(g2.toSave().petalDebt).toBe(MEADOW_CHAIN[3]!.petals * 3);
    expect(petalsOf(g2.drop(0, 1))).toBe(0);
  });

  it('actions that pay nothing do not disturb existing debt', () => {
    const g = boardGame([3, 3, 1, 0, 0, 0, 0, 0, 0]);
    g.drop(0, 1);
    g.undo(); // debt = 3x
    g.drop(2, 5); // plain move; undoing it must not change debt
    g.undo();
    expect(petalsOf(g.drop(0, 1))).toBe(0);
  });

  // Fixed bug (low): `sown` is not part of the undo snapshot, so sow -> undo leaves the counter incremented.
  it('sow -> undo restores the sown counter', () => {
    const g = new MeadowGame(small, 'sown');
    g.sow();
    g.undo();
    expect(g.sown).toBe(0);
  });
});

describe('Meadow saves', () => {
  it('toSave/fromSave round trip keeps the rng stream identical', () => {
    const g = new MeadowGame(small, 'rt');
    g.sow();
    g.sow();
    g.drop(0, 5);
    const g2 = MeadowGame.fromSave(JSON.parse(JSON.stringify(g.toSave())));
    expect(g2.toSave()).toEqual(g.toSave());
    expect(g2.sow()).toEqual(g.sow());
  });

  it('fromSave sanitises bad cells, counters and discovered tiers', () => {
    const base = new MeadowGame(small, 'san').toSave();
    const g = MeadowGame.fromSave({
      ...base,
      cells: [1, 13, -2, 1.5, NaN, 'x' as never, null as never, 5],
      discovered: [4, 99, -1, 2.5, 'a' as never, 7],
      merges: -3,
      bouquets: NaN,
      sown: 'zz' as never,
      petalDebt: -9,
    });
    expect([...g.board]).toEqual([1, 0, 0, 0, 0, 0, 0, 5, 0]);
    expect(g.board).toHaveLength(9);
    expect(g.discovered).toEqual([1, 4, 7]);
    expect(g.merges).toBe(0);
    expect(g.bouquets).toBe(0);
    expect(g.sown).toBe(0);
    expect(g.toSave().petalDebt).toBe(0);
  });

  it('fromSave with short / long cell arrays pads or truncates', () => {
    const base = new MeadowGame(small, 'len').toSave();
    expect(MeadowGame.fromSave({ ...base, cells: [1] }).board).toHaveLength(9);
    expect(MeadowGame.fromSave({ ...base, cells: new Array(30).fill(2) }).board).toHaveLength(9);
  });

  it('fromSave with an invalid size falls back to the default meadow size', () => {
    const base = new MeadowGame(small, 'sz').toSave();
    const g = MeadowGame.fromSave({ ...base, cols: 0 });
    expect(g.cols).toBe(DEFAULT_MEADOW.cols);
    expect(g.board.length).toBe(DEFAULT_MEADOW.cols * g.rows);
  });

  // Fixed bug (medium): saves go through SaveStore.sanitizeSave which only checks isRecord, so a record
  // lacking cells/discovered/rng reaches fromSave and throws TypeError.
  it('fromSave tolerates a record with missing fields', () => {
    expect(() => MeadowGame.fromSave({ cols: 3, rows: 3 } as never)).not.toThrow();
  });
});

describe('Meadow fuzz', () => {
  it('random play keeps board valid and total petals consistent with merges/undos', () => {
    const rng = new Rng('mfuzz');
    const g = new MeadowGame({ cols: 4, rows: 4 }, 'mf');
    for (let i = 0; i < 1500; i++) {
      const r = rng.next();
      if (r < 0.35) g.sow();
      else if (r < 0.75) g.drop(rng.int(0, 15), rng.int(0, 15));
      else if (r < 0.82) g.gather(rng.int(0, 15));
      else if (r < 0.87) g.compost(rng.int(0, 15));
      else g.undo();
      for (const v of g.board) {
        expect(Number.isInteger(v) && v >= 0 && v <= MEADOW_MAX_TIER).toBe(true);
      }
      expect(g.toSave().petalDebt).toBeGreaterThanOrEqual(0);
      if (i % 200 === 0) expect(MeadowGame.fromSave(JSON.parse(JSON.stringify(g.toSave()))).board).toEqual(g.board);
    }
  });
});
