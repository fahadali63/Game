/**
 * Collection album: one place for everything the player has found across the
 * app (sea glass colours, flowers, meadow blooms, constellations, koi...).
 *
 * The album is generic. Each game contributes a section built from its own
 * catalogue; the app facade records finds as game events arrive. Finding
 * something is never time-limited and can never be lost. Completing a section
 * pays a one-off petal gift.
 */
import { dict, hasOwn, isFiniteNumber, isRecord } from '../core/util';

export interface AlbumEntry {
  id: string;
  name: string;
  /** Gentle line shown while the entry is still undiscovered. */
  hint: string;
  /** Optional swatch colour for the UI. */
  color?: string;
}

export interface AlbumSectionDef {
  id: string;
  name: string;
  /** Which game the section belongs to, for deep links from the album. */
  game: string;
  entries: readonly AlbumEntry[];
}

export type AlbumEvent =
  | { type: 'found'; section: string; id: string; name: string; at: number }
  | { type: 'sectionComplete'; section: string; name: string; petals: number };

/** section id -> entry id -> time found (ms). */
export type AlbumSave = Record<string, Record<string, number>>;

export interface AlbumSectionView {
  id: string;
  name: string;
  game: string;
  found: number;
  total: number;
  complete: boolean;
  entries: (AlbumEntry & { found: boolean; foundAt: number | null })[];
}

/** Petals for completing a whole section, paid once. */
export const SECTION_REWARD = 25;

export class Album {
  private readonly defs: readonly AlbumSectionDef[];
  private readonly byId: Readonly<Record<string, AlbumSectionDef>>;
  private readonly entryIds: Readonly<Record<string, Readonly<Record<string, AlbumEntry>>>>;
  private found: Record<string, Map<string, number>>;

  constructor(sections: readonly AlbumSectionDef[], saved?: unknown) {
    const seen = new Set<string>();
    this.defs = sections.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
    this.byId = dict(this.defs.map((s) => [s.id, s]));
    this.entryIds = dict(this.defs.map((s) => [s.id, dict(s.entries.map((e) => [e.id, e]))]));
    this.found = Object.create(null) as Record<string, Map<string, number>>;
    for (const s of this.defs) this.found[s.id] = new Map();
    if (isRecord(saved)) {
      for (const [sid, ids] of Object.entries(saved)) {
        if (!hasOwn(this.byId, sid) || !isRecord(ids)) continue;
        const known = this.entryIds[sid]!;
        const map = this.found[sid]!;
        for (const [id, at] of Object.entries(ids)) {
          if (hasOwn(known, id)) map.set(id, isFiniteNumber(at) && at >= 0 ? at : 0);
        }
      }
    }
  }

  get sections(): readonly AlbumSectionDef[] {
    return this.defs;
  }

  has(section: string, id: string | number): boolean {
    return hasOwn(this.byId, section) ? this.found[section]!.has(String(id)) : false;
  }

  isComplete(section: string): boolean {
    if (!hasOwn(this.byId, section)) return false;
    const def = this.byId[section]!;
    return def.entries.length > 0 && this.found[section]!.size >= def.entries.length;
  }

  /**
   * Record a find. Returns [] for repeats and unknown ids, so callers can
   * forward every game event without filtering.
   */
  record(section: string, id: string | number, now: number): AlbumEvent[] {
    const key = String(id);
    if (!hasOwn(this.byId, section)) return [];
    const known = this.entryIds[section]!;
    if (!hasOwn(known, key)) return [];
    const map = this.found[section]!;
    if (map.has(key)) return [];
    const wasComplete = this.isComplete(section);
    const at = isFiniteNumber(now) && now >= 0 ? now : 0;
    map.set(key, at);
    const events: AlbumEvent[] = [{ type: 'found', section, id: key, name: known[key]!.name, at }];
    if (!wasComplete && this.isComplete(section)) {
      events.push({ type: 'sectionComplete', section, name: this.byId[section]!.name, petals: SECTION_REWARD });
    }
    return events;
  }

  /** Record several finds at once (used to backfill from existing saves). */
  recordAll(section: string, ids: Iterable<string | number>, now: number): AlbumEvent[] {
    const out: AlbumEvent[] = [];
    for (const id of ids) out.push(...this.record(section, id, now));
    return out;
  }

  get foundCount(): number {
    let n = 0;
    for (const s of this.defs) n += this.found[s.id]!.size;
    return n;
  }

  get totalCount(): number {
    return this.defs.reduce((n, s) => n + s.entries.length, 0);
  }

  /** 0..1 across every section. */
  get completion(): number {
    const total = this.totalCount;
    return total === 0 ? 0 : this.foundCount / total;
  }

  /** Most recent finds first, for a "recently found" strip. */
  recent(limit = 6): { section: string; id: string; name: string; at: number }[] {
    const all: { section: string; id: string; name: string; at: number }[] = [];
    for (const s of this.defs) {
      for (const [id, at] of this.found[s.id]!) all.push({ section: s.id, id, name: this.entryIds[s.id]![id]!.name, at });
    }
    return all.sort((a, b) => b.at - a.at).slice(0, Math.max(0, limit));
  }

  view(): AlbumSectionView[] {
    return this.defs.map((s) => {
      const map = this.found[s.id]!;
      return {
        id: s.id,
        name: s.name,
        game: s.game,
        found: map.size,
        total: s.entries.length,
        complete: this.isComplete(s.id),
        entries: s.entries.map((e) => ({ ...e, found: map.has(e.id), foundAt: map.get(e.id) ?? null })),
      };
    });
  }

  toSave(): AlbumSave {
    const out: AlbumSave = {};
    for (const s of this.defs) {
      const map = this.found[s.id]!;
      if (map.size) out[s.id] = Object.fromEntries(map);
    }
    return out;
  }
}
