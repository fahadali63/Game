/**
 * Stillwater app facade: the one object the frontend talks to.
 *
 *   const app = await createStillwater();
 *   app.tide.pour(0, 3);            // game actions return engine events
 *   app.events.on('change', render) // re-render when anything changes
 *
 * Every action here: runs the engine, plays matching sound + haptic, pays
 * petals, updates stats and milestones, and schedules a save. The frontend
 * only renders state and forwards input.
 */
import { Emitter } from '../engine/core/events';
import { systemClock, type Clock } from '../engine/core/time';
import { BREATH_BY_ID, breathAt, phaseChangesBetween, type BreathFrame, type BreathPattern } from '../engine/breathe/breathe';
import { DECORATIONS, GardenGame, SPECIES, type GardenEvent } from '../engine/games/garden/garden';
import { LanternGame, generateLanternPuzzle, lanternParamsForLevel as lanternParams, type LanternEvent } from '../engine/games/lanterns/lanterns';
import { MeadowGame, DEFAULT_MEADOW, type MeadowEvent } from '../engine/games/meadow/meadow';
import { SandGallery, SandStoneGame, OBJECT_KINDS, emptyGarden, type ObjectKind, type RakeTool, type SandEvent, type SandTheme } from '../engine/games/sandstone/sandstone';
import { TidePoolsGame, generateTidePuzzle, tideParamsForLevel as tideParams, type TideEvent } from '../engine/games/tidepools/tidepools';
import {
  DAILY_REWARD,
  THEMES,
  Wallet,
  checkMilestones,
  dailySeed,
  isDailyDone,
  markDailyDone,
  recordVisit,
  type GameId,
  type Milestone,
} from '../engine/meta/progress';
import { sanitizeSettings, type AmbienceId, type Settings } from '../engine/meta/settings';
import { SaveStore, type LoadSource, type SaveData } from '../engine/save/store';
import { dayKey } from '../engine/core/time';
import { AudioEngine } from '../platform/audio/engine';
import type { SoundId } from '../platform/audio/manifest';
import { HapticsPlayer, createDefaultHaptics, type HapticName, type HapticsDriver } from '../platform/haptics';
import { createDefaultStore, type KeyValueStore } from '../platform/storage';
import { albumCue, gardenCue, lanternCue, meadowCue, sandCue, tideCue, type Cue } from './feedback';
import { Album, type AlbumEvent } from '../engine/meta/album';
import { ALBUM_SECTIONS, type AlbumSectionId } from './album';
import { ColorCalmController, KoiController, StarlightController, TilesController } from './newgames';
import { CONSTELLATIONS } from '../engine/games/starlight/starlight';

export interface StillwaterOptions {
  storage?: KeyValueStore;
  haptics?: HapticsDriver;
  /** Pass null to run silently (tests, or no Web Audio). */
  audio?: AudioEngine | null;
  clock?: Clock;
  saveDebounceMs?: number;
}

export type RewardReason = 'solve' | 'pure' | 'perfect' | 'daily' | 'merge' | 'bouquet' | 'compost' | 'harvest' | 'milestone' | 'breathe' | 'grow' | 'ripples' | 'album';

export interface AppEvents extends Record<string, unknown> {
  /** Something changed: re-render. */
  change: { game: GameId | 'app' };
  reward: { amount: number; reason: RewardReason; game: GameId | 'app' };
  milestone: Milestone;
  /** Every cue played, for frontends that want to sync visuals to sound. */
  cue: Cue;
  /** The save could not be written (storage full, etc). */
  saveError: { errors: number };
  /** Bedtime: the sleep timer finished. */
  sleep: Record<string, never>;
  /** Something new went into the album (show a soft toast), or a section was completed. */
  album: AlbumEvent;
}

export const SOLVE_REWARD = { tidepools: (colors: number) => 3 + Math.floor(colors / 2), lanterns: (pairs: number) => 3 + Math.floor(pairs / 2) };
export const PURE_BONUS = 2;
export const PERFECT_BONUS = 3;

export async function createStillwater(opts: StillwaterOptions = {}): Promise<Stillwater> {
  const store = new SaveStore(opts.storage ?? createDefaultStore(), opts.saveDebounceMs);
  const clock = opts.clock ?? systemClock;
  const { data, source } = await store.load(clock.now());
  const audio = opts.audio === undefined ? safeAudio() : opts.audio;
  const app = new Stillwater(data, source, store, clock, new HapticsPlayer(opts.haptics ?? createDefaultHaptics(), () => clock.now()), audio);
  return app;
}

function safeAudio(): AudioEngine | null {
  try {
    return new AudioEngine();
  } catch {
    return null;
  }
}

