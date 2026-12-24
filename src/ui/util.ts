import { app, go, toast } from './state';
import { openOver } from './games/colorcalm';
import type { GameId } from '../index';

export interface GameInfo {
  id: GameId;
  name: string;
  art: string | null;
  blurb: string;
  how: [string, string][];
}
export const GAMES: Record<GameId, GameInfo> = {
  tidepools: {
    id: 'tidepools', name: 'Tide Pools', art: 'tide-pools', blurb: 'Sort the sea glass so every pool holds one colour.',
    how: [['Tap a pool', 'Its top run of sea glass lifts up.'], ['Tap another pool', 'Glass pours onto a matching colour or an empty pool.'], ['Sort every pool', 'Each pool ends up holding one colour.']],
  },
  lanterns: {
    id: 'lanterns', name: 'Lantern Links', art: 'lantern-links', blurb: 'Connect each pair of lanterns. Fill every cell for a perfect glow.',
    how: [['Drag from a lantern', 'A ribbon of light follows your finger.'], ['Reach its twin', 'Both lanterns light when they are joined.'], ['Fill the board', 'Cover every cell for a perfect glow, if you like.']],
  },
  starlight: {
    id: 'starlight', name: 'Starlight', art: 'starlight', blurb: 'Fill the sky from the number clues. Each puzzle reveals a picture.',
    how: [['Read the numbers', 'They count the stars sitting together in each line.'], ['Tap or drag to place stars', 'Switch to Dark to mark cells you know are empty.'], ['Reveal the picture', 'Constellations you find are kept in your album.']],
  },
  tiles: {
    id: 'tiles', name: 'Tile Garden', art: 'tile-garden', blurb: 'Match free tiles in pairs. Every deal can be cleared, and shuffles are free.',
    how: [['Find a free tile', 'Nothing on top, and one side open.'], ['Match its pair', 'Blossoms match any blossom, and skies any sky.'], ['Shuffle any time', 'It is free, and you can undo it.']],
  },
  meadow: {
    id: 'meadow', name: 'Merge Meadow', art: 'merge-meadow', blurb: 'Merge two of the same plant to grow the next one.',
    how: [['Sow a seed', 'It lands in an empty patch.'], ['Drag onto a match', 'Two of the same plant grow into the next.'], ['Make room', 'Return a plant to the soil whenever you like.']],
  },
  garden: {
    id: 'garden', name: 'Pocket Garden', art: 'pocket-garden', blurb: 'Plant a seed and come back whenever you like.',
    how: [['Plant a seed', 'Tap an empty plot and choose a packet.'], ['Water it, if you like', 'Watered plants grow twice as fast.'], ['Harvest the bloom', 'Blooms wait for you and never wilt.']],
  },
  koi: {
    id: 'koi', name: 'Koi Pond', art: 'koi-pond', blurb: 'A quiet pond where koi grow slowly.',
    how: [['Welcome a koi', 'The first one is free.'], ['Feed it, if you like', 'Fed koi grow twice as fast for an hour.'], ['Collect ripples', 'The pond gathers a few petals while you are away.']],
  },
  sandstone: {
    id: 'sandstone', name: 'Sand & Stone', art: 'sand-stone', blurb: 'Rake the sand, place a stone.',
    how: [['Drag to rake', 'Choose a rake below the tray.'], ['Place stones', 'Drag a stone to move it. Two fingers turn it.'], ['Keep it', 'Save a garden to your gallery.']],
  },
  colorcalm: {
    id: 'colorcalm', name: 'Color Calm', art: 'color-calm', blurb: 'No wrong colours, only yours.',
    how: [['Choose a colour', 'Tap a swatch under the picture.'], ['Tap a shape', 'It fills. Tap again to change it.'], ['Try Mirror', 'It paints matching petals together.']],
  },
  breathe: { id: 'breathe', name: 'Breathe', art: null, blurb: 'Find a rhythm that suits you.', how: [] },
  soundscape: { id: 'soundscape', name: 'Soundscape', art: null, blurb: 'Mix your own quiet.', how: [] },
};
export type PuzzleId = 'tidepools' | 'lanterns' | 'starlight' | 'tiles';
export const PUZZLES: PuzzleId[] = ['tidepools', 'lanterns', 'starlight', 'tiles'];
export type DailyId = PuzzleId | 'colorcalm';
export const DAILIES: DailyId[] = ['tidepools', 'lanterns', 'starlight', 'tiles', 'colorcalm'];

