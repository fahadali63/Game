/**
 * Controllers for Starlight, Koi Pond, Color Calm and Tile Garden. Same shape
 * as the controllers in stillwater.ts: run the engine, pay rewards once, feed
 * the album, play cues, persist, re-render.
 */
import { dayKey } from '../engine/core/time';
import { ColorCalmGame, ColorGallery, PALETTES_BY_ID, type ColorCalmEvent, type FillColor } from '../engine/games/colorcalm/colorcalm';
import { KoiGame, LILY_DECOR_BY_ID, type KoiEvent } from '../engine/games/koi/koi';
import { StarlightGame, generateStarlightPuzzle, starlightDailyPuzzle, starlightParamsForLevel, type StarCell, type StarlightEvent } from '../engine/games/starlight/starlight';
import { TilesGame, generateTilesDaily, generateTilesPuzzle, tilesParamsForLevel, type TilesEvent } from '../engine/games/tiles/tiles';
import { dailySeed } from '../engine/meta/progress';
import { hasOwn } from '../engine/core/util';
import { colorCalmCue, koiCue, starlightCue, tilesCue } from './feedback';
import type { Stillwater } from './stillwater';

export const NEW_GAME_REWARDS = {
  starlight: (cells: number) => 3 + Math.floor(cells / 30),
  tiles: (tiles: number) => 3 + Math.floor(tiles / 24),
  /** An authored painting finished for the first time. Generated mandalas pay only as the daily. */
  colorcalm: 8,
};

const NOT_ENOUGH = 'not enough petals';

// ============================================================== Starlight

export class StarlightController {
  game: StarlightGame;
  mode: 'level' | 'daily' = 'level';
  level = 1;

  constructor(private app: Stillwater) {
    const slot = app.save_.games.starlight;
    let restored: StarlightGame | null = null;
    if (slot) {
      restored = StarlightGame.fromSave(slot);
      this.mode = slot.mode === 'daily' && slot.day === dayKey(app.clock.now()) ? 'daily' : 'level';
      this.level = typeof slot.level === 'number' && slot.level >= 1 ? Math.floor(slot.level) : app.progress.levels.starlight;
      if (slot.mode === 'daily' && this.mode === 'level') {
        // Yesterday's daily: keep the discoveries, move on to the level ladder.
        restored.load(generateStarlightPuzzle(`level:${this.level}`, starlightParamsForLevel(this.level)));
      }
    }
    if (restored) this.game = restored;
    else {
      this.level = app.progress.levels.starlight;
      this.game = new StarlightGame(generateStarlightPuzzle(`level:${this.level}`, starlightParamsForLevel(this.level)));
    }
    this.persist();
  }

  private persist(): void {
    this.app.save_.games.starlight = { ...this.game.toSave(), mode: this.mode, level: this.level, day: dayKey(this.app.clock.now()), rewarded: this.game.rewarded };
  }

  playLevel(): StarlightGame {
    this.mode = 'level';
    this.level = this.app.progress.levels.starlight;
    this.game.load(generateStarlightPuzzle(`level:${this.level}`, starlightParamsForLevel(this.level)));
    this.persist();
    this.app.changed('starlight');
    return this.game;
  }

  playDaily(): StarlightGame {
    this.mode = 'daily';
    this.game.load(starlightDailyPuzzle(dailySeed('starlight', this.app.clock.now())));
    this.persist();
    this.app.changed('starlight');
    return this.game;
  }

  /** Tap cycles a cell: empty, star, dark. */
  tap(i: number): StarlightEvent[] {
    return this.after(this.game.tap(i));
  }
  setCell(i: number, state: StarCell): StarlightEvent[] {
    return this.after(this.game.setCell(i, state));
  }
  /** A drag stroke: one undo step. */
  paint(cells: readonly number[], state: StarCell): StarlightEvent[] {
    return this.after(this.game.paint(cells, state));
  }
  undo(): StarlightEvent[] {
    return this.after(this.game.undo());
  }
  redo(): StarlightEvent[] {
    return this.after(this.game.redo());
  }
  restart(): StarlightEvent[] {
    return this.after(this.game.restart());
  }
  hint() {
    const h = this.game.hint();
    this.app.cue({ sound: 'ui.select', haptic: 'tap' });
    this.persist();
    this.app.changed('starlight');
    return h;
  }
  /** Gentle check, shown only when the player asks. */
  mistakes(): number[] {
    return this.game.mistakes();
  }