export class Stillwater {
  readonly events = new Emitter<AppEvents>();
  readonly wallet: Wallet;
  readonly tide: TideController;
  readonly lanterns: LanternController;
  readonly meadow: MeadowController;
  readonly garden: GardenController;
  readonly sand: SandController;
  readonly breathe: BreatheController;
  readonly soundscape: SoundscapeController;
  readonly starlight: StarlightController;
  readonly koi: KoiController;
  readonly colorcalm: ColorCalmController;
  readonly tiles: TilesController;
  readonly album: Album;
  private session: { game: GameId; since: number } | null = null;

  constructor(
    private data: SaveData,
    /** Where the save came from; 'backup' means the main save was damaged and recovered. */
    readonly loadedFrom: LoadSource,
    private store: SaveStore,
    readonly clock: Clock,
    readonly haptics: HapticsPlayer,
    readonly audio: AudioEngine | null,
  ) {
    this.wallet = new Wallet(data.progress);
    this.store.onWriteError = (errors) => this.events.emit('saveError', { errors });
    this.haptics.strength = data.settings.haptics;
    this.audio?.apply(data.settings);
    if (this.audio) this.audio.onSleep = () => this.events.emit('sleep', {});
    this.tide = new TideController(this);
    this.lanterns = new LanternController(this);
    this.meadow = new MeadowController(this);
    this.garden = new GardenController(this);
    this.sand = new SandController(this);
    this.breathe = new BreatheController(this);
    this.soundscape = new SoundscapeController(this);
    this.album = new Album(ALBUM_SECTIONS, data.album);
    this.starlight = new StarlightController(this);
    this.koi = new KoiController(this);
    this.colorcalm = new ColorCalmController(this);
    this.tiles = new TilesController(this);
    this.backfillAlbum(false);
    recordVisit(data.progress, clock.now());
    this.garden.tick();
    this.koi.tick();
    this.checkMilestones();
    this.save();
  }

  // ---- state ---------------------------------------------------------------

  get settings(): Readonly<Settings> {
    return this.data.settings;
  }

  get progress(): Readonly<SaveData['progress']> {
    return this.data.progress;
  }

  get petals(): number {
    return this.wallet.balance;
  }

  /** Internal: game controllers read/write their save slots through this. */
  get save_(): SaveData {
    return this.data;
  }

  updateSettings(patch: Partial<Settings>): Settings {
    const merged = sanitizeSettings({ ...this.data.settings, ...patch, volume: { ...this.data.settings.volume, ...patch.volume }, ambienceMix: { ...this.data.settings.ambienceMix, ...patch.ambienceMix } });
    this.data.settings = merged;
    this.haptics.strength = merged.haptics;
    this.audio?.apply(merged);
    this.changed('app');
    return merged;
  }

  // ---- themes ---------------------------------------------------------------

  themes() {
    return THEMES.map((t) => ({ ...t, owned: this.data.progress.themes.includes(t.id), active: this.data.settings.theme === t.id }));
  }

  buyTheme(id: string): boolean {
    const t = THEMES.find((x) => x.id === id);
    if (!t || this.data.progress.themes.includes(id)) return false;
    if (!this.wallet.spend(t.cost)) {
      this.cue({ sound: 'ui.softNo', haptic: 'gentleNo' });
      return false;
    }
    this.data.progress.themes.push(id);
    this.cue({ sound: 'ui.reward', haptic: 'complete' });
    this.changed('app');
    return true;
  }

  setTheme(id: string): boolean {
    if (!this.data.progress.themes.includes(id)) return false;
    this.updateSettings({ theme: id });
    return true;
  }

  // ---- feedback & rewards ---------------------------------------------------

  /** Play a cue now (sound + haptic). */
  cue(c: Cue): void {
    if (c.sound) this.audio?.play(c.sound, c.opts);
    if (c.haptic) this.haptics.play(c.haptic);
    if (c.sound || c.haptic) this.events.emit('cue', c);
  }

  /** Convenience for UI chrome: buttons, toggles, sheets. */
  ui(sound: SoundId = 'ui.tap', haptic: HapticName = 'tap'): void {
    this.cue({ sound, haptic });
  }

  reward(amount: number, reason: RewardReason, game: GameId | 'app'): void {
    const got = this.wallet.earn(amount);
    if (got > 0) this.events.emit('reward', { amount: got, reason, game });
  }

  stats(game: GameId) {
    return this.data.progress.stats[game];
  }

  checkMilestones(): Milestone[] {
    const got = checkMilestones(
      this.data.progress,
      {
        meadowDiscovered: this.meadow.game.discovered.length,
        gardenSpeciesBloomed: Object.keys(this.garden.game.harvests).length,
        galleryCount: this.sand.gallery.items.length,
        constellations: this.starlight.game.discoveries.filter((id) => CONSTELLATION_IDS.has(id)).length,
        koiLegends: this.koi.game.discoveries.filter((id) => id.endsWith(':legend')).length,
        albumFound: this.album.foundCount,
        albumTotal: this.album.totalCount,
      },
      this.wallet,
    );
    for (const m of got) {
      this.events.emit('reward', { amount: m.reward, reason: 'milestone', game: 'app' });
      this.events.emit('milestone', m);
    }
    if (got.length) this.cue({ sound: 'stinger.chime', haptic: 'success', opts: { delay: 0.8 } });
    return got;
  }

