import { DECORATIONS, MAX_PLOTS, SPECIES, SPECIES_BY_ID, type GardenEvent } from '../../index';
import { app, closeOverlay, openSheet, toast } from '../state';
import { Badge, Button, Cost, GameFrame } from '../components';
import { Decor, FlowerIcon, Icon, PlotArt } from '../art';
import { Movable, openShop, useTick } from '../scene';
import { about, fmt, notEnough, plural } from '../util';

const STAGE: Record<string, string> = { seed: 'Seed', sprout: 'Sprout', young: 'Young plant', budding: 'Budding', bloom: 'In bloom' };
const SPOTS: [number, number][] = [[0.14, 0.09], [0.5, 0.07], [0.86, 0.09], [0.12, 0.93], [0.38, 0.93], [0.86, 0.93], [0.62, 0.92]];
const minutes = (m: number) => (m < 60 ? `${m} min` : `${fmt(Math.round(m / 6) / 10)} hr`);

function after(ev: GardenEvent[]): void {
  const h = ev.filter((e) => e.type === 'harvest');
  if (h.length) {
    const petals = h.reduce((t, e) => t + (e.type === 'harvest' ? e.petals : 0), 0);
    toast(`${h.length === 1 && h[0]!.type === 'harvest' ? `${SPECIES_BY_ID[h[0]!.species]!.name} gathered` : `${h.length} blooms gathered`}${app.settings.zenMode ? '' : `  +${petals} petals`}`, { tone: 'good' });
  }
}
const seedItems = (action?: string) => () => SPECIES.map((s) => ({ id: s.id, name: s.name, sub: app.settings.zenMode ? s.blurb : `Blooms in ${minutes(s.growMinutes)} · ${plural(s.yield, 'petal')}`, cost: s.cost, art: <FlowerIcon species={s.id} size={56} />, owned: app.garden.game.isUnlocked(s.id), action }));

function openPlant(plot: number): void {
  openShop('Choose a seed', 'Seeds are free once you have the packet.', seedItems('Plant'), (id) => app.garden.buySpecies(id), (id) => after(app.garden.plant(plot, id)));
}
function openSeeds(): void {
  const free = () => app.garden.plots().findIndex((p) => !p.species);
  openShop('Seeds', free() >= 0 ? 'Pick one to plant in the next empty plot.' : 'Every plot is growing. Packets you unlock stay yours.', () => seedItems(free() >= 0 ? 'Plant' : undefined)(), (id) => app.garden.buySpecies(id), (id) => { const f = free(); if (f >= 0) after(app.garden.plant(f, id)); });
}
function openDecor(): void {
  const g = app.garden.game;
  openShop('Decorations', 'Just for looking at. Drag them anywhere.', () => DECORATIONS.map((d) => ({ id: d.id, name: d.name, cost: d.cost, art: <Decor id={d.id} size={60} />, owned: g.ownsDecoration(d.id), action: g.placed.some((p) => p.id === d.id) ? undefined : 'Place', note: 'In the garden' })), (id) => app.garden.buyDecoration(id), (id) => {
    const [x, y] = SPOTS[DECORATIONS.findIndex((d) => d.id === id)] ?? [0.5, 0.5];
    app.garden.placeDecoration(id, x, y);
  });
}
function openPlot(i: number): void {
  openSheet(SPECIES_BY_ID[app.garden.view(i).species ?? '']?.name ?? 'Plot', () => {
    const p = app.garden.view(i);
    const s = SPECIES_BY_ID[p.species ?? ''];
    if (!s) return <p>This plot is ready for a seed.</p>;
    return (
      <div class="entry-detail">
        <FlowerIcon species={s.id} size={112} />
        <p>{s.blurb}</p>
        <p><b>{STAGE[p.stage]}</b>{app.settings.zenMode ? '' : `. ${about(p.msToBloom)} to bloom.`}</p>
        <div class="track"><i style={{ width: `${Math.max(4, p.progress * 100)}%` }} /></div>
        {p.watered ? <Badge good icon="drop">Watered, growing twice as fast</Badge> : <Button kind="primary" wide icon="drop" quiet onClick={() => { app.garden.water(i); closeOverlay(); }}>Water it</Button>}
      </div>
    );
  });
}

