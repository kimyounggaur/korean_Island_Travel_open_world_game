import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GeoTiffError, openGeoTiff, type GeoTiff } from './geotiff';
import { makeTestTiff, type TestTiffSpec } from './testing/geotiff-writer';

// 고정 시험 파일은 파이썬(make_geotiff_fixtures.py)이 따로 만든 것이라, 읽는 코드와 쓰는 코드가 서로 다른 손에서 나왔다.
// 만들 때 Pillow·OpenCV·tifffile 중 둘 이상이 같은 값으로 읽는 것까지 확인했다. 위치 값은 한국과 상관없는 가상의 값이다.
const dir = fileURLToPath(new URL('./fixtures/', import.meta.url));
const load = (name: string): GeoTiff => openGeoTiff(new Uint8Array(readFileSync(dir + name)));

// 시험 파일에 들어 있는 값의 식(파이썬 쪽 expected()와 같다). 2진 분수라서 float32로 정확히 나타난다.
const F32 = (i: number, j: number): number => (3 * i - 5 * j) / 8 + ((i ^ j) & 7) / 16;
const I16 = (i: number, j: number): number => ((i + j) % 29 === 0 ? NaN : ((37 * i + 91 * j) % 2001) - 1000);
const F64 = (i: number, j: number): number => i / 4 + j / 8;
const U16 = (i: number, j: number): number => (937 * i + 61 * j) % 65536;

type Fn = (i: number, j: number) => number;

/** 읽은 창을 식과 맞춰 보고, 어긋난 곳을 앞에서 몇 개만 적어 돌려준다(없으면 빈 목록). NaN은 NaN끼리 같다. */
function diff(got: Float32Array, f: Fn, x0: number, y0: number, w: number, h: number, w0: number, h0: number): string[] {
  const bad: string[] = [];
  if (got.length !== w * h) return [`길이 ${got.length} ≠ ${w * h}`];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = x0 + x;
      const j = y0 + y;
      const inside = i >= 0 && j >= 0 && i < w0 && j < h0;
      const want = inside ? Math.fround(f(i, j)) : NaN;
      if (!Object.is(got[y * w + x], want) && bad.length < 5) bad.push(`(${i},${j}) 읽은 값 ${got[y * w + x]} ≠ ${want}`);
    }
  }
  return bad;
}

