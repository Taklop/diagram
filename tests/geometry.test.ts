import { describe, expect, it } from 'vitest';
import { resizeBox } from '../src/geometry';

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
