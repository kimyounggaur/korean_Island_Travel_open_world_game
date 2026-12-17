import { beforeAll, describe, expect, it } from 'vitest';
import { validateHorizon } from '../../src/world/horizon-data';
import { project, radiusAt, unproject, type LatLon } from './chart';
import { buildHorizonFile, checkParams, clusters, computeHorizon, curvatureDrop, DEFAULT_PARAMS, makeSampler, stringifyHorizon, type HorizonParams, type HorizonResult } from './horizon';
import type { Raster } from './terrain-grid';

/** 가상의 원점(실제 권역과 무관) */
const ORIGIN: LatLon = { lat: 12.5, lon: 34.5 };
const HALF = 45000;
const CELL = 150;

interface Blob {
  /** 원점 기준 평면 좌표(m): 동쪽 +x, 남쪽 +z */
  x: number;
  z: number;
  h: number;
  r: number;
}

const blobAt = (b: Blob, x: number, z: number): number => b.h * Math.exp(-(((x - b.x) ** 2 + (z - b.z) ** 2) / b.r ** 2));

/** 원점 둘레 ±HALF를 CELL 간격으로 덮는 Raster. 바다는 0, 섬은 가우스 언덕 */
function synth(blobs: Blob[]): Raster {
  const R = radiusAt(ORIGIN.lat);
  const mLat = (R * Math.PI) / 180;
  const mLon = mLat * Math.cos((ORIGIN.lat * Math.PI) / 180);
  const nw = unproject({ x: -HALF, z: -HALF }, ORIGIN);
  const w = Math.round((2 * HALF) / CELL) + 1;
  const dLon = CELL / mLon;
  const dLat = -CELL / mLat;
  const data = new Float32Array(w * w);
  for (let j = 0; j < w; j++) {
    for (let i = 0; i < w; i++) {
      const q = project({ lat: nw.lat + j * dLat, lon: nw.lon + i * dLon }, ORIGIN);
      let v = 0;
      for (const b of blobs) v += blobAt(b, q.x, q.z);
      data[j * w + i] = v;
    }
  }
  return { width: w, height: w, lon0: nw.lon, lat0: nw.lat, dLon, dLat, data };
}

const polar = (bearingDeg: number, distM: number): { x: number; z: number } => ({ x: distM * Math.sin((bearingDeg * Math.PI) / 180), z: -distM * Math.cos((bearingDeg * Math.PI) / 180) });
const blob = (bearingDeg: number, distM: number, h: number, r: number): Blob => ({ ...polar(bearingDeg, distM), h, r });

const P: HorizonParams = { ...DEFAULT_PARAMS, stepDeg: 1, subRays: 1, dStep: 100, dMax: 44000 };

/** 같은 식을 연속 값으로 따로 푼 기준값: 방위 bearing 광선 위에서 d1~d2 구간의 최대 (보이는 높이 ÷ 거리)를 게임 높이로 */
function brute(blobs: Blob[], bearingDeg: number, d1: number, d2: number, p: HorizonParams): number {
  const R = radiusAt(ORIGIN.lat);
  const u = polar(bearingDeg, 1);
  let best = 0;
  for (let d = d1; d < d2; d += 10) {
    const H = blobs.reduce((s, b) => s + blobAt(b, d * u.x, d * u.z), 0);
    const vis = H - curvatureDrop(d, R, p.refraction);
    if (vis > 0) best = Math.max(best, (vis / d) * (p.ring / (p.vertical * p.horizontal)));
  }
  return best;
}

const EAST = blob(90, 20000, 300, 1500);
const NORTH = blob(0, 8000, 100, 800);
const INNER = blob(90, 3000, 80, 600);
const LOW_FAR = blob(180, 35000, 60, 2000);
const NE = blob(45, 15000, 150, 1200);
const WEST = blob(270, 28000, 400, 2500);
const ALL = [EAST, NORTH, INNER, LOW_FAR, NE, WEST];

