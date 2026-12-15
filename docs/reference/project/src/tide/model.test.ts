import { describe, expect, it } from 'vitest';
import {
  PROTOTYPE_MODEL as P,
  exposedSpans,
  level,
  maxOver,
  nextCrossing,
  nextExtreme,
  nextSpringNeap,
  rate,
  springNeap,
  term,
} from './model';
import { periodHours } from './constituents';

// 기준값은 0단계 물때 시안을 크롬에서 돌려 얻은 값이다(2026-12-15).
describe('0단계 시안 2성분 모형 재현', () => {
  it('t = 0은 사리 만조 4.03 m', () => {
    expect(level(P, 0)).toBeCloseTo(4.03, 6);
    expect(rate(P, 0)).toBeCloseTo(0, 6);
  });

  it('아침 7시(t = 1.13) 뒤의 첫 저조', () => {
    const lowT = nextExtreme(P, 1.13, 'low');
    expect(lowT).not.toBeNull();
    expect(lowT!).toBeCloseTo(6.149478, 4);
    expect(level(P, lowT!)).toBeCloseTo(-4.02522, 4);
  });

  it('모래톱 꼭대기 −2.0 m가 드러나고 다시 잠기는 시각', () => {
    const down = nextCrossing(P, 1.13, -2.0, false)!;
    const up = nextCrossing(P, down + 0.01, -2.0, true)!;
    expect(down).toBeCloseTo(4.092808, 4);
    expect(up).toBeCloseTo(8.207352, 4);
    const spans = exposedSpans(P, 1.13, 12, -2.0);
    expect(spans.length).toBe(1);
    expect(spans[0][0]).toBeCloseTo(down, 4);
    expect(spans[0][1]).toBeCloseTo(up, 4);
    // 60배 압축이면 드러난 시간(시) = 실제 분
    expect(spans[0][1] - spans[0][0]).toBeCloseTo(4.11, 2);
  });

  it('이미 지나 있으면 지금 시각을 돌려준다', () => {
    expect(nextCrossing(P, 6.0, -2.0, false)).toBe(6.0);
  });

  it('조금 무렵에는 최저가 −1.8 m 안팎이라 모래톱이 드러나지 않는다', () => {
    const neap = nextSpringNeap(P, 1.13, 'neap')!;
    expect(neap / 24).toBeCloseTo(7.38, 1);
    const low = nextExtreme(P, neap - 6, 'low')!;
    expect(level(P, low)).toBeGreaterThan(-1.9);
    expect(level(P, low)).toBeLessThan(-1.75);
    expect(exposedSpans(P, neap - 12, neap + 12, -2.0)).toEqual([]);
  });

  it('사리·조금 이름', () => {
    expect(springNeap(P, 0)!.name).toBe('사리 무렵');
    const neap = nextSpringNeap(P, 0, 'neap')!;
    expect(springNeap(P, neap)!.name).toBe('조금 무렵');
    expect(springNeap(P, 0)!.cycleDays).toBeCloseTo(14.77, 2);
  });

  it('지난 1.5시간 가장 높은 물 높이(젖은 모래)', () => {
    const t = 4; // 저조(6.15) 전, 빠지는 중
    expect(maxOver(P, t)).toBeGreaterThanOrEqual(level(P, t));
    expect(maxOver(P, t)).toBeCloseTo(level(P, t - 1.5), 6); // 빠지는 중이면 1.5시간 전이 가장 높다
  });
});

describe('성분', () => {
  it('주기', () => {
    expect(periodHours('M2')).toBeCloseTo(12.4206, 4);
    expect(periodHours('K1')).toBeCloseTo(23.9345, 4);
  });

  it('하루 두 번의 썰물 높이가 다른 모양(일조부등)은 일주조가 있을 때만 생긴다', () => {
    const semi = { z0: 0, terms: [term('M2', 2.9)] };
    const mixed = { z0: 0, terms: [term('M2', 2.9), term('K1', 0.4, 90), term('O1', 0.3, 90)] };
    const lows = (m: typeof semi) => {
      const a = nextExtreme(m, 0, 'low')!;
      const b = nextExtreme(m, a + 1, 'low')!;
      return Math.abs(level(m, a) - level(m, b));
    };
    expect(lows(semi)).toBeLessThan(1e-6);
    expect(lows(mixed)).toBeGreaterThan(0.1);
  });
});
