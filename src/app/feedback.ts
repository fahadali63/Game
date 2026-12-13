/**
 * Maps engine events to sound + haptic feedback in one place, so every game
 * feels consistent and the frontend never has to choose sounds by hand.
 */
import type { GardenEvent } from '../engine/games/garden/garden';
import type { LanternEvent } from '../engine/games/lanterns/lanterns';
import type { MeadowEvent } from '../engine/games/meadow/meadow';
import type { SandEvent } from '../engine/games/sandstone/sandstone';
import type { TideEvent } from '../engine/games/tidepools/tidepools';
import type { HapticName } from '../platform/haptics';
import type { PlayOptions } from '../platform/audio/engine';
import type { SoundId } from '../platform/audio/manifest';

export interface Cue {
  sound?: SoundId;
  haptic?: HapticName;
  opts?: PlayOptions;
}

const none: Cue = {};

export function tideCue(e: TideEvent): Cue {
  switch (e.type) {
    case 'pour':
      return { sound: 'tide.pour', haptic: 'pour', opts: { gain: 0.6 + 0.1 * Math.min(4, e.move.amount) } };
    case 'poolComplete':
      return { sound: 'tide.poolComplete', haptic: 'complete' };
    case 'solved':
      return { sound: 'stinger.solved', haptic: 'success', opts: { delay: 0.35 } };
    case 'invalid':
      return { sound: 'ui.softNo', haptic: 'gentleNo' };
    case 'undo':
      return { sound: 'tide.clink', haptic: 'tap' };
    case 'restart':
      return { sound: 'ui.back', haptic: 'tap' };
  }
}

export function lanternCue(e: LanternEvent): Cue {
  switch (e.type) {
    case 'step':
      return { sound: 'lantern.tick', haptic: 'tick' };
    case 'backtrack':
      return { sound: 'lantern.tick', haptic: 'tick', opts: { rate: 0.85, gain: 0.6 } };
    case 'blocked':
      return { haptic: 'gentleNo' };
    case 'connect':
      return { sound: 'lantern.connect', haptic: 'connect' };
    case 'cut':
    case 'disconnect':
      return { sound: 'lantern.cut' };
    case 'solved':
      return { sound: 'stinger.solved', haptic: 'success', opts: { delay: 0.3 } };
    case 'hint':
      return { sound: 'ui.select', haptic: 'tap' };
    case 'undo':
    case 'restart':
      return { sound: 'ui.back', haptic: 'tap' };
  }
}

export function meadowCue(e: MeadowEvent): Cue {
  switch (e.type) {
    case 'sow':
      return { sound: 'meadow.sow', haptic: 'drop' };
    case 'full':
      return { sound: 'ui.softNo', haptic: 'gentleNo' };
    case 'move':
    case 'swap':
      return { sound: 'meadow.move', haptic: 'select' };
    case 'merge':
      // Higher tiers ring a little lower and fuller.
      return { sound: e.discovered ? 'stinger.chime' : 'meadow.merge', haptic: 'merge', opts: { rate: Math.max(0.75, 1.15 - e.tier * 0.03) } };
    case 'bouquet':
      return { sound: 'meadow.bouquet', haptic: 'success' };
    case 'compost':
      return { sound: 'meadow.move', haptic: 'tap', opts: { rate: 0.8 } };
    case 'invalid':
      return { haptic: 'gentleNo' };
    case 'undo':
      return { sound: 'ui.back', haptic: 'tap' };
  }
}

export function gardenCue(e: GardenEvent): Cue {
  switch (e.type) {
    case 'plant':
      return { sound: 'garden.plant', haptic: 'drop' };
    case 'water':
      return { sound: 'garden.water', haptic: 'pour' };
    case 'harvest':
      return { sound: e.firstBloom ? 'stinger.chime' : 'garden.harvest', haptic: 'complete' };
    case 'stage':
      return e.stage === 'bloom' ? { sound: 'garden.stage', haptic: 'tap' } : none;
    case 'unlockSpecies':
    case 'unlockPlot':
    case 'buyDecoration':
      return { sound: 'ui.reward', haptic: 'complete' };
    case 'invalid':
      return { sound: 'ui.softNo', haptic: 'gentleNo' };
  }
}

export function sandCue(e: SandEvent): Cue {
  switch (e.type) {
    case 'strokeStart':
      return e.tool === 'smooth' ? { haptic: 'tap' } : { haptic: 'tick' };
    case 'strokeMove':
      // Grainy texture: quiet rake grains, louder when moving faster.
      return { sound: 'sand.rake', haptic: 'tick', opts: { gain: 0.3 + 0.7 * e.speed } };
    case 'strokeEnd':
      return none;
    case 'place':
      return { sound: 'sand.stone', haptic: 'drop' };
    case 'move':
      return { sound: 'sand.pick', haptic: 'select' };
    case 'remove':
      return { sound: 'sand.pick', haptic: 'tap', opts: { rate: 0.8 } };
    case 'blocked':
      return { haptic: 'gentleNo' };
    case 'clear':
      return { sound: 'sand.rake', haptic: 'tap', opts: { rate: 0.7 } };
    case 'undo':
    case 'redo':
      return { sound: 'ui.tap', haptic: 'tap' };
    case 'saved':
      return { sound: 'ui.confirm', haptic: 'complete' };
    case 'loaded':
      return { sound: 'ui.open', haptic: 'tap' };
  }
}
