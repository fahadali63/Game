import { Rng, hashSeed } from '../src/engine/core/rng';
import { dayKey, daysBetween, isDayKey, ManualClock, systemClock, MINUTE, HOUR, DAY } from '../src/engine/core/time';
import { History } from '../src/engine/core/undo';
import { Emitter } from '../src/engine/core/events';
import { checksum, clamp, clamp01, cloneJson, isFiniteNumber, isRecord, makeId } from '../src/engine/core/util';

describe('Rng', () => {
  it('is deterministic from a seed', () => {
    const a = new Rng('hello');
    const b = new Rng('hello');
    for (let i = 0; i < 200; i++) expect(a.nextUint32()).toBe(b.nextUint32());
  });

  it('different seeds diverge (including similar seeds and number seeds)', () => {
    const seq = (seed: string | number) => {
      const r = new Rng(seed);
      return Array.from({ length: 8 }, () => r.nextUint32()).join(',');
    };
    expect(seq('a')).not.toBe(seq('b'));
    expect(seq('seed1')).not.toBe(seq('seed2'));
    expect(seq(1)).toBe(seq('1')); // numbers are stringified
    expect(seq(1)).not.toBe(seq(2));
  });

  it('hashSeed yields four uint32 words and is stable', () => {
    const h = hashSeed('x');
    for (const k of ['a', 'b', 'c', 'd'] as const) {
      expect(Number.isInteger(h[k])).toBe(true);
      expect(h[k]).toBeGreaterThanOrEqual(0);
      expect(h[k]).toBeLessThan(2 ** 32);
    }
    expect(hashSeed('x')).toEqual(h);
    expect(hashSeed('')).toBeDefined();
  });

  it('next() is in [0,1)', () => {
    const r = new Rng('f');
    for (let i = 0; i < 5000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int() is inclusive on both ends and never out of range', () => {
    const r = new Rng('ints');
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = r.int(3, 7);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6, 7]);
    expect(r.int(5, 5)).toBe(5);
    expect(() => r.int(2, 1)).toThrow(RangeError);
    // negative ranges
    for (let i = 0; i < 200; i++) {
      const v = r.int(-3, -1);
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThanOrEqual(-1);
    }
  });

  it('roughly uniform distribution', () => {
    const r = new Rng('uniform');
    const counts = new Array(6).fill(0);
    const N = 12000;
    for (let i = 0; i < N; i++) counts[r.int(0, 5)]++;
    for (const c of counts) expect(Math.abs(c - N / 6)).toBeLessThan(N / 6 * 0.15);
  });

  it('chance() respects 0 and 1', () => {
    const r = new Rng('c');
    for (let i = 0; i < 100; i++) {
      expect(r.chance(0)).toBe(false);
      expect(r.chance(1)).toBe(true);
    }
  });

  it('shuffle is an in-place permutation returning the same array', () => {
    const r = new Rng('shuf');
    const arr = Array.from({ length: 50 }, (_, i) => i);
    const out = r.shuffle(arr);
    expect(out).toBe(arr);
    expect([...arr].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i));
    expect(arr).not.toEqual(Array.from({ length: 50 }, (_, i) => i)); // overwhelmingly likely
    expect(r.shuffle([])).toEqual([]);
    expect(r.shuffle([1])).toEqual([1]);
  });

  it('shuffle is deterministic and reaches many permutations', () => {
    const a = new Rng('s').shuffle([1, 2, 3, 4, 5, 6]);
    const b = new Rng('s').shuffle([1, 2, 3, 4, 5, 6]);
    expect(a).toEqual(b);
    const seen = new Set<string>();
    const r = new Rng('perm');
    for (let i = 0; i < 600; i++) seen.add(r.shuffle([1, 2, 3]).join());
    expect(seen.size).toBe(6);
  });

  it('state()/fromState() round trip continues the identical sequence', () => {
    const r = new Rng('state');
    for (let i = 0; i < 37; i++) r.next();
    const snap = r.state();
    const cont = Array.from({ length: 50 }, () => r.nextUint32());
    const r2 = Rng.fromState(snap);
    expect(Array.from({ length: 50 }, () => r2.nextUint32())).toEqual(cont);
    // state() returns a copy
    const s = r2.state();
    s.a = 0;
    expect(r2.state().a).not.toBe(0);
  });

  it('constructing from a state object does not alias it', () => {
    const st = new Rng('x').state();
    const r = new Rng(st);
    const before = { ...st };
    r.next();
    expect(st).toEqual(before);
  });

  it('pick() works and throws on empty', () => {
    const r = new Rng('p');
    const items = ['a', 'b', 'c'];
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) seen.add(r.pick(items));
    expect(seen.size).toBe(3);
    expect(() => r.pick([])).toThrow(RangeError);
  });

  it('weighted() honours weights, ignores zero/negative, throws otherwise', () => {
    const r = new Rng('w');
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 6000; i++) counts[r.weighted(['a', 'b', 'c'] as const, [1, 0, 3])]++;
    expect(counts.b).toBe(0);
    expect(counts.c / counts.a).toBeGreaterThan(2.4);
    expect(counts.c / counts.a).toBeLessThan(3.8);
    for (let i = 0; i < 100; i++) expect(r.weighted(['x', 'y'], [-5, 2])).toBe('y');
    expect(() => r.weighted(['a'], [0])).toThrow(RangeError);
    expect(() => r.weighted([], [])).toThrow(RangeError);
  });

  it('randomSeed returns non-empty varied strings', () => {
    const seeds = new Set(Array.from({ length: 20 }, () => Rng.randomSeed()));
    expect(seeds.size).toBeGreaterThan(15);
    for (const s of seeds) expect(typeof s === 'string' && s.length > 0).toBe(true);
  });
});

