import { describe, expect, it } from 'vitest';
import { unzip, zip } from '../src/zip';

const entries = [
  { name: 'Flow.json', text: '{"app":"diagram","version":1,"nodes":[]}' },
  { name: 'Größe ✓.json', text: '{"label":"naïve – ünïcode"}' },
];

describe('zip', () => {
  it('reads back what it writes, names and text intact', async () => {
    const blob = zip(entries);
    expect(await unzip(await blob.arrayBuffer())).toEqual(entries);
  });

  it('reads deflated entries, as zips made by other tools have', async () => {
    // Swap the stored entry for a deflated one by hand: method 8, compressed size, data.
    const text = '{"nodes":[' + '{"id":"a"},'.repeat(200) + '{}]}';
    const raw = new TextEncoder().encode(text);
    const deflated = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const stored = new Uint8Array(await zip([{ name: 'a.json', text }]).arrayBuffer());
    const local = stored.slice(0, 30 + 6);
    const dir = stored.slice(30 + 6 + raw.length, stored.length - 22);
    const end = stored.slice(stored.length - 22);
    const lv = new DataView(local.buffer), dv = new DataView(dir.buffer), ev = new DataView(end.buffer);
    lv.setUint16(8, 8, true);
    lv.setUint32(18, deflated.length, true);
    dv.setUint16(10, 8, true);
    dv.setUint32(20, deflated.length, true);
    ev.setUint32(16, local.length + deflated.length, true);
    const buf = await new Blob([local, deflated, dir, end]).arrayBuffer();
    expect(await unzip(buf)).toEqual([{ name: 'a.json', text }]);
  });

  it('rejects files that are not zips', async () => {
    await expect(unzip(new TextEncoder().encode('not a zip at all, just text').buffer)).rejects.toThrow(/not a zip/);
  });
});
