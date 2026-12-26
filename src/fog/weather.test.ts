import { describe, expect, it } from 'vitest';
import {
  dailyDawnVisibility, dawnFogStrength, dawnFogClearTarget, resolveSeaFogRange,
  sampleSeaFog, seaFogLabelOpacity, seaFogSky, type SeaFogInput,
} from './weather';

const input = (time: number, extra: Partial<SeaFogInput> = {}): SeaFogInput =>
  ({ enabled: true, time, clockOffset: 0, boating: true, ...extra });

describe('연습 안개의 바다 시간표 DA-3', () => {
  it('새벽에만 매끄럽게 앉고 걷힌다', () => {
    expect([0, 3.49, 3.5, 7.5, 12, 23, 24].map(dawnFogStrength)).toEqual(new Array(7).fill(0));
    expect(dawnFogStrength(3.75)).toBeCloseTo(0.5);
    for (const time of [4, 4.5, 5.9, 6.5]) expect(dawnFogStrength(time)).toBe(1);
    expect(dawnFogStrength(6.75)).toBeGreaterThan(dawnFogStrength(7));
    expect(dawnFogStrength(7)).toBeCloseTo(0.5);
    expect(dawnFogStrength(7.25)).toBeGreaterThan(0);
    expect(dawnFogStrength(31.25)).toEqual(dawnFogStrength(7.25));
    expect(dawnFogStrength(-17)).toEqual(dawnFogStrength(7));
  });

  it('시작 07:00 이후 게임 30분 동안 조금씩 걷힌다', () => {
    const start = sampleSeaFog(input(7));
    const end = sampleSeaFog(input(7.5));
    expect(start.active).toBe(true);
    expect(start.strength).toBeGreaterThan(0);
    expect(end.active).toBe(false);
    expect(resolveSeaFogRange(3000, 1, start).far).toBeLessThan(1680);
    expect(resolveSeaFogRange(3000, 1, end).far).toBeCloseTo(1680);
  });

  it('일자는 실제 날짜나 랜덤값 없이 재현되고 가장 짙어도 450 m', () => {
    const peaks = Array.from({ length: 200 }, (_, i) => dailyDawnVisibility(i - 100));
    expect(peaks.every(v => v >= 450 && v <= 800)).toBe(true);
    expect(new Set(peaks).size).toBeGreaterThan(190);
    expect(sampleSeaFog(input(5.1)).visibility).toBe(sampleSeaFog(input(6.2)).visibility);
    expect(sampleSeaFog(input(29.1)).visibility).not.toBe(sampleSeaFog(input(5.1)).visibility);
    expect(sampleSeaFog(input(27, { clockOffset: 2 }))).toEqual(sampleSeaFog(input(29)));
  });
});

describe('선택 뱃길 안개와 공통 약속', () => {
  it('꺼짐, 걸을 때, 이상 시각, 낮은 맑음. 짙은 안개도 배 위에서만', () => {
    const clear = [input(5, { enabled: false }), input(5, { boating: false }), input(12), input(NaN),
      input(12, { routeVisibility: 120, boating: false }), input(12, { routeVisibility: 120, enabled: false })];
    for (const i of clear) {
      const sample = sampleSeaFog(i);
      expect(sample).toMatchObject({ phase: 'clear', strength: 0, active: false });
      expect(resolveSeaFogRange(1200, 0.78, sample)).toEqual(resolveSeaFogRange(1200, 0.78));
      expect(seaFogSky(sample)).toEqual({ haze: 0, horizon: 1 });
    }
  });

  it('250~120 게임 m 사이만 외부 구간이 빌려 켤 수 있다', () => {
    const s = sampleSeaFog(input(13, { routeVisibility: 250 }));
    expect(s).toMatchObject({ phase: 'route', visibility: 250, strength: 1, active: true });
    expect(resolveSeaFogRange(3000, 1, s)).toEqual({ near: 15, far: 250 });
    expect(sampleSeaFog(input(13, { routeVisibility: 12 })).visibility).toBe(120);
    expect(sampleSeaFog(input(13, { routeVisibility: 900 })).visibility).toBe(250);
    expect(sampleSeaFog(input(13, { routeVisibility: 120, routeStrength: 0 })).active).toBe(false);
    expect(sampleSeaFog(input(13, { routeVisibility: null })).active).toBe(false);
    expect(sampleSeaFog(input(13, { routeVisibility: 120, routeStrength: 0.5 })).strength).toBe(0.5);
  });

  it('뱃길이 걷히는 중에도 새벽 안개가 지워지지는 않는다', () => {
    const dawn = sampleSeaFog(input(5));
    const fading = sampleSeaFog(input(5, { routeVisibility: 120, routeStrength: 0.01 }));
    expect(fading).toEqual(dawn);
  });
});

