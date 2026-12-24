import { useRef, useState } from 'preact/hooks';
import { app, closeOverlay, data, go, home, isNative, openDialog, resetUi, restoreUi, saveUi, toast, bump } from '../state';
import { Badge, Button, Card, Empty, Header, Overline, Page, Ring, Row, RoundButton, Segmented, Slider, Toggle } from '../components';
import { Petal } from '../art';
import { GAMES, fmt, notEnough, plural, shortDate } from '../util';
import { MILESTONES, type Settings } from '../../index';
import { SLEEP, openSleep } from './sounds';
import { askToNotify, readBackup, saveBackup, type BackupFile } from '../native';
import { resolveMode, tokensFor } from '../theme';
import { dayLine } from './home';

const set = (p: Partial<Settings>) => app.updateSettings(p);
const themeName = () => (app.settings.theme === 'tide' ? 'Sage Glass' : (app.themes().find((t) => t.active)?.name ?? 'Sage Glass'));

function Switch({ icon, title, sub, on, onChange, disabled }: { icon?: string; title: string; sub?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <Row icon={icon} title={title} sub={sub} right={<Toggle label={title} on={on} onChange={onChange} disabled={disabled} />} />;
}

export function SettingsScreen() {
  const s = app.settings;
  const vol = (k: keyof Settings['volume'], label: string) => <Slider label={label} value={s.volume[k]} onChange={(v) => set({ volume: { ...s.volume, [k]: v } })} />;
  const remind = async (on: boolean, apply: (v: boolean) => void) => {
    if (on && !(await askToNotify())) return toast('Notifications are off for Stillwater in your phone settings.');
    apply(on);
  };
  return (
    <Page class="settings">
      <header class="hello"><div><h1>Settings</h1><p class="desktop">Sound, feel and theme</p></div></header>
      <div class="set-cols">
        <div>
          <Overline>Sound</Overline>
          <section class="card">
            {vol('master', 'Master')}{vol('music', 'Music')}{vol('sfx', 'Effects')}{vol('ambience', 'Ambience')}
            <Switch icon="waveform" title="Mute all" on={s.muted} onChange={(muted) => set({ muted })} />
          </section>
          <Overline>Gentle nudges</Overline>
          <section class="card">
            <Row icon="moon-stars" title="Sleep timer" right={s.sleepTimer ? SLEEP.find(([m]) => m === s.sleepTimer)?.[1] : 'Off'} onClick={openSleep} />
            <Switch icon="plant" title="Bloom reminders" on={isNative && s.bloomReminders} disabled={!isNative} onChange={(v) => void remind(v, (bloomReminders) => set({ bloomReminders }))} />
            <Switch icon="sparkle" title="Koi growth notes" on={isNative && data.koiNotes} disabled={!isNative} onChange={(v) => void remind(v, (koiNotes) => saveUi({ koiNotes }))} />
            <small>{isNative ? 'Reminders stay on this phone and are off by default.' : 'Reminders work in the phone app.'}</small>
          </section>
        </div>
        <div>
          <Overline>Feel</Overline>
          <section class="card">
            <div class="field"><b>Haptics</b><Segmented label="Haptics" value={s.haptics} options={[['off', 'Off'], ['soft', 'Soft'], ['normal', 'Normal']]} onChange={(haptics) => { set({ haptics }); app.ui('ui.select', 'select'); }} /></div>
            <div class="field"><b>Colour scheme</b><Segmented label="Colour scheme" value={s.colorScheme} options={[['system', 'Auto'], ['dark', 'Dark'], ['light', 'Light']]} onChange={(colorScheme) => set({ colorScheme })} /></div>
            <Row icon="palette" title="Theme" right={themeName()} onClick={() => go('themes')} />
          </section>
          <Overline>Comfort</Overline>
          <section class="card">
            <Switch icon="moon-stars" title="Zen mode" sub="Hides petals, moves, levels and counts" on={s.zenMode} onChange={(zenMode) => set({ zenMode })} />
            <Switch icon="wind" title="Reduced motion" on={s.reducedMotion} onChange={(reducedMotion) => set({ reducedMotion })} />
            <Switch icon="star" title="Colour-blind symbols" on={s.colorSymbols} onChange={(colorSymbols) => set({ colorSymbols })} />
            <Switch icon="arrow-u-up-left" title="Left-handed" sub="Mirrors the game tools" on={s.leftHanded} onChange={(leftHanded) => set({ leftHanded })} />
            <Switch icon="sun-horizon" title="Keep screen awake" sub="While you breathe or listen" on={s.keepAwake} onChange={(keepAwake) => set({ keepAwake })} />
          </section>
          <Overline>Your data</Overline>
          <section class="card">
            <Row icon="house-simple" title="Profile" onClick={() => go('profile')} />
            <Row icon="download-simple" title="Backup and restore" onClick={() => go('backup')} />
            <Row icon="book-open-text" title="About and credits" onClick={() => go('about')} />
          </section>
        </div>
      </div>
    </Page>
  );
}

export function initials(): string {
  const w = data.name.trim().split(/\s+/).filter(Boolean);
  return w.length ? (w[0]![0]! + (w[1]?.[0] ?? '')).toUpperCase() : '';
}
export const Avatar = () => <span class="avatar" aria-hidden="true">{initials() || <Petal size={18} />}</span>;

function NameForm() {
  const [v, setV] = useState(data.name);
  const save = () => { saveUi({ name: v.trim().slice(0, 24) }); closeOverlay(); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 id="ov-title">Your name</h2>
      <p>Only for you. It never leaves this device.</p>
      <input class="text" value={v} maxLength={24} aria-label="Your name" placeholder="Your name" autocomplete="off" onInput={(e) => setV(e.currentTarget.value)} />
      <Button kind="primary" wide onClick={save}>Save</Button>
      <Button kind="text" wide onClick={closeOverlay}>Not now</Button>
    </form>
  );
}
export function Profile() {
  const zen = app.settings.zenMode;
  return (
    <Page class="narrow">
      <Header title="Profile" right={<RoundButton icon="gear-six" label="Settings" onClick={() => go('settings')} />} />
      <section class="card">
        <div class="me"><Avatar /><div><h2>{data.name || 'You'}</h2><small>{dayLine()}</small></div></div>
        {!zen && (
          <div class="three">
            <div class="mini-stat"><small>Days visited</small><strong>{app.progress.daysPlayed}</strong></div>
            <div class="mini-stat"><small>Petals</small><strong><Petal size={14} />{fmt(app.petals)}</strong></div>
            <div class="mini-stat"><small>Milestones</small><strong>{app.progress.milestones.length}<small> of {MILESTONES.length}</small></strong></div>
          </div>
        )}
      </section>
      <div class="stack">
        <Card class="pillrow" onClick={() => openDialog('Your name', NameForm)}><Row icon="sparkle" title="Your name" right={data.name || 'Add'} /></Card>
        <Card class="pillrow" onClick={() => go('stats')}><Row icon="waveform" title="Calm stats" /></Card>
        <Card class="pillrow" onClick={() => go('milestones')}><Row icon="star" title="Milestones" /></Card>
        <Card class="pillrow" onClick={() => go('themes')}><Row icon="palette" title="Theme" right={themeName()} /></Card>
        <Card class="pillrow" onClick={() => go('backup')}><Row icon="download-simple" title="Backup and restore" /></Card>
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------- milestones

const comp = (g: keyof typeof GAMES) => () => app.stats(g).completions;
/** Where a milestone lives and, when it can be counted, how far along it is. */
const TRACK: Record<string, [group: string, have: () => number, need: number]> = {
  'first-pour': ['Tide Pools', comp('tidepools'), 1], 'tide-25': ['Tide Pools', comp('tidepools'), 25], 'tide-100': ['Tide Pools', comp('tidepools'), 100],
  'first-light': ['Lantern Links', comp('lanterns'), 1], 'perfect-glow': ['Lantern Links', () => app.stats('lanterns').perfects, 1], 'lantern-50': ['Lantern Links', comp('lanterns'), 50],
  'first-star': ['Starlight', comp('starlight'), 1], 'star-all': ['Starlight', () => app.album.view().find((s) => s.id === 'constellations')!.found, 16],
  'first-tiles': ['Tile Garden', comp('tiles'), 1], 'tiles-25': ['Tile Garden', comp('tiles'), 25],
  'meadow-daisy': ['Merge Meadow', () => app.meadow.game.highestTier, 4], 'meadow-lotus': ['Merge Meadow', () => app.meadow.game.highestTier, 10], 'meadow-star': ['Merge Meadow', () => app.meadow.game.highestTier, 12],
  'first-bloom': ['Pocket Garden', comp('garden'), 1], 'garden-5': ['Pocket Garden', () => Object.keys(app.garden.game.harvests).length, 5], 'garden-all': ['Pocket Garden', () => Object.keys(app.garden.game.harvests).length, 10],
  'first-koi': ['Koi Pond', comp('koi'), 1], 'koi-legend': ['Koi Pond', () => app.stats('koi').best, 4],
  'first-garden': ['Create', () => app.sand.gallery.items.length, 1], 'first-paint': ['Create', comp('colorcalm'), 1], 'paint-10': ['Create', comp('colorcalm'), 10],
  'breathe-1': ['Breathe and listen', comp('breathe'), 1], 'breathe-hour': ['Breathe and listen', () => Math.floor(app.stats('breathe').timeMs / 60_000), 60], 'listen-hour': ['Breathe and listen', () => Math.floor(app.stats('soundscape').timeMs / 60_000), 60],
  'album-half': ['Album', () => app.album.foundCount, 0], 'album-full': ['Album', () => app.album.foundCount, 0],
  'days-7': ['Visits', () => app.progress.daysPlayed, 7], 'days-30': ['Visits', () => app.progress.daysPlayed, 30],
  'daily-10': ['Visits', () => Object.values(app.progress.dailies).reduce((n, l) => n + l.length, 0), 10],
};
export function Milestones() {
  const [view, setView] = useState<'all' | 'earned' | 'ahead'>('all');
  const zen = app.settings.zenMode;
  const got = new Set(app.progress.milestones);
  const list = MILESTONES.filter((m) => view === 'all' || (view === 'earned') === got.has(m.id));
  const groups = [...new Set(Object.values(TRACK).map((t) => t[0]))];
  return (
    <Page class="milestones">
      <Header title="Milestones" />
      <div class="spread"><Segmented label="Show" value={view} onChange={setView} options={[['all', 'All'], ['earned', 'Earned'], ['ahead', 'Ahead']]} />{!zen && <small>{got.size} of {MILESTONES.length}</small>}</div>
      {list.length === 0 && <Empty icon="star" title={view === 'earned' ? 'Nothing here yet' : 'All found'} text={view === 'earned' ? 'Milestones arrive on their own as you play. There is no rush.' : 'Every milestone is yours. Nothing left but to enjoy it.'} action="See all milestones" onAction={() => setView('all')} />}
      <div class="columns">
        {groups.map((g) => {
          const ms = list.filter((m) => (TRACK[m.id]?.[0] ?? 'Visits') === g);
          if (!ms.length) return null;
          return (
            <div class="group" key={g}>
              <Overline>{g}</Overline>
              <section class="card">
                {ms.map((m) => {
                  const done = got.has(m.id);
                  const t = TRACK[m.id];
                  const need = m.id === 'album-half' ? Math.ceil(app.album.totalCount / 2) : m.id === 'album-full' ? app.album.totalCount : (t?.[2] ?? 1);
                  const have = Math.min(need, t?.[1]() ?? 0);
                  return (
                    <div class="row" key={m.id}>
                      <Ring value={done ? 1 : have / need} size={40} width={4}>{done ? <span class="tickmark" aria-label="Earned">✓</span> : undefined}</Ring>
                      <span class="row-text"><b>{m.name}</b><small>{m.description}{!done && !zen && need > 1 && have > 0 ? ` ${fmt(have)} of ${fmt(need)}` : ''}</small></span>
                      {!zen && <Badge><Petal size={13} />+{m.reward}</Badge>}
                    </div>
                  );
                })}
              </section>
            </div>
          );
        })}
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------- themes

export let previewing: string | null = null;
export function clearPreview(): void {
  previewing = null;
}
export function Themes() {
  const mode = resolveMode(app.settings.colorScheme);
  const themes = app.themes();
  const cur = themes.find((t) => t.id === previewing);
  const nameOf = (t: { id: string; name: string }) => (t.id === 'tide' ? 'Sage Glass' : t.name);
  const preview = (id: string | null) => { previewing = id; bump(); };
  const act = (id: string) => {
    const t = themes.find((x) => x.id === id)!;
    if (!t.owned) {
      if (!app.wallet.canAfford(t.cost)) return notEnough(t.cost);
      app.buyTheme(id);
    }
    previewing = null;
    app.setTheme(id);
  };
  return (
    <Page class="themes">
      <Header title="Themes" />
      <div class="spread"><b>Scheme</b><Segmented label="Colour scheme" value={app.settings.colorScheme} options={[['system', 'Auto'], ['dark', 'Dark'], ['light', 'Light']]} onChange={(colorScheme) => set({ colorScheme })} /></div>
      <div class="grid">
        {themes.map((t) => {
          const k = tokensFor(t.id, mode);
          return (
            <button type="button" key={t.id} class={`card tap theme${t.active ? ' chosen' : ''}`} aria-label={`${nameOf(t)}. ${t.active ? 'In use' : t.owned ? 'Yours' : `${t.cost} petals`}. Preview`} onClick={() => { app.ui('ui.select', 'select'); preview(t.active ? null : t.id); }}>
              <svg viewBox="0 0 150 110" aria-hidden="true">
                <defs><linearGradient id={`tg-${t.id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={k.bg} /><stop offset="1" stop-color={k.bgDeep} /></linearGradient></defs>
                <rect width="150" height="110" rx="16" fill={`url(#tg-${t.id})`} /><ellipse cx="75" cy="0" rx="80" ry="34" fill={k.bgGlow} opacity=".75" />
                <rect x="10" y="26" width="130" height="32" rx="9" fill={k.glass} stroke={k.stroke} /><rect x="88" y="36" width="44" height="13" rx="6.5" fill={k.accent} />
                <rect x="10" y="65" width="61" height="34" rx="9" fill={k.glass} stroke={k.stroke} /><rect x="79" y="65" width="61" height="34" rx="9" fill={k.glass} stroke={k.stroke} />
                <circle cx="25" cy="78" r="6" fill={k.petalArt} /><circle cx="94" cy="78" r="6" fill={k.accent} />
              </svg>
              <b>{nameOf(t)}</b>
              {t.active ? <Badge good icon="check">In use</Badge> : t.owned ? <Badge>Yours</Badge> : <Badge><Petal size={13} />{app.settings.zenMode ? 'Unlock' : `Unlock ${t.cost}`}</Badge>}
            </button>
          );
        })}
      </div>
      {cur && (
        <div class="preview-bar">
          <span>Previewing <b>{nameOf(cur)}</b></span>
          <Button kind="text" small onClick={() => preview(null)}>Cancel</Button>
          <Button kind="primary" small onClick={() => act(cur.id)}>{cur.owned ? 'Use it' : app.wallet.canAfford(cur.cost) ? (app.settings.zenMode ? 'Unlock' : `Unlock ${cur.cost}`) : app.settings.zenMode ? 'Not yet' : `Need ${cur.cost - app.petals} more`}</Button>
        </div>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- backup

function describe(f: BackupFile): string {
  return f.savedAt ? `This file was saved ${shortDate(f.savedAt)}. It replaces what is on this device now.` : 'This file replaces what is on this device now.';
}
const MAX_BACKUP = 20_000_000;
const TOO_BIG = 'This file is too large to open here. Nothing was changed.';
const NOT_OURS = 'This file does not look like a Stillwater backup. Nothing was changed.';
export function Backup() {
  const input = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState<string | null>(null);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BACKUP) return setBad(TOO_BIG);
    const f = readBackup(await file.text());
    if (!f) return setBad(NOT_OURS);
    setBad(null);
    openDialog('Replace your progress?', () => (
      <>
        <h2 id="ov-title">Replace your progress?</h2>
        <p>{describe(f)}</p>
        <Button kind="primary" wide onClick={closeOverlay}>Keep what I have</Button>
        <Button wide onClick={async () => {
          const ok = await app.importSave(f.save);
          closeOverlay();
          if (!ok) return setBad(NOT_OURS);
          if (f.ui) restoreUi(f.ui);
          home();
          toast('Welcome back. Everything is here.', { tone: 'good' });
        }}>Replace my progress</Button>
      </>
    ));
  };
  const reset = () => openDialog('Start over?', () => (
    <>
      <h2 id="ov-title">Start over?</h2>
      <p>Every game, petal and garden on this device will be cleared. A backup file stays safe.</p>
      <Button kind="primary" wide onClick={closeOverlay}>Keep everything</Button>
      <Button wide onClick={() => openDialog('One last check', () => (
        <>
          <h2 id="ov-title">One last check</h2>
          <p>This cannot be undone without a backup file.</p>
          <Button kind="primary" wide onClick={closeOverlay}>Keep everything</Button>
          <Button wide onClick={async () => { await app.resetAll(); closeOverlay(); home(); resetUi(); }}>Clear it all</Button>
        </>
      ))}>Yes, start over</Button>
    </>
  ));
  return (
    <Page class="narrow">
      <Header title="Backup and restore" />
      <section class="card"><p>Everything stays on this device. Make a backup file to move or keep your progress.</p></section>
      <section class="card"><h2>Export backup</h2><p>Saves petals, games, gardens and settings to one file.</p>
        <Button kind="primary" icon="download-simple" onClick={async () => { if (await saveBackup()) toast('Backup saved', { tone: 'good' }); }}>Save backup file</Button>
        {data.lastBackup && <small>Last backup: {shortDate(data.lastBackup)}</small>}
      </section>
      <section class="card"><h2>Import backup</h2><p>Replaces what is on this device.</p>
        <input ref={input} type="file" accept=".json,.txt,application/json,text/plain" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void choose(f); }} />
        <Button icon="upload-simple" onClick={() => input.current?.click()}>Choose a file</Button>
        {bad && <p role="status" class="soft">{bad}</p>}
      </section>
      <section class="card"><h2>Start over</h2><p>Clears every game and petal on this device. We ask twice.</p><Button kind="text" onClick={reset}>Start over</Button></section>
    </Page>
  );
}

export function About() {
  return (
    <Page class="narrow">
      <Header title="About and credits" />
      <section class="card"><h2>Stillwater</h2><p>A quiet place to unwind. No timers, no ads, no accounts. It works without a connection, and nothing you do here leaves this device.</p></section>
      <section class="card"><h2>Sound</h2><p>Ambience and effects come from public domain (CC0) recordings. The music is composed as you listen, and never plays the same way twice.</p></section>
      <section class="card"><h2>Type and icons</h2><p>Figtree by Erik Kennedy, under the SIL Open Font License. Icons from Phosphor, under the MIT License.</p></section>
      <p class="fine">{plural(Object.keys(GAMES).length, 'small place')} to rest.</p>
    </Page>
  );
}