export function ctl(id: PuzzleId) {
  return { tidepools: app.tide, lanterns: app.lanterns, starlight: app.starlight, tiles: app.tiles }[id];
}
export const levelOf = (id: PuzzleId): number => app.progress.levels[id];

/** True when this puzzle is open and part-played. */
export function inProgress(id: PuzzleId, mode: 'level' | 'daily'): boolean {
  const c = ctl(id);
  return c.mode === mode && !c.game.solved && (mode === 'daily' || c.level === levelOf(id)) && touched(id);
}
function touched(id: PuzzleId): boolean {
  if (id === 'tidepools') return app.tide.game.moveCount > 0;
  if (id === 'lanterns') return app.lanterns.game.paths.some((p) => p.length > 1);
  if (id === 'starlight') return app.starlight.game.cells.some((c) => c !== 'empty');
  return app.tiles.game.remaining < app.tiles.game.size;
}

export function playPuzzle(id: PuzzleId, mode: 'level' | 'daily'): void {
  const c = ctl(id);
  const same = c.mode === mode && !c.game.solved && (mode === 'daily' || c.level === levelOf(id));
  if (!same) mode === 'daily' ? c.playDaily() : c.playLevel();
  go(id);
}
export function nextLevel(id: PuzzleId): void {
  ctl(id).playLevel();
}
export function playDaily(id: DailyId): void {
  if (id !== 'colorcalm') return playPuzzle(id, 'daily');
  if (dailyColorOpen()) return go('paint');
  openOver(() => {
    app.colorcalm.openDaily();
    go('paint');
  });
}
/** Today's mandala is already on the easel and part-painted. */
export function dailyColorOpen(): boolean {
  const cur = app.save_.games.colorcalm.current as { daily?: string } | null | undefined;
  return cur?.daily === todayKey() && !app.colorcalm.game.complete;
}
export function dailyStatus(id: DailyId): 'done' | 'open' | 'new' {
  if (app.isDailyDone(id)) return 'done';
  if (id === 'colorcalm') return dailyColorOpen() && app.colorcalm.game.filledCount > 0 ? 'open' : 'new';
  return inProgress(id, 'daily') ? 'open' : 'new';
}
export function featuredDaily(): DailyId {
  const open = DAILIES.find((d) => dailyStatus(d) === 'open');
  if (open) return open;
  const day = Math.floor(new Date().setHours(12, 0, 0, 0) / 86_400_000);
  return DAILIES[(day + 1) % DAILIES.length]!;
}

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const plural = (n: number, one: string, many = `${one}s`): string => `${fmt(n)} ${n === 1 ? one : many}`;
export const fmt = (n: number): string => n.toLocaleString('en-US');
export const pct = (v: number): string => `${Math.round(v * 100)}%`;
export const shortDate = (ms: number): string => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** "About 20 min", "About 1 hr": always rounded, never a ticking countdown. */
export function about(ms: number): string {
  const m = ms / 60_000;
  if (m <= 1) return 'Any moment';
  const rounded = m < 10 ? Math.ceil(m) : Math.round(m / 5) * 5;
  if (rounded < 60) return `About ${rounded} min`;
  const h = m / 60;
  if (h < 36) return `About ${Math.round(h) || 1} hr`;
  return `About ${Math.round(h / 24)} days`;
}
export function hours(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m < 60 ? `${m} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0).replace('.0', '')} h`;
}
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth'];
export const ordinal = (i: number): string => ORD[i] ?? `number ${i + 1}`;

export function notEnough(cost: number): void {
  app.ui('ui.softNo', 'gentleNo');
  toast(`${plural(Math.max(1, cost - app.petals), 'more petal')} and it is yours. Any game earns some.`);
}
