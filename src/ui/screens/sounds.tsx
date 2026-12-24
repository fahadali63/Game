import { app, bump, closeOverlay, data, openSheet, saveUi } from '../state';
import { Badge, Button, Page, Radio, Row, Segmented, Slider, Toggle } from '../components';
import { useState } from 'preact/hooks';
import { Icon } from '../art';
import { AMBIENCE_IDS, MOODS, type AmbienceId } from '../../index';

export const AMBIENCE_LABEL: Record<AmbienceId, string> = { rain: 'Soft rain', window: 'Rain on the window', wind: 'Wind in the grass', waves: 'Ocean waves', stream: 'Forest stream', birds: 'Morning birds', crickets: 'Night crickets' };
const ICONS: Record<AmbienceId, string> = { rain: 'cloud-rain', window: 'drop', wind: 'wind', waves: 'waveform', stream: 'drop', birds: 'sun-horizon', crickets: 'moon-stars' };
type Mix = Record<AmbienceId, number>;
const off: Mix = { rain: 0, window: 0, wind: 0, waves: 0, stream: 0, birds: 0, crickets: 0 };
export const PRESETS: { name: string; text: string; mix: Mix }[] = [
  { name: 'Rainy study', text: 'Soft rain and the window', mix: { ...off, rain: 0.5, window: 0.4 } },
  { name: 'Seaside', text: 'Ocean waves and birds', mix: { ...off, waves: 0.6, birds: 0.2 } },
  { name: 'Forest night', text: 'Stream and crickets', mix: { ...off, stream: 0.5, crickets: 0.4 } },
  { name: 'Meadow wind', text: 'Wind and birds', mix: { ...off, wind: 0.5, birds: 0.3 } },
];
const same = (a: Mix, b: Mix) => AMBIENCE_IDS.every((k) => Math.abs(a[k] - b[k]) < 0.01);
export const SLEEP: [number, string][] = [[0, 'Off'], [15, '15 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [90, '1.5 hours'], [120, '2 hours']];

let sleepAt = 0;
export function startSleepTimer(min: number): void {
  app.soundscape.setSleepTimer(min);
  sleepAt = min ? Date.now() + min * 60_000 : 0;
  bump();
}
export function openSleep(): void {
  let pick = app.settings.sleepTimer;
  openSheet('Sleep timer', () => {
    const [v, set] = useState(pick);
    pick = v;
    return (
      <>
        <p>Sound fades out gently at the end.</p>
        <div role="radiogroup" aria-label="Sleep timer">{SLEEP.map(([m, l]) => <Radio key={m} on={v === m} onPick={() => set(m)}>{l}</Radio>)}</div>
        <Button kind="primary" wide onClick={() => { startSleepTimer(v); closeOverlay(); }}>{v ? 'Set timer' : 'Turn off timer'}</Button>
      </>
    );
  });
}

export function Sounds() {
  const [view, setView] = useState<'mix' | 'presets'>('mix');
  const mix = app.soundscape.mix as Mix;
  const muted = app.settings.muted;
  const playing = !muted && AMBIENCE_IDS.some((k) => mix[k] > 0);
  const setMix = (m: Mix) => app.updateSettings({ ambienceMix: m });
  const toggle = () => {
    void app.audio?.unlock();
    if (muted) return void app.updateSettings({ muted: false });
    if (playing) {
      saveUi({ mixStash: { ...mix } });
      app.soundscape.silence();
    } else setMix({ ...off, ...(data.mixStash ?? PRESETS[0]!.mix) });
  };
  const left = sleepAt > Date.now() ? Math.ceil((sleepAt - Date.now()) / 60_000) : 0;
  return (
    <Page class="sounds">
      <header class="hello"><div><h1>Soundscape</h1><p>Mix your own quiet</p></div></header>
      {muted && <div class="card row"><b>Sound is muted in Settings</b><Button small kind="text" onClick={() => app.updateSettings({ muted: false })}>Unmute</Button></div>}
      <div class="sound-cols">
        <div class="stack">
          <section class="card player">
            <div class={`eq${playing ? ' on' : ''}`} aria-hidden="true">{[3, 6, 10, 8, 13, 10, 6, 9, 12, 8, 4, 7, 11, 7, 3, 5, 9, 7].map((h, i) => <i key={i} style={{ height: `${h * 2.4}px`, animationDelay: `${(i * 37) % 11 * -0.23}s` }} />)}</div>
            <div class="spread">
              <Button icon={playing ? 'pause' : 'play'} onClick={toggle}>{playing ? 'Pause' : 'Play'}</Button>
              <Button kind="text" icon="moon-stars" onClick={openSleep}>{left ? (app.settings.zenMode ? 'Sleep timer on' : `Sleep in ${left} min`) : 'Sleep timer'}</Button>
            </div>
          </section>
          <section class="card">
            <Row icon="sparkle" title="Quiet music" sub="Soft notes, never the same twice" right={<Toggle label="Quiet music" on={app.settings.musicEnabled} onChange={(v) => app.soundscape.setMusic(v)} />} />
            {app.settings.musicEnabled && <Segmented label="Music mood" value={data.mood} options={MOODS.map((m) => [m.id, m.name] as const)} onChange={(mood) => { saveUi({ mood }); app.soundscape.setMusic(true, mood); }} />}
          </section>
        </div>
        <div class="stack">
          <Segmented label="Show" value={view} onChange={setView} options={[['mix', 'Mix'], ['presets', 'Presets']]} />
          {view === 'mix' ? (
            <section class="card sliders">{AMBIENCE_IDS.map((k) => <Slider key={k} label={AMBIENCE_LABEL[k]} icon={ICONS[k]} value={mix[k]} dim={mix[k] === 0} onChange={(v) => app.soundscape.setLayer(k, v)} />)}</section>
          ) : (
            PRESETS.map((p) => {
              const on = playing && same(mix, p.mix);
              return (
                <section key={p.name} class={`card row preset${on ? ' chosen' : ''}`}>
                  <span class="row-text"><b>{p.name}</b><small>{p.text}</small></span>
                  {on ? <Badge>Playing</Badge> : <Button small label={`Play ${p.name}`} onClick={() => { void app.audio?.unlock(); app.updateSettings({ ambienceMix: p.mix, muted: false }); }}>Play</Button>}
                </section>
              );
            })
          )}
        </div>
      </div>
    </Page>
  );
}
export function Drifted({ onWake }: { onWake: () => void }) {
  return <button type="button" class="drifted" onClick={onWake}><Icon name="moon-stars" size={36} /><span>Sound has drifted off. Sleep well.</span></button>;
}