let raster: Raster;
let res: HorizonResult;
beforeAll(() => {
  raster = synth(ALL);
  res = computeHorizon(raster, ORIGIN, P);
}, 60000);

describe('curvatureDrop', () => {
  it('36 km 너머는 굴절을 반영해도 약 88 m 가려진다', () => {
    expect(curvatureDrop(36000, 6371000, 0.13)).toBeCloseTo(88.5, 0);
    expect(curvatureDrop(36000, 6371000, 0)).toBeCloseTo(101.7, 0);
    expect(curvatureDrop(0, 6371000, 0.13)).toBe(0);
  });
});

describe('makeSampler', () => {
  const r: Raster = { width: 3, height: 3, lon0: 10, lat0: 20, dLon: 0.1, dLat: -0.1, data: Float32Array.from([0, 1, 2, 10, 11, 12, 20, 21, 22]) };
  const s = makeSampler(r);
  it('칸 가운데와 칸 사이를 쌍선형으로 읽는다', () => {
    expect(s(10, 20)).toBeCloseTo(0);
    expect(s(10.2, 19.8)).toBeCloseTo(22);
    expect(s(10.05, 19.95)).toBeCloseTo(5.5);
    expect(s(10.1, 19.9)).toBeCloseTo(11);
  });
  it('Raster 밖은 NaN이다', () => {
    expect(s(9.99, 20)).toBeNaN();
    expect(s(10.21, 19.9)).toBeNaN();
    expect(s(10.1, 20.01)).toBeNaN();
    expect(s(10.1, 19.79)).toBeNaN();
  });
  it('값 없는 칸이 섞이면 가중치가 있는 곳만 NaN이다', () => {
    const d = Float32Array.from([0, 1, 2, 10, NaN, 12, 20, 21, 22]);
    const q = makeSampler({ ...r, data: d });
    expect(q(10, 20)).toBeCloseTo(0);
    expect(q(10.05, 19.95)).toBeNaN();
    expect(q(10.2, 19.8)).toBeCloseTo(22);
  });
});