export function Garden() {
  const c = app.garden;
  const g = c.game;
  useTick(() => c.tick());
  const plots = c.plots();
  const ready = plots.filter((p) => p.stage === 'bloom').length;
  const growing = plots.filter((p) => p.species && p.stage !== 'bloom');
  const zen = app.settings.zenMode;
  const status = ready ? (zen ? 'Blooms are ready' : `${plural(ready, 'bloom')} ready`) : growing.length ? (zen ? 'Growing quietly' : `Next bloom: ${about(Math.min(...growing.map((p) => p.msToBloom))).toLowerCase()}`) : 'Tap a plot to plant a seed';
  const cost = g.nextPlotCost();
  return (
    <GameFrame
      game="garden" status={status} statusRight={ready ? <Button small kind="primary" quiet onClick={() => after(c.harvestAll())}>Harvest {ready > 1 ? 'all' : 'it'}</Button> : undefined}
      note={['Blooms wait for you', 'Flowers grow while you are away and never wilt.']} bodyClass="scene-board"
      tools={[
        { icon: 'drop', label: 'Water all', disabled: !growing.some((p) => !p.watered), run: () => void c.waterAll() },
        { icon: 'plant', label: 'Seeds', run: openSeeds },
        { icon: 'sparkle', label: 'Decor', run: openDecor },
      ]}
    >
      <div class="garden-scene">
        <div class={`plots${plots.length > 5 ? ' three' : ''}`}>
          {plots.map((p, i) => {
            const s = SPECIES_BY_ID[p.species ?? ''];
            const label = !s ? 'Empty plot. Plant a seed' : p.stage === 'bloom' ? `${s.name}, in bloom. Harvest` : `${s.name}, ${STAGE[p.stage]!.toLowerCase()}${p.watered ? ', watered' : ''}`;
            return (
              <button type="button" key={i} class="plot" aria-label={label} onClick={() => (!s ? (app.ui(), openPlant(i)) : p.stage === 'bloom' ? after(c.harvest(i)) : openPlot(i))}>
                <PlotArt species={p.species} stage={p.stage} watered={p.watered} />
                <span class="plot-tag">{!s ? <><Icon name="plus" size={12} />Plant</> : p.stage === 'bloom' ? <><Icon name="sparkle" size={12} />Ready</> : <>{p.watered && <Icon name="drop" size={12} />}{zen ? STAGE[p.stage] : about(p.msToBloom)}</>}</span>
              </button>
            );
          })}
          {plots.length < MAX_PLOTS && (
            <button type="button" class="plot locked" aria-label={`Open a new plot${zen ? '' : `, ${cost} petals`}`} onClick={() => (app.wallet.canAfford(cost) ? void c.buyPlot() : notEnough(cost))}>
              <span class="dashed"><Icon name="plus" size={20} /><small>New plot</small><Cost n={cost} /></span>
            </button>
          )}
        </div>
        {g.placed.map((d) => {
          const name = DECORATIONS.find((x) => x.id === d.id)?.name ?? '';
          return (
            <Movable key={d.id} x={d.x} y={d.y} label={name} onMove={(x, y) => c.placeDecoration(d.id, x, y)} onTap={() => { app.ui(); openSheet(name, () => <><p>Drag it anywhere in the garden.</p><Button wide onClick={() => { c.removeDecoration(d.id); closeOverlay(); }}>Put it away</Button></>); }}>
              <Decor id={d.id} size={64} />
            </Movable>
          );
        })}
      </div>
    </GameFrame>
  );
}
