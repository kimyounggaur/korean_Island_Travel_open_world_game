import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SIZE_LIMIT_BYTES } from '../../scripts/lib/audit';
import { detail, MODEL_NAMES } from './model-library';

interface Model {
  asset: { version: string };
  buffers: { byteLength: number; uri?: string }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
  images: { uri?: string; bufferView: number; mimeType: string }[];
  nodes: { name?: string; mesh?: number; children?: number[]; skin?: number }[];
  meshes: { primitives: { indices?: number; attributes: { POSITION: number } }[] }[];
  accessors: { count: number }[];
  skins: { joints: number[] }[];
  animations: { name: string; channels: unknown[]; samplers: { input: number }[] }[];
}

// GLB 2.0은 헤더, JSON 청크, 바이너리 청크 순서다. 외부 파일을 참조하면 오프라인에서 깨진다.
function readModel(path: string): Model {
  const b = readFileSync(path);
  expect(b.toString('ascii', 0, 4)).toBe('glTF');
  expect(b.readUInt32LE(4)).toBe(2);
  expect(b.readUInt32LE(8)).toBe(b.length);
  expect(b.toString('ascii', 16, 20)).toBe('JSON');
  const bin = 20 + b.readUInt32LE(12);
  const model: Model = JSON.parse(b.toString('utf8', 20, bin));
  expect(model.asset.version).toBe('2.0');
  expect(b.toString('ascii', bin + 4, bin + 8)).toBe('BIN\0');
  const bytes = b.readUInt32LE(bin);
  expect(bin + 8 + bytes).toBe(b.length);
  expect(model.buffers).toHaveLength(1);
  expect(model.buffers[0].uri).toBeUndefined();
  const length = model.buffers[0].byteLength;
  expect(bytes - length).toBeOneOf([0, 1, 2, 3]);
  expect(model.bufferViews.every(v => v.buffer === 0 && v.byteLength > 0 &&
    (v.byteOffset ?? 0) >= 0 && (v.byteOffset ?? 0) + v.byteLength <= length)).toBe(true);
  expect(model.images.length).toBeGreaterThan(0);
  for (const image of model.images) {
    expect(image.uri).toBeUndefined();
    const start = bin + 8 + (model.bufferViews[image.bufferView].byteOffset ?? 0);
    expect(b.readUInt16BE(start)).toBe(image.mimeType === 'image/png' ? 0x8950 : 0xffd8);
  }
  return model;
}

describe('섬항해록 3D 모델', () => {
  it.each(MODEL_NAMES)('%s 원본과 웹 파일은 독립적으로 읽히며 먼 모델일수록 가볍다', id => {
    const master = readModel(`art/masters/${id}.glb`);
    const web = readModel(`public/models/${id}.glb`);
    function triangles(n: number): number {
      const node = web.nodes[n];
      const parts = node.mesh === undefined ? [] : web.meshes[node.mesh].primitives;
      const own = parts.reduce((sum, p) => sum + web.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
      return own + (node.children ?? []).reduce((sum, child) => sum + triangles(child), 0);
    }
    const [near, mid, far] = [0, 1, 2].map(level => {
      const n = web.nodes.findIndex(node => node.name === 'LOD' + level);
      expect(n).toBeGreaterThanOrEqual(0);
      if (id !== 'coastal_boat' && id !== 'traveler') expect(web.meshes[web.nodes[n].mesh!].primitives).toHaveLength(1);
      if (id === 'traveler') expect(web.nodes[n].skin).toBe(0);
      return triangles(n);
    });
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    if (id === 'coastal_boat') expect(web.nodes.some(n => n.name?.startsWith('Pennant'))).toBe(true);
    if (id === 'traveler') for (const model of [master, web]) {
      expect(model.skins[0].joints.length).toBeGreaterThan(0);
      expect(model.animations.map(a => a.name).sort()).toEqual(['Camera', 'Idle', 'Wade', 'Walk']);
      for (const clip of model.animations) {
        expect(clip.channels.length).toBeGreaterThan(0);
        expect(clip.samplers.some(s => model.accessors[s.input].count > 1)).toBe(true);
      }
    }
  });

  it('웹용 12종은 전체 배포 용량 목표 안에 들어간다', () => {
    expect(new Set(MODEL_NAMES).size).toBe(12);
    expect(MODEL_NAMES.reduce((sum, id) => sum + statSync(`public/models/${id}.glb`).size, 0)).toBeLessThan(SIZE_LIMIT_BYTES);
  });

  it('두 경계에서 7% 안쪽의 흔들림을 무시하며 큰 이동은 한 번에 반영한다', () => {
    const lod = (distance: number, previous?: number) => detail(distance, 10, 100, previous);
    expect([lod(9), lod(10), lod(100)]).toEqual([0, 1, 2]);
    expect([lod(10.6, 0), lod(10.8, 0), lod(9.4, 1), lod(9.2, 1)]).toEqual([0, 1, 1, 0]);
    expect([lod(106, 1), lod(108, 1), lod(94, 2), lod(92, 2)]).toEqual([1, 2, 2, 1]);
    expect([lod(150, 0), lod(1, 2)]).toEqual([2, 0]);
  });
});
