import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HARBOR } from '../world/harbor';
import { planHarbor } from '../world/harbor-plan';
import type { Breakwater, Places, Shelter } from '../world/places';
import { HARBOR_COLORS, makeHarborShapes } from './harbor-shapes';
import { makeUniformsForTest } from './harbor-shapes-test-helpers';

const BW: Breakwater = { id: 'bw-a', name: 'bw-a', pts: [[0, 0], [0, -28], [8, -42]], armor: 'right', light: { color: 'green', sec: 5 } };
const SH: Shelter = { id: 'sh', name: '대합실', x: 40, z: 40, dirDeg: 90 };
const gp = (b: Breakwater[], s: Shelter[]): Places => ({
  format: 'iiv-places', version: 1, start: { x: 0, z: 0, heading: 0 }, piers: [], viewpoints: [], labels: [], breakwaters: b, shelters: s,
});
const ground = (_x: number, z: number): number => (z > -2 ? 7 : -5);
/** 대합실은 비탈 위에 둔다(받침이 생긴다) */
const slope = (x: number, z: number): number => (z > -2 ? 6 + (x - 40) * 0.1 : -5);

const meshes = (g: THREE.Group): THREE.Mesh[] => g.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh);
const byName = (g: THREE.Group, name: string): THREE.Mesh | undefined => meshes(g).find((m) => m.name === name);

