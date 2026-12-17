import { describe, expect, it } from 'vitest';
import { unproject, type LatLon } from './chart';
import { openGeoTiff } from './geotiff';
import { cropAround, gridStats, mosaic, rasterFromTiff, sampleBox, TerrainError, type Raster } from './terrain-grid';
import { makeTestTiff } from './testing/geotiff-writer';

// 시험에는 실제와 상관없는 가상의 원점만 쓴다(AGENT_RULES 10).
const O1: LatLon = { lat: 10, lon: 20 };
const O2: LatLon = { lat: 60, lon: -100 };

/** 원점 둘레의 일차식 높이: v = a·(경도 − 원점 경도) + b·(위도 − 원점 위도) + c (a·b는 도당 m) */
const linear = (o: LatLon, a: number, b: number, c: number) => (ll: LatLon) => a * (ll.lon - o.lon) + b * (ll.lat - o.lat) + c;

function linearRaster(o: LatLon, spanDeg: number, cellDeg: number, f: (ll: LatLon) => number): Raster {
  const n = Math.round((2 * spanDeg) / cellDeg) + 1;
  const data = new Float32Array(n * n);
  const lon0 = o.lon - spanDeg;
  const lat0 = o.lat + spanDeg;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[j * n + i] = f({ lon: lon0 + i * cellDeg, lat: lat0 - j * cellDeg });
  return { width: n, height: n, lon0, lat0, dLon: cellDeg, dLat: -cellDeg, data };
}

describe('sampleBox — 위도·경도 격자에서 원점 중심 m 격자로', () => {
  for (const [name, o] of [
    ['원점 (10, 20) 근처', O1],
    ['원점 (60, −100) 근처(경도 칸이 더 좁다)', O2],
  ] as const) {
    it(`${name}: 일차식 높이를 모든 점에서 정확히 되살린다`, () => {
      const f = linear(o, 1000, 2000, 30);
      const r = linearRaster(o, 0.05, 0.001, f);
      const g = sampleBox(r, o, 2000, 21);
      expect([g.n, g.size, g.step]).toEqual([21, 2000, 100]);
      let worst = 0;
      for (let j = 0; j < 21; j++) {
        for (let i = 0; i < 21; i++) {
          const ll = unproject({ x: -1000 + i * 100, z: -1000 + j * 100 }, o);
          worst = Math.max(worst, Math.abs(g.z[j * 21 + i] - f(ll)));
        }
      }
      expect(worst).toBeLessThan(2e-3);
    });
  }

  it('방향: 줄 0이 북쪽(위도가 크다), 칸 0이 서쪽(경도가 작다)', () => {
    const r = linearRaster(O1, 0.05, 0.001, linear(O1, 1000, 2000, 30));
    const g = sampleBox(r, O1, 2000, 11);
    const at = (i: number, j: number): number => g.z[j * 11 + i];
    expect(at(5, 0)).toBeGreaterThan(at(5, 10)); // 북쪽이 높다(위도 기울기 +)
    expect(at(10, 5)).toBeGreaterThan(at(0, 5)); // 동쪽이 높다(경도 기울기 +)
    expect(at(5, 5)).toBeCloseTo(30, 2); // 원점 = 격자 한가운데
  });

  it('Raster보다 큰 상자: 밖은 NaN, 안은 값이 있다', () => {
    const r = linearRaster(O1, 0.005, 0.001, linear(O1, 1000, 2000, 30)); // 위도 ±550 m쯤
    const g = sampleBox(r, O1, 2000, 21);
    const st = gridStats(g);
    expect(st.missing).toBeGreaterThan(0);
    expect(st.missing).toBeLessThan(st.count);
    expect(Number.isNaN(g.z[0])).toBe(true); // 북서쪽 모서리는 밖
    expect(Number.isNaN(g.z[10 * 21 + 10])).toBe(false); // 한가운데는 안
  });

  it('값이 없는(NaN) 칸 둘레의 점은 NaN, 먼 점은 그대로다', () => {
    const r = linearRaster(O1, 0.05, 0.001, linear(O1, 1000, 2000, 30));
    // 원점에서 동쪽으로 0.005~0.007도(550~780 m)쯤 되는 칸들을 지운다
    for (let j = 0; j < r.height; j++) for (let i = 0; i < r.width; i++) if (r.lon0 + i * r.dLon > 20.005 && r.lon0 + i * r.dLon < 20.007) r.data[j * r.width + i] = NaN;
    const g = sampleBox(r, O1, 2000, 21);
    expect(Number.isNaN(g.z[10 * 21 + 16])).toBe(true); // x = 600 m
    expect(Number.isNaN(g.z[10 * 21 + 5])).toBe(false); // x = −500 m
  });

  it('칸 가운데에 딱 맞는 점은 곁 칸이 NaN이어도 사라지지 않는다(가중치 0)', () => {
    const r = linearRaster(O1, 0.05, 0.001, linear(O1, 1000, 2000, 30));
    // 원점은 칸 가운데 (경도 20.000 = 0.05/0.001번째 칸)에 있다. 그 오른쪽·아래 이웃을 지운다
    const ci = Math.round(0.05 / 0.001);
    r.data[ci * r.width + ci + 1] = NaN;
    r.data[(ci + 1) * r.width + ci] = NaN;
    r.data[(ci + 1) * r.width + ci + 1] = NaN;
    const g = sampleBox(r, O1, 200, 3); // 점 간격 100 m: 가운데 점 = 원점
    expect(g.z[4]).toBeCloseTo(30, 2);
  });

  it('잘못된 인자는 쉬운 말로 거절한다', () => {
    const r = linearRaster(O1, 0.01, 0.001, linear(O1, 1, 1, 1));
    expect(() => sampleBox(r, O1, 0, 5)).toThrow(TerrainError);
    expect(() => sampleBox(r, O1, 1000, 1)).toThrow(/점 수/);
    expect(() => sampleBox(r, O1, 1000, 2.5)).toThrow(TerrainError);
  });
});