  private after(events: StarlightEvent[]): StarlightEvent[] {
    const solved = events.find((e): e is Extract<StarlightEvent, { type: 'solved' }> => e.type === 'solved');
    if (solved) {
      // The engine emits 'solved' at most once per puzzle, so this pays once.
      const s = this.app.stats('starlight');
      s.completions++;
      const pure = solved.hintsUsed === 0;
      if (pure) s.pureSolves++;
      this.app.reward(NEW_GAME_REWARDS.starlight(this.game.width * this.game.height), 'solve', 'starlight');
      if (pure) this.app.reward(2, 'pure', 'starlight');
      if (this.mode === 'daily') this.app.completeDaily('starlight');
      else if (this.level === this.app.progress.levels.starlight) {
        this.app.save_.progress.levels.starlight = this.level + 1;
        s.best = Math.max(s.best, this.level);
      }
      if (solved.constellation) this.app.discover('constellations', solved.constellation);
    }
    this.persist();
    this.app.feedback('starlight', events, starlightCue);
    if (solved) this.app.checkMilestones();
    return events;
  }
}

// ============================================================== Koi Pond

export class KoiController {
  game: KoiGame;

  constructor(private app: Stillwater) {
    const now = app.clock.now();
    const slot = app.save_.games.koi;
    this.game = slot ? KoiGame.fromSave(slot, now) : new KoiGame(now);
    this.persist();
  }

  private get now(): number {
    return this.app.clock.now();
  }

  private persist(): void {
    this.app.save_.games.koi = this.game.toSave();
  }

  /** Call every few seconds while the pond is visible, and on resume. */
  tick(): KoiEvent[] {
    return this.after(this.game.tick(this.now));
  }

  view() {
    return this.game.view(this.now);
  }

  nextEventAt(): number | null {
    return this.game.nextEventAt(this.now);
  }

  adoptCost(): number {
    return this.game.nextAdoptCost();
  }

  pondCost(): number {
    return this.game.nextPondCost();
  }

  /** Costs `adoptCost()` petals (the first koi is free). */
  adopt(): KoiEvent[] {
    return this.paid(this.game.nextAdoptCost(), () => this.game.adopt(this.now), 'adopt');
  }

  expandPond(): KoiEvent[] {
    return this.paid(this.game.nextPondCost(), () => this.game.expandPond(this.now), 'pondExpanded');
  }

  buyDecor(id: string): KoiEvent[] {
    const decor = hasOwn(LILY_DECOR_BY_ID, id) ? LILY_DECOR_BY_ID[id]! : null;
    if (!decor || this.game.ownsDecor(id)) return this.after([{ type: 'invalid', reason: 'not available' }]);
    return this.paid(decor.cost, () => this.game.buyDecor(id), 'decorBought');
  }

  feed(fish: number): KoiEvent[] {
    return this.after(this.game.feed(fish, this.now));
  }
  feedAll(): KoiEvent[] {
    return this.after(this.game.feedAll(this.now));
  }
  rename(fish: number, name: string): KoiEvent[] {
    return this.after(this.game.rename(fish, name));
  }
  /** Let a koi swim on downstream to make room. Its album entries stay. */
  release(fish: number): KoiEvent[] {
    return this.after(this.game.release(fish, this.now));
  }
  collectRipples(): KoiEvent[] {
    return this.after(this.game.collectRipples(this.now));
  }
  placeDecor(id: string, x: number, y: number): KoiEvent[] {
    return this.after(this.game.placeDecor(id, x, y));
  }
  moveDecor(uid: number, x: number, y: number): KoiEvent[] {
    return this.after(this.game.moveDecor(uid, x, y));
  }
  removeDecor(uid: number): KoiEvent[] {
    return this.after(this.game.removeDecor(uid));
  }

  /**
   * Petal purchases: check the wallet first, run the engine, and only then
   * spend, so a refused action never costs anything.
   */
  private paid(cost: number, run: () => KoiEvent[], success: KoiEvent['type']): KoiEvent[] {
    if (!Number.isFinite(cost) || !this.app.wallet.canAfford(cost)) return this.after([{ type: 'invalid', reason: NOT_ENOUGH }]);
    const events = run();
    if (events.some((e) => e.type === success)) this.app.wallet.spend(cost);
    return this.after(events);
  }

  private after(events: KoiEvent[]): KoiEvent[] {
    const s = this.app.stats('koi');
    for (const e of events) {
      if (e.type === 'adopt') {
        s.completions++;
        this.app.discover('koi', e.variety);
      } else if (e.type === 'stage') {
        if (e.petals > 0) this.app.reward(e.petals, 'grow', 'koi');
        s.best = Math.max(s.best, ['fry', 'young', 'grown', 'elder', 'legend'].indexOf(e.stage));
        if (e.discovery) this.app.discover('koi', e.discovery);
      } else if (e.type === 'ripples') this.app.reward(e.petals, 'ripples', 'koi');
    }
    this.persist();
    this.app.feedback('koi', events, koiCue);
    if (events.some((e) => e.type === 'adopt' || e.type === 'stage')) this.app.checkMilestones();
    return events;
  }
}

