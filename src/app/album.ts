/**
 * The album's sections, built from each game's own catalogue so the album can
 * never list something a game cannot produce.
 */
import { BREATH_PATTERNS } from '../engine/breathe/breathe';
import { COLORCALM_CATALOGUE } from '../engine/games/colorcalm/colorcalm';
import { SPECIES } from '../engine/games/garden/garden';
import { KOI_BY_ID, KOI_DISCOVERIES } from '../engine/games/koi/koi';
import { MEADOW_CHAIN } from '../engine/games/meadow/meadow';
import { CONSTELLATIONS } from '../engine/games/starlight/starlight';
import { TILES_DISCOVERY_CATALOGUE } from '../engine/games/tiles/tiles';
import { SEA_GLASS } from '../engine/games/tidepools/tidepools';
import type { AlbumSectionDef } from '../engine/meta/album';

export type AlbumSectionId = 'seaglass' | 'blooms' | 'flowers' | 'breaths' | 'constellations' | 'koi' | 'artworks' | 'tiles';

export const ALBUM_SECTIONS: readonly AlbumSectionDef[] = [
  {
    id: 'seaglass',
    name: 'Sea Glass',
    game: 'tidepools',
    entries: SEA_GLASS.map((g) => ({ id: String(g.id), name: g.name, hint: 'Fill a rock pool with this colour.', color: g.hex })),
  },
  {
    id: 'blooms',
    name: 'Meadow Blooms',
    game: 'meadow',
    // Tier 1 (Seed) comes from sowing; everything after is grown by merging.
    entries: MEADOW_CHAIN.map((t) => ({ id: String(t.tier), name: t.name, hint: t.tier === 1 ? 'Sow a seed in the meadow.' : 'Grow it by merging two of the bloom before.' })),
  },
  {
    id: 'flowers',
    name: 'Garden Flowers',
    game: 'garden',
    entries: SPECIES.map((s) => ({ id: s.id, name: s.name, hint: 'Grow and harvest it in your garden.' })),
  },
  {
    id: 'breaths',
    name: 'Breaths',
    game: 'breathe',
    entries: BREATH_PATTERNS.map((b) => ({ id: b.id, name: b.name, hint: 'Finish a full session of this pattern.' })),
  },
  {
    id: 'constellations',
    name: 'Constellations',
    game: 'starlight',
    entries: CONSTELLATIONS.map((c) => ({ id: c.id, name: c.name, hint: 'Reveal it in Starlight.' })),
  },
  {
    id: 'koi',
    name: 'Koi',
    game: 'koi',
    entries: KOI_DISCOVERIES.map((k) => ({
      id: k.id,
      name: k.name,
      hint: k.id.endsWith(':legend') ? 'Watch this koi grow into a legend.' : `${KOI_BY_ID[k.id]?.blurb ?? 'Welcome it to your pond.'}`,
    })),
  },
  {
    id: 'artworks',
    name: 'Paintings',
    game: 'colorcalm',
    entries: COLORCALM_CATALOGUE.map((a) => ({ id: a.id, name: a.name, hint: 'Finish this piece in Color Calm.' })),
  },
  {
    id: 'tiles',
    name: 'Garden Tiles',
    game: 'tiles',
    entries: TILES_DISCOVERY_CATALOGUE.map((t) => ({ id: t.id, name: t.name, hint: t.id.startsWith('layout:') ? 'Clear this whole layout.' : 'Clear a pair of these tiles.' })),
  },
];
