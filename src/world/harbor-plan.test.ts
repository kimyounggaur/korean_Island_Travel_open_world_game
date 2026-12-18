import { describe, expect, it } from 'vitest';
import { HARBOR, makeHarbor, BreakwaterShape } from './harbor';
import {
  ARMOR_JITTER,
  ARMOR_RAISE,
  CLEAR_BW,
  CLEAR_SHELTER_R,
  PARAPET_FROM,
  SHELTER_BASE_MIN_RANGE,
  isEmptyPlan,
  makeRng,
  planHarbor,
  seedOf,
  splitCaps,
} from './harbor-plan';
import type { Breakwater, Places, Shelter } from './places';

/** 북쪽(−z)으로 28 m, 오른쪽으로 꺾어 둘째 구간. 뿌리는 (0, 0) */
const PTS: [number, number][] = [[0, 0], [0, -28], [8, -42]];
const LEG1 = 28;
const LEG2 = Math.hypot(8, 14);

const bw = (over: Partial<Breakwater> = {}): Breakwater => ({ id: 'bw-a', name: 'bw-a', pts: PTS, armor: 'right', ...over });
const places = (b: Breakwater[], s: Shelter[] = []): Places => ({
  format: 'iiv-places',
  version: 1,
  start: { x: 0, z: 0, heading: 0 },
  piers: [],
  viewpoints: [],
  labels: [],
  breakwaters: b,
  shelters: s,
});

/** 뿌리 쪽(z > −2)은 높은 땅, 나머지는 평평한 바다 바닥 */
const seaFloor = (floor: number, land = 6): ((x: number, z: number) => number) => (_x, z) => (z > -2 ? land : floor);

describe('항구 배치: 빈 입력과 결정성', () => {
  it('방파제도 대합실도 없으면 빈 배치다', () => {
    expect(isEmptyPlan(planHarbor(null, seaFloor(-3)))).toBe(true);
    expect(isEmptyPlan(planHarbor(places([]), seaFloor(-3)))).toBe(true);
    expect(planHarbor(places([]), seaFloor(-3)).clear).toEqual([]);
  });

  it('같은 입력이면 같은 결과다', () => {
    const a = planHarbor(places([bw({ light: { color: 'green', sec: 5 } })]), seaFloor(-5));
    const b = planHarbor(places([bw({ light: { color: 'green', sec: 5 } })]), seaFloor(-5));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.armor.length).toBeGreaterThan(10);
  });

  it('방파제 id가 다르면 흔들림이 달라도 놓이는 자리는 같다', () => {
    const a = planHarbor(places([bw({ id: 'bw-a' })]), seaFloor(-5));
    const b = planHarbor(places([bw({ id: 'bw-b' })]), seaFloor(-5));
    expect(a.armor.map((q) => [q.cx, q.cz, q.k])).toEqual(b.armor.map((q) => [q.cx, q.cz, q.k]));
    expect(a.armor.map((q) => q.yIn)).not.toEqual(b.armor.map((q) => q.yIn));
  });

  it('난수 줄기는 씨앗이 같으면 같고 0 이상 1 미만이다', () => {
    const r1 = makeRng(seedOf('x'));
    const r2 = makeRng(seedOf('x'));
    const v = Array.from({ length: 50 }, () => r1());
    expect(v).toEqual(Array.from({ length: 50 }, () => r2()));
    expect(v.every((q) => q >= 0 && q < 1)).toBe(true);
    expect(seedOf('x')).not.toBe(seedOf('y'));
  });
});

describe('윗길 판 나누기(splitCaps)', () => {
  it('3 m 조각이고 남는 길이는 마지막 두 장에 나눈다', () => {
    expect(splitCaps(9)).toEqual([3, 3, 3]);
    expect(splitCaps(10)).toEqual([3, 3, 2, 2]);
    expect(splitCaps(4.5)).toEqual([2.25, 2.25]);
    expect(splitCaps(2)).toEqual([2]);
    expect(splitCaps(3)).toEqual([3]);
    expect(splitCaps(0)).toEqual([]);
  });

  it('조각 길이의 합이 전체와 같고 가장 작은 조각이 1.5 m 이상이다', () => {
    for (let L = 0.5; L < 40; L += 0.37) {
      const parts = splitCaps(L);
      expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(L, 9);
      if (L >= 3) expect(Math.min(...parts)).toBeGreaterThanOrEqual(1.5 - 1e-9);
      expect(Math.max(...parts)).toBeLessThanOrEqual(3 + 1e-9);
    }
  });
});

