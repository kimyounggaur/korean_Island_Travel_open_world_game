import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOAT, DRAFT, findDeep, findDry, newBoat, stepBoat } from '../play/boat';
import { WALK, stepWalk } from '../play/walk';
import {
  BreakwaterShape,
  HARBOR,
  HARBOR_CHECK,
  ShelterShape,
  checkHarborOnTerrain,
  findShelterSpot,
  makeHarbor,
  segmentHitsBox,
  shelterFootprintRange,
  type GroundFn,
} from './harbor';
import { Heightfield, decodeU16 } from './heightfield';
import { bearingDir, bearingTo, pierEnds, toGamePlaces, type Breakwater, type Pier, type Places, type Shelter } from './places';

/* ─────────── 지어낸 평평한 지형으로 계산을 하나씩 확인한다 ───────────
 * 좌표는 모두 게임 m. 방파제 'bw()'는 동쪽(+x)으로 40 m 뻗는다: 뿌리 (0, 0), 머리 (40, 0).
 * 동쪽을 보고 서면 왼쪽이 북(−z)이다. 그래서 armor 'left'의 테트라포드는 z < 0 쪽에 있다.
 */
const gpOf = (p: Partial<Places> = {}): Places => ({ format: 'iiv-places', version: 1, start: { x: 200, z: 0, heading: 0 }, piers: [], viewpoints: [], labels: [], ...p });
const bw = (o: Partial<Breakwater> = {}): Breakwater => ({ id: 't', name: '시험 방파제', pts: [[0, 0], [40, 0]], armor: 'left', light: { color: 'green', sec: 5 }, ...o });
const sh = (o: Partial<Shelter> = {}): Shelter => ({ id: 's', name: '대합실', x: 100, z: 0, dirDeg: 0, ...o });
const flat = (h: number): GroundFn => () => h;

describe('상수는 설계서 4장의 표와 같고, 배·걷기 코드의 숫자와 어긋나지 않는다', () => {
  it('4장 표의 값', () => {
    expect(HARBOR).toMatchObject({
      CREST_Y: 5.6, CREST_W: 3.0, CAP_T: 0.35, PARAPET_W: 0.4, PARAPET_H: 0.9, ARMOR_TOP: 5.0, ARMOR_SLOPE: 1.5, HEAD_R: 3.0, TOWER_R: 1.5,
      STEP_LEN: 3.0, STEP_MAX: 1.0, KEEP_OUT: 2.0, ROOT_MARGIN: 0.27, BODY_SINK: 0.6, BOX_PAD: 16, FLOAT_MIN: 0.63,
      SHELTER_W: 6.0, SHELTER_D: 3.5, SHELTER_H: 3.0, SHELTER_PAD: 0.3, SHELTER_BASE_MAX: 3.5, SHELTER_NOTICE_R: 12, LIGHT_H: 10.8, LAMP_Y: 9.2,
    });
  });
  it('FLOAT_MIN은 boat.ts의 흘수 × 얹힘 비율이고, 걷기 한계는 walk.ts의 WALK.maxDepth다', () => {
    expect(HARBOR.FLOAT_MIN).toBeCloseTo(DRAFT * BOAT.groundedFactor, 9);
    expect(HARBOR_CHECK.WADE_MAX).toBe(WALK.maxDepth);
  });
  it('가장 높은 물 + 0.27 m는 4.3 m, 윗면은 그보다 1 m 넘게 높다(지금 물때 모형 기준)', () => {
    expect(4.03 + HARBOR.ROOT_MARGIN).toBeCloseTo(4.3, 9);
    expect(HARBOR.CREST_Y - 4.03).toBeGreaterThan(1.5);
  });
});

describe('윗길 발자국(가운데선에서 1.5 m, 끝은 반원, 등대 받침은 반지름 3.0 m)', () => {
  const s = new BreakwaterShape(bw(), 6);
  const plain = new BreakwaterShape(bw({ light: undefined }), 6);
  it('가운데선 양쪽 1.5 m까지가 안쪽이다', () => {
    expect(s.onCrest(20, 1.5)).toBe(true);
    expect(s.onCrest(20, -1.5)).toBe(true);
    expect(s.onCrest(20, 1.51)).toBe(false);
    expect(s.onCrest(20, -1.51)).toBe(false);
  });
  it('뿌리 쪽 끝은 반지름 1.5 m의 반원이다', () => {
    expect(s.onCrest(-1.5, 0)).toBe(true);
    expect(s.onCrest(-1.51, 0)).toBe(false);
    expect(s.onCrest(-1.06, 1.06)).toBe(true); // 중심에서 1.499 m
    expect(s.onCrest(-1.2, 1.2)).toBe(false); // 중심에서 1.697 m
  });
  it('머리 쪽: 등대가 없으면 반원, 있으면 반지름 3.0 m 원(받침)이다', () => {
    expect(plain.onCrest(41.5, 0)).toBe(true);
    expect(plain.onCrest(41.51, 0)).toBe(false);
    expect(s.onCrest(43, 0)).toBe(true);
    expect(s.onCrest(43.01, 0)).toBe(false);
    expect(s.onCrest(40, 3)).toBe(true);
    expect(s.onCrest(40, 3.01)).toBe(false);
    expect(s.onCrest(40, -3)).toBe(true);
    // 받침은 머리에만 있다: 가운데선 중간에는 받침이 없다
    expect(s.onCrest(20, 3)).toBe(false);
  });
  it('등대 몸통은 머리를 가운데로 한 반지름 1.5 m 원이다(등대가 있을 때만)', () => {
    expect(s.inTower(41.49, 0)).toBe(true);
    expect(s.inTower(41.5, 0)).toBe(false);
    expect(plain.inTower(40, 0)).toBe(false);
  });
  it('s는 뿌리에서 가운데선을 따라 잰 거리고, 꺾은선에서는 구간 길이를 더한다', () => {
    expect(s.locate(10, 1).s).toBeCloseTo(10, 9);
    expect(s.locate(40, 0).s).toBeCloseTo(40, 9);
    expect(s.length).toBeCloseTo(40, 9);
    const bent = new BreakwaterShape(bw({ pts: [[0, 0], [40, 0], [60, 20]] }), 6);
    expect(bent.length).toBeCloseTo(40 + Math.hypot(20, 20), 9);
    // (50, 10)은 둘째 구간의 한가운데 점이다
    expect(bent.locate(50, 10).s).toBeCloseTo(40 + Math.hypot(10, 10), 9);
    expect(bent.locate(50, 10).dist).toBeCloseTo(0, 9);
  });
  it('왼쪽과 오른쪽: 뿌리에서 머리를 볼 때 동쪽을 보면 왼쪽이 북(−z)', () => {
    expect(s.locate(20, -3).side).toBe('left');
    expect(s.locate(20, 3).side).toBe('right');
    const south = new BreakwaterShape(bw({ pts: [[0, 0], [0, 40]] }), 6); // 남쪽(+z)을 보면 왼쪽이 동쪽(+x)
    expect(south.locate(3, 20).side).toBe('left');
    expect(south.locate(-3, 20).side).toBe('right');
  });
  it('뿌리 뒤와 머리 너머를 알아본다', () => {
    expect(s.locate(-5, 0).before).toBe(true);
    expect(s.locate(20, 0).before).toBe(false);
    expect(s.locate(45, 0).after).toBe(true);
    expect(s.locate(20, 0).after).toBe(false);
  });
});

