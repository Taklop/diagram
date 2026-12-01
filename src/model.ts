export type Id = string;
export type ShapeKind = 'rect' | 'ellipse' | 'person' | 'cylinder' | 'document' | 'window' | 'text';

export type TextSize = 's' | 'm' | 'l' | 'xl';
export const TEXT_SIZES: readonly TextSize[] = ['s', 'm', 'l', 'xl'];

export type Corner = 'none' | 's' | 'm' | 'l';
export const CORNERS: readonly Corner[] = ['none', 's', 'm', 'l'];
/** Rectangle corners, clockwise from top left. */
export type Corners = readonly [Corner, Corner, Corner, Corner];
export const MEDIUM_CORNERS: Corners = ['m', 'm', 'm', 'm'];

/** Arrow line weight, which also sizes the arrow head. */
export type Weight = 's' | 'm' | 'l' | 'xl';
export const WEIGHTS: readonly Weight[] = ['s', 'm', 'l', 'xl'];
/** Which ends of an arrow have a head. */
export type Heads = 'end' | 'start' | 'both';
export const HEADS: readonly Heads[] = ['end', 'start', 'both'];

export interface Style {
  fill: string;
  stroke: string;
  dash?: boolean;
  /** Outline only: the fill isn't drawn, and only the outline can be clicked. */
  hollow?: boolean;
  /** Rectangle corner radii; unset means medium all round. */
  corners?: Corners;
  /** Text size; unset means the default for the item type. */
  size?: TextSize;
  bold?: boolean;
  mono?: boolean;
  /** Arrow line weight; unset means medium. */
  weight?: Weight;
}

interface Base {
  id: Id;
  /** The group this item belongs to, or null for the canvas. */
  parentId: Id | null;
  /** Position among siblings only (same parentId). Higher = in front. */
  order: number;
}

export interface ShapeNode extends Base {
  type: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  style: Style;
}

export interface GroupNode extends Base {
  type: 'group';
}

export interface Point {
  x: number;
  y: number;
}

/** An arrow end is either attached to a shape or a free point. */
export type End = { nodeId: Id } | Point;

export type Route = 'straight' | 'elbow' | 'loop';
export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface ArrowNode extends Base {
  type: 'arrow';
  start: End;
  end: End;
  /** `loop` leaves and enters both ends on the same side, making a U. */
  route: Route;
  /** Which side a loop goes round; left when unset. */
  side?: Side;
  /** Corners the user dragged an elbow or loop route into; the route is automatic without them. */
  bends?: Point[];
  /** Which ends have a head; unset means the end only. */
  heads?: Heads;
  label: string;
  style: Style;
}

export type Node = ShapeNode | GroupNode | ArrowNode;
export type NodePatch = Partial<ShapeNode> | Partial<ArrowNode> | Partial<GroupNode>;

export const SHAPE_KINDS: readonly ShapeKind[] = ['rect', 'ellipse', 'person', 'cylinder', 'document', 'window', 'text'];

export const DEFAULT_SIZE: Record<ShapeKind, [number, number]> = {
  rect: [160, 80],
  ellipse: [160, 80],
  person: [60, 80],
  cylinder: [120, 100],
  document: [80, 100],
  window: [160, 120],
  text: [20, 21],
};

export const DEFAULT_STYLE: Style = { fill: '#ffffff', stroke: '#18181b' };
export const TEXT_STYLE: Style = { fill: 'transparent', stroke: '#18181b' };
export const ARROW_STYLE: Style = { fill: 'none', stroke: '#3f3f46' };

export const PALETTE: readonly Style[] = [
  { fill: '#ffffff', stroke: '#18181b' },
  { fill: '#dbeafe', stroke: '#2563eb' },
  { fill: '#dcfce7', stroke: '#16a34a' },
  { fill: '#fef3c7', stroke: '#d97706' },
  { fill: '#fce7f3', stroke: '#db2777' },
  { fill: '#f4f4f5', stroke: '#71717a' },
];

