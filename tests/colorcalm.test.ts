import {
  ARTWORKS,
  ARTWORKS_BY_ID,
  COLORCALM_CATALOGUE,
  ColorCalmGame,
  ColorGallery,
  DEFAULT_PALETTE,
  COLOR_GALLERY_MAX,
  MAX_REGIONS,
  MIN_REGIONS,
  PALETTES,
  PALETTES_BY_ID,
  annularSectorPath,
  artworkById,
  circlePath,
  colorcalmParamsForLevel,
  generateMandala,
  isValidArtPath,
  parseFillColor,
  resolveFillColor,
  sanitizeFills,
  type Artwork,
  type ColorCalmEvent,
} from '../src/engine/games/colorcalm/colorcalm';

const types = (ev: ColorCalmEvent[]) => ev.map((e) => e.type);
const completedOf = (ev: ColorCalmEvent[]) => ev.find((e): e is Extract<ColorCalmEvent, { type: 'completed' }> => e.type === 'completed');

function checkArtwork(a: Artwork): void {
  expect(a.regions.length).toBeGreaterThanOrEqual(MIN_REGIONS);
  expect(a.regions.length).toBeLessThanOrEqual(MAX_REGIONS);
  expect(new Set(a.regions.map((r) => r.id)).size).toBe(a.regions.length);
  for (const r of a.regions) {
    expect(isValidArtPath(r.path), `${a.id}/${r.id}: ${r.path}`).toBe(true);
    expect(Number.isInteger(r.suggested) && r.suggested >= 0 && r.suggested < 8).toBe(true);
  }
}

describe('path validation', () => {
  it('accepts primitive output', () => {
    expect(isValidArtPath(circlePath(50, 50, 10))).toBe(true);
    expect(isValidArtPath(annularSectorPath(50, 50, 10, 20, 0, 1))).toBe(true);
    expect(isValidArtPath(annularSectorPath(50, 50, 0, 20, 0, 1))).toBe(true);
    expect(isValidArtPath('M0 0 L10 10 C1 2 3 4 5 6 Q1 2 3 4 Z')).toBe(true);
    expect(isValidArtPath('M0,0 L10,10 20,20 Z')).toBe(true); // implicit repetition
  });
  it('rejects bad paths', () => {
    for (const bad of [
      '',
      'L0 0',
      'M0 0 H10 Z',
      'M0 0 l10 10',
      'M0 0 L10',
      'M0 0 L200 10 Z',
      'M-6 0 Z',
      'M0 0 A5 5 0 2 1 10 10 Z',
      'M0 0 A-5 5 0 1 1 10 10 Z',
      'M0 0 L1e3 0',
      'M0 0 <script>',
      'M0 0 L10 NaN',
      42,
      null,
      'M0 0 ' + 'L1 1 '.repeat(3000),
    ])
      expect(isValidArtPath(bad), String(bad).slice(0, 40)).toBe(false);
  });
});

describe('catalogue and artwork', () => {
  it('has ~10 authored artworks over all four categories, unique ids', () => {
    expect(ARTWORKS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(ARTWORKS.map((a) => a.id)).size).toBe(ARTWORKS.length);
    expect(new Set(ARTWORKS.map((a) => a.category))).toEqual(new Set(['mandala', 'nature', 'sea', 'night']));
    expect(COLORCALM_CATALOGUE.map((c) => c.id)).toEqual(ARTWORKS.map((a) => a.id));
    for (const a of ARTWORKS) expect(a.id).not.toContain(':');
  });
  it.each(ARTWORKS.map((a) => [a.id, a] as const))('%s: unique region ids, valid paths, region bounds', (_id, a) => checkArtwork(a));

  it('mandala regions carry groups; siblings share suggested colour', () => {
    for (const a of ARTWORKS.filter((x) => x.category === 'mandala')) {
      const byGroup = new Map<string, Set<number>>();
      for (const r of a.regions) {
        expect(r.group).toBeDefined();
        byGroup.set(r.group!, (byGroup.get(r.group!) ?? new Set()).add(r.suggested));
      }
      for (const s of byGroup.values()) expect(s.size).toBe(1);
      expect([...byGroup.keys()].length).toBeLessThan(a.regions.length);
    }
  });

  it('artworkById resolves authored and generated ids, rejects junk', () => {
    expect(artworkById('sun-rose')).toBe(ARTWORKS_BY_ID['sun-rose']);
    expect(artworkById('mandala:abc')!.id).toBe('mandala:abc');
    expect(artworkById('mandala:abc')).toBe(artworkById('mandala:abc'));
    for (const bad of ['__proto__', 'constructor', 'toString', 'mandala:', 'mandala:a b', 'mandala:' + 'x'.repeat(65), 5, null, undefined]) expect(artworkById(bad)).toBeUndefined();
  });
});