describe('테트라포드 자리(5.0 − 1.5 × e가 땅보다 높은 곳)', () => {
  it('테트라포드가 있는 쪽에만 있다: left는 북(−z), right는 남(+z), both는 양쪽, none은 없음', () => {
    const left = new BreakwaterShape(bw({ armor: 'left' }), 6);
    const right = new BreakwaterShape(bw({ armor: 'right' }), 6);
    const both = new BreakwaterShape(bw({ armor: 'both' }), 6);
    const none = new BreakwaterShape(bw({ armor: 'none' }), 6);
    expect(left.onArmor(20, -2, 0)).toBe(true);
    expect(left.onArmor(20, 2, 0)).toBe(false);
    expect(right.onArmor(20, -2, 0)).toBe(false);
    expect(right.onArmor(20, 2, 0)).toBe(true);
    expect(both.onArmor(20, -2, 0)).toBe(true);
    expect(both.onArmor(20, 2, 0)).toBe(true);
    expect(none.onArmor(20, -2, 0)).toBe(false);
    expect(none.onArmor(20, 2, 0)).toBe(false);
  });
  it('높이는 윗길 가장자리에서 5.0 m, 1 m 멀어질 때마다 1.5 m씩 낮아진다', () => {
    const s = new BreakwaterShape(bw(), 6);
    expect(s.armorY(20, -1.5 - 1e-9, 0)).toBeCloseTo(5.0, 6); // 가장자리 바로 바깥
    expect(s.armorY(20, -2.5, 0)).toBeCloseTo(3.5, 9); // e = 1
    expect(s.armorY(20, -3.5, 0)).toBeCloseTo(2.0, 9); // e = 2
    expect(s.armorY(20, -4.5, 0)).toBeCloseTo(0.5, 9); // e = 3
    // 땅이 0 m인 곳에서는 e = 3.333 m(가운데선에서 4.83 m)까지가 더미다
    expect(s.onArmor(20, -4.8, 0)).toBe(true);
    expect(s.onArmor(20, -4.9, 0)).toBe(false);
  });
  it('윗길 발자국 안에는 더미가 아니라 윗길이 있다', () => {
    const s = new BreakwaterShape(bw(), 6);
    expect(s.armorY(20, -1.4, 0)).toBe(-Infinity);
    expect(s.onCrest(20, -1.4)).toBe(true);
  });
  it('땅이 더미보다 높거나 같은 곳에는 더미가 없다(지형 위로 올라와야 더미다)', () => {
    const s = new BreakwaterShape(bw(), 6);
    // e = 0.5이면 더미 높이 4.25. 땅이 4.5 m면 더미가 땅에 묻힌다
    expect(s.armorY(20, -2.0, 4.5)).toBe(-Infinity);
    expect(s.onArmor(20, -1.7, 4.5)).toBe(true); // e = 0.2 → 4.7 m > 4.5 m
    expect(s.onArmor(20, -2.0, 4.25)).toBe(false); // 같은 높이는 더미가 아니다
  });
  it('뿌리 뒤에는 없고, 머리 너머에는 (테트라포드가 있는 방파제면) 양쪽으로 빙 둘러 있다', () => {
    const s = new BreakwaterShape(bw({ armor: 'left' }), 6);
    expect(s.onArmor(-3, -2, 0)).toBe(false);
    expect(s.onArmor(-3, 2, 0)).toBe(false);
    expect(s.onArmor(-1.6, -0.5, 0)).toBe(false); // 뿌리 반원 바로 바깥
    // 머리(40, 0)에서 받침 반지름 3.0을 지나 바깥으로: 오른쪽(+z)도 더미가 있다
    expect(s.onArmor(45, 0.5, 0)).toBe(true);
    expect(s.onArmor(45, 3, 0)).toBe(true);
    expect(s.onArmor(45, -3, 0)).toBe(true);
    // 그러나 받침(반지름 3.0) 안은 윗길이다
    expect(s.onArmor(42.5, 0, 0)).toBe(false);
    // 머리 너머라도 테트라포드가 없는 방파제(none)에는 없다
    expect(new BreakwaterShape(bw({ armor: 'none' }), 6).onArmor(45, 0.5, 0)).toBe(false);
  });
  it('등대가 없으면 머리 너머의 더미는 반원 끝에서부터 잰다', () => {
    const s = new BreakwaterShape(bw({ light: undefined, armor: 'both' }), 6);
    expect(s.armorY(43.5, 0, 0)).toBeCloseTo(5 - 1.5 * 2, 9); // 끝 반원 가장자리(41.5)에서 2 m
  });
});

describe('윗길의 높이와 덧씌운 높이', () => {
  const place = (b: Breakwater[], ground: GroundFn) => makeHarbor(gpOf({ breakwaters: b }), ground);
  it('윗길은 5.6 m다(뿌리 땅이 5.3 m 이상이면 뿌리 한 단이 없다)', () => {
    const h = place([bw()], flat(5.5));
    for (const x of [1, 2.9, 3, 20, 40]) expect(h.heightAt(x, 0)).toBeCloseTo(5.6, 9);
    expect(h.raisedAt(20, 0)).toBeCloseTo(5.6, 9);
  });
  it('뿌리 땅이 5.3 m보다 낮으면 뿌리 3 m는 (뿌리 땅 + 5.6) ÷ 2 한 단이다', () => {
    const h = place([bw()], flat(4.8));
    expect(h.heightAt(1, 0)).toBeCloseTo((4.8 + 5.6) / 2, 9);
    expect(h.heightAt(2.99, 0)).toBeCloseTo(5.2, 9);
    expect(h.heightAt(3, 0)).toBeCloseTo(5.6, 9);
    expect(h.heightAt(-1, 0)).toBeCloseTo(5.2, 9); // 뿌리 뒤 반원도 s = 0이라 한 단이다
    const sea = place([bw()], flat(0));
    expect(sea.heightAt(1, 0)).toBeCloseTo(2.8, 9);
    expect(sea.heightAt(20, 0)).toBeCloseTo(5.6, 9);
  });
  it('테트라포드 비탈은 5.0 − 1.5 × e, 비탈 끝에서 지형으로 이어진다', () => {
    const h = place([bw()], flat(0));
    expect(h.heightAt(20, -2.5)).toBeCloseTo(3.5, 9);
    expect(h.heightAt(20, -3.5)).toBeCloseTo(2.0, 9);
    expect(h.heightAt(20, -5)).toBe(0); // 더미 밖은 지형 그대로
    expect(h.heightAt(20, 2.5)).toBe(0); // 테트라포드 없는 쪽
    expect(h.raisedAt(20, 2.5)).toBe(-Infinity);
    expect(h.raisedAt(20, -2.5)).toBeCloseTo(3.5, 9);
  });
  it('지형이 윗길보다 높으면 지형이 그대로 나온다(방파제가 땅에 묻힌 곳)', () => {
    const h = place([bw()], (x) => (x < 10 ? 7 : 0));
    expect(h.heightAt(5, 0)).toBe(7);
    expect(h.heightAt(20, 0)).toBeCloseTo(5.6, 9);
  });
  it('거르기 상자(pts 둘레 16 m) 밖은 지형 값 그대로다', () => {
    const calls: number[] = [];
    const h = place([bw()], (x, z) => (calls.push(1), x * 0.001 + z * 0.002));
    const before = calls.length;
    expect(h.heightAt(-200, 300)).toBeCloseTo(-200 * 0.001 + 300 * 0.002, 12);
    expect(calls.length - before).toBe(1); // 지형을 한 번만 읽는다
    expect(h.raisedAt(-200, 300)).toBe(-Infinity);
  });
  it('방파제가 둘이어도 각자의 자리에서 계산한다', () => {
    const h = place([bw({ id: 'a' }), bw({ id: 'b', pts: [[0, 100], [40, 100]], armor: 'right' })], flat(0));
    expect(h.heightAt(20, 100)).toBeCloseTo(5.6, 9);
    expect(h.heightAt(20, 102.5)).toBeCloseTo(3.5, 9); // b의 오른쪽(+z)
    expect(h.heightAt(20, 97.5)).toBe(0);
    expect(h.heightAt(20, -2.5)).toBeCloseTo(3.5, 9); // a의 왼쪽(−z)
  });
});

