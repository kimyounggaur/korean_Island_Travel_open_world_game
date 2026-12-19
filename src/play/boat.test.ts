import { describe, expect, it } from 'vitest';
import { BOAT, DRAFT, findDeep, findDry, fwd, isGrounded, nearWater, newBoat, stepBoat, type DepthFn } from './boat';

import { Lever, type LeverStep } from './lever';
import { WALK } from './walk';

const DEEP = 5;
/** 가운데 반지름 100 m가 마른 섬(깊이 −2), 바깥은 깊이 5 m인 바다 */
const island: DepthFn = (x, z) => (Math.hypot(x, z) < 100 ? -2 : DEEP);
const open: DepthFn = () => DEEP;

describe('배: 얹힘과 방향', () => {
  it('깊이가 흘수(0.7)의 0.9배인 0.63 m보다 얕으면 얹힌다', () => {
    expect(isGrounded(0.62)).toBe(true);
    expect(isGrounded(0.64)).toBe(false);
    expect(isGrounded(-1)).toBe(true);
    expect(DRAFT).toBe(0.7);
  });

  it('방향 h=0은 남쪽(+z), h=π/2는 동쪽(+x)', () => {
    const [x0, z0] = fwd(0);
    expect(x0).toBeCloseTo(0);
    expect(z0).toBeCloseTo(1);
    const [x1, z1] = fwd(Math.PI / 2);
    expect(x1).toBeCloseTo(1);
    expect(z1).toBeCloseTo(0);
  });
});

describe('배: 움직임(시안 수치)', () => {
  it('깊은 바다에서 앞으로 0.1초: 가속 4.6, 끌림 0.55를 적용한다', () => {
    const b = newBoat(0, 0, 0);
    stepBoat(b, { x: 0, y: 1 }, 0.1, open, 1e6);
    expect(b.v).toBeCloseTo(4.6 * 0.1 * (1 - 0.55 * 0.1), 6);
    expect(b.z).toBeGreaterThan(0);
    expect(b.x).toBeCloseTo(0);
  });

  it('뒤로는 가속이 3.4로 느리다', () => {
    const b = newBoat();
    stepBoat(b, { x: 0, y: -1 }, 0.1, open, 1e6);
    expect(b.v).toBeCloseTo(-3.4 * 0.1 * (1 - 0.55 * 0.1), 6);
  });

  it('오래 앞으로 가면 속도가 약 8.1 m/s(4.6 ÷ 0.55에서 한 프레임 보정)에서 멈춘다(한도 10.5 아래)', () => {
    const b = newBoat();
    for (let i = 0; i < 1200; i++) stepBoat(b, { x: 0, y: 1 }, 0.05, open, 1e9);
    expect(b.v).toBeGreaterThan(8.0);
    expect(b.v).toBeLessThan(8.5);
    expect(b.v).toBeLessThanOrEqual(BOAT.vMax);
  });

  it('후진 속도는 −3.5 m/s를 넘지 않는다', () => {
    const b = newBoat();
    for (let i = 0; i < 1200; i++) stepBoat(b, { x: 0, y: -1 }, 0.05, open, 1e9);
    expect(b.v).toBeGreaterThanOrEqual(BOAT.vMin);
    expect(b.v).toBeLessThan(-2.5);
  });

  it('오른쪽 입력은 앞으로 갈 때 h를 줄이고(오른쪽으로 돈다) 후진할 때는 반대로 돈다', () => {
    const f = newBoat();
    f.v = 5;
    stepBoat(f, { x: 1, y: 0 }, 0.1, open, 1e9);
    expect(f.h).toBeLessThan(0);
    expect(f.h).toBeCloseTo(-0.95 * 0.1, 6);
    const r = newBoat();
    r.v = -3;
    stepBoat(r, { x: 1, y: 0 }, 0.1, open, 1e9);
    expect(r.h).toBeGreaterThan(0);
  });

  it('멈춰 있으면 거의 돌지 못한다(속도 0에서 돌기 0.3배)', () => {
    const b = newBoat();
    stepBoat(b, { x: 1, y: 0 }, 0.1, open, 1e9);
    expect(b.h).toBeCloseTo(-0.95 * 0.1 * 0.3, 6);
  });

  it('권역 가장자리(limit)를 넘지 못한다', () => {
    const b = newBoat(900, 0, Math.PI / 2);
    for (let i = 0; i < 400; i++) stepBoat(b, { x: 0, y: 1 }, 0.05, open, 1000);
    expect(b.x).toBeLessThanOrEqual(1000);
    expect(b.x).toBeGreaterThan(990);
  });
});

