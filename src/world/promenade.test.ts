import { describe, expect, it } from 'vitest';
import { buildPromenade, boatOverlapRisk, promenadeSurface, PROMENADE } from './promenade';
import { walkSupport, type Support } from './pier-surface';

const clear = () => false;
const gate = () => 'ok';
const high = 4;
const dry = () => 5;
const start = { x: 0, z: 0 }, middle = { x: 6, z: 0 }, end = { x: 12, z: 2 };
const knots = [start, middle, end];
const grounded: Support = { kind: 'ground', y: 5 };

describe('S-1 별도 데크 보행면', () => {
  it('건조한 완전한 데크를 같은 삼각형에서 렌더링/보행하고 양쪽 끝으로만 이동한다', () => {
    const { plan, reason } = buildPromenade(knots, [null, 5, null], dry, high, clear, gate);
    expect(reason).toBeNull();
    expect(plan).not.toBeNull();
    if (!plan) return;
    expect(plan.width).toBe(1.6);
    expect(plan.railHeight).toBe(1.05);
    expect(plan.maxGrade).toBeLessThanOrEqual(PROMENADE.MAX_GRADE);
    expect(promenadeSurface(plan, 2, .3)).toBeCloseTo(5);
    expect(promenadeSurface(plan, 2, 1)).toBeNull();
    const entry = walkSupport([], dry, grounded, { x: -.5, z: 0 }, { x: 2, z: 0 }, plan);
    expect(entry).toEqual({ kind: 'promenade', y: 5, pathId: plan.id });
    const around = walkSupport([], dry, entry!, { x: 2, z: 0 }, middle, plan);
    expect(around?.kind).toBe('promenade');
    const atEnd = walkSupport([], dry, around!, middle, end, plan);
    expect(atEnd?.kind).toBe('promenade');
    const out = walkSupport([], dry, atEnd!, end, { x: 12.5, z: 2 + .5 / 3 }, plan);
    expect(out).toEqual(grounded);
    const backIn = walkSupport([], dry, out!, { x: 12.5, z: 2 + .5 / 3 }, end, plan);
    const back = walkSupport([], dry, backIn!, end, middle, plan);
    expect(back?.kind).toBe('promenade');
    const atStart = walkSupport([], dry, back!, middle, start, plan);
    expect(atStart?.kind).toBe('promenade');
    expect(walkSupport([], dry, atStart!, start, { x: -.5, z: 0 }, plan)).toEqual(grounded);
    expect(walkSupport([], dry, entry!, { x: 2, z: 0 }, { x: 2, z: .6 }, plan)).toBeNull();
    expect(walkSupport([], dry, grounded, { x: 2, z: 2 }, { x: 2, z: 0 }, plan)).toBeNull();
    expect(walkSupport([], dry, grounded, { x: 2, z: -2 }, { x: 2, z: 2 }, plan)).toBeNull();
    expect(walkSupport([], dry, grounded, { x: -.1, z: .7 }, { x: 2, z: .7 }, plan)).toBeNull();
  });

  it('실제 지면 아래쪽 물과 별개인 지지 높이를 반환하고 높은 수위에는 거절한다', () => {
    const trough = (x: number, z: number) => x > 1 && x < 11 && Math.abs(z) < .8 ? 1 : 5;
    const { plan } = buildPromenade([{ x: 0, z: 0 }, { x: 12, z: 0 }], [null, null], trough, high, clear, gate, dry);
    expect(plan).not.toBeNull();
    expect(trough(4, 0)).toBe(1);
    const on = walkSupport([], trough, grounded, { x: -.5, z: 0 }, { x: 4, z: 0 }, plan);
    expect(on).toEqual({ kind: 'promenade', pathId: plan!.id, y: 5 });
    expect(buildPromenade(knots, [null, 5, null], dry, 6, clear, gate).reason).toBe('seam-undry-or-blocked');
  });

  it('높은 바닥·급경사·선체 접근·막힌 통행은 지형을 변경하지 않고 거절한다', () => {
    const hill = (x: number) => x > 2 && x < 4 ? 6 : 5;
    expect(buildPromenade(knots, [null, 5, null], hill, high, clear, gate, dry).reason).toBe('deck-ground-intersection');
    expect(buildPromenade(knots, [null, 8, null], dry, high, clear, gate).reason).toBe('deck-grade');
    expect(buildPromenade(knots, [null, 5, null], dry, high, clear, () => 'wall').plan).toBeNull();
    expect(buildPromenade(knots, [null, 5, null], dry, high, () => true, gate).plan).toBeNull();
    const p = buildPromenade(knots, [null, 5, null], dry, high, clear, gate).plan!;
    expect(boatOverlapRisk(p, dry, high)).toBe(false);
    expect(boatOverlapRisk(p, () => 0, high)).toBe(true);
  }, 30000);
});
