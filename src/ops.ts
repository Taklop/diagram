/**
 * Edits that touch several items. All of them expect to run inside
 * `store.transact()` so they become one undo step.
 */
import { type ArrowNode, type End, type Id, type Node, type Point, type Store, isBound } from './model';
import { type Box, arrowPoints } from './geometry';

export const newId = (): Id => crypto.randomUUID();

export const shiftEnd = (e: End, dx: number, dy: number): End => (isBound(e) ? e : { x: e.x + dx, y: e.y + dy });

/** Patch moving an arrow by dx/dy: its free ends and its corners; null when it only follows its shapes. */
export function shiftArrow(n: ArrowNode, dx: number, dy: number): Partial<ArrowNode> | null {
  const patch: Partial<ArrowNode> = {};
  if (!isBound(n.start) || !isBound(n.end)) Object.assign(patch, { start: shiftEnd(n.start, dx, dy), end: shiftEnd(n.end, dx, dy) });
  if (n.bends) patch.bends = n.bends.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  return patch.start || patch.bends ? patch : null;
}

/** Shapes and arrows under the given items (groups are expanded). */
export function leafIds(store: Store, ids: Iterable<Id>): Set<Id> {
  const out = new Set<Id>();
  const walk = (id: Id) => {
    const n = store.get(id);
    if (!n) return;
    if (n.type === 'group') store.childIds(id).forEach(walk);
    else out.add(id);
  };
  for (const id of ids) walk(id);
  return out;
}

export function translate(store: Store, ids: Iterable<Id>, dx: number, dy: number): void {
  if (!dx && !dy) return;
  for (const id of leafIds(store, ids)) {
    const n = store.get(id)!;
    if (n.type === 'arrow') {
      const patch = shiftArrow(n, dx, dy);
      if (patch) store.update(id, patch);
    } else if (n.type !== 'group') {
      store.update(id, { x: n.x + dx, y: n.y + dy });
    }
  }
}

/**
 * Scale items, as they were in `orig`, from box `from` to box `to`. Text items keep their size
 * (it comes from their text) and only move; arrow ends attached to shapes follow those shapes.
 */
export function scaleItems(store: Store, orig: readonly Node[], from: Box, to: Box): void {
  const sx = (to.maxX - to.minX) / Math.max(from.maxX - from.minX, 1e-9);
  const sy = (to.maxY - to.minY) / Math.max(from.maxY - from.minY, 1e-9);
  const mx = (x: number) => to.minX + (x - from.minX) * sx;
  const my = (y: number) => to.minY + (y - from.minY) * sy;
  const end = (e: End): End => (isBound(e) ? e : { x: mx(e.x), y: my(e.y) });
  for (const n of orig) {
    if (n.type === 'arrow') store.update(n.id, { start: end(n.start), end: end(n.end), bends: n.bends?.map((p) => ({ x: mx(p.x), y: my(p.y) })) });
    else if (n.type === 'text') store.update(n.id, { x: mx(n.x + n.w / 2) - n.w / 2, y: my(n.y + n.h / 2) - n.h / 2 });
    else if (n.type !== 'group') store.update(n.id, { x: mx(n.x), y: my(n.y), w: n.w * sx, h: n.h * sy });
  }
}

export type ReorderDir = 'forward' | 'backward' | 'front' | 'back';

/**
 * Move items one step (or all the way) within their own group. Items from
 * different groups each move among their own siblings. Returns false if
 * nothing could move.
 */
export function reorder(store: Store, ids: Iterable<Id>, dir: ReorderDir): boolean {
  const byParent = new Map<Id | null, Set<Id>>();
  for (const id of ids) {
    const n = store.get(id);
    if (!n) continue;
    let s = byParent.get(n.parentId);
    if (!s) byParent.set(n.parentId, (s = new Set()));
    s.add(id);
  }
  let moved = false;
  for (const [pid, sel] of byParent) {
    const list = [...store.childIds(pid)];
    let next: Id[];
    if (dir === 'front') next = [...list.filter((i) => !sel.has(i)), ...list.filter((i) => sel.has(i))];
    else if (dir === 'back') next = [...list.filter((i) => sel.has(i)), ...list.filter((i) => !sel.has(i))];
    else {
      next = list.slice();
      if (dir === 'forward') {
        for (let i = next.length - 2; i >= 0; i--) {
          if (sel.has(next[i]) && !sel.has(next[i + 1])) [next[i], next[i + 1]] = [next[i + 1], next[i]];
        }
      } else {
        for (let i = 1; i < next.length; i++) {
          if (sel.has(next[i]) && !sel.has(next[i - 1])) [next[i], next[i - 1]] = [next[i - 1], next[i]];
        }
      }
    }
    if (next.some((id, i) => id !== list[i])) moved = true;
    next.forEach((id, i) => {
      if (store.get(id)!.order !== i) store.update(id, { order: i });
    });
  }
  return moved;
}

/**
 * Put sibling items into a new group. The group takes the place of the
 * frontmost item; the items keep their order inside it.
 */
