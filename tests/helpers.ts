import { DEFAULT_STYLE, Store, type ArrowNode, type Id, type ShapeNode } from '../src/model';

export function rect(id: Id, x = 0, y = 0, parentId: Id | null = null, order = 0): ShapeNode {
  return { id, type: 'rect', parentId, order, x, y, w: 100, h: 50, label: id, style: DEFAULT_STYLE };
}

export function arrow(id: Id, from: Id, to: Id, order = 0): ArrowNode {
  return { id, type: 'arrow', parentId: null, order, start: { nodeId: from }, end: { nodeId: to }, route: 'straight', label: '', style: DEFAULT_STYLE };
}

/** Store with shapes a, b, c, d at the root in that order (a at the back). */
export function storeOf(ids = ['a', 'b', 'c', 'd']): Store {
  const s = new Store();
  s.load(ids.map((id, i) => rect(id, i * 200, 0, null, i)));
  return s;
}
