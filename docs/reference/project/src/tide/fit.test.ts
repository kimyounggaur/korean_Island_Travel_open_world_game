import { describe, expect, it } from 'vitest';
import { fitHarmonics } from './fit';
import { FIT_SET_30_DAYS } from './constituents';
import { level, term, type TideModel } from './model';

// 정해 둔 성분으로 만든 30일 자료(10분 간격)에서 성분을 다시 찾아내는지 본다.
const truth: TideModel = {
  z0: 0.12,
  terms: [
    term('M2', 2.9, 35),
    term('S2', 1.1, 80),
    term('N2', 0.55, 10),
    term('K1', 0.4, 300),
    term('O1', 0.3, 260),
    term('M4', 0.08, 120),
    term('MS4', 0.05, 200),
  ],
};

function series(model: TideModel, days: number, stepMin: number, noise: number) {
  const t: number[] = [];
  const h: number[] = [];
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let m = 0; m <= days * 24 * 60; m += stepMin) {
    const tt = m / 60;
    t.push(tt);
    h.push(level(model, tt) + noise * rnd());
  }
  return { t, h };
}

describe('조화분석 맞춤', () => {
  it('30일 자료에서 7성분을 되찾는다', () => {
    const { t, h } = series(truth, 30, 10, 0.05);
    const r = fitHarmonics(t, h, FIT_SET_30_DAYS);
    expect(r.n).toBe(t.length);
    expect(r.model.z0).toBeCloseTo(0.12, 2);
    for (const want of truth.terms) {
      const got = r.model.terms.find((c) => c.name === want.name)!;
      expect(Math.abs(got.amp - want.amp)).toBeLessThan(0.01);
      const dp = Math.abs((((got.phase - want.phase) % 360) + 540) % 360 - 180);
      expect(dp).toBeLessThan(want.amp > 0.2 ? 1 : 6);
    }
    expect(r.rms).toBeLessThan(0.035); // 넣은 잡음(±0.05 고른 분포, 표준편차 약 0.029) 수준
  });

  it('맞춘 모형으로 다시 계산한 값이 자료와 맞는다', () => {
    const { t, h } = series(truth, 30, 10, 0);
    const r = fitHarmonics(t, h, FIT_SET_30_DAYS);
    expect(r.maxAbs).toBeLessThan(1e-6);
  });

  it('자료가 너무 적으면 알려 준다', () => {
    expect(() => fitHarmonics([0, 1, 2], [0, 0, 0], FIT_SET_30_DAYS)).toThrow();
  });
});
