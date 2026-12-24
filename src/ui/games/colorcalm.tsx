import { useState } from 'preact/hooks';
import { ARTWORKS, COLOR_GALLERY_MAX, PALETTES, PALETTES_BY_ID, artworkById, dailySeed, type ColorCalmEvent } from '../../index';
import { stack, back, app, closeOverlay, earning, go, openSheet, replace, route, toast } from '../state';
import { Badge, Button, Cost, Empty, GameFrame, Header, Overline, Page, RoundButton, Segmented, confirmRestart, press } from '../components';
import { Icon, Petal, Picture, suggested } from '../art';
import { dailyStatus, notEnough, playDaily, shortDate } from '../util';

export const dailyMandalaId = (): string => `mandala:${dailySeed('colorcalm', Date.now()).replace(/[^A-Za-z0-9_:.-]/g, '-')}`;
const nameOf = (id: string) => (id === dailyMandalaId() ? "Today's mandala" : (artworkById(id)?.name ?? 'Mandala'));
const isKept = () => {
  const g = app.colorcalm.game;
  const now = JSON.stringify(g.fillsRecord());
  return app.colorcalm.gallery.items.some((p) => p.artworkId === g.artwork.id && JSON.stringify(p.fills) === now);
};
function keep(): boolean {
  const r = app.colorcalm.saveToGallery();
  toast(r.ok ? 'Kept in your gallery' : 'Your gallery is full. Let a painting go to make room.', { tone: r.ok ? 'good' : 'plain' });
  return r.ok;
}
/** Only one picture is on the easel at a time, so offer to keep it before opening another. */
export function openOver(run: () => void): void {
  const g = app.colorcalm.game;
  if (g.filledCount === 0 || isKept()) return run();
  openSheet('Keep your painting?', () => (
    <>
      <p>{nameOf(g.artwork.id)} is still on the easel. Save it to your gallery before opening another.</p>
      <Button kind="primary" wide onClick={() => { if (keep()) { closeOverlay(); run(); } }}>Save it, then open</Button>
      <Button wide onClick={() => { closeOverlay(); run(); }}>Open without saving</Button>
      <Button kind="text" wide onClick={closeOverlay}>Go back</Button>
    </>
  ));
}
function openPiece(id: string): void {
  if (app.colorcalm.game.artwork.id === id) return go('paint');
  openOver(() => { app.colorcalm.open(id); go('paint'); });
}

