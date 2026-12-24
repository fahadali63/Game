import { useState } from 'preact/hooks';
import { app, calmWeek, data, go, type DayCalm } from '../state';
import { Button, Card, Header, Overline, Page, Segmented } from '../components';
import { Icon, Petal } from '../art';
import { fmt, plural, todayKey } from '../util';
import { MILESTONES, type GameId } from '../../index';

const whole = (m: number) => (m > 0 && m < 1 ? '<1' : String(Math.round(m)));
/** Mean over the days that had any calm time, so quiet days never pull it down. */
export function averageMinutes(weeksAgo = 0, games?: readonly GameId[]): string {
  const days = calmWeek(weeksAgo, games).filter((d) => d.minutes > 0);
  return whole(days.length ? days.reduce((t, d) => t + d.minutes, 0) / days.length : 0);
}

export function WeekChart({ compact, days = calmWeek() }: { compact?: boolean; days?: DayCalm[] }) {
  const max = Math.max(10, ...days.map((d) => d.minutes));
  const top = days.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  return (
    <ul class={`bars${compact ? ' compact' : ''}`} aria-label="Minutes of calm per day">
      {days.map((d) => {
        const best = d === top && d.minutes > 0;
        return (
          <li key={d.key} class={best ? 'best' : ''} title={`${whole(d.minutes)} min`}>
            <span class="bar-space">
              {d.minutes > 0 && (!compact || best) && <em>{whole(d.minutes)}m</em>}
              <i style={{ height: `${d.minutes > 0 ? Math.max(16, (d.minutes / max) * 100) : 0}%` }} class={d.minutes > 0 ? '' : 'none'} />
            </span>
            <span>{d.date.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
            <span class="sr">{Math.round(d.minutes)} minutes</span>
          </li>
        );
      })}
    </ul>
  );
}

function Visits() {
  const cells = Array.from({ length: 35 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 34 + i);
    return { d, on: Object.keys(data.calm[todayKey(d)] ?? {}).length > 0 };
  });
  return <div class="visit-grid" role="img" aria-label={`${cells.filter((c) => c.on).length} of the last 35 days had some calm time`}>{cells.map(({ d, on }) => <i key={d.getTime()} class={on ? 'on' : ''} />)}</div>;
}

export function Stats() {
  const [view, setView] = useState<'all' | 'breathe' | 'days'>('all');
  const [week, setWeek] = useState(0);
  const games: GameId[] | undefined = view === 'breathe' ? ['breathe'] : undefined;
  const days = calmWeek(week, games);
  const today = calmWeek(0)[6]!.minutes;
  const any = Object.keys(data.calm).length > 0;
  const breathe = app.stats('breathe');
  const got = app.progress.milestones.length;
  return (
    <Page class="stats">
      <Header title="Calm stats" />
      <Segmented label="Show" value={view} onChange={setView} options={[['all', 'All calm'], ['breathe', 'Breathe'], ['days', 'Days']]} />
      <div class="stats-main">
        {view === 'days' ? (
          <section class="card"><p class="big"><strong>{app.progress.daysPlayed}</strong> {app.progress.daysPlayed === 1 ? 'day' : 'days'} visited</p><Visits /><small>The last five weeks. Days off are part of it.</small></section>
        ) : (
          <section class="card">
            <div class="chart-head"><p class="big"><strong>{averageMinutes(week, games)}</strong> min average calm</p>
              <Button small onClick={() => setWeek(week ? 0 : 1)}>{week ? 'Last week' : 'This week'}</Button></div>
            <div class="sunken"><WeekChart days={days} /></div>
            {!any && <small>Your quiet time will gather here as you play.</small>}
          </section>
        )}
      </div>
      <Overline>So far</Overline>
      <div class="two trio">
        <section class="card stat"><span class="row-icon"><Petal /></span><small>Puzzles solved</small><p><strong>{fmt(data.solved[todayKey()] ?? 0)}</strong> today</p></section>
        <section class="card stat"><span class="row-icon"><Icon name="moon-stars" size={18} /></span><small>Calm time</small><p><strong>{whole(today)}</strong> min today</p></section>
        <section class="card stat"><span class="row-icon"><Icon name="wind" size={18} /></span><small>Breathing</small><p><strong>{fmt(Math.round(breathe.timeMs / 60_000))}</strong> min · {plural(breathe.completions, 'session')}</p></section>
        <Card class="stat" onClick={() => go('milestones')}><span class="row-icon"><Icon name="sparkle" size={18} /></span><small>Milestones</small><p><strong>{got}</strong> of {MILESTONES.length}</p></Card>
      </div>
    </Page>
  );
}
