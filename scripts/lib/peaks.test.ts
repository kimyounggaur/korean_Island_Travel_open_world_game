import { describe, expect, it } from 'vitest';
import { extractIslands } from './coast';
import { findPeaks } from './peaks';
import type { Grid } from './terrain-grid';

function gridFrom(size: number, n: number, f: (x: number, z: number) => number): Grid {
  const step = size / (n - 1);
  const z = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) z[j * n + i] = f(-size / 2 + i * step, -size / 2 + j * step);
  return { n, size, step, z };
}

/** 섬: 가장자리 비탈(5 m당 1 m, 위는 10 m) 위에 원뿔 봉우리들을 얹는다. 0.5 m 등고선은 반지름 R − 2.5 m */
const land = (R: number, cones: { x: number; z: number; h: number; r: number }[]) => (x: number, z: number): number => {
  const base = Math.min(10, (R - Math.hypot(x, z)) / 5);
  const cone = Math.max(0, ...cones.map((c) => c.h * Math.max(0, 1 - Math.hypot(x - c.x, z - c.z) / c.r)));
  return base + cone;
};

const peaksOf = (g: Grid, opts: Parameters<typeof findPeaks>[2] = { level: 0.5 }) => {
  const isl = extractIslands(g, { level: opts.level }).islands[0];
  return findPeaks(g, isl.cells, opts);
};

describe('findPeaks — 봉우리 후보', () => {
  it('원뿔 하나: 한가운데에서 실제 높이·게임 높이(÷3)와 제안 반지름·power를 낸다', () => {
    const g = gridFrom(6000, 601, land(2000, [{ x: 0, z: 0, h: 150, r: 900 }])); // 간격 10 m
    const p = peaksOf(g);
    expect(p.length).toBe(1);
    expect(Math.hypot(p[0].x, p[0].z)).toBeLessThanOrEqual(10);
    expect(p[0].elevation).toBeGreaterThan(155);
    expect(p[0].elevation).toBeLessThanOrEqual(160);
    expect(p[0].height).toBeCloseTo(p[0].elevation / 3, 1);
    expect(p[0].radius).toBeGreaterThanOrEqual(150);
    expect(p[0].radius).toBeLessThanOrEqual(900);
    expect(p[0].power).toBe(1.2);
  });

  it('원뿔 둘: 높은 순으로 둘 다 나온다', () => {
    const g = gridFrom(6000, 601, land(2400, [
      { x: -1000, z: 0, h: 100, r: 700 },
      { x: 900, z: 300, h: 70, r: 500 },
    ]));
    const p = peaksOf(g);
    expect(p.length).toBe(2);
    expect(p[0].elevation).toBeGreaterThan(p[1].elevation);
    expect(Math.hypot(p[0].x + 1000, p[0].z)).toBeLessThanOrEqual(20);
    expect(Math.hypot(p[1].x - 900, p[1].z - 300)).toBeLessThanOrEqual(20);
  });

  it('너무 가까운 봉우리(250 m 안)는 높은 쪽만 남고, minSeparation을 줄이면 둘 다 남는다', () => {
    const g = gridFrom(6000, 601, land(2400, [
      { x: -80, z: 0, h: 100, r: 120 },
      { x: 80, z: 0, h: 80, r: 120 },
    ]));
    expect(peaksOf(g, { level: 0.5, smoothM: 20 }).length).toBe(1);
    expect(peaksOf(g, { level: 0.5, smoothM: 20, minSeparation: 100 }).length).toBe(2);
  });

  it('낮은 섬(level + 6 m에 못 미침)에는 봉우리가 없다', () => {
    const g = gridFrom(6000, 301, (x, z) => Math.min(4, (1500 - Math.hypot(x, z)) / 5));
    expect(peaksOf(g)).toEqual([]);
  });

  it('maxPeaks로 개수를 자르고, heightDivisor로 게임 높이 비율을 바꾼다', () => {
    const cones = [-2000, -1000, 0, 1000, 2000].map((x, k) => ({ x, z: 0, h: 120 - k * 10, r: 450 }));
    const g = gridFrom(8000, 801, land(3600, cones));
    expect(peaksOf(g, { level: 0.5 }).length).toBe(5);
    expect(peaksOf(g, { level: 0.5, maxPeaks: 3 }).length).toBe(3);
    const two = peaksOf(g, { level: 0.5, maxPeaks: 1, heightDivisor: 2 });
    expect(two[0].height).toBeCloseTo(two[0].elevation / 2, 1);
  });

  it('잔물결(2 m)은 평활화로 걸러져서 봉우리가 하나만 나온다', () => {
    const base = land(2000, [{ x: 0, z: 0, h: 150, r: 900 }]);
    const g = gridFrom(6000, 601, (x, z) => base(x, z) + 1.5 * Math.sin(x / 13) * Math.sin(z / 17));
    expect(peaksOf(g).length).toBe(1);
  });

  it('안쪽 점이 없으면 빈 목록이다', () => {
    const g = gridFrom(1000, 51, () => 0);
    expect(findPeaks(g, new Int32Array(0), { level: 0.5 })).toEqual([]);
  });
});
