// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { gridKey } from '../src/ui/grid';
import * as ui from '../src/ui/state';
import { about } from '../src/ui/util';

const MIN = 60_000;
const names = () => ui.stack.map((r) => r.name).join('/');
const popped = () => new Promise((r) => addEventListener('popstate', () => setTimeout(r, 0), { once: true }));

beforeAll(() => {
  ui.setApp({ ui: () => {} } as unknown as typeof ui.app);
  ui.initNav();
});

describe('ui: keyboard on a board', () => {
  it('the first key only shows the cursor', () => {
    for (const k of ['Enter', ' ', 'ArrowRight', 'ArrowDown']) expect(gridKey(null, k, 5, 5)).toEqual({ cursor: 0, act: false });
  });
  it('then it moves, acts, and stays inside its row and board', () => {
    expect(gridKey(0, 'ArrowRight', 5, 6)).toEqual({ cursor: 1, act: false });
    expect(gridKey(1, 'ArrowDown', 5, 6)).toEqual({ cursor: 6, act: false });
    expect(gridKey(6, 'Enter', 5, 6)).toEqual({ cursor: 6, act: true });
    expect(gridKey(4, 'ArrowRight', 5, 6)?.cursor).toBe(4);
    expect(gridKey(5, 'ArrowLeft', 5, 6)?.cursor).toBe(5);
    expect(gridKey(29, 'ArrowDown', 5, 6)?.cursor).toBe(29);
    expect(gridKey(0, 'ArrowRight', 1, 6)?.cursor).toBe(0);
    expect(gridKey(0, 'ArrowDown', 1, 6)?.cursor).toBe(1);
    expect(gridKey(0, 'Tab', 5, 6)).toBeNull();
  });
});

describe('ui: durations', () => {
  it('never says about 60 minutes', () => {
    expect(about(57 * MIN)).toBe('About 55 min');
    expect(about(58 * MIN)).toBe('About 1 hr');
    expect(about(59.6 * MIN)).toBe('About 1 hr');
    expect(about(9.5 * MIN)).toBe('About 10 min');
  });
});

describe('ui: toasts', () => {
  it('a message that waits to be closed is not pushed out by newer ones', () => {
    vi.useFakeTimers();
    ui.toast('not saved', { sticky: true });
    for (const t of ['a', 'b', 'c']) ui.toast(t);
    expect(ui.toasts.map((t) => t.text)).toEqual(['not saved', 'b', 'c']);
    vi.advanceTimersByTime(10_000);
    expect(ui.toasts.map((t) => t.text)).toEqual(['not saved']);
    ui.dismissToast(ui.toasts[0]!.id);
    vi.useRealTimers();
  });
});

describe('ui: overlays', () => {
  it('runs the close callback once, also when another one takes its place', () => {
    const closed = vi.fn();
    ui.openSheet('one', () => null as never, closed);
    ui.openDialog('two', () => null as never);
    expect(closed).toHaveBeenCalledTimes(1);
    ui.closeOverlay();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(ui.overlay).toBeNull();
  });
  it('runs the close callback when leaving for another screen', () => {
    const closed = vi.fn();
    ui.openSheet('one', () => null as never, closed);
    ui.go('koi');
    expect(closed).toHaveBeenCalledTimes(1);
    expect(ui.overlay).toBeNull();
  });
});

describe('ui: going back on the web', () => {
  beforeEach(() => ui.home());

  it('our Back and the browser Back take one step each', async () => {
    ui.go('levels', { id: 'tidepools' });
    ui.go('tidepools');
    let p = popped();
    ui.back();
    await p;
    expect(names()).toBe('home/levels');
    p = popped();
    history.back();
    await p;
    expect(names()).toBe('home');
  });

  it('our Back goes up a level when the browser would go somewhere else', async () => {
    ui.go('koi');
    ui.tab('album');
    ui.back();
    expect(names()).toBe('home');
    const p = popped();
    history.back();
    await p;
    expect(names()).toBe('home/album');
  });

  it('browser Back closes what is open and stays on the screen', async () => {
    ui.go('koi');
    ui.openSheet('one', () => null as never);
    let p = popped();
    history.back();
    await p;
    expect(ui.overlay).toBeNull();
    expect(names()).toBe('home/koi');
    p = popped();
    history.back();
    await p;
    expect(names()).toBe('home');
  });
});