describe('GeoTIFF 읽기 — 파이썬이 만든 고정 파일', () => {
  it('실수 32비트, 조각 32×32, Deflate+예측기 3, 리틀 엔디언, PixelIsPoint: 정보와 값이 맞다', () => {
    const t = load('f32-tiled-deflate-pred3-le.tif');
    const i = t.info;
    expect([i.width, i.height, i.bitsPerSample, i.sampleFormat]).toEqual([100, 70, 32, 3]);
    expect([i.compression, i.predictor, i.layout, i.chunkWidth, i.chunkHeight, i.chunkCount]).toEqual([8, 3, 'tile', 32, 32, 12]);
    expect([i.littleEndian, i.bigTiff, i.pages, i.nodata]).toEqual([true, false, 1, null]);
    expect(i.geo).toEqual({ model: 'geographic', epsg: 4326, pixelIsPoint: true, x0: 20.5, y0: 10.25, dx: 0.01, dy: -0.01 });
    expect(diff(t.readWindow(0, 0, 100, 70), F32, 0, 0, 100, 70, 100, 70)).toEqual([]);
  });

  it('조각 경계를 가로지르는 작은 창도 같은 값이다', () => {
    const t = load('f32-tiled-deflate-pred3-le.tif');
    for (const [x, y, w, h] of [
      [30, 30, 40, 25],
      [31, 31, 2, 2],
      [64, 0, 36, 70],
      [0, 63, 100, 7],
    ]) {
      expect(diff(t.readWindow(x, y, w, h), F32, x, y, w, h, 100, 70)).toEqual([]);
    }
  });

  it('파일 밖은 NaN이고, 조각의 덧붙인 칸(7777.5)은 새어 나오지 않는다', () => {
    const t = load('f32-tiled-deflate-pred3-le.tif');
    const a = t.readWindow(95, 65, 10, 10);
    expect(diff(a, F32, 95, 65, 10, 10, 100, 70)).toEqual([]);
    expect(a.includes(7777.5)).toBe(false);
    const b = t.readWindow(-3, -2, 8, 7);
    expect(diff(b, F32, -3, -2, 8, 7, 100, 70)).toEqual([]);
    expect(Array.from(t.readWindow(500, 500, 4, 4)).every(Number.isNaN)).toBe(true);
    expect(Array.from(t.readWindow(-20, 0, 10, 10)).every(Number.isNaN)).toBe(true);
    expect(t.readWindow(10, 10, 0, 5).length).toBe(0);
  });

  it('범위가 정수가 아니거나 음수 크기이면 거절한다', () => {
    const t = load('f32-tiled-deflate-pred3-le.tif');
    expect(() => t.readWindow(0.5, 0, 4, 4)).toThrow(GeoTiffError);
    expect(() => t.readWindow(0, 0, -1, 4)).toThrow(GeoTiffError);
  });

  it('정수 16비트, 빅 엔디언, 16줄 묶음, Deflate+예측기 2, 값 없음 −32768, PixelIsArea', () => {
    const t = load('i16-strips-deflate-pred2-be.tif');
    const i = t.info;
    expect([i.width, i.height, i.bitsPerSample, i.sampleFormat]).toEqual([90, 50, 16, 2]);
    expect([i.compression, i.predictor, i.layout, i.chunkHeight, i.chunkCount]).toEqual([8, 2, 'strip', 16, 4]);
    expect([i.littleEndian, i.bigTiff, i.nodata]).toEqual([false, false, -32768]);
    // PixelIsArea: 기준점은 0번 칸의 모서리이므로 가운데는 반 칸 안쪽(동쪽·남쪽)이다
    expect(i.geo).toEqual({ model: 'projected', epsg: 3857, pixelIsPoint: false, x0: 100.25, y0: 49.75, dx: 0.5, dy: -0.5 });
    const all = t.readWindow(0, 0, 90, 50);
    expect(diff(all, I16, 0, 0, 90, 50, 90, 50)).toEqual([]);
    let nan = 0;
    for (let y = 0; y < 50; y++) for (let x = 0; x < 90; x++) if ((x + y) % 29 === 0) nan++;
    expect(Array.from(all).filter(Number.isNaN).length).toBe(nan);
    expect(nan).toBeGreaterThan(100);
  });

  it('줄 묶음 경계와, 줄이 모자란 마지막 묶음(48~49줄)도 맞다', () => {
    const t = load('i16-strips-deflate-pred2-be.tif');
    for (const [x, y, w, h] of [
      [0, 44, 90, 6],
      [10, 15, 30, 3],
      [89, 49, 1, 1],
      [80, 40, 20, 20],
    ]) {
      expect(diff(t.readWindow(x, y, w, h), I16, x, y, w, h, 90, 50)).toEqual([]);
    }
  });

  it('BigTIFF, 실수 64비트, 압축 없음, ModelTransformation 위치 맞춤', () => {
    const t = load('f64-bigtiff-strips-le.tif');
    const i = t.info;
    expect([i.width, i.height, i.bitsPerSample, i.sampleFormat, i.compression, i.predictor]).toEqual([33, 21, 64, 3, 1, 1]);
    expect([i.bigTiff, i.littleEndian, i.layout, i.chunkHeight, i.chunkCount]).toEqual([true, true, 'strip', 8, 3]);
    expect(i.geo).toEqual({ model: 'projected', epsg: 3857, pixelIsPoint: false, x0: 300.125, y0: 399.875, dx: 0.25, dy: -0.25 });
    expect(diff(t.readWindow(0, 0, 33, 21), F64, 0, 0, 33, 21, 33, 21)).toEqual([]);
    expect(diff(t.readWindow(5, 6, 20, 14), F64, 5, 6, 20, 14, 33, 21)).toEqual([]);
  });

  it('정수 16비트(부호 없음), 조각 16×16, 예측기 2, 위치 맞춤 없음 → geo는 null', () => {
    const t = load('u16-tiled-deflate-pred2-le.tif');
    const i = t.info;
    expect([i.width, i.height, i.bitsPerSample, i.sampleFormat, i.predictor, i.chunkCount]).toEqual([70, 40, 16, 1, 2, 15]);
    expect(i.geo).toBeNull();
    expect(diff(t.readWindow(0, 0, 70, 40), U16, 0, 0, 70, 40, 70, 40)).toEqual([]);
    // 32768을 넘는 값(부호 없음)과, 앞 칸보다 작아지는 되감김(예측기 2의 차이가 음수)이 둘 다 들어 있다
    const all = Array.from(t.readWindow(0, 0, 70, 40));
    expect(Math.max(...all)).toBeGreaterThan(65000);
    expect(Math.min(...all)).toBeLessThan(1000);
    expect(all.filter((v) => v > 32768).length).toBeGreaterThan(500);
  });
});

