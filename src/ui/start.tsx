import { render } from 'preact';
import { App as CapApp } from '@capacitor/app';
import '@fontsource-variable/figtree/index.css';
import './styles.css';
import { createStillwater } from '../index';
import { App } from './App';
import { scheduleNotes } from './native';
import { app, bump, initNav, isNative, loadUi, onRender, setApp, tickCalm, toast, wireEvents } from './state';

export async function start(): Promise<void> {
  const root = document.getElementById('app')!;
  const [engine] = await Promise.all([createStillwater(), loadUi()]);
  setApp(engine);
  wireEvents();
  initNav();
  const draw = () => render(<App />, root);
  onRender(draw);
  draw();
  if (engine.loadedFrom === 'backup') toast('Your progress was restored from a backup copy. Everything is here.', { sticky: true });

  addEventListener('pointerdown', () => { void app.audio?.unlock(); void app.audio?.preloadSfx(); }, { once: true });
  addEventListener('keydown', () => { void app.audio?.unlock(); }, { once: true });
  // Two listeners, one gentle rule: follow the phone when it changes its mind.
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', bump);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', bump);
  setInterval(tickCalm, 10_000);

  const rest = () => { tickCalm(); void scheduleNotes(); void app.pause(); };
  const wake = () => { void app.resume(); tickCalm(); bump(); };
  if (isNative) {
    void CapApp.addListener('pause', rest);
    void CapApp.addListener('resume', wake);
  } else {
    document.addEventListener('visibilitychange', () => (document.hidden ? rest() : wake()));
    addEventListener('pagehide', () => { tickCalm(); void app.flush(); });
  }
}
