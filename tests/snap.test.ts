import { describe, expect, it } from 'vitest';
import { alignDeltas, distributeDeltas, gridSnap, guidesFor, smartSnap } from '../src/snap';

const box = (minX: number, minY: number, w = 100, h = 50) => ({ minX, minY, maxX: minX + w, maxY: minY + h });

describe('snapping', () => {
  it('rounds to the grid', () => {
    expect(gridSnap(29, 20)).toBe(20);
    expect(gridSnap(31, 20)).toBe(40);
    expect(gridSnap(-11, 20)).toBe(-20);
  });

  it('finds the smallest correction to line up edges or centres', () => {
    const other = box(200, 300);
    // our left edge is 3 away from the other's left edge
    expect(smartSnap(box(203, 0), [other], 6).dx).toBe(-3);
    // centres: ours 252, theirs 250
    expect(smartSnap(box(202, 0), [other], 6).dx).toBe(-2);
    expect(smartSnap(box(220, 0), [other], 6).dx).toBeNull();
  });

  it('reports a guide only where lines actually match', () => {
    const g = guidesFor(box(200, 0), [box(200, 300)]);
    expect(g.some((l) => l.axis === 'x' && l.at === 200)).toBe(true);
    expect(g.some((l) => l.axis === 'y')).toBe(false);
  });
});

describe('align and distribute', () => {
  it('aligns left and centre', () => {
    const boxes = [box(0, 0), box(50, 100, 200)];
    expect(alignDeltas(boxes, 'left')).toEqual([{ x: 0, y: 0 }, { x: -50, y: 0 }]);
    // span 0..250, centre 125
    expect(alignDeltas(boxes, 'centerX')).toEqual([{ x: 75, y: 0 }, { x: -25, y: 0 }]);
  });

  it('spaces three boxes evenly', () => {
    const boxes = [box(0, 0), box(130, 0), box(400, 0)];
    // span 0..500, sizes 300, two gaps of 100
    expect(distributeDeltas(boxes, 'x').map((d) => d.x)).toEqual([0, 70, 0]);
  });
});