  /** Daily puzzle bookkeeping; returns true if this completion paid the daily reward. */
  completeDaily(game: GameId): boolean {
    if (!markDailyDone(this.data.progress, game, this.clock.now())) return false;
    this.reward(DAILY_REWARD, 'daily', game);
    return true;
  }

  isDailyDone(game: GameId): boolean {
    return isDailyDone(this.data.progress, game, this.clock.now());
  }

  // ---- album -----------------------------------------------------------------

  /**
   * Record a find in the album. Repeats and unknown ids are ignored, so game
   * controllers can call this for every relevant event.
   */
  discover(section: AlbumSectionId, id: string | number): AlbumEvent[] {
    const events = this.album.record(section, id, this.clock.now());
    this.handleAlbum(events, true);
    return events;
  }

  private handleAlbum(events: AlbumEvent[], announce: boolean): void {
    if (!events.length) return;
    for (const e of events) {
      if (e.type === 'sectionComplete') this.reward(e.petals, 'album', 'app');
      if (announce) {
        this.cue(albumCue(e));
        this.events.emit('album', e);
      }
    }
    this.data.album = this.album.toSave();
  }

  /**
   * Fill the album from what the games already know (older saves, imports).
   * Quiet: no toasts, but completed sections still pay their gift.
   */
  private backfillAlbum(announce: boolean): void {
    const now = this.clock.now();
    const ev: AlbumEvent[] = [];
    ev.push(...this.album.recordAll('blooms', this.meadow.game.discovered, now));
    ev.push(...this.album.recordAll('flowers', Object.keys(this.garden.game.harvests), now));
    ev.push(...this.album.recordAll('constellations', this.starlight.game.discoveries, now));
    ev.push(...this.album.recordAll('koi', this.koi.game.discoveries, now));
    ev.push(...this.album.recordAll('artworks', this.colorcalm.game.discoveries, now));
    ev.push(...this.album.recordAll('tiles', this.tiles.game.discoveries, now));
    this.handleAlbum(ev, announce);
    this.data.album = this.album.toSave();
  }

  // ---- sessions & lifecycle -------------------------------------------------

  /** Call when a game screen opens. Tracks calm time played per game. */
  enter(game: GameId): void {
    this.leave();
    this.session = { game, since: this.clock.now() };
    this.data.progress.stats[game].sessions++;
    this.changed(game);
  }

  /** Call when leaving a game screen. */
  leave(): void {
    if (!this.session) return;
    const ms = Math.max(0, Math.min(6 * 3_600_000, this.clock.now() - this.session.since));
    this.data.progress.stats[this.session.game].timeMs += ms;
    this.session = null;
    this.checkMilestones();
    this.save();
  }

  get currentGame(): GameId | null {
    return this.session?.game ?? null;
  }

  /** App went to background. Saves immediately; keeps audio if soundscape is open. */
  async pause(): Promise<void> {
    const keepAudio = this.session?.game === 'soundscape' || this.session?.game === 'breathe';
    if (this.session) {
      const game = this.session.game;
      this.leave();
      this.session = { game, since: this.clock.now() }; // resume the same screen later
    }
    await this.store.flush(this.data);
    if (!keepAudio) await this.audio?.suspend();
  }

  /** App came back. Counts a new day, grows the garden, resumes audio. */
  async resume(): Promise<void> {
    if (this.session) this.session.since = this.clock.now();
    if (recordVisit(this.data.progress, this.clock.now())) this.checkMilestones();
    this.garden.tick();
    this.koi.tick();
    await this.audio?.resume();
    this.changed('app');
  }

  /** Internal: mark state changed, re-render and schedule a save. */
  changed(game: GameId | 'app'): void {
    this.save();
    this.events.emit('change', { game });
  }

  private save(): void {
    this.data.savedAt = this.clock.now();
    this.store.schedule(this.data);
  }

  async flush(): Promise<void> {
    await this.store.flush(this.data);
  }

  exportSave(): string {
    return this.store.exportString(this.data);
  }

  /** Replaces all progress with an exported save. Returns false if invalid. */
  async importSave(text: string): Promise<boolean> {
    const parsed = this.store.importString(text);
    if (!parsed) return false;
    this.data = parsed;
    Object.assign(this, { wallet: new Wallet(parsed.progress) });
    this.reloadGames();
    this.audio?.apply(parsed.settings);
    this.haptics.strength = parsed.settings.haptics;
    await this.store.flush(this.data);
    this.changed('app');
    return true;
  }

