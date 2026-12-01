import type { ArrowNode, Corner, Corners, End, Id, Point, ShapeKind, ShapeNode, Side, Store, Style, TextSize, Weight } from './model';
import { MEDIUM_CORNERS, isBound, isShape } from './model';

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const SANS = 'Roboto, system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = '"Roboto Mono", ui-monospace, Menlo, Consolas, monospace';

export const SIZE_PX: Record<TextSize, number> = { s: 11, m: 17, l: 23, xl: 29 };

export const CORNER_PX: Record<Corner, number> = { none: 0, s: 4, m: 8, l: 20 };

export interface Font {
  /** canvas `font` string */
  css: string;
  size: number;
  weight: number;
  family: string;
  /** line height */
  lh: number;
}

const fontCache = new Map<string, Font>();
/** Styles are replaced, never mutated, so the font can hang off the style object. */
const byStyle = new WeakMap<Style, { arrow: boolean; font: Font }>();

/** Text size of an item: its own, or small for arrow labels and medium for everything else. */
export const textSizeOf = (n: { type: string; style: Style }): TextSize => n.style.size ?? (n.type === 'arrow' ? 's' : 'm');

/** The font an item's text is drawn in. */
export function fontOf(n: { type: string; style: Style }): Font {
  const arrow = n.type === 'arrow';
  const hit = byStyle.get(n.style);
  if (hit?.arrow === arrow) return hit.font;
  const level = textSizeOf(n);
  const { bold, mono } = n.style;
  const key = `${level}|${bold}|${mono}`;
  let f = fontCache.get(key);
  if (!f) {
    const size = SIZE_PX[level];
    const weight = bold ? 700 : 400;
    const family = mono ? MONO : SANS;
    f = { css: `${weight} ${size}px ${family}`, size, weight, family, lh: Math.round(size * 1.3) };
    fontCache.set(key, f);
  }
  byStyle.set(n.style, { arrow, font: f });
  return f;
}

/** Gap between an arrow end and the shape it points at. */
const GAP = 4;

// ---- boxes ----------------------------------------------------------------

export function shapeBox(s: ShapeNode): Box {
  return { minX: s.x, minY: s.y, maxX: s.x + s.w, maxY: s.y + s.h };
}