describe('걷기 문(밖에서 안으로만 막는 것은 테트라포드와 벽, 윗길 가장자리는 양쪽으로 막는다)', () => {
  const sea = makeHarbor(gpOf({ breakwaters: [bw()], shelters: [sh()] }), flat(0));
  it("테트라포드 자리로 걸어 들어가면 'armor'", () => {
    expect(sea.walkGate(20, -5, 20, -4.5)).toBe('armor');
    expect(sea.walkGate(20, -6, 20, -5.5)).toBe('ok'); // 더미 밖
  });
  it("등대 몸통으로 들어가면 'wall', 대합실 발자국(+0.3 m)에 들어가도 'wall'", () => {
    expect(sea.walkGate(43, 0, 41, 0)).toBe('wall');
    expect(sea.walkGate(100, 3, 100, 2.1)).toBe('ok'); // 발자국 가장자리(1.75)에서 0.35 m: 아직 막히지 않음
    expect(sea.walkGate(100, 2.1, 100, 2.0)).toBe('wall'); // 0.25 m: 막힘
    expect(sea.walkGate(100, 4, 100, 0)).toBe('wall');
  });
  it("윗길 발자국의 안팎을 드나들 때 높이 차가 1.0 m를 넘으면 'edge'(안에서 밖으로도 막힌다)", () => {
    expect(sea.walkGate(20, 0, 20, 2)).toBe('edge'); // 윗길 5.6 − 바닥 0
    expect(sea.walkGate(20, 2, 20, 0)).toBe('edge');
    expect(sea.walkGate(20, 0, 20, 1)).toBe('ok'); // 둘 다 윗길 안
  });
  it('뿌리에서는 열리고 바다 쪽에서는 닫힌다(윗길 5.6 − 바깥 땅 ≤ 1.0이면 드나든다)', () => {
    const land = makeHarbor(gpOf({ breakwaters: [bw({ armor: 'none' })] }), flat(4.7));
    // 뿌리 땅 4.7 → 한 단 (4.7 + 5.6) ÷ 2 = 5.15: 땅과의 차 0.45
    expect(land.walkGate(1, 2, 1, 0)).toBe('ok');
    expect(land.walkGate(1, 0, 1, 2)).toBe('ok');
    // 한 단이 끝난 곳(s ≥ 3)은 5.6 − 4.7 = 0.9 ≤ 1.0이라 아직 열린다
    expect(land.walkGate(20, 2, 20, 0)).toBe('ok');
    const lower = makeHarbor(gpOf({ breakwaters: [bw({ armor: 'none' })] }), flat(4.5));
    expect(lower.walkGate(1, 2, 1, 0)).toBe('ok'); // (4.5 + 5.6) ÷ 2 − 4.5 = 0.55
    expect(lower.walkGate(20, 2, 20, 0)).toBe('edge'); // 5.6 − 4.5 = 1.1
  });
  it('안에서 밖으로는 늘 나갈 수 있다(테트라포드와 벽은 밖에서 안으로만 막는다)', () => {
    expect(sea.walkGate(20, -4.5, 20, -5)).toBe('ok'); // 더미 안 → 더미 밖
    expect(sea.walkGate(20, -4.5, 20, -4)).toBe('ok'); // 더미 안 → 더미 안
    expect(sea.walkGate(41, 0, 43, 0)).toBe('ok'); // 등대 몸통 안 → 밖(받침 위)
    expect(sea.walkGate(100, 2.0, 100, 2.1)).toBe('ok'); // 대합실 둘레 안 → 밖
    expect(sea.walkGate(100, 0, 100, 4)).toBe('ok');
  });
  it('상자 밖의 걸음은 늘 ok', () => {
    expect(sea.walkGate(500, 500, 501, 500)).toBe('ok');
  });
});

describe('내리지 않는 자리(keepOut)', () => {
  const sea = makeHarbor(gpOf({ breakwaters: [bw()], shelters: [sh()] }), flat(0));
  it('가운데선에서 3.5 m 안(윗길 반 너비 1.5 + 2.0)', () => {
    expect(sea.keepOut(20, 3.5)).toBe(true);
    expect(sea.keepOut(20, 3.6)).toBe(false); // 테트라포드가 없는 쪽
    expect(sea.keepOut(-3.5, 0)).toBe(true); // 뿌리 뒤 반원 둘레도
  });
  it('테트라포드 자리는 가운데선에서 멀어도 내리지 않는 자리다', () => {
    expect(sea.keepOut(20, -4.8)).toBe(true);
    expect(sea.keepOut(20, -4.9)).toBe(false);
  });
  it('등대 받침 가장자리에서 2.0 m 안(머리에서 5.0 m)', () => {
    const lightOnly = makeHarbor(gpOf({ breakwaters: [bw({ armor: 'none' })] }), flat(0));
    expect(lightOnly.keepOut(45, 0)).toBe(true);
    expect(lightOnly.keepOut(45.1, 0)).toBe(false);
    expect(lightOnly.keepOut(40, 5)).toBe(true);
  });
  it('대합실 발자국에서 1.0 m 안', () => {
    expect(sea.keepOut(100, 2.7)).toBe(true); // 가장자리 1.75에서 0.95 m
    expect(sea.keepOut(100, 2.8)).toBe(false); // 1.05 m
    expect(sea.keepOut(100, 0)).toBe(true);
  });
  it('방파제와 먼 곳은 아니다', () => {
    expect(sea.keepOut(300, 300)).toBe(false);
  });
});

describe('방파제 상자의 빠른 선분 검사', () => {
  const box = [0, 0, 10, 10] as const;
  it('같은 축 바깥쪽 멀리 있는 선분만 바로 제외한다', () => {
    for (const [x0, z0, x1, z1] of [[-100, 5, -1, 5], [11, 4, 100, 0], [5, -100, 0, -0.01], [0, 10.01, 10, 20]]) {
      expect(segmentHitsBox(x0, z0, x1, z1, box)).toBe(false);
    }
  });
  it('대각선·가로지르기·상자 안의 선분은 그대로 검사해 통과시킨다', () => {
    for (const [x0, z0, x1, z1] of [[-1, -1, 11, 11], [-1, 5, 11, 5], [1, 2, 3, 4], [0, 0, 0, 0]]) {
      expect(segmentHitsBox(x0, z0, x1, z1, box)).toBe(true);
    }
    expect(segmentHitsBox(-1, 2, 2, -1, box)).toBe(true);
    expect(segmentHitsBox(-4, 1, 1, -4, box)).toBe(false); // 대각선의 범위는 겹치지만 상자에는 닿지 않는다
  });
  it('모서리 한 점과 수평·수직 경계에 닿는 선분도 빠뜨리지 않는다', () => {
    for (const [x0, z0, x1, z1] of [[-1, 1, 1, -1], [-5, 0, 0, 0], [0, -5, 0, 15], [10, -5, 10, 15], [-5, 10, 15, 10]]) {
      expect(segmentHitsBox(x0, z0, x1, z1, box)).toBe(true);
      expect(segmentHitsBox(x1, z1, x0, z0, box)).toBe(true);
    }
  });
});

describe('배 옮김 길 검사(boatPathBlocked)', () => {
  const lv = 2;
  const sea = makeHarbor(gpOf({ breakwaters: [bw()] }), flat(0));
  it('윗길을 가로지르면 막힌다', () => {
    expect(sea.boatPathBlocked(20, 10, 20, -10, lv)).toBe(true);
    expect(sea.boatPathBlocked(20, 10, 20, 5, lv)).toBe(false); // 윗길에 닿지 않음
  });
  it('물 밖 테트라포드(물 깊이 0.63 m 미만)를 지나면 막히고, 깊이 잠긴 끝자락 위는 지나간다', () => {
    expect(sea.boatPathBlocked(20, -10, 20, -3, lv)).toBe(true); // e = 1.5 → 더미 2.75 m, 물 높이 2
    // 더미 끝자락: z = −4에서 더미 1.25 m → 물 깊이 0.75 ≥ 0.63
    expect(sea.boatPathBlocked(20, -10, 20, -4, lv)).toBe(false);
    // 깊이가 0.63 m보다 얕으면 막힌다: 더미 1.5 m(e = 2.333, z = −3.83)에서 깊이 0.5
    expect(sea.boatPathBlocked(20, -10, 20, -3.83, lv)).toBe(true);
  });
  it('시작 자리가 윗길 위면 윗길을 벗어난 뒤부터 본다', () => {
    expect(sea.boatPathBlocked(20, 0, 20, 10, lv)).toBe(false); // 테트라포드 없는 쪽으로 내려감
    expect(sea.boatPathBlocked(20, 0, 20, -10, lv)).toBe(true); // 테트라포드 쪽으로 내려감
    expect(sea.boatPathBlocked(20, 0, 20, 1, lv)).toBe(false); // 윗길 안에서만 움직임
  });
  it('상자 밖의 길은 바로 거짓, 상자를 지나는 길은 훑는다', () => {
    expect(sea.boatPathBlocked(-100, -100, -90, -90, lv)).toBe(false);
    expect(sea.boatPathBlocked(-100, 0, 100, 0, lv)).toBe(true); // 두 끝은 상자 밖이지만 선이 윗길을 가른다
  });
  it('물이 아주 높으면(윗면 5.6 m보다 0.63 m 이상 높으면) 지나갈 수 있다', () => {
    expect(sea.boatPathBlocked(20, 10, 20, -10, 6.3)).toBe(false);
    expect(sea.boatPathBlocked(20, 10, 20, -10, 6.2)).toBe(true);
  });
});

