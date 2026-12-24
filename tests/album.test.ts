import { Album, SECTION_REWARD, type AlbumSectionDef } from '../src/engine/meta/album';

const SECTIONS: AlbumSectionDef[] = [
  {
    id: 'glass',
    name: 'Sea glass',
    game: 'tidepools',
    entries: [
      { id: '0', name: 'Coral', hint: 'Fill a pool', color: '#F28B82' },
      { id: '1', name: 'Kelp', hint: 'Fill a pool' },
    ],
  },
  { id: 'flowers', name: 'Flowers', game: 'garden', entries: [{ id: 'chamomile', name: 'Chamomile', hint: 'Grow it' }] },
];

describe('Album', () => {
  it('records a find once and reports it', () => {
    const a = new Album(SECTIONS);
    expect(a.record('glass', 0, 100)).toEqual([{ type: 'found', section: 'glass', id: '0', name: 'Coral', at: 100 }]);
    expect(a.record('glass', '0', 200)).toEqual([]);
    expect(a.has('glass', '0')).toBe(true);
    expect(a.has('glass', 0)).toBe(true);
    expect(a.foundCount).toBe(1);
    expect(a.totalCount).toBe(3);
    expect(a.completion).toBeCloseTo(1 / 3);
  });

  it('pays the section reward exactly once on completion', () => {
    const a = new Album(SECTIONS);
    a.record('glass', 0, 1);
    const ev = a.record('glass', 1, 2);
    expect(ev[1]).toEqual({ type: 'sectionComplete', section: 'glass', name: 'Sea glass', petals: SECTION_REWARD });
    expect(a.isComplete('glass')).toBe(true);
    expect(a.record('glass', 1, 3)).toEqual([]);
  });

  it('ignores unknown sections, unknown ids and prototype keys', () => {
    const a = new Album(SECTIONS);
    expect(a.record('nope', 'x', 1)).toEqual([]);
    expect(a.record('glass', 'toString', 1)).toEqual([]);
    expect(a.record('__proto__', 'x', 1)).toEqual([]);
    expect(a.record('glass', '__proto__', 1)).toEqual([]);
    expect(a.has('constructor', 'x')).toBe(false);
    expect(a.isComplete('constructor')).toBe(false);
    expect(a.foundCount).toBe(0);
  });

  it('round-trips through save and drops junk', () => {
    const a = new Album(SECTIONS);
    a.recordAll('glass', [0, 1], 50);
    a.record('flowers', 'chamomile', 60);
    const b = new Album(SECTIONS, JSON.parse(JSON.stringify(a.toSave())));
    expect(b.view()).toEqual(a.view());

    const hostile = JSON.parse('{"glass":{"0":"bad","9":1,"__proto__":{"x":1}},"__proto__":{"a":1},"flowers":[1,2],"zzz":{"a":1}}');
    const c = new Album(SECTIONS, hostile);
    expect(c.has('glass', '0')).toBe(true);
    expect(c.view()[0]!.entries[0]!.foundAt).toBe(0);
    expect(c.foundCount).toBe(1);
    for (const junk of [null, 5, 'x', [], undefined]) expect(new Album(SECTIONS, junk).foundCount).toBe(0);
  });

  it('lists recent finds newest first and builds a full view', () => {
    const a = new Album(SECTIONS);
    a.record('glass', 1, 10);
    a.record('flowers', 'chamomile', 30);
    a.record('glass', 0, 20);
    expect(a.recent(2).map((r) => r.id)).toEqual(['chamomile', '0']);
    const v = a.view();
    expect(v[0]).toMatchObject({ id: 'glass', found: 2, total: 2, complete: true });
    expect(v[1]!.entries[0]).toMatchObject({ id: 'chamomile', found: true, foundAt: 30 });
  });

  it('dedupes duplicate section definitions and handles empty sections', () => {
    const a = new Album([...SECTIONS, SECTIONS[0]!, { id: 'empty', name: 'Empty', game: 'x', entries: [] }]);
    expect(a.sections.length).toBe(3);
    expect(a.isComplete('empty')).toBe(false);
    expect(new Album([]).completion).toBe(0);
  });

  it('clamps bad timestamps', () => {
    const a = new Album(SECTIONS);
    expect(a.record('glass', 0, Number.NaN)[0]).toMatchObject({ at: 0 });
    expect(a.record('glass', 1, -5)[0]).toMatchObject({ at: 0 });
  });
});
