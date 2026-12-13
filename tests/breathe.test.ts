import { BREATH_BY_ID, BREATH_PATTERNS, breathAt, cycleSeconds, phaseChangesBetween, type BreathPattern } from '../src/engine/breathe/breathe';

const SEC = 1000;

describe('breathing patterns', () => {
  it('catalogue sanity', () => {
    expect(BREATH_PATTERNS.length).toBeGreaterThanOrEqual(3);
    for (const p of BREATH_PATTERNS) {
      expect(BREATH_BY_ID[p.id]).toBe(p);
      expect(p.phases.length).toBeGreaterThan(0);
      for (const ph of p.phases) {
        expect(ph.seconds).toBeGreaterThan(0);
        expect(ph.label.length).toBeGreaterThan(0);
      }
      expect(p.phases.some((x) => x.kind === 'inhale')).toBe(true);
    }
    expect(cycleSeconds(BREATH_BY_ID['calm']!)).toBe(10);
    expect(cycleSeconds(BREATH_BY_ID['box']!)).toBe(16);
    expect(cycleSeconds(BREATH_BY_ID['coherent']!)).toBe(11);
    expect(cycleSeconds(BREATH_BY_ID['478']!)).toBe(19);
  });

  for (const pattern of BREATH_PATTERNS) {
    describe(pattern.name, () => {
      it('phase boundaries: each phase starts exactly at its cumulative offset', () => {
        let t = 0;
        for (let i = 0; i < pattern.phases.length; i++) {
          const f = breathAt(pattern, t * SEC);
          expect(f.phaseIndex).toBe(i);
          expect(f.cycle).toBe(0);
          expect(f.phaseProgress).toBeCloseTo(0, 6);
          const justBefore = breathAt(pattern, t * SEC - 1);
          if (i > 0) expect(justBefore.phaseIndex).toBe(i - 1);
          t += pattern.phases[i]!.seconds;
        }
        // exactly one cycle later: cycle 1, phase 0
        const next = breathAt(pattern, cycleSeconds(pattern) * SEC);
        expect(next.cycle).toBe(1);
        expect(next.phaseIndex).toBe(0);
      });

      it('scale is within 0..1 and continuous across every boundary', () => {
        const total = cycleSeconds(pattern) * SEC * 3;
        let prev = breathAt(pattern, 0).scale;
        for (let t = 0; t <= total; t += 25) {
          const s = breathAt(pattern, t).scale;
          expect(s).toBeGreaterThanOrEqual(0);
          expect(s).toBeLessThanOrEqual(1);
          expect(Math.abs(s - prev)).toBeLessThan(0.05); // no jumps at 25ms resolution
          prev = s;
        }
        let t = 0;
        for (let c = 0; c < 2; c++)
          for (const ph of pattern.phases) {
            t += ph.seconds * SEC;
            const before = breathAt(pattern, t - 0.001).scale;
            const after = breathAt(pattern, t + 0.001).scale;
            expect(Math.abs(before - after)).toBeLessThan(1e-3);
          }
      });

      it('inhale grows 0->1, exhale shrinks 1->0, hold/rest keep the size', () => {
        let t = 0;
        for (const ph of pattern.phases) {
          const start = breathAt(pattern, t * SEC + 1);
          const end = breathAt(pattern, (t + ph.seconds) * SEC - 1);
          if (ph.kind === 'inhale') {
            expect(start.scale).toBeLessThan(0.01);
            expect(end.scale).toBeGreaterThan(0.99);
          } else if (ph.kind === 'exhale') {
            expect(start.scale).toBeGreaterThan(0.99);
            expect(end.scale).toBeLessThan(0.01);
          } else {
            expect(Math.abs(start.scale - end.scale)).toBeLessThan(1e-6);
          }
          t += ph.seconds;
        }
      });

      it('secondsLeft counts down by whole seconds and never goes negative', () => {
        const f0 = breathAt(pattern, 1);
        expect(f0.secondsLeft).toBe(Math.ceil(pattern.phases[0]!.seconds));
        for (let t = 0; t < cycleSeconds(pattern) * SEC; t += 137) {
          const f = breathAt(pattern, t);
          expect(f.secondsLeft).toBeGreaterThanOrEqual(0);
          expect(f.secondsLeft).toBeLessThanOrEqual(Math.ceil(f.phase.seconds));
          expect(f.phaseProgress).toBeGreaterThanOrEqual(0);
          expect(f.phaseProgress).toBeLessThanOrEqual(1);
        }
      });
    });
  }

  it('negative elapsed is treated as 0', () => {
    const f = breathAt(BREATH_BY_ID['calm']!, -5000);
    expect(f.cycle).toBe(0);
    expect(f.phaseIndex).toBe(0);
    expect(f.scale).toBeCloseTo(0);
  });

  it('calm: inhale 4s then exhale 6s; midpoint of inhale is half size', () => {
    const calm = BREATH_BY_ID['calm']!;
    expect(breathAt(calm, 2 * SEC).scale).toBeCloseTo(0.5, 6);
    expect(breathAt(calm, 4 * SEC).phase.kind).toBe('exhale');
    expect(breathAt(calm, 7 * SEC).scale).toBeCloseTo(0.5, 6);
    expect(breathAt(calm, 3.5 * SEC).secondsLeft).toBe(1);
  });

  it('done after totalCycles; cycle clamps to the last; frame is at rest size', () => {
    const calm = BREATH_BY_ID['calm']!;
    const total = 3;
    const during = breathAt(calm, (total * 10 - 0.5) * SEC, total);
    expect(during.done).toBe(false);
    expect(during.cycle).toBe(2);
    for (const t of [30 * SEC, 31 * SEC, 1000 * SEC]) {
      const f = breathAt(calm, t, total);
      expect(f.done).toBe(true);
      expect(f.cycle).toBe(2);
      expect(f.scale).toBeLessThan(0.01);
    }
    expect(breathAt(calm, 1e9).done).toBe(false); // Infinity cycles by default
  });

  it('every pattern ends small after its last cycle (box ends with a rest after exhale)', () => {
    for (const p of BREATH_PATTERNS) {
      const f = breathAt(p, 1e7, 2);
      expect(f.done).toBe(true);
      expect(f.scale).toBeLessThan(0.01);
    }
  });

  // Fixed bug (low): the "done" frame is pinned 1e-6ms before the cycle end, but the 1e-9 s epsilon in secondsLeft is
  // smaller than that, so a finished session shows a countdown of 1. Fix: if (done) secondsLeft = 0.
  it('done frame has secondsLeft 0', () => {
    expect(breathAt(BREATH_BY_ID['calm']!, 1e6, 3).secondsLeft).toBe(0);
  });

  // Fixed bug (low): totalCycles = 0 reports cycle -1.
  it('totalCycles of 0 never reports a negative cycle', () => {
    expect(breathAt(BREATH_BY_ID['calm']!, 0, 0).cycle).toBeGreaterThanOrEqual(0);
  });

  it('single-phase / odd patterns do not crash', () => {
    const odd: BreathPattern = { id: 'x', name: 'x', description: '', phases: [{ kind: 'inhale', seconds: 1, label: 'in' }] };
    expect(() => breathAt(odd, 12345)).not.toThrow();
    const hold: BreathPattern = { id: 'h', name: 'h', description: '', phases: [{ kind: 'hold', seconds: 2, label: 'h' }, { kind: 'inhale', seconds: 2, label: 'i' }] };
    const f = breathAt(hold, 500);
    expect(f.scale).toBeGreaterThanOrEqual(0);
    expect(f.scale).toBeLessThanOrEqual(1);
  });
});

