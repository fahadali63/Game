/** Pieces shared by the garden, the pond and the sand tray. */
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { app, bump, closeOverlay, openSheet } from './state';
import { Badge, Button, Cost } from './components';
import { notEnough } from './util';

/** Something in a scene that can be dragged about, or tapped for more. Positions are 0..1. */
export function Movable({ x, y, label, onMove, onTap, children }: { x: number; y: number; label: string; onMove: (x: number, y: number) => void; onTap: () => void; children: ComponentChildren }) {
  const [live, setLive] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ px: number; py: number; moved: boolean } | null>(null);
  const at = (e: PointerEvent, el: HTMLElement) => {
    const r = el.parentElement!.getBoundingClientRect();
    const s = start.current!;
    const cl = (v: number) => Math.min(0.95, Math.max(0.05, v));
    return { x: cl(x + (e.clientX - s.px) / r.width), y: cl(y + (e.clientY - s.py) / r.height) };
  };
  const p = live ?? { x, y };
  return (
    <button
      type="button" class={`movable${live ? ' held' : ''}`} aria-label={`${label}. Drag to move, or press for options`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { px: e.clientX, py: e.clientY, moved: false }; }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        if (!s.moved && Math.hypot(e.clientX - s.px, e.clientY - s.py) < 7) return;
        s.moved = true;
        setLive(at(e, e.currentTarget));
      }}
      onPointerUp={(e) => {
        if (start.current?.moved) { const q = at(e, e.currentTarget); onMove(q.x, q.y); }
        else onTap();
        start.current = null;
        setLive(null);
      }}
      onPointerCancel={() => { start.current = null; setLive(null); }}
      onKeyDown={(e) => {
        const d = { ArrowLeft: [-0.04, 0], ArrowRight: [0.04, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] }[e.key];
        if (d) { e.preventDefault(); onMove(Math.min(0.95, Math.max(0.05, x + d[0]!)), Math.min(0.95, Math.max(0.05, y + d[1]!))); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); }
      }}
    >{children}</button>
  );
}

/** Re-render every few seconds and run the game's clock while a living scene is on screen. */
export function useTick(run: () => void, ms = 5000): void {
  useEffect(() => {
    run();
    const t = setInterval(() => { run(); bump(); }, ms);
    return () => clearInterval(t);
  }, []);
}

export interface ShopItem {
  id: string;
  name: string;
  sub?: string;
  cost: number;
  art: JSX.Element;
  owned: boolean;
  action?: string;
  note?: string;
}
/** A calm shop: everything is visible, nothing is urgent. */
export function openShop(title: string, intro: string, items: () => ShopItem[], buy: (id: string) => void, use: (id: string) => void): void {
  openSheet(title, () => (
    <>
      <p>{intro}</p>
      <div class="shop">
        {items().map((i) => (
          <div class="shop-item" key={i.id}>
            <span class="shop-art">{i.art}</span>
            <b>{i.name}</b>
            {i.sub && <small>{i.sub}</small>}
            {i.owned ? (
              i.action ? <Button small label={`${i.action} ${i.name}`} onClick={() => { closeOverlay(); use(i.id); }}>{i.action}</Button> : <Badge good icon="check">{i.note ?? 'Yours'}</Badge>
            ) : (
              <button type="button" class="btn small glass" aria-label={`Unlock ${i.name}${app.settings.zenMode ? '' : `, ${i.cost} petals`}`} onClick={() => (app.wallet.canAfford(i.cost) ? buy(i.id) : notEnough(i.cost))}><Cost n={i.cost} /></button>
            )}
          </div>
        ))}
      </div>
    </>
  ));
}
