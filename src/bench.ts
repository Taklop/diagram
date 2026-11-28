import { ARROW_STYLE, DEFAULT_SIZE, DEFAULT_STYLE, type Node, type ShapeKind } from './model';

/** A grid of `n` shapes with an arrow between each neighbour in a row. */
export function benchNodes(n: number): Node[] {
  const kinds: ShapeKind[] = ['rect', 'ellipse', 'cylinder', 'rect', 'person'];
  const cols = Math.ceil(Math.sqrt(n));
  const out: Node[] = [];
  let order = 0;
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const type = kinds[i % kinds.length];
    const [w, h] = DEFAULT_SIZE[type];
    out.push({
      id: 's' + i,
      type,
      parentId: null,
      order: order++,
      x: c * 240 + (160 - w) / 2,
      y: r * 180 + (100 - h) / 2,
      w,
      h,
      label: (type === 'person' ? 'User ' : 'Service ') + i,
      style: DEFAULT_STYLE,
    });
    if (c > 0) {
      out.push({
        id: 'a' + i,
        type: 'arrow',
        parentId: null,
        order: order++,
        start: { nodeId: 's' + (i - 1) },
        end: { nodeId: 's' + i },
        route: 'straight',
        label: '',
        style: ARROW_STYLE,
      });
    }
  }
  return out;
}
