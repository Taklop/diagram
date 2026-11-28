import type { End, Node, ShapeKind, Store, Style } from './model';
import { isShape } from './model';
import {
  type Box,
  FONT,
  LINE_H,
  arrowHead,
  arrowPoints,
  labelTop,
  labelWidth,
  nodeBox,
  outlinePath,
  polylineMid,
  unionBox,
} from './geometry';

const KEY = 'diagram:v1';
const KINDS = new Set<string>(['rect', 'ellipse', 'person', 'cylinder', 'text']);

export type Wrap = (text: string, font: string, maxW: number) => string[];

// ---- JSON -----------------------------------------------------------------

export function serialize(store: Store): string {
  return JSON.stringify({ app: 'diagram', version: 1, nodes: [...store.values()] });
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);

function style(v: unknown, d: Style): Style {
  const s = (v ?? {}) as Record<string, unknown>;
  return { fill: str(s.fill, d.fill), stroke: str(s.stroke, d.stroke), dash: s.dash === true || undefined };
}

function end(v: unknown): End | null {
  const e = v as Record<string, unknown> | null;
  if (e && typeof e.nodeId === 'string') return { nodeId: e.nodeId };
  if (e && num(e.x) && num(e.y)) return { x: e.x, y: e.y };
  return null;
}

/** Parse and validate a diagram file. Throws with a readable message. */
export function parseDoc(text: string): Node[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const d = data as { version?: unknown; nodes?: unknown };
  if (!d || d.version !== 1 || !Array.isArray(d.nodes)) throw new Error('This is not a diagram file.');

  const nodes: Node[] = [];
  for (const raw of d.nodes as Record<string, unknown>[]) {
    if (!raw || typeof raw.id !== 'string' || !num(raw.order)) throw new Error('The file has an invalid item.');
    const base = { id: raw.id, parentId: typeof raw.parentId === 'string' ? raw.parentId : null, order: raw.order };
    if (raw.type === 'group') {
      nodes.push({ ...base, type: 'group' });
    } else if (raw.type === 'arrow') {
      const s = end(raw.start), e = end(raw.end);
      if (!s || !e) throw new Error('The file has an arrow with missing ends.');
      nodes.push({
        ...base,
        type: 'arrow',
        start: s,
        end: e,
        route: raw.route === 'elbow' ? 'elbow' : 'straight',
        label: str(raw.label, ''),
        style: style(raw.style, { fill: 'none', stroke: '#3f3f46' }),
      });
    } else if (KINDS.has(raw.type as string)) {
      if (![raw.x, raw.y, raw.w, raw.h].every(num)) throw new Error('The file has a shape without a position or size.');
      nodes.push({
        ...base,
        type: raw.type as ShapeKind,
        x: raw.x as number,
        y: raw.y as number,
        w: raw.w as number,
        h: raw.h as number,
        label: str(raw.label, ''),
        style: style(raw.style, { fill: '#ffffff', stroke: '#18181b' }),
      });
    } else {
      throw new Error(`Unknown item type "${String(raw.type)}".`);
    }
  }

  // repair references to missing items
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return nodes.map((n) => {
    let m = n;
    if (m.parentId && byId.get(m.parentId)?.type !== 'group') m = { ...m, parentId: null };
    if (m.type === 'arrow') {
      const fix = (e: End): End => ('nodeId' in e && !isShape(byId.get(e.nodeId)) ? { x: 0, y: 0 } : e);
      m = { ...m, start: fix(m.start), end: fix(m.end) };
    }
    return m;
  });
}

// ---- browser storage & files --------------------------------------------

export function saveLocal(json: string): boolean {
  try {
    localStorage.setItem(KEY, json);
    return true;
  } catch {
    return false;
  }
}

export function loadLocal(): Node[] | null {
  try {
    const t = localStorage.getItem(KEY);
    return t ? parseDoc(t) : null;
  } catch {
    return null;
  }
}

export function download(data: Blob | string, name: string, type: string): void {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// ---- SVG ------------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const r1 = (v: number) => Math.round(v * 10) / 10;
const fontAttrs = (font: string) => {
  const [weight, size] = font.split(' ');
  return `font-weight="${weight}" font-size="${parseInt(size)}"`;
};

/** Bounds of everything, including the label under a person. */
export function docBox(store: Store): Box | null {
  let box: Box | null = null;
  for (const id of store.drawOrder().list) {
    const b = nodeBox(store, id);
    const n = store.get(id);
    if (b && n?.type === 'person') b.maxY += 30;
    box = unionBox(box, b);
  }
  return box;
}

export function toSVG(store: Store, wrap: Wrap): string | null {
  const box = docBox(store);
  if (!box) return null;
  const pad = 24;
  const x0 = box.minX - pad, y0 = box.minY - pad;
  const w = r1(box.maxX - box.minX + pad * 2), h = r1(box.maxY - box.minY + pad * 2);
  const out: string[] = [];

  for (const id of store.drawOrder().list) {
    const n = store.get(id)!;
    if (n.type === 'arrow') {
      const pts = arrowPoints(store, n);
      const d = 'M' + pts.map((p) => `${r1(p.x)} ${r1(p.y)}`).join('L');
      const dash = n.style.dash ? ' stroke-dasharray="6 4"' : '';
      out.push(`<path d="${d}" fill="none" stroke="${esc(n.style.stroke)}" stroke-width="1.5" stroke-linejoin="round"${dash}/>`);
      const [t, l, r] = arrowHead(pts);
      out.push(`<path d="M${r1(t.x)} ${r1(t.y)}L${r1(l.x)} ${r1(l.y)}L${r1(r.x)} ${r1(r.y)}Z" fill="${esc(n.style.stroke)}"/>`);
      if (n.label) {
        const m = polylineMid(pts);
        out.push(`<text x="${r1(m.x)}" y="${r1(m.y)}" text-anchor="middle" dominant-baseline="central" ${fontAttrs(FONT.arrow)} fill="#18181b" stroke="#ffffff" stroke-width="4" paint-order="stroke">${esc(n.label)}</text>`);
      }
    } else if (isShape(n)) {
      if (n.type !== 'text') {
        const dash = n.style.dash ? ' stroke-dasharray="6 4"' : '';
        out.push(`<path transform="translate(${r1(n.x)} ${r1(n.y)})" d="${outlinePath(n.type, n.w, n.h)}" fill="${esc(n.style.fill)}" stroke="${esc(n.style.stroke)}" stroke-width="1.5"${dash}/>`);
      }
      if (n.label) {
        const isText = n.type === 'text';
        const font = isText ? FONT.text : FONT.label;
        const lh = isText ? LINE_H.text : LINE_H.label;
        const lines = wrap(n.label, font, labelWidth(n));
        const top = n.y + labelTop(n, lines.length);
        const x = isText ? n.x : n.x + n.w / 2;
        const anchor = isText ? 'start' : 'middle';
        const fill = isText ? n.style.stroke : '#18181b';
        const spans = lines
          .map((l, i) => `<tspan x="${r1(x)}" y="${r1(top + i * lh + lh / 2)}">${esc(l)}</tspan>`)
          .join('');
        out.push(`<text text-anchor="${anchor}" dominant-baseline="central" ${fontAttrs(font)} fill="${esc(fill)}">${spans}</text>`);
      }
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${r1(x0)} ${r1(y0)} ${w} ${h}" font-family="Inter, system-ui, -apple-system, Segoe UI, sans-serif">` +
    `<rect x="${r1(x0)}" y="${r1(y0)}" width="${w}" height="${h}" fill="#ffffff"/>` +
    out.join('') +
    `</svg>`
  );
}
