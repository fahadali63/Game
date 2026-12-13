export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export const clamp01 = (v: number): number => clamp(v, 0, 1);

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Structured clone for plain JSON data (the only kind the engine stores). */
export function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

let idCounter = 0;
/** Short unique-enough id for local objects (stones, strokes, saves). */
export function makeId(prefix = 'id', now = Date.now()): string {
  idCounter = (idCounter + 1) % 1_679_616;
  return `${prefix}_${now.toString(36)}${idCounter.toString(36).padStart(4, '0')}`;
}

/** Simple non-cryptographic checksum (FNV-1a) used to detect corrupted saves. */
export function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
