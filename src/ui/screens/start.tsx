import { useEffect, useState } from 'preact/hooks';
import { app, saveUi } from '../state';
import { Button, Segmented } from '../components';
import { GameArt, Glass, Icon } from '../art';

export function Splash() {
  return (
    <main class="splash">
      <div class="rings" aria-hidden="true"><i /><i /><i /></div>
      <h1>Stillwater</h1>
      <p>A quiet place to unwind</p>
    </main>
  );
}

const STEPS = [
  { title: 'A quiet place to unwind', text: 'No timers. No losing. Nothing to keep up with.' },
  { title: 'Play at your own pace', text: 'Undo anything. Hints are always free. Earn petals just by playing.' },
  { title: 'Breathe and listen', text: 'Guided breathing and a soundscape you can mix.' },
];
const TILES: [string, number, number, number][] = [['tide-pools', 0, 0, 3], ['lantern-links', 1, 0, -3], ['merge-meadow', 2, 0, 4], ['pocket-garden', 0.25, 1, -3], ['starlight', 1.12, 1, 4], ['koi-pond', 2.2, 1, -3], ['color-calm', 0, 2, 4], ['tile-garden', 1, 2, -3], ['sand-stone', 2, 2, 3]];

export function Intro() {
  const [step, setStep] = useState(0);
  const s = STEPS[step]!;
  const done = () => saveUi({ introSeen: true });
  useEffect(() => document.querySelector<HTMLElement>('.intro h1')?.focus(), [step]);
  return (
    <main class="intro">
      <Button kind="text" onClick={done}>Skip</Button>
      <div class="scene card" aria-hidden="true">
        {step === 0 && (
          <svg viewBox="0 0 350 300">
            <circle cx="265" cy="84" r="45" fill="var(--petalArt)" />
            <g fill="none" stroke="var(--accent)" stroke-width="1.5"><ellipse class="wave" cx="175" cy="226" rx="150" ry="26" /><ellipse class="wave" cx="193" cy="243" rx="92" ry="18" /><ellipse class="wave" cx="175" cy="259" rx="70" ry="11" /></g>
            <rect x="62" y="142" width="36" height="110" rx="16" fill="var(--well)" />
            {[0, 1, 2, 3].map((i) => <g key={i} transform={`translate(80 ${234 - i * 25}) scale(.56)`}><Glass color={2} /></g>)}
          </svg>
        )}
        {step === 1 && <div class="scatter">{TILES.map(([n, x, y, r]) => <span key={n} style={{ left: `${14 + x * 26}%`, top: `${8 + y * 30}%`, transform: `rotate(${r}deg)` }}><GameArt name={n} size={66} /></span>)}</div>}
        {step === 2 && <div class="orb-scene"><i class="orb"><Icon name="wind" size={34} /></i><Icon name="cloud-rain" size={24} /></div>}
      </div>
      <h1 tabIndex={-1}>{s.title}</h1>
      <p>{s.text}</p>
      {step === 2 && (
        <section class="card">
          <div class="field"><b>Haptics</b><Segmented label="Haptics" value={app.settings.haptics} options={[['off', 'Off'], ['soft', 'Soft'], ['normal', 'Normal']]} onChange={(haptics) => app.updateSettings({ haptics })} /></div>
          <div class="field"><b>Theme</b><Segmented label="Colour scheme" value={app.settings.colorScheme} options={[['dark', 'Dark'], ['light', 'Light'], ['system', 'Auto']]} onChange={(colorScheme) => app.updateSettings({ colorScheme })} /></div>
        </section>
      )}
      <div class="grow" />
      <div class="dots" role="img" aria-label={`Step ${step + 1} of 3`}>{STEPS.map((_, i) => <i key={i} class={i === step ? 'on' : ''} />)}</div>
      <Button kind="primary" wide onClick={() => (step < 2 ? setStep(step + 1) : done())}>{step < 2 ? 'Continue' : 'Find your calm'}</Button>
    </main>
  );
}
