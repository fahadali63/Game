import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { MAX_GALLERY, MAX_OBJECTS, OBJECT_KINDS, RAKE_TOOLS, SAND_THEMES, type ObjectKind, type RakeTool, type SandGarden, type SandObject, type SandTheme, type Stroke } from '../../index';
import { app, back, bump, closeOverlay, go, openSheet, toast } from '../state';
import { Button, Empty, GameFrame, Header, Page, RoundButton } from '../components';
import { RakeIcon, objectSrc } from '../art';
import { openShop } from '../scene';
import { shortDate } from '../util';

const SAND: Record<SandTheme, { name: string; base: string; line: string; light: string }> = {
  white: { name: 'White sand', base: '#E8E2D6', line: '#BDB3A1', light: '#F7F3EA' },
  warm: { name: 'Warm sand', base: '#E7CFA8', line: '#BE9F70', light: '#F6E5C8' },
  dusk: { name: 'Dusk sand', base: '#C9B3BB', line: '#9A808C', light: '#DFCED4' },
  moon: { name: 'Moon sand', base: '#A9B4C2', line: '#78879A', light: '#C6CFDA' },
};
const TOOLS: RakeTool[] = ['rake3', 'rake5', 'comb', 'finger', 'smooth'];

/** The path of one tine: the stroke shifted sideways, softened at the corners. */
function trace(ctx: CanvasRenderingContext2D, p: readonly number[], off: number, w: number): void {
  const n = p.length / 2;
  const at = (i: number): [number, number] => {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const dx = p[b * 2]! - p[a * 2]!;
    const dy = p[b * 2 + 1]! - p[a * 2 + 1]!;
    const l = Math.hypot(dx, dy) || 1;
    return [(p[i * 2]! - (dy / l) * off) * w, (p[i * 2 + 1]! + (dx / l) * off) * w];
  };
  ctx.beginPath();
  let [x, y] = at(0);
  ctx.moveTo(x, y);
  for (let i = 1; i < n; i++) {
    const [nx, ny] = at(i);
    if (i === n - 1) ctx.lineTo(nx, ny);
    else ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    [x, y] = [nx, ny];
  }
  ctx.stroke();
}
function drawStroke(ctx: CanvasRenderingContext2D, s: Pick<Stroke, 'tool' | 'points'>, theme: SandTheme, w: number): void {
  if (s.points.length < 4) return;
  const c = SAND[theme];
  const t = RAKE_TOOLS[s.tool];
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = c.base;
  ctx.lineWidth = (t.width + 0.012) * w;
  trace(ctx, s.points, 0, w);
  for (let i = 0; i < t.tines; i++) {
    const off = t.tines === 1 ? 0 : (i / (t.tines - 1) - 0.5) * t.width;
    const thick = s.tool === 'finger' ? 0.016 : s.tool === 'comb' ? 0.0034 : 0.0062;
    ctx.strokeStyle = c.light;
    ctx.lineWidth = thick * w;
    trace(ctx, s.points, off + thick * 0.75, w);
    ctx.strokeStyle = c.line;
    trace(ctx, s.points, off, w);
  }
}
function drawBase(ctx: CanvasRenderingContext2D, g: Pick<SandGarden, 'theme' | 'aspect'>, w: number): void {
  const c = SAND[g.theme];
  const h = w * g.aspect;
  ctx.fillStyle = c.base;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = c.line;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = Math.max(0.7, w * 0.003);
  for (let y = 0.025; y < g.aspect; y += 0.052) {
    ctx.beginPath();
    for (let x = 0; x <= 1.001; x += 0.04) {
      const yy = (y + Math.sin(x * 7 + y * 5) * 0.008) * w;
      x === 0 ? ctx.moveTo(0, yy) : ctx.lineTo(x * w, yy);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
const objStyle = (o: SandObject, aspect: number) => ({ left: `${o.x * 100}%`, top: `${(o.y / aspect) * 100}%`, width: `${OBJECT_KINDS[o.kind].radius * 270 * o.scale}%`, transform: `translate(-50%, -50%) rotate(${o.rotation}rad)` });

function Thumb({ garden }: { garden: Readonly<SandGarden> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    drawBase(ctx, garden, 240);
    for (const s of garden.strokes) drawStroke(ctx, s, garden.theme, 240);
  }, [garden]);
  return <span class="sand-thumb" style={{ aspectRatio: `1 / ${garden.aspect}` }}><canvas ref={ref} width="240" height={240 * garden.aspect} />{garden.objects.map((o) => <img key={o.id} src={objectSrc(o.kind)} alt="" style={objStyle(o, garden.aspect)} />)}</span>;
}

let tool: RakeTool = 'rake3';

export function Sand() {
  const c = app.sand;
  const g = c.game;
  const { aspect, theme, objects, strokes } = g.garden;
  const canvas = useRef<HTMLCanvasElement>(null);
  const cache = useRef<{ el: HTMLCanvasElement; ids: string[]; theme: string; w: number } | null>(null);
  const tray = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [ghost, setGhost] = useState<SandObject | null>(null);
  const live = useRef<{ obj: SandObject; dx: number; dy: number; pinch: { d: number; a: number; s: number; r: number } | null; changed: 'move' | 'turn' | null } | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  useLayoutEffect(() => {
    const el = tray.current!;
    const fit = () => setW(Math.round(el.clientWidth * Math.min(2, devicePixelRatio || 1)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !w) return;
    let k = cache.current;
    const ids = strokes.map((s) => s.id);
    if (!k || k.w !== w || k.theme !== theme || k.ids.some((id, i) => ids[i] !== id)) {
      const el = document.createElement('canvas');
      el.width = w;
      el.height = Math.round(w * aspect);
      drawBase(el.getContext('2d')!, g.garden, w);
      k = cache.current = { el, ids: [], theme, w };
    }
    const kc = k.el.getContext('2d')!;
    for (const s of strokes.slice(k.ids.length)) drawStroke(kc, s, theme, w);
    k.ids = ids;
    ctx.drawImage(k.el, 0, 0);
    if (g.activeStroke) drawStroke(ctx, g.activeStroke, theme, w);
  });

  const at = (e: PointerEvent) => {
    const r = tray.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: ((e.clientY - r.top) / r.height) * aspect };
  };
  const down = (e: PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = at(e);
    fingers.current.set(e.pointerId, p);
    if (fingers.current.size === 2 && live.current) {
      const [a, b] = [...fingers.current.values()] as [typeof p, typeof p];
      live.current.pinch = { d: Math.hypot(b.x - a.x, b.y - a.y) || 0.01, a: Math.atan2(b.y - a.y, b.x - a.x), s: live.current.obj.scale, r: live.current.obj.rotation };
      return;
    }
    if (fingers.current.size > 1) return;
    const o = g.objectAt(p.x, p.y) ?? (sel ? objects.find((x) => x.id === sel && Math.hypot(x.x - p.x, x.y - p.y) < 0.1) : undefined);
    if (o) {
      setSel(o.id);
      live.current = { obj: { ...o }, dx: o.x - p.x, dy: o.y - p.y, pinch: null, changed: null };
      app.ui('ui.select', 'select');
      return;
    }
    setSel(null);
    c.beginStroke(tool, p.x, p.y);
    bump();
  };
  const move = (e: PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return;
    const p = at(e);
    fingers.current.set(e.pointerId, p);
    const l = live.current;
    if (!l) {
      for (const q of e.getCoalescedEvents?.() ?? []) { const r = at(q); c.extendStroke(r.x, r.y); }
      c.extendStroke(p.x, p.y);
      return;
    }
    if (l.pinch && fingers.current.size >= 2) {
      const [a, b] = [...fingers.current.values()] as [typeof p, typeof p];
      l.obj.scale = Math.min(1.6, Math.max(0.6, l.pinch.s * (Math.hypot(b.x - a.x, b.y - a.y) / l.pinch.d)));
      l.obj.rotation = l.pinch.r + Math.atan2(b.y - a.y, b.x - a.x) - l.pinch.a;
      l.changed = 'turn';
    } else if (!l.pinch) {
      const nx = Math.min(0.96, Math.max(0.04, p.x + l.dx));
      const ny = Math.min(aspect - 0.04, Math.max(0.04, p.y + l.dy));
      if (!l.changed && Math.hypot(nx - l.obj.x, ny - l.obj.y) < 0.012) return;
      l.obj.x = nx;
      l.obj.y = ny;
      l.changed = 'move';
    }
    setGhost({ ...l.obj });
  };
  const up = (e: PointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (fingers.current.size) return;
    const l = live.current;
    live.current = null;
    setGhost(null);
    if (!l) return void c.endStroke();
    if (l.changed === 'move') c.move(l.obj.id, l.obj.x, l.obj.y);
    if (l.changed === 'turn') c.transform(l.obj.id, l.obj.scale, l.obj.rotation);
  };
  const so = objects.find((o) => o.id === sel);
  const shown = objects.map((o) => (ghost?.id === o.id ? ghost : o));
  const turn = (ds: number, dr: number) => so && c.transform(so.id, Math.min(1.6, Math.max(0.6, so.scale + ds)), so.rotation + dr);

  const openStones = () => openShop('Stones and things', 'Free stones first. The rest unlock with petals from play.', () => (Object.keys(OBJECT_KINDS) as ObjectKind[]).map((k) => ({ id: k, name: OBJECT_KINDS[k].name, cost: OBJECT_KINDS[k].cost, art: <img src={objectSrc(k)} width="60" height="60" alt="" />, owned: c.isObjectUnlocked(k), action: 'Place' })), (k) => c.buyObject(k as ObjectKind), (k) => {
    if (objects.length >= MAX_OBJECTS) return toast('The tray is full. Remove something to make room.');
    const n = app.sand.game.garden.objects.length;
    const ev = c.place(k as ObjectKind, 0.5 + ((n * 37) % 41) / 100 - 0.2, aspect / 2 + ((n * 23) % 37) / 60 - 0.3);
    if (ev.some((e) => e.type === 'place')) setSel(app.sand.game.garden.objects.at(-1)!.id);
  });
  const openMore = () => openSheet('Sand', () => (
    <>
      <div role="radiogroup" aria-label="Sand colour" class="sand-colours">
        {SAND_THEMES.map((t) => <button type="button" key={t} role="radio" aria-checked={app.sand.game.garden.theme === t} class={`sand-colour${app.sand.game.garden.theme === t ? ' on' : ''}`} onClick={() => c.setTheme(t)}><i style={{ background: SAND[t].base }} />{SAND[t].name}</button>)}
      </div>
      <Button wide quiet onClick={() => { c.clearSand(); closeOverlay(); }}>Smooth all the sand</Button>
      <Button wide quiet onClick={() => { c.reset(); setSel(null); closeOverlay(); }}>Start with an empty tray</Button>
      <p class="fine">You can undo either of these.</p>
    </>
  ));
  return (
    <GameFrame
      game="sandstone" bodyClass="sand-board" status={so ? `${OBJECT_KINDS[so.kind].name} picked` : 'Two fingers turn a stone.'}
      statusRight={<Button small icon="image-square" onClick={() => go('gallery')}>Gallery</Button>}
      note={['Nothing to finish', 'Rake, smooth and start again as often as you like.']}
      extra={
        <section class="card rakes">
          {so ? (
            <div class="stone-tools">
              <Button small icon="x" quiet onClick={() => { c.remove(so.id); setSel(null); }}>Remove</Button>
              <RoundButton icon="arrow-u-up-left" label="Turn left" onClick={() => turn(0, -Math.PI / 12)} />
              <RoundButton icon="arrow-u-up-right" label="Turn right" onClick={() => turn(0, Math.PI / 12)} />
              <Button small label="Smaller" disabled={so.scale <= 0.6} onClick={() => turn(-0.1, 0)}>−</Button>
              <Button small label="Bigger" disabled={so.scale >= 1.6} onClick={() => turn(0.1, 0)}>+</Button>
            </div>
          ) : (
            <div class="rake-row" role="radiogroup" aria-label="Rake">{TOOLS.map((t) => <button type="button" key={t} role="radio" aria-checked={tool === t} aria-label={RAKE_TOOLS[t].name} title={RAKE_TOOLS[t].name} class={`round big${tool === t ? ' on' : ''}`} onClick={() => { tool = t; app.ui('ui.select', 'select'); bump(); }}><RakeIcon tool={t} /></button>)}</div>
          )}
        </section>
      }
      tools={[
        { icon: 'plus', label: 'Stones', run: () => { app.ui(); openStones(); } },
        { icon: 'arrow-u-up-left', label: 'Undo', iconOnly: true, disabled: !g.canUndo(), run: () => { setSel(null); c.undo(); } },
        { icon: 'arrow-u-up-right', label: 'Redo', iconOnly: true, disabled: !g.canRedo(), run: () => { setSel(null); c.redo(); } },
        { icon: 'palette', label: 'Sand colour and clearing', iconOnly: true, run: openMore },
        { icon: 'download-simple', label: 'Save', primary: true, run: openSave },
      ]}
    >
      <div class="tray-box" style={{ '--aspect': aspect }}>
        <div class="tray-sand" ref={tray} style={{ aspectRatio: `1 / ${aspect}` }} role="group" aria-label="Sand tray. Drag to rake" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <canvas ref={canvas} width={w} height={Math.round(w * aspect)} />
          {shown.map((o) => (
            <button type="button" key={o.id} class={`stone${sel === o.id ? ' sel' : ''}`} style={objStyle(o, aspect)} aria-label={`${OBJECT_KINDS[o.kind].name}. Arrow keys move it`} onFocus={() => setSel(o.id)}
              onKeyDown={(e) => {
                const d = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key];
                if (d) { e.preventDefault(); c.move(o.id, o.x + d[0]!, o.y + d[1]!); }
              }}><img src={objectSrc(o.kind)} alt="" draggable={false} /></button>
          ))}
        </div>
      </div>
    </GameFrame>
  );
}

function openSave(): void {
  const items = app.sand.gallery.items;
  if (items.length >= MAX_GALLERY) {
    openSheet('Your gallery is full', () => <><p>It holds {MAX_GALLERY} gardens. Let one go to keep this one.</p><Button kind="primary" wide onClick={() => go('gallery')}>Open gallery</Button></>);
    return;
  }
  openSheet('Save this garden', () => <SaveForm n={items.length} />);
}
function SaveForm({ n }: { n: number }) {
  const [name, setName] = useState(`Garden ${n + 1}`);
  const save = () => {
    const r = app.sand.saveToGallery(name.trim() || `Garden ${n + 1}`);
    closeOverlay();
    toast(r.ok ? 'Kept in your gallery' : 'That did not save. Your garden is still here.', { tone: r.ok ? 'good' : 'plain' });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <input class="text" value={name} maxLength={24} aria-label="Garden name" autocomplete="off" onInput={(e) => setName(e.currentTarget.value)} />
      <p>Saved gardens live in your gallery.{app.settings.zenMode ? '' : ` ${n} of ${MAX_GALLERY} used.`}</p>
      <Button kind="primary" wide onClick={save}>Save to gallery</Button>
      <Button kind="text" wide onClick={closeOverlay}>Not now</Button>
    </form>
  );
}

function Rename({ id, name }: { id: string; name: string }) {
  const [v, setV] = useState(name);
  const save = () => { app.sand.renameInGallery(id, v.trim() || name); closeOverlay(); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <input class="text" value={v} maxLength={24} aria-label="Garden name" autocomplete="off" onInput={(e) => setV(e.currentTarget.value)} />
      <Button kind="primary" wide onClick={save}>Save name</Button>
    </form>
  );
}
export function Gallery() {
  const c = app.sand;
  const items = c.gallery.items;
  const open = (id: string) => {
    const it = items.find((x) => x.id === id)!;
    openSheet(it.name, () => (
      <>
        <Button kind="primary" wide quiet onClick={() => {
          const busy = c.game.garden.strokes.length + c.game.garden.objects.length > 0;
          const load = () => { c.loadFromGallery(id); closeOverlay(); back(); };
          if (!busy) return load();
          openSheet('Open this garden?', () => <><p>It takes the place of what is on the tray now. You can save that first.</p><Button kind="primary" wide onClick={() => { closeOverlay(); back(); }}>Go back to my tray</Button><Button wide quiet onClick={load}>Open it</Button></>);
        }}>Open in the tray</Button>
        <Button wide onClick={() => openSheet('Rename', () => <Rename id={id} name={it.name} />)}>Rename</Button>
        <Button kind="text" wide onClick={() => openSheet('Let this garden go?', () => <><p>This cannot be undone.</p><Button kind="primary" wide onClick={closeOverlay}>Keep it</Button><Button wide onClick={() => { c.deleteFromGallery(id); closeOverlay(); }}>Let it go</Button></>)}>Let it go</Button>
      </>
    ));
  };
  return (
    <Page>
      <Header title="Gallery" />
      {!app.settings.zenMode && <small class="right">{items.length} of {MAX_GALLERY}</small>}
      {items.length === 0 ? (
        <Empty icon="image-square" title="Your gallery is waiting" text="Rake a garden and save it here." action="Start raking" onAction={() => void back()} />
      ) : (
        <div class="grid">{items.map((i) => <button type="button" key={i.id} class="card tap thumb-card" onClick={() => { app.ui(); open(i.id); }}><Thumb garden={i} /><b>{i.name}</b><small>{shortDate(i.savedAt)}</small></button>)}</div>
      )}
    </Page>
  );
}