describe('mosaic — 이웃한 타일 잇기', () => {
  const f = linear(O1, 1000, 2000, 30);
  const full = linearRaster(O1, 0.05, 0.001, f); // 101 × 101
  const cut = (x0: number, y0: number, w: number, h: number): Raster => {
    const data = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = full.data[(y0 + y) * full.width + x0 + x];
    return { width: w, height: h, lon0: full.lon0 + x0 * full.dLon, lat0: full.lat0 + y0 * full.dLat, dLon: full.dLon, dLat: full.dLat, data };
  };

  it('좌우로 이웃한 두 조각을 이으면 원래 장과 같다', () => {
    const m = mosaic([cut(0, 0, 50, 101), cut(50, 0, 51, 101)]);
    expect([m.width, m.height]).toEqual([101, 101]);
    expect(Array.from(m.data)).toEqual(Array.from(full.data));
    expect(m.lon0).toBeCloseTo(full.lon0, 12);
  });

  it('위아래·네 조각, 순서가 뒤바뀌어도 같다(남쪽 조각이 먼저여도)', () => {
    const m = mosaic([cut(50, 50, 51, 51), cut(0, 50, 50, 51), cut(50, 0, 51, 50), cut(0, 0, 50, 50)]);
    expect([m.width, m.height]).toEqual([101, 101]);
    expect(Array.from(m.data)).toEqual(Array.from(full.data));
    expect(m.lat0).toBeCloseTo(full.lat0, 12);
  });

  it('조각 사이가 비면 그 칸은 NaN이다', () => {
    const m = mosaic([cut(0, 0, 40, 101), cut(60, 0, 41, 101)]);
    expect(m.width).toBe(101);
    expect(Number.isNaN(m.data[50])).toBe(true);
    expect(Number.isNaN(m.data[39])).toBe(false);
  });

  it('겹치는 곳은 뒤쪽 조각의 값(NaN이 아닌 것)이 이긴다', () => {
    const a = cut(0, 0, 60, 101);
    const b = cut(40, 0, 61, 101);
    a.data[0 * 60 + 50] = NaN;
    b.data[0 * 61 + 5] = 777; // 전체 칸 45
    const m = mosaic([a, b]);
    expect(m.data[45]).toBe(777);
    expect(Number.isNaN(m.data[50])).toBe(false); // 앞 조각의 NaN은 뒤 조각이 메운다
  });

  it('간격이 다르거나 칸 격자가 어긋나면 거절한다', () => {
    const a = cut(0, 0, 50, 101);
    expect(() => mosaic([a, { ...cut(50, 0, 51, 101), dLon: 0.002 }])).toThrow(/간격/);
    expect(() => mosaic([a, { ...cut(50, 0, 51, 101), lon0: full.lon0 + 50.5 * full.dLon }])).toThrow(/어긋납니다/);
    expect(() => mosaic([a, { ...cut(50, 0, 51, 101), lat0: full.lat0 - 0.5 * full.dLon }])).toThrow(TerrainError);
    expect(() => mosaic([])).toThrow(TerrainError);
    expect(mosaic([a])).toBe(a);
  });
});