describe('배: 얕은 곳 튕김과 얹힘', () => {
  it('섬 쪽으로 계속 가도 섬 안으로 들어가지 않고, 튕겼다고 알린다', () => {
    const b = newBoat(0, -160, 0); // 섬 북쪽 60 m 바깥, 남쪽(섬 쪽)을 본다
    let bounced = 0;
    let minR = 1e9;
    for (let i = 0; i < 600; i++) {
      const r = stepBoat(b, { x: 0, y: 1 }, 0.05, island, 1e9);
      if (r.bounced) bounced++;
      minR = Math.min(minR, Math.hypot(b.x, b.z));
    }
    expect(bounced).toBeGreaterThan(0);
    expect(minR).toBeGreaterThanOrEqual(100);
  });

  it('튕기면 속도에 −0.25를 곱한다', () => {
    const b = newBoat(0, -100.5, 0); // 섬 가장자리 바로 바깥
    b.v = 8;
    const r = stepBoat(b, { x: 0, y: 0 }, 0.1, island, 1e9);
    expect(r.bounced).toBe(true);
    expect(b.v).toBeLessThan(0);
    expect(Math.abs(b.v)).toBeLessThan(2.5);
  });

  it('바닥에 얹히면(깊이 < 0.63) 움직이지 못하고 속도가 0이 된다', () => {
    const b = newBoat(0, 0, 0);
    b.v = 3;
    stepBoat(b, { x: 0, y: 1 }, 0.1, island, 1e9);
    expect(b.grounded).toBe(true);
    expect(b.v).toBe(0);
    expect(b.x).toBe(0);
    expect(b.z).toBe(0);
  });

  it('밀어내기: 1.4초 동안 부드럽게 옮겨 가고 끝나면 풀려난다', () => {
    const b = newBoat(0, 0, 0);
    b.push = { x0: 0, z0: 0, x1: 0, z1: -150, k: 0 };
    stepBoat(b, { x: 0, y: 0 }, 0.7, island, 1e9);
    expect(b.push).not.toBeNull();
    expect(b.z).toBeCloseTo(-75, 5); // smoothstep(0.5) = 0.5
    expect(b.grounded).toBe(false);
    stepBoat(b, { x: 0, y: 0 }, 0.7, island, 1e9);
    expect(b.push).toBeNull();
    expect(b.z).toBeCloseTo(-150, 5);
    expect(b.grounded).toBe(false);
  });

  it('0.63~0.70 m 사각지대에서도 더 깊은 쪽으로는 나갈 수 있고, 얕은 쪽으로는 튕긴다', () => {
    const slope: DepthFn = (_x, z) => 0.66 - z * 0.02; // -z가 깊음, +z가 얕음
    const towardShallow = newBoat(0, 0, 0); // +z(얕은 쪽)
    towardShallow.v = 4;
    const r1 = stepBoat(towardShallow, { x: 0, y: 1 }, 0.1, slope, 1e9);
    expect(r1.bounced).toBe(true);
    expect(towardShallow.v).toBeLessThan(0);

    const towardDeep = newBoat(0, 0, Math.PI); // -z(깊은 쪽)
    towardDeep.v = 4;
    const r2 = stepBoat(towardDeep, { x: 0, y: 1 }, 0.1, slope, 1e9);
    expect(r2.bounced).toBe(false);
    expect(towardDeep.z).toBeLessThan(0);
  });

  it('밀어내기는 limit 안으로 제한되고 끝나는 프레임에 조종·튕김을 함께 적용하지 않는다', () => {
    const b = newBoat(95, 0, Math.PI / 2);
    b.v = 5;
    b.push = { x0: 95, z0: 0, x1: 140, z1: 0, k: 0.5 };
    const r = stepBoat(b, { x: 1, y: 1 }, 0.7, open, 100);
    expect(b.push).toBeNull();
    expect(b.x).toBe(100);
    expect(b.h).toBeCloseTo(Math.PI / 2, 9);
    expect(r.bounced).toBe(false);
  });
});

