import { useEffect, useRef, useState } from 'preact/hooks';
import { KOI_BY_ID, KOI_MAX_POND, KOI_NAME_MAX, KOI_STAGE_NAMES, LILY_DECOR, LILY_DECOR_BY_ID, type KoiEvent } from '../../index';
import { app, closeOverlay, openDialog, openSheet, toast } from '../state';
import { Badge, Button, Cost, GameFrame, Ring } from '../components';
import { Decor, Icon, koiSrc } from '../art';
import { Movable, openShop, useTick } from '../scene';
import { isStill } from '../theme';
import { about, notEnough } from '../util';

const SIZE = [0.62, 0.78, 0.94, 1.06, 1.18];
const SPOTS: [number, number][] = [[0.18, 0.2], [0.9, 0.24], [0.24, 0.86], [0.78, 0.8], [0.1, 0.55], [0.6, 0.3], [0.5, 0.12], [0.72, 0.52]];

function after(ev: KoiEvent[]): void {
  for (const e of ev) {
    if (e.type === 'ripples') toast(app.settings.zenMode ? 'Ripples gathered' : `Ripples gathered  +${e.petals} petals`, { tone: 'good' });
    if (e.type === 'stage') toast(`A ${KOI_BY_ID[e.variety]?.name} koi is ${e.stage === 'elder' ? 'an elder' : e.stage === 'legend' ? 'a legend' : e.stage} now`, { tone: 'good' });
    if (e.type === 'adopt') toast(`A ${KOI_BY_ID[e.variety]?.name} koi swims in. Tap it to say hello.`, { tone: 'good' });
  }
}
/** A slow, looping path that is different for every fish. All inside 0..1. */
function swim(seed: number, t: number): [number, number, number] {
  const r = (n: number) => ((Math.abs(Math.sin(seed * 12.9898 + n * 78.233)) * 43758.5453) % 1);
  const sp = 0.045 + r(1) * 0.03;
  const f = (u: number): [number, number] => [
    0.5 + 0.3 * Math.sin(u * (1 + r(2) * 0.4) + r(3) * 6.28) + 0.09 * Math.sin(u * 2.3 + r(4) * 6.28),
    0.5 + 0.29 * Math.sin(u * (0.7 + r(5) * 0.5) + r(6) * 6.28) + 0.08 * Math.cos(u * 1.9 + r(7) * 6.28),
  ];
  const u = t * sp * 4;
  const [x, y] = f(u);
  const [x2, y2] = f(u + 0.02);
  return [x, y, Math.atan2(y2 - y, x2 - x)];
}

function Rename({ id }: { id: number }) {
  const f = app.koi.view().fish.find((x) => x.id === id);
  const [v, setV] = useState(f?.name ?? '');
  const save = () => { app.koi.rename(id, v); closeOverlay(); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 id="ov-title">Name your koi</h2>
      <input class="text" value={v} maxLength={KOI_NAME_MAX} aria-label="Koi name" autocomplete="off" onInput={(e) => setV(e.currentTarget.value)} />
      <Button kind="primary" wide onClick={save}>Save</Button>
      <Button kind="text" wide onClick={closeOverlay}>Not now</Button>
    </form>
  );
}

function openPondShop(): void {
  const g = app.koi.game;
  openShop('For the pond', 'Just for looking at. Drag them anywhere.', () => LILY_DECOR.map((d) => ({ id: d.id, name: d.name, cost: d.cost, art: <Decor id={d.id} size={60} />, owned: g.ownsDecor(d.id), action: 'Place' })), (id) => app.koi.buyDecor(id), (id) => {
    const n = g.placed.filter((p) => p.decor === id).length;
    const [x, y] = SPOTS[LILY_DECOR.findIndex((d) => d.id === id)] ?? [0.5, 0.5];
    if (app.koi.placeDecor(id, Math.min(0.92, x + n * 0.09), Math.min(0.92, y + n * 0.05)).some((e) => e.type === 'invalid')) toast('The pond has plenty for now. Put something away to make room.');
  });
}

