import { describe, expect, it } from 'vitest';
import { bearingTo, type Pier } from '../../src/world/places';
import { COMPASS, compassDeg, planBreakwater, type BreakwaterHint } from './harbor-hint';

const HIGH = 4.03;

// 시험용 가짜 바다: x ≤ 0은 높이 8 m의 뭍, 0~40 m는 기울어 내려가고(−0.35 m/m), 그 너머는 −6 m의 바다. z는 어디서나 같다.
const slope = (x: number) => (x <= 0 ? 8 : x >= 40 ? -6 : 8 - 0.35 * x);
const ground = (x: number, _z: number) => slope(x);
// 뭍이 4.8 m 높이로 평평하다가 x = 10에서 가파르게 떨어지는 바다: 5.3 m에 이르는 자리가 없다
const plateau = (x: number, _z: number) => (x <= 10 ? 4.8 : x >= 12 ? -6 : 4.8 - 5.4 * (x - 10));

/** 동쪽으로 뻗는 선착장(뿌리 (−10, −100)). 방파제 시작 어림점은 선착장에서 남쪽으로 100 m인 (−10, 0) */
const pier: Pier = { id: 'p', name: '시험 선착장', x: -10, z: -100, len: 50, dirDeg: 90 };
const hint = (o: Partial<BreakwaterHint> = {}): BreakwaterHint => ({
  id: 'bw-t',
  name: '시험 방파제',
  pier: 'p',
  startBearing: '남',
  startDist: 100,
  dirDeg: '동',
  len: 130,
  armor: 'none',
  ...o,
});

describe('방위 낱말 → 방위각(9-1의 1)', () => {
  it('여덟 방위 낱말과 숫자 각도를 받는다', () => {
    expect(COMPASS).toEqual({ 북: 0, 북동: 45, 동: 90, 남동: 135, 남: 180, 남서: 225, 서: 270, 북서: 315 });
    expect(compassDeg('북동')).toBe(45);
    expect(compassDeg(' 남서 ')).toBe(225);
    expect(compassDeg(56)).toBe(56);
    expect(compassDeg(0)).toBe(0);
  });
  it('모르는 낱말과 범위 밖 각도는 오류', () => {
    expect(() => compassDeg('위쪽')).toThrow('모르는 방위');
    expect(() => compassDeg(360)).toThrow('0 이상 360 미만');
    expect(() => compassDeg(-1)).toThrow('0 이상 360 미만');
    expect(() => compassDeg(Number.NaN)).toThrow();
  });
});

