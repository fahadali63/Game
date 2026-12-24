import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { app, back, closeOverlay, data, go, openSheet, overlay, saveUi, tab } from './state';
import { GameArt, Icon, Petal } from './art';
import { GAMES, fmt } from './util';
import type { GameId } from '../index';

type Kids = ComponentChildren;

/** Props that make any element (SVG included) behave like a button. */
export function press(run: () => void, label: string, disabled = false) {
  return {
    role: 'button' as const,
    tabIndex: disabled ? -1 : 0,
    'aria-label': label,
    'aria-disabled': disabled || undefined,
    onClick: disabled ? undefined : run,
    onKeyDown: (e: KeyboardEvent) => {
      if (disabled || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      run();
    },
  };
}

export function Button({ children, onClick, kind = 'glass', icon, small, wide, disabled, quiet, label }: {
  children?: Kids; onClick: () => void; kind?: 'primary' | 'glass' | 'text'; icon?: string; small?: boolean; wide?: boolean; disabled?: boolean; quiet?: boolean; label?: string;
}) {
  return (
    <button type="button" class={`btn ${kind}${small ? ' small' : ''}${wide ? ' wide' : ''}`} disabled={disabled} aria-label={label} onClick={() => { if (!quiet) app.ui(); onClick(); }}>
      {icon && <Icon name={icon} size={small ? 16 : 18} />}
      {children && <span>{children}</span>}
    </button>
  );
}
export function RoundButton({ icon, label, onClick, disabled }: { icon: string; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" class="round" aria-label={label} title={label} disabled={disabled} onClick={() => { app.ui(); onClick(); }}>
      <Icon name={icon} size={18} />
    </button>
  );
}

export function PetalPill() {
  const zen = app.settings.zenMode;
  return (
    <button type="button" class="petal-pill" aria-label={zen ? 'Your profile' : `${fmt(app.petals)} petals. Your profile`} onClick={() => { app.ui(); go('profile'); }}>
      <Petal size={16} />
      {!zen && <span key={app.petals} class="tick">{fmt(app.petals)}</span>}
    </button>
  );
}
/** A petal amount. Zen mode shows only the petal. */
export function Cost({ n, plus }: { n: number; plus?: boolean }) {
  return <span class="cost"><Petal size={13} />{!app.settings.zenMode && <span>{plus ? '+' : ''}{fmt(n)}</span>}</span>;
}

export function Header({ title, right, onBack }: { title: string; right?: JSX.Element; onBack?: () => void }) {
  return (
    <header class="bar">
      <RoundButton icon="caret-left" label="Back" onClick={onBack ?? (() => void back())} />
      <h1>{title}</h1>
      {right ?? <PetalPill />}
    </header>
  );
}
export function Page({ children, class: cls = '' }: { children: Kids; class?: string }) {
  return <main class={`page ${cls}`}>{children}</main>;
}
export function Card({ children, class: cls = '', onClick, label }: { children: Kids; class?: string; onClick?: () => void; label?: string }) {
  if (onClick) return <button type="button" class={`card tap ${cls}`} aria-label={label} onClick={() => { app.ui(); onClick(); }}>{children}</button>;
  return <section class={`card ${cls}`} aria-label={label}>{children}</section>;
}
export const Overline = ({ children }: { children: Kids }) => <h2 class="overline">{children}</h2>;

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, name]) => (
        <button type="button" key={v} role="radio" aria-checked={v === value} class={v === value ? 'on' : ''} onClick={() => { if (v !== value) { app.ui('ui.toggle', 'select'); onChange(v); } }}>{name}</button>
      ))}
    </div>
  );
}
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" class="toggle" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => { app.ui('ui.toggle', 'select'); onChange(!on); }}><i /></button>;
}
export function Slider({ value, onChange, label, icon, dim }: { value: number; onChange: (v: number) => void; label: string; icon?: string; dim?: boolean }) {
  const p = Math.round(value * 100);
  return (
    <label class={`slider${dim ? ' dim' : ''}`}>
      <span class="slider-top">{icon && <Icon name={icon} size={18} />}<b>{label}</b>{!app.settings.zenMode && <span>{p} %</span>}</span>
      <input type="range" min="0" max="100" step="5" value={p} style={{ '--v': `${p}%` }} onInput={(e) => onChange(Number(e.currentTarget.value) / 100)} />
    </label>
  );
}
export function Row({ icon, title, sub, right, onClick }: { icon?: string; title: string; sub?: string; right?: Kids; onClick?: () => void }) {
  const inner = (
    <>
      {icon && <span class="row-icon"><Icon name={icon} size={18} /></span>}
      <span class="row-text"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      <span class="row-right">{right}{onClick && <Icon name="caret-right" size={16} />}</span>
    </>
  );
  return onClick ? <button type="button" class="row" onClick={() => { app.ui(); onClick(); }}>{inner}</button> : <div class="row">{inner}</div>;
}
export function Radio({ on, onPick, children }: { on: boolean; onPick: () => void; children: Kids }) {
  return <button type="button" role="radio" aria-checked={on} class={`radio${on ? ' on' : ''}`} onClick={() => { app.ui('ui.toggle', 'select'); onPick(); }}><i />{children}</button>;
}
export function Ring({ value, size = 40, width = 4, children }: { value: number; size?: number; width?: number; children?: Kids }) {
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span class="ring" style={{ width: `${size}px`, height: `${size}px` }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accentSoft)" stroke-width={width} />
        {value > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={value >= 1 ? 'var(--successText)' : 'var(--accent)'} stroke-width={width} stroke-linecap="round" stroke-dasharray={`${c * Math.min(1, value)} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      {children && <span>{children}</span>}
    </span>
  );
}
export const Badge = ({ children, good, icon }: { children: Kids; good?: boolean; icon?: string }) => <span class={`badge${good ? ' good' : ''}`}>{icon && <Icon name={icon} size={14} />}{children}</span>;

export function Empty({ icon, title, text, action, onAction }: { icon: string; title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <section class="card empty">
      <Icon name={icon} size={36} />
      <h2>{title}</h2>
      <p>{text}</p>
      {action && onAction && <Button onClick={onAction}>{action}</Button>}
    </section>
  );
}

// ---------------------------------------------------------------- game frame

export interface Tool {
  icon: string;
  label: string;
  run: () => void;
  primary?: boolean;
  disabled?: boolean;
  iconOnly?: boolean;
}
/** Shared shell for every game: header, status line, board, tools. On a wide screen the tools move to a side rail. */
export function GameFrame({ game, title, level, status, statusRight, tools, message, extra, children, note, onRestart, bodyClass = '' }: {
  game: GameId; title?: string; level?: string; status?: Kids; statusRight?: Kids; tools?: Tool[]; message?: Kids; extra?: Kids; children: Kids; note?: [string, string]; onRestart?: () => void; bodyClass?: string;
}) {
  const info = GAMES[game];
  const zen = app.settings.zenMode;
  useEffect(() => {
    if (!info.how.length || data.taught.includes(game)) return;
    const t = setTimeout(() => openHowTo(game), 350);
    return () => clearTimeout(t);
  }, [game]);
  const list = tools && (app.settings.leftHanded ? [...tools].reverse() : tools);
  const name = title ?? info.name;
  return (
    <main class="game">
      <header class="bar">
        <RoundButton icon="caret-left" label="Back" onClick={() => void back()} />
        <button type="button" class="game-title" aria-haspopup="dialog" onClick={() => { app.ui(); openPause(game, onRestart); }}>
          <h1>{name}{level && !zen ? ` · ${level}` : ''}</h1>
          <Icon name="caret-right" size={12} />
        </button>
        <PetalPill />
      </header>
      <div class="status">{status !== undefined && <span>{status}</span>}{statusRight !== undefined && <span class="end">{statusRight}</span>}</div>
      <div class={`board ${bodyClass}`}>{children}</div>
      <div class="rail">
        <div class="message" aria-live="polite">{message}</div>
        {extra}
        {list && (
          <div class="tools" role="toolbar" aria-label="Game tools">
            {list.map((t) => (
              <button type="button" key={t.label} class={`tool${t.primary ? ' primary' : ''}${t.iconOnly ? ' only' : ''}`} disabled={t.disabled} aria-label={t.label} onClick={t.run}>
                <Icon name={t.icon} size={18} />
                {!t.iconOnly && <span>{t.label}</span>}
              </button>
            ))}
          </div>
        )}
        <aside class="note card"><span class="row-icon"><Icon name="lightbulb" size={18} /></span><div><b>{note?.[0] ?? 'No timer, no fail'}</b><p>{note?.[1] ?? 'Take your time. Undo and Hint are always free here.'}</p></div></aside>
      </div>
    </main>
  );
}

export function openHowTo(game: GameId): void {
  const g = GAMES[game];
  if (!data.taught.includes(game)) saveUi({ taught: [...data.taught, game] });
  openSheet(`How to play ${g.name}`, () => (
    <>
      <ol class="how">
        {g.how.map(([t, d], i) => (
          <li key={t}><span class="row-icon">{i + 1}</span><span class="row-text"><b>{t}</b><small>{d}</small></span></li>
        ))}
      </ol>
      <Button kind="primary" wide onClick={closeOverlay}>Got it</Button>
    </>
  ));
}
export function openPause(game: GameId, onRestart?: () => void): void {
  openSheet('Paused', () => (
    <>
      <div class="menu">
        <button type="button" class="menu-row on" onClick={() => { app.ui(); closeOverlay(); }}><Icon name="play" />Resume</button>
        {onRestart && <button type="button" class="menu-row" onClick={() => { app.ui(); onRestart(); }}><Icon name="arrow-counter-clockwise" />Start this one again</button>}
        {GAMES[game].how.length > 0 && <button type="button" class="menu-row" onClick={() => openHowTo(game)}><Icon name="book-open-text" />How to play</button>}
        <button type="button" class="menu-row" onClick={() => { app.ui(); tab('soundscape'); }}><Icon name="waveform" />Sound</button>
        <button type="button" class="menu-row" onClick={() => { app.ui(); tab('settings'); }}><Icon name="gear-six" />Settings</button>
      </div>
      <p class="fine">Going back keeps your place.</p>
    </>
  ));
}
export function confirmRestart(run: () => void, moves: boolean, undoable = true): void {
  if (!moves) return run();
  openSheet('Restart this level?', () => (
    <>
      <p>{undoable ? 'Your moves so far will be cleared. You can undo right after.' : 'Your moves so far will be cleared.'}</p>
      <Button kind="primary" wide onClick={closeOverlay}>Keep playing</Button>
      <Button icon="arrow-counter-clockwise" wide onClick={() => { closeOverlay(); run(); }}>Restart</Button>
    </>
  ));
}

export function SolvedBody({ art, detail, petals, badge, next, onNext }: { art: string; detail: string; petals: number; badge?: string; next: string; onNext: () => void }) {
  return (
    <>
      <GameArt name={art} size={112} />
      <h2 id="ov-title">{overlay?.title}</h2>
      <p>{detail}</p>
      {!app.settings.zenMode && petals > 0 && <div class="earned"><Petal size={34} /><span>+{petals}</span></div>}
      {badge && <Badge>{badge}</Badge>}
      <Button kind="primary" wide onClick={() => { closeOverlay(); onNext(); }}>{next}</Button>
      <Button kind="text" wide onClick={() => tab('home')}>Back to home</Button>
    </>
  );
}

// ---------------------------------------------------------------- overlay host

export function OverlayHost() {
  const ref = useRef<HTMLDivElement>(null);
  const o = overlay;
  useEffect(() => {
    if (!o) return;
    const el = ref.current;
    el?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return closeOverlay();
      if (e.key !== 'Tab' || !el) return;
      const f = [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input, [tabindex="0"]')];
      const first = f[0];
      const lastEl = f[f.length - 1];
      if (!first || !lastEl) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [o]);
  if (!o) return null;
  const Body = o.body;
  return (
    <div class={`veil ${o.kind}`} onPointerDown={(e) => { if (e.target === e.currentTarget) closeOverlay(); }}>
      <div class="panel" ref={ref} role="dialog" aria-modal="true" aria-labelledby="ov-title" tabIndex={-1} key={o.title}>
        {o.kind === 'sheet' && <><button type="button" class="grab" aria-label="Close" onClick={closeOverlay}><i /></button><h2 id="ov-title">{o.title}</h2></>}
        <Body />
      </div>
    </div>
  );
}
