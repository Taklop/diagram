import type { Corner, Corners, End, Id, Node, ShapeKind, Side, Store, Style, TextSize } from './model';
import { CORNERS, TEXT_SIZES, isShape } from './model';
import {
  type Box,
  type Font,
  MONO,
  SANS,
  arrowHead,
  arrowPoints,
  fontOf,
  labelTop,
  labelWidth,
  nodeBox,
  foldPath,
  headOf,
  outlinePath,
  polylineMid,
  unionBox,
} from './geometry';
import { INK, type Theme, themeColor } from './theme';

const KEY = 'diagram:v1';
const KINDS = new Set<string>(['rect', 'ellipse', 'person', 'cylinder', 'document', 'window', 'text']);

export type Wrap = (text: string, font: string, maxW: number) => string[];

// ---- JSON -----------------------------------------------------------------

export function serialize(store: Store): string {
  return JSON.stringify({ app: 'diagram', version: 1, nodes: [...store.values()] });
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);

function style(v: unknown, d: Style): Style {
  const s = (v ?? {}) as Record<string, unknown>;
  return {
    fill: str(s.fill, d.fill),
    stroke: str(s.stroke, d.stroke),
    dash: s.dash === true || undefined,
    hollow: s.hollow === true || undefined,
    corners: corners(s.corners),
    size: textSize(s.size),
    bold: s.bold === true || undefined,
    mono: s.mono === true || undefined,
  };
}

/** A size level; files from before levels existed store pixels. */
function textSize(v: unknown): TextSize | undefined {
  if (TEXT_SIZES.includes(v as TextSize)) return v as TextSize;
  if (!num(v) || v <= 0) return undefined;
  return v <= 12 ? 's' : v <= 16 ? 'm' : v <= 20 ? 'l' : 'xl';
}

const SIDES = new Set<unknown>(['left', 'right', 'top', 'bottom']);

function corners(v: unknown): Corners | undefined {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((c) => CORNERS.includes(c as Corner))) return undefined;
  return v as unknown as Corners;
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
        route: raw.route === 'elbow' || raw.route === 'loop' ? raw.route : 'straight',
        side: SIDES.has(raw.side) ? (raw.side as Side) : undefined,
        bends: Array.isArray(raw.bends) && raw.bends.length && raw.bends.every((p) => num(p?.x) && num(p?.y)) ? raw.bends.map((p) => ({ x: p.x, y: p.y })) : undefined,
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

// ---- diagram files ----------------------------------------------------------

/** A file on disk. `handle` is null where the browser can't write files back (Firefox, Safari). */
export interface DiagramFile {
  name: string;
  handle: FileSystemFileHandle | null;
}

/** What a saved file holds, for the save dialog's file type and the name's extension. */
export interface FileKind {
  description: string;
  mime: string;
  ext: string;
}
export const JSON_FILE: FileKind = { description: 'Diagram', mime: 'application/json', ext: '.json' };
export const SVG_FILE: FileKind = { description: 'SVG image', mime: 'image/svg+xml', ext: '.svg' };
export const PNG_FILE: FileKind = { description: 'PNG image', mime: 'image/png', ext: '.png' };

// File System Access API: Chromium only, and not in TypeScript's DOM types yet.
type Pickers = {
  showSaveFilePicker?: (o: object) => Promise<FileSystemFileHandle>;
  showOpenFilePicker?: (o: object) => Promise<FileSystemFileHandle[]>;
};
const pickers = () => (typeof window === 'undefined' ? {} : (window as unknown as Pickers));
const typesOf = (k: FileKind) => [{ description: k.description, accept: { [k.mime]: [k.ext] } }];
const cancelled = (e: unknown) => (e as Error).name === 'AbortError';

/** `name` ending in the kind's extension. */
export const withExt = (name: string, k: FileKind) => (name.toLowerCase().endsWith(k.ext) ? name : name + k.ext);

/** Write to the file, or download it under the file's name when it can't be written to. */
export async function writeFile(file: DiagramFile, data: Blob | string, kind: FileKind): Promise<void> {
  if (!file.handle) return download(data, file.name, kind.mime);
  const w = await file.handle.createWritable();
  await w.write(data);
  await w.close();
}

/**
 * Ask where to save (a name, and a folder where the browser allows); null when cancelled.
 * Call it straight from the click, before any slow work, so the browser still lets the dialog open.
 */
export async function pickSaveFile(suggested: string, kind: FileKind): Promise<DiagramFile | null> {
  const { showSaveFilePicker } = pickers();
  if (showSaveFilePicker) {
    try {
      const handle = await showSaveFilePicker({ suggestedName: withExt(suggested, kind), types: typesOf(kind) });
      return { name: handle.name, handle };
    } catch (e) {
      if (cancelled(e)) return null;
      throw e;
    }
  }
  const name = prompt(`Save ${kind.description.toLowerCase()} as`, withExt(suggested, kind))?.trim();
  return name ? { name: withExt(name, kind), handle: null } : null;
}

