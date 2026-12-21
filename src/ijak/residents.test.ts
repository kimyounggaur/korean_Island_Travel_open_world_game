import { describe, expect, it } from 'vitest';
import { Mesh, Vector3, type MeshStandardMaterial, type BufferAttribute } from 'three';
import { IjakScene } from '../render/ijak-scene';
import { TIDE_RESIDENT_T } from '../ui/texts';
import type { TidePhase } from '../tide/reading';
import type { IjakLayout, IjakZoneId } from './layout';
import {
  RESIDENTS, ResidentSpeech, isResidentLineId, placeResident, residentLine, residentPose, residentTarget,
  type ResidentId, type Speaker,
} from './residents';

const zone = (id: IjakZoneId, x: number) => ({ x, y: 8, z: 0, id, name: id, radius: 4 });
const layout: IjakLayout = {
  rampEnd: zone('plaza', 0), bridgeWalkable: false, routes: [],
  zones: { plaza: zone('plaza', 0), music: zone('music', 100), village: zone('village', 150),
    forest: zone('forest', 250), largeBeach: zone('largeBeach', 350), smallBeach: zone('smallBeach', 450) },
};
const spot = (x: number) => ({ x, y: 8, z: 0, valid: true });
const spots = { doyun: spot(1), chorong: spot(99), sol: spot(2), haneul: spot(350), haneulFallback: spot(450) };
const ground = () => 8;
function target(id: ResidentId, phase: TidePhase = 'low', hour = 9) {
  return residentTarget(layout, spots, ground, id, hour, phase, 0, true)!;
}

describe('V01–02 물때와 검증한 자리', () => {
  it('보이는 시각은 이동을 보류해도 지킨다', () => {
    for (const {id} of RESIDENTS) {
      const always = id === 'yeonok' || id === 'sol';
      for (const h of [4 - 1 / 60, 4, 7 - 1 / 60, 7, 20 - 1 / 60, 20]) {
        const at = target(id, 'low', h), current = target(id, 'high', 8);
        const placed = placeResident(current, at, current, at, false);
        expect(placed.visible).toBe(always || (h >= 4 && h < 20));
        expect(placed.station).toBe(current.station);
      }
    }
  });

  it('물때에 따른 네 가지 행동을 고르고 무효인 자리를 차례로 제외한다', () => {
    expect(target('doyun','flood').activity).toBe('rope');
    expect(target('doyun','ebb').activity).toBe('work');
    expect(target('sol','high').activity).toBe('crouch');
    expect(target('chorong','low').activity).toBe('point');
    expect(target('chorong','ebb').activity).toBe('point');
    expect(target('haneul')).toMatchObject({ activity: 'binoculars', x: spots.haneul.x });
    const changed = structuredClone(spots);
    const low = () => residentTarget(layout, changed, ground, 'haneul', 8, 'low', 1, false);
    changed.haneul.valid = false;
    expect(low()).toMatchObject({ activity: 'binoculars', x: spots.haneulFallback.x });
    changed.haneulFallback.y += .41;
    expect(low()).toMatchObject({ ...residentPose(layout, 'haneul', 8, 1, false, ground), station: 'forest' });
  });

  it('양쪽 끝에서 플레이어와 카메라 모두 45m 밖일 때만 옮기며 점프 종료를 예외로 한다', () => {
    const current = target('haneul'), next = target('haneul','high');
    const far = spot(1000);
    for (const end of [current, next]) {
      for (const d of [20, 45, 45.0001]) {
        const near = { ...end, z: end.z + d };
        const expected = d <= 45 ? current : next;
        expect(placeResident(current, next, near, far, false)).toEqual(expected);
        expect(placeResident(current, next, far, near, false)).toEqual(expected);
      }
    }
    expect(placeResident(current, next, current, next, true)).toEqual(next);
  });
});

