import { describe, expect, it } from 'vitest';
import { Heightfield, decodeU16, encodeU16, type HeightfieldMeta } from './heightfield';

function makeMeta(n: number, size: number): HeightfieldMeta {
  return { format: 'iiv-heightfield', version: 1, name: 't', n, size, realSize: size * 4, scale: 0.25, hmin: -40, hmax: 210, builtAt: '', source: '' };
}

describe('16비트 저장', () => {
  it('되읽은 높이의 오차는 한 칸(약 3.8 mm) 이하', () => {
    const h = Float32Array.from([-40, -9.2, -2, 0, 2.2, 46.3, 210]);
    const back = decodeU16(encodeU16(h, -40, 210), -40, 210);
    for (let i = 0; i < h.length; i++) expect(Math.abs(back[i] - h[i])).toBeLessThanOrEqual(250 / 65535 / 2 + 1e-6);
  });
  it('범위 밖이면 멈춘다', () => {
    expect(() => encodeU16([300], -40, 210)).toThrow();
  });
});

describe('높이 조회', () => {
  const n = 17;
  const size = 160;
  const plane = (x: number, z: number) => 0.5 * x - 0.25 * z + 3;
  const data = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) data[j * n + i] = plane(-size / 2 + (i * size) / (n - 1), -size / 2 + (j * size) / (n - 1));
  const hf = new Heightfield(makeMeta(n, size), data);

  it('평면은 어디서나 정확히 나온다', () => {
    for (const [x, z] of [[0, 0], [12.3, -45.6], [-79, 79], [33.3, 3.3]]) expect(hf.heightAt(x, z)).toBeCloseTo(plane(x, z), 4);
  });
  it('권역 밖은 가장자리 값', () => {
    expect(hf.heightAt(500, 0)).toBeCloseTo(plane(80, 0), 4);
  });
  it('물 깊이', () => {
    expect(hf.depthAt(0, 0, 5)).toBeCloseTo(2, 4);
  });
  it('개수가 틀리면 멈춘다', () => {
    expect(() => new Heightfield(makeMeta(4, 10), new Float32Array(3))).toThrow();
  });
});
