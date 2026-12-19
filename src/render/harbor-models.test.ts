import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HARBOR_MODEL_IDS } from '../world/harbor-plan';
import { MODEL_NAMES } from './model-library';

/**
 * 항구 모델 네 종류(F-3)의 크기 약속(항구 상세 설계서 7-2).
 * 삼각형은 [근경, 중경, 원경] 상한이고, 웹 파일 크기는 목표(KB)다. 네 파일의 합은 560 KB 안이어야 한다.
 */
const SPEC = {
  breakwater_cap: { tris: [300, 120, 20], kb: 110, size: [3.0, 0.35, 3.0] },
  breakwater_armor: { tris: [480, 200, 40], kb: 130, size: [2.4, 3.6, 3.0] },
  harbor_light: { tris: [1200, 350, 80], kb: 150, size: [6.0, 10.8, 6.0] },
  waiting_shelter: { tris: [1500, 450, 80], kb: 170, size: [6.0, 3.0, 3.5] },
} as const;
const SUM_KB = 560;
/** 크기 허용 오차(m): 가로·길이 0.5, 높이 0.3. 테트라포드 다리가 가장자리 밖으로 조금 나가는 것을 받아 준다 */
const TOL = { x: 0.5, y: 0.3, z: 0.5 };

interface Glb {
  json: {
    nodes: { name?: string; mesh?: number; scale?: number[] }[];
    meshes: { primitives: { indices?: number; material?: number; attributes: { POSITION: number } }[] }[];
    accessors: { count: number; min?: number[]; max?: number[] }[];
    materials: unknown[];
    images: { mimeType: string; bufferView: number }[];
    bufferViews: { byteOffset?: number; byteLength: number }[];
  };
  bin: number;
  bytes: Buffer;
}

function read(path: string): Glb {
  const bytes = readFileSync(path);
  const bin = 20 + bytes.readUInt32LE(12);
  return { json: JSON.parse(bytes.toString('utf8', 20, bin)), bin, bytes };
}

const lod = (g: Glb, level: number) => {
  const node = g.json.nodes.find((n) => n.name === 'LOD' + level);
  expect(node, `LOD${level}`).toBeDefined();
  return g.json.meshes[node!.mesh!];
};
const triangles = (g: Glb, level: number): number =>
  lod(g, level).primitives.reduce((sum, p) => sum + g.json.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);

/** 원본은 LOD 이름이 없다. 모든 메시의 삼각형을 더한다 */
const allTriangles = (g: Glb): number =>
  g.json.meshes.reduce((sum, m) => sum + m.primitives.reduce((t, p) => t + g.json.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0), 0);

/** JPEG의 SOF 표지에서 가로 세로 픽셀을 읽는다 */
function jpegSize(g: Glb, image: number): [number, number] {
  const view = g.json.bufferViews[g.json.images[image].bufferView];
  const at = g.bin + 8 + (view.byteOffset ?? 0);
  let i = at + 2;
  while (i < at + view.byteLength) {
    const marker = g.bytes.readUInt16BE(i);
    const len = g.bytes.readUInt16BE(i + 2);
    if (marker >= 0xffc0 && marker <= 0xffcf && marker !== 0xffc4 && marker !== 0xffc8 && marker !== 0xffcc) {
      return [g.bytes.readUInt16BE(i + 7), g.bytes.readUInt16BE(i + 5)];
    }
    i += 2 + len;
  }
  throw new Error('JPEG SOF 표지가 없다');
}