// ============================================================== Color Calm

export class ColorCalmController {
  game: ColorCalmGame;
  gallery: ColorGallery;
  /** dayKey when the open piece is that day's mandala; pays the daily reward. */
  private dailyDay: string | null = null;

  constructor(private app: Stillwater) {
    const slot = app.save_.games.colorcalm;
    this.game = slot.current ? ColorCalmGame.fromSave(slot.current) : new ColorCalmGame();
    this.gallery = ColorGallery.fromSave(slot.gallery);
    this.dailyDay = typeof slot.current?.daily === 'string' ? slot.current.daily : null;
    this.persist();
  }

  private persist(): void {
    const current = { ...this.game.toSave(), ...(this.dailyDay ? { daily: this.dailyDay } : {}) };
    this.app.save_.games.colorcalm = { current, gallery: this.gallery.toSave() };
  }

  /** Open an authored artwork (see ARTWORKS) or a `mandala:<seed>` id. */
  open(artworkId: string): ColorCalmEvent[] {
    this.dailyDay = null;
    return this.after(this.game.open(artworkId));
  }

  /** A fresh endless mandala, shaped by how many the player has finished. */
  openMandala(): ColorCalmEvent[] {
    return this.open(`mandala:m${this.game.mandalasCompleted + 1}`);
  }

  /** Today's mandala. Finishing it pays the daily reward once. */
  openDaily(): ColorCalmEvent[] {
    const day = dayKey(this.app.clock.now());
    const id = `mandala:${dailySeed('colorcalm', this.app.clock.now()).replace(/[^A-Za-z0-9_:.-]/g, '-')}`;
    const ev = this.game.open(id);
    this.dailyDay = day;
    return this.after(ev);
  }

  fill(regionId: string, color: FillColor): ColorCalmEvent[] {
    return this.after(this.game.fill(regionId, color));
  }
  fillMany(regionIds: readonly string[], color: FillColor): ColorCalmEvent[] {
    return this.after(this.game.fillMany(regionIds, color));
  }
  clear(regionId: string): ColorCalmEvent[] {
    return this.after(this.game.clear(regionId));
  }
  /** Gentle mode: fill every empty region with its suggested colour. */
  autoFill(): ColorCalmEvent[] {
    return this.after(this.game.autoFillSuggested());
  }
  undo(): ColorCalmEvent[] {
    return this.after(this.game.undo());
  }
  redo(): ColorCalmEvent[] {
    return this.after(this.game.redo());
  }
  restart(): ColorCalmEvent[] {
    return this.after(this.game.restart());
  }
  hint() {
    const h = this.game.hint();
    this.app.cue({ sound: 'ui.select', haptic: 'tap' });
    return h;
  }
  setMirror(on: boolean): void {
    this.game.setMirror(on);
    this.app.cue({ sound: 'ui.toggle', haptic: 'select' });
    this.persist();
    this.app.changed('colorcalm');
  }
  setPalette(paletteId: string): ColorCalmEvent[] {
    return this.after(this.game.setPalette(paletteId));
  }

  /** Unlock a palette with petals. */
  buyPalette(paletteId: string): ColorCalmEvent[] {
    if (!hasOwn(PALETTES_BY_ID, paletteId) || this.game.isUnlocked(paletteId)) return this.after([{ type: 'invalid', reason: 'not available' }]);
    const cost = PALETTES_BY_ID[paletteId]!.cost;
    if (!this.app.wallet.spend(cost)) return this.after([{ type: 'invalid', reason: NOT_ENOUGH }]);
    return this.after(this.game.unlockPalette(paletteId));
  }

  saveToGallery(): { ok: boolean; id?: string; reason?: string } {
    const r = this.gallery.save(this.game.artwork.id, this.game.fillsRecord(), this.game.palette.id, this.app.clock.now());
    if (r.ok) this.app.cue({ sound: 'ui.confirm', haptic: 'complete' });
    else this.app.cue({ sound: 'ui.softNo', haptic: 'gentleNo' });
    this.persist();
    this.app.changed('colorcalm');
    return r;
  }

  loadFromGallery(id: string): ColorCalmEvent[] {
    const piece = this.gallery.get(id);
    if (!piece) return this.after([{ type: 'invalid', reason: 'not found' }]);
    this.dailyDay = null;
    return this.after(this.game.open(piece.artworkId, piece.fills, piece.palette));
  }

  deleteFromGallery(id: string): boolean {
    const ok = this.gallery.delete(id);
    if (ok) {
      this.persist();
      this.app.changed('colorcalm');
    }
    return ok;
  }

