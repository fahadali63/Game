/** Illustrations: files exported from Figma, plus matching pieces drawn here in the same flat style. */
import type { JSX } from 'preact';
import { ARTWORKS, CONSTELLATIONS, KOI_VARIETIES, LANTERN_COLORS, MEADOW_CHAIN, PALETTES, SEA_GLASS, TILE_LAYOUT_BY_ID, artworkById, parseTileLayout, resolveFillColor, type Artwork, type FillColor, type Palette } from '../index';

const files = import.meta.glob('./assets/**/*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const raw = (path: string): string => files[`./assets/${path}.svg`] ?? '';
const uris = new Map<string, string>();
function uri(path: string, edit?: (s: string) => string): string {
  const key = path + (edit ? '~' : '');
  let u = uris.get(key);
  if (!u) {
    const s = raw(path);
    u = `data:image/svg+xml,${encodeURIComponent(edit ? edit(s) : s)}`;
    uris.set(key, u);
  }
  return u;
}

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const s = raw(`icon/${name}`).replace(/<svg width="\d+" height="\d+"/, `<svg width="${size}" height="${size}"`);
  return <span class="icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: s }} />;
}
export function Petal({ size = 14 }: { size?: number }) {
  return (
    <svg class="petal" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2C5.6 7.4 5.6 16.4 12 22C18.4 16.4 18.4 7.4 12 2Z" fill="var(--petalArt)" />
      <path d="M12 8.5V18" stroke="#0B1420" stroke-opacity=".35" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  );
}
export function GameArt({ name, size = 64 }: { name: string; size?: number }) {
  return <img class="game-art" src={uri(`game-art/${name}`)} width={size} height={size} alt="" draggable={false} />;
}
export const koiSrc = (variety: string): string => uri(`koi/${variety}`);
export const objectSrc = (kind: string): string => uri(`sand-object/${kind}`);
/** Plants without the tier badge: the badge is drawn by the board so Zen mode can leave it out. */
export function plantSrc(tier: number): string {
  const name = MEADOW_CHAIN[tier - 1]?.name.toLowerCase() ?? 'seed';
  return uri(`meadow-plant/${name}`, (s) => {
    const at = s.lastIndexOf('<rect ');
    const cut = at < 0 ? s : s.slice(0, at) + s.slice(s.indexOf('/>', s.indexOf('<path', at)) + 2);
    return cut.replace(/viewBox="[^"]*"/, 'viewBox="9 11 38 38"'); // the plant itself, without the tile margin
  });
}
export function RakeIcon({ tool }: { tool: string }) {
  const s = raw(`sand-tool/${tool}`).replace(/<circle cx="28" cy="28" r="2(8|7\.5)"[^>]*\/>/g, '').replaceAll('#EEF4F8', 'currentColor').replace('width="56" height="56" viewBox="0 0 56 56"', 'width="36" height="36" viewBox="10 10 36 36"');
  return <span class="icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: s }} />;
}

// ---------------------------------------------------------------- pieces on SVG boards

/** One smooth piece of sea glass centred on 0,0 (48 by 40). */
export function Glass({ color, symbol }: { color: number; symbol?: boolean }) {
  const c = SEA_GLASS[color]!;
  return (
    <>
      <ellipse rx="24" ry="20" fill={c.hex} />
      <path d="M-23.6 3.5A24 20 0 0 0 23.6 3.5A25 17 0 0 1 -23.6 3.5Z" fill="#000" opacity=".16" />
      <ellipse cx="-5" cy="-9" rx="10" ry="4.5" fill="#fff" opacity=".38" />
      {symbol && <text y="6.5" text-anchor="middle" font-size="19" font-weight="700" fill="#0B1420" opacity=".82">{c.symbol}</text>}
    </>
  );
}
export function Lantern({ color, lit, symbol }: { color: number; lit: boolean; symbol?: boolean }) {
  const c = LANTERN_COLORS[color]!;
  return (
    <>
      {lit && <circle r="24" fill={c.hex} opacity=".28" />}
      {lit && <circle r="20" fill={c.hex} opacity=".35" />}
      <circle r="15" fill={c.hex} opacity={lit ? 1 : 0.82} />
      {symbol ? (
        <text y="5.5" text-anchor="middle" font-size="15" font-weight="700" fill="#0B1420" opacity=".85">{c.symbol}</text>
      ) : (
        <path d="M-5 -13V13M5 -13V13" stroke="#0B1420" stroke-width="1.5" opacity=".28" />
      )}
    </>
  );
}
export const STAR = 'M0 -11L2.96 -2.96L11 0L2.96 2.96L0 11L-2.96 2.96L-11 0L-2.96 -2.96Z';

