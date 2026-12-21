import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

function glb(path: string) {
  const data = readFileSync(path);
  expect(data.toString('ascii', 0, 4)).toBe('glTF');
  expect(data.readUInt32LE(4)).toBe(2);
  expect(data.readUInt32LE(8)).toBe(data.length);
  expect(data.toString('ascii', 16, 20)).toBe('JSON');
  const jsonLength = data.readUInt32LE(12);
  const doc = JSON.parse(data.toString('utf8', 20, 20 + jsonLength));
  const binOffset = 20 + jsonLength + 8;
  return { data, doc, binOffset };
}

describe('A007 mooring bollard', () => {
  const web = glb('public/models/mooring_bollard.glb');
  const master = glb('art/masters/mooring_bollard.glb');
  const rows = JSON.parse(readFileSync('art/manifest.json', 'utf8'));
  const row = rows.find((entry: { id: string }) => entry.id === 'mooring_bollard');

  it('keeps manifest and self-contained GLB data consistent', () => {
    for (const [asset, record] of [[web, row.web], [master, row.master]]) {
      expect(record.bytes).toBe(asset.data.length);
      expect(record.sha256).toBe(createHash('sha256').update(asset.data).digest('hex'));
      expect(record.images).toBe(asset.doc.images.length);
      expect(asset.doc.buffers.every((b: { uri?: string }) => b.uri === undefined)).toBe(true);
      expect(asset.doc.images.every((image: { uri?: string; bufferView?: number }) =>
        image.uri === undefined && Number.isInteger(image.bufferView))).toBe(true);
    }
    expect(web.data.length).toBeLessThanOrEqual(120 * 1024);
    expect(web.doc.nodes.map((n: {name: string}) => n.name)).toEqual(['LOD0', 'LOD1', 'LOD2']);
    expect(web.doc.scenes[0].nodes).toEqual([0, 1, 2]);
    expect(web.doc.materials).toHaveLength(1);
    expect(web.doc.meshes.map((m: { primitives: unknown[] }) => m.primitives.length)).toEqual([1, 1, 1]);
    expect(row.web.triangles).toEqual([664, 92, 32]);
    expect(row.master.triangles).toBe(1488);
  });

  it('keeps all LOD geometry inside the rope loops across their full height', () => {
    const { doc, data, binOffset } = web;
    const read = (index: number) => {
      const a = doc.accessors[index], v = doc.bufferViews[a.bufferView];
      const offset = binOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const num = a.type === 'VEC3' ? 3 : 1, step = a.componentType === 5126 ? 4 : 2;
      expect(v.byteStride ?? num * step).toBe(num * step);
      return Array.from({ length: a.count * num }, (_, i) =>
        a.componentType === 5126 ? data.readFloatLE(offset + i * step) : data.readUInt16LE(offset + i * step));
    };
    for (const [i, mesh] of doc.meshes.entries()) {
      const prim = mesh.primitives[0], p = read(prim.attributes.POSITION), idx = read(prim.indices);
      expect(idx.length / 3).toBe([664, 92, 32][i]);
      expect(p.every(Number.isFinite)).toBe(true);
      const y = p.filter((_: number, k: number) => k % 3 === 1);
      expect(Math.min(...y)).toBeCloseTo(0, 6);
      expect(Math.max(...y)).toBeCloseTo(.42, 6);
      let maxRadius = 0;
      for (let t = 0; t < idx.length; t += 3) {
        const v = idx.slice(t, t + 3).map((j: number) => p.slice(j * 3, j * 3 + 3));
        const keep = (x: number, z: number) => { maxRadius = Math.max(maxRadius, Math.hypot(x, z)); };
        for (const pt of v) if (pt[1] >= .217 && pt[1] <= .322) keep(pt[0], pt[2]);
        for (let edge = 0; edge < 3; edge++) {
          const a = v[edge], b = v[(edge + 1) % 3];
          for (const h of [.217, .322]) {
            const f = (h - a[1]) / (b[1] - a[1]);
            if (f > 0 && f < 1) keep(a[0] + f * (b[0] - a[0]), a[2] + f * (b[2] - a[2]));
          }
        }
      }
      expect(maxRadius).toBeLessThanOrEqual(.110001);
      expect(.113 * Math.cos(Math.PI / 20) - maxRadius).toBeGreaterThan(.0016);
    }
  });
});
