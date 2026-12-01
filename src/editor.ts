import {
  ARROW_STYLE,
  DEFAULT_SIZE,
  DEFAULT_STYLE,
  TEXT_STYLE,
  Store,
  isShape,
  TEXT_SIZES,
  HEADS,
  MEDIUM_CORNERS,
  type Corner,
  type Corners,
  type ArrowNode,
  type End,
  type Id,
  type History,
  type Node,
  type Point,
  type ShapeKind,
  type ShapeNode,
  type Route,
  type Side,
  type Style,
  type TextSize,
  type Heads,
  type Weight,
} from './model';
import { Spatial } from './spatial';
import {
  type Box,
  type Handle,
  textSizeOf,
  HANDLES,
  ARROW_WEIGHT,
  arrowPoints,
  fontOf,
  handlePoint,
  hitPolyline,
  hitShape,
  labelTop,
  labelWidth,
  nodeBox,
  polylineMid,
  unionBox,
} from './geometry';
import * as ops from './ops';
import { type AlignMode, type Guide, alignDeltas, distributeDeltas, gridSnap } from './snap';
import {
  type DiagramFile,
  JSON_FILE,
  type OpenedDoc,
  PNG_FILE,
  SVG_FILE,
  ZIP_FILE,
  docBox,
  loadDoc,
  loadDocText,
  loadTabs,
  openFiles,
  parseDoc,
  pickSaveFile,
  readDocs,
  removeDoc,
  saveDoc,
  saveTabs,
  serialize,
  serializeNodes,
  toSVG,
  writeFile,
} from './io';
import { zip } from './zip';
import { benchNodes } from './bench';
import type { Renderer } from './render';
import { INK, type Theme, loadTheme, saveTheme, themeColor } from './theme';

type TextStyle = Pick<Style, 'size' | 'bold' | 'mono'>;

const SNAP_KEY = 'diagram:snap';

/** Saved grid step (20, 10 or 5), or 0 for snap off; 20 when nothing is saved. */
function loadSnap(): number {
  try {
    const v = Number(localStorage.getItem(SNAP_KEY) ?? 20);
    if ([0, 5, 10, 20].includes(v)) return v;
  } catch {
    // storage blocked: use the default
  }
  return 20;
}

export type Tool = 'select' | ShapeKind | 'arrow';

export interface Camera {
  /** world coordinate at the top-left of the screen */
  x: number;
  y: number;
  /** zoom */
  z: number;
}

export interface EditRect {
  id: Id;
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  fontWeight: number;
  fontFamily: string;
  color: string;
  lineHeight: number;
  align: 'left' | 'center';
  text: string;
}

/** What the Svelte UI sees. Rebuilt at most once per frame. */
export interface UIState {
  tool: Tool;
  snap: boolean;
  grid: number;
  zoom: number;
  vw: number;
  vh: number;
  selCount: number;
  selBox: Box | null;
  hasGroup: boolean;
  scopeDepth: number;
  editing: EditRect | null;
  toast: string | null;
  /** the Ctrl+Alt+C "copy as PNG or SVG" chooser is open */
  copyPrompt: boolean;
  interacting: boolean;
  empty: boolean;
  saved: boolean;
  /** the selection holds several groups, or groups inside groups: offer Ungroup all */
  deepGroups: boolean;
  /** show the text, colour, line and corner tools (hidden for big mixed selections) */
  styles: boolean;
  /** name of the linked file, and whether the diagram has changed since it was last saved there */
  fileName: string | null;
  fileDirty: boolean;
  /** the open diagrams, in order; `dirty`: changed since last saved to its file */
  tabs: { id: string; name: string; dirty: boolean }[];
  activeTab: string;
  frameMs: number | null;
  theme: Theme;
  /** Text settings shared by everything selected; size is null when they differ. */
  text: { size: TextSize | null; bold: boolean; mono: boolean } | null;
  /** Whether every selected shape is outline only; null when no shape is selected. */
  hollow: boolean | null;
  /** Each rectangle corner's radius shared by the selected rectangles (null where they differ); null without rectangles. */
  corners: (Corner | null)[] | null;
  /** Route, weight and heads shared by the selected arrows (null where they differ); absent without arrows. */
  arrow: { route: Route | null; side: Side | null; weight: Weight | null; heads: Heads | null } | null;
}

export type HandleHit =
  | { kind: 'resize'; handle: Handle }
  | { kind: 'endpoint'; which: 'start' | 'end' }
  /** the middle of segment `index` of an elbow or loop arrow; `level` when it runs across */
  | { kind: 'segment'; index: number; level: boolean };

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD = isMac ? '⌘' : 'Ctrl+';

/** One open diagram. */
interface Tab {
  id: string;
  name: string;
  /** The diagram while the tab is in the background; null while it's open (the store holds it) or not yet read from storage. */
  nodes: Node[] | null;
  history: History | null;
  /** null: fit everything in view when the tab opens */
  cam: Camera | null;
  /** The file last imported or exported, its text as last read or written, and whether the diagram differs from it. */
  file: DiagramFile | null;
  fileText: string;
  fileDirty: boolean;
}

const blankTab = (name: string, nodes: Node[] | null = []): Tab => ({
  id: ops.newId(),
  name,
  nodes,
  history: null,
  cam: null,
  file: null,
  fileText: '',
  fileDirty: false,
});

export class Editor {
  readonly store = new Store();
  readonly spatial = new Spatial(this.store);
  r: Renderer | null = null;

  cam: Camera = { x: -80, y: -80, z: 1 };
  vw = 0;
  vh = 0;
  /** Grid step: 20, 10 or 5. Remembered with snap on/off between visits. */
  grid = loadSnap() || 20;