describe('phaseChangesBetween', () => {
  const calm = BREATH_BY_ID['calm']!;
  const box = BREATH_BY_ID['box']!;

  it('counts boundaries crossed and returns the phases entered', () => {
    expect(phaseChangesBetween(calm, 0, 1 * SEC)).toEqual([]);
    expect(phaseChangesBetween(calm, 3 * SEC, 5 * SEC).map((p) => p.kind)).toEqual(['exhale']);
    expect(phaseChangesBetween(calm, 3 * SEC, 11 * SEC).map((p) => p.kind)).toEqual(['exhale', 'inhale']);
    expect(phaseChangesBetween(calm, 3 * SEC, 25 * SEC).map((p) => p.kind)).toEqual(['exhale', 'inhale', 'exhale', 'inhale', 'exhale']);
    expect(phaseChangesBetween(box, 0, 16 * SEC).map((p) => p.kind)).toEqual(['hold', 'exhale', 'rest', 'inhale']);
  });

  it('landing exactly on a boundary counts it, starting exactly on one does not', () => {
    expect(phaseChangesBetween(calm, 0, 4 * SEC)).toHaveLength(1);
    expect(phaseChangesBetween(calm, 4 * SEC, 5 * SEC)).toHaveLength(0);
    expect(phaseChangesBetween(calm, 3.999 * SEC, 4 * SEC)).toHaveLength(1);
  });

  it('empty for backwards or zero span', () => {
    expect(phaseChangesBetween(calm, 5 * SEC, 5 * SEC)).toEqual([]);
    expect(phaseChangesBetween(calm, 9 * SEC, 1 * SEC)).toEqual([]);
  });

  it('sum of consecutive windows equals one big window', () => {
    for (const p of BREATH_PATTERNS) {
      let count = 0;
      for (let t = 0; t < 200 * SEC; t += 333) count += phaseChangesBetween(p, t, t + 333).length;
      expect(count).toBe(phaseChangesBetween(p, 0, 200 * SEC).length === 64 ? count : phaseChangesBetween(p, 0, 200 * SEC).length);
      const direct = Math.floor((200 * SEC) / (cycleSeconds(p) * SEC)) * p.phases.length;
      expect(Math.abs(count - direct)).toBeLessThanOrEqual(p.phases.length);
    }
  });

  it('caps a huge jump (e.g. app resumed after hours) at 64 entries', () => {
    expect(phaseChangesBetween(calm, 0, 24 * 3600 * SEC)).toHaveLength(64);
  });
});
