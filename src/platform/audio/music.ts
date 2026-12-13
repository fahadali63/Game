/**
 * Generative ambient music. Never loops: slow pad chords drift through a calm
 * progression while sparse bell-like notes fall from a pentatonic scale.
 * The composition logic (`composePhrase`) is pure and testable; the player
 * turns it into Web Audio nodes.
 */
import { Rng } from '../../engine/core/rng';

export interface NoteEvent {
  /** Seconds from phrase start. */
  at: number;
  midi: number;
  duration: number;
  velocity: number;
  voice: 'pad' | 'bell' | 'bass';
}

export interface MusicMood {
  id: string;
  name: string;
  tempo: number; // beats per minute, slow
  /** Chords as MIDI note sets, cycled with small random choices. */
  chords: number[][];
  /** Scale for bells. */
  scale: number[];
  bellDensity: number; // 0..1
}

export const MOODS: readonly MusicMood[] = [
  {
    id: 'still',
    name: 'Still water',
    tempo: 56,
    chords: [
      [48, 55, 60, 64, 67], // C maj9-ish
      [45, 52, 57, 60, 64], // A min
      [41, 48, 53, 57, 60, 64], // F maj7
      [43, 50, 55, 59, 62], // G
    ],
    scale: [72, 74, 76, 79, 81, 84, 86, 88],
    bellDensity: 0.35,
  },
  {
    id: 'night',
    name: 'Night garden',
    tempo: 50,
    chords: [
      [50, 57, 62, 65, 69], // D min
      [46, 53, 58, 62, 65], // Bb maj
      [43, 50, 55, 58, 62], // G min
      [45, 52, 57, 61, 64], // A
    ],
    scale: [74, 77, 79, 81, 84, 86, 89],
    bellDensity: 0.25,
  },
  {
    id: 'dawn',
    name: 'First light',
    tempo: 60,
    chords: [
      [50, 57, 62, 66, 69], // D maj
      [47, 54, 59, 62, 66], // B min
      [43, 50, 55, 59, 62, 66], // G maj7
      [45, 52, 57, 61, 64], // A
    ],
    scale: [74, 76, 78, 81, 83, 86, 88],
    bellDensity: 0.45,
  },
];

/** One phrase = 4 chords, each held for `barsPerChord` bars of 4 beats. */
export function composePhrase(mood: MusicMood, rng: Rng, barsPerChord = 2): { events: NoteEvent[]; length: number } {
  const beat = 60 / mood.tempo;
  const chordLen = beat * 4 * barsPerChord;
  const events: NoteEvent[] = [];
  // Start on the tonic most of the time, then wander.
  let ci = rng.chance(0.7) ? 0 : rng.int(0, mood.chords.length - 1);
  for (let c = 0; c < 4; c++) {
    const chord = mood.chords[ci]!;
    const t0 = c * chordLen;
    // Pad: 3-4 chord tones, slight timing spread so it breathes.
    const tones = rng.shuffle(chord.slice(1)).slice(0, rng.int(3, 4));
    for (const m of tones) events.push({ at: t0 + rng.next() * 0.4, midi: m, duration: chordLen + 1.5, velocity: 0.16 + rng.next() * 0.05, voice: 'pad' });
    events.push({ at: t0, midi: chord[0]! - 12, duration: chordLen + 1, velocity: 0.18, voice: 'bass' });
    // Bells on some off-beats, mostly chord-friendly scale tones.
    for (let b = 0; b < 4 * barsPerChord; b++) {
      if (!rng.chance(mood.bellDensity * (b % 2 === 0 ? 0.6 : 0.35))) continue;
      const friendly = mood.scale.filter((n) => chord.some((x) => (n - x) % 12 === 0));
      const pool = friendly.length > 0 && rng.chance(0.7) ? friendly : mood.scale;
      events.push({ at: t0 + b * beat + rng.next() * 0.08, midi: rng.pick(pool), duration: 3.5, velocity: 0.1 + rng.next() * 0.08, voice: 'bell' });
    }
    // Step to a neighbouring chord, rarely jump.
    ci = rng.chance(0.75) ? (ci + 1) % mood.chords.length : rng.int(0, mood.chords.length - 1);
  }
  return { events: events.sort((a, b) => a.at - b.at), length: chordLen * 4 };
}

export const midiToHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

/** Plays phrases back to back with a lookahead scheduler. */
export class GenerativeMusic {
  private rng = new Rng(Rng.randomSeed());
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextPhraseAt = 0;
  private reverb: ConvolverNode | null = null;
  private out: GainNode;
  mood: MusicMood = MOODS[0]!;

  constructor(
    private ctx: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // Gentle low-pass keeps the whole bed warm and unobtrusive.
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 3200;
    this.out.connect(tone);
    tone.connect(destination);
    try {
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = makeImpulse(ctx, 3.5, 2.2);
      const wet = ctx.createGain();
      wet.gain.value = 0.45;
      this.reverb.connect(wet);
      wet.connect(tone);
    } catch {
      this.reverb = null;
    }
  }

  get playing(): boolean {
    return this.timer !== null;
  }

  setMood(id: string): void {
    this.mood = MOODS.find((m) => m.id === id) ?? this.mood;
  }

  start(fadeSeconds = 4): void {
    if (this.timer) return;
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(1, now + fadeSeconds);
    this.nextPhraseAt = now + 0.2;
    const tick = () => {
      // Keep ~6 s of music scheduled ahead.
      while (this.nextPhraseAt < this.ctx.currentTime + 6) {
        const { events, length } = composePhrase(this.mood, this.rng);
        for (const e of events) this.schedule(e, this.nextPhraseAt);
        this.nextPhraseAt += length;
      }
    };
    tick();
    this.timer = setInterval(tick, 1000);
  }

  stop(fadeSeconds = 3): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + fadeSeconds);
  }

  private schedule(e: NoteEvent, phraseStart: number): void {
    const ctx = this.ctx;
    const t = phraseStart + e.at;
    if (t < ctx.currentTime) return;
    const env = ctx.createGain();
    env.gain.value = 0;
    env.connect(this.out);
    if (this.reverb) env.connect(this.reverb);
    const hz = midiToHz(e.midi);
    const oscs: OscillatorNode[] = [];
    if (e.voice === 'pad') {
      for (const detune of [-6, 0, 7]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = hz;
        o.detune.value = detune;
        oscs.push(o);
      }
      const attack = 2.2,
        release = 2.5;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(e.velocity / 3, t + attack);
      env.gain.setValueAtTime(e.velocity / 3, t + Math.max(attack, e.duration - release));
      env.gain.linearRampToValueAtTime(0, t + e.duration);
    } else if (e.voice === 'bass') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = hz;
      oscs.push(o);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(e.velocity, t + 1.5);
      env.gain.linearRampToValueAtTime(0, t + e.duration);
    } else {
      // Bell: sine + soft octave partial, quick attack, long exponential decay.
      for (const [mult, type] of [
        [1, 'sine'],
        [2.01, 'sine'],
      ] as const) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = hz * mult;
        oscs.push(o);
      }
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(e.velocity, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + e.duration);
    }
    for (const o of oscs) {
      o.connect(env);
      o.start(t);
      o.stop(t + e.duration + 0.1);
    }
    oscs[0]!.onended = () => env.disconnect();
  }
}

/** Synthetic room impulse: decaying stereo noise. */
export function makeImpulse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  const rng = new Rng('impulse');
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) data[i] = (rng.next() * 2 - 1) * (1 - i / len) ** decay;
  }
  return buf;
}
