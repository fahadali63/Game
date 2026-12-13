import {
  MAX_GALLERY,
  MAX_OBJECTS,
  MAX_POINTS_PER_STROKE,
  MAX_STROKES,
  OBJECT_KINDS,
  SandGallery,
  SandStoneGame,
  emptyGarden,
  sanitizeGarden,
  simplify,
  type SandGarden,
} from '../src/engine/games/sandstone/sandstone';

function stroke(g: SandStoneGame, pts: [number, number][], tool: 'rake3' | 'smooth' = 'rake3') {
  g.beginStroke(tool, pts[0]![0], pts[0]![1]);
  pts.slice(1).forEach(([x, y], i) => g.extendStroke(x, y, (i + 1) * 16));
  return g.endStroke();
}

describe('simplify', () => {
  it('keeps endpoints and drops collinear points', () => {
    const pts = [0, 0, 0.1, 0, 0.2, 0, 0.3, 0, 0.4, 0];
    expect(simplify(pts)).toEqual([0, 0, 0.4, 0]);
  });
  it('keeps real corners', () => {
    const pts = [0, 0, 0.2, 0, 0.2, 0.2];
    expect(simplify(pts)).toEqual(pts);
  });
  it('<=2 points are returned as copy', () => {
    const p = [0.1, 0.1, 0.2, 0.2];
    const out = simplify(p);
    expect(out).toEqual(p);
    expect(out).not.toBe(p);
    expect(simplify([])).toEqual([]);
    expect(simplify([0.5, 0.5])).toEqual([0.5, 0.5]);
  });
  it('first and last points always survive on noisy curves; result is a subsequence', () => {
    const pts: number[] = [];
    for (let i = 0; i < 200; i++) pts.push(i / 200, 0.5 + Math.sin(i / 10) * 0.2 + (i % 2) * 0.0005);
    const out = simplify(pts);
    expect(out.slice(0, 2)).toEqual(pts.slice(0, 2));
    expect(out.slice(-2)).toEqual(pts.slice(-2));
    expect(out.length).toBeLessThan(pts.length);
    // subsequence check
    let j = 0;
    for (let i = 0; i < pts.length && j < out.length; i += 2) if (pts[i] === out[j] && pts[i + 1] === out[j + 1]) j += 2;
    expect(j).toBe(out.length);
  });
  it('identical points do not blow up', () => {
    expect(simplify([0.5, 0.5, 0.5, 0.5, 0.5, 0.5])).toEqual([0.5, 0.5, 0.5, 0.5]);
  });
});