  /** Erase everything (asks nothing; the UI must confirm first). */
  async resetAll(): Promise<void> {
    await this.store.wipe();
    const fresh = (await this.store.load(this.clock.now())).data;
    this.data = fresh;
    Object.assign(this, { wallet: new Wallet(fresh.progress) });
    this.reloadGames();
    recordVisit(fresh.progress, this.clock.now());
    this.audio?.apply(fresh.settings);
    this.haptics.strength = fresh.settings.haptics;
    this.changed('app');
  }

  private reloadGames(): void {
    Object.assign(this, {
      album: new Album(ALBUM_SECTIONS, this.data.album),
      tide: new TideController(this),
      lanterns: new LanternController(this),
      meadow: new MeadowController(this),
      garden: new GardenController(this),
      sand: new SandController(this),
    });
    Object.assign(this, {
      starlight: new StarlightController(this),
      koi: new KoiController(this),
      colorcalm: new ColorCalmController(this),
      tiles: new TilesController(this),
    });
    this.backfillAlbum(false);
  }

  /** Run a game action's events through feedback, then mark changed. */
  feedback<E>(game: GameId, events: E[], map: (e: E) => Cue): E[] {
    for (const e of events) this.cue(map(e));
    if (events.length) this.changed(game);
    return events;
  }
}

// ============================================================== Tide Pools

class TideController {
  game: TidePoolsGame;
  mode: 'level' | 'daily' = 'level';
  level = 1;
  /** Rewards are paid once per puzzle; undo + redo of the last move pays nothing. */
  rewarded = false;
  /** Pool the player has picked up from (UI selection). */
  selected: number | null = null;

  constructor(private app: Stillwater) {
    const slot = app.save_.games.tidepools;
    let restored: TidePoolsGame | null = null;
    if (slot) {
      try {
        restored = TidePoolsGame.fromSave(slot);
        this.rewarded = slot.rewarded === true || restored.solved;
        this.mode = slot.mode === 'daily' && slot.day === dayKey(app.clock.now()) ? 'daily' : 'level';
        this.level = slot.level ?? app.progress.levels.tidepools;
        if (slot.mode === 'daily' && this.mode === 'level') restored = null; // yesterday's daily: move on
      } catch {
        restored = null;
      }
    }
    this.game = restored ?? this.makeLevel(app.progress.levels.tidepools);
    if (!restored) this.persist();
  }

  private makeLevel(level: number): TidePoolsGame {
    this.mode = 'level';
    this.rewarded = false;
    this.level = level;
    return new TidePoolsGame(generateTidePuzzle(`level:${level}`, tideParams(level)));
  }

  private persist(): void {
    this.app.save_.games.tidepools = { ...this.game.toSave(), mode: this.mode, level: this.level, day: dayKey(this.app.clock.now()), rewarded: this.rewarded };
  }

  /** Continue the level ladder (the next unsolved level). */
  playLevel(): TidePoolsGame {
    this.game = this.makeLevel(this.app.progress.levels.tidepools);
    this.selected = null;
    this.persist();
    this.app.changed('tidepools');
    return this.game;
  }

  playDaily(): TidePoolsGame {
    this.mode = 'daily';
    this.rewarded = false;
    this.game = new TidePoolsGame(generateTidePuzzle(dailySeed('tidepools', this.app.clock.now()), { colors: 7, capacity: 4, empties: 2 }));
    this.selected = null;
    this.persist();
    this.app.changed('tidepools');
    return this.game;
  }

  /** Tap a pool: first tap selects, second tap pours (or reselects). */
  tap(pool: number): TideEvent[] {
    if (this.game.solved) return [];
    if (this.selected === null) {
      if ((this.game.state[pool]?.length ?? 0) === 0) {
        this.app.cue({ haptic: 'gentleNo' });
        return [];
      }
      this.selected = pool;
      this.app.cue({ sound: 'tide.pick', haptic: 'select' });
      this.app.events.emit('change', { game: 'tidepools' });
      return [];
    }
    const from = this.selected;
    this.selected = null;
    if (from === pool) {
      this.app.events.emit('change', { game: 'tidepools' });
      return [];
    }
    if (!this.game.canPour(from, pool) && (this.game.state[pool]?.length ?? 0) > 0) {
      // Tapping another non-target pool simply switches the selection.
      this.selected = pool;
      this.app.cue({ sound: 'tide.pick', haptic: 'select' });
      this.app.events.emit('change', { game: 'tidepools' });
      return [];
    }
    return this.pour(from, pool);
  }

  pour(from: number, to: number): TideEvent[] {
    const { events } = this.game.pour(from, to);
    this.after(events);
    return events;
  }

  undo(): TideEvent[] {
    this.selected = null;
    const { events } = this.game.undo();
    this.after(events);
    return events;
  }

  restart(): TideEvent[] {
    this.selected = null;
    const events = this.game.restart();
    this.after(events);
    return events;
  }

  hint() {
    const h = this.game.hint();
    this.app.cue({ sound: 'ui.select', haptic: 'tap' });
    this.persist();
    this.app.changed('tidepools');
    return h;
  }

