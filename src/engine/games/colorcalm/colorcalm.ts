/**
 * Color Calm: free paint-by-region colouring. Pick a calm palette, tap a
 * region, it fills. There are no right or wrong colours: every region only
 * carries a *suggested* palette index used by gentle mode and hints.
 *
 * Artwork is data the engine owns. Every region is an SVG path `d` in a
 * 0..100 viewBox (commands M/L/A/C/Q/Z only, absolute coordinates). Regions
 * are painted in array order: later regions sit on top of earlier ones (a
 * petal over its ring band, a tree over a hill). The frontend hit-tests from
 * the end of the array backwards.
 *
 * All artwork is authored by deterministic generator functions (mandalas
 * from rotational symmetry, scenes from composed primitives), never typed
 * by hand. `generateMandala(seed)` makes endless unique mandalas.
 */
import { Rng } from '../../core/rng';
import { History } from '../../core/undo';
import { clamp, dict, hasOwn, isFiniteNumber, isRecord, makeId } from '../../core/util';

// ---------------------------------------------------------------- types

export type ArtCategory = 'mandala' | 'nature' | 'sea' | 'night';

export interface Region {
  id: string;
  /** SVG path data in a 0..100 viewBox. */
  path: string;
  /** Suggested palette index (always < 8, valid in every palette). */
  suggested: number;
  /** Rotational siblings share a group (mandalas). Used by mirror mode. */
  group?: string;
}

export interface Artwork {
  id: string;
  name: string;
  category: ArtCategory;
  regions: Region[];
}

/** A palette index or a free hex colour like "#a1b2c3". */
export type FillColor = number | string;

export const MIN_REGIONS = 20;
export const MAX_REGIONS = 120;
export const COLOR_GALLERY_MAX = 24;
/** Largest palette size; saved palette indices must be below this. */
export const MAX_PALETTE_COLORS = 10;
/** Generated mandalas remembered for the `first` completion flag. */
export const MAX_REMEMBERED_MANDALAS = 365;
export const HISTORY_LIMIT = 200;
const HEX = /^#[0-9a-f]{6}$/i;
const MANDALA_SEED = /^[A-Za-z0-9_:.-]{1,64}$/;
const MANDALA_PREFIX = 'mandala:';

// ---------------------------------------------------------------- palettes

export interface Palette {
  id: string;
  name: string;
  /** 8 to 10 hex colours, roughly dark to light, accents last. */
  colors: readonly string[];
  /** Petals to unlock (0 = free). The caller deducts petals before `unlockPalette`. */
  cost: number;
}

export const PALETTES: readonly Palette[] = [
  { id: 'dusk', name: 'Dusk', cost: 0, colors: ['#2b2d42', '#3d405b', '#5c5f8a', '#8d6a9f', '#c38d9e', '#e8a87c', '#f4c095', '#f6e3c5', '#fff4e6'] },
  { id: 'sea-glass', name: 'Sea Glass', cost: 0, colors: ['#0b3c49', '#1f6f78', '#3e9e9e', '#7cc6b7', '#a8dcd1', '#d4efe7', '#f1f7ed', '#e8d5b7', '#c9a66b'] },
  { id: 'moss', name: 'Moss', cost: 0, colors: ['#283618', '#3f5a2a', '#606c38', '#8a9a5b', '#b5c99a', '#dde5b6', '#fefae0', '#dda15e', '#bc6c25'] },
  { id: 'paper', name: 'Paper', cost: 0, colors: ['#2f2f2f', '#555555', '#7d7a73', '#a8a39a', '#cfc9bd', '#e6e0d3', '#f4efe6', '#fbf8f2', '#c45c4a'] },
  { id: 'sakura', name: 'Sakura', cost: 60, colors: ['#5a3e4b', '#8e5572', '#c97b9a', '#f0a6ca', '#f7c6d9', '#fde2e4', '#fff1f3', '#b8d8ba', '#7fb7a4'] },
  { id: 'ember', name: 'Ember', cost: 80, colors: ['#3d1f1a', '#6b2d1f', '#a4452c', '#d9693b', '#f29e4c', '#f7c873', '#fbe3b0', '#fff6e5', '#5c4b51'] },
  { id: 'lavender-fields', name: 'Lavender Fields', cost: 100, colors: ['#2e2a4f', '#4b4382', '#7464a8', '#a291cf', '#cdb9e8', '#ece3f7', '#f9f5fd', '#b9c9a7', '#7d9a6c'] },
  { id: 'night-garden', name: 'Night Garden', cost: 150, colors: ['#0d1b2a', '#1b263b', '#34405c', '#415a77', '#778da9', '#a3b8d0', '#e0e1dd', '#f2d0a4', '#c9a227', '#6b9080'] },
];

export const PALETTES_BY_ID = dict(PALETTES.map((p) => [p.id, p]));
export const DEFAULT_PALETTE = 'dusk';

// ---------------------------------------------------------------- path primitives

/** Coordinates are rounded to 2 decimals and kept inside the -5..105 safe box. */
const n = (v: number): string => String(Math.round(clamp(v, -5, 105) * 100) / 100);
const polar = (cx: number, cy: number, r: number, a: number): [number, number] => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
const P = ([x, y]: [number, number]): string => `${n(x)} ${n(y)}`;

export function rectPath(x: number, y: number, w: number, h: number): string {
  return `M${n(x)} ${n(y)} L${n(x + w)} ${n(y)} L${n(x + w)} ${n(y + h)} L${n(x)} ${n(y + h)} Z`;
}

export function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  return `M${n(cx + rx)} ${n(cy)} A${n(rx)} ${n(ry)} 0 1 0 ${n(cx - rx)} ${n(cy)} A${n(rx)} ${n(ry)} 0 1 0 ${n(cx + rx)} ${n(cy)} Z`;
}

export function circlePath(cx: number, cy: number, r: number): string {
  return ellipsePath(cx, cy, r, r);
}

