import { describe, expect, it } from 'vitest';
import { circleForTest } from './testing/shapes';
import { crc32, encodePng, renderPreview } from './png';
import { decodePngRgba } from './testing/png-decode';
import type { Grid } from './terrain-grid';

function gridFrom(size: number, n: number, f: (x: number, z: number) => number): Grid {
  const step = size / (n - 1);
  const z = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) z[j * n + i] = f(-size / 2 + i * step, -size / 2 + j * step);
  return { n, size, step, z };
}

const pixel = (img: { width: number; rgba: Uint8Array }, x: number, y: number): number[] => Array.from(img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

describe('PNG 묶기', () => {
  it('CRC32의 표준 확인값(“123456789” → 0xCBF43926)이 맞다', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('인코딩했다가 다시 읽으면 화소가 그대로이고 모든 조각의 CRC가 맞다', () => {
    const w = 7;
    const h = 5;
    const rgba = new Uint8Array(w * h * 4);
    for (let k = 0; k < rgba.length; k++) rgba[k] = (k * 37 + 11) % 256;
    const png = encodePng(w, h, rgba);
    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const back = decodePngRgba(png);
    expect([back.width, back.height]).toEqual([w, h]);
    expect(Array.from(back.rgba)).toEqual(Array.from(rgba));
  });

  it('조각 하나를 망가뜨리면 읽을 때 CRC 오류가 난다', () => {
    const png = encodePng(3, 3, new Uint8Array(36).fill(200));
    png[png.length - 20] ^= 0xff;
    expect(() => decodePngRgba(png)).toThrow();
  });

  it('크기와 화소 수가 맞지 않으면 거절한다', () => {
    expect(() => encodePng(3, 3, new Uint8Array(10))).toThrow(/맞지 않습니다/);
    expect(() => encodePng(0, 3, new Uint8Array(0))).toThrow();
  });
});

describe('renderPreview — 미리보기 그림', () => {
  it('섬이 오른쪽(동쪽)·위쪽(북쪽)에 있으면 그림에서도 오른쪽·위쪽에 땅 색이 나온다', () => {
    // 동북쪽 사분면(x > 0, z < 0)만 땅(30 m)
    const g = gridFrom(1000, 101, (x, z) => (x > 100 && z < -100 ? 30 : -5));
    const img = renderPreview(g, [], { level: 0.5 });
    expect([img.width, img.height]).toEqual([202, 202]); // 점이 600개 미만이면 2배
    const ne = pixel(img, 160, 40); // 오른쪽 위
    const sw = pixel(img, 40, 160); // 왼쪽 아래
    const nw = pixel(img, 40, 40);
    const se = pixel(img, 160, 160);
    expect(ne[1]).toBeGreaterThan(ne[2]); // 땅: 초록·노랑 계열(파랑이 가장 작다)
    for (const sea of [sw, nw, se]) expect(sea[2]).toBeGreaterThan(sea[0]); // 바다: 파랑 계열
    expect(ne[3]).toBe(255);
  });

  it('바다는 깊을수록 진하고, 값 없는(NaN) 칸은 회색이다', () => {
    const g = gridFrom(1000, 101, (x) => (x < -200 ? -60 : -2));
    for (let j = 0; j < 101; j++) for (let i = 80; i < 101; i++) g.z[j * 101 + i] = NaN;
    const img = renderPreview(g, [], { level: 0.5, gridLineM: 100000 });
    const deep = pixel(img, 20, 100);
    const shallow = pixel(img, 120, 100);
    expect(deep[2]).toBeLessThan(shallow[2]);
    const gray = pixel(img, 190, 100);
    expect(Math.abs(gray[0] - gray[1])).toBe(0);
    expect(Math.abs(gray[1] - gray[2])).toBe(0);
  });

  it('섬 윤곽(빨강)·점(노랑)·번호(흰색)와 축척 막대를 그린다', () => {
    const g = gridFrom(2000, 201, (x, z) => (Math.hypot(x, z) < 600 ? 20 : -5));
    const ring = circleForTest(600, 40);
    const img = renderPreview(g, [{ id: 'c1', points: ring, centroid: { x: 0, z: 0 } }], { level: 0.5, scale: 2 });
    expect(img.width).toBe(402);
    let red = 0;
    let yellow = 0;
    let white = 0;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const [r, gg, b] = pixel(img, x, y);
        if (r === 235 && gg === 30 && b === 30) red++;
        if (r === 255 && gg === 225 && b === 0) yellow++;
        if (r === 255 && gg === 255 && b === 255 && Math.abs(x - 201) < 12 && Math.abs(y - 201) < 12) white++;
      }
    }
    expect(red).toBeGreaterThan(300);
    expect(yellow).toBeGreaterThanOrEqual(40);
    expect(white).toBeGreaterThan(5); // 가운데의 번호 "1"
    // 축척 막대: 왼쪽 아래에 흰색과 검정이 나란히 놓인다
    const barRow = img.height - Math.round(img.width * 0.04);
    const bar = Array.from({ length: 190 }, (_, k) => pixel(img, Math.round(img.width * 0.03) + k, barRow));
    expect(bar.some((p) => p[0] === 255 && p[1] === 255 && p[2] === 255)).toBe(true);
    expect(bar.some((p) => p[0] === 40 && p[1] === 40 && p[2] === 40)).toBe(true);
  });

  it('1,001 × 1,001 격자도 그리고 PNG로 묶는다(1화소당 1점)', () => {
    const g = gridFrom(10000, 1001, (x, z) => 40 * Math.exp(-(x * x + z * z) / 1_500_000) - 3);
    const img = renderPreview(g, [], { level: 0.5 });
    expect(img.width).toBe(1001);
    const back = decodePngRgba(encodePng(img.width, img.height, img.rgba));
    expect(back.width).toBe(1001);
    expect(Array.from(back.rgba.subarray(0, 4000))).toEqual(Array.from(img.rgba.subarray(0, 4000)));
  }, 30000);
});