export function unionBox(a: Box | null, b: Box | null): Box | null {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

export function boxOfPoints(pts: Point[], pad = 0): Box {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function boxContains(outer: Box, inner: Box): boolean {
  return inner.minX >= outer.minX && inner.minY >= outer.minY && inner.maxX <= outer.maxX && inner.maxY <= outer.maxY;
}

export function offsetBox(b: Box, dx: number, dy: number): Box {
  return { minX: b.minX + dx, minY: b.minY + dy, maxX: b.maxX + dx, maxY: b.maxY + dy };
}

export function normBox(a: Point, b: Point): Box {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

/** Bounds of any item: shape, arrow, or group (union of its children). */
export function nodeBox(store: Store, id: Id): Box | null {
  const n = store.get(id);
  if (!n) return null;
  if (n.type === 'arrow') return boxOfPoints(arrowPoints(store, n));
  if (n.type === 'group') {
    let b: Box | null = null;
    for (const c of store.childIds(n.id)) b = unionBox(b, nodeBox(store, c));
    return b;
  }
  return shapeBox(n);
}

// ---- shape outlines --------------------------------------------------------

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * SVG path data for a shape in local coordinates (0,0 → w,h). The canvas
 * renderer feeds this to Path2D and SVG export writes it out as-is, so both
 * draw exactly the same outline.
 */
export function outlinePath(kind: ShapeKind, w: number, h: number, corners?: Corners, head = 0): string {
  switch (kind) {
    case 'rect': {
      const max = Math.min(w, h) / 2;
      const [a, b, c, d] = (corners ?? MEDIUM_CORNERS).map((k) => r2(Math.min(CORNER_PX[k], max)));
      const arc = (r: number, x: number, y: number) => (r ? `A${r} ${r} 0 0 1 ${x} ${y}` : '');
      return `M${a} 0H${r2(w - b)}${arc(b, w, b)}V${r2(h - c)}${arc(c, r2(w - c), h)}H${d}${arc(d, 0, r2(h - d))}V${a}${arc(a, a, 0)}Z`;
    }
    case 'ellipse': {
      const rx = r2(w / 2), ry = r2(h / 2);
      return `M0 ${ry}A${rx} ${ry} 0 1 0 ${w} ${ry}A${rx} ${ry} 0 1 0 0 ${ry}Z`;
    }
    case 'cylinder': {
      const rx = r2(w / 2), ry = r2(Math.min(h * 0.15, 14));
      // body (sides + bottom curve), then the full top ellipse
      return `M0 ${ry}V${r2(h - ry)}A${rx} ${ry} 0 0 0 ${w} ${r2(h - ry)}V${ry}M0 ${ry}A${rx} ${ry} 0 1 0 ${w} ${ry}A${rx} ${ry} 0 1 0 0 ${ry}Z`;
    }
    case 'person': {
      const r = r2(Math.min(w * 0.22, h * 0.17));
      const cx = r2(w / 2), cy = r2(r + 1);
      const y0 = r2(cy + r + 4);
      const k = r2(y0 + (h - y0) * 0.4);
      return (
        `M${r2(cx - r)} ${cy}A${r} ${r} 0 1 0 ${r2(cx + r)} ${cy}A${r} ${r} 0 1 0 ${r2(cx - r)} ${cy}Z` +
        `M0 ${h}C0 ${k} ${r2(w * 0.25)} ${y0} ${cx} ${y0}C${r2(w * 0.75)} ${y0} ${w} ${k} ${w} ${h}Z`
      );
    }
    case 'document': {
      // page with the top-right corner folded over
      const f = foldOf(w, h);
      return `M0 0H${r2(w - f)}L${w} ${f}V${h}H0Z` + `M${r2(w - f)} 0V${f}H${w}`;
    }
    case 'window': {
      // rounded box with a title bar line `head` down from the top
      const t = r2(Math.min(8, w / 2, h / 2)), b = r2(Math.min(3, w / 2, h / 2));
      return (
        `M${t} 0H${r2(w - t)}A${t} ${t} 0 0 1 ${w} ${t}V${r2(h - b)}A${b} ${b} 0 0 1 ${r2(w - b)} ${h}` +
        `H${b}A${b} ${b} 0 0 1 0 ${r2(h - b)}V${t}A${t} ${t} 0 0 1 ${t} 0Z` +
        `M0 ${head}H${w}`
      );
    }
    case 'text':
      return '';
  }
}

/**
 * Size of a document's folded corner: grows with the page, but slower (with size^0.6),
 * so big pages don't get a huge fold. 28px on the default 80×100 page.
 */
const foldOf = (w: number, h: number) => {
  const m = Math.min(w, h);
  return r2(Math.min(2 * m ** 0.6, m * 0.4));
};

/** The folded-over flap of a document, shaded so it reads as a page. */
export function foldPath(w: number, h: number): string {
  const f = foldOf(w, h);
  return `M${r2(w - f)} 0V${f}H${w}Z`;
}

/** Height of a window's title bar: one line of its label with some room, at most half the window. */
export function headOf(s: ShapeNode): number {
  return r2(Math.min(fontOf(s).lh + 10, s.h / 2));
}

// ---- labels ---------------------------------------------------------------

/** Max line width for a label; text items never wrap. */
export function labelWidth(s: ShapeNode): number {
  if (s.type === 'text') return Infinity;
  if (s.type === 'person') return Math.max(s.w, 140);
  return Math.max(s.w - 12, 8);
}

/** Local y of the top of the first label line. */
export function labelTop(s: ShapeNode, lines: number): number {
  if (s.type === 'text') return 0;
  if (s.type === 'person') return s.h + 6;
  // window titles sit in the title bar
  if (s.type === 'window') return Math.max((headOf(s) - lines * fontOf(s).lh) / 2, 5);
  return (s.h - lines * fontOf(s).lh) / 2;
}

// ---- hit testing ----------------------------------------------------------

/** Hollow shapes are only hit near their outline, so things inside them stay clickable. */
export function hitShape(s: ShapeNode, p: Point, tol: number): boolean {
  const hollow = s.style.hollow && s.type !== 'text';
  if (s.type === 'ellipse') {
    const dx = p.x - (s.x + s.w / 2), dy = p.y - (s.y + s.h / 2);
    const inside = (rx: number, ry: number) => rx > 0 && ry > 0 && (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
    const outer = inside(s.w / 2 + tol, s.h / 2 + tol);
    return hollow ? outer && !inside(s.w / 2 - tol, s.h / 2 - tol) : outer;
  }
  const outer = p.x >= s.x - tol && p.x <= s.x + s.w + tol && p.y >= s.y - tol && p.y <= s.y + s.h + tol;
  if (!hollow) return outer;
  return outer && !(p.x > s.x + tol && p.x < s.x + s.w - tol && p.y > s.y + tol && p.y < s.y + s.h - tol);
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function hitPolyline(pts: Point[], p: Point, tol: number): boolean {
  for (let i = 1; i < pts.length; i++) if (distToSegment(p, pts[i - 1], pts[i]) <= tol) return true;
  return false;
}

export function polylineMid(pts: Point[]): Point {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  let half = total / 2;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len >= half && len > 0) {
      const t = half / len;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    half -= len;
  }
  return pts[0];
}

// ---- resize handles -------------------------------------------------------

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function handlePoint(b: Box, h: Handle): Point {
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const x = h.includes('w') ? b.minX : h.includes('e') ? b.maxX : cx;
  const y = h.includes('n') ? b.minY : h.includes('s') ? b.maxY : cy;
  return { x, y };
}

/** `keepRatio`: scale evenly, anchored at the opposite corner or edge, so the aspect ratio stays the same. */
export function resizeBox(b: Box, h: Handle, p: Point, min = 10, keepRatio = false): Box {
  const r = { ...b };
  if (h.includes('w')) r.minX = Math.min(p.x, b.maxX - min);
  if (h.includes('e')) r.maxX = Math.max(p.x, b.minX + min);
  if (h.includes('n')) r.minY = Math.min(p.y, b.maxY - min);
  if (h.includes('s')) r.maxY = Math.max(p.y, b.minY + min);
  if (!keepRatio) return r;
  const w = b.maxX - b.minX, ht = b.maxY - b.minY;
  const sx = (r.maxX - r.minX) / w, sy = (r.maxY - r.minY) / ht;
  const horiz = h.includes('e') || h.includes('w'), vert = h.includes('n') || h.includes('s');
  // corners follow whichever side was dragged further; edges follow their own axis
  const s = Math.max(horiz && vert ? Math.max(sx, sy) : horiz ? sx : sy, min / Math.min(w, ht));
  const nw = w * s, nh = ht * s;
  const minX = h.includes('w') ? b.maxX - nw : h.includes('e') ? b.minX : (b.minX + b.maxX - nw) / 2;
  const minY = h.includes('n') ? b.maxY - nh : h.includes('s') ? b.minY : (b.minY + b.maxY - nh) / 2;
  return { minX, minY, maxX: minX + nw, maxY: minY + nh };
}

// ---- arrows ---------------------------------------------------------------

interface Resolved {
  p: Point;
  shape: ShapeNode | null;
}

export function resolveEnd(store: Store, e: End): Resolved {
  if (isBound(e)) {
    const n = store.get(e.nodeId);
    if (isShape(n)) return { p: { x: n.x + n.w / 2, y: n.y + n.h / 2 }, shape: n };
    return { p: { x: 0, y: 0 }, shape: null };
  }
  return { p: e, shape: null };
}

/** Where a line from the shape's centre towards `to` leaves its outline. */
function clip(s: ShapeNode, to: Point): Point {
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const dx = to.x - cx, dy = to.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const hw = s.w / 2 + GAP, hh = s.h / 2 + GAP;
  let t: number;
  if (s.type === 'ellipse') t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: cx + dx * t, y: cy + dy * t };
}

function elbow(A: Resolved, B: Resolved): Point[] {
  const a = A.p, b = B.p;
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const sa = A.shape ? { x: dx >= 0 ? A.shape.x + A.shape.w + GAP : A.shape.x - GAP, y: a.y } : a;
    const sb = B.shape ? { x: dx >= 0 ? B.shape.x - GAP : B.shape.x + B.shape.w + GAP, y: b.y } : b;
    if (Math.abs(sa.y - sb.y) < 0.5) return [sa, sb];
    const mx = (sa.x + sb.x) / 2;
    return [sa, { x: mx, y: sa.y }, { x: mx, y: sb.y }, sb];
  }
  const sa = A.shape ? { x: a.x, y: dy >= 0 ? A.shape.y + A.shape.h + GAP : A.shape.y - GAP } : a;
  const sb = B.shape ? { x: b.x, y: dy >= 0 ? B.shape.y - GAP : B.shape.y + B.shape.h + GAP } : b;
  if (Math.abs(sa.x - sb.x) < 0.5) return [sa, sb];
  const my = (sa.y + sb.y) / 2;
  return [sa, { x: sa.x, y: my }, { x: sb.x, y: my }, sb];
}

/** How far a loop runs beyond the outermost end. */
const LOOP = 24;

function loop(A: Resolved, B: Resolved, side: Side): Point[] {
  const out = ({ p, shape: s }: Resolved): Point => {
    if (!s) return p;
    if (side === 'left') return { x: s.x - GAP, y: p.y };
    if (side === 'right') return { x: s.x + s.w + GAP, y: p.y };
    if (side === 'top') return { x: p.x, y: s.y - GAP };
    return { x: p.x, y: s.y + s.h + GAP };
  };
  const sa = out(A), sb = out(B);
  if (side === 'left' || side === 'right') {
    const x = side === 'left' ? Math.min(sa.x, sb.x) - LOOP : Math.max(sa.x, sb.x) + LOOP;
    return [sa, { x, y: sa.y }, { x, y: sb.y }, sb];
  }
  const y = side === 'top' ? Math.min(sa.y, sb.y) - LOOP : Math.max(sa.y, sb.y) + LOOP;
  return [sa, { x: sa.x, y }, { x: sb.x, y }, sb];
}

type Dir = 'h' | 'v';

const within = (v: number, lo: number, len: number) => v >= lo && v <= lo + len;

/** Which way an end naturally heads for `t`: straight out of a shape's side if it can. */
function headFor({ p, shape: s }: Resolved, t: Point): Dir {
  if (s && within(t.y, s.y, s.h)) return 'h';
  if (s && within(t.x, s.x, s.w)) return 'v';
  return Math.abs(t.x - p.x) >= Math.abs(t.y - p.y) ? 'h' : 'v';
}

/**
 * Right-angled lead from an end to `t`: the end's point (on the shape's outline when attached),
 * plus a corner when it can't line up with `t` directly. Off a shape it arrives at `t` along `d`.
 */
function lead({ p, shape: s }: Resolved, t: Point, d: Dir): Point[] {
  if (!s) {
    // a loose end turns so the long stretch is the one at the end, pointing its arrowhead the right way
    if (Math.abs(p.x - t.x) < 0.5 || Math.abs(p.y - t.y) < 0.5) return [p];
    return [p, Math.abs(p.y - t.y) >= Math.abs(p.x - t.x) ? { x: p.x, y: t.y } : { x: t.x, y: p.y }];
  }
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const sideX = t.x >= cx ? s.x + s.w + GAP : s.x - GAP;
  const sideY = t.y >= cy ? s.y + s.h + GAP : s.y - GAP;
  if (d === 'h') return within(t.y, s.y, s.h) ? [{ x: sideX, y: t.y }] : [{ x: cx, y: sideY }, { x: cx, y: t.y }];
  return within(t.x, s.x, s.w) ? [{ x: t.x, y: sideY }] : [{ x: sideX, y: cy }, { x: t.x, y: cy }];
}

/** A route through the user's own corners; the ends join them at right angles. */
function bent(A: Resolved, B: Resolved, bends: Point[]): Point[] {
  const first = bends[0], last = bends[bends.length - 1];
  const across = (a: Point, b: Point): Dir => (Math.abs(a.y - b.y) < 0.5 ? 'v' : 'h');
  const dA = bends.length > 1 ? across(first, bends[1]) : headFor(A, first);
  const dB = bends.length > 1 ? across(bends[bends.length - 2], last) : headFor(B, last);
  return [...lead(A, first, dA), ...bends, ...lead(B, last, dB).reverse()];
}

export function arrowPoints(store: Store, a: Pick<ArrowNode, 'start' | 'end' | 'route' | 'side' | 'bends'>): Point[] {
  const A = resolveEnd(store, a.start);
  const B = resolveEnd(store, a.end);
  if (a.route !== 'straight' && a.bends?.length) return bent(A, B, a.bends);
  if (a.route === 'elbow') return elbow(A, B);
  if (a.route === 'loop') return loop(A, B, a.side ?? 'left');
  return [A.shape ? clip(A.shape, B.p) : A.p, B.shape ? clip(B.shape, A.p) : B.p];
}

/**
 * Corners after sliding segment `i` of route `pts` across to `at` (a y for a level segment,
 * an x for an upright one). A route that is one straight segment gets a single corner, so it
 * can bend round to either end's side.
 */
export function slideSegment(pts: Point[], i: number, at: number): Point[] {
  const level = Math.abs(pts[i].y - pts[i + 1].y) < 0.5;
  const next = pts.map((q, j) => (j === i || j === i + 1 ? (level ? { x: q.x, y: at } : { x: at, y: q.y }) : q));
  if (pts.length === 2) return [{ x: (next[0].x + next[1].x) / 2, y: (next[0].y + next[1].y) / 2 }];
  return next.slice(1, -1);
}

/** Drop corners that sit on a straight run (or on top of each other). */
export function tidyBends(pts: Point[]): Point[] {
  const out: Point[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const straight = (Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5);
    if (!straight) out.push(b);
  }
  return out.slice(1);
}

/** Arrowhead triangle at the last point: [tip, left, right]. */
export function arrowHead(pts: Point[], size = 10): [Point, Point, Point] {
  const b = pts[pts.length - 1];
  const a = pts[pts.length - 2] ?? b;
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  return [
    b,
    { x: b.x - size * Math.cos(ang - 0.45), y: b.y - size * Math.sin(ang - 0.45) },
    { x: b.x - size * Math.cos(ang + 0.45), y: b.y - size * Math.sin(ang + 0.45) },
  ];
}

/** Line width and head size for each arrow weight. */
export const ARROW_WEIGHT: Record<Weight, { line: number; head: number }> = {
  s: { line: 1.5, head: 10 },
  m: { line: 2.5, head: 13 },
  l: { line: 4.5, head: 18 },
  xl: { line: 7.5, head: 26 },
};

/** The dash pattern for a dashed line `width` wide, so the gaps stay open on thick lines. */
export const dashFor = (width: number): [number, number] => [width * 4, width * 3];

/**
 * How to draw an arrow along its route `pts`: line width, head triangles, and the line itself,
 * pulled back into each head so a thick line's round end doesn't poke out past the tip.
 */
export function arrowParts(a: Pick<ArrowNode, 'heads' | 'style'>, pts: Point[]): { width: number; line: Point[]; heads: [Point, Point, Point][] } {
  const { line: width, head } = ARROW_WEIGHT[a.style.weight ?? 'm'];
  const at = a.heads ?? 'end';
  const line = pts.slice();
  const heads: [Point, Point, Point][] = [];
  const last = pts.length - 1;
  if (at !== 'start') {
    heads.push(arrowHead(pts, head));
    line[last] = pullBack(pts[last], pts[last - 1], head * 0.6);
  }
  if (at !== 'end') {
    heads.push(arrowHead([pts[1], pts[0]], head));
    line[0] = pullBack(pts[0], pts[1], head * 0.6);
  }
  return { width, line, heads };
}

/** `tip` moved `d` towards `from`, at most half way. */
function pullBack(tip: Point, from: Point, d: number): Point {
  const len = Math.hypot(from.x - tip.x, from.y - tip.y);
  const k = len ? Math.min(d, len / 2) / len : 0;
  return { x: tip.x + (from.x - tip.x) * k, y: tip.y + (from.y - tip.y) * k };
}
