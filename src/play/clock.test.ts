import { describe, expect, it } from 'vitest';
import { GameClock } from './clock';

describe('게임 시계', () => {
  it('60배: 실제 60초 = 바다 1시간', () => {
    const c = new GameClock(0, 60);
    for (let i = 0; i < 60; i++) c.advance(1);
    expect(c.t).toBeCloseTo(1, 9);
  });
  it('시안과 같은 시각 표시(t = 1.13 → 07:00)', () => {
    const c = new GameClock(1.13, 60, 7 - 1.13);
    expect(c.clockText()).toBe('07:00');
    expect(c.hourOfDay()).toBeCloseTo(7, 9);
  });
  it('건너뛰기는 정해진 시간 안에 정확히 도착한다', () => {
    const c = new GameClock(1.13, 60);
    c.skipTo(6.15);
    expect(c.skipping).toBe(true);
    let n = 0;
    while (c.skipping && n < 1000) {
      c.advance(1 / 30);
      n++;
    }
    expect(c.t).toBeCloseTo(6.15, 9);
    expect(n / 30).toBeLessThanOrEqual(5.05); // 최대 5초
  });
  it('지난 시각으로는 건너뛰지 않는다', () => {
    const c = new GameClock(5);
    c.skipTo(4);
    expect(c.skipping).toBe(false);
  });
  it('건너뛰는 중 t를 바꾸거나 cancelSkip을 부르면 건너뛰기가 취소되어 되돌아가지 않는다', () => {
    const c = new GameClock(1, 60);
    c.skipTo(8);
    c.advance(0.5);
    expect(c.skipping).toBe(true);

    c.t = 2;
    expect(c.skipping).toBe(false);
    c.advance(1);
    expect(c.t).toBeCloseTo(2 + 60 / 3600, 9);

    c.skipTo(9);
    c.advance(0.5);
    expect(c.skipping).toBe(true);
    const mid = c.t;
    c.cancelSkip();
    expect(c.skipping).toBe(false);
    c.advance(1);
    expect(c.t).toBeCloseTo(mid + 60 / 3600, 9);
  });
});
