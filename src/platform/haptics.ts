/**
 * Haptics. The engine speaks in named feelings ("pour", "connect", "bloom");
 * drivers turn them into native taptic/vibration calls. "soft" strength maps
 * everything one step lighter, "off" silences it.
 */
import { Capacitor } from '@capacitor/core';
import type { HapticStrength } from '../engine/meta/settings';
import { hasOwn } from '../engine/core/util';

export type HapticName =
  | 'tap' // light UI tap
  | 'select' // picking something up
  | 'tick' // tiny step (path cell, rake grain)
  | 'pour' // water flowing
  | 'drop' // placing a stone or plant
  | 'merge' // two things becoming one
  | 'connect' // a lantern pair joined
  | 'complete' // pool sorted / bloom harvested
  | 'success' // level solved
  | 'gentleNo' // soft "can't do that" (never harsh)
  | 'breathIn'
  | 'breathOut'
  | 'breathHold';

type Impact = 'light' | 'medium' | 'heavy';

interface HapticSpec {
  kind: 'impact' | 'selection' | 'success' | 'warning' | 'pattern';
  impact?: Impact;
  /** Web Vibration API fallback, ms on/off. */
  web: number[];
  /** Repeated soft impacts with gaps (ms) for textured feelings. */
  pulses?: number[];
}

export const HAPTICS: Record<HapticName, HapticSpec> = {
  tap: { kind: 'impact', impact: 'light', web: [8] },
  select: { kind: 'selection', web: [6] },
  tick: { kind: 'selection', web: [4] },
  pour: { kind: 'pattern', impact: 'light', web: [10, 40, 8, 40, 6], pulses: [0, 60, 120] },
  drop: { kind: 'impact', impact: 'medium', web: [14] },
  merge: { kind: 'pattern', impact: 'medium', web: [12, 50, 18], pulses: [0, 70] },
  connect: { kind: 'impact', impact: 'medium', web: [16] },
  complete: { kind: 'success', web: [10, 60, 20] },
  success: { kind: 'success', web: [12, 80, 12, 80, 30] },
  gentleNo: { kind: 'impact', impact: 'light', web: [6, 50, 6] },
  breathIn: { kind: 'impact', impact: 'light', web: [10] },
  breathOut: { kind: 'impact', impact: 'light', web: [10] },
  breathHold: { kind: 'selection', web: [5] },
};

const softer: Record<Impact, Impact> = { heavy: 'medium', medium: 'light', light: 'light' };

export interface HapticsDriver {
  impact(style: Impact): Promise<void>;
  selection(): Promise<void>;
  notify(type: 'success' | 'warning'): Promise<void>;
  vibrate(pattern: number[]): Promise<void>;
}

export class NoopHaptics implements HapticsDriver {
  readonly calls: string[] = [];
  async impact(s: Impact) {
    this.calls.push(`impact:${s}`);
  }
  async selection() {
    this.calls.push('selection');
  }
  async notify(t: 'success' | 'warning') {
    this.calls.push(`notify:${t}`);
  }
  async vibrate(p: number[]) {
    this.calls.push(`vibrate:${p.join(',')}`);
  }
}

export class WebHaptics implements HapticsDriver {
  private v(p: number[]) {
    try {
      navigator.vibrate?.(p);
    } catch {
      /* not supported */
    }
  }
  async impact(s: Impact) {
    this.v([s === 'heavy' ? 20 : s === 'medium' ? 12 : 7]);
  }
  async selection() {
    this.v([5]);
  }
  async notify(t: 'success' | 'warning') {
    this.v(t === 'success' ? [10, 60, 20] : [8, 40, 8]);
  }
  async vibrate(p: number[]) {
    this.v(p);
  }
}

export class CapacitorHaptics implements HapticsDriver {
  private mod = import('@capacitor/haptics');
  async impact(s: Impact) {
    const { Haptics, ImpactStyle } = await this.mod;
    await Haptics.impact({ style: s === 'heavy' ? ImpactStyle.Heavy : s === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light });
  }
  async selection() {
    const { Haptics } = await this.mod;
    await Haptics.selectionStart();
    await Haptics.selectionChanged();
    await Haptics.selectionEnd();
  }
  async notify(t: 'success' | 'warning') {
    const { Haptics, NotificationType } = await this.mod;
    await Haptics.notification({ type: t === 'success' ? NotificationType.Success : NotificationType.Warning });
  }
  async vibrate(p: number[]) {
    const { Haptics } = await this.mod;
    await Haptics.vibrate({ duration: p.reduce((a, b, i) => (i % 2 === 0 ? a + b : a), 0) });
  }
}

export function createDefaultHaptics(): HapticsDriver {
  if (Capacitor.isNativePlatform()) return new CapacitorHaptics();
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) return new WebHaptics();
  return new NoopHaptics();
}

/**
 * Plays named haptics with strength and rate limiting (a fast swipe across 20
 * cells must not turn into a buzzing motor).
 */
export class HapticsPlayer {
  private last = new Map<HapticName, number>();
  strength: HapticStrength = 'normal';
  /** Minimum ms between two plays of the same haptic. */
  minGap = 35;

  constructor(
    private driver: HapticsDriver,
    private now: () => number = () => Date.now(),
  ) {}

  play(name: HapticName): boolean {
    if (this.strength === 'off') return false;
    if (!hasOwn(HAPTICS, name)) return false;
    const spec = HAPTICS[name];
    const t = this.now();
    const prev = this.last.get(name);
    if (prev !== undefined && t - prev < this.minGap) return false;
    this.last.set(name, t);
    const soft = this.strength === 'soft';
    const swallow = (p: Promise<void>) => p.catch(() => undefined);
    const impact = spec.impact ?? 'light';
    const style = soft ? softer[impact] : impact;
    switch (spec.kind) {
      case 'impact':
        void swallow(this.driver.impact(style));
        break;
      case 'selection':
        void swallow(this.driver.selection());
        break;
      case 'success':
        void swallow(soft ? this.driver.impact('light') : this.driver.notify('success'));
        break;
      case 'warning':
        void swallow(soft ? this.driver.selection() : this.driver.notify('warning'));
        break;
      case 'pattern':
        for (const delay of spec.pulses ?? [0]) {
          if (delay === 0) void swallow(this.driver.impact(style));
          else setTimeout(() => void swallow(this.driver.impact(style)), delay);
        }
        break;
    }
    return true;
  }
}