describe('항구 모델 4종(F-3)', () => {
  it('항구 모델 이름이 모델 목록에 모두 있고 목록에서 12종 뒤에 이어진다', () => {
    expect([...HARBOR_MODEL_IDS]).toEqual(Object.keys(SPEC));
    expect(MODEL_NAMES.slice(12, 16)).toEqual([...HARBOR_MODEL_IDS]);
  });

  it.each(HARBOR_MODEL_IDS)('%s: 삼각형 수가 목표 안이고 단계마다 줄며, 단계마다 메시와 재질이 하나다', (id) => {
    const web = read(`public/models/${id}.glb`);
    const tri = [0, 1, 2].map((level) => triangles(web, level));
    tri.forEach((n, level) => expect(n, `LOD${level}`).toBeLessThanOrEqual(SPEC[id].tris[level]));
    expect(tri[0]).toBeGreaterThan(tri[1]);
    expect(tri[1]).toBeGreaterThan(tri[2]);
    expect(tri[2]).toBeGreaterThan(0);
    for (const level of [0, 1, 2]) {
      const mesh = lod(web, level);
      expect(mesh.primitives).toHaveLength(1);
      expect(mesh.primitives[0].material).toBe(0);
    }
    expect(web.json.materials).toHaveLength(1);
    // 뒤집힌(음수 배율) 모델은 쓰지 않는다
    for (const node of web.json.nodes) expect((node.scale ?? [1, 1, 1]).every((v) => v > 0)).toBe(true);
  });

  it.each(HARBOR_MODEL_IDS)('%s: 원본이 웹용보다 자세하고 그림 크기가 원본 1024, 웹 336이다', (id) => {
    const master = read(`art/masters/${id}.glb`);
    const web = read(`public/models/${id}.glb`);
    expect(allTriangles(master)).toBeGreaterThan(triangles(web, 0));
    expect(master.json.images.length).toBeGreaterThan(0);
    for (let i = 0; i < master.json.images.length; i++) expect(jpegSize(master, i)).toEqual([1024, 1024]);
    for (let i = 0; i < web.json.images.length; i++) expect(jpegSize(web, i)).toEqual([336, 336]);
    expect(web.bytes.length).toBeLessThan(SPEC[id].kb * 1024);
  });

  it.each(HARBOR_MODEL_IDS)('%s: 가장 자세한 단계의 크기와 원점이 7-2의 약속 안이다', (id) => {
    const web = read(`public/models/${id}.glb`);
    const box = lod(web, 0).primitives.map((p) => web.json.accessors[p.attributes.POSITION]);
    const min = [0, 1, 2].map((a) => Math.min(...box.map((b) => b.min![a])));
    const max = [0, 1, 2].map((a) => Math.max(...box.map((b) => b.max![a])));
    const [w, h, l] = SPEC[id].size;
    if (id === 'breakwater_cap') {
      // 원점은 윗면 가운데
      expect(min[0]).toBeCloseTo(-w / 2, 2); expect(max[0]).toBeCloseTo(w / 2, 2);
      expect(min[1]).toBeCloseTo(-h, 2); expect(max[1]).toBeCloseTo(0, 2);
      expect(min[2]).toBeCloseTo(-l / 2, 2); expect(max[2]).toBeCloseTo(l / 2, 2);
    } else if (id === 'breakwater_armor') {
      // 원점은 안쪽 가장자리 가운데의 윗면, 바깥이 +X, 아래로 3.6 m
      expect(max[1]).toBeLessThanOrEqual(TOL.y);
      expect(max[1]).toBeGreaterThan(-0.3);
      expect(min[1]).toBeGreaterThanOrEqual(-h - TOL.y);
      expect(min[1]).toBeLessThan(-h + 0.5);
      expect(min[0]).toBeGreaterThanOrEqual(-TOL.x);
      expect(max[0]).toBeGreaterThan(w - 0.5);
      expect(max[0]).toBeLessThanOrEqual(w + TOL.x);
      expect(Math.max(-min[2], max[2])).toBeLessThanOrEqual(l / 2 + TOL.z);
    } else if (id === 'harbor_light') {
      // 원점은 받침 윗면 가운데. 받침 지름 6.0, 키 10.8
      expect(max[0]).toBeCloseTo(w / 2, 1); expect(min[0]).toBeCloseTo(-w / 2, 1);
      expect(max[2]).toBeCloseTo(l / 2, 1); expect(min[2]).toBeCloseTo(-l / 2, 1);
      expect(max[1]).toBeCloseTo(h, 1);
      expect(min[1]).toBeGreaterThanOrEqual(-0.5);
    } else {
      // 원점은 바닥 가운데. 열린 앞면이 +Z
      expect(max[0]).toBeCloseTo(w / 2, 1); expect(min[0]).toBeCloseTo(-w / 2, 1);
      expect(min[1]).toBeGreaterThanOrEqual(-0.01);
      expect(max[1]).toBeLessThanOrEqual(h + 0.01);
      expect(max[1]).toBeGreaterThan(h - 0.2);
      expect(Math.max(-min[2], max[2])).toBeLessThanOrEqual(l / 2 + TOL.z);
    }
  });

  it('웹용 네 파일의 합이 560 KB 안이고 합친 근경 삼각형이 3,480개 이하다', () => {
    const sum = HARBOR_MODEL_IDS.reduce((s, id) => s + statSync(`public/models/${id}.glb`).size, 0);
    expect(sum).toBeLessThan(SUM_KB * 1024);
    const near = HARBOR_MODEL_IDS.reduce((s, id) => s + triangles(read(`public/models/${id}.glb`), 0), 0);
    expect(near).toBeLessThanOrEqual(3480);
  });

  it('기록장(art/manifest.json)이 16종을 모두 담고 파일의 해시가 그대로다(기존 12종이 바뀌지 않았다)', () => {
    const manifest: { id: string; master: { path: string; sha256: string }; web: { path: string; sha256: string; triangles: number[] } }[] =
      JSON.parse(readFileSync('art/manifest.json', 'utf8'));
    expect(manifest.map((m) => m.id).sort()).toEqual([...MODEL_NAMES].sort());
    for (const m of manifest) {
      for (const f of [m.master, m.web]) {
        expect(createHash('sha256').update(readFileSync(f.path)).digest('hex'), f.path).toBe(f.sha256);
      }
    }
    for (const id of HARBOR_MODEL_IDS) {
      const m = manifest.find((x) => x.id === id)!;
      expect(m.web.triangles).toEqual([0, 1, 2].map((level) => triangles(read(`public/models/${id}.glb`), level)));
    }
  });
});