describe('time', () => {
  it('dayKey with explicit tz offsets (JS getTimezoneOffset sign: west positive)', () => {
    const t = Date.UTC(2026, 0, 1, 2, 0, 0); // 02:00 UTC
    expect(dayKey(t, 0)).toBe('2026-01-01');
    expect(dayKey(t, 300)).toBe('2025-12-31'); // UTC-5 -> 21:00 previous day
    expect(dayKey(t, -540)).toBe('2026-01-01'); // Tokyo 11:00
    const t2 = Date.UTC(2026, 0, 1, 16, 0, 0);
    expect(dayKey(t2, -540)).toBe('2026-01-02'); // Tokyo 01:00 next day
    expect(dayKey(t2, 0)).toBe('2026-01-01');
  });

  it('dayKey changes exactly at local midnight', () => {
    const midnightLocal = Date.UTC(2026, 5, 10, 0, 0, 0) + 120 * MINUTE; // offset +120 behind => local midnight at 02:00Z
    expect(dayKey(midnightLocal - 1, 120)).toBe('2026-06-09');
    expect(dayKey(midnightLocal, 120)).toBe('2026-06-10');
  });

  it('dayKey is zero padded and handles leap day / year end', () => {
    expect(dayKey(Date.UTC(2024, 1, 29, 12), 0)).toBe('2024-02-29');
    expect(dayKey(Date.UTC(2026, 0, 5, 12), 0)).toBe('2026-01-05');
    expect(dayKey(Date.UTC(2026, 11, 31, 23, 59, 59), 0)).toBe('2026-12-31');
    expect(isDayKey(dayKey(Date.now()))).toBe(true);
  });

  it('dayKey default offset uses the local timezone', () => {
    const t = new Date(2026, 3, 15, 12, 0, 0).getTime(); // local noon
    expect(dayKey(t)).toBe('2026-04-15');
  });

  it('daysBetween', () => {
    expect(daysBetween('2026-01-01', '2026-01-01')).toBe(0);
    expect(daysBetween('2026-01-01', '2026-01-02')).toBe(1);
    expect(daysBetween('2026-01-02', '2026-01-01')).toBe(-1);
    expect(daysBetween('2025-12-31', '2026-01-01')).toBe(1);
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2); // leap year
    expect(daysBetween('2025-02-28', '2025-03-01')).toBe(1);
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
    // DST transitions must not skew day counts
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(daysBetween('2026-10-30', '2026-11-02')).toBe(3);
  });

  it('isDayKey', () => {
    expect(isDayKey('2026-01-01')).toBe(true);
    for (const bad of ['2026-1-1', '26-01-01', '2026/01/01', '2026-01-011', ' 2026-01-01', '', 20260101, null, undefined, {}, ['2026-01-01']]) {
      expect(isDayKey(bad)).toBe(false);
    }
  });

  it('ManualClock and constants', () => {
    const c = new ManualClock(1000);
    expect(c.now()).toBe(1000);
    c.advance(5);
    expect(c.now()).toBe(1005);
    c.set(7);
    expect(c.now()).toBe(7);
    expect(new ManualClock().now()).toBe(Date.UTC(2026, 0, 1, 9, 0, 0));
    expect(HOUR).toBe(60 * MINUTE);
    expect(DAY).toBe(24 * HOUR);
    expect(Math.abs(systemClock.now() - Date.now())).toBeLessThan(1000);
  });
});

describe('History', () => {
  it('undo/redo round trip', () => {
    const h = new History<number>();
    expect(h.canUndo()).toBe(false);
    expect(h.undo(0)).toBeUndefined();
    expect(h.redo(0)).toBeUndefined();
    h.push(1); // state was 1, now 2
    h.push(2); // state was 2, now 3
    expect(h.size).toBe(2);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBe(1);
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(true);
    expect(h.redo(1)).toBe(2);
    expect(h.redo(2)).toBe(3);
    expect(h.canRedo()).toBe(false);
  });

  it('push clears redo', () => {
    const h = new History<string>();
    h.push('a');
    h.undo('b');
    expect(h.canRedo()).toBe(true);
    h.push('c');
    expect(h.canRedo()).toBe(false);
  });

  it('is bounded by its limit, dropping the oldest', () => {
    const h = new History<number>(3);
    for (let i = 0; i < 10; i++) h.push(i);
    expect(h.size).toBe(3);
    expect(h.undo(99)).toBe(9);
    expect(h.undo(9)).toBe(8);
    expect(h.undo(8)).toBe(7);
    expect(h.undo(7)).toBeUndefined();
  });

  it('clear empties both stacks', () => {
    const h = new History<number>();
    h.push(1);
    h.undo(2);
    h.clear();
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(false);
    expect(h.size).toBe(0);
  });
});

