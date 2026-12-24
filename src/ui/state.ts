/** UI-side state: navigation, overlays, toasts and a small local record of calm time. */
import type { JSX } from 'preact';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { createDefaultStore, dayKey, type GameId, type RewardReason, type Stillwater } from '../index';

export let app: Stillwater;
export function setApp(a: Stillwater): void {
  app = a;
}
export const isNative = Capacitor.isNativePlatform();

// ---------------------------------------------------------------- re-render

let render: () => void = () => {};
let queued = false;
export function onRender(fn: () => void): void {
  render = fn;
}
export function bump(): void {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    render();
  });
}

// ---------------------------------------------------------------- local record

/** Things only the interface needs. Real data only: nothing here is ever invented. */
export interface UiData {
  introSeen: boolean;
  name: string;
  lastBackup: number | null;
  koiNotes: boolean;
  /** Milliseconds of calm per day and game. */
  calm: Record<string, Partial<Record<GameId, number>>>;
  /** Puzzles solved per day. */
  solved: Record<string, number>;
  /** Petals earned per game. */
  petals: Partial<Record<GameId, number>>;
  /** Ambience mix kept while sound is paused. */
  mixStash: Record<string, number> | null;
  /** Games whose how-to has been shown. */
  taught: string[];
  mood: string;
}

const KEY = 'stillwater.ui.v1';
const blank = (): UiData => ({ introSeen: false, name: '', lastBackup: null, koiNotes: false, calm: {}, solved: {}, petals: {}, mixStash: null, taught: [], mood: 'still' });
const kv = createDefaultStore();
export let data: UiData = blank();

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const nums = (v: unknown): Record<string, number> =>
  isObj(v) ? (Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) as Record<string, number>) : {};

function sanitize(raw: unknown): UiData {
  const d = blank();
  if (!isObj(raw)) return d;
  return {
    introSeen: raw.introSeen === true,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 24) : '',
    lastBackup: typeof raw.lastBackup === 'number' ? raw.lastBackup : null,
    koiNotes: raw.koiNotes === true,
    calm: isObj(raw.calm) ? Object.fromEntries(Object.entries(raw.calm).map(([k, v]) => [k, nums(v)])) : {},
    solved: nums(raw.solved),
    petals: nums(raw.petals),
    mixStash: isObj(raw.mixStash) ? nums(raw.mixStash) : null,
    taught: Array.isArray(raw.taught) ? raw.taught.filter((x): x is string => typeof x === 'string') : [],
    mood: typeof raw.mood === 'string' ? raw.mood : 'still',
  };
}

export async function loadUi(): Promise<void> {
  try {
    const t = await kv.get(KEY);
    data = sanitize(t ? JSON.parse(t) : null);
  } catch {
    data = blank();
  }
}
export function saveUi(patch: Partial<UiData> = {}): void {
  Object.assign(data, patch);
  void kv.set(KEY, JSON.stringify(data)).catch(() => {});
  bump();
}
export function restoreUi(raw: unknown): void {
  data = { ...sanitize(raw), introSeen: true };
  saveUi();
}
export function resetUi(): void {
  data = blank();
  saveUi();
}

// ---------------------------------------------------------------- calm time

let since = 0;
let place: GameId | null = null;
/** Where calm time is counted now. Breathing counts only while a session runs. */
export function setPlace(game: GameId | null): void {
  tickCalm();
  place = game;
  since = game ? Date.now() : 0;
}
/** Add the time since the last call to today's calm for the open game. */
export function tickCalm(): void {
  const now = Date.now();
  const game = place;
  if (game && since && document.visibilityState === 'visible') {
    const ms = Math.min(60_000, now - since);
    const day = (data.calm[dayKey(now)] ??= {});
    day[game] = (day[game] ?? 0) + ms;
    const keys = Object.keys(data.calm).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete data.calm[k];
    void kv.set(KEY, JSON.stringify(data)).catch(() => {});
  }
  since = game ? now : 0;
}

export interface DayCalm {
  key: string;
  date: Date;
  minutes: number;
}
/** Seven days ending `weeksAgo` weeks before today. */
export function calmWeek(weeksAgo = 0, games?: readonly GameId[]): DayCalm[] {
  const out: DayCalm[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - i - weeksAgo * 7);
    const key = dayKey(date.getTime());
    const rec = data.calm[key] ?? {};
    const ms = (Object.entries(rec) as [GameId, number][]).reduce((t, [g, v]) => t + (!games || games.includes(g) ? v : 0), 0);
    out.push({ key, date, minutes: ms / 60_000 });
  }
  return out;
}

// ---------------------------------------------------------------- navigation

export interface Route {
  name: string;
  id?: string;
  tab?: string;
}
export let stack: Route[] = [{ name: 'home' }];
export const route = (): Route => stack[stack.length - 1]!;
export const TABS = ['home', 'album', 'soundscape', 'settings'];

/**
 * On the web each browser history entry holds the stack it shows and the stack
 * before it, so the browser's Back and ours always agree.
 */