  private after(events: ColorCalmEvent[]): ColorCalmEvent[] {
    for (const e of events) {
      if (e.type !== 'completed' || !e.first) continue;
      this.app.stats('colorcalm').completions++;
      if (e.catalogued) {
        this.app.reward(NEW_GAME_REWARDS.colorcalm, 'solve', 'colorcalm');
        this.app.discover('artworks', e.artworkId);
      } else if (this.dailyDay === dayKey(this.app.clock.now())) {
        this.app.completeDaily('colorcalm');
      }
    }
    this.persist();
    this.app.feedback('colorcalm', events, colorCalmCue);
    if (events.some((e) => e.type === 'completed')) this.app.checkMilestones();
    return events;
  }
}

// ============================================================== Tile Garden

export class TilesController {
  game: TilesGame;
  mode: 'level' | 'daily' = 'level';
  level = 1;
  constructor(private app: Stillwater) {
    const slot = app.save_.games.tiles;
    let restored: TilesGame | null = null;
    if (slot) {
      restored = TilesGame.fromSave(slot);
      this.mode = slot.mode === 'daily' && slot.day === dayKey(app.clock.now()) ? 'daily' : 'level';
      this.level = typeof slot.level === 'number' && slot.level >= 1 ? Math.floor(slot.level) : app.progress.levels.tiles;
      if (slot.mode === 'daily' && this.mode === 'level') restored = this.make(this.level, restored);
    }
    this.game = restored ?? this.make(app.progress.levels.tiles, null);
    this.persist();
  }

  private make(level: number, carry: TilesGame | null): TilesGame {
    this.mode = 'level';
    this.level = level;
    return new TilesGame(generateTilesPuzzle(`level:${level}`, tilesParamsForLevel(level)), this.carry(carry));
  }

  private carry(g: TilesGame | null) {
    return g ? { faces: g.discoveredFaces, layouts: g.completedLayouts } : {};
  }

  private persist(): void {
    this.app.save_.games.tiles = { ...this.game.toSave(), mode: this.mode, level: this.level, day: dayKey(this.app.clock.now()), rewarded: this.game.everSolved };
  }

  playLevel(): TilesGame {
    this.game = this.make(this.app.progress.levels.tiles, this.game);
    this.persist();
    this.app.changed('tiles');
    return this.game;
  }

  playDaily(): TilesGame {
    this.mode = 'daily';
    this.game = new TilesGame(generateTilesDaily(dailySeed('tiles', this.app.clock.now())), this.carry(this.game));
    this.persist();
    this.app.changed('tiles');
    return this.game;
  }

  /** Tap a tile: picks it, matches with the picked one, or switches the pick. */
  select(id: number): TilesEvent[] {
    return this.after(this.game.select(id));
  }
  match(a: number, b: number): TilesEvent[] {
    return this.after(this.game.match(a, b));
  }
  /** Free, undoable reshuffle. Offer it softly after a 'stuck' event. */
  shuffle(): TilesEvent[] {
    return this.after(this.game.shuffle());
  }
  undo(): TilesEvent[] {
    return this.after(this.game.undo());
  }
  restart(): TilesEvent[] {
    return this.after(this.game.restart());
  }
  hint() {
    const h = this.game.hint();
    this.app.cue({ sound: 'ui.select', haptic: 'tap' });
    this.persist();
    this.app.changed('tiles');
    return h;
  }

  private after(events: TilesEvent[]): TilesEvent[] {
    let solved: Extract<TilesEvent, { type: 'solved' }> | undefined;
    for (const e of events) {
      if (e.type === 'match') for (const f of e.discovered) this.app.discover('tiles', `face:${f}`);
      else if (e.type === 'solved') solved = e;
    }
    if (solved) {
      // The engine emits 'solved' once per deal (everSolved), so this pays once.
      const s = this.app.stats('tiles');
      s.completions++;
      const pure = solved.hintsUsed === 0;
      if (pure) s.pureSolves++;
      this.app.reward(NEW_GAME_REWARDS.tiles(this.game.size), 'solve', 'tiles');
      if (pure) this.app.reward(2, 'pure', 'tiles');
      this.app.discover('tiles', `layout:${solved.layout}`);
      if (this.mode === 'daily') this.app.completeDaily('tiles');
      else if (this.level === this.app.progress.levels.tiles) {
        this.app.save_.progress.levels.tiles = this.level + 1;
        s.best = Math.max(s.best, this.level);
      }
    }
    this.persist();
    this.app.feedback('tiles', events, tilesCue);
    if (solved) this.app.checkMilestones();
    return events;
  }
}
