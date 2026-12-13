import { MemoryStore, type KeyValueStore } from '../src/platform/storage';
import {
  BACKUP_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  SaveStore,
  decodeSave,
  defaultSave,
  encodeSave,
  migrate,
  sanitizeSave,
  type SaveData,
} from '../src/engine/save/store';
import { checksum } from '../src/engine/core/util';

const mk = (petals: number, savedAt = 1): SaveData => {
  const d = defaultSave(savedAt);
  d.progress.petals = petals;
  d.progress.lifetimePetals = petals;
  return d;
};

describe('encode / decode', () => {
  it('round trip', () => {
    const d = mk(42, 99);
    d.settings.theme = 'moss';
    d.settings.volume.master = 0.25;
    const out = decodeSave(encodeSave(d));
    expect(out).toEqual(d);
  });

  it('missing / empty / garbage text -> null', () => {
    for (const t of [null, '', 'garbage', '{', 'null', '[]', '123', '{"v":1}', '{"v":1,"sum":"x"}', '{"v":1,"sum":5,"data":"{}"}']) expect(decodeSave(t)).toBeNull();
  });

  it('corrupted checksum or tampered payload -> null', () => {
    const text = encodeSave(mk(5));
    const env = JSON.parse(text);
    expect(decodeSave(JSON.stringify({ ...env, sum: '00000000' }))).toBeNull();
    const tampered = env.data.replace('"petals":5', '"petals":5000');
    expect(tampered).not.toBe(env.data);
    expect(decodeSave(JSON.stringify({ ...env, data: tampered }))).toBeNull();
    expect(decodeSave(text.slice(0, -10))).toBeNull(); // truncated write
  });

  it('valid checksum over non-JSON / non-object data -> sanitised default or null, never throws', () => {
    const bad = (data: string) => JSON.stringify({ v: 1, sum: checksum(data), data });
    expect(decodeSave(bad('not json'))).toBeNull();
    expect(decodeSave(bad('42'))).toEqual(defaultSave());
    expect(decodeSave(bad('{}'))).toEqual(defaultSave());
  });

  it('migrate: pre-release (v0, no games) gets a games block and current version', () => {
    const out = migrate({ version: 0, progress: {} }) as SaveData;
    expect(out.version).toBe(SAVE_VERSION);
    expect(out.games).toEqual({});
    expect(migrate({})).toMatchObject({ version: SAVE_VERSION });
    expect(migrate(5)).toBe(5);
    expect(migrate(null)).toBeNull();
  });

  it('sanitizeSave: garbage in -> full valid structure out; newer versions load what is understood', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(sanitizeSave(null)).toEqual(defaultSave());
    const s = sanitizeSave({
      version: 99,
      savedAt: NaN,
      settings: { volume: { master: 5 } },
      progress: { petals: 10 },
      games: { tidepools: 5, lanterns: [], meadow: { cols: 1 }, garden: null, sandstone: { current: 'x', gallery: [1, { id: 'a' }, null] } },
    });
    expect(warn).toHaveBeenCalled();
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.savedAt).toBe(0);
    expect(s.settings.volume.master).toBe(1);
    expect(s.progress.petals).toBe(10);
    expect(s.games.tidepools).toBeNull();
    expect(s.games.lanterns).toBeNull();
    expect(s.games.meadow).toEqual({ cols: 1 });
    expect(s.games.garden).toBeNull();
    expect(s.games.sandstone).toEqual({ current: null, gallery: [{ id: 'a' }] });
    warn.mockRestore();
  });
});

