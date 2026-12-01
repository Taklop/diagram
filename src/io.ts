import type { Corner, Corners, End, Heads, Id, Node, ShapeKind, Side, Store, Style, TextSize, Weight } from './model';
import { CORNERS, HEADS, TEXT_SIZES, WEIGHTS, isShape } from './model';
import {
  type Box,
  type Font,
  MONO,
  SANS,
  arrowParts,
  dashFor,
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
import { unzip } from './zip';

/** Before tabs: the one diagram. Moved into the first tab on the first visit after the update. */
const OLD_KEY = 'diagram:v1';
const TABS_KEY = 'diagram:tabs';
const docKey = (id: string) => `diagram:doc:${id}`;
const KINDS = new Set<string>(['rect', 'ellipse', 'person', 'cylinder', 'document', 'window', 'text']);

export type Wrap = (text: string, font: string, maxW: number) => string[];

// ---- JSON -----------------------------------------------------------------

export function serialize(store: Store): string {
  return serializeNodes([...store.values()]);
}

export function serializeNodes(nodes: readonly Node[]): string {
  return JSON.stringify({ app: 'diagram', version: 1, nodes });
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
    weight: s.weight === 'm' || !WEIGHTS.includes(s.weight as Weight) ? undefined : (s.weight as Weight),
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
        heads: raw.heads === 'end' || !HEADS.includes(raw.heads as Heads) ? undefined : (raw.heads as Heads),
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

/** The open tabs, in order, as remembered in the browser. `cam` is null for "fit everything when opened". */
export interface TabIndex {
  active: string;
  tabs: { id: string; name: string; cam: { x: number; y: number; z: number } | null }[];
}

const setItem = (k: string, v: string): boolean => {
  try {
    localStorage.setItem(k, v);
    return true;
  } catch {
    return false;
  }
};

export const saveTabs = (index: TabIndex): boolean => setItem(TABS_KEY, JSON.stringify(index));
export const saveDoc = (id: string, json: string): boolean => setItem(docKey(id), json);
export const removeDoc = (id: string): void => localStorage.removeItem(docKey(id));
export const loadDocText = (id: string): string | null => localStorage.getItem(docKey(id));

/** A tab's saved diagram; empty when there is none or it can't be read. */
export function loadDoc(id: string): Node[] {
  try {
    const t = loadDocText(id);
    return t ? parseDoc(t) : [];
  } catch {
    return [];
  }
}

export function loadTabs(): TabIndex | null {
  try {
    const t = localStorage.getItem(TABS_KEY);
    if (t) {
      const index = JSON.parse(t) as TabIndex;
      if (Array.isArray(index.tabs) && index.tabs.length) return index;
    }
    const old = localStorage.getItem(OLD_KEY);
    if (old === null) return null;
    const index: TabIndex = { active: 'tab-1', tabs: [{ id: 'tab-1', name: 'Untitled', cam: null }] };
    if (saveDoc('tab-1', old) && saveTabs(index)) localStorage.removeItem(OLD_KEY);
    return index;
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

function pickFiles(accept: string): Promise<File[]> {
  const { promise, resolve } = Promise.withResolvers<File[]>();
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.multiple = true;
  input.onchange = () => resolve([...(input.files ?? [])]);
  input.oncancel = () => resolve([]);
  input.click();
  return promise;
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
export const ZIP_FILE: FileKind = { description: 'Zip of diagrams', mime: 'application/zip', ext: '.zip' };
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

/** A diagram to open: its text, and the file to save changes back to (none for one taken out of a zip). */
export interface OpenedDoc {
  name: string;
  text: string;
  file: DiagramFile | null;
}

/** The diagrams in picked or dropped files: JSON files as they are, and every JSON file inside a zip. */
export async function readDocs(files: readonly { file: File; handle: FileSystemFileHandle | null }[]): Promise<OpenedDoc[]> {
  const out: OpenedDoc[] = [];
  for (const { file, handle } of files) {
    if (!/\.zip$/i.test(file.name)) {
      out.push({ name: file.name, text: await file.text(), file: { name: file.name, handle } });
      continue;
    }
    for (const e of await unzip(await file.arrayBuffer())) {
      if (!/\.json$/i.test(e.name) || e.name.startsWith('__MACOSX/')) continue;
      out.push({ name: e.name.split('/').pop()!, text: e.text, file: null });
    }
  }
  return out;
}

/** Pick diagram files (JSON, or zips of them) to open; empty when cancelled. */
export async function openFiles(): Promise<OpenedDoc[]> {
  const { showOpenFilePicker } = pickers();
  if (showOpenFilePicker) {
    try {
      const types = [{ description: 'Diagrams', accept: { [JSON_FILE.mime]: [JSON_FILE.ext], [ZIP_FILE.mime]: [ZIP_FILE.ext] } }];
      const handles = await showOpenFilePicker({ types, multiple: true });
      return readDocs(await Promise.all(handles.map(async (h) => ({ file: await h.getFile(), handle: h }))));
    } catch (e) {
      if (cancelled(e)) return [];
      throw e;
    }
  }
  const files = await pickFiles('.json,.zip,application/json,application/zip');
  return readDocs(files.map((file) => ({ file, handle: null })));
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
      const { width, line, heads } = arrowParts(n, pts);
      const d = 'M' + line.map((p) => `${r1(p.x)} ${r1(p.y)}`).join('L');
      const dash = n.style.dash ? ` stroke-dasharray="${dashFor(width).join(' ')}"` : '';
      out.push(`<path d="${d}" fill="none" stroke="${color(n.style.stroke)}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`);
      for (const [t, l, r] of heads) out.push(`<path d="M${r1(t.x)} ${r1(t.y)}L${r1(l.x)} ${r1(l.y)}L${r1(r.x)} ${r1(r.y)}Z" fill="${color(n.style.stroke)}"/>`);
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