describe('strokes', () => {
  it('records a stroke, filters tiny movements, simplifies, rounds to 4 decimals', () => {
    const g = new SandStoneGame();
    expect(g.beginStroke('rake3', 0.1, 0.1, 0)).toEqual([{ type: 'strokeStart', tool: 'rake3' }]);
    expect(g.extendStroke(0.1001, 0.1001, 10)).toEqual([]); // below min distance
    expect(g.activeStroke!.points).toHaveLength(2);
    const mv = g.extendStroke(0.2, 0.1, 10);
    expect(mv[0]).toMatchObject({ type: 'strokeMove', tool: 'rake3' });
    expect((mv[0] as { speed: number }).speed).toBeGreaterThan(0);
    expect((mv[0] as { speed: number }).speed).toBeLessThanOrEqual(1);
    g.extendStroke(0.30001234, 0.1, 20);
    expect(g.endStroke()).toEqual([{ type: 'strokeEnd', tool: 'rake3' }]);
    expect(g.garden.strokes).toHaveLength(1);
    expect(g.garden.strokes[0]!.points).toEqual([0.1, 0.1, 0.3, 0.1]); // collinear middle dropped
    expect(g.activeStroke).toBeNull();
  });

  it('a tap (single point) leaves no stroke and no undo step', () => {
    const g = new SandStoneGame();
    g.beginStroke('rake3', 0.5, 0.5);
    g.endStroke();
    expect(g.garden.strokes).toHaveLength(0);
    expect(g.canUndo()).toBe(false);
  });

  it('clamps coordinates into the tray and handles NaN', () => {
    const g = new SandStoneGame(emptyGarden(1.5));
    g.beginStroke('rake3', -5, 99);
    g.extendStroke(5, -5, 10);
    g.extendStroke(NaN, NaN, 20);
    g.endStroke();
    for (let i = 0; i < g.garden.strokes[0]!.points.length; i += 2) {
      const x = g.garden.strokes[0]!.points[i]!;
      const y = g.garden.strokes[0]!.points[i + 1]!;
      expect(x >= 0 && x <= 1).toBe(true);
      expect(y >= 0 && y <= 1.5).toBe(true);
    }
  });

  it('extend/end without begin are no-ops; unknown tool refused; cancelStroke discards', () => {
    const g = new SandStoneGame();
    expect(g.extendStroke(0.2, 0.2)).toEqual([]);
    expect(g.endStroke()).toEqual([]);
    expect(g.beginStroke('bogus' as never, 0, 0)).toEqual([]);
    g.beginStroke('rake3', 0.1, 0.1);
    g.extendStroke(0.5, 0.5);
    g.cancelStroke();
    expect(g.endStroke()).toEqual([]);
    expect(g.garden.strokes).toHaveLength(0);
  });

  it('caps points per stroke', () => {
    const g = new SandStoneGame(emptyGarden(3));
    g.beginStroke('rake3', 0, 0);
    let moved = 0;
    for (let i = 1; i < MAX_POINTS_PER_STROKE + 100; i++) {
      // zig-zag so no point is dropped by min-distance and none collinear
      const ev = g.extendStroke((i % 2) * 0.5, (i * 0.004) % 3, i);
      if (ev.length) moved++;
    }
    expect(g.activeStroke!.points.length / 2).toBeLessThanOrEqual(MAX_POINTS_PER_STROKE);
    expect(moved).toBeLessThanOrEqual(MAX_POINTS_PER_STROKE - 1);
  });

  it('MAX_STROKES cap drops the oldest strokes', () => {
    const g = new SandStoneGame();
    for (let i = 0; i < MAX_STROKES + 25; i++) {
      stroke(g, [[0.1, 0.1 + (i % 10) * 0.01], [0.5, 0.1 + (i % 10) * 0.01]]);
    }
    expect(g.garden.strokes).toHaveLength(MAX_STROKES);
    // newest kept: ids unique
    expect(new Set(g.garden.strokes.map((s) => s.id)).size).toBe(MAX_STROKES);
  });

  it('undo/redo of strokes', () => {
    const g = new SandStoneGame();
    stroke(g, [[0.1, 0.1], [0.5, 0.5]]);
    stroke(g, [[0.2, 0.1], [0.6, 0.5]]);
    expect(g.undo()).toEqual([{ type: 'undo' }]);
    expect(g.garden.strokes).toHaveLength(1);
    expect(g.canRedo()).toBe(true);
    expect(g.redo()).toEqual([{ type: 'redo' }]);
    expect(g.garden.strokes).toHaveLength(2);
    g.undo();
    g.undo();
    expect(g.undo()).toEqual([]);
    expect(g.garden.strokes).toHaveLength(0);
    stroke(g, [[0.1, 0.1], [0.5, 0.5]]);
    expect(g.canRedo()).toBe(false); // new action clears redo
    expect(g.redo()).toEqual([]);
  });

  it('clearSand removes strokes but keeps objects; reset removes everything; both undoable', () => {
    const g = new SandStoneGame();
    expect(g.clearSand()).toEqual([]);
    expect(g.reset()).toEqual([]);
    stroke(g, [[0.1, 0.1], [0.5, 0.5]]);
    g.place('stone-round', 0.5, 0.5);
    expect(g.clearSand()).toEqual([{ type: 'clear' }]);
    expect(g.garden.strokes).toHaveLength(0);
    expect(g.garden.objects).toHaveLength(1);
    g.undo();
    expect(g.garden.strokes).toHaveLength(1);
    expect(g.reset()).toEqual([{ type: 'clear' }]);
    expect(g.garden.objects).toHaveLength(0);
    expect(g.garden.aspect).toBe(1.6);
    g.undo();
    expect(g.garden.objects).toHaveLength(1);
    expect(g.garden.strokes).toHaveLength(1);
  });

  it('theme: valid change is undoable; invalid or same is ignored', () => {
    const g = new SandStoneGame();
    g.setTheme('bogus' as never);
    g.setTheme('white');
    expect(g.canUndo()).toBe(false);
    g.setTheme('dusk');
    expect(g.garden.theme).toBe('dusk');
    g.undo();
    expect(g.garden.theme).toBe('white');
  });
});