export function isShape(n: Node | undefined): n is ShapeNode {
  return !!n && n.type !== 'group' && n.type !== 'arrow';
}

export function isBound(e: End): e is { nodeId: Id } {
  return 'nodeId' in e;
}

export interface Change {
  ids: Set<Id>;
  /** Parent or order changed somewhere, or items were added/removed. */
  structural: boolean;
  /** The whole document was replaced. */
  reset: boolean;
}

interface Entry {
  before: Node | undefined;
  after: Node | undefined;
}
type Patch = Map<Id, Entry>;
/** A document's undo and redo steps, kept while another tab is open. */
export interface History {
  undo: Patch[];
  redo: Patch[];
}

const EMPTY: readonly Id[] = [];

/**
 * Holds every item. Nodes are never mutated in place: an edit replaces the
 * object, so undo only needs to keep the old reference.
 */
export class Store {
  private map = new Map<Id, Node>();
  private undoStack: Patch[] = [];
  private redoStack: Patch[] = [];
  private tx: Patch | null = null;
  private dirty = new Set<Id>();
  private structural = false;
  private resetFlag = false;
  private listeners = new Set<(c: Change) => void>();
  private childCache: Map<Id | null, Id[]> | null = null;
  private drawCache: { list: Id[]; index: Map<Id, number> } | null = null;
  /** shape id → ids of arrows attached to it */
  readonly arrowsByNode = new Map<Id, Set<Id>>();

  get(id: Id | null | undefined): Node | undefined {
    return id == null ? undefined : this.map.get(id);
  }

  values(): IterableIterator<Node> {
    return this.map.values();
  }

  get size(): number {
    return this.map.size;
  }

