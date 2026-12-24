import { dict } from '../core/util';

/**
 * Breathe: a guided breathing companion. Pure timing logic; the frontend draws
 * an expanding shape and the haptics layer pulses on each phase change.
 */

export type BreathPhaseKind = 'inhale' | 'hold' | 'exhale' | 'rest';

export interface BreathPhase {
  kind: BreathPhaseKind;
  seconds: number;
  label: string;
}

export interface BreathPattern {
  id: string;
  name: string;
  description: string;
  phases: BreathPhase[];
}

const p = (kind: BreathPhaseKind, seconds: number, label?: string): BreathPhase => ({
  kind,
  seconds,
  label: label ?? { inhale: 'Breathe in', hold: 'Hold', exhale: 'Breathe out', rest: 'Rest' }[kind],
});

export const BREATH_PATTERNS: readonly BreathPattern[] = [
  { id: 'calm', name: 'Calm', description: 'In for 4, out for 6. A longer out-breath helps you settle.', phases: [p('inhale', 4), p('exhale', 6)] },
  { id: 'box', name: 'Box', description: 'Four equal sides: in, hold, out, hold.', phases: [p('inhale', 4), p('hold', 4), p('exhale', 4), p('rest', 4, 'Hold')] },
  { id: 'coherent', name: 'Even', description: 'Slow and even, about five breaths a minute.', phases: [p('inhale', 5.5), p('exhale', 5.5)] },
  { id: '478', name: 'Sleep', description: 'In for 4, hold for 7, out for 8. Good before bed.', phases: [p('inhale', 4), p('hold', 7), p('exhale', 8)] },
];

export const BREATH_BY_ID: Readonly<Record<string, BreathPattern>> = dict(BREATH_PATTERNS.map((x) => [x.id, x]));

export function cycleSeconds(pattern: BreathPattern): number {
  return pattern.phases.reduce((s, ph) => s + ph.seconds, 0);
}

export interface BreathFrame {
  cycle: number;
  phaseIndex: number;
  phase: BreathPhase;
  /** 0..1 progress through the current phase. */
  phaseProgress: number;
  /** 0..1 suggested size of the breathing shape (eased). */
  scale: number;
  /** Seconds left in this phase, rounded up, for the countdown. */
  secondsLeft: number;
  done: boolean;
}

const ease = (t: number) => 0.5 - Math.cos(Math.PI * t) / 2;

/** The breathing state at `elapsedMs` since start. */
export function breathAt(pattern: BreathPattern, elapsedMs: number, totalCycles = Infinity): BreathFrame {
  const cycleMs = cycleSeconds(pattern) * 1000;
  const t = Math.max(0, elapsedMs);
  const cycles = Math.max(1, Math.floor(totalCycles));
  const cycle = Math.floor(t / cycleMs);
  const done = cycle >= cycles;
  let within = done ? cycleMs - 1e-6 : t - cycle * cycleMs;
  let phaseIndex = 0;
  for (; phaseIndex < pattern.phases.length - 1; phaseIndex++) {
    const len = pattern.phases[phaseIndex]!.seconds * 1000;
    if (within < len) break;
    within -= len;
  }
  const phase = pattern.phases[phaseIndex]!;
  const phaseProgress = Math.min(1, within / (phase.seconds * 1000));
  // The shape is big after inhaling and small after exhaling.
  const prevFull = (() => {
    // Size at the start of this phase: determined by the last inhale/exhale before it.
    for (let i = phaseIndex - 1; i >= 0; i--) {
      const k = pattern.phases[i]!.kind;
      if (k === 'inhale') return 1;
      if (k === 'exhale') return 0;
    }
    const last = [...pattern.phases].reverse().find((x) => x.kind === 'inhale' || x.kind === 'exhale');
    return last?.kind === 'inhale' ? 1 : 0;
  })();
  let scale = prevFull;
  if (phase.kind === 'inhale') scale = ease(phaseProgress);
  else if (phase.kind === 'exhale') scale = 1 - ease(phaseProgress);
  return {
    cycle: Math.min(cycle, cycles === Infinity ? cycle : cycles - 1),
    phaseIndex,
    phase,
    phaseProgress,
    scale,
    secondsLeft: done ? 0 : Math.max(0, Math.ceil(phase.seconds - phaseProgress * phase.seconds - 1e-9)),
    done,
  };
}

/** Phase changes between two times, for firing a haptic tick on each one. */
export function phaseChangesBetween(pattern: BreathPattern, fromMs: number, toMs: number): BreathPhase[] {
  const out: BreathPhase[] = [];
  if (toMs <= fromMs) return out;
  const a = breathAt(pattern, fromMs);
  const b = breathAt(pattern, toMs);
  const steps = (b.cycle - a.cycle) * pattern.phases.length + (b.phaseIndex - a.phaseIndex);
  for (let i = 1; i <= Math.min(steps, 64); i++) {
    out.push(pattern.phases[(a.phaseIndex + i) % pattern.phases.length]!);
  }
  return out;
}