describe('가까운 방파제(near)와 가까운 대합실(shelterNear)', () => {
  const sea = makeHarbor(gpOf({ breakwaters: [bw()], shelters: [sh({ id: 'a', x: 100, z: 0 }), sh({ id: 'b', x: 200, z: 0 })] }), flat(0));
  it('near는 윗길 가장자리에서 r m 안', () => {
    expect(sea.near(20, 5, 3)).toBe(false); // 가운데선에서 5 − 1.5 = 3.5
    expect(sea.near(20, 5, 3.6)).toBe(true);
    expect(sea.near(-3, 0, 1.6)).toBe(true); // 뿌리 뒤
  });
  it('near는 등대 받침과 테트라포드 더미도 방파제로 본다', () => {
    // (46, 8)은 머리에서 10 m: 받침 가장자리까지 7 m, 머리 너머 더미(받침에서 3.33 m까지)의 끝까지 3.67 m
    expect(sea.near(46, 8, 3)).toBe(false);
    expect(sea.near(46, 8, 4)).toBe(true);
    expect(sea.near(46, 5, 3)).toBe(true); // 더미 끝까지 1.5 m
    expect(sea.near(20, -8, 2.5)).toBe(false); // 더미 끝(가운데선에서 4.83 m)까지 3.17 m
    expect(sea.near(20, -8, 3.5)).toBe(true);
  });
  it('near는 대합실을 방파제로 보지 않는다', () => {
    expect(sea.near(100, 0, 5)).toBe(false);
  });
  it('shelterNear는 가운데에서 r m 안의 가장 가까운 대합실, 없으면 null', () => {
    expect(sea.shelterNear(105, 0, 12)?.id).toBe('a');
    expect(sea.shelterNear(190, 0, 12)?.id).toBe('b');
    expect(sea.shelterNear(150, 0, 12)).toBeNull();
    expect(sea.shelterNear(150, 0, 60)?.id).toBe('a'); // 둘 다 50 m: 앞선 것이 이긴다
  });
});

describe('빈 항구(방파제도 대합실도 없을 때)', () => {
  const ground: GroundFn = (x, z) => Math.sin(x * 0.1) * 3 + z * 0.05;
  for (const [name, gp] of [['항목이 없는 장소', gpOf()], ['빈 목록', gpOf({ breakwaters: [], shelters: [] })], ['장소 없음(null)', null]] as const) {
    it(`${name}: 모든 함수가 지형 값을 그대로 돌려준다`, () => {
      const h = makeHarbor(gp, ground);
      expect(h.empty).toBe(true);
      for (const [x, z] of [[0, 0], [20, 1.5], [-300, 70.5]]) {
        expect(h.heightAt(x, z)).toBe(ground(x, z));
        expect(h.raisedAt(x, z)).toBe(-Infinity);
        expect(h.keepOut(x, z)).toBe(false);
        expect(h.near(x, z, 100)).toBe(false);
        expect(h.shelterNear(x, z, 100)).toBeNull();
        expect(h.walkGate(x, z, x + 1, z + 1)).toBe('ok');
        expect(h.boatPathBlocked(x, z, x + 50, z, 0)).toBe(false);
      }
    });
  }
  it('방파제나 대합실이 하나라도 있으면 빈 항구가 아니다', () => {
    expect(makeHarbor(gpOf({ breakwaters: [bw()] }), ground).empty).toBe(false);
    expect(makeHarbor(gpOf({ shelters: [sh()] }), ground).empty).toBe(false);
  });
});

describe('대합실 발자국', () => {
  it('가로 6.0 × 세로 3.5의 네모를 dirDeg만큼 돌린 것(앞면이 dirDeg 쪽을 본다)', () => {
    const north = new ShelterShape(sh({ x: 0, z: 0, dirDeg: 0 })); // 앞이 북(−z): 깊이 3.5가 z, 너비 6.0이 x
    expect(north.contains(2.9, 1.7)).toBe(true);
    expect(north.contains(3.1, 0)).toBe(false);
    expect(north.contains(0, 1.8)).toBe(false);
    const east = new ShelterShape(sh({ x: 0, z: 0, dirDeg: 90 })); // 앞이 동(+x): 깊이가 x, 너비가 z
    expect(east.contains(1.7, 2.9)).toBe(true);
    expect(east.contains(1.8, 0)).toBe(false);
    expect(east.contains(0, 3.1)).toBe(false);
    expect(east.dist(1.75 + 0.3, 0)).toBeCloseTo(0.3, 9);
  });
  it('네 귀와 가운데, 그리고 0.5 m 격자', () => {
    const s = new ShelterShape(sh({ x: 0, z: 0, dirDeg: 0 }));
    const cc = s.cornersAndCenter();
    expect(cc).toHaveLength(5);
    expect(cc.some(([x, z]) => Math.abs(x - 3) < 1e-9 && Math.abs(z - 1.75) < 1e-9)).toBe(true);
    expect(cc.some(([x, z]) => Math.abs(x) < 1e-9 && Math.abs(z) < 1e-9)).toBe(true);
    expect(s.dense()).toHaveLength(8 * 13);
  });
  it('발자국의 높이 차를 잰다', () => {
    const slope: GroundFn = (x) => 5 + 0.5 * x; // 동쪽으로 오를수록 높다
    const r = shelterFootprintRange(slope, sh({ x: 0, z: 0, dirDeg: 0 })); // 너비 6.0이 x 방향
    expect(r.range).toBeCloseTo(3.0, 9);
    expect(r.lo).toBeCloseTo(3.5, 9);
    expect(r.hi).toBeCloseTo(6.5, 9);
  });
});

/* ─────────── 대이작도의 진짜 지형과 진짜 배·걷기 계산으로 2-2의 표를 그대로 옮긴다 ─────────── */
const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8'));
const rawU16 = readFileSync('public/terrain/ijak.u16');
const hf = new Heightfield(meta, decodeU16(new Uint16Array(rawU16.buffer, rawU16.byteOffset, rawU16.byteLength / 2), meta.hmin, meta.hmax));
const T: GroundFn = (x, z) => hf.heightAt(x, z);
const real = toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8')), meta.scale);
const ijakPier = real.piers.find((p) => p.id === 'ijak-pier')!;

/**
 * 시험 방파제(2-2): 뿌리는 대이작 선착장에서 오른쪽으로 20 m, 뭍 쪽으로 inland m 들어간 곳.
 * 선착장과 같은 방향으로 28 m 뻗고, 거기서 오른쪽으로 30도 꺾어 16 m 더 간다. 왼쪽에 테트라포드, 끝에 등대.
 */
function testBreakwater(inland = 4) {
  const [dx, dz] = bearingDir(ijakPier.dirDeg);
  const px = -dz;
  const pz = dx; // 선착장에서 오른쪽
  const r0: [number, number] = [ijakPier.x + px * 20 - dx * inland, ijakPier.z + pz * 20 - dz * inland];
  const p1: [number, number] = [r0[0] + dx * 28, r0[1] + dz * 28];
  const a = (30 * Math.PI) / 180;
  const ex = dx * Math.cos(a) - dz * Math.sin(a);
  const ez = dx * Math.sin(a) + dz * Math.cos(a);
  const p2: [number, number] = [p1[0] + ex * 16, p1[1] + ez * 16];
  const b: Breakwater = { id: 'test-bw', name: '시험 방파제', pts: [r0, p1, p2], armor: 'left', light: { color: 'green', sec: 5 } };
  const harbor = makeHarbor(gpOf({ breakwaters: [b] }), T);
  const shape = new BreakwaterShape(b, T(r0[0], r0[1]));
  /** along m(뿌리에서 윗길을 따라) 위의 점과 그 자리의 방향 */
  const at = (along: number): { x: number; z: number; dx: number; dz: number } => {
    const first = along <= 28;
    const base = first ? r0 : p1;
    const d = first ? [dx, dz] : [ex, ez];
    const t = first ? along : along - 28;
    return { x: base[0] + d[0] * t, z: base[1] + d[1] * t, dx: d[0], dz: d[1] };
  };
  return { b, r0, p1, p2, dx, dz, ex, ez, harbor, shape, at };
}