  tool: Tool = 'select';
  snap = loadSnap() > 0;
  selection = new Set<Id>();
  /** The group we're editing inside, or null for the canvas. */
  scope: Id | null = null;
  hover: Id | null = null;
  marquee: Box | null = null;
  guides: Guide[] = [];
  preview: { pts: Point[]; target: Id | null } | null = null;
  editing: Id | null = null;
  interacting = false;
  toast: string | null = null;
  copyPrompt = false;
  theme: Theme = loadTheme();

  bench = false;
  saved = true;
  private frameMs = 0;
  private uiDirty = true;
  private uiListeners = new Set<(s: UIState) => void>();
  private toastTimer = 0;
  private saveTimer = 0;
  /** Open diagrams. Only the active one is in the store, indexed and drawn; the rest wait as plain data. */
  tabs: Tab[];
  private tab: Tab;
  private pasteCount = 0;
  private lastPaste = '';

  constructor() {
    this.tab = blankTab('Untitled');
    this.tabs = [this.tab];
    this.store.subscribe(() => {
      for (const id of this.selection) if (!this.store.get(id)) this.selection.delete(id);
      if (this.scope && !this.store.get(this.scope)) this.scope = null;
      if (this.editing && !this.store.get(this.editing)) this.editing = null;
      this.request(true);
      this.queueSave();
    });
  }

  attach(r: Renderer): void {
    this.r = r;
  }

  boot(): void {
    document.documentElement.dataset.theme = this.theme;
    const n = Number(new URLSearchParams(location.search).get('bench'));
    if (n > 0) {
      this.bench = true;
      // handle for scripted performance checks in the console
      (window as unknown as { diagram: Editor }).diagram = this;
      this.store.load(benchNodes(Math.min(n, 200000)));
      this.zoomToFit();
      return;
    }
    const index = loadTabs();
    if (index) {
      this.tabs = index.tabs.map((t) => ({ ...blankTab(t.name, null), id: t.id, cam: t.cam }));
      this.tab = this.tabs.find((t) => t.id === index.active) ?? this.tabs[0];
    }
    this.bringOut(this.tab);
  }

  // ---- render / UI plumbing ----------------------------------------------

  request(scene: boolean): void {
    this.uiDirty = true;
    this.r?.request(scene);
  }

  requestOverlay(): void {
    this.r?.request(false);
  }

  notify(): void {
    this.request(false);
  }

  afterFrame(ms: number): void {
    this.frameMs = ms;
    if (this.bench) this.uiDirty = true;
    if (!this.uiDirty) return;
    this.uiDirty = false;
    const s = this.snapshot();
    for (const l of this.uiListeners) l(s);
  }

  /** Push UI state now instead of on the next frame (so the text box can take focus before the next key). */
  flushUI(): void {
    this.uiDirty = false;
    const s = this.snapshot();
    for (const l of this.uiListeners) l(s);
  }

  onUI(fn: (s: UIState) => void): () => void {
    this.uiListeners.add(fn);
    fn(this.snapshot());
    return () => this.uiListeners.delete(fn);
  }

  snapshot(): UIState {
    const sb = this.selection.size ? this.selectionBox() : null;
    let hasGroup = false;
    for (const id of this.selection) if (this.store.get(id)?.type === 'group') hasGroup = true;
    let text: UIState['text'] = null;
    let hollow: boolean | null = null;
    let corners: UIState['corners'] = null;
    let arrow: UIState['arrow'] = null;
    const targets = this.targets();
    const kinds = new Set<string>();
    for (const id of targets) {
      const t = this.store.get(id)?.type;
      if (t && t !== 'group') kinds.add(t === 'text' || t === 'arrow' ? t : 'shape');
    }
    // More than 3 items of different kinds (text, arrows, shapes): only arranging tools, so the bar stays short.
    const styles = !!this.editing || targets.size <= 3 || kinds.size <= 1;
    for (const id of styles ? targets : []) {
      const n = this.store.get(id);
      if (!n || n.type === 'group') continue;
      // Text tools: only while typing, or for selected items that have text.
      if (this.editing || n.type === 'text' || n.label) {
        const size = textSizeOf(n), bold = !!n.style.bold, mono = !!n.style.mono;
        if (!text) text = { size, bold, mono };
        else {
          if (text.size !== size) text.size = null;
          text.bold &&= bold;
          text.mono &&= mono;
        }
      }
      if (n.type === 'arrow') {
        const side = n.route === 'loop' ? (n.side ?? 'left') : null;
        const weight = n.style.weight ?? 'm', heads = n.heads ?? 'end';
        if (!arrow) arrow = { route: n.route, side, weight, heads };
        else {
          if (arrow.route !== n.route) arrow.route = null;
          if (arrow.side !== side) arrow.side = null;
          if (arrow.weight !== weight) arrow.weight = null;
          if (arrow.heads !== heads) arrow.heads = null;
        }
      } else if (n.type !== 'text') {
        hollow = (hollow ?? true) && !!n.style.hollow;
        if (n.type === 'rect') {
          const own = n.style.corners ?? MEDIUM_CORNERS;
          corners = corners ? corners.map((c, i) => (c === own[i] ? c : null)) : [...own];
        }
      }
    }
    let depth = 0;
    for (let s = this.store.get(this.scope); s; s = this.store.get(s.parentId)) depth++;
    return {
      tool: this.tool,
      snap: this.snap,
      grid: this.grid,
      zoom: this.cam.z,
      vw: this.vw,
      vh: this.vh,
      selCount: this.selection.size,
      selBox: sb ? this.screenBox(sb) : null,
      hasGroup,
      deepGroups: this.groupsInSelection().length >= 2,
      styles,
      scopeDepth: depth,
      editing: this.editing ? this.editRect() : null,
      toast: this.toast,
      copyPrompt: this.copyPrompt,
      interacting: this.interacting,
      empty: this.store.size === 0,
      saved: this.saved,
      fileName: this.tab.file?.name ?? null,
      fileDirty: this.tab.fileDirty,
      tabs: this.tabs.map((t) => ({ id: t.id, name: t.name, dirty: t.fileDirty })),
      activeTab: this.tab.id,
      frameMs: this.bench ? this.frameMs : null,
      theme: this.theme,
      text,
      hollow,
      corners,
      arrow,
    };
  }