  private after(events: TideEvent[]): void {
    const solved = events.find((e) => e.type === 'solved');
    if (solved && !this.rewarded) {
      this.rewarded = true;
      const s = this.app.stats('tidepools');
      s.completions++;
      const pure = this.game.hintsUsed === 0;
      if (pure) s.pureSolves++;
      this.app.reward(SOLVE_REWARD.tidepools(this.game.puzzle.colors), 'solve', 'tidepools');
      if (pure) this.app.reward(PURE_BONUS, 'pure', 'tidepools');
      if (this.mode === 'daily') this.app.completeDaily('tidepools');
      else if (this.level === this.app.progress.levels.tidepools) {
        this.app.save_.progress.levels.tidepools = this.level + 1;
        s.best = Math.max(s.best, this.level);
      }
    }
    for (const e of events) if (e.type === 'poolComplete') this.app.discover('seaglass', e.color);
    this.persist();
    this.app.feedback('tidepools', events, tideCue);
    if (solved) this.app.checkMilestones();
  }
}

// ============================================================== Lantern Links

class LanternController {
  game: LanternGame;
  mode: 'level' | 'daily' = 'level';
  level = 1;
  rewarded = false;

  constructor(private app: Stillwater) {
    const slot = app.save_.games.lanterns;
    let restored: LanternGame | null = null;
    if (slot) {
      try {
        restored = LanternGame.fromSave(slot);
        this.rewarded = slot.rewarded === true || restored.solved;
        this.mode = slot.mode === 'daily' && slot.day === dayKey(app.clock.now()) ? 'daily' : 'level';
        this.level = slot.level ?? app.progress.levels.lanterns;
        if (slot.mode === 'daily' && this.mode === 'level') restored = null;
      } catch {
        restored = null;
      }
    }
    this.game = restored ?? this.makeLevel(app.progress.levels.lanterns);
    if (!restored) this.persist();
  }

  private makeLevel(level: number): LanternGame {
    this.mode = 'level';
    this.rewarded = false;
    this.level = level;
    return new LanternGame(generateLanternPuzzle(`level:${level}`, lanternParams(level)));
  }

  private persist(): void {
    this.app.save_.games.lanterns = { ...this.game.toSave(), mode: this.mode, level: this.level, day: dayKey(this.app.clock.now()), rewarded: this.rewarded };
  }

  playLevel(): LanternGame {
    this.game = this.makeLevel(this.app.progress.levels.lanterns);
    this.persist();
    this.app.changed('lanterns');
    return this.game;
  }

  playDaily(): LanternGame {
    this.mode = 'daily';
    this.rewarded = false;
    this.game = new LanternGame(generateLanternPuzzle(dailySeed('lanterns', this.app.clock.now()), { width: 7, height: 7, pairs: 7 }));
    this.persist();
    this.app.changed('lanterns');
    return this.game;
  }

  beginDrag(cell: number): boolean {
    const ok = this.game.beginDrag(cell);
    if (ok) this.app.cue({ sound: 'lantern.tick', haptic: 'select' });
    return ok;
  }

  dragTo(cell: number): LanternEvent[] {
    const events = this.game.dragTo(cell);
    for (const e of events) this.app.cue(lanternCue(e));
    if (events.length) this.app.events.emit('change', { game: 'lanterns' }); // live redraw, save on end
    return events;
  }

  endDrag(): LanternEvent[] {
    return this.after(this.game.endDrag());
  }

  cancelDrag(): void {
    this.game.cancelDrag();
    this.app.events.emit('change', { game: 'lanterns' });
  }

  hint(): LanternEvent[] {
    return this.after(this.game.hint());
  }

  undo(): LanternEvent[] {
    return this.after(this.game.undo());
  }

  restart(): LanternEvent[] {
    return this.after(this.game.restart());
  }

  clearColor(color: number): LanternEvent[] {
    return this.after(this.game.clearColor(color));
  }

  private after(events: LanternEvent[]): LanternEvent[] {
    const solved = events.find((e): e is Extract<LanternEvent, { type: 'solved' }> => e.type === 'solved');
    if (solved && !this.rewarded) {
      this.rewarded = true;
      const s = this.app.stats('lanterns');
      s.completions++;
      const pure = this.game.hintsUsed === 0;
      if (pure) s.pureSolves++;
      if (solved.perfect) s.perfects++;
      this.app.reward(SOLVE_REWARD.lanterns(this.game.colors), 'solve', 'lanterns');
      if (pure) this.app.reward(PURE_BONUS, 'pure', 'lanterns');
      if (solved.perfect) this.app.reward(PERFECT_BONUS, 'perfect', 'lanterns');
      if (this.mode === 'daily') this.app.completeDaily('lanterns');
      else if (this.level === this.app.progress.levels.lanterns) {
        this.app.save_.progress.levels.lanterns = this.level + 1;
        s.best = Math.max(s.best, this.level);
      }
    }
    this.persist();
    this.app.feedback('lanterns', events, lanternCue);
    if (solved) this.app.checkMilestones();
    return events;
  }
}