describe('몸통, 기둥, 윗길 판', () => {
  it('구간마다 상자 하나, 너비 3.0, 위는 윗길 − 0.35, 아래는 가장 낮은 지형 − 0.6보다 낮다', () => {
    const p = planHarbor(places([bw({ armor: 'none' })]), seaFloor(-3, 7));
    const body = p.boxes.filter((b) => b.role === 'body');
    expect(body).toHaveLength(2);
    expect(body.map((b) => b.len)).toEqual([expect.closeTo(LEG1, 6), expect.closeTo(LEG2, 6)]);
    for (const b of body) {
      expect(b.wid).toBe(HARBOR.CREST_W);
      expect(b.y1).toBeCloseTo(HARBOR.CREST_Y - HARBOR.CAP_T, 9);
      expect(b.y0).toBeLessThanOrEqual(-3 - HARBOR.BODY_SINK + 1e-9);
    }
    // 상자의 앞쪽이 구간 방향이다: 첫 구간은 북쪽(−z)이라 yaw가 π
    expect(Math.abs(Math.cos(body[0].yaw) + 1)).toBeLessThan(1e-9);
    expect(body[0].cx).toBeCloseTo(0, 9);
    expect(body[0].cz).toBeCloseTo(-LEG1 / 2, 9);
  });

  it('뿌리 땅이 5.3보다 낮으면 뿌리 한 단: 첫 구간이 s = 3.0에서 둘로 나뉘고 앞쪽이 낮다', () => {
    const p = planHarbor(places([bw({ armor: 'none' })]), seaFloor(-3, 4));
    const body = p.boxes.filter((b) => b.role === 'body');
    expect(body).toHaveLength(3);
    expect(body[0].len).toBeCloseTo(3, 9);
    expect(body[0].y1).toBeCloseTo((4 + HARBOR.CREST_Y) / 2 - HARBOR.CAP_T, 9);
    expect(body[1].len).toBeCloseTo(LEG1 - 3, 9);
    expect(body[1].y1).toBeCloseTo(HARBOR.CREST_Y - HARBOR.CAP_T, 9);
    // 뿌리 땅이 5.3 이상이면 한 단이 없다
    expect(planHarbor(places([bw({ armor: 'none' })]), seaFloor(-3, 5.3)).boxes).toHaveLength(2);
  });

  it('꼭짓점마다 둥근 기둥, 머리는 등대가 있으면 반지름 3.0이다', () => {
    const plain = planHarbor(places([bw({ armor: 'none' })]), seaFloor(-3, 7));
    expect(plain.drums).toHaveLength(3);
    expect(plain.drums.map((d) => d.r)).toEqual([1.5, 1.5, 1.5]);
    expect(plain.drums.map((d) => [d.x, d.z])).toEqual(PTS);
    expect(plain.drums.every((d) => d.y1 > d.y0 && d.y1 <= HARBOR.CREST_Y)).toBe(true);
    const lit = planHarbor(places([bw({ armor: 'none', light: { color: 'green', sec: 5 } })]), seaFloor(-3, 7));
    expect(lit.drums.map((d) => d.r)).toEqual([1.5, 1.5, 3.0]);
    expect(lit.drums[2].tower).toBe(true);
    expect(lit.drums[2].y1).toBe(HARBOR.CREST_Y);
    expect(lit.drums[0].tower).toBe(false);
  });

  it('윗길 판이 구간마다 빈틈없이 이어지고 합이 구간 길이와 같다', () => {
    const p = planHarbor(places([bw({ armor: 'none' })]), seaFloor(-3, 7));
    // 첫 구간: 판 중심을 s로 바꿔 모은다(북쪽으로 가므로 s = −z)
    const first = p.caps.filter((c) => Math.abs(c.cx) < 1e-9).sort((a, b) => b.cz - a.cz);
    let at = 0;
    for (const c of first) {
      expect(-c.cz - c.len / 2).toBeCloseTo(at, 9);
      at += c.len;
    }
    expect(at).toBeCloseTo(LEG1, 9);
    const all = p.caps.reduce((n, c) => n + c.len, 0);
    expect(all).toBeCloseTo(LEG1 + LEG2, 9);
    expect(p.caps.every((c) => c.wid === 3 && c.y === HARBOR.CREST_Y)).toBe(true);
  });

  it('등대 받침 위(머리에서 3 m 안)에는 윗길 판을 놓지 않는다', () => {
    const p = planHarbor(places([bw({ armor: 'none', light: { color: 'green', sec: 5 } })]), seaFloor(-3, 7));
    const all = p.caps.reduce((n, c) => n + c.len, 0);
    expect(all).toBeCloseTo(LEG1 + LEG2 - HARBOR.HEAD_R, 9);
  });

  it('뿌리 한 단이 있어도 판은 한 단 높이로 놓인다', () => {
    const p = planHarbor(places([bw({ armor: 'none' })]), seaFloor(-3, 4));
    const low = p.caps.filter((c) => c.y < HARBOR.CREST_Y);
    expect(low).toHaveLength(1);
    expect(low[0].len).toBeCloseTo(3, 9);
    expect(low[0].y).toBeCloseTo((4 + HARBOR.CREST_Y) / 2, 9);
  });
});

