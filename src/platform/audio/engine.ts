/**
 * Web Audio engine: sound effects, ambience layers and generative music on
 * separate buses with smooth volume changes. Runs the same in a Capacitor
 * WebView (Android/iOS) and a browser.
 *
 * Mobile notes
 * - Audio must be unlocked by a user gesture: call `unlock()` from the first
 *   tap (the facade does this for you via `app.audio.unlock()`).
 * - Call `suspend()` when the app goes to background and `resume()` on return,
 *   unless the soundscape is meant to keep playing (sleep sounds).
 * - Ambience buffers are decoded lazily and released after a minute off, so
 *   memory stays low even with many layers available.
 */
import type { AmbienceId, Settings } from '../../engine/meta/settings';
import { AMBIENCE, SOUNDS, allSfxFiles, type SoundId } from './manifest';
import { hasOwn } from '../../engine/core/util';
import { GenerativeMusic } from './music';

export interface PlayOptions {
  /** Extra gain multiplier 0..1. */
  gain?: number;
  /** Fixed playback rate (overrides random pitch). */
  rate?: number;
  /** Stereo pan -1..1. */
  pan?: number;
  /** Seconds from now. */
  delay?: number;
}

export interface AudioEngineOptions {
  baseUrl?: string;
  /** For tests: supply a fake context. */
  createContext?: () => AudioContext;
  fetchFn?: (url: string) => Promise<ArrayBuffer>;
  now?: () => number;
}

interface AmbienceLayer {
  gain: GainNode;
  source: AudioBufferSourceNode | null;
  level: number;
  stopTimer: ReturnType<typeof setTimeout> | null;
  releaseTimer: ReturnType<typeof setTimeout> | null;
}