interface Entry {
  stack: Route[];
  prev: Route[] | null;
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
function show(next: Route[], how: 'push' | 'replace' = 'push'): void {
  if (!isNative) {
    const entry: Entry = { stack: next, prev: how === 'push' ? stack : ((history.state as Entry | null)?.prev ?? null) };
    if (how === 'push') history.pushState(entry, '');
    else history.replaceState(entry, '');
  }
  stack = next;
}

export function go(name: string, extra: Omit<Route, 'name'> = {}): void {
  show([...stack, { name, ...extra }]);
  leaveOverlay();
  bump();
}
export function replace(name: string, extra: Omit<Route, 'name'> = {}): void {
  show([...stack.slice(0, -1), { name, ...extra }], 'replace');
  leaveOverlay();
  bump();
}
/** Switch to a top-level place. */
export function tab(name: string): void {
  if (route().name === name && stack.length <= 2) return;
  show(name === 'home' ? [{ name: 'home' }] : [{ name: 'home' }, { name }]);
  leaveOverlay();
  bump();
}
export function home(): void {
  tab('home');
}
/** Returns false when there is nothing left to go back to. */
export function back(): boolean {
  if (overlay) {
    closeOverlay();
    return true;
  }
  if (stack.length <= 1) return false;
  const to = stack.slice(0, -1);
  if (!isNative && same((history.state as Entry | null)?.prev, to)) {
    history.back(); // popstate shows it
    return true;
  }
  show(to);
  bump();
  return true;
}

export function initNav(): void {
  if (isNative) {
    void CapApp.addListener('backButton', () => {
      if (!back()) void CapApp.minimizeApp();
    });
    return;
  }
  show(stack, 'replace');
  addEventListener('popstate', (e) => {
    const to = (e.state as Entry | null)?.stack ?? [{ name: 'home' }];
    if (overlay) {
      // Back closes what is open and stays on this screen.
      history.pushState({ stack, prev: to } satisfies Entry, '');
      closeOverlay();
      return;
    }
    stack = to;
    bump();
  });
}

// ---------------------------------------------------------------- overlays

export interface Overlay {
  kind: 'sheet' | 'dialog';
  title: string;
  body: () => JSX.Element;
  /** Runs once when this closes or another one takes its place. */
  onClose?: () => void;
}
export let overlay: Overlay | null = null;
let restoreFocus: HTMLElement | null = null;

export function openSheet(title: string, body: () => JSX.Element, onClose?: () => void): void {
  open({ kind: 'sheet', title, body, onClose });
}
export function openDialog(title: string, body: () => JSX.Element, onClose?: () => void): void {
  open({ kind: 'dialog', title, body, onClose });
}
function open(o: Overlay): void {
  if (!overlay) restoreFocus = document.activeElement as HTMLElement | null;
  const before = overlay;
  overlay = o;
  before?.onClose?.();
  app.ui('ui.open');
  bump();
}
function leaveOverlay(): void {
  const o = overlay;
  overlay = null;
  o?.onClose?.();
}
export function closeOverlay(): void {
  leaveOverlay();
  bump();
  setTimeout(() => restoreFocus?.isConnected && restoreFocus.focus({ preventScroll: true }), 0);
}

// ---------------------------------------------------------------- toasts

export interface Toast {
  id: number;
  text: string;
  tone: 'plain' | 'good';
  action?: { label: string; run: () => void };
  sticky?: boolean;
}
export let toasts: Toast[] = [];
let toastId = 0;
export function toast(text: string, opts: Partial<Omit<Toast, 'id' | 'text'>> = {}): void {
  const t: Toast = { id: ++toastId, text, tone: 'plain', ...opts };
  const rest = toasts.filter((x) => x.text !== text);
  // Two at a time, but a message that waits to be closed is never pushed out.
  const passing = [...rest, t].filter((x) => !x.sticky).slice(-2);
  toasts = [...rest, t].filter((x) => x.sticky || passing.includes(x));
  bump();
  if (!t.sticky) setTimeout(() => dismissToast(t.id), 3200);
}
export function dismissToast(id: number): void {
  toasts = toasts.filter((t) => t.id !== id);
  bump();
}

// ---------------------------------------------------------------- rewards

let tally: { amount: number } | null = null;
const PUZZLE_REASONS: RewardReason[] = ['solve', 'pure', 'perfect', 'daily', 'breathe'];
/** Run a game action and report how many petals it earned for the puzzle itself. */
export function earning<T>(fn: () => T): { result: T; petals: number } {
  tally = { amount: 0 };
  try {
    const result = fn();
    return { result, petals: tally.amount };
  } finally {
    tally = null;
  }
}

export let asleep = false;
export function wakeUp(): void {
  asleep = false;
  bump();
}

export function wireEvents(): void {
  app.events.on('change', bump);
  app.events.on('reward', ({ amount, reason, game }) => {
    if (tally && PUZZLE_REASONS.includes(reason)) tally.amount += amount;
    if (game !== 'app') data.petals[game] = (data.petals[game] ?? 0) + amount;
    if (reason === 'solve') {
      const d = dayKey(Date.now());
      data.solved[d] = (data.solved[d] ?? 0) + 1;
    }
    saveUi();
  });
  app.events.on('milestone', (m) => {
    toast(app.settings.zenMode ? `Milestone: ${m.name}` : `Milestone: ${m.name}  +${m.reward}`, { tone: 'good' });
  });
  app.events.on('album', (e) => {
    if (e.type === 'found') toast(`New in your album: ${e.name}`, { tone: 'good' });
    else toast(app.settings.zenMode ? `${e.name} complete` : `${e.name} complete  +${e.petals} petals`, { tone: 'good' });
  });
  app.events.on('saveError', () => toast('Progress could not be saved just now. We will try again quietly.', { sticky: true }));
  app.events.on('sleep', () => {
    asleep = true;
    bump();
  });
}