describe('V03 실제 한 줄 말', () => {
  const beach = { haneul: target('haneul') };
  it('스무 줄이 모두 고유하고 솔이의 말은 없다', () => {
    const texts = Object.values(TIDE_RESIDENT_T).flatMap(lines => Object.values(lines));
    expect(new Set(texts).size).toBe(20);
    for (const s of Object.keys(TIDE_RESIDENT_T) as Speaker[]) {
      for (const phase of ['low', 'high', 'ebb', 'flood'] as const) {
        const line = residentLine(s, phase, 8, 0, beach, false, false, true);
        expect(isResidentLineId(line.id)).toBe(true);
        expect(line.text).toBe(TIDE_RESIDENT_T[s][phase]);
      }
    }
    for (const id of ['sol-high', 'haneul-night', 'yeonok-ebb-1', '', 2, null]) expect(isResidentLineId(id)).toBe(false);
  });
  it('새벽·저녁·오전 숲·산책 중만 특별한 말을 한다', () => {
    expect(residentLine('yeonok','low', 6.99, 0, beach, true, true, false).id).toBe('yeonok-extra');
    expect(residentLine('yeonok','low', 7, 0, beach, true, true, false).id).toBe('yeonok-low');
    expect(residentLine('doyun','low', 17, 0, beach, true, true, false).id).toBe('doyun-extra');
    const forest = { haneul: target('haneul','high') };
    expect(residentLine('haneul','high', 7, 0, forest, true, false, false).id).toBe('haneul-extra');
    expect(residentLine('haneul','high', 7, 0, beach, true, false, false).id).toBe('haneul-high');
    const walk = { chorong: target('chorong','high') };
    expect(residentLine('chorong','high', 8, 0, walk, true, false, false).id).toBe('chorong-extra');
  });
  it('밤·대체 위치·조금에는 오해할 만한 뒷문장을 생략하고 기록하지 않는다', () => {
    for (const haneul of [undefined, target('haneul','high'), target('haneul','low', 20),
      { ...beach.haneul, station: 'haneulFallback' as const }]) {
      expect(residentLine('yeonok','low', 9, 0, { haneul }, false, true, false))
        .toMatchObject({ text: '지금이 썰물 무렵이에요.', id: null });
    }
    expect(residentLine('haneul','ebb', 8, 0, {}, false, false, false)).toMatchObject({ text: '물이 빠지는 중이에요.', id: null });
    expect(residentLine('haneul','ebb', 8, 0, {}, false, true, true).id).toBeNull();
    expect(residentLine('yeonok','ebb', 8, 0, {}, false, false, false).id).toBeNull();
  });
  it('진입한 한 명만 4초 표시하고 60초를 기다린 뒤 새 진입만 허용한다', () => {
    const speech = new ResidentSpeech();
    const next = (dt: number, x: number, blocked = false) => speech.advance(dt, spot(x), beach, blocked);
    expect(next(0, 357)).toBeNull();
    expect(next(0, 356, true)).toBeNull();
    expect(next(1, 357)).toBeNull();
    expect(next(1, 356)).toBe('haneul');
    speech.shown(residentLine('haneul','low', 8, 0, beach, false, true, false));
    next(3.999, 350);
    expect(speech.active).not.toBeNull();
    next(.001, 350);
    expect(speech.active).toBeNull();
    next(55, 357);
    expect(next(.9, 356)).toBeNull();
    next(.1, 357);
    expect(next(0, 356)).toBe('haneul');
    expect(next(121, 356)).toBeNull();
  });
  it('가까운 순·같은 거리의 ID 순을 지키고 솔이만 곁에 오면 조용하다', () => {
    const speech = new ResidentSpeech();
    const sol = target('sol','high');
    expect(speech.advance(0, sol, { sol }, false)).toBeNull();
    const both = { doyun: target('doyun','flood'), yeonok: { ...target('yeonok'), x: 3, z: 0 } };
    expect(speech.advance(0, spot(2), both, false)).toBe('doyun');
    speech.advance(1, spot(20), both, false);
    expect(speech.advance(1, spot(3), both, false)).toBe('yeonok');
  });
});

describe('V04 자세와 조명 복원', () => {
  it('그리기 수와 법선을 유지한 채 쌍안경을 올리고 정지 자세와 기본 자세로 복구한다', () => {
    const scene = new IjakScene(layout, ground, undefined, { exhibit: false, walks: false });
    try {
      const haneul = scene.group.getObjectByName('resident-haneul')!;
      const arm = haneul.children[1];
      const body = haneul.children[0] as Mesh;
      const pos = body.geometry.getAttribute('position') as BufferAttribute;
      const normal = body.geometry.getAttribute('normal') as BufferAttribute;
      const oldPos = pos.array.slice(), oldNormal = normal.array.slice();
      const childCount = haneul.children.length;
      const placed = { haneul: target('haneul'), sol: target('sol','high') };
      scene.setTideResidents(placed);
      const camera = new Vector3(350, 9, 0);
      scene.update(camera, .1, 4, true);
      expect(pos.getY(pos.count - 1) - oldPos[oldPos.length - 2]).toBeCloseTo(.407);
      const revision = pos.version, angle = arm.rotation.x;
      expect(angle).toBeLessThan(-2);
      scene.update(camera, .1, 6.99, true);
      expect(arm.rotation.x).toBe(angle);
      expect(pos.version).toBe(revision);
      expect(normal.array.every((v, i) => v === oldNormal[i])).toBe(true);
      expect(haneul.children).toHaveLength(childCount);
      const lamp = scene.group.getObjectByName('zone-plaza')!.children[0] as Mesh;
      const intensity = () => (lamp.material as MeshStandardMaterial).emissiveIntensity;
      const bright = intensity();
      scene.update(camera, 0, 7, true);
      expect(intensity()).toBeLessThan(bright);
      scene.update(camera.set(0, 9, 0), 0, 3.99, true);
      expect(intensity()).toBeLessThan(bright);
      const sol = scene.group.getObjectByName('resident-sol')!;
      expect(sol.scale.y).toBeLessThan(1);
      scene.setTideResidents(null);
      scene.update(camera, 0, 4, true);
      expect(sol.scale.y).toBe(1);
      expect(intensity()).toBeLessThan(bright);
      scene.update(camera.set(250, 9, 0), 0, 9, true);
      expect(pos.array.every((v, i) => v === oldPos[i])).toBe(true);
      expect(arm.rotation.x).toBeCloseTo(-.43);
    } finally { scene.dispose(); }
  }, 30_000);
});
