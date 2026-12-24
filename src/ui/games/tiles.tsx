import { useEffect, useState } from 'preact/hooks';
import { TILE_FACE_BY_ID, type TilesEvent, type TilesHint } from '../../index';
import { app, earning, openDialog, toast } from '../state';
import { Button, GameFrame, SolvedBody, confirmRestart, press } from '../components';
import { TileFaceArt } from '../art';
import { isStill } from '../theme';
import { inProgress, nextLevel, plural } from '../util';

const HX = 25;
const HY = 30;
const LIFT = 7;

export function Tiles() {
  const c = app.tiles;
  const g = c.game;
  const zen = app.settings.zenMode;
  const [hint, setHint] = useState<TilesHint | null>(null);
  const [leaving, setLeaving] = useState<number[]>([]);
  const tiles = g.tiles;
  const stuck = !g.solved && g.remaining > 0 && !hasPair();
  useEffect(() => setLeaving([]), [g]);

  function hasPair(): boolean {
    const free = tiles.filter((t) => t.alive && t.free);
    const seen = new Set<string>();
    for (const t of free) {
      const k = TILE_FACE_BY_ID[t.face]?.family ?? t.face;
      if (seen.has(k)) return true;
      seen.add(k);
    }
    return false;
  }
  const after = (run: () => TilesEvent[]) => {
    const { result, petals } = earning(run);
    setHint(null);
    for (const e of result) {
      if (e.type === 'match' && !isStill()) {
        const pair = [e.a, e.b];
        setLeaving((l) => [...l, ...pair]);
        setTimeout(() => setLeaving((l) => l.filter((x) => !pair.includes(x))), 340);
      }
      if (e.type === 'blocked') toast('That tile is resting under another, or held on both sides.');
      if (e.type === 'solved') {
        const daily = c.mode === 'daily';
        setTimeout(() => openDialog('Garden cleared', () => <SolvedBody art="tile-garden" petals={petals} detail={zen ? 'Every tile found its pair' : `${plural(g.size, 'tile')}, all in pairs`} badge={daily ? "Today's calm" : undefined} next={daily ? 'Play a level' : 'Next level'} onNext={() => nextLevel('tiles')} />), 500);
      }
    }
  };
  const xs = tiles.map((t) => t.x);
  const ys = tiles.map((t) => t.y);
  const x0 = Math.min(...xs) * HX - 26;
  const y0 = Math.min(...ys) * HY - 34;
  const vb = `${x0} ${y0} ${(Math.max(...xs) + 2) * HX - x0 + 8} ${(Math.max(...ys) + 2) * HY - y0 + 14}`;
  const shown = tiles.filter((t) => t.alive || leaving.includes(t.id)).sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
  const pair = hint?.kind === 'pair' ? [hint.a, hint.b] : [];
  const face = hint?.kind === 'pair' ? tiles.find((t) => t.id === hint.a)?.face : undefined;
  const fam = face ? TILE_FACE_BY_ID[face]?.family : null;
  const msg = face ? `These two ${fam === 'blossoms' ? 'blossom' : fam === 'skies' ? 'sky' : TILE_FACE_BY_ID[face]!.name.toLowerCase()} tiles are both free.` : null;
  const shuffle = () => after(() => c.shuffle());
  return (
    <GameFrame
      game="tiles" level={c.mode === 'daily' ? 'Today' : String(c.level)}
      statusRight={zen ? undefined : `${plural(g.remaining, 'tile')} left`} message={msg}
      extra={stuck && (
        <section class="card offer"><b>No free pairs right now</b><p>A shuffle is free and can be undone. It opens things up.</p><Button kind="primary" icon="shuffle" quiet onClick={shuffle}>Shuffle the tiles</Button></section>
      )}
      onRestart={() => confirmRestart(() => after(() => c.restart()), inProgress('tiles', c.mode))}
      tools={g.solved ? [{ icon: 'play', label: 'Next level', primary: true, run: () => nextLevel('tiles') }] : [
        { icon: 'arrow-u-up-left', label: 'Undo', disabled: !g.canUndo, run: () => after(() => c.undo()) },
        { icon: 'lightbulb', label: 'Hint', run: () => setHint(c.hint()) },
        { icon: 'shuffle', label: 'Shuffle', run: shuffle },
      ]}
    >
      <svg class="play" viewBox={vb}>
        {shown.map((t) => {
          const f = TILE_FACE_BY_ID[t.face];
          const sel = g.selected === t.id;
          const gone = !t.alive;
          return (
            <g key={t.id} transform={`translate(${t.x * HX - t.z * 3} ${t.y * HY - t.z * LIFT})`}
              {...(gone ? { 'aria-hidden': true } : press(() => after(() => c.select(t.id)), `${f?.name ?? 'Tile'}${sel ? ', picked' : ''}${t.free ? '' : ', resting'}`))}>
              <g class={`tile${sel ? ' sel' : ''}${gone ? ' gone' : ''}${t.free ? '' : ' held'}${pair.includes(t.id) ? ' hinted' : ''}`}>
                <rect x="1.5" y="7" width="48" height="56" rx="10" fill="#000" opacity=".2" />
                <rect x="1" y="5" width="48" height="56" rx="10" fill="#A9B89A" />
                <rect x="1" y="1" width="48" height="56" rx="10" fill="#F4EFE6" stroke="#CFC8B8" stroke-width=".7" />
                <g transform="translate(1 1)"><TileFaceArt face={t.face} /></g>
                <rect x="1" y="1" width="48" height="56" rx="10" class="edge" />
              </g>
            </g>
          );
        })}
      </svg>
    </GameFrame>
  );
}
