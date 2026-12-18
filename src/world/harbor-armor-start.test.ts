/**
 * 배 옮김 길 검사(boatPathBlocked)의 출발 자리 규칙(항구 설계서 F-2-2 보강).
 * 물이 빠져 테트라포드 더미 위에 얹힌 배는, 더미를 벗어나는 길로는 밀어낼 수 있다.
 * 윗길(방파제 위 길) 쪽으로 가거나, 물 위 자리에서 더미·윗길로 올라서는 길은 그대로 막힌다.
 * 좌표는 게임 m. 방파제는 x축 방향 [0, 40], 테트라포드는 오른쪽(+z) 쪽.
 */
import { describe, expect, it } from 'vitest';
import { BreakwaterShape, HARBOR, makeHarbor, type GroundFn } from './harbor';
import type { Breakwater, Places } from './places';

const bw: Breakwater = { id: 'a', name: 'a', pts: [[0, 0], [40, 0]], armor: 'right' };
const ground: GroundFn = () => -6;
const places = { format: 'iiv-places', version: 1, start: { x: 200, z: 0, heading: 0 }, piers: [], viewpoints: [], labels: [], breakwaters: [bw] } as Places;
const H = makeHarbor(places, ground);
const shape = new BreakwaterShape(bw, ground(0, 0));

describe('boatPathBlocked: 더미 위에서 출발하는 길', () => {
  const LV = 0; // 물이 빠져 더미 위(수면 위 약 5 m 아래)에 배가 얹히는 높이
  const onArmor = { x: 20, z: 1.5 + 0.6 }; // 윗길 가장자리에서 0.6 m 바깥

  it('시험 자리 확인: 출발 자리는 더미 위이고 윗길은 아니다', () => {
    expect(shape.onArmor(onArmor.x, onArmor.z, ground(onArmor.x, onArmor.z))).toBe(true);
    expect(shape.onCrest(onArmor.x, onArmor.z)).toBe(false);
    expect(H.raisedAt(onArmor.x, onArmor.z)).toBeGreaterThan(-Infinity);
    expect(LV - H.heightAt(onArmor.x, onArmor.z)).toBeLessThan(HARBOR.FLOAT_MIN); // 배가 뜨지 못하는 얕은 자리
  });

  it('더미를 벗어나 바다 쪽으로 가는 길은 막히지 않는다(예전에는 출발 자리 때문에 막혔다)', () => {
    expect(H.boatPathBlocked(onArmor.x, onArmor.z, onArmor.x, 25, LV)).toBe(false);
    expect(H.boatPathBlocked(onArmor.x, onArmor.z, onArmor.x + 12, 25, LV)).toBe(false);
  });

  it('더미 위로 계속 가다 멈추는 길(더미 안쪽 이동)은 같은 더미 안이면 막히지 않는다', () => {
    expect(H.boatPathBlocked(onArmor.x, onArmor.z, onArmor.x + 2, onArmor.z + 1, LV)).toBe(false);
  });

  it('윗길 쪽으로 가는 길은 막힌다(더미 → 윗길)', () => {
    expect(H.boatPathBlocked(onArmor.x, onArmor.z, onArmor.x, -8, LV)).toBe(true);
  });

  it('바다에서 더미나 윗길로 올라서는 길은 막힌다(출발이 물 위 자리일 때)', () => {
    expect(H.boatPathBlocked(onArmor.x, 25, onArmor.x, onArmor.z, LV)).toBe(true);
    expect(H.boatPathBlocked(onArmor.x, -8, onArmor.x, onArmor.z, LV)).toBe(true);
  });

  it('높은 물에는 더미 위도 뜰 만큼 깊어 길이 열린다(물이 가장 높을 때)', () => {
    expect(H.boatPathBlocked(onArmor.x, 25, onArmor.x, 4.5, 4.03)).toBe(false);
  });
});
