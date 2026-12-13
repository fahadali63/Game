import { HAPTICS, HapticsPlayer, NoopHaptics, type HapticName } from '../src/platform/haptics';

function setup(strength: 'off' | 'soft' | 'normal' = 'normal') {
  const driver = new NoopHaptics();
  let t = 1000;
  const player = new HapticsPlayer(driver, () => t);
  player.strength = strength;
  return { driver, player, advance: (ms: number) => (t += ms), setTime: (v: number) => (t = v) };
}

describe('HapticsPlayer', () => {
  it("'off' plays nothing", () => {
    const { driver, player } = setup('off');
    for (const name of Object.keys(HAPTICS) as HapticName[]) expect(player.play(name)).toBe(false);
    expect(driver.calls).toEqual([]);
  });

  it('plays the right driver call for each kind (normal strength)', () => {
    const { driver, player, advance } = setup();
    expect(player.play('tap')).toBe(true);
    expect(driver.calls.at(-1)).toBe('impact:light');
    advance(100);
    player.play('drop');
    expect(driver.calls.at(-1)).toBe('impact:medium');
    player.play('select');
    expect(driver.calls.at(-1)).toBe('selection');
    player.play('complete');
    expect(driver.calls.at(-1)).toBe('notify:success');
    player.play('success');
    expect(driver.calls.at(-1)).toBe('notify:success');
    player.play('gentleNo');
    expect(driver.calls.at(-1)).toBe('impact:light');
  });

  it('unknown names return false and call nothing', () => {
    const { driver, player } = setup();
    expect(player.play('nope' as HapticName)).toBe(false);
    expect(driver.calls).toEqual([]);
  });

  it('rate limits the same haptic using the injected clock; different haptics are independent', () => {
    const { driver, player, advance } = setup();
    expect(player.play('tick')).toBe(true);
    expect(player.play('tick')).toBe(false);
    advance(player.minGap - 1);
    expect(player.play('tick')).toBe(false);
    expect(player.play('tap')).toBe(true); // other name unaffected
    advance(1);
    expect(player.play('tick')).toBe(true); // exactly minGap later
    expect(driver.calls).toEqual(['selection', 'impact:light', 'selection']);
    // a suppressed call does not extend the window
    advance(10);
    player.play('tick');
    advance(player.minGap - 10);
    expect(player.play('tick')).toBe(true);
  });

  it('a fast swipe of 100 ticks over 100ms triggers only a few pulses', () => {
    const { driver, player, advance } = setup();
    for (let i = 0; i < 100; i++) {
      player.play('tick');
      advance(1);
    }
    expect(driver.calls.length).toBeLessThanOrEqual(Math.ceil(100 / player.minGap));
    expect(driver.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('minGap is configurable; 0 disables limiting', () => {
    const { driver, player } = setup();
    player.minGap = 0;
    for (let i = 0; i < 5; i++) expect(player.play('tap')).toBe(true);
    expect(driver.calls).toHaveLength(5);
  });

  it("'soft' downgrades impacts one step and success/complete to a light impact", () => {
    const { driver, player, advance } = setup('soft');
    player.play('drop'); // medium -> light
    expect(driver.calls.at(-1)).toBe('impact:light');
    advance(100);
    player.play('tap'); // light stays light
    expect(driver.calls.at(-1)).toBe('impact:light');
    advance(100);
    player.play('complete');
    expect(driver.calls.at(-1)).toBe('impact:light');
    player.play('success');
    expect(driver.calls.at(-1)).toBe('impact:light');
    expect(driver.calls.some((c) => c.startsWith('notify'))).toBe(false);
    player.play('select');
    expect(driver.calls.at(-1)).toBe('selection');
  });

  it('switching strength at runtime takes effect immediately', () => {
    const { driver, player, advance } = setup();
    player.play('drop');
    advance(100);
    player.strength = 'off';
    expect(player.play('drop')).toBe(false);
    player.strength = 'soft';
    expect(player.play('drop')).toBe(true);
    expect(driver.calls).toEqual(['impact:medium', 'impact:light']);
  });

  it('pattern haptics fire their pulses with delays (normal and soft)', () => {
    vi.useFakeTimers();
    try {
      const { driver, player } = setup();
      player.play('pour'); // pulses [0, 60, 120], light
      expect(driver.calls).toEqual(['impact:light']);
      vi.advanceTimersByTime(59);
      expect(driver.calls).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(driver.calls).toHaveLength(2);
      vi.advanceTimersByTime(60);
      expect(driver.calls).toHaveLength(3);

      const s = setup('soft');
      s.player.play('merge'); // medium -> light under soft
      vi.advanceTimersByTime(100);
      expect(s.driver.calls).toEqual(['impact:light', 'impact:light']);
      const n = setup();
      n.player.play('merge');
      vi.advanceTimersByTime(100);
      expect(n.driver.calls).toEqual(['impact:medium', 'impact:medium']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a driver that rejects never produces an unhandled rejection or throws', async () => {
    const driver = new NoopHaptics();
    driver.impact = () => Promise.reject(new Error('native'));
    driver.selection = () => Promise.reject(new Error('native'));
    driver.notify = () => Promise.reject(new Error('native'));
    const player = new HapticsPlayer(driver, () => 0);
    player.minGap = 0;
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    for (const name of Object.keys(HAPTICS) as HapticName[]) expect(() => player.play(name)).not.toThrow();
    await new Promise((r) => setTimeout(r, 200));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('every defined haptic has a valid spec', () => {
    for (const [name, spec] of Object.entries(HAPTICS)) {
      expect(spec.web.length, name).toBeGreaterThan(0);
      expect(spec.web.every((n) => n > 0)).toBe(true);
      if (spec.kind === 'pattern') expect(spec.pulses?.[0]).toBe(0);
    }
  });
});