export function groupItems(store: Store, ids: Iterable<Id>): Id | null {
  const nodes = [...ids].map((id) => store.get(id)).filter((n): n is Node => !!n);
  if (nodes.length < 2) return null;
  const parentId = nodes[0].parentId;
  const sel = new Set(nodes.filter((n) => n.parentId === parentId).map((n) => n.id));
  if (sel.size < 2) return null;
  const picked = store.childIds(parentId).filter((id) => sel.has(id));
  const order = store.get(picked[picked.length - 1])!.order;
  const gid = newId();
  picked.forEach((id, i) => store.update(id, { parentId: gid, order: i }));
  store.put({ id: gid, type: 'group', parentId, order });
  return gid;
}

/** Dissolve groups; their children take the group's place in the same order. */
export function ungroup(store: Store, ids: Iterable<Id>): Id[] {
  const released: Id[] = [];
  for (const id of ids) {
    const g = store.get(id);
    if (g?.type !== 'group') continue;
    const kids = [...store.childIds(id)];
    const list = store.childIds(g.parentId).flatMap((s) => (s === id ? kids : [s]));
    list.forEach((sid, i) => store.update(sid, { parentId: g.parentId, order: i }));
    store.remove(id);
    released.push(...kids);
  }
  return released;
}

/** Remove groups left with no children, walking up the tree. */
export function pruneGroups(store: Store, parents: Iterable<Id | null>): void {
  for (let pid of parents) {
    while (pid) {
      const g = store.get(pid);
      if (g?.type !== 'group' || store.childIds(pid).length) break;
      store.remove(pid);
      pid = g.parentId;
    }
  }
}

/** Delete items (and everything inside groups). Arrows attached to deleted shapes keep a free end. */
export function deleteItems(store: Store, ids: Iterable<Id>): void {
  const doomed = new Set<Id>();
  const walk = (id: Id) => {
    const n = store.get(id);
    if (!n || doomed.has(id)) return;
    doomed.add(id);
    if (n.type === 'group') store.childIds(id).forEach(walk);
  };
  for (const id of ids) walk(id);

  for (const id of doomed) {
    const arrows = store.arrowsByNode.get(id);
    if (!arrows) continue;
    for (const aid of [...arrows]) {
      if (doomed.has(aid)) continue;
      const a = store.get(aid) as ArrowNode;
      const pts = arrowPoints(store, a);
      const patch: Partial<ArrowNode> = {};
      if (isBound(a.start) && doomed.has(a.start.nodeId)) patch.start = { ...pts[0] };
      if (isBound(a.end) && doomed.has(a.end.nodeId)) patch.end = { ...pts[pts.length - 1] };
      store.update(aid, patch);
    }
  }
  const parents = new Set<Id | null>();
  for (const id of doomed) parents.add(store.get(id)!.parentId);
  for (const id of doomed) store.remove(id);
  pruneGroups(store, parents);
}

/** Copy of items and everything inside them, ready to paste. */
export function collect(store: Store, ids: Iterable<Id>): Node[] {
  const out: Node[] = [];
  const inSet = new Set<Id>();
  const walk = (id: Id) => {
    const n = store.get(id);
    if (!n || inSet.has(id)) return;
    inSet.add(id);
    out.push(n);
    if (n.type === 'group') store.childIds(id).forEach(walk);
  };
  [...ids]
    .filter((id) => store.get(id))
    .sort((a, b) => store.get(a)!.order - store.get(b)!.order)
    .forEach(walk);
  // arrows attached to something outside the copy get a free end
  return out.map((n) => {
    if (n.type !== 'arrow') return n;
    const pts = arrowPoints(store, n);
    const start = isBound(n.start) && !inSet.has(n.start.nodeId) ? { ...pts[0] } : n.start;
    const end = isBound(n.end) && !inSet.has(n.end.nodeId) ? { ...pts[pts.length - 1] } : n.end;
    return { ...n, start, end };
  });
}

/** Insert copied items with fresh ids, offset by dx/dy. Returns the new top-level ids. */
export function insertNodes(store: Store, nodes: Node[], parentId: Id | null, dx: number, dy: number): Id[] {
  const ids = new Map<Id, Id>();
  for (const n of nodes) ids.set(n.id, newId());
  const remap = (e: End): End => {
    if (!isBound(e)) return { x: e.x + dx, y: e.y + dy };
    const id = ids.get(e.nodeId);
    return id ? { nodeId: id } : store.get(e.nodeId) ? e : { x: 0, y: 0 };
  };
  let order = store.nextOrder(parentId);
  const top: Id[] = [];
  for (const n of nodes) {
    const id = ids.get(n.id)!;
    const isTop = n.parentId == null || !ids.has(n.parentId);
    const pid = isTop ? parentId : ids.get(n.parentId!)!;
    const ord = isTop ? order++ : n.order;
    let copy: Node;
    if (n.type === 'arrow') {
      const bends = n.bends?.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      copy = { ...n, id, parentId: pid, order: ord, start: remap(n.start), end: remap(n.end), bends };
    } else if (n.type === 'group') copy = { ...n, id, parentId: pid, order: ord };
    else copy = { ...n, id, parentId: pid, order: ord, x: n.x + dx, y: n.y + dy };
    store.put(copy);
    if (isTop) top.push(id);
  }
  return top;
}
