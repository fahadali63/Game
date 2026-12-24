import { useState } from 'preact/hooks';
import { app, data } from '../state';
import { Badge, Button, Header, Page, Segmented } from '../components';
import { GameArt, Icon, Petal } from '../art';
import { GAMES, dailyStatus, fmt, hours, inProgress, levelOf, playPuzzle, todayKey, type PuzzleId } from '../util';

export function Levels({ id }: { id: PuzzleId }) {
  const [view, setView] = useState<'levels' | 'daily' | 'stats'>('levels');
  const g = GAMES[id];
  const zen = app.settings.zenMode;
  const level = levelOf(id);
  const s = app.stats(id);
  const daily = dailyStatus(id);
  const from = Math.max(1, level - 4);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return { d, on: app.progress.dailies[todayKey(d)]?.includes(id) ?? false };
  });
  return (
    <Page class="levels">
      <Header title={g.name} />
      <section class="hero card">
        <div>{!zen && <><span class="overline">Level</span><strong>{level}</strong></>}</div>
        <GameArt name={g.art!} size={144} />
      </section>
      <div class="levels-body">
        <p>{g.blurb}</p>
        <Segmented label="Show" value={view} onChange={setView} options={zen ? [['levels', 'Levels'], ['daily', 'Daily']] : [['levels', 'Levels'], ['daily', 'Daily'], ['stats', 'Stats']]} />
        {view === 'levels' && !zen && (
          <ul class="chips" aria-label="Your path">
            {Array.from({ length: 12 }, (_, i) => from + i).map((n) => (
              <li key={n} class={n < level ? 'done' : n === level ? 'now' : ''} aria-current={n === level ? 'step' : undefined}>{n < level && <Icon name="check" size={12} />}Level {n}</li>
            ))}
          </ul>
        )}
        {view === 'levels' && zen && <p>Each level opens the next. There is no rush.</p>}
        {view === 'daily' && (
          <>
            <section class="card"><span class="overline">Today</span><h2>Same puzzle for everyone</h2><small>Missing a day changes nothing.</small>{daily === 'done' && <p><Badge good icon="check">Done today</Badge></p>}</section>
            <section class="card"><span class="overline">Last 7 days</span>
              <div class="week-dots">{week.map(({ d, on }) => <span key={d.getTime()} aria-label={`${d.toLocaleDateString('en-GB', { weekday: 'long' })}: ${on ? 'played' : 'rested'}`}><i class={on ? 'on' : ''} />{d.toLocaleDateString('en-GB', { weekday: 'short' })}</span>)}</div>
            </section>
          </>
        )}
        {view === 'stats' && (
          <div class="two">
            <section class="card stat"><span class="overline">Solved</span><strong>{fmt(s.completions)}</strong><small>{g.name}</small></section>
            <section class="card stat"><span class="overline">Without hints</span><strong>{fmt(s.pureSolves)}</strong><small>Pure solves</small></section>
            <section class="card stat"><span class="overline">Time played</span><strong>{hours(s.timeMs)}</strong><small>Calm time</small></section>
            <section class="card stat"><span class="overline">Petals earned</span><strong class="petals"><Petal size={18} />{fmt(data.petals[id] ?? 0)}</strong><small>From this game</small></section>
          </div>
        )}
      </div>
      <div class="foot">
        {view === 'daily'
          ? <Button kind="primary" wide onClick={() => playPuzzle(id, 'daily')}>{daily === 'open' ? 'Continue today' : daily === 'done' ? 'Play it again' : 'Play today'}</Button>
          : <Button kind="primary" wide onClick={() => playPuzzle(id, 'level')}>{inProgress(id, 'level') ? (zen ? 'Continue' : `Continue level ${level}`) : zen ? 'Play' : `Play level ${level}`}</Button>}
      </div>
    </Page>
  );
}