describe('objects', () => {
  it('place within bounds; blocked outside or overlapping; kind validation', () => {
    const g = new SandStoneGame(); // aspect 1.6
    expect(g.place('stone-round', 0.5, 0.5)).toEqual([{ type: 'place', kind: 'stone-round' }]);
    expect(g.place('stone-round', 0.5, 0.52)).toEqual([{ type: 'blocked' }]); // overlap
    expect(g.place('stone-round', -0.01, 0.5)).toEqual([{ type: 'blocked' }]);
    expect(g.place('stone-round', 1.01, 0.5)).toEqual([{ type: 'blocked' }]);
    expect(g.place('stone-round', 0.5, 1.61)).toEqual([{ type: 'blocked' }]);
    expect(g.place('stone-round', NaN, 0.5)).toEqual([{ type: 'blocked' }]);
    expect(g.place('bogus' as never, 0.2, 0.2)).toEqual([{ type: 'blocked' }]);
    expect(g.place('stone-round', 0.9, 1.6)).toEqual([{ type: 'place', kind: 'stone-round' }]); // exactly on edge
    expect(g.garden.objects).toHaveLength(2);
    // far enough away
    expect(g.place('pebbles', 0.5, 0.7)[0]!.type).toBe('place');
  });

  it('scale is clamped to 0.6..1.6 and non-finite values default; rotation non-finite -> 0', () => {
    const g = new SandStoneGame();
    g.place('stone-round', 0.2, 0.2, 99, NaN);
    g.place('stone-round', 0.5, 0.5, 0.01, 1);
    g.place('stone-round', 0.8, 0.8, NaN, 2);
    const [a, b, c] = g.garden.objects;
    expect(a).toMatchObject({ scale: 1.6, rotation: 0 });
    expect(b).toMatchObject({ scale: 0.6, rotation: 1 });
    expect(c).toMatchObject({ scale: 1, rotation: 2 });
  });

  it('MAX_OBJECTS is enforced', () => {
    const g = new SandStoneGame(emptyGarden(3));
    let placed = 0;
    for (let r = 0; r < 20 && placed < MAX_OBJECTS + 5; r++) {
      for (let c = 0; c < 8; c++) {
        const ev = g.place('pebbles', 0.06 + c * 0.125, 0.06 + r * 0.13);
        if (ev[0]!.type === 'place') placed++;
        if (placed >= MAX_OBJECTS + 5) break;
      }
    }
    expect(g.garden.objects).toHaveLength(MAX_OBJECTS);
    expect(g.place('pebbles', 0.5, 2.9)).toEqual([{ type: 'blocked' }]);
  });

  it('move: blocked by overlap/out of bounds, ignores itself, missing id is no-op', () => {
    const g = new SandStoneGame();
    g.place('stone-round', 0.3, 0.3);
    g.place('stone-flat', 0.7, 0.7);
    const [a, b] = g.garden.objects.map((o) => o.id) as [string, string];
    expect(g.move(a, 0.31, 0.31)).toEqual([{ type: 'move', id: a }]); // overlaps only itself
    expect(g.move(a, 0.7, 0.72)).toEqual([{ type: 'blocked' }]);
    expect(g.move(a, 1.2, 0.3)).toEqual([{ type: 'blocked' }]);
    expect(g.move('nope', 0.1, 0.1)).toEqual([]);
    expect(g.garden.objects.find((o) => o.id === a)).toMatchObject({ x: 0.31, y: 0.31 });
    g.undo();
    expect(g.garden.objects.find((o) => o.id === a)).toMatchObject({ x: 0.3, y: 0.3 });
    expect(b).toBeTruthy();
  });

  it('remove / transform / objectAt (topmost wins)', () => {
    const g = new SandStoneGame();
    g.place('stone-round', 0.3, 0.3);
    const id = g.garden.objects[0]!.id;
    expect(g.objectAt(0.3, 0.3)!.id).toBe(id);
    expect(g.objectAt(0.3 + OBJECT_KINDS['stone-round'].radius * 0.99, 0.3)!.id).toBe(id);
    expect(g.objectAt(0.9, 0.9)).toBeUndefined();
    expect(g.transform(id, 5, 1.2)).toEqual([{ type: 'move', id }]);
    expect(g.garden.objects[0]).toMatchObject({ scale: 1.6, rotation: 1.2 });
    expect(g.transform('x', 1, 1)).toEqual([]);
    expect(g.remove('x')).toEqual([]);
    expect(g.remove(id)).toEqual([{ type: 'remove', id }]);
    expect(g.garden.objects).toHaveLength(0);
    g.undo();
    expect(g.garden.objects).toHaveLength(1);
  });

  it('toSave returns a deep copy and load() sanitises and resets history', () => {
    const g = new SandStoneGame();
    g.place('stone-round', 0.3, 0.3);
    const s = g.toSave();
    s.objects.length = 0;
    expect(g.garden.objects).toHaveLength(1);
    g.load({ aspect: 1, theme: 'moon', objects: [], strokes: [] });
    expect(g.garden.theme).toBe('moon');
    expect(g.canUndo()).toBe(false);
    expect(g.activeStroke).toBeNull();
  });
});

