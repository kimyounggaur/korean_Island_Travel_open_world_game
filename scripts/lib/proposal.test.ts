import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Outline, Vec2 } from '../../src/world/outline';
import { signedDistance } from '../../src/world/terrain-gen';
import type { LatLon } from './chart';
import { innermostPoint, proposeChartPoint } from './proposal';
import { offsetOrigin } from './region-cli';
import { circleForTest } from './testing/shapes';

// 시험용 원점: 실제 권역과 상관없는 가상의 위치다.
const CHART_O: LatLon = { lat: 33.123457, lon: 124.654321 };

const square = (h: number): Vec2[] => [
  [-h, -h],
  [h, -h],
  [h, h],
  [-h, h],
];

describe('innermostPoint: 해안에서 가장 먼 안쪽 점', () => {
  it('네모의 가운데를 찾는다(거리는 변의 절반)', () => {
    const p = innermostPoint(square(500));
    expect(p).not.toBeNull();
    expect(Math.hypot(p!.x, p!.z)).toBeLessThan(4);
    expect(p!.d).toBeGreaterThan(496);
    expect(p!.d).toBeLessThanOrEqual(500.0001);
  });

  it('원은 가운데, 거리는 반지름', () => {
    const p = innermostPoint(circleForTest(800, 96, 300, -200));
    expect(Math.hypot(p!.x - 300, p!.z + 200)).toBeLessThan(6);
    expect(p!.d).toBeGreaterThan(790);
  });

  it('ㄷ자 섬: 무게중심은 바다에 있어도 제안 자리는 땅 안에 있고, 가장 굵은 팔의 가운데다', () => {
    // 위쪽 팔(굵기 400)과 아래쪽 팔(굵기 200)이 왼쪽 기둥(굵기 300)으로 이어진 ㄷ자
    const c: Vec2[] = [
      [0, 0],
      [1500, 0],
      [1500, 400],
      [300, 400],
      [300, 1000],
      [1500, 1000],
      [1500, 1200],
      [0, 1200],
    ];
    const p = innermostPoint(c)!;
    expect(signedDistance(c, p.x, p.z)).toBeGreaterThan(0);
    // 가장 먼 점은 위쪽 팔이 아니라 기둥과 팔이 만나는 넓은 자리 근처이고, 거리는 200 m(팔 굵기의 절반) 안팎
    expect(p.d).toBeGreaterThan(190);
    expect(p.d).toBeLessThan(260);
    // 같은 것을 촘촘한 격자로 훑은 값(2 m 간격)보다 나쁘지 않다
    let brute = 0;
    for (let x = 0; x <= 1500; x += 6) for (let z = 0; z <= 1200; z += 6) brute = Math.max(brute, signedDistance(c, x, z));
    expect(p.d).toBeGreaterThanOrEqual(brute - 6);
  });

  it('점이 3개보다 적거나 넓이가 없으면 null', () => {
    expect(innermostPoint([])).toBeNull();
    expect(innermostPoint([[0, 0], [10, 10]])).toBeNull();
    expect(innermostPoint([[0, 0], [10, 0], [20, 0]])).toBeNull();
  });

  it('같은 입력이면 같은 결과다', () => {
    const a = innermostPoint(circleForTest(700, 40, 50, 60));
    const b = innermostPoint(circleForTest(700, 40, 50, 60));
    expect(a).toEqual(b);
  });
});

describe('proposeChartPoint: 권역 틀의 자리를 해도 틀(게임 m)로 옮긴다', () => {
  it('권역 원점이 해도 원점의 서쪽 11,800 m·북쪽 6,500 m일 때: 해도 자리 = (권역 자리 + 옮김) × 0.25', () => {
    const region = offsetOrigin(CHART_O, -11800, -6500);
    const p = proposeChartPoint('X', { x: 100, z: 200 }, region, CHART_O, 0.25);
    // 실제 m: x = 100 − 11800, z = 200 − 6500 → ×0.25
    expect(Math.abs(p.x - (-11700 * 0.25))).toBeLessThanOrEqual(1);
    expect(Math.abs(p.z - (-6300 * 0.25))).toBeLessThanOrEqual(1);
    expect(p.id).toBe('X');
    expect(Object.keys(p).sort()).toEqual(['id', 'x', 'z']);
    expect(Number.isInteger(p.x) && Number.isInteger(p.z)).toBe(true);
  });

  it('같은 원점끼리는 배율만 바뀐다', () => {
    const p = proposeChartPoint('X', { x: 4000, z: -2000 }, CHART_O, CHART_O, 0.25);
    expect(p.x).toBe(1000);
    expect(p.z).toBe(-500);
  });
});

describe('저장소의 덕적도 권역 윤곽에서 낸 제안', () => {
  const outline = JSON.parse(readFileSync('assets/terrain/deokjeok.outline.json', 'utf8')) as Outline;
  const isl = (id: string) => outline.islands.find((i) => i.id === id)!;

  it.each([
    ['deokjeokdo', 1000],
    ['soyado', 400],
    ['mungapdo', 500],
  ])('%s: 제안 자리는 윤곽 안쪽 깊숙이(해안에서 %i m 넘게) 있다', (id, minD) => {
    const p = innermostPoint(isl(id).outline)!;
    expect(p.d).toBeGreaterThan(minD);
    expect(signedDistance(isl(id).outline, p.x, p.z)).toBeGreaterThan(minD);
  });
});
