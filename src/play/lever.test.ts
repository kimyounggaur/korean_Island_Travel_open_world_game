import { describe, expect, it } from 'vitest';
import { formatKnots, LEVER_Y, Lever, toKnots, type LeverStep } from './lever';

describe('레버 칸과 추진 입력', () => {
  it('새 조종대는 중립이며 각 인스턴스는 서로 독립적이다', () => {
    const lever = new Lever();
    expect(lever.step).toBe(0);
    expect(lever.y()).toBe(0);
    expect(lever.set(3)).toBe(true);
    expect(new Lever().step).toBe(0);
  });

  it('한 칸씩 올라가고 내려가며 양 끝에서 멈춘다', () => {
    const lever = new Lever();
    for (const step of [1, 2, 3]) {
      expect(lever.up()).toBe(true);
      expect(lever.step).toBe(step);
    }
    expect(lever.up()).toBe(false);
    expect(lever.step).toBe(3);
    for (const step of [2, 1, 0, -1]) {
      expect(lever.down()).toBe(true);
      expect(lever.step).toBe(step);
    }
    expect(lever.down()).toBe(false);
    expect(lever.step).toBe(-1);
  });

  const cases: [LeverStep, number][] = [[-1, -0.4], [0, 0], [1, 0.3], [2, 0.6], [3, 1]];
  it.each(cases)('칸 %s: 설계 입력 %s와 중립 복귀', (step, y) => {
    const lever = new Lever();
    expect(lever.set(step)).toBe(step !== 0);
    expect(lever.step).toBe(step);
    expect(lever.y()).toBe(y);
    expect(LEVER_Y[step]).toBe(y);
    expect(lever.set(step)).toBe(false);
    expect(lever.neutral()).toBe(step !== 0);
    expect(lever.step).toBe(0);
    expect(lever.y()).toBe(0);
    expect(lever.neutral()).toBe(false);
  });

  it.each([-2, 4, 1.5, -0.4, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('잘못된 칸 %s는 현재 상태를 바꾸지 않는다', (invalid) => {
    const lever = new Lever();
    lever.set(2);
    expect(lever.set(invalid)).toBe(false);
    expect(lever.step).toBe(2);
    expect(lever.y()).toBe(0.6);
  });
});

describe('이동 속도 표시', () => {
  it('부호와 무관하게 속력의 크기를 노트로 변환한다', () => {
    expect(toKnots(0)).toBe(0);
    expect(toKnots(2.2)).toBeCloseTo(4.28, 2);
    expect(toKnots(-2.2)).toBe(toKnots(2.2));
    expect(formatKnots(-2.49)).toBe(formatKnots(2.49));
  });

  it.each([
    [0, '0.0'], [2.2, '4.3'], [2.49, '4.8'], [4.97, '9.7'], [5.10, '9.9'], [5.13, '10'], [8.29, '16'], [-2.45, '4.8'],
    [2.19, '4.3'],
  ] as [number, string][])('속도 %s m/s의 표시값은 %s', (speed, expected) => {
    expect(formatKnots(speed)).toBe(expected);
  });
});