describe('대이작도 지형 위의 시험 방파제(설계서 2-2의 표를 시험으로 옮긴 것)', () => {
  const W = testBreakwater();
  const H = W.harbor;
  const depthAt = (lv: number) => (x: number, z: number) => lv - H.heightAt(x, z);

  it('밑그림: 뿌리의 땅 5.49 m, 꺾이는 곳의 바닥 +1.30 m, 머리의 바닥 −0.04 m', () => {
    expect(T(...W.r0)).toBeCloseTo(5.49, 2);
    expect(T(...W.p1)).toBeCloseTo(1.3, 2);
    expect(T(...W.p2)).toBeCloseTo(-0.04, 2);
  });

  /** 방파제를 향해 전속으로 60초: 튕기고, 윗길 자리에 들어가지 않고, 선을 넘지 않고, 물 밖으로 나가지 않는다 */
  function boatRuns(w: ReturnType<typeof testBreakwater>) {
    const segs: [[number, number], [number, number]][] = [[w.r0, w.p1], [w.p1, w.p2]];
    const cross = (x0: number, z0: number, x1: number, z1: number) =>
      segs.some(([A, B]) => {
        const d = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        const P = [x0, z0];
        const Q = [x1, z1];
        return d(P, Q, A) * d(P, Q, B) < 0 && d(A, B, P) * d(A, B, Q) < 0;
      });
    let runs = 0;
    let bounced = 0;
    const bad: string[] = [];
    for (const lv of [4.03, 2.5, 1.0, -0.5]) {
      const depth = (x: number, z: number) => lv - w.harbor.heightAt(x, z);
      for (const side of [-1, 1])
        for (const along of [6, 14, 22, 30, 38])
          for (const off of [14, 22]) {
            const t = w.at(along);
            const sx = t.x + t.dz * side * off;
            const sz = t.z - t.dx * side * off;
            if (depth(sx, sz) < DRAFT + 0.3) continue; // 출발 자리가 물이 아니면 건너뜀
            const b = newBoat(sx, sz, Math.atan2(t.x - sx, t.z - sz));
            runs++;
            let hit = false;
            for (let i = 0; i < 1200; i++) {
              const ox = b.x;
              const oz = b.z;
              if (stepBoat(b, { x: 0, y: 1 }, 0.05, depth, 1400).bounced) hit = true;
              const tag = `lv=${lv} side=${side} along=${along} off=${off}`;
              if (w.shape.onCrest(b.x, b.z)) bad.push(`윗길 자리에 들어감 ${tag}`);
              if (cross(ox, oz, b.x, b.z)) bad.push(`선을 넘음 ${tag}`);
              if (depth(b.x, b.z) < 0) bad.push(`물 밖에 있음 ${tag}`);
            }
            if (hit) bounced++;
          }
    }
    return { runs, bounced, bad };
  }

  it('배가 지나가지 못한다: 물 높이 네 가지에서 양쪽 여러 자리 27번, 모두 튕기고 들어간 적·넘은 적 0번', () => {
    const r = boatRuns(W);
    expect(r.bad.slice(0, 5)).toEqual([]);
    expect(r.runs).toBe(27);
    expect(r.bounced).toBe(27);
  }, 30000);

  it('뿌리가 낮아도(뿌리 땅 4.75 m) 같다: 29번 모두 튕기고 들어간 적·넘은 적 0번', () => {
    // 같은 줄의 안쪽 자리 가운데 땅이 4.75 m에 가장 가까운 곳을 뿌리로 쓴다
    let inland = 4;
    let best = Infinity;
    for (let t = -2; t <= 12; t += 0.05) {
      const w = testBreakwater(t);
      const gap = Math.abs(T(...w.r0) - 4.75);
      if (gap < best) {
        best = gap;
        inland = t;
      }
    }
    const low = testBreakwater(inland);
    expect(T(...low.r0)).toBeCloseTo(4.75, 1);
    const r = boatRuns(low);
    expect(r.bad.slice(0, 5)).toEqual([]);
    expect(r.runs).toBe(29);
    expect(r.bounced).toBe(29);
  }, 30000);

  /** 사람 걷기 한 걸음씩: 문이 막지 않으면 stepWalk로 간다 */
  function walker(lv: number, from: { x: number; z: number }) {
    const depth = depthAt(lv);
    const w = { x: from.x, z: from.z, yaw: 0 };
    const why: string[] = [];
    const walkTo = (tx: number, tz: number, secs: number): boolean => {
      for (let i = 0; i < secs * 20; i++) {
        const d = Math.hypot(tx - w.x, tz - w.z);
        if (d < 0.3) return true;
        const mv: [number, number] = [(tx - w.x) / d, (tz - w.z) / d];
        const nx = w.x + mv[0] * WALK.speed * 0.05;
        const nz = w.z + mv[1] * WALK.speed * 0.05;
        const g = H.walkGate(w.x, w.z, nx, nz);
        if (g !== 'ok') {
          why.push(g);
          return false;
        }
        if (!stepWalk(w, mv, 0.05, depth).moved) {
          why.push('deep');
          return false;
        }
      }
      return false;
    };
    return { w, walkTo, why, depth };
  }

  it('사람이 뿌리로 올라 꺾이는 곳을 지나 등대 앞까지 가고, 되돌아 뭍으로 내려온다(가장 높은 물과 가장 낮은 물)', () => {
    const [hx, hz] = W.p2;
    const front: [number, number] = [hx - W.ex * 1.8, hz - W.ez * 1.8];
    for (const lv of [4.03, -4.03]) {
      const k = walker(lv, { x: W.r0[0] - W.dx * 1.0, z: W.r0[1] - W.dz * 1.0 });
      const tag = `lv=${lv}`;
      expect(k.depth(k.w.x, k.w.z), `출발 자리 ${tag}`).toBeLessThan(WALK.maxDepth);
      expect(k.walkTo(W.p1[0], W.p1[1], 40), `뿌리→꺾이는 곳 ${tag} ${k.why}`).toBe(true);
      expect(k.walkTo(front[0], front[1], 40), `꺾이는 곳→등대 앞 ${tag} ${k.why}`).toBe(true);
      expect(H.heightAt(k.w.x, k.w.z)).toBeCloseTo(5.6, 6); // 등대 앞의 높이
      expect(k.walkTo(W.p1[0], W.p1[1], 60), `되돌아 꺾이는 곳 ${tag}`).toBe(true);
      expect(k.walkTo(W.r0[0] + W.dx * 1.5, W.r0[1] + W.dz * 1.5, 80), `뿌리로 돌아가기 ${tag}`).toBe(true);
      expect(k.walkTo(W.r0[0] - W.dx * 5, W.r0[1] - W.dz * 5, 20), `뭍으로 내려가기 ${tag}`).toBe(true);
    }
  });

  it('윗길 가운데(뿌리에서 16 m)에서 양옆으로 내려가려 하면 양쪽 모두 막힌다(가장 높은 물과 가장 낮은 물)', () => {
    for (const lv of [4.03, -4.03]) {
      const mid = W.at(16);
      for (const side of [-1, 1]) {
        const k = walker(lv, { x: mid.x, z: mid.z });
        const got = k.walkTo(mid.x + mid.dz * side * 4, mid.z - mid.dx * side * 4, 10);
        expect(got, `lv=${lv} side=${side}`).toBe(false);
        expect(W.shape.onCrest(k.w.x, k.w.z)).toBe(true);
        // 왼쪽(테트라포드 쪽)은 더미로 들어서는 걸음이 먼저 막혀 'armor', 오른쪽은 가장자리라 'edge'
        expect(k.why[0]).toBe(side === 1 ? 'armor' : 'edge');
      }
    }
  });

  it('가장 낮은 물에, 드러난 바닥에서 옆면 쪽과 테트라포드 쪽으로 걸어가면 막히고 까닭도 맞다(오른쪽 edge, 왼쪽 armor)', () => {
    const lv = -4.03;
    let tried = 0;
    for (const side of [-1, 1])
      for (const along of [10, 18, 26]) {
        const t = W.at(along);
        const start = { x: t.x + t.dz * side * 14, z: t.z - t.dx * side * 14 };
        if (depthAt(lv)(start.x, start.z) >= WALK.maxDepth) continue; // 드러나지 않은 자리는 건너뜀
        const k = walker(lv, start);
        let entered = false;
        const orig = k.walkTo(t.x, t.z, 30);
        entered = W.shape.onCrest(k.w.x, k.w.z);
        tried++;
        expect(orig, `side=${side} along=${along}`).toBe(false);
        expect(entered).toBe(false);
        expect(k.why[0], `side=${side} along=${along}`).toBe(side === 1 ? 'armor' : 'edge');
      }
    expect(tried).toBeGreaterThanOrEqual(4);
  });

  it('등대 몸통 안으로는 못 들어간다', () => {
    const [hx, hz] = W.p2;
    const k = walker(4.03, { x: hx - W.ex * 1.8, z: hz - W.ez * 1.8 });
    expect(k.walkTo(hx, hz, 5)).toBe(false);
    expect(k.why[0]).toBe('wall');
    expect(Math.hypot(k.w.x - hx, k.w.z - hz)).toBeGreaterThanOrEqual(HARBOR.TOWER_R - 0.2);
  });

  it('방파제로 바로 내리지 않는다: 가장 높은 물에 방파제 옆 10자리에서 내릴 곳을 찾으면, 덧씌우기만 할 때는 방파제 위가 뽑히고 내리지 않는 자리를 넣으면 0자리', () => {
    const lv = 4.03;
    const depth = depthAt(lv);
    const land = (x: number, z: number) => (H.keepOut(x, z) ? 99 : depth(x, z));
    const onBody = (x: number, z: number) => W.shape.onCrest(x, z) || H.raisedAt(x, z) > -Infinity || W.shape.locate(x, z).dist <= HARBOR.CREST_W / 2 + HARBOR.KEEP_OUT - 1e-6;
    let spots = 0;
    let plainOn = 0;
    let keepOn = 0;
    let keepFound = 0;
    for (const along of [8, 16, 24, 32, 40])
      for (const side of [-1, 1]) {
        const t = W.at(along);
        const bx = t.x + t.dz * side * 7;
        const bz = t.z - t.dx * side * 7;
        if (depth(bx, bz) < DRAFT) continue;
        spots++;
        const plain = findDry(depth, bx, bz, WALK.landRange);
        if (plain && W.shape.locate(plain.x, plain.z).dist <= HARBOR.CREST_W / 2 + 6) plainOn++;
        const q = findDry(land, bx, bz, WALK.landRange);
        if (q) {
          keepFound++;
          if (onBody(q.x, q.z)) keepOn++;
        }
      }
    expect(spots).toBe(10);
    expect(plainOn).toBeGreaterThan(0);
    expect(keepFound).toBe(10);
    expect(keepOn).toBe(0);
  });

  it('밀어내기가 방파제를 건너뛰지 않는다: 물 높이 여덟 가지, 얹힌 배 105번에서 지금 방식은 방파제를 지나가는 경우가 있고, 길 검사를 넣으면 0번', () => {
    const through = (x0: number, z0: number, x1: number, z1: number, lv: number) => {
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25);
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n;
        const z = z0 + ((z1 - z0) * i) / n;
        if (W.shape.onCrest(x, z) || H.raisedAt(x, z) > lv) return true;
      }
      return false;
    };
    let cases = 0;
    let plainThrough = 0;
    let safeThrough = 0;
    let safeLost = 0;
    for (const lv of [2.5, 2.0, 1.5, 1.0, 0.5, 0, -1, -2]) {
      const depth = depthAt(lv);
      for (const side of [-1, 1])
        for (const along of [6, 10, 14, 18, 22, 26, 30, 34, 38, 42])
          for (const off of [3, 5, 8, 12]) {
            const t = W.at(along);
            const x = t.x + t.dz * side * off;
            const z = t.z - t.dx * side * off;
            const d = depth(x, z);
            if (d < -0.3 || d >= DRAFT * 0.9) continue; // 얹힌 배만
            if (W.shape.onCrest(x, z) || H.raisedAt(x, z) > -Infinity) continue; // 배는 방파제 자리 안에 있을 수 없다
            cases++;
            const need = DRAFT + WALK.pushMargin;
            const plain = findDeep(depth, x, z, need, WALK.pushSearch);
            const safe = findDeep((qx, qz) => {
              const dd = depth(qx, qz);
              return dd >= need && H.boatPathBlocked(x, z, qx, qz, lv) ? -99 : dd;
            }, x, z, need, WALK.pushSearch);
            if (plain && through(x, z, plain.x, plain.z, lv)) plainThrough++;
            if (safe && through(x, z, safe.x, safe.z, lv)) safeThrough++;
            if (plain && !safe) safeLost++;
          }
    }
    expect(cases).toBe(105);
    expect(plainThrough).toBe(31);
    expect(safeThrough).toBe(0);
    expect(safeLost).toBe(20); // 길 검사를 넣은 대가: 밀어낼 곳을 못 찾는 경우(설계서 14장)
  }, 60000);

  it('윗길에서 배를 탄다: 윗길 6자리 × 물 높이 네 가지 24번에서 배 둘 곳을 찾고, 물 밖 테트라포드를 넘어가지 않는다', () => {
    let trials = 0;
    let found = 0;
    let overArmor = 0;
    for (const lv of [4.03, 3, 2, 1]) {
      const depth = depthAt(lv);
      for (const s of [8, 14, 20, 26, 32, 38]) {
        const t = W.at(s);
        trials++;
        const need = DRAFT + WALK.boardMargin;
        const safe = findDeep((qx, qz) => {
          const d2 = depth(qx, qz);
          return d2 >= need && H.boatPathBlocked(t.x, t.z, qx, qz, lv) ? -99 : d2;
        }, t.x, t.z, need, WALK.boardSearch);
        if (safe) {
          found++;
          // 사람 자리에서 배 자리까지 0.25 m 간격으로 훑어 물 밖 테트라포드(올려놓은 높이가 물 높이보다 높은 곳)를 밟는지
          const n = Math.ceil(Math.hypot(safe.x - t.x, safe.z - t.z) / 0.25);
          let hit = false;
          for (let i = 0; i <= n; i++) {
            const x = t.x + ((safe.x - t.x) * i) / n;
            const z = t.z + ((safe.z - t.z) * i) / n;
            if (!W.shape.onCrest(x, z) && H.raisedAt(x, z) > lv) hit = true;
          }
          if (hit) overArmor++;
        }
      }
    }
    expect(trials).toBe(24);
    expect(found).toBe(18);
    expect(overArmor).toBe(0);
  }, 30000);

  it('계산이 가볍다: 방파제 가까이에서 덧씌운 높이 100만 번이 지형만 읽을 때의 몇 배 안쪽이다', () => {
    const cx = (W.r0[0] + W.p1[0]) / 2;
    const cz = (W.r0[1] + W.p1[1]) / 2;
    const run = (f: (x: number, z: number) => number) => {
      const t0 = performance.now();
      let s = 0;
      for (let i = 0; i < 1e6; i++) s += f(cx - 50 + (i % 100), cz - 50 + Math.floor(i / 100) % 100);
      return { ms: performance.now() - t0, s };
    };
    run(H.heightAt); // 데우기
    const over = run(H.heightAt);
    const base = run(T);
    expect(Number.isFinite(over.s)).toBe(true);
    // 설계서 2-2: 0.12~0.17초(지형만의 4~5배). 느린 컴퓨터에서도 흔들리지 않게 넉넉한 한도를 둔다.
    expect(over.ms).toBeLessThan(2000);
    expect(over.ms).toBeLessThan(base.ms * 30 + 200);
  });
});

