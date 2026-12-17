import { describe, expect, it } from 'vitest';
import {
  distanceToRing,
  extractIslands,
  forEachInside,
  isSimplePolygon,
  pointInRing,
  ringArea,
  ringCentroid,
  ringPerimeter,
  simplifyKeepingSimple,
  simplifyRing,
  traceRings,
  type Pt,
} from './coast';
import type { Grid } from './terrain-grid';

/** (x, z) → 높이 함수로 m 격자를 만든다(원점 중심, 한 변 size, 점 n개) */
function gridFrom(size: number, n: number, f: (x: number, z: number) => number): Grid {
  const step = size / (n - 1);
  const z = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) z[j * n + i] = f(-size / 2 + i * step, -size / 2 + j * step);
  return { n, size, step, z };
}

/**
 * 가장자리가 5 m당 1 m씩 오르는 비탈(바다 쪽은 계속 내려가고, 위는 10 m에서 평평)이라서 0.5 m 등고선은 반지름 R − 2.5 m에 놓인다.
 * 바다 쪽을 0에서 자르면 등고선 가까이에 꺾이는 곳이 생겨 선형 보간이 몇 m 어긋나므로, 일부러 꺾이지 않게 만든다.
 */
const ramp = (d: number): number => Math.min(10, d / 5);
const island =
  (cx: number, cz: number, R: number, peak = 0) =>
  (x: number, z: number): number => {
    const r = Math.hypot(x - cx, z - cz);
    return ramp(R - r) + peak * Math.max(0, 1 - r / (R * 0.55));
  };
const sum =
  (...fs: ((x: number, z: number) => number)[]) =>
  (x: number, z: number): number =>
    Math.max(...fs.map((f) => f(x, z)));

const circle = (R: number, n: number, cx = 0, cz = 0, dir = 1): Pt[] => Array.from({ length: n }, (_, k) => [cx + R * Math.cos((dir * 2 * Math.PI * k) / n), cz + R * Math.sin((dir * 2 * Math.PI * k) / n)] as Pt);

describe('도형 도우미', () => {
  it('넓이·둘레·도형 중심·안팎 판별', () => {
    const sq: Pt[] = [
      [0, 0],
      [100, 0],
      [100, 50],
      [0, 50],
    ];
    expect(ringArea(sq)).toBe(5000);
    expect(ringArea([...sq].reverse())).toBe(-5000);
    expect(ringPerimeter(sq)).toBe(300);
    const c = ringCentroid(sq);
    expect([c.x, c.z]).toEqual([50, 25]);
    expect(pointInRing(50, 25, sq)).toBe(true);
    expect(pointInRing(150, 25, sq)).toBe(false);
    expect(distanceToRing(150, 25, sq)).toBe(50);
    expect(distanceToRing(50, 25, sq)).toBe(25);
  });

  it('스스로 겹치는 다각형(나비넥타이)은 단순하지 않다', () => {
    const bow: Pt[] = [
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10],
    ];
    expect(isSimplePolygon(bow)).toBe(false);
    expect(isSimplePolygon(circle(100, 30))).toBe(true);
    expect(isSimplePolygon([[0, 0], [1, 1]])).toBe(false);
  });
});