describe('난간벽', () => {
  const parapets = (b: Breakwater, ground = seaFloor(-3, 7)) => planHarbor(places([b]), ground).boxes.filter((x) => x.role === 'parapet');

  it('테트라포드가 있는 쪽에만 놓이고 너비 0.4, 높이는 5.6~6.5다', () => {
    const right = parapets(bw({ armor: 'right' }));
    expect(right).toHaveLength(2);
    // 북쪽으로 가는 첫 구간에서 오른쪽은 +x
    expect(right[0].cx).toBeCloseTo(PARAPET_FROM + HARBOR.PARAPET_W / 2, 9);
    for (const q of right) {
      expect(q.wid).toBe(HARBOR.PARAPET_W);
      expect(q.y1).toBeCloseTo(HARBOR.CREST_Y + HARBOR.PARAPET_H, 9);
      expect(q.y0).toBeLessThan(HARBOR.CREST_Y);
    }
    const left = parapets(bw({ armor: 'left' }));
    expect(left).toHaveLength(2);
    expect(left[0].cx).toBeCloseTo(-(PARAPET_FROM + HARBOR.PARAPET_W / 2), 9);
    expect(parapets(bw({ armor: 'both' }))).toHaveLength(4);
    expect(parapets(bw({ armor: 'none' }))).toHaveLength(0);
  });

  it('뿌리 한 단 구간과 등대 받침 둘레에는 놓지 않는다', () => {
    const q = parapets(bw({ armor: 'right', light: { color: 'green', sec: 5 } }), seaFloor(-3, 4));
    // 첫 구간: s = 3.0에서 시작해 28 m까지, 마지막 구간은 머리 3 m 앞까지
    expect(q[0].len).toBeCloseTo(LEG1 - 3, 9);
    expect(q[0].cz).toBeCloseTo(-(3 + LEG1) / 2, 9);
    expect(q[1].len).toBeCloseTo(LEG2 - HARBOR.HEAD_R, 9);
  });
});

