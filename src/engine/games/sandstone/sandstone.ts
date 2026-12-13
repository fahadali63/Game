/**
 * Sand & Stone: a zen garden sandbox. Rake patterns, place stones and plants,
 * smooth the sand, save favourite gardens to a gallery. Nothing to win.
 *
 * Coordinates are normalised: x in [0, 1] across the width, y in [0, aspect]
 * down the height, where aspect = height / width of the sand tray. The
 * frontend scales them to pixels, so a garden looks the same on any phone.
 */
import { History } from '../../core/undo';
import { hasOwn, makeId } from '../../core/util';

export type RakeTool = 'rake3' | 'rake5' | 'comb' | 'finger' | 'smooth';

export const RAKE_TOOLS: Record<RakeTool, { name: string; tines: number; width: number }> = {
  rake3: { name: 'Three-tine rake', tines: 3, width: 0.06 },
  rake5: { name: 'Wide rake', tines: 5, width: 0.1 },
  comb: { name: 'Fine comb', tines: 9, width: 0.08 },
  finger: { name: 'Fingertip', tines: 1, width: 0.018 },
  smooth: { name: 'Smoothing board', tines: 0, width: 0.14 },
};

export type ObjectKind = 'stone-round' | 'stone-flat' | 'stone-tall' | 'pebbles' | 'moss' | 'bonsai' | 'lantern' | 'bridge' | 'shell';

export const OBJECT_KINDS: Record<ObjectKind, { name: string; radius: number; cost: number }> = {
  'stone-round': { name: 'River stone', radius: 0.05, cost: 0 },
  'stone-flat': { name: 'Flat stone', radius: 0.06, cost: 0 },
  'stone-tall': { name: 'Standing stone', radius: 0.045, cost: 0 },
  pebbles: { name: 'Pebbles', radius: 0.035, cost: 0 },
  moss: { name: 'Moss mound', radius: 0.055, cost: 25 },
  shell: { name: 'Sea shell', radius: 0.03, cost: 25 },
  bonsai: { name: 'Bonsai', radius: 0.065, cost: 120 },
  lantern: { name: 'Stone lantern', radius: 0.05, cost: 160 },
  bridge: { name: 'Little bridge', radius: 0.09, cost: 250 },
};

export type SandTheme = 'white' | 'warm' | 'dusk' | 'moon';
export const SAND_THEMES: SandTheme[] = ['white', 'warm', 'dusk', 'moon'];

export interface SandObject {
  id: string;
  kind: ObjectKind;
  x: number;
  y: number;
  /** Multiplier on the kind's base radius, 0.6 .. 1.6. */
  scale: number;
  /** Radians. */
  rotation: number;
}

export interface Stroke {
  id: string;
  tool: RakeTool;
  /** Flat list [x0, y0, x1, y1, ...], rounded to 4 decimals to keep saves small. */
  points: number[];
}

export interface SandGarden {
  aspect: number;
  theme: SandTheme;
  objects: SandObject[];
  strokes: Stroke[];
}

export interface SavedGarden extends SandGarden {
  id: string;
  name: string;
  savedAt: number;
}

export const MAX_STROKES = 400;
export const MAX_POINTS_PER_STROKE = 600;
export const MAX_OBJECTS = 40;
export const MAX_GALLERY = 24;
const MIN_POINT_DIST = 0.004;

export type SandEvent =
  | { type: 'strokeStart'; tool: RakeTool }
  | { type: 'strokeMove'; tool: RakeTool; speed: number }
  | { type: 'strokeEnd'; tool: RakeTool }
  | { type: 'place'; kind: ObjectKind }
  | { type: 'move'; id: string }
  | { type: 'remove'; id: string }
  | { type: 'blocked' }
  | { type: 'clear' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'saved'; id: string }
  | { type: 'loaded'; id: string };

const round4 = (v: number) => Math.round(v * 10000) / 10000;

export function emptyGarden(aspect = 1.6, theme: SandTheme = 'white'): SandGarden {
  return { aspect: sanitizeAspect(aspect), theme, objects: [], strokes: [] };
}

function sanitizeAspect(a: number): number {
  return Number.isFinite(a) ? Math.min(3, Math.max(0.5, a)) : 1.6;
}

/** Ramer-Douglas-Peucker simplification on a flat point list. */
export function simplify(points: number[], epsilon = 0.0015): number[] {
  const n = points.length / 2;
  if (n <= 2) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const ax = points[s * 2]!,
      ay = points[s * 2 + 1]!,
      bx = points[e * 2]!,
      by = points[e * 2 + 1]!;
    const dx = bx - ax,
      dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-9;
    let maxD = -1,
      idx = -1;
    for (let i = s + 1; i < e; i++) {
      const px = points[i * 2]!,
        py = points[i * 2 + 1]!;
      const d = Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > epsilon && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 2]!, points[i * 2 + 1]!);
  return out;
}

export class SandStoneGame {
  private g: SandGarden;
  private history = new History<string>(100);
  private active: Stroke | null = null;
  private lastPointAt = 0;

