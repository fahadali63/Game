import { clamp01, isRecord } from '../core/util';

export const AMBIENCE_IDS = ['rain', 'window', 'wind', 'waves', 'stream', 'birds', 'crickets'] as const;
export type AmbienceId = (typeof AMBIENCE_IDS)[number];

export type HapticStrength = 'off' | 'soft' | 'normal';
export type ColorScheme = 'system' | 'dark' | 'light';

export interface Settings {
  volume: { master: number; music: number; sfx: number; ambience: number };
  muted: boolean;
  musicEnabled: boolean;
  /** Levels per ambience layer, 0 = off. Mixed live in the soundscape. */
  ambienceMix: Record<AmbienceId, number>;
  haptics: HapticStrength;
  colorScheme: ColorScheme;
  theme: string;
  reducedMotion: boolean;
  /** Show symbols on colours for colour-blind friendly play. */
  colorSymbols: boolean;
  /** Hide move counters and numbers entirely. */
  zenMode: boolean;
  leftHanded: boolean;
  /** Minutes; 0 = no sleep timer for the soundscape. */
  sleepTimer: number;
  /** Optional gentle "your garden has bloomed" notice. Off by default. */
  bloomReminders: boolean;
  /** Keep the screen awake while breathing / listening. */
  keepAwake: boolean;
}

export function defaultSettings(): Settings {
  return {
    volume: { master: 0.8, music: 0.5, sfx: 0.8, ambience: 0.6 },
    muted: false,
    musicEnabled: true,
    ambienceMix: { rain: 0.5, window: 0, wind: 0, waves: 0, stream: 0, birds: 0.25, crickets: 0 },
    haptics: 'normal',
    colorScheme: 'system',
    theme: 'tide',
    reducedMotion: false,
    colorSymbols: false,
    zenMode: false,
    leftHanded: false,
    sleepTimer: 0,
    bloomReminders: false,
    keepAwake: true,
  };
}

/** Merge untrusted data over defaults, keeping only valid values. */
export function sanitizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!isRecord(raw)) return d;
  const num01 = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : fallback);
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  const vol = isRecord(raw.volume) ? raw.volume : {};
  const mix = isRecord(raw.ambienceMix) ? raw.ambienceMix : {};
  return {
    volume: {
      master: num01(vol.master, d.volume.master),
      music: num01(vol.music, d.volume.music),
      sfx: num01(vol.sfx, d.volume.sfx),
      ambience: num01(vol.ambience, d.volume.ambience),
    },
    muted: bool(raw.muted, d.muted),
    musicEnabled: bool(raw.musicEnabled, d.musicEnabled),
    ambienceMix: Object.fromEntries(AMBIENCE_IDS.map((id) => [id, num01(mix[id], d.ambienceMix[id])])) as Record<AmbienceId, number>,
    haptics: raw.haptics === 'off' || raw.haptics === 'soft' || raw.haptics === 'normal' ? raw.haptics : d.haptics,
    colorScheme: raw.colorScheme === 'dark' || raw.colorScheme === 'light' || raw.colorScheme === 'system' ? raw.colorScheme : d.colorScheme,
    theme: typeof raw.theme === 'string' && raw.theme.length < 40 ? raw.theme : d.theme,
    reducedMotion: bool(raw.reducedMotion, d.reducedMotion),
    colorSymbols: bool(raw.colorSymbols, d.colorSymbols),
    zenMode: bool(raw.zenMode, d.zenMode),
    leftHanded: bool(raw.leftHanded, d.leftHanded),
    sleepTimer: typeof raw.sleepTimer === 'number' && [0, 15, 30, 45, 60, 90, 120].includes(raw.sleepTimer) ? raw.sleepTimer : d.sleepTimer,
    bloomReminders: bool(raw.bloomReminders, d.bloomReminders),
    keepAwake: bool(raw.keepAwake, d.keepAwake),
  };
}

export const SLEEP_TIMER_OPTIONS = [0, 15, 30, 45, 60, 90, 120] as const;