export function ColorCalm() {
  const c = app.colorcalm;
  const view = (route().tab ?? 'pieces') as 'pieces' | 'mandalas' | 'gallery';
  const setView = (tab: typeof view) => replace('colorcalm', { tab });
  const cur = c.game.artwork.id;
  const done = new Set(app.album.view().find((s) => s.id === 'artworks')?.entries.filter((e) => e.found).map((e) => e.id));
  const daily = artworkById(dailyMandalaId());
  const st = dailyStatus('colorcalm');
  const items = c.gallery.items;
  const today = daily && (
    <section class="card daily-art">
      <Picture art={daily} fills={cur === daily.id ? c.game.fillsRecord() : suggested} palette={cur === daily.id ? c.game.palette : undefined} size={88} />
      <div><span class="overline">Today's mandala</span><h2>{daily.name}</h2><small>The same for everyone today</small></div>
      {st === 'done' ? <Badge good icon="check">Done today</Badge> : <Button kind="primary" small onClick={() => playDaily('colorcalm')}>{st === 'open' ? 'Continue' : 'Play today'}</Button>}
    </section>
  );
  const easel = cur.startsWith('mandala:') && cur !== daily?.id && c.game.filledCount > 0;
  return (
    <Page class="colour-list">
      <Header title="Color Calm" />
      <Segmented label="Show" value={view} onChange={setView} options={[['pieces', 'Pieces'], ['mandalas', 'Mandalas'], ['gallery', 'Gallery']]} />
      {view === 'pieces' && (
        <>
          {today}
          <Overline>Pieces</Overline>
          <div class="grid">
            {ARTWORKS.map((a) => {
              const on = cur === a.id && c.game.filledCount > 0;
              return (
                <button type="button" key={a.id} class="card tap thumb-card" onClick={() => { app.ui(); openPiece(a.id); }}>
                  <Picture art={a} fills={on ? c.game.fillsRecord() : done.has(a.id) ? suggested : undefined} palette={on ? c.game.palette : undefined} />
                  <b>{a.name}</b>
                  {done.has(a.id) ? <Badge good icon="check">Finished</Badge> : on ? <Badge>On the easel</Badge> : <small>Not started</small>}
                </button>
              );
            })}
          </div>
        </>
      )}
      {view === 'mandalas' && (
        <>
          {today}
          {easel && <section class="card daily-art"><Picture art={c.game.artwork} fills={c.game.fillsRecord()} palette={c.game.palette} size={88} /><div><span class="overline">On the easel</span><h2>{c.game.artwork.name}</h2></div><Button small onClick={() => go('paint')}>Continue</Button></section>}
          <section class="card"><h2>A fresh mandala</h2><p>A new one every time, and they never run out.</p><Button kind="primary" icon="sparkle" onClick={() => openOver(() => { c.openMandala(); go('paint'); })}>Draw me one</Button></section>
        </>
      )}
      {view === 'gallery' && (items.length === 0 ? (
        <Empty icon="palette" title="Nothing saved yet" text="Finish a piece and keep it here." action="Choose a piece" onAction={() => setView('pieces')} />
      ) : (
        <div class="grid">
          {items.map((p) => {
            const a = artworkById(p.artworkId);
            return a && (
              <button type="button" key={p.id} class="card tap thumb-card" onClick={() => {
                app.ui();
                openSheet(a.name, () => (
                  <div class="entry-detail">
                    <Picture art={a} fills={p.fills} palette={PALETTES_BY_ID[p.palette]} size={220} />
                    <Button kind="primary" wide onClick={() => { closeOverlay(); openOver(() => { c.loadFromGallery(p.id); go('paint'); }); }}>Open on the easel</Button>
                    <Button kind="text" wide onClick={() => openSheet('Let this painting go?', () => <><p>This cannot be undone.</p><Button kind="primary" wide onClick={closeOverlay}>Keep it</Button><Button wide onClick={() => { c.deleteFromGallery(p.id); closeOverlay(); }}>Let it go</Button></>)}>Let it go</Button>
                  </div>
                ));
              }}>
                <Picture art={a} fills={p.fills} palette={PALETTES_BY_ID[p.palette]} />
                <b>{a.name}</b><small>{shortDate(p.savedAt)}</small>
              </button>
            );
          })}
        </div>
      ))}
      {view === 'gallery' && items.length > 0 && !app.settings.zenMode && <small class="right">{items.length} of {COLOR_GALLERY_MAX}</small>}
    </Page>
  );
}

function openPalettes(): void {
  openSheet('Palettes', () => {
    const c = app.colorcalm;
    return (
      <>
        <p>Your picture changes with the palette. Try one on.</p>
        <div class="stack">
          {PALETTES.map((p) => {
            const own = c.game.isUnlocked(p.id);
            const on = c.game.palette.id === p.id;
            return (
              <button type="button" key={p.id} class={`row sunk palette${on ? ' chosen' : ''}`} aria-pressed={on} aria-label={`${p.name}${own ? '' : `, ${p.cost} petals`}`} onClick={() => (own ? c.setPalette(p.id) : app.wallet.canAfford(p.cost) ? (c.buyPalette(p.id), c.setPalette(p.id)) : notEnough(p.cost))}>
                <span class="row-text"><b>{p.name}</b><span class="strip">{p.colors.map((x) => <i key={x} style={{ background: x }} />)}</span></span>
                {on ? <Icon name="check" size={18} /> : !own && <Cost n={p.cost} />}
              </button>
            );
          })}
        </div>
      </>
    );
  });
}
/** Dark or light number, whichever reads better on the swatch. */
function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  return 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2 > 0.2 ? '#142520' : '#ffffff';
}