// ============================================================== Merge Meadow

class MeadowController {
  game: MeadowGame;

  constructor(private app: Stillwater) {
    const slot = app.save_.games.meadow;
    let g: MeadowGame | null = null;
    if (slot) {
      try {
        g = MeadowGame.fromSave(slot);
      } catch {
        g = null;
      }
    }
    this.game = g ?? new MeadowGame(DEFAULT_MEADOW);
    this.persist();
  }

  private persist(): void {
    this.app.save_.games.meadow = this.game.toSave();
  }

  sow(cell?: number): MeadowEvent[] {
    return this.after(this.game.sow(cell));
  }
  drop(from: number, to: number): MeadowEvent[] {
    return this.after(this.game.drop(from, to));
  }
  gather(cell: number): MeadowEvent[] {
    return this.after(this.game.gather(cell));
  }
  compost(cell: number): MeadowEvent[] {
    return this.after(this.game.compost(cell));
  }
  undo(): MeadowEvent[] {
    return this.after(this.game.undo());
  }

  private after(events: MeadowEvent[]): MeadowEvent[] {
    const s = this.app.stats('meadow');
    for (const e of events) {
      if (e.type === 'sow') this.app.discover('blooms', e.tier);
      if (e.type === 'merge') {
        this.app.reward(e.petals, 'merge', 'meadow');
        s.best = Math.max(s.best, e.tier);
        this.app.discover('blooms', e.tier);
      } else if (e.type === 'bouquet') {
        s.completions++;
        this.app.reward(e.petals, 'bouquet', 'meadow');
      } else if (e.type === 'compost') this.app.reward(e.petals, 'compost', 'meadow');
    }
    this.persist();
    this.app.feedback('meadow', events, meadowCue);
    if (events.some((e) => e.type === 'merge' || e.type === 'bouquet')) this.app.checkMilestones();
    return events;
  }
}

// ============================================================== Pocket Garden

class GardenController {
  game: GardenGame;

  constructor(private app: Stillwater) {
    const now = app.clock.now();
    let g: GardenGame | null = null;
    const slot = app.save_.games.garden;
    if (slot) {
      try {
        g = new GardenGame(now, slot);
      } catch {
        g = null;
      }
    }
    this.game = g ?? new GardenGame(now);
    this.persist();
  }

  private persist(): void {
    this.app.save_.games.garden = this.game.toSave();
  }

  private get now(): number {
    return this.app.clock.now();
  }

  /** Call every few seconds while the garden is visible, and on resume. */
  tick(): GardenEvent[] {
    return this.after(this.game.tick(this.now));
  }

  view(plot: number) {
    return this.game.view(plot, this.now);
  }

  plots() {
    return Array.from({ length: this.game.plotCount }, (_, i) => this.view(i));
  }

  plant(plot: number, species: string): GardenEvent[] {
    return this.after(this.game.plant(plot, species, this.now));
  }
  water(plot: number): GardenEvent[] {
    return this.after(this.game.water(plot, this.now));
  }
  /** Waters every growing plot with a single splash of feedback. */
  waterAll(): GardenEvent[] {
    const ev = this.game.waterAll(this.now);
    this.after(ev.slice(0, 1));
    return ev;
  }
  harvest(plot: number): GardenEvent[] {
    return this.after(this.game.harvest(plot, this.now));
  }
  harvestAll(): GardenEvent[] {
    return this.after(this.game.harvestAll(this.now));
  }

  buySpecies(id: string): GardenEvent[] {
    if (this.game.isUnlocked(id)) return [];
    const cost = this.costOfSpecies(id);
    if (cost === null || !this.app.wallet.spend(cost)) return this.after([{ type: 'invalid', reason: 'not enough petals' }]);
    return this.after(this.game.unlockSpecies(id));
  }

  buyPlot(): GardenEvent[] {
    const cost = this.game.nextPlotCost();
    if (!Number.isFinite(cost) || !this.app.wallet.spend(cost)) return this.after([{ type: 'invalid', reason: 'not enough petals' }]);
    return this.after(this.game.unlockPlot(this.now));
  }

  buyDecoration(id: string): GardenEvent[] {
    const cost = this.costOfDecoration(id);
    if (cost === null || this.game.ownsDecoration(id) || !this.app.wallet.spend(cost)) return this.after([{ type: 'invalid', reason: 'not available' }]);
    return this.after(this.game.buyDecoration(id));
  }

  placeDecoration(id: string, x: number, y: number): boolean {
    const ok = this.game.placeDecoration(id, x, y);
    if (ok) {
      this.app.cue({ sound: 'sand.stone', haptic: 'drop' });
      this.persist();
      this.app.changed('garden');
    }
    return ok;
  }