describe('GeoTIFF 읽기 — 시험용 쓰기 도구로 만든 여러 조건', () => {
  const W = 37;
  const H = 29;
  // 2진 분수(1/8 단위)라서 float32와 int16 모두 정확하다
  const f32vals = Array.from({ length: W * H }, (_, k) => ((k * 37) % 1601) / 8 - 100);
  const i16vals = Array.from({ length: W * H }, (_, k) => ((k * 7919) % 6001) - 3000);

  const cases: { name: string; spec: Omit<TestTiffSpec, 'width' | 'height' | 'values'> }[] = [];
  for (const type of ['f32', 'i16'] as const) {
    for (const bigEndian of [false, true]) {
      for (const deflate of [false, true]) {
        for (const predictor of [false, true]) {
          for (const tile of [undefined, 16]) {
            cases.push({
              name: `${type} ${bigEndian ? '빅' : '리틀'}엔디언 ${deflate ? 'Deflate' : '압축없음'} ${predictor ? '예측기' : '예측기없음'} ${tile ? '조각16' : '줄묶음'}`,
              spec: { type, bigEndian, deflate, predictor, tile, rows: 10 },
            });
          }
        }
      }
    }
  }

  it.each(cases)('$name: 전체와 어긋난 창이 모두 맞다', ({ spec }) => {
    const values = spec.type === 'i16' ? i16vals : f32vals;
    const t = openGeoTiff(makeTestTiff({ width: W, height: H, values, ...spec }));
    const f: Fn = (i, j) => values[j * W + i];
    expect(diff(t.readWindow(0, 0, W, H), f, 0, 0, W, H, W, H)).toEqual([]);
    for (const [x, y, w, h] of [
      [5, 7, 20, 13],
      [15, 9, 3, 12],
      [-4, -4, 12, 12],
      [30, 25, 12, 10],
    ]) {
      expect(diff(t.readWindow(x, y, w, h), f, x, y, w, h, W, H)).toEqual([]);
    }
  });

  it('압축 없음 + 예측기: 원본 바이트를 건드리지 않아서 두 번 읽어도 같다', () => {
    const bytes = makeTestTiff({ width: W, height: H, values: i16vals, type: 'i16', predictor: true, rows: 10 });
    const before = bytes.slice();
    const t = openGeoTiff(bytes);
    const a = t.readWindow(0, 0, W, H);
    const b = t.readWindow(0, 0, W, H);
    expect(Array.from(b)).toEqual(Array.from(a));
    expect(bytes).toEqual(before);
    expect(diff(a, (i, j) => i16vals[j * W + i], 0, 0, W, H, W, H)).toEqual([]);
  });

  it('PixelIsPoint와 PixelIsArea: 기준점이 달라도 0번 칸 가운데는 같은 곳이다', () => {
    const geo = { x0: 10.05, y0: 20.95, dx: 0.1, dy: -0.1 };
    const point = openGeoTiff(makeTestTiff({ width: 4, height: 4, values: new Float32Array(16), geo: { ...geo, pixelIsPoint: true } }));
    const area = openGeoTiff(makeTestTiff({ width: 4, height: 4, values: new Float32Array(16), geo: { ...geo, pixelIsPoint: false } }));
    expect(point.info.geo?.x0).toBeCloseTo(10.05, 12);
    expect(point.info.geo?.y0).toBeCloseTo(20.95, 12);
    expect(area.info.geo?.x0).toBeCloseTo(10.05, 12);
    expect(area.info.geo?.y0).toBeCloseTo(20.95, 12);
    expect(point.info.geo?.pixelIsPoint).toBe(true);
    expect(area.info.geo?.pixelIsPoint).toBe(false);
  });

  it('값 없음(nodata) 표시가 있으면 그 칸은 NaN이다', () => {
    const vals = new Float32Array(W * H).fill(5);
    vals[10] = -9999;
    vals[W * 3 + 4] = -9999;
    const t = openGeoTiff(makeTestTiff({ width: W, height: H, values: vals, nodata: '-9999' }));
    expect(t.info.nodata).toBe(-9999);
    const a = t.readWindow(0, 0, W, H);
    expect(Array.from(a).filter(Number.isNaN).length).toBe(2);
    expect(Number.isNaN(a[10])).toBe(true);
    expect(a[11]).toBe(5);
  });

  it('비어 있는 조각(크기 0): nodata가 없으면 0, 있으면 NaN', () => {
    const vals = new Float32Array(W * H).fill(3);
    const plain = openGeoTiff(makeTestTiff({ width: W, height: H, values: vals, tile: 16, sparse: [1] }));
    const a = plain.readWindow(0, 0, W, H);
    expect(a[0]).toBe(3);
    expect(a[20]).toBe(0); // 조각 1: x 16~31, y 0~15
    expect(a[W * 20 + 20]).toBe(3);
    const withNodata = openGeoTiff(makeTestTiff({ width: W, height: H, values: vals, tile: 16, sparse: [1], nodata: '-9999' }));
    const b = withNodata.readWindow(0, 0, W, H);
    expect(Number.isNaN(b[20])).toBe(true);
    expect(b[0]).toBe(3);
  });
});