  constructor(garden: SandGarden = emptyGarden()) {
    this.g = sanitizeGarden(garden);
  }

  get garden(): Readonly<SandGarden> {
    return this.g;
  }

  /** Stroke being drawn right now (render it on top). */
  get activeStroke(): Readonly<Stroke> | null {
    return this.active;
  }

  toSave(): SandGarden {
    return JSON.parse(JSON.stringify(this.g)) as SandGarden;
  }

  private remember(): void {
    this.history.push(JSON.stringify(this.g));
  }

  private inBounds(x: number, y: number): boolean {
    return x >= 0 && x <= 1 && y >= 0 && y <= this.g.aspect;
  }

  setTheme(theme: SandTheme): void {
    if (!SAND_THEMES.includes(theme) || theme === this.g.theme) return;
    this.remember();
    this.g.theme = theme;
  }

  // ---- raking -----------------------------------------------------------

  beginStroke(tool: RakeTool, x: number, y: number, t = 0): SandEvent[] {
    if (!hasOwn(RAKE_TOOLS, tool)) return [];
    this.active = { id: makeId('stroke'), tool, points: [round4(clampX(x)), round4(clampY(y, this.g.aspect))] };
    this.lastPointAt = t;
    return [{ type: 'strokeStart', tool }];
  }

  /** Feed pointer positions; `t` (ms) lets the frontend modulate rake sound by speed. */
  extendStroke(x: number, y: number, t = 0): SandEvent[] {
    const s = this.active;
    if (!s) return [];
    if (s.points.length / 2 >= MAX_POINTS_PER_STROKE) return [];
    const px = s.points[s.points.length - 2]!,
      py = s.points[s.points.length - 1]!;
    const nx = round4(clampX(x)),
      ny = round4(clampY(y, this.g.aspect));
    const d = Math.hypot(nx - px, ny - py);
    if (d < MIN_POINT_DIST) return [];
    s.points.push(nx, ny);
    const dt = Math.max(1, t - this.lastPointAt);
    this.lastPointAt = t;
    return [{ type: 'strokeMove', tool: s.tool, speed: Math.min(1, (d / dt) * 400) }];
  }

  endStroke(): SandEvent[] {
    const s = this.active;
    this.active = null;
    if (!s) return [];
    if (s.points.length < 4) return [{ type: 'strokeEnd', tool: s.tool }];
    this.remember();
    s.points = simplify(s.points).map(round4);
    this.g.strokes.push(s);
    // The oldest marks fade back into the sand, keeping saves small.
    if (this.g.strokes.length > MAX_STROKES) this.g.strokes.splice(0, this.g.strokes.length - MAX_STROKES);
    return [{ type: 'strokeEnd', tool: s.tool }];
  }

  cancelStroke(): void {
    this.active = null;
  }

  // ---- objects ----------------------------------------------------------

  objectAt(x: number, y: number): SandObject | undefined {
    for (let i = this.g.objects.length - 1; i >= 0; i--) {
      const o = this.g.objects[i]!;
      if (Math.hypot(o.x - x, o.y - y) <= radiusOf(o)) return o;
    }
    return undefined;
  }

  private overlaps(x: number, y: number, r: number, ignore?: string): boolean {
    return this.g.objects.some((o) => o.id !== ignore && Math.hypot(o.x - x, o.y - y) < (radiusOf(o) + r) * 0.8);
  }

  place(kind: ObjectKind, x: number, y: number, scale = 1, rotation = 0): SandEvent[] {
    if (!hasOwn(OBJECT_KINDS, kind)) return [{ type: 'blocked' }];
    if (this.g.objects.length >= MAX_OBJECTS) return [{ type: 'blocked' }];
    const sc = Math.min(1.6, Math.max(0.6, Number.isFinite(scale) ? scale : 1));
    const r = OBJECT_KINDS[kind].radius * sc;
    if (!this.inBounds(x, y) || this.overlaps(x, y, r)) return [{ type: 'blocked' }];
    this.remember();
    this.g.objects.push({ id: makeId('obj'), kind, x: round4(x), y: round4(y), scale: sc, rotation: Number.isFinite(rotation) ? rotation : 0 });
    return [{ type: 'place', kind }];
  }

  move(id: string, x: number, y: number): SandEvent[] {
    const o = this.g.objects.find((v) => v.id === id);
    if (!o) return [];
    if (!this.inBounds(x, y) || this.overlaps(x, y, radiusOf(o), id)) return [{ type: 'blocked' }];
    this.remember();
    o.x = round4(x);
    o.y = round4(y);
    return [{ type: 'move', id }];
  }

  transform(id: string, scale: number, rotation: number): SandEvent[] {
    const o = this.g.objects.find((v) => v.id === id);
    if (!o) return [];
    this.remember();
    o.scale = Math.min(1.6, Math.max(0.6, Number.isFinite(scale) ? scale : o.scale));
    o.rotation = Number.isFinite(rotation) ? rotation : o.rotation;
    return [{ type: 'move', id }];
  }

