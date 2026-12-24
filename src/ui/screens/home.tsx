import { AMBIENCE_LABEL } from './sounds';
import { app, closeOverlay, go, openSheet, tab } from '../state';
import { Badge, Button, Card, Overline, Page, PetalPill, Ring, RoundButton } from '../components';
import { GameArt, Icon } from '../art';
import { DAILIES, GAMES, about, dailyStatus, featuredDaily, inProgress, levelOf, playDaily, playPuzzle, plural, PUZZLES, type DailyId, type PuzzleId } from '../util';
import { LANTERN_COLORS, MEADOW_CHAIN, MILESTONES, SEA_GLASS, type AmbienceId, type GameId } from '../../index';
import { WeekChart, averageMinutes } from './stats';
import { resolveMode } from '../theme';

export function greeting(h = new Date().getHours()): string {
  if (h < 5) return 'Still up? Take it slow';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
export function dayLine(): string {
  const d = app.progress.daysPlayed;
  if (app.settings.zenMode || d <= 1) return 'Welcome to Stillwater';
  return `Day ${d} with Stillwater`;
}

function DailyPreview({ id }: { id: DailyId }) {
  if (id === 'tidepools')
    return <svg class="mini" viewBox="0 0 88 56" aria-hidden="true">{[0, 1, 2, 3].map((i) => <g key={i}><rect x={8 + i * 19} y="7" width="15" height="42" rx="7" fill="#0b1d19" />{[0, 1, 2].map((j) => <ellipse key={j} cx={15.5 + i * 19} cy={42 - j * 11} rx="5.6" ry="4.6" fill={SEA_GLASS[(i * 3 + j * 2) % 5]!.hex} />)}</g>)}</svg>;
  if (id === 'lanterns')
    return <svg class="mini" viewBox="0 0 88 56" aria-hidden="true">{([[14, 15, 0], [54, 15, 3], [34, 41, 1], [74, 41, 4]] as const).map(([x, y, c]) => <circle key={x} cx={x} cy={y} r="5" fill={LANTERN_COLORS[c]!.hex} />)}</svg>;
  return <span class="mini art"><GameArt name={GAMES[id].art!} size={56} /></span>;
}

function TodayCard() {
  const id = featuredDaily();
  const st = dailyStatus(id);
  const zen = app.settings.zenMode;
  const first = app.progress.daysPlayed <= 1 && st === 'new';
  const n = app.progress.daysPlayed;
  return (
    <section class="card today">
      <button type="button" class="today-open" aria-label="See all of today's puzzles" onClick={() => { app.ui(); openToday(); }}>
        <span class="overline">Today's calm</span>
        <b>{GAMES[id].name}</b>
        <small>{first ? 'A gentle start, no rush' : 'Same puzzle for everyone'}</small>
      </button>
      {!zen && <div class="visits"><strong>{n}</strong><small>{n === 1 ? 'day visited' : 'days visited'}</small></div>}
      <DailyPreview id={id} />
      {st === 'done' ? <Badge good icon="check">Done today{!zen && '  +15'}</Badge> : <Button kind="primary" small onClick={() => playDaily(id)}>{st === 'open' ? 'Continue' : 'Play today'}</Button>}
    </section>
  );
}
const DAILY_LINE: Record<DailyId, string> = { tidepools: 'Sort the sea glass', lanterns: 'Seven pairs to join', starlight: 'A 10 × 10 sky', tiles: 'A quiet deal of tiles', colorcalm: "Today's mandala" };
export function openToday(): void {
  openSheet("Today's calm", () => (
    <>
      <p>Five small puzzles, the same for everyone today. Play any, or none.</p>
      <div class="stack">
        {DAILIES.map((id) => {
          const st = dailyStatus(id);
          return (
            <div class="row sunk" key={id}>
              <GameArt name={GAMES[id].art!} size={48} />
              <span class="row-text"><b>{GAMES[id].name}</b><small>{DAILY_LINE[id]}</small></span>
              {st === 'done' ? <Badge good icon="check">Done today</Badge> : <Button small label={`${st === 'open' ? 'Continue' : 'Play'} ${GAMES[id].name}`} onClick={() => { closeOverlay(); playDaily(id); }}>{st === 'open' ? 'Continue' : 'Play'}</Button>}
            </div>
          );
        })}
      </div>
    </>
  ));
}

export function gameLine(id: GameId): string {
  const zen = app.settings.zenMode;
  const started = app.stats(id).sessions > 0;
  switch (id) {
    case 'tidepools': case 'lanterns': case 'starlight': case 'tiles':
      if (zen || !started) return started ? 'Continue' : 'Start';
      return `Level ${levelOf(id)}${inProgress(id, 'daily') ? ' · Daily' : ''}`;
    case 'garden': {
      const plots = app.garden.plots();
      const ready = plots.filter((p) => p.stage === 'bloom').length;
      if (ready) return zen ? 'Blooms ready' : `${plural(ready, 'bloom')} ready`;
      const next = plots.filter((p) => p.species).map((p) => p.msToBloom);
      return next.length ? (zen ? 'Growing quietly' : `Bloom ${about(Math.min(...next)).toLowerCase()}`) : 'Plant a seed';
    }
    case 'koi': {
      const n = app.koi.view().fish.length;
      return n ? (zen ? 'Koi resting' : `${n} koi resting`) : 'Your pond is waiting';
    }
    case 'meadow': return started ? `${MEADOW_CHAIN[app.meadow.game.highestTier - 1]?.name ?? 'Seed'} found` : 'Sow a seed';
    case 'sandstone': { const n = app.sand.gallery.items.length; return n ? (zen ? 'Gallery' : `Gallery of ${n}`) : 'Fresh sand'; }
    case 'colorcalm': { const n = app.colorcalm.gallery.items.length; return n ? (zen ? 'Paintings saved' : `${plural(n, 'painting')} saved`) : 'Pick a colour'; }
    case 'breathe': return 'Calm · 4 in, 6 out';
    default: {
      const on = (Object.entries(app.soundscape.mix) as [AmbienceId, number][]).filter(([, v]) => v > 0).map(([k]) => AMBIENCE_LABEL[k]);
      return on.length ? on.slice(0, 2).join(', ') : 'Mix your own quiet';
    }
  }
}
export function openGame(id: GameId): void {
  if ((PUZZLES as string[]).includes(id)) go('levels', { id });
  else if (id === 'soundscape') tab('soundscape');
  else go(id);
}
function GameCard({ id }: { id: GameId }) {
  return (
    <Card class="game-card" onClick={() => openGame(id)}>
      <GameArt name={GAMES[id].art!} size={64} />
      <b>{GAMES[id].name}</b>
      <small>{gameLine(id)}</small>
    </Card>
  );
}
function MomentCard({ id, icon }: { id: GameId; icon: string }) {
  return <Card class="moment" onClick={() => openGame(id)}><Icon name={icon} size={22} /><b>{GAMES[id].name}</b><small>{gameLine(id)}</small></Card>;
}
function ContinueCard() {
  const id = PUZZLES.find((p) => inProgress(p, 'level') || inProgress(p, 'daily'));
  if (!id) return null;
  const mode = inProgress(id, 'daily') ? 'daily' : 'level';
  return (
    <section class="card continue">
      <GameArt name={GAMES[id].art!} size={104} />
      <div><span class="overline">Continue</span><b>{GAMES[id].name}</b><small>{mode === 'daily' ? "Today's puzzle" : app.settings.zenMode ? 'Where you left it' : `Level ${levelOf(id)}`}</small></div>
      <Button kind="primary" icon="play" onClick={() => playPuzzle(id as PuzzleId, mode)}>Resume</Button>
    </section>
  );
}

export function Home() {
  const zen = app.settings.zenMode;
  const got = app.progress.milestones.length;
  return (
    <Page class="home">
      <header class="hello">
        <div><h1>{greeting()}</h1><p>{dayLine()}</p></div>
        <span class="mobile"><PetalPill /></span>
        <span class="desktop">
          <RoundButton icon={resolveMode(app.settings.colorScheme) === 'dark' ? 'sun-horizon' : 'moon-stars'} label="Switch between light and dark" onClick={() => app.updateSettings({ colorScheme: resolveMode(app.settings.colorScheme) === 'dark' ? 'light' : 'dark' })} />
          <RoundButton icon="gear-six" label="Settings" onClick={() => tab('settings')} />
        </span>
      </header>
      <div class="home-side">
        <TodayCard />
        <div class="desktop stack">
          {!zen && (
            <section class="card">
              <div class="chart-head"><div><strong>{averageMinutes()}</strong> <small>min</small><p>Average calm this week</p></div><Button small onClick={() => go('stats')}>Details</Button></div>
              <WeekChart compact />
            </section>
          )}
          {!zen && (
            <div class="two">
              <section class="card stat"><span class="row-icon"><Icon name="plant" size={18} /></span><small>Days visited</small><p><strong>{app.progress.daysPlayed}</strong> {app.progress.daysPlayed === 1 ? 'day' : 'days'}</p></section>
              <Card class="stat" onClick={() => go('milestones')}><span class="row-icon"><Icon name="sparkle" size={18} /></span><small>Milestones</small><p><strong>{got}</strong> of {MILESTONES.length}</p></Card>
            </div>
          )}
        </div>
      </div>
      <div class="home-main">
        <Overline>Puzzles</Overline>
        <div class="grid">{PUZZLES.map((id) => <GameCard key={id} id={id} />)}</div>
        <Overline>Grow</Overline>
        <div class="grid">
          <GameCard id="garden" /><GameCard id="koi" /><GameCard id="meadow" />
          <Card class="game-card album-card" onClick={() => tab('album')}>
            <Ring value={app.album.completion} size={64} width={5}><Icon name="book-open-text" size={24} /></Ring>
            <b>Your album</b><small>{zen ? 'Things you have found' : `${app.album.foundCount} of ${app.album.totalCount} found`}</small>
          </Card>
        </div>
        <div class="pair">
          <div><Overline>Create</Overline><div class="grid"><GameCard id="sandstone" /><GameCard id="colorcalm" /></div></div>
          <div><Overline>For a moment</Overline><div class="grid"><MomentCard id="breathe" icon="wind" /><MomentCard id="soundscape" icon="waveform" /></div></div>
        </div>
        <div class="desktop"><ContinueCard /></div>
      </div>
    </Page>
  );
}
