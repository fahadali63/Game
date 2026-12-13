/**
 * Every sound the app can play. Files live in public/audio and are built by
 * tools/build-audio.sh from CC0 sources (see CREDITS.md). Each file exists as
 * .ogg (Android/Chrome) and .m4a (iOS/Safari); the engine picks what plays.
 */
import type { AmbienceId } from '../../engine/meta/settings';

export interface SoundDef {
  /** File stems in public/audio/sfx; one is chosen at random each play. */
  files: string[];
  /** Linear gain 0..1 on top of the SFX bus. */
  gain: number;
  /** Random pitch spread in semitones (+/-), so repeats never sound robotic. */
  pitchSpread: number;
  /** Minimum ms between plays (prevents machine-gun repeats on fast input). */
  cooldown: number;
}

const s = (files: string[], gain = 1, pitchSpread = 0.6, cooldown = 30): SoundDef => ({ files, gain, pitchSpread, cooldown });

export const SOUNDS = {
  // UI
  'ui.tap': s(['ui-tap'], 0.7, 0.4, 40),
  'ui.select': s(['ui-select'], 0.7, 0.3),
  'ui.toggle': s(['ui-toggle'], 0.7, 0.2),
  'ui.open': s(['ui-open'], 0.6, 0.2, 120),
  'ui.close': s(['ui-close'], 0.6, 0.2, 120),
  'ui.back': s(['ui-back'], 0.6, 0.2, 120),
  'ui.confirm': s(['ui-confirm'], 0.8, 0),
  'ui.softNo': s(['ui-soft-no'], 0.5, 0.3, 150),
  'ui.reward': s(['ui-reward'], 0.9, 0, 200),
  // Tide Pools
  'tide.pick': s(['glass-1', 'glass-2', 'glass-3', 'glass-4', 'glass-5'], 0.7, 1.5),
  'tide.pour': s(['water-pour-1', 'water-pour-2', 'water-pour-3'], 0.8, 1, 120),
  'tide.clink': s(['glass-1', 'glass-2', 'glass-3', 'glass-4', 'glass-5'], 0.5, 2, 40),
  'tide.poolComplete': s(['pool-complete'], 0.8, 0.5, 100),
  // Lantern Links
  'lantern.tick': s(['lantern-tick-1', 'lantern-tick-2'], 0.5, 2, 25),
  'lantern.connect': s(['lantern-connect-1', 'lantern-connect-2'], 0.8, 0, 80),
  'lantern.cut': s(['lantern-cut'], 0.5, 1, 120),
  // Meadow
  'meadow.sow': s(['rustle-1', 'rustle-2', 'rustle-3'], 0.7, 1),
  'meadow.move': s(['rustle-1', 'rustle-2', 'rustle-3'], 0.5, 1.5),
  'meadow.merge': s(['bloom-4', 'bloom-5', 'bloom-7'], 0.8, 0),
  'meadow.bouquet': s(['chime'], 0.8, 0, 300),
  // Garden
  'garden.plant': s(['rustle-1', 'rustle-2', 'rustle-3'], 0.8, 0.8),
  'garden.water': s(['water-sprinkle', 'water-pour-1'], 0.7, 1, 150),
  'garden.harvest': s(['harvest'], 0.9, 0.3, 150),
  'garden.stage': s(['bloom-4'], 0.5, 0.5, 300),
  // Sand & Stone
  'sand.rake': s(['rake-1', 'rake-2', 'rake-3'], 0.45, 2, 70),
  'sand.stone': s(['stone-1', 'stone-2', 'stone-3'], 0.8, 1),
  'sand.pick': s(['stone-pick'], 0.6, 1),
  // Breathe
  'breathe.bowl': s(['bowl'], 0.8, 0, 500),
  'breathe.cue': s(['breath-cue'], 0.5, 0, 300),
  // Stingers
  'stinger.solved': s(['solved'], 0.85, 0, 800),
  'stinger.chime': s(['chime'], 0.8, 0, 500),
  'stinger.end': s(['session-end'], 0.8, 0, 800),
} satisfies Record<string, SoundDef>;

export type SoundId = keyof typeof SOUNDS;

export const AMBIENCE: Record<AmbienceId, { file: string; name: string; gain: number }> = {
  rain: { file: 'rain', name: 'Soft rain', gain: 1 },
  window: { file: 'window', name: 'Rain on the window', gain: 1 },
  wind: { file: 'wind', name: 'Wind in the grass', gain: 1 },
  waves: { file: 'waves', name: 'Ocean waves', gain: 0.9 },
  stream: { file: 'stream', name: 'Forest stream', gain: 0.9 },
  birds: { file: 'birds', name: 'Morning birds', gain: 0.85 },
  crickets: { file: 'crickets', name: 'Night crickets', gain: 0.85 },
};

export function allSfxFiles(): string[] {
  return [...new Set(Object.values(SOUNDS).flatMap((d) => d.files))];
}
