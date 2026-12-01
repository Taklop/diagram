import { describe, expect, it } from 'vitest';
import { Store } from '../src/model';
import { parseDoc, serialize, toSVG } from '../src/io';
import { groupItems } from '../src/ops';
import { benchNodes } from '../src/bench';
import { arrow, storeOf } from './helpers';

const wrap = (t: string) => t.split('\n');

describe('JSON', () => {
  it('round-trips a document with groups and arrows', () => {
    const s = storeOf(['a', 'b', 'c']);
    s.transact(() => s.put(arrow('x', 'a', 'b', 3)));
    s.transact(() => groupItems(s, ['a', 'b']));
    const copy = new Store();
    copy.load(parseDoc(serialize(s)));
    expect([...copy.values()]).toEqual([...s.values()]);
    expect(copy.drawOrder().list).toEqual(s.drawOrder().list);
  });

  it('rejects files that are not diagrams', () => {
    expect(() => parseDoc('nope')).toThrow(/not valid JSON/);
    expect(() => parseDoc('{"foo":1}')).toThrow(/not a diagram/);
    expect(() => parseDoc('{"version":1,"nodes":[{"id":"a","type":"rect","order":0}]}')).toThrow(/position/);
  });

  it('repairs references to missing items', () => {
    const doc = {
      version: 1,
      nodes: [
        { id: 'a', type: 'rect', parentId: 'gone', order: 0, x: 0, y: 0, w: 10, h: 10 },
        { id: 'x', type: 'arrow', parentId: null, order: 1, start: { nodeId: 'a' }, end: { nodeId: 'missing' } },
      ],
    };
    const [a, x] = parseDoc(JSON.stringify(doc));
    expect(a.parentId).toBeNull();
    expect(x.type === 'arrow' && 'nodeId' in x.end).toBe(false);
  });
});

describe('SVG', () => {
  it('draws every shape and arrow', () => {
    const s = storeOf(['a', 'b']);
    s.transact(() => s.put(arrow('x', 'a', 'b', 2)));
    const svg = toSVG(s, wrap)!;
    expect(svg.startsWith('<svg')).toBe(true);
    // 2 outlines + arrow line + arrowhead
    expect(svg.match(/<path/g)).toHaveLength(4);
    expect(svg).toContain('>a</tspan>');
  });

  it('draws only the chosen items, sized to them', () => {
    const s = storeOf(['a', 'b']);
    s.transact(() => s.put(arrow('x', 'a', 'b', 2)));
    const all = toSVG(s, wrap)!;
    const one = toSVG(s, wrap, 'light', new Set(['b']))!;
    expect(one.match(/<path/g)).toHaveLength(1);
    expect(one).toContain('>b</tspan>');
    expect(one).not.toContain('>a</tspan>');
    const width = (svg: string) => Number(/width="([\d.]+)"/.exec(svg)![1]);
    expect(width(one)).toBeLessThan(width(all));
  });

  it('keeps arrow heads and weight through a file and draws them', () => {
    const s = storeOf(['a', 'b']);
    const a = arrow('x', 'a', 'b', 2);
    s.transact(() => s.put({ ...a, heads: 'both', style: { ...a.style, weight: 'l', dash: true } }));
    const copy = new Store();
    copy.load(parseDoc(serialize(s)));
    const svg = toSVG(copy, wrap)!;
    // 2 outlines + arrow line + a head at each end
    expect(svg.match(/<path/g)).toHaveLength(5);
    expect(svg).toContain('stroke-width="4.5"');
    expect(svg).toContain('stroke-dasharray="18 13.5"');
  });

  it('returns null for an empty document', () => {
    expect(toSVG(new Store(), wrap)).toBeNull();
  });
});

describe('bench', () => {
  it('builds n shapes plus arrows between row neighbours', () => {
    const nodes = benchNodes(100);
    expect(nodes.filter((n) => n.type !== 'arrow')).toHaveLength(100);
    expect(nodes.filter((n) => n.type === 'arrow')).toHaveLength(90);
  });
});