export function polygonPath(points: readonly [number, number][]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${P(p)}`).join(' ') + ' Z';
}

/** A ring sector between radii r0 < r1 and angles a0 < a1 (radians, clockwise). r0 = 0 gives a wedge. */
export function annularSectorPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const o0 = polar(cx, cy, r1, a0);
  const o1 = polar(cx, cy, r1, a1);
  if (r0 <= 0) return `M${n(cx)} ${n(cy)} L${P(o0)} A${n(r1)} ${n(r1)} 0 ${large} 1 ${P(o1)} Z`;
  const i1 = polar(cx, cy, r0, a1);
  const i0 = polar(cx, cy, r0, a0);
  return `M${P(o0)} A${n(r1)} ${n(r1)} 0 ${large} 1 ${P(o1)} L${P(i1)} A${n(r0)} ${n(r0)} 0 ${large} 0 ${P(i0)} Z`;
}

/** A pointed petal from radius r0 to r1 along angle a, half-width `half` radians. */
export function petalPath(cx: number, cy: number, r0: number, r1: number, a: number, half: number): string {
  const rm = (r0 + r1) / 2;
  const base = polar(cx, cy, r0, a);
  const tip = polar(cx, cy, r1, a);
  const c1 = polar(cx, cy, rm * 1.05, a - half);
  const c2 = polar(cx, cy, rm * 1.05, a + half);
  return `M${P(base)} Q${P(c1)} ${P(tip)} Q${P(c2)} ${P(base)} Z`;
}

/** A horizontal band whose top edge is a gentle wave; bottom edge straight at y1. */
export function waveBandPath(y0: number, y1: number, amp: number, waves: number, phase = 0): string {
  const segs = Math.max(1, Math.round(waves * 2));
  const w = 100 / segs;
  let d = `M0 ${n(y0)}`;
  for (let i = 0; i < segs; i++) {
    const dir = (i + phase) % 2 === 0 ? -1 : 1;
    d += ` Q${n(i * w + w / 2)} ${n(y0 + dir * amp * 2)} ${n((i + 1) * w)} ${n(y0)}`;
  }
  return `${d} L100 ${n(y1)} L0 ${n(y1)} Z`;
}

/** A rounded hill from x0 to x1 with its crest at (mid, top), filled down to the bottom edge. */
export function hillPath(x0: number, x1: number, base: number, top: number): string {
  const mid = (x0 + x1) / 2;
  return `M${n(x0)} 100 L${n(x0)} ${n(base)} Q${n(mid)} ${n(2 * top - base)} ${n(x1)} ${n(base)} L${n(x1)} 100 Z`;
}

/** Four-pointed twinkle star. */
export function starPath(cx: number, cy: number, r: number): string {
  const c = `${n(cx)} ${n(cy)}`;
  return `M${n(cx)} ${n(cy - r)} Q${c} ${n(cx + r)} ${n(cy)} Q${c} ${n(cx)} ${n(cy + r)} Q${c} ${n(cx - r)} ${n(cy)} Q${c} ${n(cx)} ${n(cy - r)} Z`;
}

// ---------------------------------------------------------------- path validation

const ARITY: Record<string, number> = { M: 2, L: 2, A: 7, C: 6, Q: 4, Z: 0 };

/**
 * Checks a region path: only absolute M/L/A/C/Q/Z commands and numbers, starts
 * with M, correct argument counts, every number within -5..105, arc flags 0/1.
 */
export function isValidArtPath(d: unknown): boolean {
  if (typeof d !== 'string' || d.length === 0 || d.length > 8000) return false;
  const tokenRe = /[MLACQZ]|-?(?:\d+\.?\d*|\.\d+)/g;
  if (d.replace(tokenRe, '').replace(/[\s,]/g, '') !== '') return false;
  const tokens = d.match(tokenRe) ?? [];
  if (tokens[0] !== 'M') return false;
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++]!;
    if (!hasOwn(ARITY, cmd)) return false;
    const k = ARITY[cmd]!;
    // A command may repeat its argument groups (implicit repetition); Z takes none.
    let groups = 0;
    do {
      for (let j = 0; j < k; j++) {
        const t = tokens[i + j];
        if (t === undefined || hasOwn(ARITY, t)) return false;
        const v = Number(t);
        if (!Number.isFinite(v) || v < -5 || v > 105) return false;
        if (cmd === 'A' && (j === 3 || j === 4) && v !== 0 && v !== 1) return false;
        if (cmd === 'A' && (j === 0 || j === 1) && v < 0) return false;
      }
      i += k;
      groups++;
    } while (k > 0 && i < tokens.length && !hasOwn(ARITY, tokens[i]!));
    if (k > 0 && groups === 0) return false;
  }
  return true;
}

// ---------------------------------------------------------------- mandalas

export interface MandalaParams {
  /** Rotational symmetry (petals per ring), 6..12. */
  symmetry: number;
  /** Number of rings, 3..6. */
  rings: number;
}

/** A slow ramp of mandala detail for level based play. */
export function colorcalmParamsForLevel(level: number): MandalaParams {
  const l = Math.max(1, Math.floor(isFiniteNumber(level) ? level : 1));
  const symmetry = [6, 8, 8, 10, 12][Math.min(4, Math.floor((l - 1) / 3))]!;
  const rings = Math.min(6, 3 + Math.floor((l - 1) / 4));
  return { symmetry, rings };
}

type RingStyle = 'band' | 'split' | 'petal' | 'dots';
const RING_STYLES: readonly RingStyle[] = ['band', 'split', 'petal', 'dots'];
const ringCost = (s: RingStyle, sym: number): number => (s === 'band' ? sym : 2 * sym);

class ArtBuilder {
  readonly regions: Region[] = [];
  add(id: string, path: string, suggested: number, group?: string): void {
    const r: Region = { id, path, suggested: clamp(Math.floor(suggested), 0, 7) };
    if (group !== undefined) r.group = group;
    this.regions.push(r);
  }
}

function buildMandala(id: string, name: string, rng: Rng, params: MandalaParams): Artwork {
  const sym = clamp(Math.floor(params.symmetry), 6, 12);
  const rings = clamp(Math.floor(params.rings), 3, 6);
  const cx = 50,
    cy = 50,
    outer = 47,
    core = 5 + rng.next() * 3;
  const step = (2 * Math.PI) / sym;
  const rot = -Math.PI / 2 + (rng.chance(0.5) ? step / 2 : 0);
  const b = new ArtBuilder();
  let colour = rng.int(0, 7);
  const nextColour = () => {
    colour = (colour + rng.int(1, 6)) % 8;
    return colour;
  };
  b.add('bg', rectPath(0, 0, 100, 100), 7 - (colour % 2), 'bg');

  // Radii from the core outward, slightly uneven so mandalas feel hand made.
  const weights = Array.from({ length: rings }, () => 0.8 + rng.next() * 0.5);
  const total = weights.reduce((s, w) => s + w, 0);
  const radii = [core];
  for (const w of weights) radii.push(radii[radii.length - 1]! + ((outer - core) * w) / total);
  radii[radii.length - 1] = outer;

  let count = 2; // bg + centre
  for (let ring = 0; ring < rings; ring++) {
    const r0 = radii[ring]!,
      r1 = radii[ring + 1]!;
    const remaining = rings - ring - 1;
    let style = rng.pick(RING_STYLES);
    if (count + ringCost(style, sym) + remaining * sym > MAX_REGIONS) style = 'band';
    count += ringCost(style, sym);
    const g = `r${ring}`;
    const bandColour = nextColour();
    if (style === 'split') {
      const alt = nextColour();
      for (let s = 0; s < sym * 2; s++) {
        const a0 = rot + (s * step) / 2;
        b.add(`${g}s${s}`, annularSectorPath(cx, cy, r0, r1, a0, a0 + step / 2), s % 2 === 0 ? bandColour : alt, `${g}${s % 2 === 0 ? 'a' : 'b'}`);
      }
      continue;
    }
    const offset = rng.chance(0.5) ? step / 2 : 0;
    for (let s = 0; s < sym; s++) {
      const a0 = rot + offset + s * step - step / 2;
      b.add(`${g}s${s}`, annularSectorPath(cx, cy, r0, r1, a0, a0 + step), bandColour, `${g}a`);
    }
    if (style === 'band') continue;
    const over = nextColour();
    const rm = (r0 + r1) / 2;
    for (let s = 0; s < sym; s++) {
      const a = rot + offset + s * step;
      const path =
        style === 'petal'
          ? petalPath(cx, cy, r0 + (r1 - r0) * 0.08, r1 - (r1 - r0) * 0.04, a, step * 0.42)
          : (() => {
              const [x, y] = polar(cx, cy, rm, a);
              return circlePath(x, y, Math.max(0.6, Math.min((r1 - r0) * 0.38, rm * Math.sin(step / 2) * 0.75)));
            })();
      b.add(`${g}p${s}`, path, over, `${g}p`);
    }
  }
  b.add('c', circlePath(cx, cy, core), nextColour(), 'c');
  return { id, name, category: 'mandala', regions: b.regions };
}

/** True when `seed` may be used in a generated mandala id. */
export function isMandalaSeed(seed: unknown): seed is string {
  return typeof seed === 'string' && MANDALA_SEED.test(seed);
}

/**
 * An endless, unique mandala from any seed string (use `dailySeed` for a
 * mandala of the day). Deterministic: the same seed always gives the same
 * artwork. Its id is `mandala:<seed>`. Invalid seed characters are replaced.
 */
export function generateMandala(seed: string, params?: MandalaParams): Artwork {
  const clean = isMandalaSeed(seed) ? seed : String(seed).replace(/[^A-Za-z0-9_:.-]/g, '-').slice(0, 64) || 'x';
  const rng = new Rng(`colorcalm:mandala:${clean}`);
  const p = params ?? { symmetry: rng.pick([6, 8, 8, 10, 12]), rings: rng.int(3, 6) };
  const word = rng.pick(['Still', 'Quiet', 'Soft', 'Drifting', 'Gentle', 'Hush', 'Slow', 'Morning', 'Evening', 'Kind']);
  const noun = rng.pick(['Bloom', 'Wheel', 'Rose', 'Ripple', 'Lotus', 'Star', 'Halo', 'Garden']);
  return buildMandala(`${MANDALA_PREFIX}${clean}`, `${word} ${noun}`, rng, p);
}

// ---------------------------------------------------------------- scenes

function sky(b: ArtBuilder, bands: number, bottom: number, colours: readonly number[]): void {
  const h = bottom / bands;
  for (let i = 0; i < bands; i++) b.add(`sky${i}`, rectPath(0, i * h, 100, h + 0.01), colours[i % colours.length]!);
}

function cloud(b: ArtBuilder, id: string, x: number, y: number, s: number, colour: number): void {
  b.add(`${id}a`, circlePath(x - 4 * s, y + 1 * s, 3.2 * s), colour);
  b.add(`${id}b`, circlePath(x + 4 * s, y + 1 * s, 3.4 * s), colour);
  b.add(`${id}c`, circlePath(x, y - 1 * s, 4.4 * s), colour);
}

function rollingHills(): Artwork {
  const rng = new Rng('colorcalm:scene:hills');
  const b = new ArtBuilder();
  sky(b, 4, 60, [6, 5, 7, 6]);
  b.add('sun', circlePath(76, 18, 8), 7);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const tip = polar(76, 18, 15, a);
    b.add(`ray${i}`, polygonPath([polar(76, 18, 10, a - 0.16), tip, polar(76, 18, 10, a + 0.16)]), 7);
  }
  cloud(b, 'cloudA', 22, 14, 1.1, 6);
  cloud(b, 'cloudB', 48, 24, 0.8, 6);
  cloud(b, 'cloudC', 30, 38, 0.7, 6);
  const hills: [number, number, number, number, number][] = [
    [-5, 60, 62, 44, 3],
    [35, 105, 60, 42, 2],
    [-5, 70, 75, 58, 4],
    [30, 105, 80, 64, 3],
    [-5, 105, 92, 80, 4],
  ];
  hills.forEach(([x0, x1, base, top, c], i) => b.add(`hill${i}`, hillPath(x0, x1, base, top), c));
  for (let i = 0; i < 6; i++) {
    const x = 10 + i * 15 + rng.next() * 6;
    const y = 72 + rng.next() * 8;
    b.add(`trunk${i}`, rectPath(x - 0.8, y, 1.6, 6), 0);
    b.add(`crown${i}`, circlePath(x, y - 2, 3.6 + rng.next()), 1 + (i % 2));
  }
  for (let i = 0; i < 6; i++) b.add(`flower${i}`, circlePath(8 + i * 16 + rng.next() * 5, 94 + rng.next() * 3, 1.2), 5 + (i % 3));
  return { id: 'rolling-hills', name: 'Rolling Hills', category: 'nature', regions: b.regions };
}

function pineForest(): Artwork {
  const rng = new Rng('colorcalm:scene:pines');
  const b = new ArtBuilder();
  sky(b, 3, 70, [5, 6, 7]);
  b.add('sun', circlePath(22, 20, 7), 7);
  const peaks: [number, number, number][] = [
    [8, 28, 40],
    [55, 22, 46],
    [88, 32, 36],
  ];
  peaks.forEach(([x, top, half], i) => {
    b.add(`mount${i}`, polygonPath([[x - half, 70], [x, top], [x + half, 70]]), 2 + (i % 2));
    const sh = (70 - top) * 0.25;
    const sw = (half * sh) / (70 - top);
    b.add(`snow${i}`, polygonPath([[x - sw, top + sh], [x, top], [x + sw, top + sh]]), 6);
  });
  b.add('ground0', rectPath(0, 70, 100, 15), 3);
  b.add('ground1', rectPath(0, 85, 100, 15), 2);
  for (let i = 0; i < 8; i++) {
    const x = 7 + i * 12 + rng.next() * 4;
    const baseY = 80 + (i % 2) * 10 + rng.next() * 4;
    const h = 20 + rng.next() * 6;
    b.add(`pine${i}trunk`, rectPath(x - 1, baseY - 2, 2, 5), 0);
    for (let t = 0; t < 3; t++) {
      const w = 6 - t * 1.4;
      const y = baseY - 2 - t * (h / 4);
      b.add(`pine${i}t${t}`, polygonPath([[x - w, y], [x, y - h / 2.4], [x + w, y]]), 1 + ((i + t) % 2));
    }
  }
  return { id: 'pine-forest', name: 'Pine Forest', category: 'nature', regions: b.regions };
}

function calmWaves(): Artwork {
  const b = new ArtBuilder();
  sky(b, 3, 46, [6, 5, 7]);
  b.add('sun', circlePath(70, 40, 9), 7);
  cloud(b, 'cloudA', 20, 14, 1, 6);
  cloud(b, 'cloudB', 58, 10, 0.8, 6);
  for (let i = 0; i < 9; i++) {
    const y0 = 45 + i * 6;
    b.add(`wave${i}`, waveBandPath(y0, 100, 0.8 + i * 0.12, 3 + (i % 3), i % 2), 1 + (i % 4));
  }
  b.add('hull', polygonPath([[22, 58], [42, 58], [38, 63], [26, 63]]), 0);
  b.add('sail0', polygonPath([[32, 57], [32, 38], [41, 57]]), 6);
  b.add('sail1', polygonPath([[31, 57], [31, 42], [24, 57]]), 7);
  for (let i = 0; i < 3; i++) {
    const x = 44 + i * 9,
      y = 18 + (i % 2) * 6;
    b.add(`gull${i}`, `M${n(x)} ${n(y)} Q${n(x + 2)} ${n(y - 2)} ${n(x + 4)} ${n(y)} Q${n(x + 6)} ${n(y - 2)} ${n(x + 8)} ${n(y)} Q${n(x + 6)} ${n(y - 1)} ${n(x + 4)} ${n(y + 0.8)} Q${n(x + 2)} ${n(y - 1)} ${n(x)} ${n(y)} Z`, 0);
  }
  return { id: 'calm-waves', name: 'Calm Waves', category: 'sea', regions: b.regions };
}

function coralReef(): Artwork {
  const rng = new Rng('colorcalm:scene:reef');
  const b = new ArtBuilder();
  for (let i = 0; i < 5; i++) b.add(`water${i}`, rectPath(0, i * 16, 100, 16.01), 5 - i);
  b.add('sand0', hillPath(-5, 60, 90, 78), 7);
  b.add('sand1', hillPath(40, 105, 92, 80), 6);
  for (let i = 0; i < 5; i++) {
    const x = 8 + i * 21 + rng.next() * 4;
    const d = `M${n(x - 1.5)} 100 Q${n(x - 5)} 85 ${n(x - 1)} 72 Q${n(x + 3)} 62 ${n(x)} 55 Q${n(x + 5)} 64 ${n(x + 2)} 74 Q${n(x - 1)} 86 ${n(x + 1.5)} 100 Z`;
    b.add(`weed${i}`, d, 2 + (i % 2));
  }
  for (let i = 0; i < 4; i++) {
    const x = 15 + i * 24 + rng.next() * 4;
    const y = 82 + rng.next() * 4;
    b.add(`coral${i}a`, circlePath(x, y, 4), 4 + (i % 3));
    b.add(`coral${i}b`, circlePath(x - 4, y - 4, 2.8), 4 + ((i + 1) % 3));
    b.add(`coral${i}c`, circlePath(x + 4, y - 5, 2.6), 4 + ((i + 2) % 3));
    b.add(`coral${i}d`, circlePath(x, y - 8, 2.2), 4 + (i % 3));
  }
  for (let i = 0; i < 6; i++) {
    const x = 12 + (i % 3) * 30 + rng.next() * 8;
    const y = 18 + Math.floor(i / 3) * 26 + rng.next() * 8;
    const l = 7 + rng.next() * 3,
      h = 3 + rng.next();
    const dir = i % 2 === 0 ? 1 : -1;
    b.add(`fish${i}`, `M${n(x - l / 2)} ${n(y)} Q${n(x)} ${n(y - h * 1.6)} ${n(x + l / 2)} ${n(y)} Q${n(x)} ${n(y + h * 1.6)} ${n(x - l / 2)} ${n(y)} Z`, 6 + (i % 2));
    const tx = x - (dir * l) / 2;
    b.add(`fish${i}tail`, polygonPath([[tx, y], [tx - dir * 3.5, y - 2.5], [tx - dir * 3.5, y + 2.5]]), 4 + (i % 3));
    b.add(`fish${i}eye`, circlePath(x + (dir * l) / 4, y - 0.6, 0.7), 0);
  }
  for (let i = 0; i < 8; i++) b.add(`bubble${i}`, circlePath(5 + rng.next() * 90, 6 + rng.next() * 60, 0.8 + rng.next() * 1.4), 6);
  return { id: 'coral-reef', name: 'Coral Reef', category: 'sea', regions: b.regions };
}

function starryNight(): Artwork {
  const rng = new Rng('colorcalm:scene:stars');
  const b = new ArtBuilder();
  sky(b, 5, 75, [0, 1, 1, 2, 3]);
  b.add('moon', circlePath(78, 20, 9), 7);
  for (let i = 0; i < 3; i++) b.add(`crater${i}`, circlePath(74 + i * 4, 17 + (i % 2) * 5, 1.2 + (i % 2) * 0.6), 6);
  for (let i = 0; i < 20; i++) {
    const x = 4 + rng.next() * 62 + (i % 2) * 30;
    const y = 4 + rng.next() * 52;
    b.add(`star${i}`, starPath(Math.min(96, x), y, 1.2 + rng.next() * 1.6), 6 + (i % 2));
  }
  b.add('hill0', hillPath(-5, 65, 82, 62), 2);
  b.add('hill1', hillPath(35, 105, 84, 66), 1);
  b.add('hill2', hillPath(-5, 105, 96, 84), 0);
  for (let i = 0; i < 3; i++) {
    const x = 18 + i * 26,
      y = 82 + (i % 2) * 2;
    b.add(`house${i}`, rectPath(x, y - 8, 10, 8), 3);
    b.add(`roof${i}`, polygonPath([[x - 1.5, y - 8], [x + 5, y - 14], [x + 11.5, y - 8]]), 4);
    b.add(`window${i}`, rectPath(x + 3.5, y - 6, 3, 3), 7);
  }
  return { id: 'starry-night', name: 'Starry Night', category: 'night', regions: b.regions };
}

function lanternLake(): Artwork {
  const rng = new Rng('colorcalm:scene:lanterns');
  const b = new ArtBuilder();
  sky(b, 4, 56, [0, 1, 2, 3]);
  b.add('moon', circlePath(18, 16, 7), 7);
  for (let i = 0; i < 8; i++) b.add(`star${i}`, starPath(30 + rng.next() * 66, 4 + rng.next() * 30, 1 + rng.next()), 6);
  b.add('mount0', polygonPath([[-5, 56], [22, 38], [50, 56]]), 1);
  b.add('mount1', polygonPath([[38, 56], [72, 34], [105, 56]]), 2);
  for (let i = 0; i < 6; i++) b.add(`lake${i}`, waveBandPath(55 + i * 7.5, 100, 0.5 + i * 0.1, 3 + (i % 2), i % 2), 1 + (i % 3));
  for (let i = 0; i < 7; i++) {
    const x = 10 + i * 13 + rng.next() * 3;
    const y = 18 + rng.next() * 26;
    b.add(`lantern${i}`, ellipsePath(x, y, 2.6, 3.4), 7);
    b.add(`lantern${i}cap`, rectPath(x - 1.4, y - 4.6, 2.8, 1.4), 5);
    b.add(`glow${i}`, ellipsePath(x, 62 + i * 5, 2, 0.8), 6);
  }
  return { id: 'lantern-lake', name: 'Lantern Lake', category: 'night', regions: b.regions };
}

// ---------------------------------------------------------------- catalogue

function authoredMandala(id: string, name: string, symmetry: number, rings: number): Artwork {
  return buildMandala(id, name, new Rng(`colorcalm:authored:${id}`), { symmetry, rings });
}

/** Every authored artwork, in album order. */
export const ARTWORKS: readonly Artwork[] = [
  authoredMandala('lotus-wheel', 'Lotus Wheel', 8, 4),
  authoredMandala('sun-rose', 'Sun Rose', 12, 5),
  authoredMandala('star-bloom', 'Star Bloom', 6, 5),
  authoredMandala('tide-mandala', 'Tide Mandala', 10, 4),
  rollingHills(),
  pineForest(),
  calmWaves(),
  coralReef(),
  starryNight(),
  lanternLake(),
];

export const ARTWORKS_BY_ID = dict(ARTWORKS.map((a) => [a.id, a]));

/** Album catalogue: discovery ids are the authored artwork ids. */
export const COLORCALM_CATALOGUE: readonly { id: string; name: string; category: ArtCategory }[] = ARTWORKS.map(({ id, name, category }) => ({ id, name, category }));

const generatedCache = new Map<string, Artwork>();

/** Resolves an authored id or a generated `mandala:<seed>` id. */
export function artworkById(id: unknown): Artwork | undefined {
  if (typeof id !== 'string') return undefined;
  const authored = hasOwn(ARTWORKS_BY_ID, id) ? ARTWORKS_BY_ID[id] : undefined;
  if (authored) return authored;
  if (!id.startsWith(MANDALA_PREFIX)) return undefined;
  const seed = id.slice(MANDALA_PREFIX.length);
  if (!isMandalaSeed(seed)) return undefined;
  let art = generatedCache.get(id);
  if (!art) {
    art = generateMandala(seed);
    if (generatedCache.size >= 32) generatedCache.delete(generatedCache.keys().next().value!);
    generatedCache.set(id, art);
  }
  return art;
}

interface ArtIndex {
  regions: Readonly<Record<string, Region>>;
  groups: Readonly<Record<string, string[]>>;
}
const indexCache = new WeakMap<Artwork, ArtIndex>();
function indexOf(art: Artwork): ArtIndex {
  let ix = indexCache.get(art);
  if (!ix) {
    const groups = new Map<string, string[]>();
    for (const r of art.regions) if (r.group !== undefined) groups.set(r.group, [...(groups.get(r.group) ?? []), r.id]);
    ix = { regions: dict(art.regions.map((r) => [r.id, r])), groups: dict([...groups]) };
    indexCache.set(art, ix);
  }
  return ix;
}

// ---------------------------------------------------------------- colours

/** Accepts a palette index valid for `paletteSize`, or a hex colour (normalised to lower case). */
export function parseFillColor(c: unknown, paletteSize = MAX_PALETTE_COLORS): FillColor | null {
  if (typeof c === 'number') return Number.isInteger(c) && c >= 0 && c < paletteSize ? c : null;
  if (typeof c === 'string' && HEX.test(c)) return c.toLowerCase();
  return null;
}

/** The hex a fill shows in a palette. Indices wrap if a smaller palette is chosen. */
export function resolveFillColor(c: FillColor, palette: Palette): string {
  return typeof c === 'number' ? palette.colors[c % palette.colors.length]! : c;
}

/** Keeps only known region ids with valid colours. Never trusts prototype keys. */
export function sanitizeFills(art: Artwork, raw: unknown): Map<string, FillColor> {
  const out = new Map<string, FillColor>();
  if (!isRecord(raw)) return out;
  const { regions } = indexOf(art);
  for (const key of Object.keys(raw).slice(0, MAX_REGIONS * 4)) {
    if (!hasOwn(regions, key)) continue;
    const c = parseFillColor(raw[key]);
    if (c !== null) out.set(key, c);
  }
  return out;
}

function fillsToRecord(fills: Map<string, FillColor>): Record<string, FillColor> {
  const out: Record<string, FillColor> = {};
  for (const [k, v] of fills) out[k] = v;
  return out;
}

// ---------------------------------------------------------------- session

export type ColorCalmEvent =
  | { type: 'fill'; regionIds: string[]; color: FillColor | null; gentle: boolean }
  | { type: 'clear'; regionIds: string[] }
  /** `first`: this artwork was never completed before (pay rewards only then). */
  | { type: 'completed'; artworkId: string; first: boolean; catalogued: boolean }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'open'; artworkId: string }
  | { type: 'palette'; paletteId: string }
  | { type: 'unlockPalette'; paletteId: string; cost: number }
  | { type: 'invalid'; reason: string };

export type ColorCalmHint = { kind: 'region'; regionId: string; color: number } | { kind: 'complete' };

export interface ColorCalmSave {
  artwork: string;
  palette: string;
  /** regionId -> palette index or hex. Only filled regions are stored. */
  fills: Record<string, FillColor>;
  mirror: boolean;
  /** Authored artwork ids completed at least once (discoveries). */
  completed: string[];
  /** Generated mandala ids completed (most recent last, capped). */
  mandalas: string[];
  mandalasCompleted: number;
  unlocked: string[];
}

const invalid = (reason: string): ColorCalmEvent[] => [{ type: 'invalid', reason }];

export class ColorCalmGame {
  private art: Artwork;
  private fills = new Map<string, FillColor>();
  private history = new History<string>(HISTORY_LIMIT);
  private paletteId = DEFAULT_PALETTE;
  private unlockedSet = new Set<string>();
  private completedSet = new Set<string>();
  private mandalaList: string[] = [];
  /** Total generated mandalas completed (for stats; not used for rewards). */
  mandalasCompleted = 0;
  /** Mirror mode: filling a mandala region fills all its rotational siblings. */
  mirror = false;

  constructor(artworkId: string = ARTWORKS[0]!.id) {
    this.art = artworkById(artworkId) ?? ARTWORKS[0]!;
    for (const p of PALETTES) if (p.cost === 0) this.unlockedSet.add(p.id);
  }

  static fromSave(data: unknown): ColorCalmGame {
    const s = isRecord(data) ? data : {};
    const g = new ColorCalmGame(typeof s.artwork === 'string' ? s.artwork : undefined);
    const strings = (v: unknown, cap: number): string[] => (Array.isArray(v) ? v.slice(0, cap).filter((x): x is string => typeof x === 'string') : []);
    for (const id of strings(s.unlocked, PALETTES.length * 4)) if (hasOwn(PALETTES_BY_ID, id)) g.unlockedSet.add(id);
    if (typeof s.palette === 'string' && g.unlockedSet.has(s.palette)) g.paletteId = s.palette;
    g.fills = sanitizeFills(g.art, s.fills);
    g.mirror = s.mirror === true;
    for (const id of strings(s.completed, ARTWORKS.length * 4)) if (hasOwn(ARTWORKS_BY_ID, id)) g.completedSet.add(id);
    const seen = new Set<string>();
    g.mandalaList = strings(s.mandalas, MAX_REMEMBERED_MANDALAS * 2)
      .filter((id) => id.startsWith(MANDALA_PREFIX) && isMandalaSeed(id.slice(MANDALA_PREFIX.length)) && !seen.has(id) && !!seen.add(id))
      .slice(-MAX_REMEMBERED_MANDALAS);
    const mc = s.mandalasCompleted;
    g.mandalasCompleted = isFiniteNumber(mc) ? Math.max(g.mandalaList.length, Math.min(1e9, Math.floor(mc))) : g.mandalaList.length;
    return g;
  }

  toSave(): ColorCalmSave {
    return {
      artwork: this.art.id,
      palette: this.paletteId,
      fills: fillsToRecord(this.fills),
      mirror: this.mirror,
      completed: this.discoveries.slice(),
      mandalas: this.mandalaList.slice(),
      mandalasCompleted: this.mandalasCompleted,
      unlocked: PALETTES.filter((p) => this.unlockedSet.has(p.id)).map((p) => p.id),
    };
  }

  // ---- state -------------------------------------------------------------

  get artwork(): Artwork {
    return this.art;
  }

  get palette(): Palette {
    return PALETTES_BY_ID[this.paletteId]!;
  }

  get filledCount(): number {
    return this.fills.size;
  }

  /** Filled / total, 0..1. */
  get progress(): number {
    return this.art.regions.length === 0 ? 1 : this.fills.size / this.art.regions.length;
  }

  get complete(): boolean {
    return this.fills.size === this.art.regions.length;
  }

  /** Alias of `complete` for the shared puzzle interface. */
  get solved(): boolean {
    return this.complete;
  }

  /** Authored artwork ids completed at least once, in album order. */
  get discoveries(): string[] {
    return ARTWORKS.filter((a) => this.completedSet.has(a.id)).map((a) => a.id);
  }

  isUnlocked(paletteId: string): boolean {
    return this.unlockedSet.has(paletteId);
  }

  fillOf(regionId: string): FillColor | undefined {
    return this.fills.get(regionId);
  }

  /** Hex shown for a region in the current palette, or null when unfilled. */
  colorOf(regionId: string): string | null {
    const c = this.fills.get(regionId);
    return c === undefined ? null : resolveFillColor(c, this.palette);
  }

  /** Compact copy of the current fills (regionId -> colour). */
  fillsRecord(): Record<string, FillColor> {
    return fillsToRecord(this.fills);
  }

  /** Region ids a tap on `regionId` affects (its group in mirror mode). */
  targetsFor(regionId: string): string[] {
    const { regions, groups } = indexOf(this.art);
    if (!hasOwn(regions, regionId)) return [];
    const r = regions[regionId]!;
    if (this.mirror && r.group !== undefined && hasOwn(groups, r.group)) return groups[r.group]!.slice();
    return [regionId];
  }

  // ---- actions -----------------------------------------------------------

  private remember(): void {
    this.history.push(JSON.stringify([...this.fills]));
  }

  private restore(json: string): void {
    this.fills = new Map(JSON.parse(json) as [string, FillColor][]);
  }

  /** Call after a change made by the player; emits `completed` on the transition only. */
  private afterChange(wasComplete: boolean, events: ColorCalmEvent[]): ColorCalmEvent[] {
    if (wasComplete || !this.complete) return events;
    const id = this.art.id;
    const catalogued = hasOwn(ARTWORKS_BY_ID, id);
    let first: boolean;
    if (catalogued) {
      first = !this.completedSet.has(id);
      this.completedSet.add(id);
    } else {
      first = !this.mandalaList.includes(id);
      if (first) {
        this.mandalaList.push(id);
        if (this.mandalaList.length > MAX_REMEMBERED_MANDALAS) this.mandalaList.shift();
        this.mandalasCompleted++;
      }
    }
    events.push({ type: 'completed', artworkId: id, first, catalogued });
    return events;
  }

  private paint(ids: string[], color: FillColor): ColorCalmEvent[] {
    const changed = ids.filter((id) => this.fills.get(id) !== color);
    if (changed.length === 0) return [];
    const was = this.complete;
    this.remember();
    for (const id of changed) this.fills.set(id, color);
    return this.afterChange(was, [{ type: 'fill', regionIds: changed, color, gentle: false }]);
  }

  /** Fill one region (and its siblings in mirror mode) with a palette index or a hex colour. */
  fill(regionId: string, color: FillColor): ColorCalmEvent[] {
    const targets = this.targetsFor(regionId);
    if (targets.length === 0) return invalid('unknown region');
    const c = parseFillColor(color, this.palette.colors.length);
    if (c === null) return invalid('bad colour');
    return this.paint(targets, c);
  }

  /** A brush sweep: fills every listed region as one undo step. Unknown ids are skipped. */
  fillMany(regionIds: readonly string[], color: FillColor): ColorCalmEvent[] {
    const c = parseFillColor(color, this.palette.colors.length);
    if (c === null) return invalid('bad colour');
    if (!Array.isArray(regionIds)) return invalid('no regions');
    const set = new Set<string>();
    for (const id of regionIds.slice(0, MAX_REGIONS * 4)) for (const t of this.targetsFor(id)) set.add(t);
    if (set.size === 0) return invalid('unknown region');
    return this.paint([...set], c);
  }

  /** Clears a region (and its siblings in mirror mode). */
  clear(regionId: string): ColorCalmEvent[] {
    const targets = this.targetsFor(regionId);
    if (targets.length === 0) return invalid('unknown region');
    const filled = targets.filter((id) => this.fills.has(id));
    if (filled.length === 0) return [];
    this.remember();
    for (const id of filled) this.fills.delete(id);
    return [{ type: 'clear', regionIds: filled }];
  }

  /** Gentle mode: fills every *unfilled* region with its suggested colour, one undo step. */
  autoFillSuggested(): ColorCalmEvent[] {
    const empty = this.art.regions.filter((r) => !this.fills.has(r.id));
    if (empty.length === 0) return [];
    const was = this.complete;
    this.remember();
    for (const r of empty) this.fills.set(r.id, r.suggested);
    return this.afterChange(was, [{ type: 'fill', regionIds: empty.map((r) => r.id), color: null, gentle: true }]);
  }

  /** Clears the whole artwork. Undoable. */
  restart(): ColorCalmEvent[] {
    if (this.fills.size === 0) return [];
    this.remember();
    const ids = [...this.fills.keys()];
    this.fills.clear();
    return [{ type: 'clear', regionIds: ids }];
  }

  /** Undo never emits `completed` (no reward events from history). */
  undo(): ColorCalmEvent[] {
    const prev = this.history.undo(JSON.stringify([...this.fills]));
    if (prev === undefined) return [];
    this.restore(prev);
    return [{ type: 'undo' }];
  }

  /** Redo never emits `completed` either, even if it restores a finished piece. */
  redo(): ColorCalmEvent[] {
    const next = this.history.redo(JSON.stringify([...this.fills]));
    if (next === undefined) return [];
    this.restore(next);
    return [{ type: 'redo' }];
  }

  canUndo(): boolean {
    return this.history.canUndo();
  }
  canRedo(): boolean {
    return this.history.canRedo();
  }

  /** The first unfilled region in paint order with its suggested colour. Stable, never ping-pongs. */
  hint(): ColorCalmHint {
    const r = this.art.regions.find((x) => !this.fills.has(x.id));
    return r ? { kind: 'region', regionId: r.id, color: r.suggested } : { kind: 'complete' };
  }

  /**
   * Open an artwork (authored id or `mandala:<seed>`), optionally with fills
   * from a gallery piece to keep re-colouring it. Clears undo history.
   */
  open(artworkId: string, fills?: unknown, paletteId?: string): ColorCalmEvent[] {
    const art = artworkById(artworkId);
    if (!art) return invalid('unknown artwork');
    this.art = art;
    this.fills = sanitizeFills(art, fills);
    this.history.clear();
    if (typeof paletteId === 'string' && this.unlockedSet.has(paletteId)) this.paletteId = paletteId;
    return [{ type: 'open', artworkId: art.id }];
  }

  /** Switch palette (must be unlocked). Fills by index recolour instantly; hex fills stay. */
  setPalette(paletteId: string): ColorCalmEvent[] {
    if (!hasOwn(PALETTES_BY_ID, paletteId)) return invalid('unknown palette');
    if (!this.unlockedSet.has(paletteId)) return invalid('palette locked');
    if (paletteId === this.paletteId) return [];
    this.paletteId = paletteId;
    return [{ type: 'palette', paletteId }];
  }

  /** The caller checks and deducts `cost` petals (see Wallet) before calling this. */
  unlockPalette(paletteId: string): ColorCalmEvent[] {
    if (!hasOwn(PALETTES_BY_ID, paletteId)) return invalid('unknown palette');
    if (this.unlockedSet.has(paletteId)) return invalid('already unlocked');
    this.unlockedSet.add(paletteId);
    return [{ type: 'unlockPalette', paletteId, cost: PALETTES_BY_ID[paletteId]!.cost }];
  }

  setMirror(on: boolean): void {
    this.mirror = on === true;
  }
}

// ---------------------------------------------------------------- gallery

export interface ColorPiece {
  id: string;
  artworkId: string;
  palette: string;
  fills: Record<string, FillColor>;
  savedAt: number;
}

function sanitizePiece(raw: unknown): ColorPiece | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 64) return null;
  const art = artworkById(raw.artworkId);
  if (!art) return null;
  const palette = typeof raw.palette === 'string' && hasOwn(PALETTES_BY_ID, raw.palette) ? raw.palette : DEFAULT_PALETTE;
  const savedAt = isFiniteNumber(raw.savedAt) ? raw.savedAt : 0;
  return { id: raw.id, artworkId: art.id, palette, fills: fillsToRecord(sanitizeFills(art, raw.fills)), savedAt };
}

/** Finished (or in-progress) pieces, newest first, capped at COLOR_GALLERY_MAX. */
export class ColorGallery {
  items: ColorPiece[] = [];

  constructor(items: unknown = []) {
    const seen = new Set<string>();
    for (const raw of Array.isArray(items) ? items.slice(0, COLOR_GALLERY_MAX * 4) : []) {
      const p = sanitizePiece(raw);
      if (!p || seen.has(p.id)) continue;
      seen.add(p.id);
      this.items.push(p);
      if (this.items.length >= COLOR_GALLERY_MAX) break;
    }
  }

  static fromSave(data: unknown): ColorGallery {
    return new ColorGallery(data);
  }

  toSave(): ColorPiece[] {
    return this.items.map((p) => ({ ...p, fills: { ...p.fills } }));
  }

  save(artworkId: string, fills: unknown, palette: string, now: number): { ok: boolean; id?: string; reason?: string } {
    if (this.items.length >= COLOR_GALLERY_MAX) return { ok: false, reason: 'gallery full' };
    const p = sanitizePiece({ id: makeId('piece', isFiniteNumber(now) ? now : 0), artworkId, fills, palette, savedAt: now });
    if (!p) return { ok: false, reason: 'unknown artwork' };
    this.items.unshift(p);
    return { ok: true, id: p.id };
  }

  /** Save a re-coloured version over an existing piece. */
  overwrite(id: string, fills: unknown, palette: string, now: number): boolean {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return false;
    const old = this.items[i]!;
    const p = sanitizePiece({ id, artworkId: old.artworkId, fills, palette, savedAt: now });
    if (!p) return false;
    this.items[i] = p;
    return true;
  }

  delete(id: string): boolean {
    const before = this.items.length;
    this.items = this.items.filter((x) => x.id !== id);
    return this.items.length !== before;
  }

  get(id: string): ColorPiece | undefined {
    return this.items.find((x) => x.id === id);
  }
}