// ---------------------------------------------------------------- flowers

interface Bloom {
  petal: string;
  deep: string;
  heart: string;
  n: number;
  kind: 'daisy' | 'round' | 'cup' | 'spike' | 'point' | 'double';
}
const BLOOMS: Record<string, Bloom> = {
  chamomile: { petal: '#FFF8E8', deep: '#E9DDBF', heart: '#F5C84B', n: 11, kind: 'daisy' },
  lavender: { petal: '#B79CE8', deep: '#8F74CC', heart: '#8F74CC', n: 0, kind: 'spike' },
  sunflower: { petal: '#F8C53A', deep: '#E09A22', heart: '#6B4226', n: 13, kind: 'daisy' },
  'forget-me-not': { petal: '#7FB2F0', deep: '#5B8FD6', heart: '#FFE27A', n: 5, kind: 'round' },
  tulip: { petal: '#F0718F', deep: '#CF4E70', heart: '#CF4E70', n: 0, kind: 'cup' },
  peony: { petal: '#F4A3C0', deep: '#E07BA1', heart: '#FFE0EA', n: 8, kind: 'double' },
  'water-lily': { petal: '#FBE3EE', deep: '#EFA9C6', heart: '#FFD86B', n: 9, kind: 'point' },
  'night-jasmine': { petal: '#E9ECFF', deep: '#B9C0F0', heart: '#F6D98A', n: 5, kind: 'point' },
  'cherry-blossom': { petal: '#FBC6D8', deep: '#EC92B2', heart: '#E2608C', n: 5, kind: 'round' },
  'moon-orchid': { petal: '#DCC9F7', deep: '#A98BDD', heart: '#F9E7A0', n: 5, kind: 'round' },
};
/** A flower head centred on 0,0, about 44 across. */
export function FlowerHead({ species }: { species: string }): JSX.Element {
  const b = BLOOMS[species] ?? BLOOMS.chamomile!;
  if (b.kind === 'spike')
    return (
      <g>
        {[[-6, 14], [6, 12], [-7, 5], [7, 3], [-6, -4], [6, -6], [-4, -12], [4, -14], [0, -20]].map(([x, y], i) => (
          <ellipse key={i} cx={x} cy={y} rx="6" ry="5" fill={i % 2 ? b.deep : b.petal} />
        ))}
      </g>
    );
  if (b.kind === 'cup')
    return (
      <g>
        <path d="M-14 -10C-16 6 -10 16 0 16C10 16 16 6 14 -10C9 -8 6 -4 0 -14C-6 -4 -9 -8 -14 -10Z" fill={b.petal} />
        <path d="M0 -14C-8 -4 -7 10 0 16C7 10 8 -4 0 -14Z" fill={b.deep} />
      </g>
    );
  const shape = { daisy: [4.2, 9, 12], round: [8, 9, 10], double: [8, 10, 11], point: [0, 0, 0], cup: [0, 0, 0], spike: [0, 0, 0] }[b.kind];
  const ring = (n: number, scale: number, fill: string, off = 0) =>
    Array.from({ length: n }, (_, i) => (
      <g key={`${fill}${i}`} transform={`rotate(${(360 / n) * i + off}) scale(${scale})`}>
        {b.kind === 'point' ? <path d="M0 0C-8 -8 -6 -17 0 -23C6 -17 8 -8 0 0Z" fill={fill} /> : <ellipse cy={-shape[2]!} rx={shape[0]!} ry={shape[1]!} fill={fill} />}
      </g>
    ));
  return (
    <g>
      {b.n > 5 && ring(b.n, 1.06, b.deep, 180 / b.n)}
      {ring(b.n, 1, b.petal)}
      {b.kind === 'double' && ring(6, 0.62, b.deep)}
      {b.kind === 'double' && ring(5, 0.42, b.petal, 20)}
      <circle r={species === 'sunflower' ? 8.5 : 5} fill={b.heart} />
    </g>
  );
}
export function FlowerIcon({ species, size = 56 }: { species: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-30 -30 60 60" aria-hidden="true">
      <FlowerHead species={species} />
    </svg>
  );
}

