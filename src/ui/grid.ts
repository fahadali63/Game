/**
 * Keyboard moves on a board of `w` by `h` cells. The first key only shows the
 * cursor, so nothing ever changes in a cell the player cannot see is chosen.
 * Returns null for keys the board does not use.
 */
export function gridKey(cursor: number | null, key: string, w: number, h: number): { cursor: number; act: boolean } | null {
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: w, ArrowUp: -w }[key];
  const act = key === 'Enter' || key === ' ';
  if (step === undefined && !act) return null;
  if (cursor === null) return { cursor: 0, act: false };
  if (step === undefined) return { cursor, act: true };
  const to = cursor + step;
  const inside = to >= 0 && to < w * h && (key === 'ArrowDown' || key === 'ArrowUp' || Math.floor(to / w) === Math.floor(cursor / w));
  return { cursor: inside ? to : cursor, act: false };
}