describe('generateMandala', () => {
  it('is deterministic and different per seed', () => {
    expect(JSON.stringify(generateMandala('seed-1'))).toBe(JSON.stringify(generateMandala('seed-1')));
    expect(JSON.stringify(generateMandala('seed-1').regions)).not.toBe(JSON.stringify(generateMandala('seed-2').regions));
    expect(generateMandala('daily:colorcalm:2026-12-13').id).toBe('mandala:daily:colorcalm:2026-12-13');
  });
  it('300 seeds: all valid, 20..120 regions, many distinct', () => {
    const shapes = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const m = generateMandala(`s${i}`);
      checkArtwork(m);
      expect(m.category).toBe('mandala');
      shapes.add(m.regions.map((r) => r.path).join(''));
    }
    expect(shapes.size).toBe(300);
  });
  it('params for level: monotone and all levels produce valid mandalas', () => {
    let prev = colorcalmParamsForLevel(1);
    for (let l = 1; l <= 60; l++) {
      const p = colorcalmParamsForLevel(l);
      expect(p.rings).toBeGreaterThanOrEqual(prev.rings);
      expect(p.symmetry).toBeGreaterThanOrEqual(prev.symmetry);
      expect(p.rings).toBeLessThanOrEqual(6);
      checkArtwork(generateMandala(`lvl-${l}`, p));
      prev = p;
    }
    expect(colorcalmParamsForLevel(NaN)).toEqual(colorcalmParamsForLevel(1));
    expect(colorcalmParamsForLevel(-4)).toEqual(colorcalmParamsForLevel(1));
  });
  it('extreme params are clamped into bounds', () => {
    checkArtwork(generateMandala('big', { symmetry: 99, rings: 99 }));
    checkArtwork(generateMandala('small', { symmetry: 1, rings: 0 }));
  });
  it('sanitises odd seeds', () => {
    const m = generateMandala('héllo wörld');
    expect(artworkById(m.id)).toBeDefined();
    checkArtwork(generateMandala(''));
  });
  it('is fast (< 20 ms average)', () => {
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) generateMandala(`perf-${i}`);
    const avg = (performance.now() - t0) / 200;
    expect(avg).toBeLessThan(20);
  });
});