describe('테트라포드 더미', () => {
  const stepsOf = (floor: number): number[] => {
    const p = planHarbor(places([bw({ armor: 'right' })]), seaFloor(floor, 7));
    // 첫 구간 한가운데의 조각들만 본다
    const mid = p.armor.filter((a) => !a.fan && a.cz < -10 && a.cz > -20);
    return [...new Set(mid.map((a) => a.k))].sort((a, b) => a - b);
  };

  it('바닥이 깊을수록 단이 늘고 꼭대기가 −4.5 m보다 낮은 단은 놓지 않는다', () => {
    expect(stepsOf(1)).toEqual([0]);
    expect(stepsOf(-3)).toEqual([0, 1]);
    expect(stepsOf(-6)).toEqual([0, 1, 2]);
    expect(stepsOf(-12)).toEqual([0, 1, 2, 3]);
    expect(stepsOf(-40)).toEqual([0, 1, 2, 3]);
  });

  it('땅이 윗길보다 높은 곳에는 더미가 없다', () => {
    expect(planHarbor(places([bw({ armor: 'right' })]), () => 8).armor).toHaveLength(0);
  });

  it('armor가 none이면 더미도 난간벽도 없다', () => {
    expect(planHarbor(places([bw({ armor: 'none' })]), seaFloor(-8, 7)).armor).toHaveLength(0);
  });

  it('쐐기는 안쪽이 높고 바깥 끝이 3.6 m 낮으며, 윗면이 계산 면보다 0.3 m 안팎 높다', () => {
    const p = planHarbor(places([bw({ armor: 'right' })]), seaFloor(-12, 7));
    const shape = new BreakwaterShape(bw({ armor: 'right' }), 7);
    const side = p.armor.filter((a) => !a.fan && a.cz < -10 && a.cz > -20);
    expect(side.length).toBeGreaterThan(8);
    for (const a of side) {
      expect(a.wid).toBeCloseTo(2.4, 9);
      expect(a.yIn - a.yOut).toBeCloseTo(HARBOR.ARMOR_SLOPE * a.wid, 9);
      expect(a.yBot).toBeLessThan(a.yOut - 0.4);
      const calcIn = HARBOR.ARMOR_TOP - HARBOR.ARMOR_SLOPE * (2 * a.k);
      expect(a.yIn).toBeGreaterThanOrEqual(calcIn + ARMOR_RAISE - ARMOR_JITTER - 1e-9);
      expect(a.yIn).toBeLessThanOrEqual(calcIn + ARMOR_RAISE + ARMOR_JITTER + 1e-9);
      // 쐐기 가운데의 높이는 계산 면보다 높다(조각 하나의 흔들림 ±0.15를 빼도)
      const mid = (a.yIn + a.yOut) / 2;
      const calc = shape.armorY(a.cx, a.cz, -12);
      expect(mid).toBeGreaterThanOrEqual(calc + ARMOR_RAISE - ARMOR_JITTER - 1e-9);
    }
  });

  it('머리 너머에는 30도마다 부채꼴로 놓고 같은 단은 같은 안쪽 반지름에서 시작한다', () => {
    const head = PTS[2];
    for (const [light, baseR] of [[undefined, 1.5], [{ color: 'green' as const, sec: 5 }, HARBOR.HEAD_R]] as const) {
      const p = planHarbor(places([bw({ armor: 'right', light })]), seaFloor(-3, 7));
      const fan0 = p.armor.filter((a) => a.fan && a.k === 0);
      // 오른쪽(테트라포드 쪽)의 옆 끝은 있고, 왼쪽의 옆 끝은 없다: −60, −30, 0, 30, 60, +90
      expect(fan0).toHaveLength(6);
      for (const a of fan0) {
        expect(Math.hypot(a.cx - head[0], a.cz - head[1]) - a.wid / 2).toBeCloseTo(baseR, 6);
      }
    }
    const both = planHarbor(places([bw({ armor: 'both' })]), seaFloor(-3, 7));
    expect(both.armor.filter((a) => a.fan && a.k === 0)).toHaveLength(7);
  });

  it('보이는 더미가 계산 자리(윗길·더미)에서 0.5 m 넘게 나가지 않는다', () => {
    // 바닥이 비탈이어도(바깥으로 갈수록 얕아지는 바닥) 지켜야 한다
    const ramps: [string, (x: number, z: number) => number][] = [
      ['평평', seaFloor(-4, 7)],
      ['얕아지는 바닥', (x, z) => (z > -2 ? 7 : -6 + Math.max(0, x) * 0.5)],
      ['비탈', (x, z) => (z > -2 ? 7 : -7 + Math.hypot(x - 20, z + 50) * 0.08 - Math.max(0, -(x + 5)) * 0.3)],
    ];
    for (const [name, ground] of ramps) {
      for (const light of [undefined, { color: 'green' as const, sec: 5 }]) {
        const gp = places([bw({ armor: 'right', light })]);
        const plan = planHarbor(gp, ground);
        const h = makeHarbor(gp, ground);
        expect(plan.armor.length, name).toBeGreaterThan(0);
        const within = (x: number, z: number): boolean => {
          for (let dx = -0.5; dx <= 0.5 + 1e-9; dx += 0.1) {
            for (let dz = -0.5; dz <= 0.5 + 1e-9; dz += 0.1) {
              if (Math.hypot(dx, dz) <= 0.5 + 1e-9 && h.raisedAt(x + dx, z + dz) > -Infinity) return true;
            }
          }
          return false;
        };
        for (const a of plan.armor) {
          const tx = -a.nz;
          const tz = a.nx;
          for (const o of [-a.len / 2, 0, a.len / 2]) {
            for (const w of [-a.wid / 2, a.wid / 2]) {
              const x = a.cx + a.nx * w + tx * o;
              const z = a.cz + a.nz * w + tz * o;
              expect(within(x, z), `${name} k${a.k} (${x.toFixed(1)}, ${z.toFixed(1)})`).toBe(true);
            }
          }
        }
      }
    }
  });
});