  removeDecoration(id: string): boolean {
    const ok = this.game.removeDecoration(id);
    if (ok) {
      this.persist();
      this.app.changed('garden');
    }
    return ok;
  }

  private costOfSpecies(id: string): number | null {
    return SPECIES_COST.get(id) ?? null;
  }
  private costOfDecoration(id: string): number | null {
    return DECOR_COST.get(id) ?? null;
  }

  private after(events: GardenEvent[]): GardenEvent[] {
    const s = this.app.stats('garden');
    for (const e of events) {
      if (e.type === 'harvest') {
        s.completions++;
        this.app.reward(e.petals, 'harvest', 'garden');
        this.app.discover('flowers', e.species);
      }
    }
    this.persist();
    this.app.feedback('garden', events, gardenCue);
    if (events.some((e) => e.type === 'harvest')) this.app.checkMilestones();
    return events;
  }
}

const CONSTELLATION_IDS = new Set(CONSTELLATIONS.map((c) => c.id));
const SPECIES_COST = new Map(SPECIES.map((s) => [s.id, s.cost]));
const DECOR_COST = new Map(DECORATIONS.map((d) => [d.id, d.cost]));

// ============================================================== Sand & Stone

class SandController {
  game: SandStoneGame;
  gallery: SandGallery;

  constructor(private app: Stillwater) {
    const slot = app.save_.games.sandstone;
    this.game = new SandStoneGame(slot.current ?? emptyGarden());
    this.gallery = new SandGallery(slot.gallery);
    this.persist();
  }

  private persist(): void {
    this.app.save_.games.sandstone = { current: this.game.toSave(), gallery: this.gallery.items };
  }

  /** Objects the player may place (free ones plus those bought with petals). */
  isObjectUnlocked(kind: ObjectKind): boolean {
    return OBJECT_KINDS[kind].cost === 0 || this.app.progress.sandObjects.includes(kind);
  }

  buyObject(kind: ObjectKind): boolean {
    if (this.isObjectUnlocked(kind) || !this.app.wallet.spend(OBJECT_KINDS[kind].cost)) {
      this.app.cue({ sound: 'ui.softNo', haptic: 'gentleNo' });
      return false;
    }
    this.app.save_.progress.sandObjects.push(kind);
    this.app.cue({ sound: 'ui.reward', haptic: 'complete' });
    this.app.changed('sandstone');
    return true;
  }

  beginStroke(tool: RakeTool, x: number, y: number): SandEvent[] {
    const ev = this.game.beginStroke(tool, x, y, this.app.clock.now());
    for (const e of ev) this.app.cue(sandCue(e));
    return ev;
  }

  /** High frequency: feeds feedback but does not save until endStroke. */
  extendStroke(x: number, y: number): SandEvent[] {
    const ev = this.game.extendStroke(x, y, this.app.clock.now());
    for (const e of ev) this.app.cue(sandCue(e));
    if (ev.length) this.app.events.emit('change', { game: 'sandstone' });
    return ev;
  }

  endStroke(): SandEvent[] {
    return this.after(this.game.endStroke());
  }

  place(kind: ObjectKind, x: number, y: number, scale?: number, rotation?: number): SandEvent[] {
    if (!this.isObjectUnlocked(kind)) return this.after([{ type: 'blocked' }]);
    return this.after(this.game.place(kind, x, y, scale, rotation));
  }
  move(id: string, x: number, y: number): SandEvent[] {
    return this.after(this.game.move(id, x, y));
  }
  transform(id: string, scale: number, rotation: number): SandEvent[] {
    return this.after(this.game.transform(id, scale, rotation));
  }
  remove(id: string): SandEvent[] {
    return this.after(this.game.remove(id));
  }
  /** Change the sand colour. Saved, and undoable like any other edit. */
  setTheme(theme: SandTheme): void {
    this.game.setTheme(theme);
    this.app.cue({ sound: 'ui.toggle', haptic: 'select' });
    this.persist();
    this.app.changed('sandstone');
  }
  clearSand(): SandEvent[] {
    return this.after(this.game.clearSand());
  }
  reset(): SandEvent[] {
    return this.after(this.game.reset());
  }
  undo(): SandEvent[] {
    return this.after(this.game.undo());
  }
  redo(): SandEvent[] {
    return this.after(this.game.redo());
  }

  saveToGallery(name: string): { ok: boolean; id?: string; reason?: string } {
    const r = this.gallery.save(this.game.toSave(), name, this.app.clock.now());
    if (r.ok) {
      this.app.stats('sandstone').completions++;
      this.after([{ type: 'saved', id: r.id! }]);
      this.app.checkMilestones();
    } else this.app.cue({ sound: 'ui.softNo', haptic: 'gentleNo' });
    return r;
  }

  loadFromGallery(id: string): boolean {
    const g = this.gallery.get(id);
    if (!g) return false;
    this.game.load(g);
    this.after([{ type: 'loaded', id }]);
    return true;
  }