describe('TIFF → Raster → 격자', () => {
  const f = linear(O1, 1000, 2000, 30);
  const SIZE = 201;
  const values = new Float32Array(SIZE * SIZE);
  // 경도 19.9 ~ 20.1, 위도 10.1(북) ~ 9.9(남), 0.001도 간격. 칸 가운데 기준(PixelIsPoint)
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) values[j * SIZE + i] = f({ lon: 19.9 + i * 0.001, lat: 10.1 - j * 0.001 });
  const spec = { width: SIZE, height: SIZE, values, tile: 64, deflate: true, predictor: true, geo: { x0: 19.9, y0: 10.1, dx: 0.001, dy: -0.001, pixelIsPoint: true } };

  it('원점 둘레 상자만 잘라 읽고, 그 값이 일차식과 맞는다', () => {
    const t = openGeoTiff(makeTestTiff(spec));
    const r = cropAround(t, O1, 1000);
    expect(r).not.toBeNull();
    if (!r) return;
    expect(r.width).toBeLessThan(60);
    expect(r.height).toBeLessThan(60);
    expect(r.dLon).toBeCloseTo(0.001, 12);
    expect(r.dLat).toBeCloseTo(-0.001, 12);
    const g = sampleBox(r, O1, 2000, 21);
    expect(gridStats(g).missing).toBe(0);
    let worst = 0;
    for (let j = 0; j < 21; j++) {
      for (let i = 0; i < 21; i++) {
        worst = Math.max(worst, Math.abs(g.z[j * 21 + i] - f(unproject({ x: -1000 + i * 100, z: -1000 + j * 100 }, O1))));
      }
    }
    expect(worst).toBeLessThan(5e-3);
  });

  it('상자가 파일과 겹치지 않으면 null이다(타일이 여러 장일 때 건너뛴다)', () => {
    const t = openGeoTiff(makeTestTiff(spec));
    expect(cropAround(t, { lat: 11, lon: 20 }, 1000)).toBeNull();
    expect(cropAround(t, { lat: 10, lon: 21 }, 1000)).toBeNull();
  });

  it('파일 가장자리에 걸친 상자는 있는 만큼만 읽는다', () => {
    const t = openGeoTiff(makeTestTiff(spec));
    const r = cropAround(t, { lat: 10.1, lon: 20 }, 1000); // 북쪽 가장자리 위
    expect(r).not.toBeNull();
    if (!r) return;
    expect(r.lat0).toBeCloseTo(10.1, 9); // 파일의 첫 줄에서 시작
    const g = sampleBox(r, { lat: 10.1, lon: 20 }, 2000, 21);
    expect(Number.isNaN(g.z[0])).toBe(true); // 파일 밖(북쪽)
    expect(Number.isNaN(g.z[20 * 21 + 10])).toBe(false);
  });

  it('위치 정보가 없거나 평면 좌표계이면 쉬운 말로 거절한다', () => {
    const none = openGeoTiff(makeTestTiff({ ...spec, geo: null }));
    expect(() => rasterFromTiff(none)).toThrow(/위치 정보/);
    const proj = openGeoTiff(makeTestTiff({ ...spec, geo: { x0: 500000, y0: 4000000, dx: 30, dy: -30, pixelIsPoint: false, projected: true } }));
    expect(() => rasterFromTiff(proj)).toThrow(/EPSG:4326/);
    expect(() => cropAround(proj, O1, 1000)).toThrow(TerrainError);
  });

  it('북쪽이 아래인 파일(칸 간격 부호가 뒤집힘)은 거절한다', () => {
    const flipped = openGeoTiff(makeTestTiff({ ...spec, geo: { x0: 19.9, y0: 9.9, dx: 0.001, dy: 0.001, pixelIsPoint: true } }));
    expect(() => rasterFromTiff(flipped)).toThrow(/북쪽이 위/);
  });
});

describe('gridStats', () => {
  it('값 없음·0 이하·범위를 센다', () => {
    const z = new Float32Array([NaN, -2, 0, 3, 10, NaN]);
    const s = gridStats({ n: 2, size: 10, step: 10, z });
    expect(s).toEqual({ count: 6, missing: 2, min: -2, max: 10, atOrBelowZero: 2 });
    expect(Number.isNaN(gridStats({ n: 2, size: 10, step: 10, z: new Float32Array(4).fill(NaN) }).min)).toBe(true);
  });
});