  subscribe(fn: (c: Change) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // ---- writes -------------------------------------------------------------

  put(node: Node): void {
    const before = this.map.get(node.id);
    this.map.set(node.id, node);
    this.record(node.id, before, node);
    if (!before || before.parentId !== node.parentId || before.order !== node.order) this.invalidate();
    this.track(before, node);
  }

  update(id: Id, patch: NodePatch): void {
    const cur = this.map.get(id);
    if (cur) this.put({ ...cur, ...patch } as Node);
  }

  remove(id: Id): void {
    const before = this.map.get(id);
    if (!before) return;
    this.map.delete(id);
    this.record(id, before, undefined);
    this.invalidate();
    this.track(before, undefined);
  }

  /** Replace the whole document, with the undo history it had (none by default). */
  load(nodes: Node[], history?: History): void {
    this.map.clear();
    this.arrowsByNode.clear();
    for (const n of nodes) {
      this.map.set(n.id, n);
      this.track(undefined, n);
    }
    this.undoStack = history?.undo ?? [];
    this.redoStack = history?.redo ?? [];
    this.tx = null;
    this.dirty = new Set();
    this.invalidate();
    this.resetFlag = true;
    this.emit();
  }

  /** The undo history, to hand back to `load` later. */
  history(): History {
    return { undo: this.undoStack, redo: this.redoStack };
  }

  // ---- transactions & undo -----------------------------------------------

  get inTransaction(): boolean {
    return this.tx !== null;
  }

  begin(): void {
    if (!this.tx) this.tx = new Map();
  }

  /** Tell listeners about everything changed since the last emit. */
  emit(): void {
    if (!this.dirty.size && !this.resetFlag) return;
    const c: Change = { ids: this.dirty, structural: this.structural, reset: this.resetFlag };
    this.dirty = new Set();
    this.structural = false;
    this.resetFlag = false;
    for (const l of this.listeners) l(c);
  }

  commit(): void {
    const tx = this.tx;
    this.tx = null;
    if (tx) {
      for (const [id, e] of tx) if (e.before === e.after) tx.delete(id);
      if (tx.size) {
        this.undoStack.push(tx);
        if (this.undoStack.length > 500) this.undoStack.shift();
        this.redoStack = [];
      }
    }
    this.emit();
  }

  transact<T>(fn: () => T): T {
    const nested = this.tx !== null;
    this.begin();
    try {
      return fn();
    } finally {
      if (!nested) this.commit();
    }
  }

  undo(): boolean {
    if (this.tx) this.commit();
    const p = this.undoStack.pop();
    if (!p) return false;
    this.applyPatch(p, true);
    this.redoStack.push(p);
    return true;
  }

  redo(): boolean {
    if (this.tx) this.commit();
    const p = this.redoStack.pop();
    if (!p) return false;
    this.applyPatch(p, false);
    this.undoStack.push(p);
    return true;
  }

  private applyPatch(p: Patch, useBefore: boolean): void {
    for (const [id, e] of p) {
      const next = useBefore ? e.before : e.after;
      const cur = this.map.get(id);
      if (next) this.map.set(id, next);
      else this.map.delete(id);
      this.dirty.add(id);
      this.track(cur, next);
    }
    this.invalidate();
    this.emit();
  }

  private record(id: Id, before: Node | undefined, after: Node | undefined): void {
    this.dirty.add(id);
    if (!this.tx) return;
    const e = this.tx.get(id);
    if (e) e.after = after;
    else this.tx.set(id, { before, after });
  }

  private invalidate(): void {
    this.structural = true;
    this.childCache = null;
    this.drawCache = null;
  }

  private track(before: Node | undefined, after: Node | undefined): void {
    if (before?.type === 'arrow') {
      for (const e of [before.start, before.end]) if (isBound(e)) this.arrowsByNode.get(e.nodeId)?.delete(before.id);
    }
    if (after?.type === 'arrow') {
      for (const e of [after.start, after.end]) {
        if (!isBound(e)) continue;
        let s = this.arrowsByNode.get(e.nodeId);
        if (!s) this.arrowsByNode.set(e.nodeId, (s = new Set()));
        s.add(after.id);
      }
    }
  }

  // ---- tree queries ------------------------------------------------------

  /** Child ids of a group (or the canvas), back to front. */
  childIds(parentId: Id | null): readonly Id[] {
    if (!this.childCache) {
      const m = new Map<Id | null, Id[]>();
      for (const n of this.map.values()) {
        let arr = m.get(n.parentId);
        if (!arr) m.set(n.parentId, (arr = []));
        arr.push(n.id);
      }
      for (const arr of m.values()) {
        arr.sort((a, b) => this.map.get(a)!.order - this.map.get(b)!.order || (a < b ? -1 : 1));
      }
      this.childCache = m;
    }
    return this.childCache.get(parentId) ?? EMPTY;
  }

  /** Every drawable item (shapes and arrows), back to front. */
  drawOrder(): { list: Id[]; index: Map<Id, number> } {
    if (!this.drawCache) {
      const list: Id[] = [];
      const walk = (pid: Id | null) => {
        for (const id of this.childIds(pid)) {
          if (this.map.get(id)!.type === 'group') walk(id);
          else list.push(id);
        }
      };
      walk(null);
      const index = new Map<Id, number>();
      list.forEach((id, i) => index.set(id, i));
      this.drawCache = { list, index };
    }
    return this.drawCache;
  }

  nextOrder(parentId: Id | null): number {
    const ids = this.childIds(parentId);
    const last = ids[ids.length - 1];
    return last ? this.map.get(last)!.order + 1 : 0;
  }

  isDescendant(id: Id, ancestor: Id): boolean {
    let cur = this.map.get(id);
    while (cur?.parentId) {
      if (cur.parentId === ancestor) return true;
      cur = this.map.get(cur.parentId);
    }
    return false;
  }

  /** The ancestor of `id` (or id itself) whose parent is `scope`. */
  ancestorAt(id: Id, scope: Id | null): Id | null {
    let cur = this.map.get(id);
    while (cur && cur.parentId !== scope) {
      if (cur.parentId === null) return null;
      cur = this.map.get(cur.parentId);
    }
    return cur ? cur.id : null;
  }
}