/** Pick a diagram file to open; null when cancelled. */
export async function openFile(): Promise<{ file: DiagramFile; text: string } | null> {
  const { showOpenFilePicker } = pickers();
  if (showOpenFilePicker) {
    try {
      const [handle] = await showOpenFilePicker({ types: typesOf(JSON_FILE) });
      return { file: { name: handle.name, handle }, text: await (await handle.getFile()).text() };
    } catch (e) {
      if (cancelled(e)) return null;
      throw e;
    }
  }
  const f = await pickFile('.json,application/json');
  return f && { file: { name: f.name, handle: null }, text: await f.text() };
}

// ---- SVG ------------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const r1 = (v: number) => Math.round(v * 10) / 10;
const fontAttrs = (f: Font) =>
  `font-weight="${f.weight}" font-size="${f.size}"` + (f.family === MONO ? ` font-family="${esc(MONO)}"` : '');

/** Bounds of what's drawn (everything, or only the items in `only`), including the label under a person. */
export function docBox(store: Store, only?: ReadonlySet<Id>): Box | null {
  let box: Box | null = null;
  for (const id of drawList(store, only)) {
    const b = nodeBox(store, id);
    const n = store.get(id);
    if (b && n?.type === 'person') b.maxY += 30;
    box = unionBox(box, b);
  }
  return box;
}

/** Draw order of everything, or of the items in `only`. */
export function drawList(store: Store, only?: ReadonlySet<Id>): readonly Id[] {
  const list = store.drawOrder().list;
  return only ? list.filter((id) => only.has(id)) : list;
}

/** The document (or only the items in `only`) as SVG, in the colours of the given theme. */
export function toSVG(store: Store, wrap: Wrap, theme: Theme = 'light', only?: ReadonlySet<Id>): string | null {
  const ink = INK[theme];
  const color = (c: string) => esc(themeColor(c, theme));
  const box = docBox(store, only);
  if (!box) return null;
  const pad = 24;
  const x0 = box.minX - pad, y0 = box.minY - pad;
  const w = r1(box.maxX - box.minX + pad * 2), h = r1(box.maxY - box.minY + pad * 2);
  const out: string[] = [];

  for (const id of drawList(store, only)) {
    const n = store.get(id)!;
    if (n.type === 'arrow') {
      const pts = arrowPoints(store, n);
      const d = 'M' + pts.map((p) => `${r1(p.x)} ${r1(p.y)}`).join('L');
      const dash = n.style.dash ? ' stroke-dasharray="6 4"' : '';
      out.push(`<path d="${d}" fill="none" stroke="${color(n.style.stroke)}" stroke-width="1.5" stroke-linejoin="round"${dash}/>`);
      const [t, l, r] = arrowHead(pts);
      out.push(`<path d="M${r1(t.x)} ${r1(t.y)}L${r1(l.x)} ${r1(l.y)}L${r1(r.x)} ${r1(r.y)}Z" fill="${color(n.style.stroke)}"/>`);
      if (n.label) {
        const m = polylineMid(pts);
        out.push(`<text x="${r1(m.x)}" y="${r1(m.y)}" text-anchor="middle" dominant-baseline="central" ${fontAttrs(fontOf(n))} fill="${ink.label}" stroke="${ink.paper}" stroke-width="4" paint-order="stroke">${esc(n.label)}</text>`);
      }
    } else if (isShape(n)) {
      if (n.type !== 'text') {
        const dash = n.style.dash ? ' stroke-dasharray="6 4"' : '';
        const fill = n.style.hollow ? 'none' : color(n.style.fill);
        out.push(`<path transform="translate(${r1(n.x)} ${r1(n.y)})" d="${outlinePath(n.type, n.w, n.h, n.style.corners, headOf(n))}" fill="${fill}" stroke="${color(n.style.stroke)}" stroke-width="1.5"${dash}/>`);
        if (n.type === 'document') out.push(`<path transform="translate(${r1(n.x)} ${r1(n.y)})" d="${foldPath(n.w, n.h)}" fill="${color(n.style.stroke)}" fill-opacity="0.15"/>`);
      }
      if (n.label) {
        const isText = n.type === 'text';
        const font = fontOf(n);
        const lh = font.lh;
        const lines = wrap(n.label, font.css, labelWidth(n));
        const top = n.y + labelTop(n, lines.length);
        const x = isText ? n.x : n.x + n.w / 2;
        const anchor = isText ? 'start' : 'middle';
        const fill = isText ? color(n.style.stroke) : ink.label;
        const spans = lines
          .map((l, i) => `<tspan x="${r1(x)}" y="${r1(top + i * lh + lh / 2)}">${esc(l)}</tspan>`)
          .join('');
        out.push(`<text text-anchor="${anchor}" dominant-baseline="central" ${fontAttrs(font)} fill="${fill}">${spans}</text>`);
      }
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${r1(x0)} ${r1(y0)} ${w} ${h}" font-family="${esc(SANS)}">` +
    `<rect x="${r1(x0)}" y="${r1(y0)}" width="${w}" height="${h}" fill="${ink.paper}"/>` +
    out.join('') +
    `</svg>`
  );
}