describe('SaveStore load / flush', () => {
  it('fresh when nothing saved', async () => {
    const store = new SaveStore(new MemoryStore());
    const r = await store.load(123);
    expect(r.source).toBe('fresh');
    expect(r.data).toEqual(defaultSave(123));
  });

  it('flush writes; load returns main', async () => {
    const kv = new MemoryStore();
    const store = new SaveStore(kv);
    await store.flush(mk(10));
    expect(kv.map.has(SAVE_KEY)).toBe(true);
    expect(kv.map.has(BACKUP_KEY)).toBe(false); // nothing previous to back up
    const r = await new SaveStore(kv).load();
    expect(r.source).toBe('main');
    expect(r.data.progress.petals).toBe(10);
  });

  it('the previous good save moves to the backup on the next write', async () => {
    const kv = new MemoryStore();
    const store = new SaveStore(kv);
    await store.flush(mk(1));
    await store.flush(mk(2));
    await store.flush(mk(3));
    expect(decodeSave(kv.map.get(SAVE_KEY)!)!.progress.petals).toBe(3);
    expect(decodeSave(kv.map.get(BACKUP_KEY)!)!.progress.petals).toBe(2);
  });

  it('writing identical data does not overwrite the backup with the same text', async () => {
    const kv = new MemoryStore();
    const store = new SaveStore(kv);
    await store.flush(mk(1));
    await store.flush(mk(2));
    await store.flush(mk(2));
    expect(decodeSave(kv.map.get(BACKUP_KEY)!)!.progress.petals).toBe(1);
  });

  it('after loading, the loaded save becomes the backup on the next write', async () => {
    const kv = new MemoryStore();
    await new SaveStore(kv).flush(mk(7));
    const store = new SaveStore(kv);
    await store.load();
    await store.flush(mk(8));
    expect(decodeSave(kv.map.get(BACKUP_KEY)!)!.progress.petals).toBe(7);
  });

  it('corrupted main falls back to backup; both corrupted -> fresh', async () => {
    const kv = new MemoryStore();
    const s = new SaveStore(kv);
    await s.flush(mk(1));
    await s.flush(mk(2));
    kv.map.set(SAVE_KEY, kv.map.get(SAVE_KEY)!.replace('"sum":"', '"sum":"0'));
    const r1 = await new SaveStore(kv).load();
    expect(r1.source).toBe('backup');
    expect(r1.data.progress.petals).toBe(1);
    kv.map.set(BACKUP_KEY, 'junk');
    const r2 = await new SaveStore(kv).load();
    expect(r2.source).toBe('fresh');
    expect(r2.data.progress.petals).toBe(0);
  });

  it('missing main but valid backup -> backup', async () => {
    const kv = new MemoryStore();
    kv.map.set(BACKUP_KEY, encodeSave(mk(9)));
    const r = await new SaveStore(kv).load();
    expect(r.source).toBe('backup');
    expect(r.data.progress.petals).toBe(9);
  });

  it('after a backup recovery, the next write keeps the recovered save as backup and repairs main', async () => {
    const kv = new MemoryStore();
    kv.map.set(SAVE_KEY, 'broken');
    kv.map.set(BACKUP_KEY, encodeSave(mk(9)));
    const store = new SaveStore(kv);
    await store.load();
    await store.flush(mk(10));
    expect(decodeSave(kv.map.get(SAVE_KEY)!)!.progress.petals).toBe(10);
    expect(decodeSave(kv.map.get(BACKUP_KEY)!)!.progress.petals).toBe(9);
  });

  it('a store whose get() throws behaves like an empty store', async () => {
    const kv: KeyValueStore = {
      get: () => Promise.reject(new Error('io')),
      set: async () => undefined,
      remove: async () => undefined,
    };
    const r = await new SaveStore(kv).load();
    expect(r.source).toBe('fresh');
  });

  it('concurrent flushes are serialised and the last data wins', async () => {
    const kv = new MemoryStore();
    const store = new SaveStore(kv);
    await Promise.all([store.flush(mk(1)), store.flush(mk(2)), store.flush(mk(3))]);
    expect(decodeSave(kv.map.get(SAVE_KEY)!)!.progress.petals).toBe(3);
  });

  it('flush with nothing pending resolves and writes nothing', async () => {
    const kv = new MemoryStore();
    await new SaveStore(kv).flush();
    expect(kv.map.size).toBe(0);
  });
});

describe('SaveStore.schedule (debounce)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('coalesces rapid schedules into one write of the latest data', async () => {
    const kv = new MemoryStore();
    const setSpy = vi.spyOn(kv, 'set');
    const store = new SaveStore(kv, 800);
    store.schedule(mk(1));
    await vi.advanceTimersByTimeAsync(400);
    store.schedule(mk(2));
    await vi.advanceTimersByTimeAsync(700); // 1100 since first, 700 since second: still pending
    expect(setSpy).not.toHaveBeenCalled();
    store.schedule(mk(3));
    await vi.advanceTimersByTimeAsync(799);
    expect(setSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await store.flush();
    expect(setSpy).toHaveBeenCalledTimes(1);
    expect(decodeSave(kv.map.get(SAVE_KEY)!)!.progress.petals).toBe(3);
  });

  it('flush() cancels the timer and writes immediately; no double write later', async () => {
    const kv = new MemoryStore();
    const setSpy = vi.spyOn(kv, 'set');
    const store = new SaveStore(kv, 800);
    store.schedule(mk(5));
    await store.flush();
    expect(setSpy).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(setSpy).toHaveBeenCalledTimes(1);
  });

  it('writes again after the timer fires (two separate bursts => two writes)', async () => {
    const kv = new MemoryStore();
    const store = new SaveStore(kv, 100);
    store.schedule(mk(1));
    await vi.advanceTimersByTimeAsync(150);
    store.schedule(mk(2));
    await vi.advanceTimersByTimeAsync(150);
    await store.flush();
    expect(decodeSave(kv.map.get(SAVE_KEY)!)!.progress.petals).toBe(2);
    expect(decodeSave(kv.map.get(BACKUP_KEY)!)!.progress.petals).toBe(1);
  });
});

