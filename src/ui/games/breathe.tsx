import { useEffect, useRef, useState } from 'preact/hooks';
import { BREATH_PATTERNS, cycleSeconds, type BreathSession } from '../../index';
import { app, earning, openSheet, overlay, closeOverlay, setPlace, tab } from '../state';
import { Badge, Button, Header, Page, Radio, Row, RoundButton, Segmented, Toggle } from '../components';
import { Icon, Petal } from '../art';
import { AMBIENCE_LABEL } from '../screens/sounds';
import { plural } from '../util';

let pattern = 'calm';
let minutes: '1' | '3' | '5' | '10' = '3';

export function Breathe() {
  const [, redraw] = useState(0);
  const [run, setRun] = useState<BreathSession | null>(null);
  const [end, setEnd] = useState<{ petals: number; cycles: number; name: string } | null>(null);
  const p = BREATH_PATTERNS.find((x) => x.id === pattern)!;
  const begin = () => {
    void app.audio?.unlock();
    setEnd(null);
    setRun(app.breathe.start(pattern, Math.max(1, Math.round((Number(minutes) * 60) / cycleSeconds(p)))));
  };
  if (run) return <Session s={run} onEnd={(petals) => { setRun(null); if (petals !== null) setEnd({ petals, cycles: run.cycles, name: run.pattern.name }); }} />;
  if (end)
    return (
      <Page class="narrow breath-end">
        <div class="rings still" aria-hidden="true"><i /><i /><i /></div>
        <h1 class="display">Session complete</h1>
        <p>{app.settings.zenMode ? 'Carry it with you.' : `${plural(end.cycles, 'slow breath')}. Carry it with you.`}</p>
        {end.petals > 0 && !app.settings.zenMode && <Badge><Petal />+{end.petals} petals</Badge>}
        <div class="foot"><Button kind="primary" wide onClick={() => tab('home')}>Done</Button><Button kind="text" wide onClick={begin}>Breathe again</Button></div>
      </Page>
    );
  const on = Object.entries(app.soundscape.mix).filter(([, v]) => v > 0).map(([k]) => AMBIENCE_LABEL[k as keyof typeof AMBIENCE_LABEL]);
  return (
    <Page class="narrow breathe">
      <Header title="Breathe" />
      <p>Find a rhythm that suits you.</p>
      <div role="radiogroup" aria-label="Rhythm" class="stack">
        {BREATH_PATTERNS.map((b) => (
          <Radio key={b.id} on={b.id === pattern} onPick={() => { pattern = b.id; redraw((n) => n + 1); }}>
            <span class="row-text"><b>{b.name}</b><small>{b.description}</small></span><span class="beat">{b.phases.map((x) => x.seconds).join(' · ')}</span>
          </Radio>
        ))}
      </div>
      <section class="card">
        <div class="field"><b>Length</b><Segmented label="Length" value={minutes} options={[['1', '1 min'], ['3', '3 min'], ['5', '5 min'], ['10', '10 min']]} onChange={(m) => { minutes = m; redraw((n) => n + 1); }} /></div>
        <Row icon="waveform" title="Sound" right={app.settings.muted ? 'Muted' : (on[0] ?? 'Quiet')} onClick={() => tab('soundscape')} />
        <Row icon="wind" title="Haptic cues" sub="A soft pulse as each breath turns" right={<Toggle label="Haptic cues" on={app.settings.haptics !== 'off'} onChange={(v) => app.updateSettings({ haptics: v ? 'soft' : 'off' })} />} />
      </section>
      <div class="foot"><Button kind="primary" wide onClick={begin}>Begin</Button></div>
    </Page>
  );
}

function Session({ s, onEnd }: { s: BreathSession; onEnd: (petals: number | null) => void }) {
  const orb = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [now, setNow] = useState({ label: s.pattern.phases[0]!.label, left: Math.ceil(s.pattern.phases[0]!.seconds), cycle: 0 });
  const [paused, setPaused] = useState(false);
  const zen = app.settings.zenMode;
  const ended = useRef(false);
  const total = s.cycles * cycleSeconds(s.pattern);

  useEffect(() => {
    let raf = 0;
    let last = '';
    const loop = () => {
      const { result: f, petals } = earning(() => s.frame());
      if (f.done) {
        ended.current = true;
        onEnd(petals);
        return;
      }
      // Size is the guide itself, so it stays on with reduced motion, only smaller.
      const still = document.documentElement.dataset.still === 'true';
      if (orb.current) orb.current.style.setProperty('--s', String(still ? 0.75 + f.scale * 0.15 : 0.55 + f.scale * 0.45));
      const into = s.pattern.phases.slice(0, f.phaseIndex).reduce((t, x) => t + x.seconds, 0) + f.phaseProgress * f.phase.seconds;
      if (bar.current) bar.current.style.transform = `scaleX(${(f.cycle * cycleSeconds(s.pattern) + into) / total})`;
      const key = `${f.phaseIndex}/${f.secondsLeft}/${f.cycle}`;
      if (key !== last) {
        last = key;
        setNow({ label: f.phase.label, left: f.secondsLeft, cycle: f.cycle });
      }
      raf = requestAnimationFrame(loop);
    };
    if (!paused) loop();
    return () => cancelAnimationFrame(raf);
  }, [s, paused]);
  useEffect(() => () => { if (!ended.current) s.stop(); }, [s]);
  useEffect(() => {
    if (paused) return;
    setPlace('breathe'); // a pause is not calm time
    return () => setPlace(null);
  }, [paused]);
  const pause = () => {
    s.pause();
    setPaused(true);
    openSheet('Paused', () => (
      <>
        <p>Take your time. Nothing is lost.</p>
        <Button kind="primary" wide onClick={closeOverlay}>Resume</Button>
        <Button wide onClick={() => { ended.current = true; s.stop(); onEnd(null); closeOverlay(); }}>End session</Button>
      </>
    ), () => { if (!ended.current) { s.resume(); setPaused(false); } });
  };
  useEffect(() => {
    const hide = () => { if (document.hidden && !overlay) pause(); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  });
  return (
    <main class="session">
      <header class="bar"><RoundButton icon="x" label="End or pause" onClick={pause} /><h1>{s.pattern.name}</h1><span class="spacer" /></header>
      <div class="breath-orb" ref={orb}><i /><i /><i /><div><b aria-live="polite">{now.label}</b>{!zen && <span aria-hidden="true">{now.left}</span>}</div></div>
      <div class="session-foot">
        <div class="track"><i ref={bar} style={{ width: '100%', transformOrigin: 'left', transform: 'scaleX(0)' }} /></div>
        {!zen && <p>Breath {now.cycle + 1} of {s.cycles}</p>}
        <button type="button" class="round big" aria-label="Pause" onClick={() => { app.ui(); pause(); }}><Icon name="pause" size={22} /></button>
      </div>
    </main>
  );
}
