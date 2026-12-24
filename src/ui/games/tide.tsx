import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { SEA_GLASS, type TideEvent, type TideHint } from '../../index';
import { app, earning, openDialog, toast } from '../state';
import { GameFrame, SolvedBody, confirmRestart, press } from '../components';
import { Glass } from '../art';
import { isStill } from '../theme';
import { inProgress, nextLevel, ordinal, plural } from '../util';

const W = 64;
const GAP = 22;
const STEP = 45;

export function Tide() {
  const c = app.tide;
  const g = c.game;
  const [hint, setHint] = useState<TideHint | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const moved = useRef<{ from: number; to: number; count: number; fromTop: number } | null>(null);
  const zen = app.settings.zenMode;
  const n = g.state.length;
  const cap = g.capacity;
  const H = cap * STEP + 16;
  const rows = n <= 4 ? 1 : n <= 10 ? 2 : 3;
  const per = Math.ceil(n / rows);
  const ROW = H + 62;
  const pos = (i: number) => {
    const row = Math.floor(i / per);
    const inRow = Math.min(per, n - row * per);
    return { x: ((per - inRow) * (W + GAP)) / 2 + (i - row * per) * (W + GAP), y: 40 + row * ROW };
  };
  const pieceY = (slot: number) => H - 8 - STEP / 2 - slot * STEP;
  const targets = c.selected === null ? [] : g.targetsFor(c.selected);

  useLayoutEffect(() => {
    const m = moved.current;
    moved.current = null;
    if (!m || isStill() || !svg.current) return;
    const a = pos(m.from);
    const b = pos(m.to);
    const len = g.state[m.to]!.length;
    for (let k = 0; k < m.count; k++) {
      const slot = len - 1 - k;
      const el = svg.current.querySelector(`[data-piece="${m.to}-${slot}"]`);
      const dx = a.x - b.x;
      const dy = a.y + pieceY(m.fromTop - k) - (b.y + pieceY(slot));
      const lift = Math.min(dy, a.y - b.y) - pieceY(slot) - 26;
      el?.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx}px, ${lift}px)`, offset: 0.35 }, { transform: `translate(0px, ${Math.min(lift, -pieceY(slot) - 26)}px)`, offset: 0.65 }, { transform: 'none' }],
        { duration: 420, delay: k * 50, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'backwards' },
      );
    }
  });

  const handle = (run: () => TideEvent[]) => {
    const { result, petals } = earning(run);
    setHint(null);
    for (const e of result) {
      if (e.type === 'pour') moved.current = { from: e.move.from, to: e.move.to, count: e.move.amount, fromTop: g.state[e.move.from]!.length + e.move.amount - 1 };
      if (e.type === 'invalid') toast('That pool needs a matching colour on top.');
      if (e.type === 'solved') {
        const pure = g.hintsUsed === 0;
        const daily = c.mode === 'daily';
        setTimeout(() => openDialog('Pool sorted', () => <SolvedBody art="tide-pools" petals={petals} detail={zen ? 'Every pool holds one colour' : `${plural(e.moves, 'move')}${pure ? ', no hints used' : ''}`} badge={daily ? "Today's calm" : undefined} next={daily ? 'Play a level' : 'Next level'} onNext={() => nextLevel('tidepools')} />), isStill() ? 200 : 750);
      }
    }
  };
  const tap = (i: number) => {
    // A direct tap on a pool that cannot take the glass says so, gently.
    const from = c.selected;
    if (from !== null && from !== i && !targets.includes(i) && g.state[i]!.length === cap) toast('That pool is full. Try another.');
    handle(() => c.tap(i));
  };
  const msg = !hint ? null : hint.kind === 'move' ? `Try pouring from the ${ordinal(hint.from)} pool into the ${ordinal(hint.to)}.` : hint.kind === 'undo' ? `Undo ${plural(hint.steps, 'move')} and a way opens up.` : null;
  const solved = g.solved;
  return (
    <GameFrame
      game="tidepools"
      level={c.mode === 'daily' ? 'Today' : String(c.level)}
      statusRight={zen ? undefined : plural(g.moveCount, 'move')}
      message={msg}
      onRestart={() => confirmRestart(() => handle(() => c.restart()), g.moveCount > 0)}
      tools={solved ? [{ icon: 'play', label: 'Next level', primary: true, run: () => nextLevel('tidepools') }] : [
        { icon: 'arrow-u-up-left', label: 'Undo', disabled: g.moveCount === 0, run: () => handle(() => c.undo()) },
        { icon: 'lightbulb', label: 'Hint', run: () => setHint(c.hint()) },
        { icon: 'arrow-counter-clockwise', label: 'Restart', disabled: !inProgress('tidepools', c.mode), run: () => confirmRestart(() => handle(() => c.restart()), g.moveCount > 0) },
      ]}
    >
      <svg ref={svg} class="play" viewBox={`-6 0 ${per * (W + GAP) - GAP + 12} ${rows * ROW - 10}`}>
        {g.state.map((pool, i) => {
          const { x, y } = pos(i);
          const sel = c.selected === i;
          const run = sel ? topRun(pool) : 0;
          const done = pool.length === cap && pool.every((v) => v === pool[0]);
          const hinted = hint?.kind === 'move' && (hint.from === i || hint.to === i);
          const names = pool.length ? pool.map((v) => SEA_GLASS[v]!.name).reverse().join(', ') : 'empty';
          return (
            <g key={i} transform={`translate(${x} ${y})`} class="pool" {...press(() => tap(i), `Pool ${i + 1}: ${names}${sel ? '. Lifted' : ''}${done ? '. Sorted' : ''}`)}>
              <rect x={-GAP / 2} y="-34" width={W + GAP} height={H + 50} fill="transparent" />
              <rect width={W} height={H} rx="27" class={`well${sel || targets.includes(i) ? ' lit' : ''}${done ? ' done' : ''}${hinted ? ' hinted' : ''}`} />
              {done && <ellipse cx={W / 2} cy="12" rx="26" ry="6" class="rim" />}
              {pool.map((color, slot) => (
                <g key={slot} transform={`translate(${W / 2} ${pieceY(slot)})`}>
                  <g data-piece={`${i}-${slot}`} class={`piece${slot >= pool.length - run ? ' lifted' : ''}`}><Glass color={color} symbol={app.settings.colorSymbols} /></g>
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </GameFrame>
  );
}
function topRun(p: readonly number[]): number {
  let n = 0;
  while (n < p.length && p[p.length - 1 - n] === p[p.length - 1]) n++;
  return n;
}
