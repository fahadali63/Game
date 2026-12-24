import { useRef, useState } from 'preact/hooks';
import type { StarCell, StarlightEvent, StarlightHint } from '../../index';
import { app, earning, tab } from '../state';
import { Badge, Button, GameFrame, Header, Page, Segmented, confirmRestart } from '../components';
import { Petal, STAR, starColor, starLines } from '../art';
import { inProgress, nextLevel } from '../util';

const BLURB: Record<string, string> = {
  crescent: 'A thin new moon, just setting out.', leaf: 'One leaf, drifting down from a tall dark tree.', shell: 'Hold it close and you can hear the tide.', lantern: 'A small light, left on for you.',
  snail: 'In no hurry at all. It always arrives.', teapot: 'Warm, round and always pouring.', 'little-bear': 'It keeps the north star at the tip of its tail.', pine: 'Green all winter, and quiet all year.',
  koi: 'It swam upstream until it reached the sky.', mountain: 'It has not moved for a very long time.', wave: 'It folds over, and begins again.', butterfly: 'Two wings, opening slowly.',
  swan: 'Gliding along the river of the Milky Way.', heron: 'Perfectly still, watching the water.', owl: 'Awake while everything else sleeps.', lotus: 'It opens at first light, clean from the mud.',
};
const C = 34;

