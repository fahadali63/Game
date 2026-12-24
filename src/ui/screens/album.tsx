import { useState } from 'preact/hooks';
import { app, closeOverlay, home, openSheet } from '../state';
import { Button, Card, Empty, Overline, Page, Ring } from '../components';
import { EntryArt } from '../art';
import { GAMES, pct, shortDate } from '../util';
import { openGame } from './home';
import { KOI_BY_ID, SPECIES_BY_ID, type GameId } from '../../index';

const SHORT: Record<string, string> = { seaglass: 'Sea Glass', blooms: 'Meadow', flowers: 'Garden', breaths: 'Breaths', constellations: 'Skies', koi: 'Koi', artworks: 'Paintings', tiles: 'Tiles' };
type Section = ReturnType<typeof app.album.view>[number];
type Entry = Section['entries'][number];
const DAY = 86_400_000;
const isNew = (e: Entry) => e.found && e.foundAt !== null && e.foundAt !== undefined && Date.now() - e.foundAt < DAY;

function Tile({ s, e, showHint }: { s: Section; e: Entry; showHint?: boolean }) {
  return (
    <button type="button" class={`entry${e.found ? '' : ' unfound'}${isNew(e) ? ' new' : ''}`} onClick={() => detail(s, e)} aria-label={e.found ? e.name : `Not yet found. ${e.hint}`}>
      <span class="entry-art">{e.found ? <EntryArt section={s.id} id={e.id} size={44} /> : <i />}</span>
      <small>{e.found ? e.name : showHint ? e.name : 'Not yet found'}</small>
      {isNew(e) && <em>New</em>}
    </button>
  );
}
function blurb(s: Section, e: Entry): string {
  if (!e.found) return e.hint;
  if (s.id === 'koi') return KOI_BY_ID[e.id.split(':')[0]!]?.blurb ?? '';
  if (s.id === 'flowers') return SPECIES_BY_ID[e.id]?.blurb ?? '';
  return { seaglass: 'Smoothed by the tide into a soft, clear colour.', blooms: 'Grown by hand in your meadow.', breaths: 'A rhythm you have breathed all the way through.', constellations: 'A picture you drew out of the dark.', artworks: 'Painted in colours only you would choose.', tiles: 'Found while clearing a quiet garden.' }[s.id] ?? '';
}
function detail(s: Section, e: Entry): void {
  const game = s.game as GameId;
  app.ui();
  openSheet(e.found ? e.name : 'Not yet found', () => (
    <div class="entry-detail">
      <span class={e.found ? '' : 'unfound'}>{e.found ? <EntryArt section={s.id} id={e.id} size={120} /> : <i />}</span>
      <p>{s.name}{e.found && e.foundAt ? ` · found ${shortDate(e.foundAt)}` : ''}</p>
      <p>{blurb(s, e)}</p>
      <Button kind="primary" wide onClick={() => { closeOverlay(); openGame(game); }}>Open {GAMES[game].name}</Button>
    </div>
  ));
}

export function AlbumScreen() {
  const [pick, setPick] = useState('all');
  const view = app.album.view();
  const zen = app.settings.zenMode;
  const cur = view.find((s) => s.id === pick);
  const found = cur ? cur.found : app.album.foundCount;
  const total = cur ? cur.total : app.album.totalCount;
  const recent = app.album.recent(6);
  return (
    <Page class="album">
      <header class="hello">
        <div><h1>Album</h1><p>{cur ? `${cur.name}${zen ? '' : ` · ${found} of ${total}`}` : zen ? 'Things you have found' : `${found} of ${total} found`}</p></div>
        <Ring value={total ? found / total : 0} size={56} width={5}>{!zen && pct(total ? found / total : 0)}</Ring>
      </header>
      {app.album.foundCount === 0 ? (
        <Empty icon="book-open-text" title="Your album is waiting" text="Play any game and the things you find gather here." action="Go to games" onAction={home} />
      ) : (
        <>
          <div class="seg scroll" role="tablist" aria-label="Album pages">
            {[['all', 'All'] as const, ...view.map((s) => [s.id, SHORT[s.id] ?? s.name] as const)].map(([id, n]) => (
              <button type="button" key={id} role="tab" aria-selected={pick === id} class={pick === id ? 'on' : ''} onClick={(e) => { app.ui('ui.toggle', 'select'); setPick(id); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }}>{n}</button>
            ))}
          </div>
          {cur ? (
            <div class="entries">{cur.entries.map((e) => <Tile key={e.id} s={cur} e={e} />)}</div>
          ) : (
            <>
              <Overline>Recently found</Overline>
              <div class="entries recent">
                {recent.map((r) => {
                  const s = view.find((x) => x.id === r.section);
                  const e = s?.entries.find((x) => x.id === r.id);
                  return s && e ? <Tile key={`${s.id}${e.id}`} s={s} e={e} /> : null;
                })}
              </div>
              <div class="sections">
                {view.map((s) => (
                  <Card key={s.id} class="album-section" onClick={() => setPick(s.id)} label={`${s.name}, ${s.found} of ${s.total} found`}>
                    <span class="spread"><b>{s.name}</b>{!zen && <small>{s.found} of {s.total}</small>}</span>
                    <span class="peek">
                      {[...s.entries].sort((a, b) => Number(b.found) - Number(a.found)).slice(0, 4).map((e) => <span key={e.id} class={e.found ? 'entry-art' : 'entry-art unfound'}>{e.found ? <EntryArt section={s.id} id={e.id} size={44} /> : <i />}</span>)}
                    </span>
                  </Card>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </Page>
  );
}