const RAMP = 0.08; // seconds, for bus volume changes

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private ambienceBus!: GainNode;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private lastPlayed = new Map<SoundId, number>();
  private layers = new Map<AmbienceId, AmbienceLayer>();
  private music: GenerativeMusic | null = null;
  private ext: '.ogg' | '.m4a' = '.ogg';
  private settings: Settings | null = null;
  private sleepTimer: ReturnType<typeof setTimeout> | null = null;
  private baseUrl: string;
  private fetchFn: (url: string) => Promise<ArrayBuffer>;
  private now: () => number;
  private createContext: () => AudioContext;
  /** Called when a sleep timer finishes. */
  onSleep: (() => void) | null = null;

  constructor(opts: AudioEngineOptions = {}) {
    this.baseUrl = opts.baseUrl ?? 'audio/';
    this.fetchFn = opts.fetchFn ?? (async (url) => (await fetch(url)).arrayBuffer());
    this.now = opts.now ?? (() => performance.now());
    this.createContext =
      opts.createContext ??
      (() => {
        const Ctor = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
          (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) throw new Error('Web Audio not supported');
        return new Ctor({ latencyHint: 'interactive' });
      });
    this.ext = pickExtension();
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  /** Create/resume the context. Call from a user gesture. Safe to call often. */
  async unlock(): Promise<boolean> {
    try {
      if (!this.ctx) this.build();
      if (this.ctx!.state !== 'running') await this.ctx!.resume();
      return this.ctx!.state === 'running';
    } catch (err) {
      console.warn('[stillwater] audio unavailable', err);
      return false;
    }
  }

  private build(): void {
    const ctx = this.createContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    // A soft limiter so stacked sounds never clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.25;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.ambienceBus = ctx.createGain();
    for (const bus of [this.sfxBus, this.musicBus, this.ambienceBus]) bus.connect(this.master);
    this.music = new GenerativeMusic(ctx, this.musicBus);
    if (this.settings) this.apply(this.settings);
  }

  /** Apply volumes, mute, ambience mix and music on/off from settings. */
  apply(settings: Settings): void {
    this.settings = settings;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const v = settings.volume;
    const set = (node: GainNode, value: number) => {
      node.gain.cancelScheduledValues(t);
      node.gain.setTargetAtTime(perceptual(value), t, RAMP);
    };
    set(this.master, settings.muted ? 0 : v.master);
    set(this.sfxBus, v.sfx);
    set(this.musicBus, v.music);
    set(this.ambienceBus, v.ambience);
    for (const [id, level] of Object.entries(settings.ambienceMix) as [AmbienceId, number][]) this.setLayer(id, level);
    if (settings.musicEnabled && v.music > 0 && !settings.muted) this.music?.start();
    else this.music?.stop();
  }

  /** Decode the sound effects up front so the first tap is instant. */
  async preloadSfx(): Promise<void> {
    await Promise.all(allSfxFiles().map((f) => this.load(`sfx/${f}`)));
  }

  private load(stem: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(stem);
    if (!p) {
      p = (async () => {
        if (!this.ctx) return null;
        try {
          const data = await this.fetchFn(`${this.baseUrl}${stem}${this.ext}`);
          return await this.ctx.decodeAudioData(data);
        } catch (err) {
          console.warn(`[stillwater] could not load ${stem}`, err);
          this.buffers.delete(stem); // allow a retry later
          return null;
        }
      })();
      this.buffers.set(stem, p);
    }
    return p;
  }

  /** Fire-and-forget sound effect. Returns false when skipped. */
  play(id: SoundId, opts: PlayOptions = {}): boolean {
    const def = hasOwn(SOUNDS, id) ? SOUNDS[id] : undefined;
    const ctx = this.ctx;
    if (!def || !ctx || ctx.state !== 'running' || this.settings?.muted) return false;
    const t = this.now();
    const prev = this.lastPlayed.get(id);
    if (prev !== undefined && t - prev < def.cooldown) return false;
    this.lastPlayed.set(id, t);
    const file = def.files[Math.floor(Math.random() * def.files.length)]!;
    void this.load(`sfx/${file}`).then((buf) => {
      if (!buf || !this.ctx) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const semis = (Math.random() * 2 - 1) * def.pitchSpread;
      src.playbackRate.value = opts.rate ?? 2 ** (semis / 12);
      const g = this.ctx.createGain();
      g.gain.value = def.gain * (opts.gain ?? 1);
      let node: AudioNode = g;
      if (opts.pan && typeof this.ctx.createStereoPanner === 'function') {
        const p = this.ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, opts.pan));
        g.connect(p);
        node = p;
      }
      node.connect(this.sfxBus);
      src.connect(g);
      src.onended = () => {
        src.disconnect();
        g.disconnect();
        if (node !== g) node.disconnect();
      };
      src.start(this.ctx.currentTime + Math.max(0, opts.delay ?? 0));
    });
    return true;
  }

  // ---- ambience -----------------------------------------------------------

  /** Fade one ambience layer to a level (0 = off). */
  setLayer(id: AmbienceId, level: number): void {
    const ctx = this.ctx;
    const def = hasOwn(AMBIENCE, id) ? AMBIENCE[id] : undefined;
    if (!ctx || !def) return;
    const target = Math.max(0, Math.min(1, level)) * def.gain;
    let layer = this.layers.get(id);
    if (!layer) {
      if (target === 0) return;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.ambienceBus);
      layer = { gain, source: null, level: 0, stopTimer: null, releaseTimer: null };
      this.layers.set(id, layer);
    }
    const l = layer;
    if (l.stopTimer) clearTimeout(l.stopTimer);
    if (l.releaseTimer) clearTimeout(l.releaseTimer);
    l.stopTimer = l.releaseTimer = null;
    l.level = target;
    const t = ctx.currentTime;
    l.gain.gain.cancelScheduledValues(t);
    l.gain.gain.setTargetAtTime(perceptual(target), t, 0.6);
    if (target > 0 && !l.source) {
      void this.load(`ambience/${def.file}`).then((buf) => {
        if (!buf || !this.ctx || l.source || l.level === 0) return;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(l.gain);
        // Start at a random point so layers don't line up the same way each time.
        src.start(0, Math.random() * buf.duration);
        l.source = src;
      });
    } else if (target === 0) {
      l.stopTimer = setTimeout(() => {
        l.source?.stop();
        l.source?.disconnect();
        l.source = null;
      }, 4000);
      l.releaseTimer = setTimeout(() => this.buffers.delete(`ambience/${def.file}`), 60_000);
    }
  }

  activeLayers(): AmbienceId[] {
    return [...this.layers.entries()].filter(([, l]) => l.level > 0).map(([id]) => id);
  }

  // ---- sleep timer ----------------------------------------------------------

  /** Fade everything out after `minutes` (0 cancels). */
  setSleepTimer(minutes: number): void {
    if (this.sleepTimer) clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    if (!minutes || minutes <= 0) return;
    this.sleepTimer = setTimeout(() => {
      this.sleepTimer = null;
      this.fadeOutAll(30);
      this.onSleep?.();
    }, minutes * 60_000);
  }

  fadeOutAll(seconds = 3): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.music?.stop(seconds);
    for (const id of this.layers.keys()) {
      const l = this.layers.get(id)!;
      const t = ctx.currentTime;
      l.gain.gain.cancelScheduledValues(t);
      l.gain.gain.setValueAtTime(l.gain.gain.value, t);
      l.gain.gain.linearRampToValueAtTime(0, t + seconds);
      l.level = 0;
      l.stopTimer = setTimeout(() => {
        l.source?.stop();
        l.source = null;
      }, seconds * 1000 + 100);
    }
  }

  setMusicMood(id: string): void {
    this.music?.setMood(id);
  }

  async suspend(): Promise<void> {
    if (this.ctx?.state === 'running') await this.ctx.suspend();
  }

  async resume(): Promise<void> {
    if (this.ctx && this.ctx.state !== 'running') await this.ctx.resume();
  }
}

/** Slider position (0..1) to gain: squared curve sounds even to the ear. */
export function perceptual(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return c * c;
}

function pickExtension(): '.ogg' | '.m4a' {
  try {
    const a = typeof Audio !== 'undefined' ? new Audio() : null;
    if (a && a.canPlayType('audio/ogg; codecs="vorbis"') !== '') return '.ogg';
    return '.m4a';
  } catch {
    return '.m4a';
  }
}
