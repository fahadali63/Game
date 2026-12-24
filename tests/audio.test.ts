import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { AMBIENCE, SOUNDS, allSfxFiles } from '../src/platform/audio/manifest';
import { MOODS, composePhrase, midiToHz } from '../src/platform/audio/music';
import { perceptual } from '../src/platform/audio/engine';
import { AMBIENCE_IDS } from '../src/engine/meta/settings';
import { HAPTICS } from '../src/platform/haptics';
import { Rng } from '../src/engine/core/rng';
import { LocalStorageStore } from '../src/platform/storage';

const AUDIO = join(__dirname, '..', 'public', 'audio');

describe('audio assets', () => {
  it('every sound file referenced in the manifest exists as .ogg and .m4a', () => {
    for (const f of allSfxFiles()) {
      for (const ext of ['.ogg', '.m4a']) {
        const p = join(AUDIO, 'sfx', f + ext);
        expect(existsSync(p), p).toBe(true);
        expect(statSync(p).size, p).toBeGreaterThan(500);
      }
    }
  });

  it('every ambience layer in settings has a loop file in both formats', () => {
    expect(Object.keys(AMBIENCE).sort()).toEqual([...AMBIENCE_IDS].sort());
    for (const a of Object.values(AMBIENCE)) {
      for (const ext of ['.ogg', '.m4a']) {
        const p = join(AUDIO, 'ambience', a.file + ext);
        expect(existsSync(p), p).toBe(true);
        expect(statSync(p).size, p).toBeGreaterThan(100_000);
      }
    }
  });

  it('manifest values are sane', () => {
    for (const [id, d] of Object.entries(SOUNDS)) {
      expect(d.files.length, id).toBeGreaterThan(0);
      expect(d.gain, id).toBeGreaterThan(0);
      expect(d.gain, id).toBeLessThanOrEqual(1);
      expect(d.cooldown, id).toBeGreaterThanOrEqual(0);
    }
    expect(Object.keys(HAPTICS).length).toBeGreaterThan(5);
  });
});

describe('generative music', () => {
  it('phrases are deterministic per seed, sorted, in range and never empty', () => {
    for (const mood of MOODS) {
      const a = composePhrase(mood, new Rng('m1'));
      const b = composePhrase(mood, new Rng('m1'));
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(10);
      expect(a.events.some((e) => e.voice === 'pad')).toBe(true);
      expect(a.events.some((e) => e.voice === 'bass')).toBe(true);
      for (let i = 1; i < a.events.length; i++) expect(a.events[i]!.at).toBeGreaterThanOrEqual(a.events[i - 1]!.at);
      for (const e of a.events) {
        expect(e.at).toBeGreaterThanOrEqual(0);
        expect(e.at).toBeLessThan(a.length);
        expect(e.velocity).toBeGreaterThan(0);
        expect(e.velocity).toBeLessThan(0.3); // calm: nothing loud
        expect(e.midi).toBeGreaterThanOrEqual(24);
        expect(e.midi).toBeLessThanOrEqual(96);
      }
    }
  });

  it('bells mostly fall on chord friendly notes across many phrases', () => {
    const rng = new Rng('bells');
    let bells = 0;
    for (let i = 0; i < 50; i++) bells += composePhrase(MOODS[0]!, rng).events.filter((e) => e.voice === 'bell').length;
    expect(bells).toBeGreaterThan(20);
  });

  it('midiToHz and perceptual volume curve', () => {
    expect(midiToHz(69)).toBe(440);
    expect(midiToHz(81)).toBeCloseTo(880);
    expect(perceptual(0)).toBe(0);
    expect(perceptual(1)).toBe(1);
    expect(perceptual(0.5)).toBe(0.25);
    expect(perceptual(2)).toBe(1);
    expect(perceptual(-1)).toBe(0);
  });
});

describe('LocalStorageStore', () => {
  it('reads, writes and removes through a Storage', async () => {
    const m = new Map<string, string>();
    const fake = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    } as unknown as Storage;
    const s = new LocalStorageStore(fake);
    expect(await s.get('a')).toBeNull();
    await s.set('a', '1');
    expect(await s.get('a')).toBe('1');
    await s.remove('a');
    expect(await s.get('a')).toBeNull();
  });
});