describe('computeHorizon — 합성 지형(원점은 가상)', () => {
  const N = 360;
  it('방위 0도는 북, 90도는 동, 180도는 남, 270도는 서다', () => {
    const peaks = clusters(res, 0.5);
    const near = (b: number) => peaks.some((c) => Math.abs(c.peakBearing - b) <= 1.01 || Math.abs(c.peakBearing - b) >= 359);
    expect(near(90)).toBe(true); // 동쪽 섬
    expect(near(0)).toBe(true); // 북쪽 섬
    expect(near(45)).toBe(true); // 북동쪽 섬
    expect(near(270)).toBe(true); // 서쪽 섬
  });

  it('20 km 너머 동쪽 섬: 먼 섬 층에 들어가고 값이 연속 계산과 같다', () => {
    const want = brute([EAST], 90, 14000, 44000, P);
    expect(want).toBeGreaterThan(20);
    expect(res.far[90]).toBeGreaterThan(want * 0.95);
    expect(res.far[90]).toBeLessThan(want * 1.05);
    expect(res.near[90]).toBe(0); // 안쪽 섬(3 km)은 상자 안이라 뺀다
    expect(res.farDist[90]).toBeGreaterThan(17000);
    expect(res.farDist[90]).toBeLessThan(21000);
    // 좌우 대칭이고 멀어지면 낮아진다
    expect(Math.abs(res.far[93] - res.far[87])).toBeLessThan(res.far[90] * 0.06);
    expect(res.far[95]).toBeLessThan(res.far[92]);
    expect(res.far[60]).toBe(0);
    expect(res.far[120]).toBe(0);
  });

  it('8 km 북쪽 섬: 가까운 섬 층에 들어가고, 북(0도)을 가로질러 좌우가 이어진다', () => {
    const want = brute([NORTH], 0, 6000, 14000, P);
    expect(res.near[0]).toBeGreaterThan(want * 0.93);
    expect(res.near[0]).toBeLessThan(want * 1.07);
    expect(res.far[0]).toBe(0);
    expect(res.near[1]).toBeGreaterThan(0);
    expect(res.near[N - 1]).toBeGreaterThan(0);
    expect(Math.abs(res.near[1] - res.near[N - 1])).toBeLessThan(res.near[0] * 0.08);
  });

  it('상자 안쪽의 섬은 띠에서 뺀다', () => {
    // 동쪽 3 km의 80 m 언덕은 3D 지형이 맡는다. 같은 방위의 먼 섬만 남는다.
    expect(res.near[90]).toBe(0);
    const withoutInner = computeHorizon(synth([EAST]), ORIGIN, P);
    expect(res.far[90]).toBeCloseTo(withoutInner.far[90], 3);
  });

  it('지구 곡률에 가려진 낮은 먼 섬은 보이지 않는다(35 km 너머 60 m)', () => {
    expect(curvatureDrop(35000, radiusAt(ORIGIN.lat), P.refraction)).toBeGreaterThan(60);
    expect(res.far[180]).toBe(0);
    expect(res.near[180]).toBe(0);
    // 굴절이 없고 더 가까우면 보인다(곡률을 실제로 빼고 있다는 확인)
    const near35 = computeHorizon(synth([blob(180, 20000, 60, 2000)]), ORIGIN, P);
    expect(near35.far[180]).toBeGreaterThan(0);
  });

  it('지형 자료가 닿은 거리: Raster 가장자리에서 끊긴다', () => {
    const wide: HorizonParams = { ...P, dMax: 60000 };
    const r2 = computeHorizon(raster, ORIGIN, wide);
    expect(r2.reach[0]).toBeGreaterThan(HALF - 400);
    expect(r2.reach[0]).toBeLessThanOrEqual(HALF + 1);
    expect(r2.reach[90]).toBeGreaterThan(HALF - 400);
    expect(r2.reach[90]).toBeLessThanOrEqual(HALF + 1);
    // 닿는 곳까지 충분하면 dMax다
    expect(res.reach[0]).toBe(P.dMax);
  });

  it('높이는 같은 섬을 가까이 두면 커지고(거리 반비례에 가깝게), 기준 반지름에 비례한다', () => {
    const a = computeHorizon(synth([blob(90, 25000, 300, 1500)]), ORIGIN, P);
    const b = computeHorizon(synth([blob(90, 15000, 300, 1500)]), ORIGIN, P);
    expect(b.far[90] + b.near[90]).toBeGreaterThan(a.far[90] + a.near[90] * 1.5);
    const half = computeHorizon(synth([blob(90, 25000, 300, 1500)]), ORIGIN, { ...P, ring: P.ring / 2 });
    expect(half.far[90]).toBeCloseTo(a.far[90] / 2, 1);
  });
});

describe('checkParams', () => {
  it('기본값은 통과하고, 잘못된 값은 이유를 돌려준다', () => {
    expect(checkParams(DEFAULT_PARAMS)).toBeNull();
    expect(checkParams({ ...DEFAULT_PARAMS, stepDeg: 0.7 })).toMatch(/360/);
    expect(checkParams({ ...DEFAULT_PARAMS, subRays: 0 })).toMatch(/광선/);
    expect(checkParams({ ...DEFAULT_PARAMS, dStep: 1 })).toMatch(/간격/);
    expect(checkParams({ ...DEFAULT_PARAMS, dMax: 7000 })).toMatch(/모서리/);
    expect(checkParams({ ...DEFAULT_PARAMS, split: 5000 })).toMatch(/split/);
    expect(checkParams({ ...DEFAULT_PARAMS, refraction: 1 })).toMatch(/굴절/);
    expect(() => computeHorizon(raster, ORIGIN, { ...DEFAULT_PARAMS, stepDeg: 0.7 })).toThrow();
  });
});

