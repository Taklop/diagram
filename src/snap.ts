import type { Box } from './geometry';
import type { Point } from './model';

export const gridSnap = (v: number, g: number): number => Math.round(v / g) * g;

export interface Guide {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

const xs = (b: Box) => [b.minX, (b.minX + b.maxX) / 2, b.maxX];
const ys = (b: Box) => [b.minY, (b.minY + b.maxY) / 2, b.maxY];

function nearest(mine: number[], others: Box[], lines: (b: Box) => number[], tol: number): number | null {
  let best: number | null = null;
  for (const o of others) {
    for (const l of lines(o)) {
      for (const m of mine) {
        const d = l - m;
        if (Math.abs(d) <= tol && (best === null || Math.abs(d) < Math.abs(best))) best = d;
      }
    }
  }
  return best;
}

/** Smallest correction that lines an edge or centre of `b` up with another box, per axis. */
export function smartSnap(b: Box, others: Box[], tol: number): { dx: number | null; dy: number | null } {
  return { dx: nearest(xs(b), others, xs, tol), dy: nearest(ys(b), others, ys, tol) };
}

/** Guide lines for every edge/centre of `b` that exactly matches another box. */
export function guidesFor(b: Box, others: Box[], eps = 0.5): Guide[] {
  const found = new Map<string, Guide>();
  const add = (axis: 'x' | 'y', at: number, from: number, to: number) => {
    const key = axis + Math.round(at * 2);
    const g = found.get(key);
    if (g) {
      g.from = Math.min(g.from, from);
      g.to = Math.max(g.to, to);
    } else found.set(key, { axis, at, from, to });
  };
  for (const o of others) {
    for (const m of xs(b)) for (const l of xs(o)) {
      if (Math.abs(l - m) <= eps) add('x', l, Math.min(b.minY, o.minY), Math.max(b.maxY, o.maxY));
    }
    for (const m of ys(b)) for (const l of ys(o)) {
      if (Math.abs(l - m) <= eps) add('y', l, Math.min(b.minX, o.minX), Math.max(b.maxX, o.maxX));
    }
  }
  return [...found.values()];
}

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'middle' | 'bottom';

/** How far to move each box so they all line up. */
export function alignDeltas(boxes: Box[], mode: AlignMode): Point[] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return boxes.map((b) => {
    switch (mode) {
      case 'left': return { x: minX - b.minX, y: 0 };
      case 'right': return { x: maxX - b.maxX, y: 0 };
      case 'centerX': return { x: cx - (b.minX + b.maxX) / 2, y: 0 };
      case 'top': return { x: 0, y: minY - b.minY };
      case 'bottom': return { x: 0, y: maxY - b.maxY };
      case 'middle': return { x: 0, y: cy - (b.minY + b.maxY) / 2 };
    }
  });
}

/** How far to move each box so the gaps between them are equal. */
export function distributeDeltas(boxes: Box[], axis: 'x' | 'y'): Point[] {
  const out: Point[] = boxes.map(() => ({ x: 0, y: 0 }));
  const n = boxes.length;
  if (n < 3) return out;
  const lo = (b: Box) => (axis === 'x' ? b.minX : b.minY);
  const hi = (b: Box) => (axis === 'x' ? b.maxX : b.maxY);
  const idx = boxes.map((_, i) => i).sort((a, b) => lo(boxes[a]) + hi(boxes[a]) - (lo(boxes[b]) + hi(boxes[b])));
  const start = lo(boxes[idx[0]]);
  const end = Math.max(...idx.map((i) => hi(boxes[i])));
  const total = idx.reduce((s, i) => s + hi(boxes[i]) - lo(boxes[i]), 0);
  const gap = (end - start - total) / (n - 1);
  let pos = start;
  for (const i of idx) {
    const d = pos - lo(boxes[i]);
    out[i] = axis === 'x' ? { x: d, y: 0 } : { x: 0, y: d };
    pos += hi(boxes[i]) - lo(boxes[i]) + gap;
  }
  return out;
}