describe('Emitter', () => {
  type Ev = { a: number; b: string };

  it('on/emit/unsubscribe', () => {
    const e = new Emitter<Ev>();
    const got: number[] = [];
    const off = e.on('a', (n) => got.push(n));
    e.emit('a', 1);
    off();
    e.emit('a', 2);
    expect(got).toEqual([1]);
    expect(e.listenerCount('a')).toBe(0);
  });

  it('emit with no listeners is a no-op', () => {
    expect(() => new Emitter<Ev>().emit('a', 1)).not.toThrow();
  });

  it('once fires exactly once', () => {
    const e = new Emitter<Ev>();
    const fn = vi.fn();
    e.once('a', fn);
    e.emit('a', 1);
    e.emit('a', 2);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(1);
    expect(e.listenerCount('a')).toBe(0);
  });

  it('once returned unsubscribe cancels it before it fires', () => {
    const e = new Emitter<Ev>();
    const fn = vi.fn();
    const off = e.once('a', fn);
    off();
    e.emit('a', 1);
    expect(fn).not.toHaveBeenCalled();
  });

  it('off(type, fn) removes a listener', () => {
    const e = new Emitter<Ev>();
    const fn = vi.fn();
    e.on('b', fn);
    e.off('b', fn);
    e.emit('b', 'x');
    expect(fn).not.toHaveBeenCalled();
  });

  // BUG (low): once() registers an internal wrapper so off(type, originalFn) cannot cancel it.
  it.fails('off(type, fn) also cancels a listener registered with once(type, fn)', () => {
    const e = new Emitter<Ev>();
    const fn = vi.fn();
    e.once('a', fn);
    e.off('a', fn);
    e.emit('a', 1);
    expect(fn).not.toHaveBeenCalled();
  });

  it('a throwing listener does not break the others (and is logged)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const e = new Emitter<Ev>();
    const before = vi.fn();
    const after = vi.fn();
    e.on('a', before);
    e.on('a', () => {
      throw new Error('boom');
    });
    e.on('a', after);
    expect(() => e.emit('a', 5)).not.toThrow();
    expect(before).toHaveBeenCalledWith(5);
    expect(after).toHaveBeenCalledWith(5);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('listeners added or removed during emit do not affect the current emit', () => {
    const e = new Emitter<Ev>();
    const late = vi.fn();
    const second = vi.fn();
    e.on('a', () => {
      e.on('a', late);
      e.off('a', second);
    });
    e.on('a', second);
    e.emit('a', 1);
    expect(late).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1); // snapshot semantics
    e.emit('a', 2);
    expect(late).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('same function registered twice is stored once (Set semantics)', () => {
    const e = new Emitter<Ev>();
    const fn = vi.fn();
    e.on('a', fn);
    e.on('a', fn);
    e.emit('a', 1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('clear removes everything; listeners are per event type', () => {
    const e = new Emitter<Ev>();
    const fa = vi.fn();
    const fb = vi.fn();
    e.on('a', fa);
    e.on('b', fb);
    e.emit('a', 1);
    expect(fb).not.toHaveBeenCalled();
    e.clear();
    e.emit('a', 1);
    e.emit('b', 'x');
    expect(fa).toHaveBeenCalledTimes(1);
    expect(fb).not.toHaveBeenCalled();
  });
});

describe('util', () => {
  it('checksum is stable (FNV-1a 32 known vectors) and 8 hex chars', () => {
    expect(checksum('')).toBe('811c9dc5');
    expect(checksum('a')).toBe('e40c292c');
    expect(checksum('foobar')).toBe('bf9cf968');
    for (const s of ['', 'x', 'a much longer string with ünïcode ☃', '{"a":1}']) {
      expect(checksum(s)).toMatch(/^[0-9a-f]{8}$/);
      expect(checksum(s)).toBe(checksum(s));
    }
    expect(checksum('abc')).not.toBe(checksum('abd'));
  });

  it('clamp / clamp01', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
    expect(clamp01(1.5)).toBe(1);
    expect(clamp01(-0.1)).toBe(0);
    expect(clamp01(0.3)).toBe(0.3);
  });

  it('type guards', () => {
    expect(isFiniteNumber(1)).toBe(true);
    for (const v of [NaN, Infinity, '1', null, undefined]) expect(isFiniteNumber(v)).toBe(false);
    expect(isRecord({})).toBe(true);
    for (const v of [[], null, 1, 'x', undefined]) expect(isRecord(v)).toBe(false);
  });

  it('cloneJson deep copies', () => {
    const o = { a: [1, { b: 2 }] };
    const c = cloneJson(o);
    expect(c).toEqual(o);
    expect(c.a).not.toBe(o.a);
  });

  it('makeId is unique and prefixed', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => makeId('x', 5)));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id.startsWith('x_')).toBe(true);
    expect(makeId().startsWith('id_')).toBe(true);
  });
});
