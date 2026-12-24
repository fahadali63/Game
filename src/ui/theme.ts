/** Colour themes. "tide", the free default, wears the Sage Glass redesign. */
import themes from './themes.json';

type Tokens = Record<string, string>;

const SAGE: Record<'light' | 'dark', Tokens> = {
  light: {
    bg: '#c9d7cf', bgDeep: '#7f988d', bgGlow: '#eef4f0', glass: '#ffffff75', glassStrong: '#ffffffd6', glassSunken: '#1e3b3324',
    stroke: '#ffffffb3', strokeStrong: '#1e3b3340', accent: '#1e3b33', accentSoft: '#1e3b3324', onAccent: '#ffffff',
    textPrimary: '#102a24', textSecondary: '#2b443d', textTertiary: '#34504700', petal: '#a84a14', petalArt: '#d9692b',
    successSoft: '#1e5a3e1f', successText: '#1a5037', scrim: '#1424207a', sheet: '#eef4f0', well: '#122b26', focus: '#1e3b33',
  },
  dark: {
    bg: '#3b574e', bgDeep: '#142520', bgGlow: '#6f9184', glass: '#e6f0ea1a', glassStrong: '#e6f0ea2b', glassSunken: '#00000038',
    stroke: '#e6f0ea2e', strokeStrong: '#e6f0ea47', accent: '#dce8e1', accentSoft: '#dce8e129', onAccent: '#13241f',
    textPrimary: '#f0f5f2', textSecondary: '#c6d5ce', textTertiary: '#a9bcb3', petal: '#f2a66b', petalArt: '#f2a66b',
    successSoft: '#a6d7b529', successText: '#a6d7b5', scrim: '#050d0ba8', sheet: '#22372f', well: '#122b26', focus: '#dce8e1',
  },
};
SAGE.light.textTertiary = '#2f4a42';

export type ThemeId = 'tide' | keyof typeof themes;

export function tokensFor(id: string, mode: 'light' | 'dark'): Tokens {
  const t = (themes as Record<string, { light: Tokens; dark: Tokens }>)[id];
  if (!t) return SAGE[mode];
  const v = t[mode];
  return { ...v, petalArt: v.petal!, sheet: v.surfaceRaised!, well: t.dark.bg!, focus: v.focusRing!, glassStrong: v.glassStrong! } as Tokens;
}

export function resolveMode(scheme: string): 'light' | 'dark' {
  return scheme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : (scheme as 'light' | 'dark');
}

let last = '';
export function applyTheme(id: string, scheme: string, reducedMotion: boolean): void {
  const mode = resolveMode(scheme);
  const key = `${id}|${mode}|${reducedMotion}`;
  if (key === last) return;
  last = key;
  const root = document.documentElement;
  const t = tokensFor(id, mode);
  for (const [k, v] of Object.entries(t)) root.style.setProperty(`--${k}`, v);
  root.dataset.mode = mode;
  root.dataset.still = String(reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', mode === 'dark' ? t.bg! : t.bgGlow!);
}
export const isStill = (): boolean => document.documentElement.dataset.still === 'true';