describe('항구 단순 도형', () => {
  it('배치가 비면 아무 덩어리도 만들지 않는다', () => {
    const s = makeHarborShapes(planHarbor(gp([], []), ground));
    expect(s.group.children).toHaveLength(0);
    expect(Object.values(s.triangles).every((n) => n === 0)).toBe(true);
  });

  it('방파제와 대합실이 있으면 이름이 정해진 덩어리가 한 모양씩 생긴다(그리기 5번)', () => {
    const s = makeHarborShapes(planHarbor(gp([BW], [SH]), slope));
    expect(meshes(s.group).map((m) => m.name).sort()).toEqual(['breakwater-armor', 'breakwater-caps', 'harbor-lights', 'harbor-solid', 'shelters']);
    for (const m of meshes(s.group)) {
      expect((m.material as THREE.MeshLambertMaterial).vertexColors).toBe(true);
      expect(m.geometry.getAttribute('position').count).toBe(m.geometry.getAttribute('normal').count);
      expect(m.geometry.getAttribute('color').count).toBe(m.geometry.getAttribute('position').count);
    }
  });

  it('방파제만 있으면 대합실 덩어리가, 대합실만 있으면 방파제 덩어리가 없다', () => {
    const only = makeHarborShapes(planHarbor(gp([BW], []), ground));
    expect(byName(only.group, 'shelters')).toBeUndefined();
    expect(byName(only.group, 'harbor-solid')).toBeDefined();
    const shelter = makeHarborShapes(planHarbor(gp([], [SH]), slope));
    expect(meshes(shelter.group).map((m) => m.name).sort()).toEqual(['harbor-solid', 'shelters']);
    const plain = makeHarborShapes(planHarbor(gp([{ ...BW, light: undefined, armor: 'none' }], []), ground));
    expect(byName(plain.group, 'harbor-lights')).toBeUndefined();
    expect(byName(plain.group, 'breakwater-armor')).toBeUndefined();
  });

  it('모든 삼각형의 바깥쪽이 덩어리 밖을 본다(감는 방향이 맞다)', () => {
    // 면마다 법선이 그 면이 속한 덩어리의 안쪽 한 점에서 멀어지는 쪽이어야 한다.
    // 덩어리를 합친 뒤에는 안쪽 점을 모르므로, 합치기 전의 작은 배치(방파제 하나, 대합실 하나)를 하나씩 넣어 본다.
    const plan = planHarbor(gp([BW], [SH]), slope);
    for (const part of [
      { ...plan, boxes: plan.boxes.slice(0, 1), drums: [], caps: [], armor: [], lights: [], shelters: [] },
      { ...plan, boxes: [], drums: plan.drums.slice(2), caps: [], armor: [], lights: [], shelters: [] },
      { ...plan, boxes: [], drums: [], caps: [], armor: plan.armor.slice(0, 1), lights: [], shelters: [] },
      { ...plan, boxes: [], drums: [], caps: [], armor: [], lights: plan.lights, shelters: [] },
      { ...plan, boxes: [], drums: [], caps: plan.caps.slice(0, 1), armor: [], lights: [], shelters: [] },
    ]) {
      const s = makeHarborShapes(part);
      const m = meshes(s.group)[0];
      const pos = m.geometry.getAttribute('position');
      const nor = m.geometry.getAttribute('normal');
      const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute);
      const c = box.getCenter(new THREE.Vector3());
      // 위를 보는 면은 중심보다 위에 있어야 한다. 옆 면은 중심에서 멀어져야 한다. 모든 삼각형을 확인한다.
      for (let i = 0; i < pos.count; i += 3) {
        const a = new THREE.Vector3().fromBufferAttribute(pos as THREE.BufferAttribute, i);
        const b = new THREE.Vector3().fromBufferAttribute(pos as THREE.BufferAttribute, i + 1);
        const d = new THREE.Vector3().fromBufferAttribute(pos as THREE.BufferAttribute, i + 2);
        const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
        const stored = new THREE.Vector3().fromBufferAttribute(nor as THREE.BufferAttribute, i);
        expect(n.dot(stored)).toBeGreaterThan(0.999); // 감는 방향과 법선이 같다
        const centroid = a.clone().add(b).add(d).multiplyScalar(1 / 3);
        // 바깥 쪽 점검: 법선 방향으로 조금 나간 점이 상자(경계) 밖이거나 중심에서 더 멀다
        const out = centroid.clone().addScaledVector(n, 0.01);
        expect(out.distanceTo(c)).toBeGreaterThanOrEqual(centroid.distanceTo(c) - 1e-6);
      }
    }
  });

  it('윗길 판의 위 높이가 5.6이고 두께 0.35다', () => {
    const s = makeHarborShapes(planHarbor(gp([{ ...BW, armor: 'none', light: undefined }], []), ground));
    const caps = byName(s.group, 'breakwater-caps')!;
    const box = new THREE.Box3().setFromObject(caps);
    expect(box.max.y).toBeCloseTo(HARBOR.CREST_Y, 6);
    expect(box.min.y).toBeCloseTo(HARBOR.CREST_Y - HARBOR.CAP_T, 6);
  });

  it('등대는 윗길에서 10.8 m 높이의 흰 원기둥이다', () => {
    const s = makeHarborShapes(planHarbor(gp([BW], []), ground));
    const box = new THREE.Box3().setFromObject(byName(s.group, 'harbor-lights')!);
    expect(box.min.y).toBeCloseTo(HARBOR.CREST_Y, 6);
    expect(box.max.y).toBeCloseTo(HARBOR.CREST_Y + HARBOR.LIGHT_H, 6);
    expect(box.max.x - box.min.x).toBeCloseTo(2.5, 1);
    const col = byName(s.group, 'harbor-lights')!.geometry.getAttribute('color');
    expect(new THREE.Color().fromBufferAttribute(col as THREE.BufferAttribute, 0).getHex()).toBe(new THREE.Color(HARBOR_COLORS.tower).getHex());
  });

  it('대합실의 벽은 앞이 열려 있고 가로 6 m, 높이는 바닥 + 3 m에 지붕이 얹힌다', () => {
    const s = makeHarborShapes(planHarbor(gp([], [SH]), (x) => 6 + 0 * x));
    const sh = byName(s.group, 'shelters')!;
    const box = new THREE.Box3().setFromObject(sh);
    expect(box.max.y).toBeCloseTo(6.05 + HARBOR.SHELTER_H + 0.25, 6);
    // 앞이 동쪽(+x)이므로 가로(6.0 + 지붕 여유 0.5)가 z 쪽, 세로가 x 쪽
    expect(box.max.z - box.min.z).toBeCloseTo(HARBOR.SHELTER_W + 0.5, 6);
    expect(box.max.x - box.min.x).toBeCloseTo(HARBOR.SHELTER_D + 0.5, 6);
    // 앞쪽 가운데(대합실 앞 1.5 m)에서 지붕 아래로 뻗은 선분이 벽에 걸리지 않는다
    const ray = new THREE.Raycaster(new THREE.Vector3(40 + 5, 6.05 + 1.5, 40), new THREE.Vector3(-1, 0, 0), 0, 12);
    const hits = ray.intersectObject(sh, false).filter((h) => h.object === sh);
    // 첫 충돌은 뒤 벽(앞에서 3.5 m 안쪽)이어야 하고 앞쪽 가까이에는 벽이 없다
    expect(hits[0].distance).toBeCloseTo(5 + HARBOR.SHELTER_D / 2 - 0.2, 4);
  });

  it('받침은 대합실 발자국보다 사방 0.2 m 넓고, 평평하면 없다', () => {
    const slopeShape = makeHarborShapes(planHarbor(gp([], [SH]), slope));
    const flatShape = makeHarborShapes(planHarbor(gp([], [SH]), () => 6));
    expect(slopeShape.triangles.solid).toBeGreaterThan(0);
    expect(flatShape.triangles.solid).toBe(0);
    expect(byName(flatShape.group, 'harbor-solid')).toBeUndefined();
  });

  it('몸통과 더미는 물에 젖는 띠를 입고(tide를 주면), 윗길 판·등대·대합실은 입지 않는다', () => {
    const tide = makeUniformsForTest();
    const s = makeHarborShapes(planHarbor(gp([BW], [SH]), slope), tide);
    const wet = (n: string): boolean => typeof (byName(s.group, n)!.material as THREE.Material).onBeforeCompile === 'function' && (byName(s.group, n)!.material as THREE.Material).customProgramCacheKey().includes('tidal');
    expect(wet('harbor-solid')).toBe(true);
    expect(wet('breakwater-armor')).toBe(true);
    expect(wet('breakwater-caps')).toBe(false);
    expect(wet('harbor-lights')).toBe(false);
    expect(wet('shelters')).toBe(false);
    // tide를 안 주면 젖는 띠가 없다
    const dry = makeHarborShapes(planHarbor(gp([BW], [SH]), slope));
    expect((byName(dry.group, 'harbor-solid')!.material as THREE.Material).customProgramCacheKey()).not.toContain('tidal');
  });

  it('삼각형 수가 설계 예산(코드로 만든 도형 약 800 + 쐐기·판·등대·대합실) 안이다', () => {
    const s = makeHarborShapes(planHarbor(gp([BW], [SH]), slope));
    const total = Object.values(s.triangles).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThan(6000);
    expect(s.triangles.solid).toBeLessThan(1000);
  });
});