describe('simplifyRing — 비스바링감–와이엇', () => {
  it('원 2,000점을 60점으로 줄여도 넓이 오차가 0.5% 안이고 스스로 겹치지 않는다', () => {
    const c = circle(1000, 2000);
    const s = simplifyRing(c, 60);
    expect(s.length).toBe(60);
    expect(Math.abs(ringArea(s) - ringArea(c)) / ringArea(c)).toBeLessThan(0.005);
    expect(isSimplePolygon(s)).toBe(true);
  });

  it('곧은 변 위의 점은 먼저 지워져서, 네모는 꼭짓점 네 개만 남는다', () => {
    const pts: Pt[] = [];
    for (let k = 0; k < 25; k++) pts.push([k * 4, 0]);
    for (let k = 0; k < 25; k++) pts.push([100, k * 4]);
    for (let k = 0; k < 25; k++) pts.push([100 - k * 4, 100]);
    for (let k = 0; k < 25; k++) pts.push([0, 100 - k * 4]);
    const s = simplifyRing(pts, 4);
    expect(s.length).toBe(4);
    expect(Math.abs(ringArea(s))).toBeCloseTo(10000, 6);
  });

  it('점 수가 목표 이하이면 그대로, 목표가 3 미만이어도 3점은 남는다', () => {
    const c = circle(10, 10);
    expect(simplifyRing(c, 40)).toEqual(c);
    expect(simplifyRing(c, 1).length).toBe(3);
  });

  it('남은 점은 원래 순서와 감는 방향을 지킨다', () => {
    const c = circle(500, 400, 0, 0, -1); // 거꾸로 감긴 고리(넓이 음수)
    const s = simplifyRing(c, 50);
    expect(ringArea(s)).toBeLessThan(0);
    // 각도가 한 방향으로만 줄어든다
    const ang = s.map((p) => Math.atan2(p[1], p[0]));
    let turns = 0;
    for (let k = 0; k < ang.length; k++) {
      let d = ang[(k + 1) % ang.length] - ang[k];
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      expect(d).toBeLessThan(0);
      turns += d;
    }
    expect(turns).toBeCloseTo(-2 * Math.PI, 6);
  });

  it('줄이다가 스스로 겹치면 점을 늘려 겹치지 않을 때까지 다시 한다', () => {
    // 좁은 목(넓이가 아주 작은 삼각형)이 있는 아령 모양: 거칠게 줄이면 목이 붙어 버릴 수 있다
    const dumbbell: Pt[] = [];
    for (let k = 0; k < 120; k++) dumbbell.push([-300 + 200 * Math.cos((2 * Math.PI * k) / 120), 200 * Math.sin((2 * Math.PI * k) / 120)]);
    const s = simplifyKeepingSimple(circle(300, 500), 5);
    expect(isSimplePolygon(s)).toBe(true);
    expect(s.length).toBeGreaterThanOrEqual(5);
    expect(simplifyKeepingSimple(dumbbell, 3).length).toBeGreaterThanOrEqual(3);
  });
});

describe('traceRings — 마칭 스퀘어', () => {
  it('섬 하나: 바깥 고리 하나, 땅이 왼쪽이라 넓이가 양수이고 값은 π(R−2.5)²와 맞는다', () => {
    const g = gridFrom(6000, 301, island(0, 0, 1500));
    const rings = traceRings(g, 0.5);
    expect(rings.length).toBe(1);
    const r = rings[0];
    const want = Math.PI * 1497.5 ** 2;
    expect(r.signedArea).toBeGreaterThan(0);
    expect(Math.abs(r.signedArea - want) / want).toBeLessThan(0.005);
    expect(Math.abs(ringPerimeter(r.points) - 2 * Math.PI * 1497.5) / (2 * Math.PI * 1497.5)).toBeLessThan(0.005);
    expect(r.clipped).toBe(false);
    expect(isSimplePolygon(r.points)).toBe(true);
  });

  it('호수가 있으면 구멍 고리는 넓이가 음수다', () => {
    const g = gridFrom(6000, 301, (x, z) => Math.min(ramp(1500 - Math.hypot(x, z)), ramp(Math.hypot(x, z) - 600)));
    const rings = traceRings(g, 0.5);
    expect(rings.length).toBe(2);
    const outer = rings.find((r) => r.signedArea > 0);
    const hole = rings.find((r) => r.signedArea < 0);
    expect(outer).toBeDefined();
    expect(hole).toBeDefined();
    expect(Math.abs(-(hole?.signedArea ?? 0) - Math.PI * 602.5 ** 2) / (Math.PI * 602.5 ** 2)).toBeLessThan(0.01);
  });

  it('안장(대각선 두 점만 땅): 칸 가운데 평균이 땅이면 이어지고, 바다이면 둘로 갈라진다', () => {
    const make = (land: number, sea: number): Grid => {
      const z = new Float32Array(9).fill(sea);
      z[0] = z[4] = land; // (0,0)과 (1,1)이 대각선
      return { n: 3, size: 20, step: 10, z };
    };
    expect(traceRings(make(5, 0), 0.5).length).toBe(1); // 평균 (4.5+4.5−0.5−0.5)/4 > 0 → 이어진다
    expect(traceRings(make(1, -10), 0.5).length).toBe(2); // 평균 < 0 → 갈라진다
    for (const r of [...traceRings(make(5, 0), 0.5), ...traceRings(make(1, -10), 0.5)]) expect(r.signedArea).toBeGreaterThan(0);
  });

  it('상자 가장자리에 걸친 섬은 clipped이고 둘레가 상자 안에 머문다', () => {
    const g = gridFrom(6000, 301, sum(island(2500, 0, 1500), island(-2000, 0, 500)));
    const rings = traceRings(g, 0.5);
    expect(rings.length).toBe(2);
    const big = rings.reduce((a, b) => (a.signedArea > b.signedArea ? a : b));
    const small = rings.reduce((a, b) => (a.signedArea > b.signedArea ? b : a));
    expect(big.clipped).toBe(true);
    expect(small.clipped).toBe(false);
    const maxX = Math.max(...big.points.map((p) => p[0]));
    expect(maxX).toBeLessThanOrEqual(3000);
    expect(maxX).toBeGreaterThan(2999);
  });

  it('값 없는(NaN) 칸에 닿은 섬도 clipped이다', () => {
    const g = gridFrom(6000, 301, island(0, 0, 1000));
    for (let j = 0; j < 301; j++) for (let i = 0; i < 301; i++) if (-3000 + i * 20 > 700) g.z[j * 301 + i] = NaN;
    const rings = traceRings(g, 0.5);
    expect(rings.length).toBe(1);
    expect(rings[0].clipped).toBe(true);
  });

  it('땅이 하나도 없으면 고리도 없다', () => {
    expect(traceRings(gridFrom(1000, 51, () => 0), 0.5)).toEqual([]);
    expect(traceRings(gridFrom(1000, 51, () => NaN), 0.5)).toEqual([]);
  });

  it('level을 올리면 윤곽이 안쪽으로 들어온다', () => {
    const g = gridFrom(6000, 301, island(0, 0, 1500));
    const a0 = traceRings(g, 0.5)[0].signedArea;
    const a5 = traceRings(g, 5)[0].signedArea; // 높이 5 m 등고선: 반지름 R − 25
    expect(a5).toBeLessThan(a0);
    expect(Math.abs(a5 - Math.PI * 1475 ** 2) / (Math.PI * 1475 ** 2)).toBeLessThan(0.005);
  });
});

