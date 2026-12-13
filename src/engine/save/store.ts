/**
 * Save system.
 *
 * - One JSON document holds everything, wrapped in an envelope with a version
 *   and checksum so a half-written or corrupted save is detected.
 * - Before each write the previous good save is copied to a backup key. On
 *   load we try the main save, then the backup, then fall back to a fresh one.
 * - Writes are queued (never interleaved) and debounced so rapid play doesn't
 *   hammer storage. `flush()` writes immediately (call on app pause).
 * - Unknown/old versions are migrated step by step; every field is sanitised.
 */
import type { KeyValueStore } from '../../platform/storage';
import { checksum, isRecord } from '../core/util';
import type { LanternSave } from '../games/lanterns/lanterns';
import type { MeadowSave } from '../games/meadow/meadow';
import type { GardenSave } from '../games/garden/garden';
import type { SandGarden, SavedGarden } from '../games/sandstone/sandstone';
import type { TideSave } from '../games/tidepools/tidepools';
import type { StarlightSave } from '../games/starlight/starlight';
import type { KoiSave } from '../games/koi/koi';
import type { ColorCalmSave, ColorPiece } from '../games/colorcalm/colorcalm';
import type { TilesSave } from '../games/tiles/tiles';
import type { AlbumSave } from '../meta/album';
import { defaultProgress, sanitizeProgress, type Progress } from '../meta/progress';
import { defaultSettings, sanitizeSettings, type Settings } from '../meta/settings';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'stillwater.save';
export const BACKUP_KEY = 'stillwater.save.backup';

/** Which puzzle a slot holds: the next level, or today's daily. */
export interface SlotMeta {
  mode: 'level' | 'daily';
  level?: number;
  day?: string;
  /** The solve reward for this puzzle was already paid. */
  rewarded?: boolean;
}

export interface SaveData {
  version: number;
  savedAt: number;
  settings: Settings;
  progress: Progress;
  games: {
    tidepools: (TideSave & SlotMeta) | null;
    lanterns: (LanternSave & SlotMeta) | null;
    meadow: MeadowSave | null;
    garden: GardenSave | null;
    sandstone: { current: SandGarden | null; gallery: SavedGarden[] };
    starlight: (StarlightSave & SlotMeta) | null;
    koi: KoiSave | null;
    colorcalm: { current: (ColorCalmSave & { daily?: string }) | null; gallery: ColorPiece[] };
    tiles: (TilesSave & SlotMeta) | null;
  };
  /** Collection album: section id -> entry id -> time found. */
  album: AlbumSave;
}

export function defaultSave(now = 0): SaveData {
  return {
    version: SAVE_VERSION,
    savedAt: now,
    settings: defaultSettings(),
    progress: defaultProgress(),
    games: {
      tidepools: null,
      lanterns: null,
      meadow: null,
      garden: null,
      sandstone: { current: null, gallery: [] },
      starlight: null,
      koi: null,
      colorcalm: { current: null, gallery: [] },
      tiles: null,
    },
    album: {},
  };
}

interface Envelope {
  v: number;
  sum: string;
  data: string;
}

export function encodeSave(data: SaveData): string {
  const json = JSON.stringify(data);
  const env: Envelope = { v: data.version, sum: checksum(json), data: json };
  return JSON.stringify(env);
}

/** Returns the parsed save, or null if missing / corrupted. */
export function decodeSave(text: string | null): SaveData | null {
  if (!text) return null;
  try {
    const env = JSON.parse(text) as Envelope;
    if (!isRecord(env) || typeof env.data !== 'string' || typeof env.sum !== 'string') return null;
    if (checksum(env.data) !== env.sum) return null;
    const raw = JSON.parse(env.data) as unknown;
    return sanitizeSave(migrate(raw));
  } catch {
    return null;
  }
}

/** Step-by-step migrations. Add `case n:` blocks when SAVE_VERSION increases. */
export function migrate(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  let v = typeof raw.version === 'number' ? raw.version : 0;
  const out: Record<string, unknown> = { ...raw };
  while (v < SAVE_VERSION) {
    switch (v) {
      case 0:
        // Pre-release saves had no games block.
        out.games ??= {};
        break;
    }
    v++;
  }
  out.version = SAVE_VERSION;
  return out;
}