  showToast(msg: string): void {
    this.toast = msg;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast = null;
      this.notify();
    }, 1800);
    this.notify();
  }

  private queueSave(): void {
    if (this.bench) return;
    this.saved = false;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveNow(), 400);
  }

  /** Write the open diagram to the browser's storage now. */
  private saveNow(): void {
    clearTimeout(this.saveTimer);
    const json = serialize(this.store);
    this.saved = saveDoc(this.tab.id, json);
    if (!this.saved) this.showToast('Could not save in the browser (storage full?)');
    this.tab.fileDirty = !!this.tab.file && json !== this.tab.fileText;
    this.notify();
  }

  // ---- tabs ---------------------------------------------------------------

  /** Remember the tabs, their order and cameras, and which one is open. */
  private saveIndex(): void {
    if (this.bench) return;
    const tabs = this.tabs.map((t) => ({ id: t.id, name: t.name, cam: t === this.tab ? { ...this.cam } : t.cam }));
    saveTabs({ active: this.tab.id, tabs });
  }

  /** Take the open diagram out of the store, with its undo history and camera, before another tab opens. */
  private putAway(): void {
    this.stopEditing();
    this.copyPrompt = false;
    if (!this.saved) this.saveNow();
    const t = this.tab;
    t.nodes = [...this.store.values()];
    t.history = this.store.history();
    t.cam = { ...this.cam };
  }

  /** Make `t` the open tab: its diagram goes into the store (read from the browser's storage the first time). */
  private bringOut(t: Tab): void {
    this.tab = t;
    this.scope = null;
    this.selection.clear();
    this.hover = null;
    this.store.load(t.nodes ?? loadDoc(t.id), t.history ?? undefined);
    t.nodes = null;
    t.history = null;
    this.cam = t.cam ? { ...t.cam } : { x: -80, y: -80, z: 1 };
    if (!t.cam) this.zoomToFit();
    this.saveIndex();
    this.request(true);
  }

  switchTab(id: string): void {
    const t = this.tabs.find((x) => x.id === id);
    if (!t || t === this.tab) return;
    this.putAway();
    this.bringOut(t);
  }

  /** Open the tab at `i` (0-based) if there is one. */
  switchToIndex(i: number): void {
    const t = this.tabs[i];
    if (t) this.switchTab(t.id);
  }

  newTab(): void {
    this.putAway();
    const names = new Set(this.tabs.map((t) => t.name));
    let name = 'Untitled';
    for (let k = 2; names.has(name); k++) name = `Untitled ${k}`;
    const t = blankTab(name);
    this.tabs.splice(this.tabs.indexOf(this.tab) + 1, 0, t);
    this.bringOut(t);
  }

  renameTab(id: string, name: string): void {
    const t = this.tabs.find((x) => x.id === id);
    if (!t || !name.trim()) return;
    t.name = name.trim();
    this.saveIndex();
    this.notify();
  }

  /** Close a tab, asking first when that would lose a diagram that isn't saved to a file. */
  closeTab(id: string): void {
    const i = this.tabs.findIndex((x) => x.id === id);
    if (i < 0) return;
    const t = this.tabs[i];
    const open = t === this.tab;
    if (open && !this.saved) this.saveNow();
    const count = open ? this.store.size : (t.nodes ?? loadDoc(t.id)).length;
    if (count && (!t.file || t.fileDirty) && !confirm(`Close "${t.name}"? Its diagram isn't saved to a file and will be gone.`)) return;
    this.tabs.splice(i, 1);
    removeDoc(t.id);
    if (!this.tabs.length) this.tabs.push(blankTab('Untitled'));
    if (open) {
      this.stopEditing();
      this.bringOut(this.tabs[Math.min(i, this.tabs.length - 1)]);
    } else this.saveIndex();
    this.notify();
  }

  // ---- camera -------------------------------------------------------------

  toWorld(sx: number, sy: number): Point {
    return { x: sx / this.cam.z + this.cam.x, y: sy / this.cam.z + this.cam.y };
  }

  toScreen(p: Point): Point {
    return { x: (p.x - this.cam.x) * this.cam.z, y: (p.y - this.cam.y) * this.cam.z };
  }

  screenBox(b: Box): Box {
    const a = this.toScreen({ x: b.minX, y: b.minY }), c = this.toScreen({ x: b.maxX, y: b.maxY });
    return { minX: a.x, minY: a.y, maxX: c.x, maxY: c.y };
  }

  viewBox(): Box {
    const { x, y, z } = this.cam;
    return { minX: x, minY: y, maxX: x + this.vw / z, maxY: y + this.vh / z };
  }

  pan(dx: number, dy: number): void {
    this.cam.x += dx / this.cam.z;
    this.cam.y += dy / this.cam.z;
    this.request(true);
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    const before = this.toWorld(sx, sy);
    this.cam.z = Math.min(4, Math.max(0.02, this.cam.z * factor));
    this.cam.x = before.x - sx / this.cam.z;
    this.cam.y = before.y - sy / this.cam.z;
    this.request(true);
  }

  zoomBy(factor: number): void {
    this.zoomAt(this.vw / 2, this.vh / 2, factor);
  }

  setZoom(z: number): void {
    this.zoomBy(z / this.cam.z);
  }

  zoomToFit(onlySelection = false): void {
    const b = onlySelection ? this.selectionBox() : this.spatial.bounds();
    if (!b || !this.vw) return;
    const pad = 80;
    const z = Math.min(1.5, (this.vw - pad * 2) / Math.max(b.maxX - b.minX, 1), (this.vh - pad * 2) / Math.max(b.maxY - b.minY, 1));
    this.cam.z = Math.max(0.02, z);
    this.cam.x = (b.minX + b.maxX) / 2 - this.vw / 2 / this.cam.z;
    this.cam.y = (b.minY + b.maxY) / 2 - this.vh / 2 / this.cam.z;
    this.request(true);
  }

  // ---- selection & picking ------------------------------------------------

  setSelection(ids: Iterable<Id>): void {
    this.selection = new Set(ids);
    this.notify();
  }

  selectionBox(): Box | null {
    let b: Box | null = null;
    for (const id of this.selection) b = unionBox(b, nodeBox(this.store, id));
    return b;
  }

  snapValue(v: number, free = false): number {
    return this.snap && !free ? gridSnap(v, this.grid) : v;
  }

  /** Frontmost shape or arrow under a world point. */
  hitLeaf(p: Point, filter?: (n: Node) => boolean): Id | null {
    const tol = 6 / this.cam.z;
    // reach far enough for the edge of the thickest arrow
    const r = tol + ARROW_WEIGHT.xl.line / 2;
    const ids = this.spatial.search({ minX: p.x - r, minY: p.y - r, maxX: p.x + r, maxY: p.y + r });
    if (!ids.length) return null;
    const { index } = this.store.drawOrder();
    ids.sort((a, b) => index.get(b)! - index.get(a)!);
    for (const id of ids) {
      const n = this.store.get(id);
      if (!n || (filter && !filter(n))) continue;
      if (n.type === 'arrow') {
        if (hitPolyline(arrowPoints(this.store, n), p, tol + ARROW_WEIGHT[n.style.weight ?? 'm'].line / 2)) return id;
      } else if (isShape(n) && hitShape(n, p, tol)) return id;
    }
    return null;
  }

  /**
   * What a click at `p` selects: the item at the current level (the group
   * we're inside, or the canvas). `exit` means the click landed outside the
   * current group.
   */
  pick(p: Point): { id: Id; leaf: Id; exit: boolean } | null {
    const leaf = this.hitLeaf(p);
    if (!leaf) return null;
    if (this.scope && this.store.isDescendant(leaf, this.scope)) {
      return { id: this.store.ancestorAt(leaf, this.scope)!, leaf, exit: false };
    }
    return { id: this.store.ancestorAt(leaf, null)!, leaf, exit: this.scope !== null };
  }

  handleAt(sp: Point): HandleHit | null {
    if (this.selection.size !== 1 || this.editing) return null;
    const n = this.store.get([...this.selection][0]);
    const near = (p: Point) => Math.abs(p.x - sp.x) <= 6 && Math.abs(p.y - sp.y) <= 6;
    if (isShape(n) || n?.type === 'group') {
      const b = this.screenBox(nodeBox(this.store, n.id)!);
      for (const h of HANDLES) if (near(handlePoint(b, h))) return { kind: 'resize', handle: h };
    } else if (n?.type === 'arrow') {
      const pts = arrowPoints(this.store, n);
      if (near(this.toScreen(pts[pts.length - 1]))) return { kind: 'endpoint', which: 'end' };
      if (near(this.toScreen(pts[0]))) return { kind: 'endpoint', which: 'start' };
      for (const s of this.segmentHandles(n)) if (near(s.p)) return { kind: 'segment', index: s.index, level: s.level };
    }
    return null;
  }

  /** Screen points where the segments of a selected elbow or loop arrow can be dragged sideways. */
  segmentHandles(a: ArrowNode): { p: Point; index: number; level: boolean }[] {
    if (a.route === 'straight') return [];
    const pts = arrowPoints(this.store, a).map((p) => this.toScreen(p));
    const out: { p: Point; index: number; level: boolean }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      if (Math.hypot(q.x - p.x, q.y - p.y) < 24) continue;
      out.push({ p: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, index: i, level: Math.abs(p.y - q.y) < 0.5 });
    }
    return out;
  }

  // ---- creating -----------------------------------------------------------

  setTool(t: Tool): void {
    this.tool = t;
    this.preview = null;
    this.hover = null;
    this.notify();
  }

  /** Cycle the grid: 20 → 10 → 5 → off → 20. */
  toggleSnap(): void {
    if (!this.snap) [this.snap, this.grid] = [true, 20];
    else if (this.grid > 5) this.grid = this.grid === 20 ? 10 : 5;
    else this.snap = false;
    this.showToast(this.snap ? `Snap to grid: ${this.grid}` : 'Snap to grid off');
    try {
      localStorage.setItem(SNAP_KEY, String(this.snap ? this.grid : 0));
    } catch {
      // not worth bothering the user about
    }
    this.request(true);
  }

  setTheme(t: Theme): void {
    this.theme = t;
    saveTheme(t);
    document.documentElement.dataset.theme = t;
    this.request(true);
  }

  /** Add a shape at the current level. Call inside a transaction. */
  addShape(kind: ShapeKind, b: Box, label = ''): Id {
    const id = ops.newId();
    const node: ShapeNode = {
      id,
      type: kind,
      parentId: this.scope,
      order: this.store.nextOrder(this.scope),
      x: b.minX,
      y: b.minY,
      w: Math.max(b.maxX - b.minX, 10),
      h: Math.max(b.maxY - b.minY, 10),
      label,
      style: { ...(kind === 'text' ? TEXT_STYLE : DEFAULT_STYLE) },
    };
    if (kind === 'text') Object.assign(node, this.textSize(label, node.style));
    this.store.put(node);
    return id;
  }

  /** Click-to-place: default size centred on the point (text starts at it). */
  createAt(kind: ShapeKind, p: Point, free = false): void {
    const [w, h] = DEFAULT_SIZE[kind];
    const x = kind === 'text' ? this.snapValue(p.x, free) : this.snapValue(p.x - w / 2, free);
    const y = kind === 'text' ? this.snapValue(p.y - h / 2, free) : this.snapValue(p.y - h / 2, free);
    this.store.begin();
    const id = this.addShape(kind, { minX: x, minY: y, maxX: x + w, maxY: y + h });
    this.tool = 'select';
    this.setSelection([id]);
    if (kind === 'text') {
      this.store.emit();
      this.startEditing(id);
    } else this.store.commit();
  }

  addArrow(start: End, end: End): void {
    const id = ops.newId();
    const a: ArrowNode = {
      id,
      type: 'arrow',
      parentId: this.scope,
      order: this.store.nextOrder(this.scope),
      start,
      end,
      route: 'straight',
      label: '',
      style: { ...ARROW_STYLE },
    };
    this.store.transact(() => this.store.put(a));
    this.tool = 'select';
    this.setSelection([id]);
  }

  // ---- editing commands ---------------------------------------------------

  deleteSelection(): void {
    if (!this.selection.size) return;
    const ids = [...this.selection];
    this.store.transact(() => ops.deleteItems(this.store, ids));
    this.setSelection([]);
  }

  groupSelection(): void {
    if (this.selection.size < 2) return;
    const gid = this.store.transact(() => ops.groupItems(this.store, this.selection));
    if (gid) this.setSelection([gid]);
  }

  ungroupSelection(): void {
    const kids = this.store.transact(() => ops.ungroup(this.store, this.selection));
    if (kids.length) this.setSelection(kids);
  }

  /** Every group in the selection, the ones nested inside selected groups included. */
  private groupsInSelection(): Id[] {
    const out: Id[] = [];
    const walk = (id: Id) => {
      if (this.store.get(id)?.type !== 'group') return;
      out.push(id);
      for (const c of this.store.childIds(id)) walk(c);
    };
    for (const id of this.selection) walk(id);
    return out;
  }

  /** Remove every group in the selection, nested ones included, keeping the freed items selected. */
  ungroupAll(): void {
    const groups = this.groupsInSelection();
    if (!groups.length) return;
    const kids = this.store.transact(() => ops.ungroup(this.store, groups));
    this.setSelection(kids.filter((id) => this.store.get(id)));
    this.showToast(`Ungrouped ${groups.length} group${groups.length === 1 ? '' : 's'}`);
  }

  reorder(dir: ops.ReorderDir): void {
    if (!this.selection.size) return;
    const moved = this.store.transact(() => ops.reorder(this.store, this.selection, dir));
    if (!moved) {
      const where = this.scope ? 'this group' : 'the canvas';
      this.showToast(dir === 'forward' || dir === 'front' ? `Already at the front of ${where}` : `Already at the back of ${where}`);
    }
  }

  align(mode: AlignMode): void {
    const ids = [...this.selection];
    if (ids.length < 2) return;
    const boxes = ids.map((id) => nodeBox(this.store, id)!);
    const d = alignDeltas(boxes, mode);
    this.store.transact(() => ids.forEach((id, i) => ops.translate(this.store, [id], d[i].x, d[i].y)));
  }

  distribute(axis: 'x' | 'y'): void {
    const ids = [...this.selection];
    if (ids.length < 3) return;
    const boxes = ids.map((id) => nodeBox(this.store, id)!);
    const d = distributeDeltas(boxes, axis);
    this.store.transact(() => ids.forEach((id, i) => ops.translate(this.store, [id], d[i].x, d[i].y)));
  }

  /** What styling acts on: the item being typed in, or everything selected. */
  private targets(): Set<Id> {
    return this.editing ? new Set([this.editing]) : ops.leafIds(this.store, this.selection);
  }

  /** One undo step; while typing it joins the edit's step, so tell listeners straight away. */
  private restyle(fn: () => void): void {
    this.store.transact(fn);
    this.store.emit();
  }

  setStyle(s: Style): void {
    this.restyle(() => {
      for (const id of this.targets()) {
        const n = this.store.get(id);
        if (n?.type === 'arrow') this.store.update(id, { style: { ...n.style, stroke: s.stroke } });
        else if (n?.type === 'text') this.store.update(id, { style: { ...n.style, stroke: s.stroke } });
        else if (isShape(n)) this.store.update(id, { style: { ...n.style, fill: s.fill, stroke: s.stroke } });
      }
    });
  }

  toggleDash(): void {
    this.toggleFlag('dash', (n) => n.type !== 'text');
  }

  /** Set the radius of the chosen corners (clockwise from top left) of every selected rectangle. */
  setCorners(which: readonly boolean[], corner: Corner): void {
    this.restyle(() => {
      for (const id of this.targets()) {
        const n = this.store.get(id);
        if (n?.type !== 'rect') continue;
        const next = (n.style.corners ?? MEDIUM_CORNERS).map((c, i) => (which[i] ? corner : c)) as unknown as Corners;
        this.store.update(id, { style: { ...n.style, corners: next.every((c) => c === 'm') ? undefined : next } });
      }
    });
  }

  /** Outline only, or filled. */
  toggleHollow(): void {
    this.toggleFlag('hollow', (n) => n.type !== 'text' && n.type !== 'arrow');
  }

  /** Turn a style flag on for the selected items it applies to, or off if they all have it. */
  private toggleFlag(key: 'dash' | 'hollow', applies: (n: ShapeNode | ArrowNode) => boolean): void {
    const items = [...this.targets()]
      .map((id) => this.store.get(id))
      .filter((n): n is ShapeNode | ArrowNode => !!n && n.type !== 'group' && applies(n));
    const on = !items.every((n) => n.style[key]);
    this.restyle(() => items.forEach((n) => this.store.update(n.id, { style: { ...n.style, [key]: on || undefined } })));
  }

  /** Restyle the text of every selected item. Text items are resized to fit. */
  private restyleText(patch: (n: ShapeNode | ArrowNode) => TextStyle): void {
    this.restyle(() => {
      for (const id of this.targets()) {
        const n = this.store.get(id);
        if (!n || n.type === 'group') continue;
        const style = { ...n.style, ...patch(n) };
        if (n.type === 'text') this.store.update(id, { style, ...this.textSize(n.label, style) });
        else this.store.update(id, { style });
      }
    });
  }

  setTextSize(size: TextSize): void {
    this.restyleText(() => ({ size }));
  }

  /** Each item moves one size up or down from its own. */
  stepTextSize(dir: 1 | -1): void {
    this.restyleText((n) => {
      const i = TEXT_SIZES.indexOf(textSizeOf(n)) + dir;
      return { size: TEXT_SIZES[Math.max(0, Math.min(TEXT_SIZES.length - 1, i))] };
    });
  }

  setBold(bold: boolean): void {
    this.restyleText(() => ({ bold: bold || undefined }));
  }

  toggleText(key: 'bold' | 'mono'): void {
    const leaves = [...this.targets()].map((id) => this.store.get(id));
    const on = !leaves.every((n) => !n || n.type === 'group' || n.style[key]);
    this.restyleText(() => ({ [key]: on || undefined }));
  }

  /** Fit text items to their text again, outside undo (the font they were measured in may have changed). */
  refitText(): void {
    for (const n of [...this.store.values()]) {
      if (n.type !== 'text') continue;
      const { w, h } = this.textSize(n.label, n.style);
      if (w !== n.w || h !== n.h) this.store.update(n.id, { w, h });
    }
    this.store.emit();
  }

  private selectedArrows(): ArrowNode[] {
    return [...this.targets()].map((id) => this.store.get(id)).filter((n): n is ArrowNode => n?.type === 'arrow');
  }

  /** Route of the selected arrows; a side makes them loop round that side. */
  setRoute(route: Route, side?: Side): void {
    const arrows = this.selectedArrows();
    // picking a route again also clears any corners dragged into it
    this.restyle(() => arrows.forEach((a) => this.store.update(a.id, { route, side: route === 'loop' ? (side ?? a.side ?? 'left') : undefined, bends: undefined })));
  }

  /** Line weight of the selected arrows, which sizes their heads too. */
  setWeight(weight: Weight): void {
    const arrows = this.selectedArrows();
    this.restyle(() => arrows.forEach((a) => this.store.update(a.id, { style: { ...a.style, weight: weight === 'm' ? undefined : weight } })));
  }

  /** Move the selected arrows' heads on: end → start → both ends → end. */
  cycleHeads(): void {
    const arrows = this.selectedArrows();
    if (!arrows.length) return;
    const next = HEADS[(HEADS.indexOf(arrows[0].heads ?? 'end') + 1) % HEADS.length];
    this.restyle(() => arrows.forEach((a) => this.store.update(a.id, { heads: next === 'end' ? undefined : next })));
  }

  nudge(dx: number, dy: number): void {
    if (!this.selection.size) return;
    this.store.transact(() => ops.translate(this.store, this.selection, dx, dy));
  }

  selectAll(): void {
    this.setSelection(this.store.childIds(this.scope));
  }

  undo(): void {
    this.stopEditing();
    this.store.undo();
    this.notify();
  }

  redo(): void {
    this.stopEditing();
    this.store.redo();
    this.notify();
  }

  // ---- clipboard ----------------------------------------------------------

  copyText(): string | null {
    if (!this.selection.size) return null;
    return JSON.stringify({ app: 'diagram-clip', nodes: ops.collect(this.store, this.selection) });
  }

  pasteText(text: string): void {
    let data: { app?: string; nodes?: Node[] } | null = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (data?.app === 'diagram-clip' && Array.isArray(data.nodes)) {
      this.pasteCount = text === this.lastPaste ? this.pasteCount + 1 : 1;
      this.lastPaste = text;
      const d = 20 * this.pasteCount;
      const nodes = data.nodes;
      const top = this.store.transact(() => ops.insertNodes(this.store, nodes, this.scope, d, d));
      this.setSelection(top);
      return;
    }
    if (!text.trim()) return;
    // plain text becomes a text item in the middle of the view
    const c = this.toWorld(this.vw / 2, this.vh / 2);
    const id = this.store.transact(() =>
      this.addShape('text', { minX: this.snapValue(c.x), minY: this.snapValue(c.y), maxX: 0, maxY: 0 }, text.trim()),
    );
    this.setSelection([id]);
  }

  duplicate(): void {
    const t = this.copyText();
    if (!t) return;
    const nodes = (JSON.parse(t) as { nodes: Node[] }).nodes;
    const top = this.store.transact(() => ops.insertNodes(this.store, nodes, this.scope, 20, 20));
    this.setSelection(top);
  }

  // ---- groups, Enter / Esc / Tab -----------------------------------------

  enterGroup(groupId: Id, leaf?: Id): void {
    this.scope = groupId;
    const kids = this.store.childIds(groupId);
    const pick = leaf ? this.store.ancestorAt(leaf, groupId) : kids[kids.length - 1];
    this.setSelection(pick ? [pick] : []);
  }

  enter(): void {
    if (this.selection.size !== 1) return;
    const n = this.store.get([...this.selection][0]);
    if (n?.type === 'group') this.enterGroup(n.id);
    else if (n) this.startEditing(n.id);
  }

  escape(): void {
    if (this.tool !== 'select') return this.setTool('select');
    if (this.scope) {
      const g = this.store.get(this.scope)!;
      this.scope = g.parentId;
      this.setSelection([g.id]);
      return;
    }
    this.setSelection([]);
  }

  /** Tab through items at the current level in reading order. */
  cycle(dir: 1 | -1): void {
    const items = this.store
      .childIds(this.scope)
      .filter((id) => this.store.get(id)?.type !== 'arrow')
      .map((id) => ({ id, b: nodeBox(this.store, id) }))
      .filter((it): it is { id: Id; b: Box } => !!it.b)
      .sort((a, b) => Math.round(a.b.minY / 40) - Math.round(b.b.minY / 40) || a.b.minX - b.b.minX);
    if (!items.length) return;
    const cur = this.selection.size === 1 ? [...this.selection][0] : null;
    const i = items.findIndex((it) => it.id === cur);
    const next = i < 0 ? (dir > 0 ? 0 : items.length - 1) : (i + dir + items.length) % items.length;
    this.setSelection([items[next].id]);
  }

  // ---- text editing -------------------------------------------------------

  private textSize(label: string, style: Style): { w: number; h: number } {
    const lines = (label || ' ').split('\n');
    const font = fontOf({ type: 'text', style });
    const width = (l: string) => (this.r ? this.r.measure(l, font.css) : (l.length * font.size) / 2);
    return { w: Math.max(20, Math.ceil(Math.max(...lines.map(width))) + 4), h: lines.length * font.lh };
  }

  startEditing(id: Id): void {
    const n = this.store.get(id);
    if (!n || n.type === 'group') return;
    this.editing = id;
    this.store.begin();
    this.request(true);
    this.flushUI();
  }

  setEditingText(text: string): void {
    const n = this.store.get(this.editing);
    if (!n || n.type === 'group') return;
    if (n.type === 'text') this.store.update(n.id, { label: text, ...this.textSize(text, n.style) });
    else this.store.update(n.id, { label: text });
    this.store.emit();
  }

  stopEditing(): void {
    if (!this.editing) return;
    const n = this.store.get(this.editing);
    if (n?.type === 'text' && !n.label.trim()) {
      this.store.remove(n.id);
      this.selection.delete(n.id);
    }
    this.editing = null;
    this.store.commit();
    this.request(true);
  }

  private editRect(): EditRect | null {
    const n = this.store.get(this.editing);
    if (!n || n.type === 'group') return null;
    const z = this.cam.z;
    const f = fontOf(n);
    const label = INK[this.theme].label;
    const font = (color: string) => ({ fontSize: f.size * z, fontWeight: f.weight, fontFamily: f.family, color, lineHeight: f.lh * z });
    if (n.type === 'arrow') {
      const m = this.toScreen(polylineMid(arrowPoints(this.store, n)));
      const w = 160 * z, h = f.lh * z;
      return { id: n.id, left: m.x - w / 2, top: m.y - h / 2, width: w, height: h, ...font(label), align: 'center', text: n.label };
    }
    if (n.type === 'text') {
      const p = this.toScreen({ x: n.x, y: n.y });
      return { id: n.id, left: p.x, top: p.y, width: (n.w + 40) * z, height: n.h * z, ...font(themeColor(n.style.stroke, this.theme)), align: 'left', text: n.label };
    }
    const maxW = labelWidth(n);
    const lines = Math.max(1, this.r ? this.r.wrap(n.label || ' ', f.css, maxW).length : 1);
    const top = n.y + labelTop(n, lines);
    const p = this.toScreen({ x: n.x + n.w / 2 - maxW / 2, y: top });
    return { id: n.id, left: p.x, top: p.y, width: maxW * z, height: lines * f.lh * z, ...font(label), align: 'center', text: n.label };
  }

  // ---- files --------------------------------------------------------------

  /**
   * Open diagrams, each in its own tab after the open one (or in place of it, when it's an empty, unsaved tab).
   * A diagram from a JSON file stays linked to it, so Save changes writes back there.
   */
  openDocs(docs: readonly OpenedDoc[]): void {
    const opened: Tab[] = [];
    const failed: string[] = [];
    for (const d of docs) {
      try {
        const nodes = parseDoc(d.text);
        const t = blankTab(d.name.replace(/\.json$/i, ''), nodes);
        t.file = d.file;
        t.fileText = d.file ? serializeNodes(nodes) : '';
        opened.push(t);
      } catch (e) {
        failed.push(`${d.name}: ${(e as Error).message}`);
      }
    }
    if (failed.length) this.showToast(`Could not open ${failed.join('; ')}`);
    else if (!docs.length) this.showToast('No diagrams found');
    if (!opened.length) return;
    this.putAway();
    const cur = this.tab;
    const replace = !cur.file && cur.nodes!.length === 0;
    this.tabs.splice(this.tabs.indexOf(cur) + (replace ? 0 : 1), replace ? 1 : 0, ...opened);
    if (replace) removeDoc(cur.id);
    if (!this.bench) for (const t of opened.slice(1)) saveDoc(t.id, serializeNodes(t.nodes!));
    this.bringOut(opened[0]);
    if (!failed.length) {
      this.showToast(opened.length === 1 ? `Opened ${opened[0].name} (${this.store.size} items)` : `Opened ${opened.length} diagrams`);
    }
  }

  /** Import: pick JSON files or zips; every diagram opens in its own tab. */
  async openFiles(): Promise<void> {
    try {
      this.openDocs(await openFiles());
    } catch (e) {
      this.showToast(`Could not open: ${(e as Error).message}`);
    }
  }

  /** Files dropped on the canvas: like Import. */
  async dropFiles(files: readonly File[]): Promise<void> {
    try {
      this.openDocs(await readDocs(files.map((file) => ({ file, handle: null }))));
    } catch (e) {
      this.showToast(`Could not open: ${(e as Error).message}`);
    }
  }

  /** Save every tab's diagram as a JSON file in one zip, asking for its name. Importing the zip opens them all again. */
  async exportAll(): Promise<void> {
    try {
      const file = await pickSaveFile('diagrams', ZIP_FILE);
      if (!file) return;
      const used = new Set<string>();
      const entries = this.tabs.map((t) => {
        const base = t.name.replace(/[\\/:*?"<>|]/g, '-');
        let name = base;
        for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base} (${k})`;
        used.add(name.toLowerCase());
        const text = t === this.tab ? serialize(this.store) : t.nodes ? serializeNodes(t.nodes) : (loadDocText(t.id) ?? serializeNodes([]));
        return { name: `${name}.json`, text };
      });
      await writeFile(file, zip(entries), ZIP_FILE);
      this.showToast(`Saved ${entries.length} diagram${entries.length === 1 ? '' : 's'} to ${file.name}`);
    } catch (e) {
      this.showToast(`Could not save: ${(e as Error).message}`);
    }
  }

  /** Save as a JSON file, asking for its name; Save changes then writes back to it. */
  async exportJSON(): Promise<void> {
    try {
      const file = await pickSaveFile(this.tab.name, JSON_FILE);
      if (!file) return;
      const text = serialize(this.store);
      await writeFile(file, text, JSON_FILE);
      this.linkFile(file, text);
      this.showToast(`Saved ${file.name}`);
    } catch (e) {
      this.showToast(`Could not save: ${(e as Error).message}`);
    }
  }

  /** Write changes back to the file last imported or exported (Ctrl/⌘ S); asks for a name if there isn't one. */
  async saveFile(): Promise<void> {
    const file = this.tab.file;
    if (!file) return this.exportJSON();
    try {
      const text = serialize(this.store);
      await writeFile(file, text, JSON_FILE);
      this.linkFile(file, text);
      this.showToast(`Saved ${file.name}`);
    } catch (e) {
      this.showToast(`Could not save: ${(e as Error).message}`);
    }
  }

  /** The open tab now belongs to `file` (whose text is `text`) and takes its name. */
  private linkFile(file: DiagramFile, text: string): void {
    this.tab.file = file;
    this.tab.fileText = text;
    this.tab.fileDirty = false;
    this.tab.name = file.name.replace(/\.json$/i, '');
    this.saveIndex();
    this.notify();
  }

  /** Name for exported images: the tab's name. */
  private get baseName(): string {
    return this.tab.name || 'diagram';
  }

  /** Save everything, or only the selection, as an SVG or PNG image, asking for its name. */
  async exportImage(format: 'svg' | 'png', selection = false): Promise<void> {
    const only = selection ? this.targets() : undefined;
    const r = this.r;
    if (!r || !docBox(this.store, only)) return this.showToast('Nothing to export');
    const kind = format === 'svg' ? SVG_FILE : PNG_FILE;
    try {
      const file = await pickSaveFile(selection ? `${this.baseName}-selection` : this.baseName, kind);
      if (!file) return;
      const data = format === 'svg' ? toSVG(this.store, (t, f, w) => r.wrap(t, f, w), this.theme, only) : await r.toPNG(2, only);
      if (!data) return this.showToast('Nothing to export');
      await writeFile(file, data, kind);
      this.showToast(`Saved ${file.name}`);
    } catch (e) {
      this.showToast(`Could not save: ${(e as Error).message}`);
    }
  }

  /** Open or close the Ctrl+Alt+C chooser that copies the selection (or everything) as PNG or SVG. */
  setCopyPrompt(open: boolean): void {
    this.copyPrompt = open;
    this.notify();
  }

  /**
   * Copy everything, or only the selection, to the clipboard as a 2× PNG image or as SVG markup.
   * The clipboard write starts straight from the click or key press and gets the image as a promise, as Safari requires.
   */
  async copyImage(format: 'svg' | 'png', selection = false): Promise<void> {
    if (this.copyPrompt) this.setCopyPrompt(false);
    const only = selection ? this.targets() : undefined;
    const r = this.r;
    if (!r || !docBox(this.store, only)) return this.showToast('Nothing to copy');
    const what = selection ? 'Selection' : 'Diagram';
    try {
      if (format === 'png') {
        const png = r.toPNG(2, only).then((b) => b ?? Promise.reject(new Error('nothing to draw')));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      } else {
        const svg = toSVG(this.store, (t, f, w) => r.wrap(t, f, w), this.theme, only)!;
        // Image apps take image/svg+xml where the browser supports it; text editors and code take the markup.
        const items: Record<string, Blob> = { 'text/plain': new Blob([svg], { type: 'text/plain' }) };
        if (ClipboardItem.supports?.('image/svg+xml')) items['image/svg+xml'] = new Blob([svg], { type: 'image/svg+xml' });
        await navigator.clipboard.write([new ClipboardItem(items)]);
      }
      this.showToast(`${what} copied as ${format.toUpperCase()}`);
    } catch (e) {
      this.showToast(`Could not copy: ${(e as Error).message}`);
    }
  }
}
