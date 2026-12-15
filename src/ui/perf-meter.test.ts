import { describe, expect, it } from 'vitest';
import { FpsMeter } from './perf-meter';

/** 같은 간격의 프레임을 초 단위로 넣는다 */
function feed(m: FpsMeter, fps: number, seconds: number): void {
  const n = Math.round(fps * seconds);
  for (let i = 0; i < n; i++) m.add(1 / fps);
}

describe('FpsMeter: 폰 화면에 보여 줄 fps 계산', () => {
  it('한 창도 차지 않았으면 모두 0이다', () => {
    const m = new FpsMeter();
    expect(m.current).toBe(0);
    expect(m.average).toBe(0);
    expect(m.lowest).toBe(0);
    m.add(0.016);
    expect(m.current).toBe(0);
    expect(m.lowest).toBe(0);
    expect(m.average).toBeCloseTo(62.5, 5);
  });

  it('일정한 60 fps는 지금·평균·가장 낮은 값이 모두 60이다', () => {
    const m = new FpsMeter();
    feed(m, 60, 5);
    expect(m.current).toBeCloseTo(60, 0);
    expect(m.average).toBeCloseTo(60, 0);
    expect(m.lowest).toBeCloseTo(60, 0);
  });

  it('느린 구간이 끼면 가장 낮은 값에 남고 평균에도 반영된다', () => {
    const m = new FpsMeter();
    feed(m, 60, 3);
    feed(m, 20, 2);
    feed(m, 60, 3);
    expect(m.lowest).toBeCloseTo(20, 0);
    expect(m.current).toBeCloseTo(60, 0);
    // 프레임 수 / 시간: (180 + 40 + 180) / 8
    expect(m.average).toBeCloseTo(50, 0);
  });

  it('게임 dt를 0.05초로 잘라 쓰는 것과 달리, 느린 폰(10 fps)을 10 fps로 잰다', () => {
    const m = new FpsMeter();
    feed(m, 10, 6);
    expect(m.average).toBeCloseTo(10, 1);
    expect(m.lowest).toBeCloseTo(10, 1);
  });

  it('1초가 넘는 틈(탭을 숨겼다 돌아옴)은 재지 않고, 0 이하·숫자가 아닌 값도 무시한다', () => {
    const m = new FpsMeter();
    feed(m, 60, 2);
    m.add(5);
    m.add(0);
    m.add(-1);
    m.add(Number.NaN);
    feed(m, 60, 2);
    expect(m.average).toBeCloseTo(60, 0);
    expect(m.lowest).toBeCloseTo(60, 0);
    expect(m.seconds).toBeCloseTo(4, 1);
  });

  it('reset하면 처음으로 돌아간다', () => {
    const m = new FpsMeter();
    feed(m, 15, 3);
    expect(m.lowest).toBeGreaterThan(0);
    m.reset();
    expect(m.current).toBe(0);
    expect(m.average).toBe(0);
    expect(m.lowest).toBe(0);
    expect(m.seconds).toBe(0);
    feed(m, 60, 2);
    expect(m.lowest).toBeCloseTo(60, 0);
  });
});
