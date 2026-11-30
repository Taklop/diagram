export type Theme = 'light' | 'dark';

/** Colours the renderer and exports use for things that aren't item colours. */
export interface Ink {
  bg: string;
  dot: string;
  /** background of exported images */
  paper: string;
  label: string;
  accent: string;
  guide: string;
  handle: string;
  marquee: string;
  farLine: string;
  farOutline: string;
}

export const INK: Record<Theme, Ink> = {
  light: {
    bg: '#fafafa',
    dot: '#d4d4d8',
    paper: '#ffffff',
    label: '#18181b',
    accent: '#2563eb',
    guide: '#db2777',
    handle: '#ffffff',
    marquee: 'rgba(37, 99, 235, 0.08)',
    farLine: '#a1a1aa',
    farOutline: '#3f3f46',
  },
  dark: {
    bg: '#15171c',
    dot: '#2c2f36',
    paper: '#15171c',
    label: '#e4e4e7',
    accent: '#60a5fa',
    guide: '#f472b6',
    handle: '#15171c',
    marquee: 'rgba(96, 165, 250, 0.12)',
    farLine: '#52525b',
    farOutline: '#a1a1aa',
  },
};

const KEY = 'diagram:theme';

export function loadTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    if (t === 'light' || t === 'dark') return t;
  } catch {
    // storage blocked: fall through to the system setting
  }
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function saveTheme(t: Theme): void {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    // not worth bothering the user about
  }
}

const darkCache = new Map<string, string>();

/**
 * How an item colour looks in the given theme. Items store one set of colours;
 * the dark theme flips their lightness and keeps the hue, so a white box with
 * a black outline becomes a dark box with a light outline, and a pale green
 * fill becomes a deep green one. Anything that isn't #rrggbb passes through.
 */
export function themeColor(c: string, theme: Theme): string {
  if (theme === 'light') return c;
  let out = darkCache.get(c);
  if (out === undefined) {
    out = /^#[0-9a-f]{6}$/i.test(c) ? darken(c) : c;
    if (darkCache.size > 1000) darkCache.clear();
    darkCache.set(c, out);
  }
  return out;
}

function darken(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  // light colours → deep, dark colours → light; mid tones lean light so outlines stay visible
  const l2 = 0.1 + 0.85 * Math.pow(1 - l, 0.9);
  // deep colours look garish at full saturation
  const s2 = s * Math.min(0.75, 0.1 + 0.9 * l2);
  return hsl(h * 60, s2, l2);
}

function hsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return '#' + hex(r) + hex(g) + hex(b);
}