  remove(id: string): SandEvent[] {
    const i = this.g.objects.findIndex((v) => v.id === id);
    if (i < 0) return [];
    this.remember();
    this.g.objects.splice(i, 1);
    return [{ type: 'remove', id }];
  }

  /** Smooth all sand (objects stay). Undoable. */
  clearSand(): SandEvent[] {
    if (this.g.strokes.length === 0) return [];
    this.remember();
    this.g.strokes = [];
    return [{ type: 'clear' }];
  }

  /** Clear everything. Undoable. */
  reset(): SandEvent[] {
    if (this.g.strokes.length === 0 && this.g.objects.length === 0) return [];
    this.remember();
    this.g = emptyGarden(this.g.aspect, this.g.theme);
    return [{ type: 'clear' }];
  }

  undo(): SandEvent[] {
    const prev = this.history.undo(JSON.stringify(this.g));
    if (prev === undefined) return [];
    this.g = JSON.parse(prev) as SandGarden;
    return [{ type: 'undo' }];
  }

  redo(): SandEvent[] {
    const next = this.history.redo(JSON.stringify(this.g));
    if (next === undefined) return [];
    this.g = JSON.parse(next) as SandGarden;
    return [{ type: 'redo' }];
  }

  canUndo(): boolean {
    return this.history.canUndo();
  }
  canRedo(): boolean {
    return this.history.canRedo();
  }

  load(garden: SandGarden): void {
    this.g = sanitizeGarden(garden);
    this.history.clear();
    this.active = null;
  }
}

function radiusOf(o: SandObject): number {
  return OBJECT_KINDS[o.kind].radius * o.scale;
}

function clampX(x: number): number {
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
}
function clampY(y: number, aspect: number): number {
  return Number.isFinite(y) ? Math.min(aspect, Math.max(0, y)) : 0;
}

export function sanitizeGarden(raw: unknown): SandGarden {
  const g = (raw ?? {}) as Partial<SandGarden>;
  const aspect = sanitizeAspect(Number(g.aspect));
  const theme = SAND_THEMES.includes(g.theme as SandTheme) ? (g.theme as SandTheme) : 'white';
  const objects = (Array.isArray(g.objects) ? g.objects : [])
    .filter((o): o is SandObject => !!o && hasOwn(OBJECT_KINDS, o.kind) && Number.isFinite(o.x) && Number.isFinite(o.y))
    .slice(0, MAX_OBJECTS)
    .map((o) => ({
      id: typeof o.id === 'string' ? o.id : makeId('obj'),
      kind: o.kind,
      x: clampX(o.x),
      y: clampY(o.y, aspect),
      scale: Number.isFinite(o.scale) ? Math.min(1.6, Math.max(0.6, o.scale)) : 1,
      rotation: Number.isFinite(o.rotation) ? o.rotation : 0,
    }));
  const strokes = (Array.isArray(g.strokes) ? g.strokes : [])
    .filter((s): s is Stroke => !!s && hasOwn(RAKE_TOOLS, s.tool) && Array.isArray(s.points) && s.points.length >= 4 && s.points.length % 2 === 0)
    .slice(-MAX_STROKES)
    .map((s) => ({
      id: typeof s.id === 'string' ? s.id : makeId('stroke'),
      tool: s.tool,
      points: s.points.slice(0, MAX_POINTS_PER_STROKE * 2).map((v, i) => round4(i % 2 === 0 ? clampX(v) : clampY(v, aspect))),
    }));
  return { aspect, theme, objects, strokes };
}

/** Gallery of saved gardens, newest first, capped at MAX_GALLERY. */
export class SandGallery {
  items: SavedGarden[];

  constructor(items: SavedGarden[] = []) {
    this.items = items
      .filter((i) => i && typeof i.id === 'string')
      .map((i) => ({ ...sanitizeGarden(i), id: i.id, name: String(i.name ?? 'Garden').slice(0, 40), savedAt: Number(i.savedAt) || 0 }))
      .slice(0, MAX_GALLERY);
  }

  save(garden: SandGarden, name: string, now: number): { ok: boolean; id?: string; reason?: string } {
    if (this.items.length >= MAX_GALLERY) return { ok: false, reason: 'gallery full' };
    const id = makeId('garden', now);
    this.items.unshift({ ...sanitizeGarden(garden), id, name: name.trim().slice(0, 40) || 'Untitled garden', savedAt: now });
    return { ok: true, id };
  }

  overwrite(id: string, garden: SandGarden, now: number): boolean {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return false;
    this.items[i] = { ...sanitizeGarden(garden), id, name: this.items[i]!.name, savedAt: now };
    return true;
  }

  rename(id: string, name: string): boolean {
    const it = this.items.find((x) => x.id === id);
    if (!it) return false;
    it.name = name.trim().slice(0, 40) || it.name;
    return true;
  }

  delete(id: string): boolean {
    const n = this.items.length;
    this.items = this.items.filter((x) => x.id !== id);
    return this.items.length !== n;
  }

  get(id: string): SavedGarden | undefined {
    return this.items.find((x) => x.id === id);
  }
}
