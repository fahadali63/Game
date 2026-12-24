import { useRef, useState } from 'preact/hooks';
import { MEADOW_CHAIN, type MeadowEvent } from '../../index';
import { app, openSheet, toast } from '../state';
import { Badge, GameFrame } from '../components';
import { Icon, plantSrc } from '../art';

const C = 64;
const nameOf = (t: number) => MEADOW_CHAIN[t - 1]?.name ?? 'Plant';

function openChain(): void {
  openSheet('The meadow so far', () => (
    <>
      <p>Two of the same plant grow into the next.</p>
      <div class="entries">
        {MEADOW_CHAIN.map((m) => {
          const known = app.meadow.game.discovered.includes(m.tier);
          return <div key={m.tier} class={`entry${known ? '' : ' unfound'}`}><span class="entry-art">{known ? <img src={plantSrc(m.tier)} width="52" height="52" alt="" /> : <i />}</span><small>{known ? m.name : 'Not yet grown'}</small></div>;
        })}
      </div>
    </>
  ));
}

export function Meadow() {
  const c = app.meadow;
  const g = c.game;
  const { cols, rows } = g;
  const zen = app.settings.zenMode;
  const [picked, setPicked] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [compost, setCompost] = useState(false);
  const [grown, setGrown] = useState<{ cell: number; n: number } | null>(null);
  const [drag, setDrag] = useState<{ from: number; x: number; y: number; over: number | null } | null>(null);
  const live = useRef<{ from: number; sx: number; sy: number; moved: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const full = g.isFull();
  const noPairs = full && g.mergeablePairs().length === 0;

  const after = (ev: MeadowEvent[]) => {
    for (const e of ev) {
      if (e.type === 'merge') {
        setGrown({ cell: e.to, n: Date.now() });
        if (e.discovered) toast(`${nameOf(e.tier)} grew for the first time`, { tone: 'good' });
      }
      if (e.type === 'sow') setGrown({ cell: e.cell, n: Date.now() });
      if (e.type === 'bouquet') toast(zen ? 'A starry bouquet, gathered' : `A starry bouquet  +${e.petals} petals`, { tone: 'good' });
      if (e.type === 'full') toast('The meadow is full. Merge a pair, or make some room.');
    }
  };
  const act = (cell: number) => {
    const t = g.board[cell]!;
    if (compost) {
      if (t) after(c.compost(cell));
      setCompost(false);
      return;
    }
    if (picked !== null) {
      if (picked === cell) {
        setPicked(null);
        if (t === MEADOW_CHAIN.length) after(c.gather(cell));
        return;
      }
      after(c.drop(picked, cell));
      setPicked(null);
      return;
    }
    if (t) {
      setPicked(cell);
      app.ui('ui.select', 'select');
    } else after(c.sow(cell));
  };
  const point = (e: PointerEvent) => {
    const m = svg.current!.getScreenCTM()!;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const x = Math.floor(p.x / C);
    const y = Math.floor(p.y / C);
    return { x: p.x, y: p.y, cell: x < 0 || y < 0 || x >= cols || y >= rows ? null : y * cols + x };
  };
  const key = (e: KeyboardEvent) => {
    const at = cursor ?? 0;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      const to = at + step;
      if (to >= 0 && to < cols * rows && (Math.abs(step) !== 1 || Math.floor(to / cols) === Math.floor(at / cols))) setCursor(to);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      act(at);
    }
  };
  const sel = drag?.from ?? picked;
  const star = picked !== null && g.board[picked] === MEADOW_CHAIN.length;
  const msg = compost ? 'Tap a plant to return it to the soil.' : star ? 'Tap the Starbloom again to gather it.' : picked !== null ? `${nameOf(g.board[picked]!)} picked. Tap its match.` : noPairs ? 'The meadow is full. Return a plant to the soil to make room.' : null;
  return (
    <GameFrame
      game="meadow" message={msg}
      status={g.highestTier > 1 ? <Badge icon="sparkle">{nameOf(g.highestTier)} is your finest</Badge> : 'Sow a seed to begin'}
      statusRight={<button type="button" class="link" onClick={() => { app.ui(); openChain(); }}>See all plants</button>}
      note={['The meadow waits', 'Nothing wilts here. Come back whenever you like.']}
      tools={[
        { icon: 'arrow-u-up-left', label: 'Undo', iconOnly: true, disabled: !g.canUndo(), run: () => { setPicked(null); after(c.undo()); } },
        { icon: 'plant', label: 'Sow a seed', primary: true, disabled: full, run: () => { setPicked(null); after(c.sow()); } },
        { icon: 'drop', label: compost ? 'Never mind' : 'Make room', run: () => { app.ui(); setPicked(null); setCompost(!compost); } },
      ]}
    >
      <svg
        ref={svg} class="play drag" viewBox={`-8 -8 ${cols * C + 16} ${rows * C + 16}`} tabIndex={0} role="application"
        aria-label={`Meadow, ${cols} by ${rows}. Arrow keys move, Enter picks or drops.${cursor !== null ? ` Row ${Math.floor(cursor / cols) + 1}, column ${(cursor % cols) + 1}, ${g.board[cursor] ? nameOf(g.board[cursor]!) : 'empty'}.` : ''}`}
        onKeyDown={key} onBlur={() => setCursor(null)}
        onPointerDown={(e) => { const p = point(e); if (p.cell === null) return; setCursor(null); e.currentTarget.setPointerCapture(e.pointerId); live.current = { from: p.cell, sx: e.clientX, sy: e.clientY, moved: false }; }}
        onPointerMove={(e) => {
          const l = live.current;
          if (!l || !g.board[l.from] || compost) return;
          if (!l.moved && Math.hypot(e.clientX - l.sx, e.clientY - l.sy) < 8) return;
          if (!l.moved) { l.moved = true; setPicked(null); app.ui('ui.select', 'select'); }
          const p = point(e);
          setDrag({ from: l.from, x: p.x, y: p.y, over: p.cell });
        }}
        onPointerUp={(e) => {
          const l = live.current;
          live.current = null;
          setDrag(null);
          if (!l) return;
          const p = point(e);
          if (!l.moved) return act(l.from);
          if (p.cell !== null && p.cell !== l.from) after(c.drop(l.from, p.cell));
        }}
        onPointerCancel={() => { live.current = null; setDrag(null); }}
      >
        <rect x="-7" y="-7" width={cols * C + 14} height={rows * C + 14} rx="24" class="tray" />
        {g.board.map((t, i) => {
          const match = sel !== null && sel !== undefined && i !== sel && t > 0 && t === g.board[sel] && t < MEADOW_CHAIN.length;
          return <rect key={i} x={(i % cols) * C + 3} y={Math.floor(i / cols) * C + 3} width={C - 6} height={C - 6} rx="16" class={`cell soil${match ? ' match' : ''}${drag?.over === i || cursor === i ? ' cursor' : ''}`} />;
        })}
        {g.board.map((t, i) => t > 0 && (
          <g key={`p${i}`} transform={`translate(${(i % cols) * C + 4} ${Math.floor(i / cols) * C + 4})`} opacity={drag?.from === i ? 0.25 : 1}>
            <g key={grown?.cell === i ? grown.n : 0} class={`${grown?.cell === i ? 'pop' : ''}${picked === i ? ' lifted-soft' : ''}`}>
              <image href={plantSrc(t)} width="56" height="56" />
              {!zen && <g><circle cx="47" cy="47" r="8.5" class="tier" /><text x="47" y="50.8" text-anchor="middle" class="tier-text">{t}</text></g>}
            </g>
          </g>
        ))}
        {drag && <image href={plantSrc(g.board[drag.from]!)} x={drag.x - 34} y={drag.y - 44} width="68" height="68" class="ghost" />}
      </svg>
      {compost && <span class="float-note"><Icon name="drop" size={14} /> Making room</span>}
    </GameFrame>
  );
}