export function Starlight() {
  const c = app.starlight;
  const g = c.game;
  const { width: w, height: h } = g;
  const [brush, setBrush] = useState<'star' | 'dark'>('star');
  const [hint, setHint] = useState<StarlightHint | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [stroke, setStroke] = useState<{ cells: number[]; state: StarCell } | null>(null);
  const [win, setWin] = useState<{ petals: number; first: string | null } | null>(null);
  const live = useRef<typeof stroke>(null);
  const svg = useRef<SVGSVGElement>(null);
  const zen = app.settings.zenMode;
  const clueRows = Math.max(1, ...g.colClues.map((x) => x.length));
  const clueCols = Math.max(1, ...g.rowClues.map((x) => x.length));
  const left = clueCols * 13 + 10;
  const top = clueRows * 16 + 10;
  const vb = [-left, -top, left + w * C + 8, top + h * C + 8] as const;

  const after = (run: () => StarlightEvent[]) => {
    const { result, petals } = earning(run);
    setHint(null);
    const s = result.find((e) => e.type === 'solved');
    if (s?.type === 'solved') setWin({ petals, first: s.firstDiscovery ? s.name : null });
  };
  const cellAt = (e: PointerEvent): number | null => {
    const m = svg.current!.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const x = Math.floor(p.x / C);
    const y = Math.floor(p.y / C);
    return x < 0 || y < 0 || x >= w || y >= h ? null : y * w + x;
  };
  const setLive = (s: typeof stroke) => { live.current = s; setStroke(s); };
  const start = (cell: number) => setLive({ cells: [cell], state: g.cells[cell] === brush ? 'empty' : brush });
  const end = () => {
    const s = live.current;
    setLive(null);
    if (s) after(() => c.paint(s.cells, s.state));
  };
  const key = (e: KeyboardEvent) => {
    const at = cursor ?? 0;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: w, ArrowUp: -w }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      const to = at + step;
      if (to >= 0 && to < w * h && (Math.abs(step) !== 1 || Math.floor(to / w) === Math.floor(at / w))) setCursor(to);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      after(() => c.setCell(at, g.cells[at] === brush ? 'empty' : brush));
    }
  };

  if (g.solved) {
    const stars: [number, number][] = [];
    for (let i = 0; i < w * h; i++) if (g.cells[i] === 'star') stars.push([(i % w) * C + C / 2, Math.floor(i / w) * C + C / 2]);
    const daily = c.mode === 'daily';
    return (
      <Page class="reveal">
        <Header title="Starlight" />
        <svg class="sky" viewBox={`-8 -8 ${w * C + 16} ${h * C + 16}`} role="img" aria-label={`The stars of ${g.name}`}>
          <rect x="-7" y="-7" width={w * C + 14} height={h * C + 14} rx="22" class="well" />
          <g stroke="#CFE3FF" stroke-width="1.4" opacity=".75">{starLines(stars).map(([a, b], i) => <line key={i} class="draw" style={{ animationDelay: `${i * 40}ms` }} x1={stars[a]![0]} y1={stars[a]![1]} x2={stars[b]![0]} y2={stars[b]![1]} />)}</g>
          {stars.map(([x, y], i) => <path key={i} d={STAR} fill={starColor} transform={`translate(${x} ${y})`} />)}
        </svg>
        <h2 class="display">{g.name}</h2>
        <p>{(g.constellation && BLURB[g.constellation]) || 'A sky no one has named yet.'}</p>
        <div class="badges">
          {win && win.petals > 0 && !zen && <Badge><Petal />+{win.petals} petals</Badge>}
          {win?.first && g.constellation && <Badge good>New in your album: {win.first}</Badge>}
          {daily && <Badge good icon="check">Done today</Badge>}
        </div>
        <div class="foot">
          <Button kind="primary" wide onClick={() => { setWin(null); nextLevel('starlight'); }}>{daily ? 'Play a level' : 'Next sky'}</Button>
          <Button kind="text" wide onClick={() => tab('home')}>Back to home</Button>
        </div>
      </Page>
    );
  }
  const hc = hint?.kind === 'cell' || hint?.kind === 'wrong' ? hint.cell : null;
  const line = hint?.kind === 'cell' ? hint.line : null;
  const msg = !hint ? null : hint.kind === 'wrong' ? 'This star belongs somewhere else. Tap it to let it go.' : hint.kind === 'cell' ? `This cell is ${hint.state === 'star' ? 'a star' : 'dark'}. Look at ${hint.line.axis === 'row' ? 'row' : 'column'} ${hint.line.index + 1}.` : null;
  const state = (i: number): StarCell => (stroke?.cells.includes(i) ? stroke.state : g.cells[i]!);
  return (
    <GameFrame
      game="starlight" level={c.mode === 'daily' ? 'Today' : String(c.level)} message={msg}
      extra={<Segmented label="Mark cells as" value={brush} onChange={setBrush} options={[['star', 'Star'], ['dark', 'Dark']]} />}
      onRestart={() => confirmRestart(() => after(() => c.restart()), inProgress('starlight', c.mode))}
      tools={[
        { icon: 'arrow-u-up-left', label: 'Undo', disabled: !g.canUndo(), run: () => after(() => c.undo()) },
        { icon: 'lightbulb', label: 'Hint', run: () => setHint(c.hint()) },
        { icon: 'arrow-counter-clockwise', label: 'Restart', disabled: !inProgress('starlight', c.mode), run: () => confirmRestart(() => after(() => c.restart()), true) },
      ]}
    >
      <svg
        ref={svg} class="play drag" viewBox={vb.join(' ')} tabIndex={0} role="application"
        aria-label={`Night sky, ${w} by ${h}. Arrow keys move, Enter marks.${cursor !== null ? ` Row ${Math.floor(cursor / w) + 1}, clue ${g.rowClues[Math.floor(cursor / w)]!.join(' ') || 0}. Column ${(cursor % w) + 1}, clue ${g.colClues[cursor % w]!.join(' ') || 0}. ${g.cells[cursor]}.` : ''}`}
        onKeyDown={key} onBlur={() => setCursor(null)}
        onPointerDown={(e) => { const cell = cellAt(e); if (cell === null) return; setCursor(null); e.currentTarget.setPointerCapture(e.pointerId); start(cell); }}
        onPointerMove={(e) => { const s = live.current; if (!s) return; const cell = cellAt(e); if (cell !== null && !s.cells.includes(cell)) { app.ui('ui.select', 'select'); setLive({ ...s, cells: [...s.cells, cell] }); } }}
        onPointerUp={end} onPointerCancel={() => setLive(null)}
      >
        <rect x="-6" y="-6" width={w * C + 12} height={h * C + 12} rx="20" class="tray" />
        {line && <rect x={line.axis === 'row' ? -3 : line.index * C - 1} y={line.axis === 'row' ? line.index * C - 1 : -3} width={line.axis === 'row' ? w * C + 6 : C + 2} height={line.axis === 'row' ? C + 2 : h * C + 6} rx="11" class="band" />}
        {g.rowClues.map((_, r) => {
          const p = g.rowProgress(r);
          const cl = p.clue.length ? p.clue : [0];
          return cl.map((v, i) => <text key={`r${r}-${i}`} x={-14 - (cl.length - 1 - i) * 13} y={r * C + C / 2 + 5} text-anchor="middle" class={`clue${p.done || p.satisfied[i] ? ' ok' : ''}`}>{v}</text>);
        })}
        {g.colClues.map((_, k) => {
          const p = g.colProgress(k);
          const cl = p.clue.length ? p.clue : [0];
          return cl.map((v, i) => <text key={`c${k}-${i}`} x={k * C + C / 2} y={-13 - (cl.length - 1 - i) * 16} text-anchor="middle" class={`clue${p.done || p.satisfied[i] ? ' ok' : ''}`}>{v}</text>);
        })}
        {Array.from({ length: w * h }, (_, i) => {
          const x = (i % w) * C;
          const y = Math.floor(i / w) * C;
          const s = state(i);
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <rect x="1.5" y="1.5" width={C - 3} height={C - 3} rx="8" class={`well cellwell${hc === i ? ' hinted' : ''}${cursor === i ? ' cursor' : ''}`} />
              {s === 'star' && <g transform={`translate(${C / 2} ${C / 2})`}><circle r="12" fill={starColor} opacity=".14" /><path d={STAR} fill={starColor} class="pop" /></g>}
              {s === 'dark' && <circle cx={C / 2} cy={C / 2} r="2.2" fill="#8FA6B4" />}
            </g>
          );
        })}
        {w > 5 && Array.from({ length: Math.ceil(w / 5) - 1 }, (_, i) => <line key={`v${i}`} x1={(i + 1) * 5 * C} x2={(i + 1) * 5 * C} y1="0" y2={h * C} class="guide" />)}
        {h > 5 && Array.from({ length: Math.ceil(h / 5) - 1 }, (_, i) => <line key={`h${i}`} y1={(i + 1) * 5 * C} y2={(i + 1) * 5 * C} x1="0" x2={w * C} class="guide" />)}
      </svg>
    </GameFrame>
  );
}