export function Paint() {
  const c = app.colorcalm;
  const g = c.game;
  const [color, setColor] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const [won, setWon] = useState(0);
  const zen = app.settings.zenMode;
  const pick = Math.min(color, g.palette.colors.length - 1);
  const after = (run: () => ColorCalmEvent[]) => {
    const { result, petals } = earning(run);
    setHint(null);
    if (result.some((e) => e.type === 'completed')) setWon(petals);
    else if (!c.game.complete) setWon(0);
  };
  const done = g.complete; // also true for a finished piece opened again
  const title = nameOf(g.artwork.id);
  const hinted = hint ? g.artwork.regions.find((r) => r.id === hint) : undefined;
  return (
    <GameFrame
      game="colorcalm" title={title} bodyClass={`paint-board${zoom ? ' zoom' : ''}`}
      status={g.complete ? 'All painted' : zen ? '' : `Filled ${Math.round(g.progress * 100)} %`}
      statusRight={<><Button small quiet label={`Mirror ${g.mirror ? 'on' : 'off'}`} onClick={() => c.setMirror(!g.mirror)}>Mirror {g.mirror ? 'on' : 'off'}</Button><RoundButton icon={zoom ? 'x' : 'plus'} label={zoom ? 'Zoom out' : 'Zoom in'} onClick={() => setZoom(!zoom)} /></>}
      message={done ? null : hinted ? `Colour ${hinted.suggested + 1} would sit well here.` : 'Tap a colour, then tap a shape.'}
      note={['No wrong colours', 'Mirror paints matching shapes together. Undo is always free.']}
      extra={
        <>
          {done && <section class="card offer centre"><h2>{title}</h2><p>No wrong colours, only yours.</p>{won > 0 && !zen && <Badge><Petal />+{won} petals</Badge>}<Button kind="primary" icon="image-square" wide quiet disabled={isKept()} onClick={keep}>{isKept() ? 'In your gallery' : 'Save to gallery'}</Button><Button kind="text" onClick={() => (stack[stack.length - 2]?.name === 'colorcalm' ? void back() : replace('colorcalm'))}>Paint another</Button></section>}
          <div class="swatches" role="radiogroup" aria-label="Colours">
            {g.palette.colors.map((x, i) => <button type="button" key={x} role="radio" aria-checked={i === pick} aria-label={`Colour ${i + 1}`} class={i === pick ? 'on' : ''} style={{ background: x, color: inkOn(x) }} onClick={() => { app.ui('ui.select', 'select'); setColor(i); }}>{i + 1}</button>)}
          </div>
          <div class="chip-row"><Button small icon="palette" onClick={openPalettes}>{g.palette.name}</Button><Button small icon="sparkle" quiet disabled={g.complete} onClick={() => after(() => c.autoFill())}>Gentle fill</Button><Button small icon="image-square" quiet disabled={g.filledCount === 0 || isKept()} onClick={keep}>{isKept() && g.filledCount ? 'Saved' : 'Save'}</Button></div>
        </>
      }
      onRestart={() => confirmRestart(() => after(() => c.restart()), g.filledCount > 0)}
      tools={[
        { icon: 'arrow-u-up-left', label: 'Undo', disabled: !g.canUndo(), run: () => after(() => c.undo()) },
        { icon: 'lightbulb', label: 'Hint', disabled: g.complete, run: () => { const h = c.hint(); if (h.kind === 'region') { setHint(h.regionId); setColor(h.color); } } },
        { icon: 'arrow-counter-clockwise', label: 'Restart', disabled: g.filledCount === 0, run: () => confirmRestart(() => after(() => c.restart()), true) },
      ]}
    >
      <div class="easel">
        <svg viewBox="0 0 100 100" class="picture">
          {g.artwork.regions.map((r, i) => {
            const fill = g.colorOf(r.id);
            return <path key={r.id} d={r.path} fill={fill ?? 'var(--paper)'} stroke="var(--ink)" stroke-width=".3" {...press(() => after(() => (g.fillOf(r.id) === pick ? c.clear(r.id) : c.fill(r.id, pick))), `Shape ${i + 1}, ${fill ? 'painted' : 'empty'}`)} />;
          })}
          {hinted && <path d={hinted.path} class="hint-outline" />}
        </svg>
      </div>
    </GameFrame>
  );
}
