import { describe, expect, it } from 'vitest';
import { arrowPoints, resizeBox, slideSegment } from '../src/geometry';
import { arrow, storeOf } from './helpers';

const box = { minX: 0, minY: 0, maxX: 200, maxY: 100 };

describe('resizeBox keeping the ratio', () => {
  it('scales from the opposite corner by the further-dragged side', () => {
    expect(resizeBox(box, 'se', { x: 300, y: 120 }, 10, true)).toEqual({ minX: 0, minY: 0, maxX: 300, maxY: 150 });
    expect(resizeBox(box, 'nw', { x: 100, y: -100 }, 10, true)).toEqual({ minX: -200, minY: -100, maxX: 200, maxY: 100 });
  });

  it('scales the other axis about the centre when dragging an edge', () => {
    expect(resizeBox(box, 's', { x: 999, y: 200 }, 10, true)).toEqual({ minX: -100, minY: 0, maxX: 300, maxY: 200 });
  });

  it('never shrinks the shorter side below the minimum', () => {
    expect(resizeBox(box, 'se', { x: -50, y: -50 }, 10, true)).toEqual({ minX: 0, minY: 0, maxX: 20, maxY: 10 });
  });
});

describe('dragging elbow segments', () => {
  const routeAfter = (bx: number, by: number, i: number, at: number) => {
    const s = storeOf(['a', 'b']);
    s.update('b', { x: bx, y: by });
    const a = { ...arrow('f', 'a', 'b'), route: 'elbow' as const };
    return arrowPoints(s, { ...a, bends: slideSegment(arrowPoints(s, a), i, at) });
  };

  it('moves the middle segment and keeps the ends on their shapes', () => {
    expect(routeAfter(200, 100, 1, 170)).toEqual([
      { x: 104, y: 25 }, { x: 170, y: 25 }, { x: 170, y: 125 }, { x: 196, y: 125 },
    ]);
  });

  it('takes a straight run round over the top of both shapes', () => {
    expect(routeAfter(200, 0, 0, -40)).toEqual([
      { x: 50, y: -4 }, { x: 50, y: -40 }, { x: 150, y: -40 }, { x: 250, y: -40 }, { x: 250, y: -4 },
    ]);
  });
});