describe('sanitizeGarden', () => {
  it('garbage input -> empty default garden', () => {
    for (const bad of [null, undefined, 5, 'x', [], {}, { objects: 'no', strokes: 7 }]) {
      const g = sanitizeGarden(bad);
      expect(g.objects).toEqual([]);
      expect(g.strokes).toEqual([]);
      expect(g.theme).toBe('white');
      expect(g.aspect).toBeGreaterThanOrEqual(0.5);
      expect(g.aspect).toBeLessThanOrEqual(3);
    }
  });

  it('aspect clamped; theme validated', () => {
    expect(sanitizeGarden({ aspect: 99 }).aspect).toBe(3);
    expect(sanitizeGarden({ aspect: 0.1 }).aspect).toBe(0.5);
    expect(sanitizeGarden({ aspect: 'x' }).aspect).toBe(1.6);
    expect(sanitizeGarden({ aspect: Infinity }).aspect).toBe(1.6);
    expect(sanitizeGarden({ theme: 'dusk' }).theme).toBe('dusk');
    expect(sanitizeGarden({ theme: 'neon' }).theme).toBe('white');
  });

  it('filters bad objects/strokes and clamps fields', () => {
    const g = sanitizeGarden({
      aspect: 1,
      objects: [
        null,
        5,
        { kind: 'nope', x: 0.5, y: 0.5 },
        { kind: 'moss', x: NaN, y: 0.5 },
        { kind: 'moss', x: '0.5', y: 0.5 },
        { kind: 'moss', x: 7, y: -7, scale: 99, rotation: 'a', id: 5 },
        { kind: 'shell', x: 0.5, y: 0.5, scale: 1, rotation: 1, id: 'keep' },
      ],
      strokes: [
        null,
        { tool: 'bogus', points: [0, 0, 1, 1] },
        { tool: 'rake3', points: [0, 0] },
        { tool: 'rake3', points: [0, 0, 1] },
        { tool: 'rake3', points: 'abc' },
        { tool: 'rake3', points: [-3, 9, 4, NaN, 0.123456, 0.5], id: 's1' },
      ],
    });
    expect(g.objects).toHaveLength(2);
    expect(g.objects[0]).toMatchObject({ kind: 'moss', x: 1, y: 0, scale: 1.6, rotation: 0 });
    expect(typeof g.objects[0]!.id).toBe('string');
    expect(g.objects[1]!.id).toBe('keep');
    expect(g.strokes).toHaveLength(1);
    expect(g.strokes[0]).toEqual({ id: 's1', tool: 'rake3', points: [0, 1, 1, 0, 0.1235, 0.5] });
  });

  it('enforces size limits', () => {
    const objects = Array.from({ length: MAX_OBJECTS + 20 }, (_, i) => ({ kind: 'pebbles', x: 0.5, y: 0.5, id: `o${i}` }));
    const strokes = Array.from({ length: MAX_STROKES + 20 }, (_, i) => ({ tool: 'rake3', points: [0, 0, 1, 1], id: `s${i}` }));
    strokes.push({ tool: 'rake3', points: new Array(MAX_POINTS_PER_STROKE * 2 + 50).fill(0.5) as never, id: 'big' } as never);
    const g = sanitizeGarden({ objects, strokes });
    expect(g.objects).toHaveLength(MAX_OBJECTS);
    expect(g.strokes).toHaveLength(MAX_STROKES);
    expect(g.strokes.at(-1)!.points.length).toBeLessThanOrEqual(MAX_POINTS_PER_STROKE * 2);
    expect(g.strokes.at(-1)!.id).toBe('big'); // newest kept
  });

  it('is idempotent', () => {
    const g = new SandStoneGame();
    stroke(g, [[0.1, 0.1], [0.5, 0.5], [0.9, 0.1]]);
    g.place('lantern', 0.5, 1);
    expect(sanitizeGarden(g.toSave())).toEqual(g.toSave());
  });

  // BUG (medium): kinds/tools are validated with `x in OBJECT_KINDS` / `in RAKE_TOOLS`, which accepts
  // inherited keys ('constructor', 'toString'...). Such an object has radius NaN and breaks overlap checks.
  // Fix: Object.hasOwn(...).
  it.fails('rejects prototype-key object kinds and stroke tools', () => {
    const g = sanitizeGarden({
      objects: [{ kind: 'constructor', x: 0.5, y: 0.5 }],
      strokes: [{ tool: 'toString', points: [0, 0, 1, 1] }],
    });
    expect(g.objects).toHaveLength(0);
    expect(g.strokes).toHaveLength(0);
  });

  it.fails('place()/beginStroke() reject prototype-key names', () => {
    const g = new SandStoneGame();
    expect(g.place('toString' as never, 0.5, 0.5)).toEqual([{ type: 'blocked' }]);
    expect(g.beginStroke('constructor' as never, 0.1, 0.1)).toEqual([]);
  });
});