export function Koi() {
  const c = app.koi;
  useTick(() => after(c.tick()));
  const v = c.view();
  const zen = app.settings.zenMode;
  const [sel, setSel] = useState<number | null>(null);
  const pond = useRef<HTMLDivElement>(null);
  const f = v.fish.find((x) => x.id === sel);
  const ids = v.fish.map((x) => x.id).join();

  useEffect(() => {
    const el = pond.current;
    if (!el) return;
    let raf = 0;
    const place = (t: number) => {
      const { width, height } = el.getBoundingClientRect();
      const s = el.offsetWidth ? width / el.offsetWidth : 1;
      for (const k of el.querySelectorAll<HTMLElement>('[data-seed]')) {
        const [x, y, a] = swim(Number(k.dataset.seed), t);
        k.style.transform = `translate(${(x * width) / s}px, ${(y * height) / s}px) translate(-50%, -50%) rotate(${a}rad) scale(${k.dataset.size})`;
      }
    };
    if (isStill()) {
      place(40);
      return;
    }
    const loop = () => {
      place(performance.now() / 1000);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [ids, app.settings.reducedMotion]);

  const room = v.fish.length < v.capacity;
  const cost = c.adoptCost();
  const adopt = () => (app.wallet.canAfford(cost) ? after(c.adopt()) : notEnough(cost));
  const hungry = v.fish.some((x) => x.canFeed);
  return (
    <GameFrame
      game="koi" bodyClass="scene-board"
      status={v.fish.length ? (zen ? 'Your koi are resting' : `${v.fish.length} of ${v.capacity} koi`) : 'A pond of your own'}
      statusRight={v.ripples > 0 ? <Button small kind="primary" quiet onClick={() => after(c.collectRipples())}>{zen ? 'Gather ripples' : `Gather ${v.ripples} ripple${v.ripples === 1 ? '' : 's'}`}</Button> : undefined}
      note={['Koi grow slowly', 'They are fine while you are away, fed or not.']}
      extra={f ? (
        <section class="card fish-card">
          <Ring value={f.stage === 'legend' ? 1 : f.progress} size={56} width={4}><img src={koiSrc(f.variety)} width="42" alt="" /></Ring>
          <span class="row-text"><b>{f.name || KOI_BY_ID[f.variety]!.name}</b><small>{KOI_BY_ID[f.variety]!.name} · {KOI_STAGE_NAMES[f.stage]}{f.stage !== 'legend' && !zen ? ` · grows ${about(f.msToNextStage).toLowerCase()}` : ''}</small></span>
          <span class="fish-actions">
            {f.canFeed ? <Button small quiet onClick={() => after(c.feed(f.id))}>Feed</Button> : <Badge good>{f.boosted ? 'Happily fed' : 'Not hungry'}</Badge>}
            <button type="button" class="round" aria-label="More about this koi" onClick={() => { app.ui(); openSheet(f.name || KOI_BY_ID[f.variety]!.name, () => (
              <div class="entry-detail">
                <img src={koiSrc(f.variety)} width="150" alt="" />
                <p>{KOI_BY_ID[f.variety]!.blurb}</p>
                <Button wide onClick={() => openDialog('Name your koi', () => <Rename id={f.id} />)}>Rename</Button>
                <Button kind="text" wide onClick={() => openSheet('Let it swim on?', () => (
                  <><p>It follows the stream to a bigger lake and makes room here. Your album keeps it.</p><Button kind="primary" wide onClick={closeOverlay}>Keep it here</Button><Button wide onClick={() => { c.release(f.id); setSel(null); closeOverlay(); }}>Let it swim on</Button></>
                ))}>Let it swim on</Button>
              </div>
            )); }}><Icon name="caret-right" size={16} /></button>
          </span>
        </section>
      ) : undefined}
      tools={v.fish.length ? [
        { icon: 'drop', label: 'Feed all', disabled: !hungry, run: () => after(c.feedAll()) },
        { icon: 'plus', label: 'Welcome a koi', primary: room, run: () => (room ? openSheet('Welcome a koi', () => <><p>Someone new will swim in. You never know who.</p><button type="button" class="btn primary wide" onClick={() => { closeOverlay(); adopt(); }}><span>Welcome a koi</span>{cost > 0 && <Cost n={cost} />}</button></>) : openMore()) },
        { icon: 'sparkle', label: 'Decor', run: openPondShop },
      ] : undefined}
    >
      <div class="pond" ref={pond}>
        <svg class="pond-light" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="30" cy="20" rx="34" ry="13" /><ellipse cx="74" cy="66" rx="28" ry="10" /><ellipse cx="22" cy="84" rx="20" ry="7" /></svg>
        {v.fish.map((k) => (
          <button type="button" key={k.id} class={`fish${sel === k.id ? ' sel' : ''}${k.stage === 'legend' ? ' legend' : ''}`} data-seed={k.swimSeed % 10_000} data-size={SIZE[k.stageIndex] ?? 1} aria-label={`${k.name || KOI_BY_ID[k.variety]!.name}, ${KOI_STAGE_NAMES[k.stage]}`} aria-pressed={sel === k.id} onClick={() => { app.ui('ui.select', 'select'); setSel(sel === k.id ? null : k.id); }}>
            <img src={koiSrc(k.variety)} width="84" height="48" alt="" draggable={false} />
          </button>
        ))}
        {c.game.placed.map((d) => {
          const name = LILY_DECOR_BY_ID[d.decor]?.name ?? '';
          return (
            <Movable key={d.uid} x={d.x} y={d.y} label={name} onMove={(x, y) => void c.moveDecor(d.uid, x, y)} onTap={() => { app.ui(); openSheet(name, () => <><p>Drag it anywhere on the water.</p><Button wide onClick={() => { c.removeDecor(d.uid); closeOverlay(); }}>Put it away</Button></>); }}>
              <Decor id={d.decor} size={68} />
            </Movable>
          );
        })}
        {v.fish.length === 0 && (
          <div class="pond-empty"><h2>Your pond is waiting</h2><p>The first koi is free.</p><Button kind="primary" quiet onClick={adopt}>Welcome a koi</Button></div>
        )}
      </div>
    </GameFrame>
  );

  function openMore(): void {
    const pc = c.pondCost();
    if (v.capacity >= KOI_MAX_POND) return toast('The pond is full, and as big as it gets. A koi can swim on to make room.');
    openSheet('A bigger pond', () => (
      <><p>Every place in the pond is taken. Widen it and one more koi can come.</p><button type="button" class="btn primary wide" onClick={() => { if (!app.wallet.canAfford(pc)) return notEnough(pc); c.expandPond(); closeOverlay(); }}><span>Widen the pond</span><Cost n={pc} /></button></>
    ));
  }
}