export function sanitizeSave(raw: unknown): SaveData {
  const d = defaultSave();
  if (!isRecord(raw)) return d;
  if (typeof raw.version === 'number' && raw.version > SAVE_VERSION) {
    // A save from a newer app version: keep what we understand.
    console.warn('[stillwater] save is from a newer version; loading compatible parts');
  }
  const games = isRecord(raw.games) ? raw.games : {};
  const sand = isRecord(games.sandstone) ? games.sandstone : {};
  const paint = isRecord(games.colorcalm) ? games.colorcalm : {};
  const obj = <T>(v: unknown): T | null => (isRecord(v) ? (v as T) : null);
  return {
    version: SAVE_VERSION,
    savedAt: typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) ? raw.savedAt : 0,
    settings: sanitizeSettings(raw.settings),
    progress: sanitizeProgress(raw.progress),
    games: {
      // Each game's own fromSave() validates the inner structure.
      tidepools: obj<TideSave & SlotMeta>(games.tidepools),
      lanterns: obj<LanternSave & SlotMeta>(games.lanterns),
      meadow: obj<MeadowSave>(games.meadow),
      garden: obj<GardenSave>(games.garden),
      sandstone: {
        current: obj<SandGarden>(sand.current),
        gallery: Array.isArray(sand.gallery) ? (sand.gallery.filter(isRecord) as unknown as SavedGarden[]) : [],
      },
      starlight: obj<StarlightSave & SlotMeta>(games.starlight),
      koi: obj<KoiSave>(games.koi),
      colorcalm: {
        current: obj<ColorCalmSave & { daily?: string }>(paint.current),
        // ColorGallery re-validates each piece.
        gallery: Array.isArray(paint.gallery) ? (paint.gallery.filter(isRecord).slice(0, 64) as unknown as ColorPiece[]) : [],
      },
      tiles: obj<TilesSave & SlotMeta>(games.tiles),
    },
    // Album re-validates against the catalogues when constructed.
    album: isRecord(raw.album) ? (raw.album as AlbumSave) : {},
  };
}

export type LoadSource = 'main' | 'backup' | 'fresh';

export class SaveStore {
  private queue: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: SaveData | null = null;
  private lastGood: string | null = null;
  /** Number of failed writes, surfaced so the UI can show a gentle warning. */
  writeErrors = 0;
  /** Called after any failed write (debounced or flushed). */
  onWriteError: ((errors: number) => void) | null = null;

  constructor(
    private kv: KeyValueStore,
    private debounceMs = 800,
  ) {}

  async load(now = Date.now()): Promise<{ data: SaveData; source: LoadSource }> {
    const main = await this.safeGet(SAVE_KEY);
    const fromMain = decodeSave(main);
    if (fromMain) {
      this.lastGood = main;
      return { data: fromMain, source: 'main' };
    }
    const backup = await this.safeGet(BACKUP_KEY);
    const fromBackup = decodeSave(backup);
    if (fromBackup) {
      this.lastGood = backup;
      return { data: fromBackup, source: 'backup' };
    }
    return { data: defaultSave(now), source: 'fresh' };
  }

  /** Debounced save. The latest data wins. */
  schedule(data: SaveData): void {
    this.pending = data;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.debounceMs);
  }

  /** Write any pending data now. Safe to call repeatedly. */
  flush(data?: SaveData): Promise<void> {
    if (data) this.pending = data;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const toWrite = this.pending;
    this.pending = null;
    if (!toWrite) return this.queue;
    this.queue = this.queue.then(() => this.write(toWrite)).catch(() => undefined);
    return this.queue;
  }

  private async write(data: SaveData): Promise<void> {
    const text = encodeSave(data);
    try {
      if (this.lastGood && this.lastGood !== text) await this.kv.set(BACKUP_KEY, this.lastGood);
      await this.kv.set(SAVE_KEY, text);
      this.lastGood = text;
    } catch (err) {
      this.writeErrors++;
      console.error('[stillwater] save failed', err);
      this.onWriteError?.(this.writeErrors);
    }
  }

  /** Portable backup string the player can copy or share to a file. */
  exportString(data: SaveData): string {
    const text = encodeSave(data);
    return `SW1:${base64Encode(text)}`;
  }

  /** Validates an exported string; returns the save or null. Does not write. */
  importString(s: string): SaveData | null {
    const trimmed = s.trim();
    if (!trimmed.startsWith('SW1:')) return null;
    try {
      return decodeSave(base64Decode(trimmed.slice(4)));
    } catch {
      return null;
    }
  }

  async wipe(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
    await this.queue;
    await this.kv.remove(SAVE_KEY);
    await this.kv.remove(BACKUP_KEY);
    this.lastGood = null;
  }

  private async safeGet(key: string): Promise<string | null> {
    try {
      return await this.kv.get(key);
    } catch {
      return null;
    }
  }
}

function base64Encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function base64Decode(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