describe('하늘과 물, 지형 안개 범위의 조합', () => {
  it('기존 마을 안개 값 및 맑은 값 그대로, 더 작은 안개만 적용', () => {
    expect(resolveSeaFogRange(3000, 0.78)).toEqual({ near: 3000 * .15 * .78, far: 3000 * .56 * .78 });
    expect(resolveSeaFogRange(3000, 1)).toEqual({ near: 3000 * .15, far: 3000 * .56 });
    expect(resolveSeaFogRange(3000, 0.1)).toEqual({ near: 3000 * .15 * .75, far: 3000 * .56 * .75 });
    const s = sampleSeaFog(input(5));
    expect(resolveSeaFogRange(500, 0.78, s).far).toBe(resolveSeaFogRange(500, 0.78).far);
    expect(resolveSeaFogRange(3000, 0.78, s).far).toBeCloseTo(s.visibility);
    const partial = { ...s, strength: 0.35 };
    const sea = resolveSeaFogRange(3000, 1, partial);
    const village = resolveSeaFogRange(3000, 0.78);
    expect(resolveSeaFogRange(3000, 0.78, partial)).toEqual({
      near: Math.min(sea.near, village.near), far: Math.min(sea.far, village.far),
    });
  });

  it('깊은 안개의 범위는 유효하며 같은 범위가 이름표 거리 감쇄에 쓰인다', () => {
    const s = sampleSeaFog(input(12, { routeVisibility: 120 }));
    const { near, far } = resolveSeaFogRange(3000, 1, s);
    expect(near).toBeCloseTo(7.2);
    expect(far).toBe(120);
    expect(near).toBeLessThan(far);
    expect(seaFogLabelOpacity(near, near, far, 1)).toBe(1);
    expect(seaFogLabelOpacity((near + far) / 2, near, far, 1)).toBeCloseTo(0.5);
    expect(seaFogLabelOpacity(far + 10, near, far, 1)).toBe(0);
    expect(seaFogLabelOpacity(far + 10, near, far, 0)).toBe(1);
  });

  it('먼 섬 띠가 먼저 사라지며 하늘의 안개는 짙은 정도에 맞는다', () => {
    const mild = sampleSeaFog(input(5));
    const deep = sampleSeaFog(input(12, { routeVisibility: 120 }));
    expect(seaFogSky(mild).horizon).toBe(0);
    expect(seaFogSky(deep).haze).toBeCloseTo(0.97);
    expect(seaFogSky(deep).haze).toBeGreaterThan(seaFogSky(mild).haze);
    expect(seaFogSky(sampleSeaFog(input(3.51))).horizon).toBeGreaterThan(0);
    expect(seaFogSky(sampleSeaFog(input(3.49)))).toEqual({ haze: 0, horizon: 1 });
  });
});

describe('안전한 자리에 앉아서 볼 안개 예보', () => {
  it('지금 앉은 새벽 안개만 당일 07:30까지 기다릴 수 있다', () => {
    expect(dawnFogClearTarget(4.5, 0, true)).toBe(7.5);
    expect(dawnFogClearTarget(30, 0, true)).toBe(31.5);
    expect(dawnFogClearTarget(1.13, 7-1.13, true)).toBeCloseTo(1.63);
    for (const t of [3.5, 7.5, 12, NaN, Infinity]) expect(dawnFogClearTarget(t, 0, true)).toBeNull();
    expect(dawnFogClearTarget(5, 0, false)).toBeNull();
  });
});