describe('SandGallery', () => {
  const garden = (n = 1): SandGarden => {
    const g = new SandStoneGame();
    for (let i = 0; i < n; i++) g.place('stone-round', 0.2 + i * 0.2, 0.3);
    return g.toSave();
  };

  it('save: newest first, trims name, default name, unique ids', () => {
    const gal = new SandGallery();
    const a = gal.save(garden(), '  Morning  ', 1000);
    const b = gal.save(garden(2), '   ', 2000);
    expect(a.ok && b.ok).toBe(true);
    expect(a.id).not.toBe(b.id);
    expect(gal.items.map((i) => i.name)).toEqual(['Untitled garden', 'Morning']);
    expect(gal.get(a.id!)!.savedAt).toBe(1000);
    expect(gal.save(garden(), 'x'.repeat(100), 1).ok).toBe(true);
    expect(gal.items[0]!.name).toHaveLength(40);
  });

  it('is capped at MAX_GALLERY', () => {
    const gal = new SandGallery();
    for (let i = 0; i < MAX_GALLERY; i++) expect(gal.save(garden(), `g${i}`, i).ok).toBe(true);
    expect(gal.save(garden(), 'overflow', 99)).toEqual({ ok: false, reason: 'gallery full' });
    expect(gal.items).toHaveLength(MAX_GALLERY);
    // deleting frees a slot
    expect(gal.delete(gal.items[0]!.id)).toBe(true);
    expect(gal.save(garden(), 'again', 100).ok).toBe(true);
  });

  it('saves sanitised copies (later edits do not alter the gallery)', () => {
    const gal = new SandGallery();
    const g = garden();
    const { id } = gal.save(g, 'a', 1);
    g.objects.length = 0;
    expect(gal.get(id!)!.objects).toHaveLength(1);
    const dirty = gal.save({ aspect: 1, theme: 'x', objects: [{ kind: 'zzz' }], strokes: [] } as never, 'd', 2);
    expect(gal.get(dirty.id!)!.objects).toEqual([]);
  });

  it('overwrite keeps name, updates time; rename; delete; missing ids', () => {
    const gal = new SandGallery();
    const { id } = gal.save(garden(), 'Orig', 1);
    expect(gal.overwrite(id!, garden(3), 50)).toBe(true);
    expect(gal.get(id!)).toMatchObject({ name: 'Orig', savedAt: 50 });
    expect(gal.get(id!)!.objects).toHaveLength(3);
    expect(gal.overwrite('nope', garden(), 1)).toBe(false);
    expect(gal.rename(id!, '  New  ')).toBe(true);
    expect(gal.get(id!)!.name).toBe('New');
    expect(gal.rename(id!, '   ')).toBe(true);
    expect(gal.get(id!)!.name).toBe('New'); // blank keeps old
    expect(gal.rename('nope', 'x')).toBe(false);
    expect(gal.delete('nope')).toBe(false);
    expect(gal.delete(id!)).toBe(true);
    expect(gal.get(id!)).toBeUndefined();
  });

  it('constructor sanitises persisted items and truncates', () => {
    const items = [
      null,
      { id: 5 },
      { id: 'a', name: 'ok', savedAt: 5, aspect: 1, theme: 'moon', objects: [], strokes: [] },
      { id: 'b', savedAt: 'zz' },
      ...Array.from({ length: 40 }, (_, i) => ({ id: `n${i}` })),
    ] as never;
    const gal = new SandGallery(items);
    expect(gal.items.length).toBe(MAX_GALLERY);
    expect(gal.items[0]).toMatchObject({ id: 'a', name: 'ok', theme: 'moon', savedAt: 5 });
    expect(gal.items[1]).toMatchObject({ id: 'b', name: 'Garden', savedAt: 0 });
  });
});