describe('forEachInside', () => {
  it('원 안의 격자점 수가 넓이 ÷ 간격²와 1% 안으로 맞고, 점은 모두 원 안이다', () => {
    const g = gridFrom(6000, 301, () => 0);
    const c = circle(1500, 400);
    let count = 0;
    let bad = 0;
    forEachInside(c, g, (i, j) => {
      count++;
      const x = -3000 + i * g.step;
      const z = -3000 + j * g.step;
      if (Math.hypot(x, z) > 1500 + 1e-6) bad++;
    });
    const want = (Math.PI * 1500 ** 2) / (g.step * g.step);
    expect(bad).toBe(0);
    expect(Math.abs(count - want) / want).toBeLessThan(0.01);
  });

  it('상자 밖으로 넘친 고리는 상자 안의 점만 부른다', () => {
    const g = gridFrom(1000, 51, () => 0);
    let count = 0;
    forEachInside(circle(2000, 200), g, () => count++);
    expect(count).toBe(51 * 51);
  });
});

describe('extractIslands — 섬 후보', () => {
  it('섬 하나: 넓이·둘레·도형 중심·최고 높이, 점 수 40~120, 단순화 오차 1% 안', () => {
    const g = gridFrom(6000, 301, island(0, 0, 1500, 30));
    const res = extractIslands(g);
    expect(res.islands.length).toBe(1);
    const isl = res.islands[0];
    const want = Math.PI * 1497.5 ** 2;
    expect(isl.id).toBe('c1');
    expect(Math.abs(isl.area - want) / want).toBeLessThan(0.005);
    expect(isl.landArea).toBeCloseTo(isl.area, 6);
    expect(isl.points.length).toBeGreaterThanOrEqual(40);
    expect(isl.points.length).toBeLessThanOrEqual(120);
    expect(isl.points.length).toBe(Math.round(isl.perimeter / 150)); // 둘레 ÷ 목표 간격 = 약 63
    expect(Math.abs(isl.perimeter - 2 * Math.PI * 1497.5) / (2 * Math.PI * 1497.5)).toBeLessThan(0.02);
    expect(isl.rawPointCount).toBeGreaterThan(200);
    expect(isl.areaErrorPct).toBeLessThan(1);
    expect(isSimplePolygon(isl.points)).toBe(true);
    expect(Math.hypot(isl.centroid.x, isl.centroid.z)).toBeLessThan(2);
    expect(isl.maxElevation).toBeCloseTo(40, 3); // 비탈 10 + 가운데 봉우리 30
    expect(Math.hypot(isl.maxAt?.x ?? 99, isl.maxAt?.z ?? 99)).toBeLessThan(1e-6);
    expect(isl.clipped).toBe(false);
    expect(isl.holes).toEqual([]);
    expect(isl.bbox.maxX - isl.bbox.minX).toBeCloseTo(2995, -1);
    // 안쪽 격자점 수 = 넓이 ÷ 간격²
    expect(Math.abs(isl.cells.length - isl.area / (g.step * g.step)) / isl.cells.length).toBeLessThan(0.01);
  });

  it('섬 둘: 넓이 순으로 c1, c2 번호를 붙인다', () => {
    const g = gridFrom(8000, 401, sum(island(-1500, 0, 800), island(1800, 200, 1500)));
    const res = extractIslands(g);
    expect(res.islands.map((i) => i.id)).toEqual(['c1', 'c2']);
    expect(res.islands[0].area).toBeGreaterThan(res.islands[1].area);
    expect(res.islands[0].centroid.x).toBeGreaterThan(1700);
    expect(res.islands[1].centroid.x).toBeLessThan(-1400);
  });

  it('호수가 있는 섬: 구멍은 섬에 붙고, landArea는 구멍을 뺀 값이다', () => {
    const g = gridFrom(6000, 301, (x, z) => Math.min(ramp(1500 - Math.hypot(x, z)), ramp(Math.hypot(x, z) - 600)));
    const res = extractIslands(g);
    expect(res.islands.length).toBe(1);
    const isl = res.islands[0];
    expect(isl.holes.length).toBe(1);
    const lake = Math.PI * 602.5 ** 2;
    expect(Math.abs(isl.holes[0].area - lake) / lake).toBeLessThan(0.01);
    expect(Math.abs(isl.landArea - (isl.area - isl.holes[0].area)) / isl.landArea).toBeLessThan(1e-9);
    expect(isl.area).toBeGreaterThan(isl.landArea);
  });

  it('작은 못은 구멍 목록에서 빼되 땅 넓이에서는 뺀다', () => {
    const g = gridFrom(6000, 301, (x, z) => Math.min(ramp(1500 - Math.hypot(x, z)), ramp(Math.hypot(x - 300, z) - 40)));
    const res = extractIslands(g, { minHoleArea: 5000 }); // 반지름 42.5 m 못 = 5,670 m² → 남는다
    expect(res.islands[0].holes.length).toBe(1);
    const res2 = extractIslands(g, { minHoleArea: 9000 });
    expect(res2.islands[0].holes.length).toBe(0);
    expect(res2.holesDropped.count).toBe(1);
    expect(res2.islands[0].landArea).toBeLessThan(res2.islands[0].area - 5000);
  });

  it('너무 작은 섬은 버리고 얼마나 버렸는지 센다', () => {
    const g = gridFrom(6000, 301, sum(island(-1000, 0, 1000), island(1500, 0, 60), island(1500, 800, 50)));
    const res = extractIslands(g); // 최소 넓이 20,000 m²
    expect(res.islands.length).toBe(1);
    expect(res.dropped.count).toBe(2);
    expect(res.dropped.totalArea).toBeGreaterThan(10000);
    expect(res.dropped.largestArea).toBeLessThan(20000);
    expect(extractIslands(g, { minArea: 1000 }).islands.length).toBe(3);
  });

  it('점 수는 둘레 ÷ 간격이고 40~120으로 묶인다(작은 섬은 40, 아주 큰 섬은 120)', () => {
    const small = extractIslands(gridFrom(2000, 101, island(0, 0, 160)));
    expect(small.islands[0].points.length).toBe(40);
    const big = extractIslands(gridFrom(16000, 801, island(0, 0, 6000)));
    expect(big.islands[0].points.length).toBe(120);
    const custom = extractIslands(gridFrom(6000, 301, island(0, 0, 1500)), { minPoints: 10, maxPoints: 20 });
    expect(custom.islands[0].points.length).toBe(20);
  });

  it('원래 점이 목표보다 적으면 그대로 둔다', () => {
    const g = gridFrom(600, 31, island(0, 0, 150)); // 간격 20 m, 둘레 ≈ 930 m → 원래 점 수 약 50~60, 목표 40
    const raw = traceRings(g, 0.5)[0].points.length;
    const res = extractIslands(g, { minPoints: 200, maxPoints: 300 });
    expect(res.islands[0].points.length).toBe(raw);
  });

  it('1,001 × 1,001 격자(10 km, 10 m 간격)도 몇 초 안에 끝난다', () => {
    const g = gridFrom(10000, 1001, sum(island(-2500, -1000, 1800, 40), island(1500, 1500, 900, 20), island(3000, -3000, 400)));
    const t0 = Date.now();
    const res = extractIslands(g);
    const ms = Date.now() - t0;
    expect(res.islands.length).toBe(3);
    expect(ms).toBeLessThan(20000);
  }, 60000);
});