describe('등대, 대합실, 빼는 원', () => {
  it('등대는 머리의 가운데에 윗길 높이로 서고 불빛은 9.2 m 위이며 문이 뿌리 쪽을 본다', () => {
    const p = planHarbor(places([bw({ light: { color: 'green', sec: 5 } })]), seaFloor(-3, 7));
    expect(p.lights).toHaveLength(1);
    const l = p.lights[0];
    expect([l.x, l.z]).toEqual(PTS[2]);
    expect(l.y).toBe(HARBOR.CREST_Y);
    expect(l.lampY).toBeCloseTo(HARBOR.CREST_Y + HARBOR.LAMP_Y, 9);
    expect(l.sec).toBe(5);
    // 마지막 구간의 반대(뿌리 쪽) 방향
    expect(Math.sin(l.yaw)).toBeCloseTo(-8 / LEG2, 9);
    expect(Math.cos(l.yaw)).toBeCloseTo(14 / LEG2, 9);
    expect(planHarbor(places([bw()]), seaFloor(-3, 7)).lights).toHaveLength(0);
  });

  const SH: Shelter = { id: 'sh', name: '대합실', x: 40, z: 40, dirDeg: 90 };

  it('평평한 땅의 대합실은 받침이 없고 바닥이 땅 + 0.05다', () => {
    const p = planHarbor(places([], [SH]), () => 6);
    expect(p.shelters).toHaveLength(1);
    expect(p.shelters[0].baseY0).toBeNull();
    expect(p.shelters[0].floorY).toBeCloseTo(6.05, 9);
    // 열린 앞면이 동쪽(+x)을 본다: 앞쪽 (sin yaw, cos yaw) = (1, 0)
    expect(Math.sin(p.shelters[0].yaw)).toBeCloseTo(1, 9);
    expect(Math.cos(p.shelters[0].yaw)).toBeCloseTo(0, 9);
    expect(p.shelters[0].name).toBe('대합실');
    expect(p.shelters[0].p).toBe(false);
  });

  it('발자국 안의 높이 차가 0.15 m 이상이면 받침이 가장 낮은 땅 − 0.3까지 내려간다', () => {
    const slope = (x: number): number => 6 + (x - 40) * 0.1;
    const p = planHarbor(places([], [SH]), (x) => slope(x));
    // 앞쪽이 동쪽이라 가로(6.0)는 z 쪽, 세로(3.5)는 x 쪽: x 범위는 38.25~41.75
    const lo = slope(40 - HARBOR.SHELTER_D / 2);
    const hi = slope(40 + HARBOR.SHELTER_D / 2);
    expect(hi - lo).toBeGreaterThanOrEqual(SHELTER_BASE_MIN_RANGE);
    expect(p.shelters[0].baseY0).toBeCloseTo(lo - 0.3, 9);
    expect(p.shelters[0].floorY).toBeCloseTo(hi + 0.05, 9);
    // 높이 차가 0.15 m보다 작으면 받침이 없다
    expect(planHarbor(places([], [SH]), (x) => 6 + (x - 40) * 0.03).shelters[0].baseY0).toBeNull();
  });

  it('제안 자리 표시(p)를 그대로 넘긴다', () => {
    expect(planHarbor(places([], [{ ...SH, p: true }]), () => 6).shelters[0].p).toBe(true);
  });

  it('빼는 원: 방파제 가운데선을 따라 3 m마다 반지름 6 m, 대합실은 반지름 7 m', () => {
    const p = planHarbor(places([bw()], [SH]), seaFloor(-3, 7));
    const bwc = p.clear.filter((c) => c.r === CLEAR_BW.r);
    const total = LEG1 + LEG2;
    expect(bwc.length).toBeGreaterThanOrEqual(Math.floor(total / CLEAR_BW.every) + 1);
    expect(bwc.length).toBeLessThanOrEqual(Math.floor(total / CLEAR_BW.every) + 2);
    expect([bwc[0].x, bwc[0].z]).toEqual([0, 0]);
    const last = bwc[bwc.length - 1];
    expect(Math.hypot(last.x - PTS[2][0], last.z - PTS[2][1])).toBeLessThan(0.5 + 1e-9);
    expect(p.clear.filter((c) => c.r === CLEAR_SHELTER_R)).toEqual([{ x: 40, z: 40, r: CLEAR_SHELTER_R }]);
  });
});