describe('GeoTIFF 읽기 — 망가진 파일과 지원하지 않는 조건은 쉬운 말로 거절한다', () => {
  const good = (extra: Partial<TestTiffSpec> = {}): Uint8Array => makeTestTiff({ width: 20, height: 20, values: new Float32Array(400).fill(1), rows: 10, ...extra });

  it('너무 짧거나 TIFF가 아니다', () => {
    expect(() => openGeoTiff(new Uint8Array([1, 2, 3]))).toThrow(/너무 짧/);
    expect(() => openGeoTiff(new Uint8Array(32).fill(7))).toThrow(/TIFF 파일이 아닙니다/);
    expect(() => openGeoTiff(new Uint8Array(32).fill(7))).toThrow(GeoTiffError);
  });

  it('쪽(IFD) 목록이 파일 밖을 가리키면 끊긴 파일로 본다', () => {
    const bytes = good();
    expect(() => openGeoTiff(bytes.slice(0, 40))).toThrow(GeoTiffError);
  });

  it('LZW 같은 다른 압축은 이름을 알려 주며 거절한다', () => {
    expect(() => openGeoTiff(good({ compressionTag: 5 }))).toThrow(/압축.*Deflate/);
  });

  it('밴드가 여럿인 파일은 거절한다', () => {
    expect(() => openGeoTiff(good({ samplesPerPixel: 3 }))).toThrow(/밴드/);
  });

  it('조각 자료가 파일 끝에서 잘렸으면 읽을 때 알려 준다', () => {
    const t = openGeoTiff(good({ chopTail: 30 }));
    expect(() => t.readWindow(0, 0, 20, 20)).toThrow(/잘렸/);
  });

  it('압축 자료가 망가졌으면 읽을 때 알려 준다', () => {
    const bytes = good({ deflate: true });
    // 조각 자료는 파일 맨 뒤쪽에 있다. 마지막 20바이트를 덮어쓴다
    bytes.fill(0xff, bytes.length - 20);
    const t = openGeoTiff(bytes);
    expect(() => t.readWindow(0, 0, 20, 20)).toThrow(/압축을 풀지/);
  });
});