/* ─────────── 지형과 맞는지 검사(만들 때만): 오류 여덟 가지와 경고 다섯 가지 ─────────── */
describe('checkHarborOnTerrain', () => {
  /**
   * 바탕 지형: x < −60은 높은 섬 안쪽(9 m), −60 ≤ x < 0은 5.5 m의 평지, x ≥ 0은 완만한 내리막(5.5 − 0.6x, −6 m까지).
   * 방파제는 (0, 0)에서 (40, 0)까지. 머리 땅은 −6 m. 이 바탕에는 오류도 경고도 없다.
   */
  const base: GroundFn = (x) => (x < -60 ? 9 : x < 0 ? 5.5 : Math.max(-6, 5.5 - 0.6 * x));
  const HW = 4.03;
  const run = (gp: Places, g: GroundFn = base, highWater = HW) => checkHarborOnTerrain(gp, g, { highWater });
  const good = (): Places => gpOf({ breakwaters: [bw()], shelters: [sh({ id: 's', x: -20, z: 30, dirDeg: 0 })] });
  /** 바탕 지형에서 area 안의 땅 높이만 바꾼다 */
  const patch = (area: (x: number, z: number) => boolean, h: number | ((x: number, z: number) => number), g: GroundFn = base): GroundFn => (x, z) => (area(x, z) ? (typeof h === 'number' ? h : h(x, z)) : g(x, z));
  const near = (cx: number, cz: number, r: number) => (x: number, z: number) => Math.hypot(x - cx, z - cz) <= r;

  it('바탕은 오류도 경고도 없다', () => {
    expect(run(good())).toEqual({ errors: [], warnings: [] });
  });
  it('항목이 없는 장소는 검사할 것이 없다', () => {
    expect(run(gpOf())).toEqual({ errors: [], warnings: [] });
  });

  describe('오류', () => {
    it('1. 뿌리의 땅이 가장 높은 물 + 0.27 m(4.3 m) 이상이 아니면', () => {
      const r = run(good(), patch(near(0, 0, 0.5), 3.6));
      expect(r.errors).toEqual(['t: 뿌리가 가장 높은 물에 잠깁니다(땅 3.60 m, 4.30 m 이상이어야 함)']);
      expect(run(good(), patch(near(0, 0, 0.5), 4.3)).errors).toEqual([]); // 딱 4.3 m는 통과
    });
    it('2. 뿌리에서 1.8 m 떨어진 뭍 쪽 반원에 오를 만한 마른 땅이 없으면', () => {
      // 반원 위의 땅이 4.3 m보다 낮다
      const low = run(good(), patch((x, z) => x < 0 && Math.hypot(x, z) < 3, 4.0));
      expect(low.errors).toEqual(['t: 뿌리로 오르내릴 마른 땅이 없습니다']);
      // 마르긴 했지만 윗길(5.6 m)보다 0.8 m 넘게 낮아 오를 수 없다: 4.6 m는 높이 차 1.0
      const step = run(good(), patch((x, z) => x < 0 && Math.hypot(x, z) < 3, 4.6));
      expect(step.errors).toEqual(['t: 뿌리로 오르내릴 마른 땅이 없습니다']);
      // 4.75 m는 높이 차 0.85라 아직 못 오른다
      expect(run(good(), patch((x, z) => x < 0 && Math.hypot(x, z) < 3, 4.75)).errors).toEqual(['t: 뿌리로 오르내릴 마른 땅이 없습니다']);
      // 4.8 m는 높이 차 0.8이라 통과
      expect(run(good(), patch((x, z) => x < 0 && Math.hypot(x, z) < 3, 4.8)).errors).toEqual([]);
    });
    it('3. 머리의 땅이 3.0 m보다 높아 머리가 뭍에 있으면', () => {
      const r = run(good(), patch(near(40, 0, 2), 5.0));
      expect(r.errors).toEqual(['t: 머리가 뭍에 있습니다(땅 5.00 m)']);
      expect(run(good(), patch(near(40, 0, 2), 3.0)).errors).toEqual([]);
    });
    it('4. 가운데선의 땅이 윗면(5.6 m) 이상인 길이가 절반 이상이면', () => {
      const buried = run(good(), patch((x, z) => x >= -1 && x <= 25 && Math.abs(z) < 3, 6.0));
      expect(buried.errors).toEqual(['t: 절반 넘게 땅에 묻힙니다']);
      const ok = run(good(), patch((x, z) => x >= -1 && x <= 15 && Math.abs(z) < 3, 6.0)); // 16/41
      expect(ok.errors).toEqual([]);
      // 절반 언저리: 22.5/41(≈0.55)은 묻힘, 20/41(≈0.49)은 통과
      expect(run(good(), patch((x, z) => x >= -1 && x <= 21.5 && Math.abs(z) < 3, 6.0)).errors).toEqual(['t: 절반 넘게 땅에 묻힙니다']);
      expect(run(good(), patch((x, z) => x >= -1 && x <= 19 && Math.abs(z) < 3, 6.0)).errors).toEqual([]);
    });
    it('5. 출발점이 가운데선에서 20 m보다 가까우면', () => {
      const g = good();
      g.start = { x: 20, z: 10, heading: 0 };
      expect(run(g).errors).toEqual(['t: 출발점과 너무 가깝습니다']);
      g.start = { x: 20, z: 20, heading: 0 };
      expect(run(g).errors).toEqual([]);
    });
    it('6. 관측 지점이 가운데선에서 10 m보다 가깝거나 대합실 발자국 안이면', () => {
      const g = good();
      g.viewpoints = [{ id: 'v', name: '관측', x: 20, z: 5, lookX: 20, lookZ: 100 }];
      expect(run(g).errors).toEqual(['t: 관측 지점 v와 겹칩니다']);
      g.viewpoints = [{ id: 'v', name: '관측', x: -20, z: 30, lookX: -20, lookZ: 100 }]; // 대합실 s 한가운데
      expect(run(g).errors).toEqual(['s: 관측 지점 v와 겹칩니다']);
      g.viewpoints = [{ id: 'v', name: '관측', x: 20, z: 12, lookX: 20, lookZ: 100 }];
      expect(run(g).errors).toEqual([]);
    });
    it('7. 대합실 발자국의 네 귀와 가운데 가운데 4.3 m보다 낮은 땅이 있으면', () => {
      const r = run(good(), patch(near(-20, 30, 8), 4.0));
      expect(r.errors).toEqual(['s: 대합실 자리가 가장 높은 물에 잠깁니다']);
    });
    it('8. 대합실 발자국 안의 높이 차가 3.5 m보다 크면', () => {
      // 동서로 0.7 m/m 오르는 비탈: 너비 6 m에 4.2 m. 가장 낮은 땅은 5.9 m라 7번은 통과
      const steep = patch(near(-20, 30, 8), (x) => 8 + 0.7 * (x + 20));
      expect(run(good(), steep).errors).toEqual(['s: 대합실 자리가 너무 가파릅니다(높이 차 4.20 m)']);
      const ok = patch(near(-20, 30, 8), (x) => 8 + 0.5 * (x + 20)); // 높이 차 3.0 m
      expect(run(good(), ok).errors).toEqual([]);
    });
  });

  describe('경고(파일은 만든다)', () => {
    it('가장 높은 물에 뿌리에서 섬 안쪽(땅 8 m 이상)으로 걸어갈 길이 없으면', () => {
      // 뿌리를 빙 둘러 물에 잠기는 고리(반지름 2.5~8 m)를 둔다. 뿌리 자리와 1.8 m 반원은 그대로 마른 땅
      const ring = patch((x, z) => Math.hypot(x, z) > 2.5 && Math.hypot(x, z) < 8, 3.0);
      const r = run(good(), ring);
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual(['t: 가장 높은 물에는 뿌리에서 섬 안쪽(땅 8 m 이상)으로 걸어갈 길이 없습니다']);
    });
    it('대합실 발자국 안의 높이 차가 1.2 m보다 크고 3.5 m 이하이면(받침 위에 선다)', () => {
      const r = run(good(), patch(near(-20, 30, 8), (x) => 8 + 0.3 * (x + 20))); // 1.8 m
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual(['s: 대합실 발자국의 높이 차가 1.80 m라 받침 위에 서게 됩니다']);
      expect(run(good(), patch(near(-20, 30, 8), (x) => 8 + 0.2 * (x + 20))).warnings).toEqual([]); // 1.2 m: 경고 없음
    });
    it('방파제나 대합실이 관측 지점의 사진 시야 안에 있으면', () => {
      const g = good();
      g.viewpoints = [{ id: 'v', name: '관측', x: -30, z: 0, lookX: 60, lookZ: 0 }]; // 방파제를 가로질러 바라봄
      const r = run(g);
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual(['t: 관측 지점 v의 사진 시야 안에 있습니다']);
      g.viewpoints = [{ id: 'v', name: '관측', x: -20, z: 80, lookX: -20, lookZ: 0 }]; // 대합실 쪽으로 바라봄
      expect(run(g).warnings).toEqual(['s: 관측 지점 v의 사진 시야 안에 있습니다']);
    });
    it('윗면(5.6 m)이 가장 높은 물 + 1.0 m보다 낮으면', () => {
      const r = run(good(), base, 5.0);
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual(['t: 윗면(5.60 m)이 가장 높은 물(5.00 m) + 1 m보다 낮습니다']);
    });
    it('방파제 둘레의 바닥이 모두 0 m보다 높아 평균 물 높이에도 항구 안이 마르면', () => {
      const dry: GroundFn = (x, z) => (x >= 5 ? 1.0 : base(x, z));
      const r = run(good(), dry);
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual(['t: 방파제 둘레의 바닥이 모두 0 m보다 높아 평균 물 높이에도 항구 안이 마릅니다']);
    });
  });

  it('여러 문제는 모두 모아 알린다(하나만 알리고 멈추지 않는다)', () => {
    const g = good();
    g.start = { x: 20, z: 0, heading: 0 };
    const r = run(g, patch((x, z) => Math.hypot(x - 40, z) <= 2 || Math.hypot(x, z) <= 0.5, 4.0));
    expect(r.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('대이작도 지형의 시험 방파제는 뿌리·머리·묻힘 검사를 통과한다(2-2의 숫자)', () => {
    const W = testBreakwater();
    const r = checkHarborOnTerrain(gpOf({ breakwaters: [W.b], start: real.start, viewpoints: real.viewpoints }), T, { highWater: 4.03 });
    expect(r.errors).toEqual([]);
  });
});

/* ─────────── 대합실 자리 찾기 ─────────── */
describe('findShelterSpot', () => {
  /** 선착장은 뿌리 (0, 0)에서 동쪽(90°)으로 40 m */
  const pier: Pier = { id: 'p', name: '부두', x: 0, z: 0, len: 40, dirDeg: 90 };
  it('평지를 찾는다: 뿌리에서 7~35 m, 앞면이 뿌리를 보고, 높이 차가 작다', () => {
    const plateau: GroundFn = (x) => (x <= 2 ? 5.5 : 5.5 - 0.6 * (x - 2));
    const s = findShelterSpot(pier, plateau)!;
    expect(s).not.toBeNull();
    expect(s.flat).toBe(true);
    expect(s.range).toBeCloseTo(0, 6);
    expect(s.dist).toBeGreaterThanOrEqual(7);
    expect(s.dist).toBeLessThanOrEqual(35);
    expect(s.dirDeg).toBeCloseTo(bearingTo(s.x, s.z, pier.x, pier.z), 9);
    expect(s.dist).toBeCloseTo(7, 0); // 점수에 거리 0.01 × m가 있어 가까운 쪽이 이긴다
  });
  it('뿌리보다 바다 쪽으로 2 m 넘게 나간 자리는 뺀다', () => {
    const all5: GroundFn = () => 5.5;
    const s = findShelterSpot(pier, all5)!;
    expect(s.x).toBeLessThanOrEqual(2 + 1e-9);
    const north: Pier = { ...pier, dirDeg: 0 }; // 북쪽(−z)으로 뻗는 선착장: 남쪽(+z)이 뭍
    const t = findShelterSpot(north, all5)!;
    expect(t.z).toBeGreaterThanOrEqual(-2 - 1e-9);
  });
  it('가파르면 높이 차를 돌려주고 평지가 아니라고 알린다', () => {
    const slope: GroundFn = (x) => 4.6 - 0.5 * x; // 뭍 쪽(−x)으로 오른다
    const s = findShelterSpot(pier, slope)!;
    expect(s).not.toBeNull();
    expect(s.flat).toBe(false);
    expect(s.range).toBeCloseTo(1.75, 6); // 앞면이 뿌리를 보면 깊이 3.5 m가 비탈 방향
    expect(s.range).toBeGreaterThan(HARBOR_CHECK.SHELTER_RANGE_FLAT);
  });
  it('방파제 선에서 6 m, 선착장 선에서 5 m보다 가까운 자리는 뺀다', () => {
    const all5: GroundFn = () => 5.5;
    const free = findShelterSpot(pier, all5)!;
    const onSpot: Breakwater = { id: 'b', name: '방파제', pts: [[free.x - 20, free.z + 2], [free.x + 20, free.z + 2]], armor: 'none' };
    const s = findShelterSpot(pier, all5, { breakwaters: [onSpot] })!;
    expect(s).not.toBeNull();
    const d = Math.min(...[0, 1].map(() => Math.abs(s.z - (free.z + 2))));
    expect(d).toBeGreaterThanOrEqual(6 - 1e-9);
    // 선착장 선(z = 0, x 0~40) 5 m 안은 뺀다
    expect(Math.abs(s.z) >= 5 || s.x < 0).toBe(true);
  });
  it('가운데 땅이 4.5~9 m가 아니거나 발자국의 가장 낮은 땅이 4.3 m보다 낮으면 맞는 곳이 없다', () => {
    expect(findShelterSpot(pier, () => 3.0)).toBeNull(); // 늘 물에 잠김
    expect(findShelterSpot(pier, () => 12)).toBeNull(); // 너무 높음
    const pockets: GroundFn = (x, z) => (Math.abs(x * 7 + z * 3) % 2 < 1 ? 3 : 5.5); // 어느 발자국에나 낮은 땅이 끼는 줄무늬
    expect(findShelterSpot(pier, pockets)).toBeNull();
  });
  it('사람이 자리를 정했으면 그 둘레 15 m만 훑는다', () => {
    const all5: GroundFn = () => 5.5;
    const around = { x: -30, z: 20 };
    const s = findShelterSpot(pier, all5, { around })!;
    expect(Math.hypot(s.x - around.x, s.z - around.z)).toBeLessThanOrEqual(15 + 1e-9);
    // 그 둘레가 모두 물이면 다른 곳을 찾지 않고 없다고 한다
    expect(findShelterSpot(pier, (x, z) => (Math.hypot(x - around.x, z - around.z) < 20 ? 3.0 : 5.5), { around })).toBeNull();
  });
  it('가장 높은 물을 바꾸면 마른 기준도 바뀐다', () => {
    const g: GroundFn = () => 5.0;
    expect(findShelterSpot(pier, g, { highWater: 4.03 })).not.toBeNull();
    expect(findShelterSpot(pier, g, { highWater: 4.9 })).toBeNull(); // 4.9 + 0.27 = 5.17 > 5.0
  });
  it('진짜 대이작 선착장: 평지가 없어 받침 위에 선다(설계서 2-4)', () => {
    const s = findShelterSpot(ijakPier, T)!;
    expect(s).not.toBeNull();
    expect(s.flat).toBe(false);
    expect(s.range).toBeGreaterThan(2);
    expect(s.range).toBeLessThan(HARBOR.SHELTER_BASE_MAX);
    expect(pierEnds(ijakPier).x0).toBe(ijakPier.x);
  });
  it('진짜 소이작·승봉도 선착장: 평지에 놓을 수 있다(설계서 2-4)', () => {
    for (const id of ['soijak-pier', 'seungbong-pier']) {
      const p = real.piers.find((q) => q.id === id)!;
      const s = findShelterSpot(p, T)!;
      expect(s, id).not.toBeNull();
      expect(s.flat, id).toBe(true);
    }
  });
});
