import { describe, expect, it } from 'vitest';
import { collect, deleteItems, groupItems, insertNodes, reorder, scaleItems, translate, ungroup } from '../src/ops';
import { arrow, storeOf } from './helpers';
import { DEFAULT_STYLE, type ShapeNode } from '../src/model';

describe('reorder at one level', () => {
  it('moves an item one step forward and back', () => {
    const s = storeOf();
    s.transact(() => reorder(s, ['b'], 'forward'));
    expect(s.childIds(null)).toEqual(['a', 'c', 'b', 'd']);
    s.transact(() => reorder(s, ['b'], 'backward'));
    expect(s.childIds(null)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('moves a block of items together', () => {
    const s = storeOf();
    s.transact(() => reorder(s, ['a', 'b'], 'forward'));
    expect(s.childIds(null)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('sends to front and back keeping relative order', () => {
    const s = storeOf();
    s.transact(() => reorder(s, ['c', 'a'], 'front'));
    expect(s.childIds(null)).toEqual(['b', 'd', 'a', 'c']);
    s.transact(() => reorder(s, ['d'], 'back'));
    expect(s.childIds(null)).toEqual(['d', 'b', 'a', 'c']);
  });

  it('reports when nothing can move', () => {
    const s = storeOf();
    expect(s.transact(() => reorder(s, ['d'], 'forward'))).toBe(false);
    expect(s.transact(() => reorder(s, ['a'], 'back'))).toBe(false);
  });
});

describe('groups', () => {
  it('group takes the slot of the frontmost item and keeps inner order', () => {
    const s = storeOf();
    const g = s.transact(() => groupItems(s, ['c', 'a']))!;
    expect(s.childIds(null)).toEqual(['b', g, 'd']);
    expect(s.childIds(g)).toEqual(['a', 'c']);
  });

  it('moving the group moves it as a whole; children keep their order', () => {
    const s = storeOf();
    const g = s.transact(() => groupItems(s, ['a', 'b']))!;
    s.transact(() => reorder(s, [g], 'front'));
    expect(s.childIds(null)).toEqual(['c', 'd', g]);
    expect(s.childIds(g)).toEqual(['a', 'b']);
  });

  it('reordering inside a group does not move the group', () => {
    const s = storeOf();
    const g = s.transact(() => groupItems(s, ['a', 'b']))!;
    s.transact(() => reorder(s, ['a'], 'forward'));
    expect(s.childIds(g)).toEqual(['b', 'a']);
    expect(s.childIds(null)).toEqual([g, 'c', 'd']);
    // already at the front of the group: stops there
    expect(s.transact(() => reorder(s, ['a'], 'forward'))).toBe(false);
  });

  it('draw order follows the tree', () => {
    const s = storeOf();
    const g = s.transact(() => groupItems(s, ['a', 'b']))!;
    s.transact(() => reorder(s, [g], 'front'));
    expect(s.drawOrder().list).toEqual(['c', 'd', 'a', 'b']);
  });

  it('ungroup puts children back in the group’s place', () => {
    const s = storeOf();
    const g = s.transact(() => groupItems(s, ['b', 'c']))!;
    s.transact(() => reorder(s, ['b'], 'front'));
    const kids = s.transact(() => ungroup(s, [g]));
    expect(kids).toEqual(['c', 'b']);
    expect(s.childIds(null)).toEqual(['a', 'c', 'b', 'd']);
    expect(s.get(g)).toBeUndefined();
  });

  it('translating a group moves every child', () => {
    const s = storeOf();
    const g = s.transact(() => groupItems(s, ['a', 'b']))!;
    s.transact(() => translate(s, [g], 10, 5));
    expect((s.get('a') as ShapeNode).x).toBe(10);
    expect((s.get('b') as ShapeNode).y).toBe(5);
    expect((s.get('c') as ShapeNode).x).toBe(400);
  });
});

describe('undo', () => {
  it('undoes and redoes a grouping in one step', () => {
    const s = storeOf();
    const g = s.transact(() => groupItems(s, ['a', 'b']))!;
    expect(s.undo()).toBe(true);
    expect(s.get(g)).toBeUndefined();
    expect(s.childIds(null)).toEqual(['a', 'b', 'c', 'd']);
    expect(s.redo()).toBe(true);
    expect(s.childIds(g)).toEqual(['a', 'b']);
  });

  it('merges a drag into one undo step', () => {
    const s = storeOf();
    s.begin();
    for (let i = 1; i <= 10; i++) {
      s.update('a', { x: i * 10 });
      s.emit();
    }
    s.commit();
    expect((s.get('a') as ShapeNode).x).toBe(100);
    s.undo();
    expect((s.get('a') as ShapeNode).x).toBe(0);
    expect(s.undo()).toBe(false);
  });
});

describe('delete and copy', () => {
  it('arrows attached to a deleted shape keep a free end', () => {
    const s = storeOf(['a', 'b']);
    s.transact(() => s.put(arrow('x', 'a', 'b', 2)));
    s.transact(() => deleteItems(s, ['b']));
    const a = s.get('x');
    expect(a?.type).toBe('arrow');
    if (a?.type === 'arrow') {
      expect(a.start).toEqual({ nodeId: 'a' });
      expect('nodeId' in a.end).toBe(false);
    }
    expect(s.arrowsByNode.get('b')?.size ?? 0).toBe(0);
  });

  it('deleting the last child removes the empty group', () => {
    const s = storeOf();
    const g = s.transact(() => groupItems(s, ['a', 'b']))!;
    s.transact(() => deleteItems(s, ['a', 'b']));
    expect(s.get(g)).toBeUndefined();
  });

  it('paste gives new ids, keeps groups and re-links arrows inside the copy', () => {
    const s = storeOf(['a', 'b']);
    s.transact(() => s.put(arrow('x', 'a', 'b', 2)));
    const g = s.transact(() => groupItems(s, ['a', 'b', 'x']))!;
    const nodes = collect(s, [g]);
    const top = s.transact(() => insertNodes(s, nodes, null, 20, 20));
    expect(top).toHaveLength(1);
    const kids = s.childIds(top[0]);
    expect(kids).toHaveLength(3);
    const copyA = s.get(kids[0]) as ShapeNode;
    expect(copyA.x).toBe(20);
    const copyArrow = kids.map((id) => s.get(id)).find((n) => n?.type === 'arrow');
    expect(copyArrow && copyArrow.type === 'arrow' && 'nodeId' in copyArrow.start && kids.includes(copyArrow.start.nodeId)).toBe(true);
  });
});

describe('scaling a group', () => {
  it('scales shapes and free arrow ends, moves text without resizing it', () => {
    const s = storeOf(['a', 'b']); // a at 0,0 and b at 200,0, both 100x50
    s.put({ id: 't', type: 'text', parentId: null, order: 2, x: 140, y: 10, w: 20, h: 10, label: 't', style: DEFAULT_STYLE });
    s.put({ ...arrow('f', 'a', 'b', 3), end: { x: 300, y: 50 } });
    const orig = ['a', 'b', 't', 'f'].map((id) => s.get(id)!);
    scaleItems(s, orig, { minX: 0, minY: 0, maxX: 300, maxY: 50 }, { minX: 0, minY: 0, maxX: 600, maxY: 100 });
    expect(s.get('b')).toMatchObject({ x: 400, y: 0, w: 200, h: 100 });
    expect(s.get('t')).toMatchObject({ x: 290, y: 25, w: 20, h: 10 });
    expect(s.get('f')).toMatchObject({ start: { nodeId: 'a' }, end: { x: 600, y: 100 } });
  });
});

describe('ungrouping every group', () => {
  it('frees items from nested groups whichever group goes first', () => {
    const s = storeOf();
    const inner = s.transact(() => groupItems(s, ['a', 'b']))!;
    const outer = s.transact(() => groupItems(s, [inner, 'c']))!;
    s.transact(() => ungroup(s, [inner, outer]));
    expect([...s.values()].some((n) => n.type === 'group')).toBe(false);
    expect(s.childIds(null)).toEqual(['a', 'b', 'c', 'd']);
  });
});
