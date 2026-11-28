import RBush from 'rbush';
import type { Change, Id, Node, Store } from './model';
import { type Box, arrowPoints, boxOfPoints, shapeBox, unionBox } from './geometry';

export interface Item extends Box {
  id: Id;
}

/**
 * R-tree of every shape and arrow, kept in sync with the store. Used to find
 * what's on screen, what's under the cursor, and what to snap to.
 */
export class Spatial {
  private tree = new RBush<Item>();
  private items = new Map<Id, Item>();

  constructor(private store: Store) {
    store.subscribe((c) => this.onChange(c));
  }

  private make(n: Node): Item | null {
    if (n.type === 'group') return null;
    if (n.type === 'arrow') return { ...boxOfPoints(arrowPoints(this.store, n), 8), id: n.id };
    const b = shapeBox(n);
    if (n.type === 'person') b.maxY += 30; // label sits below the figure
    return { ...b, id: n.id };
  }

  private rebuild(): void {
    this.tree.clear();
    this.items.clear();
    const all: Item[] = [];
    for (const n of this.store.values()) {
      const it = this.make(n);
      if (!it) continue;
      all.push(it);
      this.items.set(it.id, it);
    }
    this.tree.load(all);
  }

  private onChange(c: Change): void {
    if (c.reset) return this.rebuild();
    const ids = new Set(c.ids);
    // arrows attached to a changed shape move with it
    for (const id of c.ids) {
      const arrows = this.store.arrowsByNode.get(id);
      if (arrows) for (const a of arrows) ids.add(a);
    }
    for (const id of ids) {
      const old = this.items.get(id);
      if (old) {
        this.tree.remove(old);
        this.items.delete(id);
      }
      const n = this.store.get(id);
      const it = n && this.make(n);
      if (it) {
        this.tree.insert(it);
        this.items.set(id, it);
      }
    }
  }

  search(b: Box): Id[] {
    return this.tree.search(b).map((i) => i.id);
  }

  searchItems(b: Box): Item[] {
    return this.tree.search(b);
  }

  bounds(): Box | null {
    let b: Box | null = null;
    for (const it of this.items.values()) b = unionBox(b, it);
    return b;
  }
}
