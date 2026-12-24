import { useRef, useState } from 'preact/hooks';
import { LANTERN_COLORS, type LanternEvent } from '../../index';
import { app, bump, earning, openDialog } from '../state';
import { GameFrame, SolvedBody, confirmRestart } from '../components';
import { Lantern } from '../art';
import { inProgress, nextLevel } from '../util';

const C = 48;
const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

export function Lanterns() {
  const c = app.lanterns;
  const g = c.game;
  const { width: w, height: h } = g;
  const [msg, setMsg] = useState<string | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [glow, setGlow] = useState<number | null>(null);
  const dragging = useRef(false);
  const origin = useRef(0);
  const svg = useRef<SVGSVGElement>(null);
  const zen = app.settings.zenMode;
  const sym = app.settings.colorSymbols;
  const centre = (cell: number) => [(cell % w) * C + C / 2, Math.floor(cell / w) * C + C / 2] as const;

  const cellAt = (e: PointerEvent): number | null => {
    const r = svg.current!.getBoundingClientRect();
    const s = Math.min(r.width / (w * C + 16), r.height / (h * C + 16));
    const x = (e.clientX - r.left - (r.width - s * (w * C + 16)) / 2) / s - 8;
    const y = (e.clientY - r.top - (r.height - s * (h * C + 16)) / 2) / s - 8;
    const cx = Math.floor(x / C);
    const cy = Math.floor(y / C);
    return cx < 0 || cy < 0 || cx >= w || cy >= h ? null : cy * w + cx;
  };
  const after = (run: () => LanternEvent[]) => {
    const { result, petals } = earning(run);
    setGlow(null);
    setMsg(null);
    for (const e of result) {
      if (e.type === 'hint') {
        setGlow(e.color);
        setMsg(`${LANTERN_COLORS[e.color]!.name} is joined for you.`);
      }
      if (e.type === 'solved') {
        const daily = c.mode === 'daily';
        const lit = `All ${words[g.colors]?.toLowerCase() ?? g.colors} pairs lit`;
        setTimeout(() => openDialog(e.perfect ? 'Every cell aglow' : 'All lanterns lit', () => <SolvedBody art="lantern-links" petals={petals} detail={e.perfect ? `${lit}, every cell filled` : lit} badge={e.perfect ? 'Perfect glow' : daily ? "Today's calm" : undefined} next={daily ? 'Play a level' : 'Next level'} onNext={() => nextLevel('lanterns')} />), 550);
      }
    }
  };
  /** Walk to the target cell by cell, so quick swipes and corners still draw. */
  const walk = (target: number) => {
    for (let guard = 0; guard < 40; guard++) {
      const col = g.activeColor;
      if (col === null || col === undefined) return;
      const headOf = () => g.paths[col]!.at(-1) ?? origin.current; // a path is empty until it has two cells
      const head = headOf();
      if (head === target) return;
      const dx = (target % w) - (head % w);
      const dy = Math.floor(target / w) - Math.floor(head / w);
      const next = Math.abs(dx) >= Math.abs(dy) ? head + Math.sign(dx) : head + Math.sign(dy) * w;
      c.dragTo(next);
      if (headOf() === head) {
        // Blocked that way: try the other axis once.
        const alt = Math.abs(dx) >= Math.abs(dy) ? (dy ? head + Math.sign(dy) * w : -1) : dx ? head + Math.sign(dx) : -1;
        if (alt < 0) return;
        c.dragTo(alt);
        if (headOf() === head) return;
      }
    }
  };
  const start = (cell: number) => {
    if (g.solved) return;
    origin.current = cell;
    dragging.current = c.beginDrag(cell);
    bump();
  };
  const end = () => {
    if (!dragging.current) return;
    dragging.current = false;
    after(() => c.endDrag());
  };
  const key = (e: KeyboardEvent) => {
    const at = cursor ?? 0;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: w, ArrowUp: -w }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      const to = at + step;
      if (to < 0 || to >= w * h || (Math.abs(step) === 1 && Math.floor(to / w) !== Math.floor(at / w))) return;
      setCursor(to);
      if (dragging.current) walk(to);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      dragging.current ? end() : start(at);
    }
  };
  const lit = g.connectedCount();
  const solved = g.solved;
  return (
    <GameFrame
      game="lanterns"
      level={c.mode === 'daily' ? 'Today' : String(c.level)}
      status={zen ? '' : `${lit} of ${g.colors} lit`}
      statusRight={zen ? undefined : `Filled ${Math.round(g.fill() * 100)} %`}
      message={msg}
      onRestart={() => confirmRestart(() => after(() => c.restart()), inProgress('lanterns', c.mode))}
      tools={solved ? [{ icon: 'play', label: 'Next level', primary: true, run: () => nextLevel('lanterns') }] : [
        { icon: 'arrow-u-up-left', label: 'Undo', disabled: !g.canUndo(), run: () => after(() => c.undo()) },
        { icon: 'lightbulb', label: 'Hint', run: () => after(() => c.hint()) },
        { icon: 'arrow-counter-clockwise', label: 'Restart', disabled: !inProgress('lanterns', c.mode), run: () => confirmRestart(() => after(() => c.restart()), true) },
      ]}
    >
      <svg
        ref={svg} class="play drag" viewBox={`-8 -8 ${w * C + 16} ${h * C + 16}`} tabIndex={0} role="application"
        aria-label={`Lantern board, ${w} by ${h}. ${lit} of ${g.colors} pairs lit. Use the arrow keys to move and Enter to start or end a ribbon.${cursor !== null ? ` Row ${Math.floor(cursor / w) + 1}, column ${(cursor % w) + 1}${lanternName(cursor)}.` : ''}`}
        onKeyDown={key} onBlur={() => setCursor(null)}
        onPointerDown={(e) => { const cell = cellAt(e); if (cell === null) return; setCursor(null); e.currentTarget.setPointerCapture(e.pointerId); start(cell); }}
        onPointerMove={(e) => { if (!dragging.current) return; const cell = cellAt(e); if (cell !== null) walk(cell); }}
        onPointerUp={end} onPointerCancel={() => { if (dragging.current) { dragging.current = false; c.cancelDrag(); } }}
      >
        <rect x="-7" y="-7" width={w * C + 14} height={h * C + 14} rx="22" class="tray" />
        {Array.from({ length: w * h }, (_, i) => <rect key={i} x={(i % w) * C + 2} y={Math.floor(i / w) * C + 2} width={C - 4} height={C - 4} rx="11" class={`cell${cursor === i ? ' cursor' : ''}`} />)}
        {g.paths.map((p, col) => p.length > 1 && (
          <g key={col} fill="none" stroke={LANTERN_COLORS[col]!.hex} stroke-linecap="round" stroke-linejoin="round">
            {g.isConnected(col) && <polyline points={p.map((x) => centre(x).join(',')).join(' ')} stroke-width="28" opacity=".2" />}
            <polyline points={p.map((x) => centre(x).join(',')).join(' ')} stroke-width="15" opacity={g.isConnected(col) ? 0.85 : 0.68} class={glow === col ? 'fade-in' : ''} />
          </g>
        ))}
        {g.paths.map((p, col) => {
          if (p.length < 2 || g.isConnected(col)) return null;
          const [x, y] = centre(p[p.length - 1]!);
          return <circle key={col} cx={x} cy={y} r="11" fill={LANTERN_COLORS[col]!.hex} />;
        })}
        {g.puzzle.endpoints.map((ends, col) => ends.map((cell) => {
          const [x, y] = centre(cell);
          return <g key={`${col}-${cell}`} transform={`translate(${x} ${y})`} class={glow === col ? 'pulse' : ''}><Lantern color={col} lit={g.isConnected(col)} symbol={sym} /></g>;
        }))}
      </svg>
    </GameFrame>
  );
  function lanternName(cell: number): string {
    const l = g.puzzle.endpoints.findIndex((e) => (e as readonly number[]).includes(cell));
    return l < 0 ? '' : `, ${LANTERN_COLORS[l]!.name} lantern`;
  }
}