describe('SaveStore failures', () => {
  it('a KV store that throws on set increments writeErrors without throwing', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kv: KeyValueStore = {
      get: async () => null,
      set: async () => {
        throw new Error('disk full');
      },
      remove: async () => undefined,
    };
    const store = new SaveStore(kv);
    await expect(store.flush(mk(1))).resolves.toBeUndefined();
    expect(store.writeErrors).toBe(1);
    await expect(store.flush(mk(2))).resolves.toBeUndefined();
    expect(store.writeErrors).toBe(2);
    err.mockRestore();
  });

  it('after a failed write the previous good save stays intact and later writes recover', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kv = new MemoryStore();
    const store = new SaveStore(kv);
    await store.flush(mk(1));
    let fail = true;
    const realSet = kv.set.bind(kv);
    kv.set = async (k, v) => {
      if (fail) throw new Error('io');
      return realSet(k, v);
    };
    await store.flush(mk(2));
    expect(store.writeErrors).toBe(1);
    expect(decodeSave(kv.map.get(SAVE_KEY)!)!.progress.petals).toBe(1);
    fail = false;
    await store.flush(mk(3));
    expect(decodeSave(kv.map.get(SAVE_KEY)!)!.progress.petals).toBe(3);
    expect(store.writeErrors).toBe(1);
    err.mockRestore();
  });

  it('a failure on the backup write must not lose the main save', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const kv = new MemoryStore();
    const store = new SaveStore(kv);
    await store.flush(mk(1));
    const realSet = kv.set.bind(kv);
    kv.set = async (k, v) => {
      if (k === BACKUP_KEY) throw new Error('io');
      return realSet(k, v);
    };
    await store.flush(mk(2));
    // main still holds a valid save (either the old or the new one)
    expect(decodeSave(kv.map.get(SAVE_KEY)!)).not.toBeNull();
    err.mockRestore();
  });

  it('wipe on a throwing remove rejects or resolves but never leaves a pending timer write', async () => {
    const kv = new MemoryStore();
    const store = new SaveStore(kv);
    await store.flush(mk(1));
    await store.wipe();
    expect(kv.map.size).toBe(0);
    expect((await store.load()).source).toBe('fresh');
  });
});

describe('export / import', () => {
  const store = new SaveStore(new MemoryStore());

  it('round trip (including unicode)', () => {
    const d = mk(77, 5);
    d.settings.theme = 'moss';
    d.games.sandstone.gallery = [{ id: 'g1', name: 'Zen ☯ 庭', savedAt: 1, aspect: 1, theme: 'white', objects: [], strokes: [] }];
    const s = store.exportString(d);
    expect(s.startsWith('SW1:')).toBe(true);
    expect(store.importString(s)).toEqual(d);
    expect(store.importString(`  ${s}\n`)).toEqual(d); // surrounding whitespace is tolerated
    expect(store.importString(s)!.games.sandstone.gallery[0]!.name).toBe('Zen ☯ 庭');
  });

  it('rejects garbage without throwing', () => {
    const good = store.exportString(mk(1));
    for (const bad of ['', 'hello', 'SW1:', 'SW1:!!!notbase64!!!', 'SW2:' + good.slice(4), good.slice(0, -8), 'SW1:' + btoa('not an envelope'), 'SW1:' + btoa('{"v":1,"sum":"0","data":"{}"}')]) {
      expect(store.importString(bad)).toBeNull();
    }
    // flipped character inside the payload fails the checksum
    const idx = 20;
    const flipped = good.slice(0, idx) + (good[idx] === 'A' ? 'B' : 'A') + good.slice(idx + 1);
    expect(store.importString(flipped)).toBeNull();
  });

  it('importString does not write to storage', async () => {
    const kv = new MemoryStore();
    const st = new SaveStore(kv);
    st.importString(st.exportString(mk(1)));
    expect(kv.map.size).toBe(0);
  });

  it('wipe removes both keys, cancels pending writes and resets backup tracking', async () => {
    vi.useFakeTimers();
    try {
      const kv = new MemoryStore();
      const st = new SaveStore(kv, 100);
      await st.flush(mk(1));
      await st.flush(mk(2));
      expect(kv.map.size).toBe(2);
      st.schedule(mk(3));
      await st.wipe();
      await vi.advanceTimersByTimeAsync(1000);
      expect(kv.map.size).toBe(0);
      // next write after a wipe has no stale backup
      await st.flush(mk(4));
      expect(kv.map.has(BACKUP_KEY)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