describe('어림표 → 방파제(9-1의 2~9)', () => {
  it('어림 시작점이 뭍이면 바다 쪽으로 나가 물가를 잡고, 땅 5.3 m 이상인 자리가 뿌리다(뿌리 한 단 없음)', () => {
    const { breakwater, report } = planBreakwater(hint(), pier, ground, HIGH);
    // 어림 시작점 (−10, 0)은 뭍(8 m). 2 m씩 나가 땅이 4.03 아래로 내려가는 자리 직전이 물가: x = 10(땅 4.5 m)
    expect(report.startWasLand).toBe(true);
    expect(report.shoreMoved).toBe(20);
    // 물가에서 뭍 쪽으로 1 m씩: 땅이 5.3 이상이 되는 첫 자리 x = 7(5.55 m)
    expect(report.rootInland).toBe(3);
    expect(report.noStep).toBe(true);
    expect(breakwater.pts).toEqual([[7, 0], [140, 0]]);
    expect(report.rootGround).toBeCloseTo(slope(7));
    expect(report.headGround).toBe(-6);
    expect(report.totalLen).toBe(133);
  });

  it('어림 시작점이 바다여도 같은 물가를 찾는다', () => {
    // 바다 쪽으로 20 m 더 나간 어림 시작점: 선착장에서 동쪽으로 30 m, 남쪽 시작이 아니라 방위를 '동'으로
    const a = planBreakwater(hint({ startBearing: '동', startDist: 40 }), { ...pier, z: 0 }, ground, HIGH);
    // 어림 시작점 (30, 0)의 땅은 −2.5 m(바다). 뭍 쪽으로 2 m씩: x = 10에서 4.5 m ≥ 4.03
    expect(a.report.startWasLand).toBe(false);
    expect(a.report.shoreMoved).toBe(20);
    expect(a.breakwater.pts[0]).toEqual([7, 0]);
    expect(a.breakwater.pts[1]).toEqual([140, 0]);
  });

  it('땅이 5.3 m까지 오르지 않으면 4.3 m 이상인 첫 자리가 뿌리이고 뿌리 한 단이 생긴다', () => {
    const { breakwater, report } = planBreakwater(hint({ startBearing: '동', startDist: 25, len: 60 }), { ...pier, z: 0 }, plateau, HIGH);
    expect(report.noStep).toBe(false);
    expect(report.rootInland).toBe(0);
    expect(report.shoreMoved).toBe(6);
    expect(report.rootGround).toBeGreaterThanOrEqual(HIGH + 0.27);
    expect(report.rootGround).toBeLessThan(5.3);
    // 어림 시작점 (15, 0)은 바다(−6 m). 뭍 쪽으로 2 m씩 가면 x = 9(4.8 m)가 처음으로 4.03 m 이상이라 물가이고, 뿌리도 그 자리(4.8 ≥ 4.3)
    expect(breakwater.pts[0]).toEqual([9, 0]);
    expect(breakwater.pts[1]).toEqual([69, 0]);
  });

  it('길이는 물가에서 머리까지다. 뿌리가 물가에서 더 들어가 있으면 전체 길이는 그만큼 길다', () => {
    const { breakwater, report } = planBreakwater(hint({ len: 100 }), pier, ground, HIGH);
    expect(report.totalLen).toBe(breakwater.pts[1][0] - breakwater.pts[0][0]);
    expect(breakwater.pts[1][0] - 10).toBe(100); // 물가(x = 10)에서 100 m
    expect(report.totalLen).toBe(103);
  });

  it('꺾임이 있으면 첫 구간의 끝에서 둘째 방향으로 둘째 길이만큼 더 간 점이 머리다', () => {
    const { breakwater } = planBreakwater(hint({ len: 80, bend: { dirDeg: '남', len: 40 } }), pier, ground, HIGH);
    expect(breakwater.pts).toEqual([[7, 0], [90, 0], [90, 40]]);
  });

  it('방위를 각도로 적어도 같다(북동 56도 같은 숫자)', () => {
    const a = planBreakwater(hint({ dirDeg: 90, startBearing: 180 }), pier, ground, HIGH).breakwater;
    const b = planBreakwater(hint(), pier, ground, HIGH).breakwater;
    expect(a).toEqual(b);
    const diag = planBreakwater(hint({ dirDeg: 56, len: 130 }), pier, (x, z) => (x + 0.5 * z <= 0 ? 8 : -6), HIGH).breakwater;
    const [r, h] = diag.pts;
    expect(bearingTo(r[0], r[1], h[0], h[1])).toBeCloseTo(56, 0);
  });

  it('숫자는 1 m로 반올림한 정수다', () => {
    const { breakwater } = planBreakwater(hint({ dirDeg: 33, len: 77 }), pier, (x, z) => (x + z * 0.1 <= 0 ? 8 : -6), HIGH);
    for (const [x, z] of breakwater.pts) {
      expect(Number.isInteger(x)).toBe(true);
      expect(Number.isInteger(z)).toBe(true);
    }
  });

  it('등대는 있으면 복사해 넣고, 제안 표시(p)는 늘 붙는다', () => {
    const light = { color: 'green' as const, sec: 5 };
    const { breakwater } = planBreakwater(hint({ light }), pier, ground, HIGH);
    expect(breakwater.light).toEqual({ color: 'green', sec: 5 });
    expect(breakwater.light).not.toBe(light);
    expect(breakwater.p).toBe(true);
    const none = planBreakwater(hint(), pier, ground, HIGH).breakwater;
    expect('light' in none).toBe(false);
    expect(none.p).toBe(true);
  });

  it('테트라포드 쪽: 낱말은 그대로, outer는 기준 선착장 가운데의 반대쪽', () => {
    for (const armor of ['left', 'right', 'both', 'none'] as const) expect(planBreakwater(hint({ armor }), pier, ground, HIGH).breakwater.armor).toBe(armor);
    // 방파제는 동쪽으로 뻗는다(뿌리에서 머리를 보면 오른쪽이 남쪽). 선착장이 북쪽(왼쪽)이면 바깥쪽은 오른쪽
    expect(planBreakwater(hint({ armor: 'outer' }), pier, ground, HIGH).breakwater.armor).toBe('right');
    // 선착장이 남쪽(오른쪽)이면 바깥쪽은 왼쪽
    const south: Pier = { ...pier, z: 100 };
    expect(planBreakwater(hint({ armor: 'outer', startBearing: '북' }), south, ground, HIGH).breakwater.armor).toBe('left');
  });

  it('같은 입력이면 같은 결과이고, 입력은 바뀌지 않는다', () => {
    const h = hint({ light: { color: 'green', sec: 5 } });
    const copy = JSON.parse(JSON.stringify(h)) as BreakwaterHint;
    const a = planBreakwater(h, pier, ground, HIGH);
    const b = planBreakwater(h, pier, ground, HIGH);
    expect(a).toEqual(b);
    expect(h).toEqual(copy);
  });
});

describe('물가나 마른 땅을 못 찾으면 멈춘다', () => {
  it('뭍 쪽으로 120 m 걸어도 물가가 없으면 오류', () => {
    expect(() => planBreakwater(hint(), pier, () => -6, HIGH)).toThrow('물가를 찾지 못했습니다');
  });
  it('어림 시작점이 뭍인데 바다 쪽으로 120 m 나가도 뭍이 끝나지 않으면 오류', () => {
    expect(() => planBreakwater(hint(), pier, () => 8, HIGH)).toThrow('물가를 찾지 못했습니다');
  });
  it('물가에서 뭍 쪽으로 60 m 안에 마른 땅이 없으면 오류', () => {
    // 물가는 x = 10(4.5 m)지만 뭍 쪽 땅이 4.3 m를 넘는 자리가 처음부터 없는 낮은 뭍
    const low = (x: number) => (x <= 10 ? 4.1 : -6);
    expect(() => planBreakwater(hint({ startBearing: '동', startDist: 25 }), { ...pier, z: 0 }, (x) => low(x), 4.0)).toThrow('마른 땅');
  });
  it('모르는 방위 낱말은 오류', () => {
    expect(() => planBreakwater(hint({ dirDeg: '위' }), pier, ground, HIGH)).toThrow('모르는 방위');
  });
});