describe('buildHorizonFile · stringifyHorizon', () => {
  const fake: HorizonResult = {
    step: 90,
    count: 4,
    near: Float32Array.from([0, 12.34, 0.2, 0.31]),
    far: Float32Array.from([5.55, 0, 0, 1]),
    nearDist: new Float32Array(4),
    farDist: new Float32Array(4),
    nearElev: new Float32Array(4),
    farElev: new Float32Array(4),
    reach: new Float32Array(4),
  };
  it('낮은 능선은 0으로, 값은 0.1 단위로 줄이고, 먼 층이 앞에 온다', () => {
    const f = buildHorizonFile(fake, { ...DEFAULT_PARAMS, minHeight: 0.3 }, '시험용 설명');
    expect(f.layers.map((l) => l.name)).toEqual(['먼 섬', '가까운 섬']);
    expect(f.layers[0].h).toEqual([5.6, 0, 0, 1]);
    expect(f.layers[1].h).toEqual([0, 12.3, 0, 0.3]);
    // 기본값(1.5)에서는 1.5보다 낮은 능선이 0이 된다
    const g = buildHorizonFile(fake, DEFAULT_PARAMS, '시험용 설명');
    expect(g.layers[0].h).toEqual([5.6, 0, 0, 0]);
    expect(g.layers[1].h).toEqual([0, 12.3, 0, 0]);
    expect(f.ring).toBe(DEFAULT_PARAMS.ring);
    expect(f.step).toBe(90);
  });
  it('글로 쓴 것을 다시 읽으면 같고, 형식 검사를 통과한다', () => {
    const f = buildHorizonFile(res, P, '시험용 설명');
    const back = JSON.parse(stringifyHorizon(f));
    expect(back).toEqual(f);
    expect(validateHorizon(back)).toEqual([]);
  });
  it('간격이 360을 나누지 못하거나 10도를 넘으면 형식 검사가 거절한다', () => {
    const f = buildHorizonFile(fake, DEFAULT_PARAMS, '시험용 설명');
    expect(validateHorizon(f).join(' ')).toMatch(/step/);
  });
  it('실제 계산 결과도 형식 검사를 통과하고 위도·경도 같은 항목이 없다', () => {
    const f = buildHorizonFile(res, P, '코페르니쿠스 시험');
    expect(validateHorizon(f)).toEqual([]);
    const text = stringifyHorizon(f);
    expect(text).not.toMatch(/"lat"|"lon"|latitude|longitude/i);
    expect(f.layers[0].h).toHaveLength(360);
  });
});

describe('clusters', () => {
  const mk = (h: number[]): HorizonResult => ({
    step: 10,
    count: h.length,
    near: Float32Array.from(h),
    far: new Float32Array(h.length),
    nearDist: Float32Array.from(h.map(() => 12000)),
    farDist: new Float32Array(h.length),
    nearElev: Float32Array.from(h.map(() => 100)),
    farElev: new Float32Array(h.length),
    reach: new Float32Array(h.length),
  });
  it('북을 가로지르는 능선은 하나로 센다', () => {
    const h = new Array(36).fill(0);
    h[35] = 2;
    h[0] = 5;
    h[1] = 3;
    const c = clusters(mk(h), 1).filter((x) => x.layer === 'near');
    expect(c).toHaveLength(1);
    expect(c[0].from).toBe(350);
    expect(c[0].to).toBe(10);
    expect(c[0].peakBearing).toBe(0);
    expect(c[0].peakHeight).toBe(5);
    expect(c[0].peakDistKm).toBe(12);
  });
  it('떨어진 능선은 따로 센다', () => {
    const h = new Array(36).fill(0);
    h[5] = 2;
    h[6] = 2;
    h[20] = 4;
    const c = clusters(mk(h), 1).filter((x) => x.layer === 'near');
    expect(c.map((x) => [x.from, x.to])).toEqual([
      [50, 60],
      [200, 200],
    ]);
  });
  it('한 바퀴가 모두 능선이어도 멈추지 않는다', () => {
    const c = clusters(mk(new Array(8).fill(3)), 1).filter((x) => x.layer === 'near');
    expect(c).toHaveLength(1);
  });
});