describe('palettes and colours', () => {
  it('8 palettes of 8..10 valid hex colours, some free, some paid', () => {
    expect(PALETTES.length).toBe(8);
    for (const p of PALETTES) {
      expect(p.colors.length).toBeGreaterThanOrEqual(8);
      expect(p.colors.length).toBeLessThanOrEqual(10);
      for (const c of p.colors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(PALETTES.some((p) => p.cost === 0)).toBe(true);
    expect(PALETTES.some((p) => p.cost > 0)).toBe(true);
    expect(PALETTES_BY_ID[DEFAULT_PALETTE]!.cost).toBe(0);
  });
  it('parseFillColor', () => {
    expect(parseFillColor(0, 9)).toBe(0);
    expect(parseFillColor(8, 9)).toBe(8);
    expect(parseFillColor(9, 9)).toBeNull();
    expect(parseFillColor(-1)).toBeNull();
    expect(parseFillColor(1.5)).toBeNull();
    expect(parseFillColor(NaN)).toBeNull();
    expect(parseFillColor('#AbCdEf')).toBe('#abcdef');
    for (const bad of ['#abc', 'abcdef', '#abcdeg', 'red', '#abcdef0', null, {}, []]) expect(parseFillColor(bad)).toBeNull();
  });
  it('resolveFillColor wraps indices for smaller palettes', () => {
    const p = PALETTES_BY_ID['dusk']!;
    expect(resolveFillColor(0, p)).toBe(p.colors[0]);
    expect(resolveFillColor(p.colors.length, p)).toBe(p.colors[0]);
    expect(resolveFillColor('#123456', p)).toBe('#123456');
  });
});

describe('ColorCalmGame actions', () => {
  const scene = 'calm-waves';
  it('defaults to the first artwork; unknown id falls back', () => {
    expect(new ColorCalmGame().artwork.id).toBe(ARTWORKS[0]!.id);
    expect(new ColorCalmGame('nope').artwork.id).toBe(ARTWORKS[0]!.id);
  });

  it('fill with index and hex, colorOf, progress', () => {
    const g = new ColorCalmGame(scene);
    const [a, b] = g.artwork.regions;
    expect(g.progress).toBe(0);
    expect(g.fill(a!.id, 2)).toEqual([{ type: 'fill', regionIds: [a!.id], color: 2, gentle: false }]);
    expect(g.colorOf(a!.id)).toBe(g.palette.colors[2]);
    expect(g.fill(b!.id, '#AABBCC')[0]).toMatchObject({ type: 'fill', color: '#aabbcc' });
    expect(g.colorOf(b!.id)).toBe('#aabbcc');
    expect(g.progress).toBeCloseTo(2 / g.artwork.regions.length);
    expect(g.filledCount).toBe(2);
    // same colour again: no-op, no history
    expect(g.fill(a!.id, 2)).toEqual([]);
    expect(g.colorOf('missing')).toBeNull();
  });

  it('invalid inputs never throw and never change state', () => {
    const g = new ColorCalmGame(scene);
    const id = g.artwork.regions[0]!.id;
    const snap = JSON.stringify(g.toSave());
    for (const [r, c] of [
      ['nope', 1],
      ['__proto__', 1],
      ['constructor', 1],
      [id, 99],
      [id, -1],
      [id, 1.5],
      [id, '#12345'],
      [id, 'blue'],
      [id, null],
    ] as [string, unknown][])
      expect(types(g.fill(r, c as number))).toEqual(['invalid']);
    expect(types(g.clear('nope'))).toEqual(['invalid']);
    expect(types(g.fillMany(['nope', '__proto__'], 1))).toEqual(['invalid']);
    expect(types(g.fillMany([id], 'x'))).toEqual(['invalid']);
    expect(types(g.fillMany(null as unknown as string[], 1))).toEqual(['invalid']);
    expect(JSON.stringify(g.toSave())).toBe(snap);
    expect(g.canUndo()).toBe(false);
  });

  it('fillMany is one undo step, skips unknown ids and dedupes', () => {
    const g = new ColorCalmGame(scene);
    const ids = g.artwork.regions.slice(0, 5).map((r) => r.id);
    const ev = g.fillMany([...ids, ids[0]!, 'nope'], 3);
    expect(ev[0]).toMatchObject({ type: 'fill', regionIds: ids, color: 3 });
    expect(g.filledCount).toBe(5);
    g.undo();
    expect(g.filledCount).toBe(0);
    g.redo();
    expect(g.filledCount).toBe(5);
    expect(g.fillMany(Array.from({ length: 100_000 }, () => ids[0]!), 3)).toEqual([]);
  });

  it('clear and restart', () => {
    const g = new ColorCalmGame(scene);
    const id = g.artwork.regions[0]!.id;
    expect(g.clear(id)).toEqual([]);
    g.fill(id, 1);
    expect(g.clear(id)).toEqual([{ type: 'clear', regionIds: [id] }]);
    expect(g.fillOf(id)).toBeUndefined();
    g.autoFillSuggested();
    expect(g.restart()[0]).toMatchObject({ type: 'clear' });
    expect(g.filledCount).toBe(0);
    expect(g.restart()).toEqual([]);
    g.undo();
    expect(g.complete).toBe(true);
  });

  it('autoFillSuggested fills only empty regions with suggestions, one step, completes once', () => {
    const g = new ColorCalmGame(scene);
    const first = g.artwork.regions[0]!;
    g.fill(first.id, '#010203');
    const ev = g.autoFillSuggested();
    expect(ev[0]).toMatchObject({ type: 'fill', gentle: true, color: null });
    expect((ev[0] as { regionIds: string[] }).regionIds).not.toContain(first.id);
    expect(g.fillOf(first.id)).toBe('#010203');
    for (const r of g.artwork.regions.slice(1)) expect(g.fillOf(r.id)).toBe(r.suggested);
    expect(g.complete).toBe(true);
    expect(g.solved).toBe(true);
    expect(g.progress).toBe(1);
    expect(completedOf(ev)).toEqual({ type: 'completed', artworkId: scene, first: true, catalogued: true });
    expect(g.discoveries).toEqual([scene]);
    expect(g.autoFillSuggested()).toEqual([]);
    g.undo();
    expect(g.filledCount).toBe(1);
  });

  it('completion: first only once; undo/redo never emit completed; recolouring finished piece allowed', () => {
    const g = new ColorCalmGame(scene);
    const regions = g.artwork.regions;
    for (const r of regions.slice(0, -1)) expect(completedOf(g.fill(r.id, 0))).toBeUndefined();
    const last = regions[regions.length - 1]!;
    expect(completedOf(g.fill(last.id, 1))?.first).toBe(true);
    // recolour a finished piece: no completed event
    expect(types(g.fill(last.id, 2))).toEqual(['fill']);
    expect(g.undo()).toEqual([{ type: 'undo' }]);
    expect(g.undo()).toEqual([{ type: 'undo' }]);
    expect(g.complete).toBe(false);
    expect(g.redo()).toEqual([{ type: 'redo' }]);
    expect(g.complete).toBe(true);
    g.clear(last.id);
    const again = completedOf(g.fill(last.id, 4));
    expect(again).toMatchObject({ first: false });
    expect(g.discoveries).toEqual([scene]);
  });

  it('undo/redo history: redo cleared by new action, empty history returns []', () => {
    const g = new ColorCalmGame(scene);
    expect(g.undo()).toEqual([]);
    expect(g.redo()).toEqual([]);
    const [a, b] = g.artwork.regions;
    g.fill(a!.id, 1);
    g.fill(a!.id, 2);
    g.undo();
    expect(g.fillOf(a!.id)).toBe(1);
    expect(g.canRedo()).toBe(true);
    g.fill(b!.id, 3);
    expect(g.canRedo()).toBe(false);
    g.undo();
    g.undo();
    expect(g.filledCount).toBe(0);
    expect(g.canUndo()).toBe(false);
  });

  it('mirror mode fills and clears rotational siblings', () => {
    const g = new ColorCalmGame('lotus-wheel');
    const r = g.artwork.regions.find((x) => x.id.includes('s'))!;
    const siblings = g.artwork.regions.filter((x) => x.group === r.group).map((x) => x.id);
    expect(siblings.length).toBeGreaterThanOrEqual(6);
    g.fill(r.id, 1);
    expect(g.filledCount).toBe(1);
    g.undo();
    g.setMirror(true);
    expect(g.targetsFor(r.id).sort()).toEqual([...siblings].sort());
    const ev = g.fill(r.id, 1);
    expect((ev[0] as { regionIds: string[] }).regionIds.sort()).toEqual([...siblings].sort());
    expect(g.clear(r.id)[0]).toMatchObject({ type: 'clear' });
    expect(g.filledCount).toBe(0);
    // scenes have no groups: mirror is a no-op
    g.open('calm-waves');
    expect(g.targetsFor(g.artwork.regions[0]!.id)).toHaveLength(1);
  });

  it('hint points at the first unfilled region with its suggestion, stable, then complete', () => {
    const g = new ColorCalmGame(scene);
    const h1 = g.hint();
    expect(h1).toEqual({ kind: 'region', regionId: g.artwork.regions[0]!.id, color: g.artwork.regions[0]!.suggested });
    expect(g.hint()).toEqual(h1);
    g.fill(h1.kind === 'region' ? h1.regionId : '', 0);
    expect(g.hint()).toMatchObject({ regionId: g.artwork.regions[1]!.id });
    g.autoFillSuggested();
    expect(g.hint()).toEqual({ kind: 'complete' });
  });

  it('generated mandalas: completion first per seed, not a discovery', () => {
    const g = new ColorCalmGame();
    expect(g.open('mandala:abc')).toEqual([{ type: 'open', artworkId: 'mandala:abc' }]);
    expect(completedOf(g.autoFillSuggested())).toEqual({ type: 'completed', artworkId: 'mandala:abc', first: true, catalogued: false });
    expect(g.discoveries).toEqual([]);
    expect(g.mandalasCompleted).toBe(1);
    g.open('mandala:abc');
    expect(completedOf(g.autoFillSuggested())?.first).toBe(false);
    expect(g.mandalasCompleted).toBe(1);
    expect(types(g.open('mandala:bad seed'))).toEqual(['invalid']);
  });

  it('palettes: locked until unlocked, index fills recolour, smaller palettes wrap', () => {
    const g = new ColorCalmGame(scene);
    const id = g.artwork.regions[0]!.id;
    expect(types(g.setPalette('sakura'))).toEqual(['invalid']);
    expect(types(g.setPalette('__proto__'))).toEqual(['invalid']);
    expect(g.unlockPalette('sakura')).toEqual([{ type: 'unlockPalette', paletteId: 'sakura', cost: 60 }]);
    expect(types(g.unlockPalette('sakura'))).toEqual(['invalid']);
    expect(types(g.unlockPalette('nope'))).toEqual(['invalid']);
    g.fill(id, 3);
    expect(g.setPalette('sakura')).toEqual([{ type: 'palette', paletteId: 'sakura' }]);
    expect(g.setPalette('sakura')).toEqual([]);
    expect(g.colorOf(id)).toBe(PALETTES_BY_ID['sakura']!.colors[3]);
    g.unlockPalette('night-garden');
    g.setPalette('night-garden');
    expect(g.fill(id, 9)[0]).toMatchObject({ color: 9 });
    g.setPalette('dusk');
    expect(types(g.fill(id, 9))).toEqual(['invalid']); // dusk has 9 colours
    expect(g.colorOf(id)).toBe(PALETTES_BY_ID['dusk']!.colors[0]);
  });

  it('open with gallery fills continues re-colouring and clears history', () => {
    const g = new ColorCalmGame(scene);
    g.fill(g.artwork.regions[0]!.id, 1);
    const fills = { 'r0s0': 2, bogus: 1, __proto__: 3 } as Record<string, unknown>;
    expect(g.open('lotus-wheel', fills, 'moss')).toEqual([{ type: 'open', artworkId: 'lotus-wheel' }]);
    expect(g.canUndo()).toBe(false);
    expect(g.fillsRecord()).toEqual({ r0s0: 2 });
    expect(g.palette.id).toBe('moss');
    expect(types(g.open('nope'))).toEqual(['invalid']);
    expect(g.artwork.id).toBe('lotus-wheel');
  });
});

describe('save / load', () => {
  it('round-trips and is compact', () => {
    const g = new ColorCalmGame('starry-night');
    g.unlockPalette('ember');
    g.setPalette('ember');
    g.setMirror(true);
    g.autoFillSuggested();
    g.open('mandala:xyz');
    g.autoFillSuggested();
    g.open('starry-night');
    g.fill(g.artwork.regions[0]!.id, '#abcdef');
    g.fill(g.artwork.regions[1]!.id, 4);
    const s = g.toSave();
    expect(s.fills).toEqual({ [g.artwork.regions[0]!.id]: '#abcdef', [g.artwork.regions[1]!.id]: 4 });
    const json = JSON.stringify(s);
    const g2 = ColorCalmGame.fromSave(JSON.parse(json));
    expect(JSON.stringify(g2.toSave())).toBe(json);
    expect(g2.discoveries).toEqual(['starry-night']);
    expect(g2.palette.id).toBe('ember');
    expect(g2.mirror).toBe(true);
    expect(g2.mandalasCompleted).toBe(1);
  });

  it('a generated mandala in progress survives a save', () => {
    const g = new ColorCalmGame();
    g.open('mandala:daily:colorcalm:2026-12-13');
    g.fill('c', 2);
    const g2 = ColorCalmGame.fromSave(JSON.parse(JSON.stringify(g.toSave())));
    expect(g2.artwork.id).toBe('mandala:daily:colorcalm:2026-12-13');
    expect(g2.fillOf('c')).toBe(2);
  });

  it('tolerates garbage, partial and hostile input', () => {
    const hostile = JSON.parse(
      '{"artwork":"__proto__","palette":"night-garden","fills":{"__proto__":{"x":1},"constructor":2,"bg":"#zzzzzz"},"mirror":"yes","completed":["__proto__","sun-rose","sun-rose",5,"nope"],"mandalas":["mandala:ok","mandala:ok","mandala:bad seed",null],"mandalasCompleted":"lots","unlocked":["night-garden","__proto__",7]}',
    );
    for (const bad of [null, undefined, 5, 'x', [], {}, { artwork: 7, fills: [1, 2], completed: 'x', unlocked: {} }, { fills: { bg: NaN } }, hostile]) {
      const g = ColorCalmGame.fromSave(bad);
      expect(g.artwork.id).toBe(ARTWORKS[0]!.id);
      expect(() => JSON.stringify(g.toSave())).not.toThrow();
    }
    const h = ColorCalmGame.fromSave(hostile);
    expect(h.filledCount).toBe(0);
    expect(h.discoveries).toEqual(['sun-rose']);
    expect(h.palette.id).toBe('night-garden');
    expect(h.mirror).toBe(false);
    expect(h.toSave().mandalas).toEqual(['mandala:ok']);
    expect(h.mandalasCompleted).toBe(1);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    // locked palette in save is not selected
    expect(ColorCalmGame.fromSave({ palette: 'ember' }).palette.id).toBe(DEFAULT_PALETTE);
    // bad hex and out-of-range indices dropped
    const g = ColorCalmGame.fromSave({ artwork: 'calm-waves', fills: { sun: 10, hull: -1, sail0: '#ABCDEF', sail1: 3 } });
    expect(g.fillsRecord()).toEqual({ sail0: '#abcdef', sail1: 3 });
  });

  it('caps huge arrays', () => {
    const big = Array.from({ length: 50_000 }, (_, i) => `mandala:s${i}`);
    const g = ColorCalmGame.fromSave({ mandalas: big, mandalasCompleted: 1e12, completed: Array(50_000).fill('sun-rose') });
    expect(g.toSave().mandalas.length).toBeLessThanOrEqual(365);
    expect(g.mandalasCompleted).toBeLessThanOrEqual(1e9);
    expect(g.discoveries).toEqual(['sun-rose']);
  });

  it('sanitizeFills ignores non-records', () => {
    const art = ARTWORKS[0]!;
    expect(sanitizeFills(art, null).size).toBe(0);
    expect(sanitizeFills(art, [1, 2]).size).toBe(0);
    expect(sanitizeFills(art, 'bg').size).toBe(0);
  });
});

describe('ColorGallery', () => {
  it('saves pieces newest first, caps at COLOR_GALLERY_MAX, overwrite / delete / get', () => {
    const gal = new ColorGallery();
    const g = new ColorCalmGame('coral-reef');
    g.autoFillSuggested();
    const r = gal.save(g.artwork.id, g.fillsRecord(), g.palette.id, 1000);
    expect(r.ok).toBe(true);
    const piece = gal.get(r.id!)!;
    expect(piece).toMatchObject({ artworkId: 'coral-reef', palette: 'dusk', savedAt: 1000 });
    expect(Object.keys(piece.fills).length).toBe(g.artwork.regions.length);
    expect(gal.save('nope', {}, 'dusk', 1)).toEqual({ ok: false, reason: 'unknown artwork' });
    for (let i = 1; i < COLOR_GALLERY_MAX; i++) expect(gal.save('mandala:m' + i, {}, 'paper', 1000 + i).ok).toBe(true);
    expect(gal.items.length).toBe(COLOR_GALLERY_MAX);
    expect(gal.items[0]!.artworkId).toBe('mandala:m23');
    expect(gal.save('sun-rose', {}, 'dusk', 9)).toEqual({ ok: false, reason: 'gallery full' });
    // re-colour a finished piece and overwrite it
    g.open(piece.artworkId, piece.fills, piece.palette);
    g.fill(g.artwork.regions[0]!.id, '#000000');
    expect(gal.overwrite(piece.id, g.fillsRecord(), 'moss', 2000)).toBe(true);
    expect(gal.get(piece.id)).toMatchObject({ palette: 'moss', savedAt: 2000 });
    expect(gal.get(piece.id)!.fills[g.artwork.regions[0]!.id]).toBe('#000000');
    expect(gal.overwrite('nope', {}, 'dusk', 1)).toBe(false);
    expect(gal.delete(piece.id)).toBe(true);
    expect(gal.delete(piece.id)).toBe(false);
    expect(gal.items.length).toBe(COLOR_GALLERY_MAX - 1);
  });

  it('round-trips and sanitises hostile gallery saves', () => {
    const gal = new ColorGallery();
    gal.save('sun-rose', { c: 1, nope: 2 }, 'sakura', 5);
    const json = JSON.stringify(gal.toSave());
    expect(JSON.stringify(ColorGallery.fromSave(JSON.parse(json)).toSave())).toBe(json);
    expect(gal.items[0]!.fills).toEqual({ c: 1 });
    const hostile = [
      null,
      5,
      { id: 'a', artworkId: '__proto__' },
      { id: 7, artworkId: 'sun-rose' },
      { id: 'b', artworkId: 'sun-rose', palette: 'zzz', fills: JSON.parse('{"__proto__":1,"c":"#FFFFFF"}'), savedAt: 'x' },
      { id: 'b', artworkId: 'sun-rose' },
      ...Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, artworkId: 'calm-waves' })),
    ];
    const g = ColorGallery.fromSave(hostile);
    expect(g.items.length).toBe(COLOR_GALLERY_MAX);
    expect(g.items[0]).toEqual({ id: 'b', artworkId: 'sun-rose', palette: 'dusk', fills: { c: '#ffffff' }, savedAt: 0 });
    expect(ColorGallery.fromSave('x').items).toEqual([]);
    expect(ColorGallery.fromSave({}).items).toEqual([]);
  });
});