  deleteFromGallery(id: string): boolean {
    const ok = this.gallery.delete(id);
    if (ok) {
      this.persist();
      this.app.changed('sandstone');
    }
    return ok;
  }

  renameInGallery(id: string, name: string): boolean {
    const ok = this.gallery.rename(id, name);
    if (ok) {
      this.persist();
      this.app.changed('sandstone');
    }
    return ok;
  }

  private after(events: SandEvent[]): SandEvent[] {
    this.persist();
    this.app.feedback('sandstone', events, sandCue);
    return events;
  }
}

// ============================================================== Breathe

export interface BreathSession {
  pattern: BreathPattern;
  cycles: number;
  /** Call every animation frame. Fires haptic/sound cues on phase changes. */
  frame(): BreathFrame;
  /** Hold the session where it is. Paused time is not counted as breathing. */
  pause(): void;
  resume(): void;
  stop(): void;
}

class BreatheController {
  private active: { pattern: BreathPattern; cycles: number; start: number; last: number; done: boolean; pausedAt: number | null } | null = null;

  constructor(private app: Stillwater) {}

  start(patternId: string, cycles = 8): BreathSession {
    const pattern = BREATH_BY_ID[patternId] ?? BREATH_BY_ID.calm!;
    const n = Math.max(1, Math.min(60, Math.floor(cycles)));
    const now = this.app.clock.now();
    this.active = { pattern, cycles: n, start: now, last: 0, done: false, pausedAt: null };
    this.app.cue({ sound: 'breathe.bowl', haptic: 'breathIn' });
    return {
      pattern,
      cycles: n,
      frame: () => this.frame(),
      pause: () => this.pause(),
      resume: () => this.resume(),
      stop: () => this.stop(false),
    };
  }

  private pause(): void {
    const a = this.active;
    if (a && !a.done && a.pausedAt === null) a.pausedAt = this.app.clock.now();
  }

  private resume(): void {
    const a = this.active;
    if (!a || a.pausedAt === null) return;
    a.start += Math.max(0, this.app.clock.now() - a.pausedAt);
    a.pausedAt = null;
  }

  /** Session clock: stands still while paused. */
  private elapsed(a: { start: number; pausedAt: number | null }): number {
    return (a.pausedAt ?? this.app.clock.now()) - a.start;
  }

  private frame(): BreathFrame {
    const a = this.active;
    if (!a) return breathAt(BREATH_BY_ID.calm!, 0, 1);
    const elapsed = this.elapsed(a);
    const f = breathAt(a.pattern, elapsed, a.cycles);
    if (!a.done) {
      for (const ph of phaseChangesBetween(a.pattern, a.last, Math.min(elapsed, cycleEnd(a.pattern, a.cycles)))) {
        this.app.cue({ sound: ph.kind === 'inhale' ? 'breathe.cue' : undefined, haptic: ph.kind === 'inhale' ? 'breathIn' : ph.kind === 'exhale' ? 'breathOut' : 'breathHold' });
      }
      a.last = elapsed;
      if (f.done) this.stop(true);
    }
    return f;
  }

  private stop(completed: boolean): void {
    const a = this.active;
    if (!a || a.done) return;
    a.done = true;
    const s = this.app.stats('breathe');
    s.timeMs += Math.max(0, Math.min(this.elapsed(a), cycleEnd(a.pattern, a.cycles)));
    if (completed) {
      s.completions++;
      this.app.reward(3 + Math.floor(a.cycles / 4), 'breathe', 'breathe');
      this.app.discover('breaths', a.pattern.id);
      this.app.cue({ sound: 'stinger.end', haptic: 'complete' });
    }
    this.app.checkMilestones();
    this.app.changed('breathe');
  }
}

function cycleEnd(p: BreathPattern, cycles: number): number {
  return p.phases.reduce((t, ph) => t + ph.seconds, 0) * 1000 * cycles;
}

// ============================================================== Soundscape

class SoundscapeController {
  constructor(private app: Stillwater) {}

  get mix(): Readonly<Record<AmbienceId, number>> {
    return this.app.settings.ambienceMix;
  }

  setLayer(id: AmbienceId, level: number): void {
    this.app.updateSettings({ ambienceMix: { ...this.app.settings.ambienceMix, [id]: level } });
  }

  /** Turn every layer off. */
  silence(): void {
    const off = Object.fromEntries(Object.keys(this.app.settings.ambienceMix).map((k) => [k, 0])) as Record<AmbienceId, number>;
    this.app.updateSettings({ ambienceMix: off });
  }

  setSleepTimer(minutes: number): void {
    this.app.updateSettings({ sleepTimer: minutes });
    this.app.audio?.setSleepTimer(this.app.settings.sleepTimer);
  }

  setMusic(enabled: boolean, mood?: string): void {
    if (mood) this.app.audio?.setMusicMood(mood);
    this.app.updateSettings({ musicEnabled: enabled });
  }
}