/** A garden plot: soil from the design, with the plant drawn for its species and stage. */
export function PlotArt({ species, stage, watered }: { species: string | null; stage: string; watered: boolean }) {
  const leaf = '#8CCC80';
  const b = BLOOMS[species ?? ''] ?? BLOOMS.chamomile!;
  const stem = (y: number) => <rect x="50.5" y={y} width="3" height={62 - y} rx="1.5" fill={leaf} />;
  const leaves = (y: number, r = 9) => (
    <>
      <ellipse cx={52 - r * 0.9} cy={y} rx={r} ry={r / 2} transform={`rotate(-20 ${52 - r * 0.9} ${y})`} fill={leaf} />
      <ellipse cx={52 + r * 0.9} cy={y} rx={r} ry={r / 2} transform={`rotate(20 ${52 + r * 0.9} ${y})`} fill={leaf} />
    </>
  );
  return (
    <svg viewBox="0 -12 104 124" class="plot-art" aria-hidden="true">
      <rect y="40" width="104" height="72" rx="24" fill={watered ? '#30241c' : '#3A2C22'} />
      <path d="M0 64C0 50.7 10.7 40 24 40H80C93.3 40 104 50.7 104 64C104 55 93 47 80 47H24C11 47 0 55 0 64Z" fill="#000" opacity=".28" />
      <path d="M22 60V94M52 66V96M82 60V94" stroke="#000" stroke-opacity=".18" stroke-width="2" stroke-linecap="round" />
      {watered && <ellipse cx="52" cy="57" rx="35" ry="7" fill="#8FD4E0" opacity=".2" />}
      {stage === 'seed' && (
        <>
          <ellipse cx="52" cy="58" rx="14" ry="5" fill="#241a13" />
          <ellipse cx="52" cy="55" rx="5" ry="6.5" transform="rotate(20 52 55)" fill="#C9A777" />
        </>
      )}
      {stage === 'sprout' && <g class="sway">{stem(47)}{leaves(47, 7)}</g>}
      {stage === 'young' && <g class="sway">{stem(34)}{leaves(35)}{leaves(48, 8)}</g>}
      {stage === 'budding' && (
        <g class="sway">
          {stem(22)}
          {leaves(40)}
          <ellipse cx="52" cy="18" rx="7" ry="10" fill={b.petal} />
          <path d="M45 21C46 28 58 28 59 21C56 25 48 25 45 21Z" fill={leaf} />
        </g>
      )}
      {stage === 'bloom' && (
        <g class="sway">
          {stem(26)}
          {leaves(43)}
          <g transform="translate(52 15) scale(.98)"><FlowerHead species={species ?? 'chamomile'} /></g>
        </g>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------- decorations (garden and pond)

const pad = (x: number, y: number, r: number, fill: string) => <path d={`M${x} ${y}L${x + r * 0.95} ${y - r * 0.22}A${r} ${r * 0.8} 0 1 0 ${x + r * 0.82} ${y + r * 0.45}Z`} fill={fill} />;
const DECOR: Record<string, JSX.Element> = {
  'stone-path': <><ellipse cx="22" cy="58" rx="15" ry="7" fill="#8B929B" /><ellipse cx="42" cy="42" rx="13" ry="6" fill="#777E88" /><ellipse cx="28" cy="28" rx="11" ry="5" fill="#99A0A9" /><ellipse cx="48" cy="17" rx="9" ry="4" fill="#858C96" /></>,
  'bird-bath': <><ellipse cx="36" cy="64" rx="18" ry="5" fill="#000" opacity=".2" /><path d="M31 34H41L44 62H28Z" fill="#8B929B" /><path d="M12 24H60C58 36 48 40 36 40C24 40 14 36 12 24Z" fill="#A6ADB6" /><ellipse cx="36" cy="24" rx="24" ry="6" fill="#7F868F" /><ellipse cx="36" cy="24" rx="19" ry="4" fill="#8FD4E0" /></>,
  'wind-chime': <><path d="M36 6V16" stroke="#8A6A4B" stroke-width="2" /><path d="M18 22L36 14L54 22Z" fill="#8A6A4B" /><rect x="16" y="22" width="40" height="4" rx="2" fill="#6F5339" /><g fill="#B9D6DF"><rect x="20" y="28" width="4" height="26" rx="2" /><rect x="29" y="28" width="4" height="34" rx="2" /><rect x="39" y="28" width="4" height="30" rx="2" /><rect x="48" y="28" width="4" height="22" rx="2" /></g></>,
  lantern: <><ellipse cx="36" cy="64" rx="14" ry="4" fill="#000" opacity=".2" /><path d="M36 6V16" stroke="#6F5339" stroke-width="2" /><ellipse cx="36" cy="38" rx="20" ry="22" fill="#F08A6E" /><path d="M36 16V60M24 20C18 32 18 44 24 56M48 20C54 32 54 44 48 56" stroke="#B9543B" stroke-width="1.5" fill="none" /><ellipse cx="36" cy="38" rx="9" ry="13" fill="#FFE69E" opacity=".7" /><rect x="27" y="13" width="18" height="5" rx="2" fill="#6F5339" /><rect x="27" y="58" width="18" height="5" rx="2" fill="#6F5339" /></>,
  bench: <><ellipse cx="36" cy="60" rx="30" ry="5" fill="#000" opacity=".2" /><rect x="10" y="20" width="52" height="6" rx="3" fill="#A97B52" /><rect x="10" y="30" width="52" height="6" rx="3" fill="#97693F" /><rect x="8" y="42" width="56" height="7" rx="3" fill="#B98A5E" /><path d="M15 18V60M57 18V60" stroke="#6F5339" stroke-width="4" stroke-linecap="round" /></>,
  'koi-pond': <><ellipse cx="36" cy="44" rx="34" ry="20" fill="#8B929B" /><ellipse cx="36" cy="43" rx="29" ry="16" fill="#2D7380" /><ellipse cx="30" cy="38" rx="14" ry="5" fill="#8FD4E0" opacity=".25" /><path d="M24 48C30 42 40 42 45 47C40 52 30 52 24 48L17 44L19 48L17 53Z" fill="#FFF6EC" /><circle cx="36" cy="47" r="3" fill="#E2553B" />{pad(50, 36, 7, '#6FA35C')}</>,
  arch: <><path d="M12 66V30C12 8 60 8 60 30V66" stroke="#E9E2D3" stroke-width="5" fill="none" /><g fill="#6FA35C"><circle cx="13" cy="44" r="6" /><circle cx="16" cy="26" r="7" /><circle cx="28" cy="15" r="7" /><circle cx="45" cy="15" r="7" /><circle cx="57" cy="27" r="7" /><circle cx="59" cy="46" r="6" /></g><g fill="#F0718F"><circle cx="12" cy="36" r="4.5" /><circle cx="22" cy="19" r="4.5" /><circle cx="36" cy="13" r="5" /><circle cx="51" cy="20" r="4.5" /><circle cx="60" cy="37" r="4.5" /><circle cx="13" cy="54" r="4" /><circle cx="59" cy="55" r="4" /></g></>,
  // pond
  'lily-pad': <>{pad(32, 40, 26, '#5F9960')}<path d="M32 40L12 32M32 40L20 56M32 40L44 58" stroke="#fff" stroke-opacity=".22" stroke-width="1.5" /></>,
  reeds: <><g stroke="#6FA35C" stroke-width="3" stroke-linecap="round" fill="none"><path d="M24 66C24 46 20 34 14 24" /><path d="M34 66V14" /><path d="M42 66C43 48 48 36 56 26" /><path d="M29 66C29 52 26 44 22 40" /></g><g fill="#8A5A3B"><rect x="31" y="8" width="6" height="18" rx="3" /><rect x="11" y="16" width="6" height="15" rx="3" transform="rotate(-24 14 24)" /></g></>,
  'stepping-stones': <><ellipse cx="18" cy="50" rx="14" ry="8" fill="#8B929B" /><ellipse cx="40" cy="36" rx="13" ry="7" fill="#777E88" /><ellipse cx="57" cy="20" rx="11" ry="6" fill="#99A0A9" /><ellipse cx="16" cy="47" rx="8" ry="3" fill="#fff" opacity=".2" /></>,
  lotus: <>{pad(34, 50, 24, '#5F9960')}<g transform="translate(36 40)"><path d="M0 8C-20 6 -26 -4 -26 -10C-14 -10 -4 -4 0 8ZM0 8C20 6 26 -4 26 -10C14 -10 4 -4 0 8Z" fill="#F2C2D2" /><path d="M0 8C-14 2 -16 -12 -14 -18C-6 -14 0 -6 0 8ZM0 8C14 2 16 -12 14 -18C6 -14 0 -6 0 8Z" fill="#EFA9C6" /><path d="M0 8C-8 0 -8 -14 0 -24C8 -14 8 0 0 8Z" fill="#FBE3EE" /></g></>,
  'stone-lantern': <><ellipse cx="36" cy="66" rx="18" ry="4" fill="#000" opacity=".25" /><path d="M14 24L36 10L58 24Z" fill="#7C838D" /><rect x="22" y="24" width="28" height="18" fill="#9AA1AA" /><rect x="29" y="27" width="14" height="12" rx="2" fill="#FFD98A" /><rect x="31" y="42" width="10" height="16" fill="#858C96" /><rect x="22" y="58" width="28" height="7" rx="2" fill="#777E88" /></>,
  fireflies: <>{[[16, 22], [50, 14], [34, 38], [58, 46], [20, 56]].map(([x, y], i) => <g key={i} class="twinkle" style={{ animationDelay: `${i * 0.7}s` }}><circle cx={x} cy={y} r="8" fill="#FFE69E" opacity=".25" /><circle cx={x} cy={y} r="2.6" fill="#FFF2C4" /></g>)}</>,
  bridge: <><path d="M4 52C18 26 54 26 68 52" stroke="#A5482F" stroke-width="8" fill="none" /><path d="M4 40C18 14 54 14 68 40" stroke="#C4583C" stroke-width="4" fill="none" /><path d="M14 30V44M26 23V36M36 21V34M46 23V36M58 30V44" stroke="#C4583C" stroke-width="3" /></>,
  'moon-reflection': <><circle cx="36" cy="36" r="26" fill="#FFF2C4" opacity=".16" /><circle cx="36" cy="34" r="17" fill="#FFF6DA" opacity=".85" /><path d="M14 56H58M22 63H50" stroke="#FFF2C4" stroke-width="2.5" stroke-linecap="round" opacity=".5" /></>,
};
export function Decor({ id, size = 72 }: { id: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">{DECOR[id]}</svg>;
}

// ---------------------------------------------------------------- tile faces (48 x 56)

const figmaFace = (n: string): string => raw(`tile-face/${n}`).replace(/<\/?svg[^>]*>/g, '').replace(/<rect width="48"[^>]*\/>/, '');
const ray = (n: number, el: (i: number) => JSX.Element) => Array.from({ length: n }, (_, i) => <g key={i} transform={`rotate(${(360 / n) * i} 24 28)`}>{el(i)}</g>);
const cloud = <path d="M15 27A6 6 0 0 1 17 15.5A8 8 0 0 1 32 17A5.2 5.2 0 0 1 33 27Z" fill="#9FB6C9" />;
const FACES: Record<string, JSX.Element | string> = {
  'leaf-oak': <><path d="M24 14C28 15 28 19 27 20C32 19 33 24 30 26C35 27 34 33 29 33C29 37 26 39 24 39C22 39 19 37 19 33C14 33 13 27 18 26C15 24 16 19 21 20C20 19 20 15 24 14Z" fill="#8A9A4B" /><path d="M24 19V43" stroke="#5F6C31" stroke-width="1.6" stroke-linecap="round" /></>,
  'leaf-maple': 'maple-leaf',
  'leaf-fern': <><path d="M24 14V43" stroke="#3F7A4C" stroke-width="1.8" stroke-linecap="round" />{[17, 22, 27, 32, 37].map((y, i) => <g key={y} fill="#5FA06B"><ellipse cx={24 - 4 - i} cy={y} rx={4 + i} ry="1.9" transform={`rotate(24 ${20 - i} ${y})`} /><ellipse cx={24 + 4 + i} cy={y} rx={4 + i} ry="1.9" transform={`rotate(-24 ${28 + i} ${y})`} /></g>)}</>,
  'leaf-ginkgo': <><path d="M24 33C16 31 11 26 11 20C16 16 21 16 24 20C27 16 32 16 37 20C37 26 32 31 24 33Z" fill="#E8BC45" /><path d="M24 32V43M24 32L16 21M24 32L32 21" stroke="#B98A1F" stroke-width="1.4" stroke-linecap="round" /></>,
  'shell-scallop': 'scallop',
  'shell-conch': <><path d="M33 16C40 24 34 38 21 42C24 38 23 35 18 33C12 30 14 20 22 17C26 15 30 14 33 16Z" fill="#F0B79A" /><path d="M30 20C33 26 29 34 23 37C25 31 24 27 20 25C23 21 27 19 30 20Z" fill="#D9826A" /></>,
  'shell-nautilus': <><path d="M36 30A12 12 0 1 1 24 18C31 18 36 23 36 30Z" fill="#E9C7A2" /><path d="M36 30H28A4 4 0 1 1 24 26C27 26 28 28 28 30" fill="none" stroke="#B1734A" stroke-width="1.8" /><path d="M24 26V18M20 29L13 26M22 33L17 40M27 33L31 39" stroke="#B1734A" stroke-width="1.5" /></>,
  'shell-cowrie': <><ellipse cx="24" cy="28" rx="11" ry="14" fill="#D8B48A" /><ellipse cx="24" cy="28" rx="3" ry="11" fill="#7A5638" /><path d="M21 20H18M21 24H17M21 28H17M21 32H17M21 36H18M27 20H30M27 24H31M27 28H31M27 32H31M27 36H30" stroke="#F4EFE6" stroke-width="1.4" /></>,
  'flower-lotus': 'lotus',
  'flower-daisy': <>{ray(10, () => <ellipse cx="24" cy="19" rx="2.8" ry="6.5" fill="#A9BED6" />)}<circle cx="24" cy="28" r="4.6" fill="#F0BE3C" /></>,
  'flower-iris': <><path d="M24 31C16 30 12 24 14 16C20 17 23 23 24 31ZM24 31C32 30 36 24 34 16C28 17 25 23 24 31Z" fill="#8E78D6" /><path d="M24 30C19 25 19 18 24 13C29 18 29 25 24 30Z" fill="#B3A2EA" /><path d="M24 30C18 32 17 37 20 40C24 39 25 35 24 30ZM24 30C30 32 31 37 28 40C24 39 23 35 24 30Z" fill="#6F59BD" /><circle cx="24" cy="30" r="2" fill="#F0BE3C" /></>,
  'flower-poppy': <>{ray(4, () => <ellipse cx="24" cy="21" rx="8" ry="7.5" fill="#D9493A" />)}<circle cx="24" cy="28" r="4.5" fill="#33272B" /><circle cx="24" cy="28" r="1.8" fill="#8FA06A" /></>,
  'stone-pebble': <><path d="M12 31C12 23 18 18 25 18C33 18 37 24 36 31C35 37 13 38 12 31Z" fill="#8C95A0" /><path d="M17 26C19 22 24 21 28 22" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round" fill="none" /></>,
  'stone-jade': <><circle cx="24" cy="28" r="12" fill="#5BA784" /><circle cx="24" cy="28" r="4.6" fill="#F4EFE6" /><path d="M15 25C16 21 20 18 24 18.5" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round" fill="none" /></>,
  'stone-quartz': <><path d="M24 13L31 21V36L24 42L17 36V21Z" fill="#C6B6E2" /><path d="M24 13V42L17 36V21Z" fill="#E1D7F1" /><path d="M17 21L24 25L31 21" stroke="#9A86C4" stroke-width="1.3" fill="none" /></>,
  'bird-wren': 'wren',
  'bird-heron': <><path d="M26 15C31 15 29 21 26 24C32 26 34 31 31 34C26 37 18 35 15 38C16 31 20 27 23 25C25 21 23 18 22 17Z" fill="#7F93A8" /><path d="M22 17L12 19L22 19.5Z" fill="#E2A54A" /><path d="M25 35V43M28 34V43" stroke="#6B5A45" stroke-width="1.5" stroke-linecap="round" /><circle cx="25" cy="17.5" r="1" fill="#1E2228" /></>,
  'bird-kingfisher': <><path d="M20 22C27 22 34 28 33 38C25 40 17 34 16 26Z" fill="#2E86A8" /><path d="M18 27C22 27 27 32 27 38C21 37 17 32 18 27Z" fill="#E98A47" /><circle cx="19" cy="21" r="6" fill="#2E86A8" /><path d="M14 20L4.5 22.5L14 24Z" fill="#33272B" /><circle cx="17.5" cy="20" r="1.1" fill="#fff" /></>,
  'blossom-spring': <>{ray(5, () => <ellipse cx="24" cy="20.5" rx="5" ry="6.5" fill="#F3A6BF" />)}<circle cx="24" cy="28" r="3" fill="#D45E86" /></>,
  'blossom-summer': <><ellipse cx="24" cy="36" rx="14" ry="4" fill="#6FA35C" />{[-52, 52, -26, 26, 0].map((a) => <path key={a} d="M24 36C19 29 20 21 24 17C28 21 29 29 24 36Z" fill={a === 0 ? '#FFFFFF' : Math.abs(a) > 40 ? '#C7DDF0' : '#E3EEF8'} stroke="#8FB3D3" stroke-width=".7" transform={`rotate(${a} 24 36)`} />)}</>,
  'blossom-autumn': <>{ray(14, () => <ellipse cx="24" cy="19.5" rx="1.9" ry="7" fill="#E08A2E" />)}{ray(9, () => <ellipse cx="24" cy="23" rx="1.6" ry="4.5" fill="#F3B24C" />)}<circle cx="24" cy="28" r="2.4" fill="#B9621B" /></>,
  'blossom-winter': <>{ray(6, () => <circle cx="24" cy="21" r="6.2" fill="#C33B4F" />)}{ray(3, () => <circle cx="24" cy="25" r="4" fill="#DB6474" />)}<circle cx="24" cy="28" r="3" fill="#F2CF6B" /></>,
  'sky-spring': <>{cloud}<path d="M17 32L15 38M24 32L22 40M31 32L29 38" stroke="#4E8FBF" stroke-width="2.2" stroke-linecap="round" /></>,
  'sky-summer': <><circle cx="24" cy="28" r="7.5" fill="#F3B63C" />{ray(8, () => <path d="M24 17.5V13.5" stroke="#F3B63C" stroke-width="2.4" stroke-linecap="round" />)}</>,
  'sky-autumn': <path d="M11 23H28A4 4 0 1 0 24 19M11 29H34A4.5 4.5 0 1 1 29.5 34M11 35H23A3.5 3.5 0 1 1 19.5 38.5" stroke="#B5714A" stroke-width="2.2" stroke-linecap="round" fill="none" />,
  'sky-winter': <>{ray(6, () => <path d="M24 28V15M24 19L21 16.5M24 19L27 16.5" stroke="#5E93C0" stroke-width="1.9" stroke-linecap="round" fill="none" />)}</>,
};
/** The picture on a tile, in 48 by 56 units. */
export function TileFaceArt({ face }: { face: string }): JSX.Element {
  const f = FACES[face];
  return typeof f === 'string' ? <g dangerouslySetInnerHTML={{ __html: figmaFace(f) }} /> : <g>{f}</g>;
}

// ---------------------------------------------------------------- pictures

export const starColor = '#FFF2C4';
/** Lines that join nearby stars into one figure (a minimum spanning tree). */
export function starLines(stars: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  if (!stars.length) return out;
  const inTree = new Set([0]);
  while (inTree.size < stars.length) {
    let best: [number, number, number] | null = null;
    for (const a of inTree)
      for (let b = 0; b < stars.length; b++) {
        if (inTree.has(b)) continue;
        const d = (stars[a]![0] - stars[b]![0]) ** 2 + (stars[a]![1] - stars[b]![1]) ** 2;
        if (!best || d < best[2]) best = [a, b, d];
      }
    if (!best) break;
    inTree.add(best[1]);
    out.push([best[0], best[1]]);
  }
  return out;
}
export function StarMap({ rows, size = 56 }: { rows: readonly string[]; size?: number }) {
  const stars: [number, number][] = [];
  rows.forEach((r, y) => [...r].forEach((c, x) => c === '#' && stars.push([x, y])));
  const n = Math.max(rows.length, rows[0]?.length ?? 1);
  return (
    <svg width={size} height={size} viewBox={`-.5 -.5 ${n} ${n}`} aria-hidden="true">
      <rect x="-.5" y="-.5" width={n} height={n} rx={n / 6} fill="#10193a" />
      <g stroke="#CFE3FF" stroke-width={n / 90} opacity=".7">
        {starLines(stars).map(([a, b]) => <line key={`${a}-${b}`} x1={stars[a]![0]} y1={stars[a]![1]} x2={stars[b]![0]} y2={stars[b]![1]} />)}
      </g>
      {stars.map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r=".24" fill={starColor} />)}
    </svg>
  );
}

export function Picture({ art, fills, palette, size }: { art: Artwork; fills?: Record<string, FillColor> | ((r: Artwork['regions'][number]) => FillColor | null); palette?: Palette; size?: number }) {
  const pal = palette ?? PALETTES[0]!;
  const get = typeof fills === 'function' ? fills : (r: Artwork['regions'][number]) => (fills ? (fills[r.id] ?? null) : null);
  return (
    <svg class="picture" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {art.regions.map((r) => {
        const c = get(r);
        return <path key={r.id} d={r.path} fill={c === null ? 'var(--paper)' : resolveFillColor(c, pal)} stroke="var(--ink)" stroke-width=".35" />;
      })}
    </svg>
  );
}
export const suggested = (r: Artwork['regions'][number]): FillColor => r.suggested;

function BreathMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="26" fill="var(--accent)" opacity=".16" />
      <circle cx="28" cy="28" r="19" fill="var(--accent)" opacity=".28" />
      <circle cx="28" cy="28" r="12" fill="var(--accent)" />
    </svg>
  );
}
export function LayoutMark({ id, size }: { id: string; size: number }) {
  const lay = TILE_LAYOUT_BY_ID[id];
  if (!lay) return <span />;
  const pos = parseTileLayout(lay);
  const w = Math.max(...pos.map((p) => p.x)) + 2;
  const h = Math.max(...pos.map((p) => p.y)) + 2;
  return (
    <svg width={size} height={size} viewBox={`-.5 -.5 ${w + 1} ${h * 1.2 + 1}`} aria-hidden="true">
      {pos.map((p, i) => <rect key={i} x={p.x - p.z * 0.15} y={(p.y - p.z * 0.3) * 1.2} width="1.8" height="2.2" rx=".4" fill={['#CFC6B2', '#E2DACA', '#F4EFE6', '#FFFFFF'][Math.min(3, p.z)]} stroke="#8F9C80" stroke-width=".12" />)}
    </svg>
  );
}

/** Art for any album entry. */
export function EntryArt({ section, id, size = 48 }: { section: string; id: string; size?: number }): JSX.Element {
  switch (section) {
    case 'seaglass':
      return <svg width={size} height={size} viewBox="-26 -26 52 52" aria-hidden="true"><Glass color={Number(id)} /></svg>;
    case 'blooms':
      return <img src={plantSrc(Number(id))} width={size * 1.15} height={size * 1.15} alt="" />;
    case 'flowers':
      return <FlowerIcon species={id} size={size} />;
    case 'breaths':
      return <BreathMark size={size} />;
    case 'constellations':
      return <StarMap rows={CONSTELLATIONS.find((c) => c.id === id)?.rows ?? []} size={size} />;
    case 'koi': {
      const v = id.split(':')[0]!;
      return (
        <span class={id.endsWith(':legend') ? 'koi-entry legend' : 'koi-entry'} style={{ height: `${size}px` }}>
          <img src={koiSrc(v)} width={size * 1.25} alt="" />
        </span>
      );
    }
    case 'artworks': {
      const a = artworkById(id) ?? ARTWORKS[0]!;
      return <Picture art={a} fills={suggested} size={size} />;
    }
    default: {
      const [kind, key] = id.split(':');
      if (kind === 'layout') return <LayoutMark id={key!} size={size} />;
      return (
        <svg width={size * 0.86} height={size} viewBox="0 0 48 56" aria-hidden="true">
          <rect width="48" height="56" rx="10" fill="#F4EFE6" />
          <TileFaceArt face={key ?? ''} />
        </svg>
      );
    }
  }
}
export const koiName = (id: string): string => KOI_VARIETIES.find((v) => v.id === id)?.name ?? 'Koi';