describe('가까운 마른 땅·깊은 곳 찾기', () => {
  const small: DepthFn = (x, z) => (Math.hypot(x - 50, z) < 10 ? -1 : 3);

  it('findDry: 2 m 간격으로 반지름을 늘려 가장 가까운 마른 땅을 찾는다', () => {
    const p = findDry(small, 0, 0, 100);
    expect(p).not.toBeNull();
    expect(small(p!.x, p!.z)).toBeLessThan(-0.06);
    const r = Math.hypot(p!.x, p!.z);
    expect(r).toBeGreaterThanOrEqual(40);
    expect(r).toBeLessThanOrEqual(44);
  });

  it('findDry: 범위 안에 없으면 null', () => {
    expect(findDry(small, 0, 0, 30)).toBeNull();
    expect(findDry(open, 0, 0, 200)).toBeNull();
  });

  it('findDeep: 이미 충분히 깊으면 그 자리 그대로', () => {
    expect(findDeep((x) => x, 0, 0, -1, 30)).toEqual({ x: 0, z: 0 });
  });

  it('findDeep: 깊이가 동쪽으로 깊어지면, 필요한 깊이에 처음 닿는 둘레에서 가장 깊은 곳(동쪽)을 고른다', () => {
    const p = findDeep((x) => x, 0, 0, 10, 60);
    expect(p).not.toBeNull();
    expect(p!.x).toBeCloseTo(12, 5);
    expect(p!.z).toBeCloseTo(0, 5);
  });

  it('findDeep: 범위 안에 없으면 null', () => {
    expect(findDeep((x) => x, 0, 0, 10, 6)).toBeNull();
  });

  it('nearWater: 둘레 6 m 안에 물(0.3 m 넘게 깊은 곳)이 있는지', () => {
    const shore: DepthFn = (x) => (x > 5 ? 1 : -1);
    expect(nearWater(shore, 0, 0, 6)).toBe(true);
    expect(nearWater(shore, 0, 0, 4)).toBe(false);
    expect(nearWater(() => 0.1, 0, 0, 4)).toBe(true); // 서 있는 자리가 이미 젖음(0.08 m 넘음)
  });
});

describe('배: 레버 칸', () => {
  const dt = 1 / 60;
  const initialSpeed = (step: LeverStep) => {
    const lever = new Lever();
    lever.set(step);
    const b = newBoat();
    for (let i = 0; i < 1200; i++) stepBoat(b, { x: 0, y: lever.y() }, dt, open, 1e9);
    return { b, lever };
  };

  it.each([[-1, -2.45], [0, 0], [1, 2.49], [2, 4.97], [3, 8.29]] as [LeverStep, number][])('20초 동안 칸 %s의 추진력을 유지하면 약 %s m/s다', (step, expected) => {
    const { b } = initialSpeed(step);
    expect(Math.abs(b.v - expected)).toBeLessThanOrEqual(0.05);
  });

  it.each([[3, 2.42, 11.0], [2, 1.48, 5.0], [1, 0.23, 0.5]] as [LeverStep, number, number][])('칸 %s에서 중립으로 내리면 하선 한계까지 %s초, %s m 미끄러진다', (step, expectedTime, expectedDistance) => {
    const { b, lever } = initialSpeed(step);
    const before = { ...b };
    expect(lever.neutral()).toBe(true);
    expect(b).toEqual(before);
    let n = 0;
    while (Math.abs(b.v) >= WALK.landSpeed && n < 1200) {
      stepBoat(b, { x: 0, y: lever.y() }, dt, open, 1e9);
      n++;
    }
    expect(Math.abs(b.v)).toBeLessThan(WALK.landSpeed);
    expect(Math.abs(n * dt - expectedTime)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(Math.hypot(b.x - before.x, b.z - before.z) - expectedDistance)).toBeLessThanOrEqual(0.2);
  });

  it('전속에서 중립으로 내린 뒤 1초 후에도 충분한 속도가 남아 있다', () => {
    const { b, lever } = initialSpeed(3);
    lever.neutral();
    for (let i = 0; i < 60; i++) stepBoat(b, { x: 0, y: lever.y() }, dt, open, 1e9);
    expect(b.v).toBeGreaterThanOrEqual(4.2);
    expect(b.v).toBeLessThanOrEqual(5.4);
  });

  it('순항에서 곧바로 후진을 선택해도 관성으로 먼저 앞으로 진행한 뒤 후진한다', () => {
    const { b, lever } = initialSpeed(2);
    const previousSpeed = b.v;
    lever.set(-1);
    expect(b.v).toBe(previousSpeed);
    for (let i = 0; i < 90; i++) {
      stepBoat(b, { x: 0, y: lever.y() }, dt, open, 1e9);
      expect(b.v).toBeGreaterThan(0);
    }
    let n = 90;
    while (b.v > 0 && n < 1200) {
      stepBoat(b, { x: 0, y: lever.y() }, dt, open, 1e9);
      n++;
    }
    expect(b.v).toBeLessThanOrEqual(0);
    expect(n * dt).toBeGreaterThanOrEqual(1.8);
    expect(n * dt).toBeLessThanOrEqual(2.3);
  });
});
