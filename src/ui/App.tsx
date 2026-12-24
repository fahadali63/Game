import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { app, asleep, data, dismissToast, go, home, overlay, route, setPlace, stack, tab, toasts, wakeUp } from './state';
import { OverlayHost, RoundButton } from './components';
import { Icon, Petal } from './art';
import { applyTheme } from './theme';
import { keepAwake } from './native';
import { GAMES, fmt, type PuzzleId } from './util';
import { AMBIENCE_IDS, type GameId } from '../index';
import { Home } from './screens/home';
import { Intro, Splash } from './screens/start';
import { Levels } from './screens/levels';
import { Stats } from './screens/stats';
import { Drifted, Sounds } from './screens/sounds';
import { AlbumScreen } from './screens/album';
import { About, Avatar, Backup, Milestones, Profile, SettingsScreen, Themes, clearPreview, previewing } from './screens/settings';
import { Tide } from './games/tide';
import { Lanterns } from './games/lanterns';
import { Starlight } from './games/starlight';
import { Tiles } from './games/tiles';
import { Meadow } from './games/meadow';
import { Garden } from './games/garden';
import { Koi } from './games/koi';
import { Gallery, Sand } from './games/sand';
import { ColorCalm, Paint } from './games/colorcalm';
import { Breathe } from './games/breathe';

const SCREENS: Record<string, () => JSX.Element> = {
  home: Home, album: AlbumScreen, soundscape: Sounds, settings: SettingsScreen, stats: Stats, profile: Profile, milestones: Milestones, themes: Themes, backup: Backup, about: About,
  tidepools: Tide, lanterns: Lanterns, starlight: Starlight, tiles: Tiles, meadow: Meadow, garden: Garden, koi: Koi, sandstone: Sand, gallery: Gallery, colorcalm: ColorCalm, paint: Paint, breathe: Breathe,
};
const NAV: [string, string, string][] = [['home', 'Home', 'house-simple'], ['album', 'Album', 'book-open-text'], ['soundscape', 'Sounds', 'waveform'], ['settings', 'Settings', 'gear-six']];
const gameOf = (name: string): GameId | null => (name === 'paint' ? 'colorcalm' : name === 'gallery' ? 'sandstone' : name in GAMES ? (name as GameId) : null);

/** Tell the engine where we are, and count calm time as it passes. */
function track(name: string): void {
  // A breathing session keeps its own time, so its screen is not counted twice.
  const game = name === 'breathe' ? null : gameOf(name);
  if (app.currentGame === game) return;
  setPlace(game);
  if (game) app.enter(game);
  else app.leave();
}

function Sidebar({ at }: { at: string }) {
  const zen = app.settings.zenMode;
  const row = (id: string, label: string, icon: string, run: () => void) => (
    <button type="button" key={id} class={at === id ? 'on' : ''} aria-current={at === id ? 'page' : undefined} onClick={() => { app.ui(); run(); }}><Icon name={at === id && icon !== 'star' && icon !== 'sparkle' ? `${icon}-fill` : icon} />{label}</button>
  );
  return (
    <aside class="sidebar">
      <button type="button" class="brand" onClick={home}><span class="brand-mark" aria-hidden="true" />Stillwater</button>
      <nav aria-label="Main">
        {row('home', 'Home', 'house-simple', home)}
        {row('album', 'Album', 'book-open-text', () => tab('album'))}
        {row('soundscape', 'Sounds', 'waveform', () => tab('soundscape'))}
        {row('breathe', 'Breathe', 'wind', () => tab('breathe'))}
        {row('stats', 'Calm stats', 'star', () => tab('stats'))}
        {row('settings', 'Settings', 'gear-six', () => tab('settings'))}
      </nav>
      <div class="grow" />
      {!zen && <section class="card side-petals"><span class="overline">Petals</span><strong><Petal size={18} />{fmt(app.petals)}</strong><small>Day {fmt(app.progress.daysPlayed)} with Stillwater</small></section>}
      <button type="button" class="side-me" onClick={() => { app.ui(); go('profile'); }}><Avatar /><span class="row-text"><b>{data.name || 'You'}</b><small>View profile</small></span><Icon name="caret-right" size={16} /></button>
    </aside>
  );
}
function BottomNav({ at }: { at: string }) {
  return (
    <nav class="bottom-nav" aria-label="Main">
      {NAV.map(([id, label, icon]) => (
        <button type="button" key={id} class={at === id ? 'on' : ''} aria-current={at === id ? 'page' : undefined} aria-label={label} onClick={() => { app.ui(); id === 'home' ? home() : tab(id); }}><Icon name={at === id ? `${icon}-fill` : icon} size={22} />{at === id && <span>{label}</span>}</button>
      ))}
    </nav>
  );
}

export function App() {
  const [booting, setBooting] = useState(true);
  const r = route();
  const s = app.settings;
  const themeId = previewing && r.name === 'themes' ? previewing : s.theme;
  if (r.name !== 'themes' && previewing) clearPreview();
  applyTheme(themeId, s.colorScheme, s.reducedMotion);

  useEffect(() => {
    const t = setTimeout(() => setBooting(false), data.introSeen ? 700 : 1200);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    track(r.name);
    document.querySelector('.view')?.scrollTo(0, 0);
    document.title = `${GAMES[r.name as GameId]?.name ?? { album: 'Album', settings: 'Settings', stats: 'Calm stats' }[r.name] ?? ''}${r.name === 'home' ? '' : ' · '}Stillwater`.replace(/^ · /, '');
  }, [r.name, r.id]);
  const listening = r.name === 'soundscape' && !s.muted && (s.musicEnabled || AMBIENCE_IDS.some((k) => app.soundscape.mix[k] > 0));
  useEffect(() => { void keepAwake(s.keepAwake && (r.name === 'breathe' || listening)); });

  if (booting) return <Splash />;
  if (!data.introSeen) return <Intro />;
  const nav = NAV.some(([id]) => id === r.name) && stack.length <= 2;
  const isGame = gameOf(r.name) !== null && !['soundscape', 'colorcalm', 'gallery', 'breathe'].includes(r.name);
  const Screen = SCREENS[r.name];
  return (
    <>
      <div class={`shell${nav ? ' has-nav' : ''}${isGame ? ' in-game' : ''}${s.leftHanded ? ' left' : ''}`} inert={overlay !== null}>
        <Sidebar at={r.name} />
        <div class="view" key={`${r.name}${r.id ?? ''}`}>{r.name === 'levels' ? <Levels id={r.id as PuzzleId} /> : Screen ? <Screen /> : <Home />}</div>
        {nav && <BottomNav at={r.name} />}
      </div>
      <OverlayHost />
      <div class="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} class={`toast ${t.tone}`}><span>{t.text}</span>{t.sticky && <RoundButton icon="x" label="Close" onClick={() => dismissToast(t.id)} />}</div>)}
      </div>
      {asleep && <Drifted onWake={wakeUp} />}
    </>
  );
}
