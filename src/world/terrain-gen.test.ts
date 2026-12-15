import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildGrid, heightAt, signedDistance } from './terrain-gen';
import { validateOutline, type Outline, type Vec2 } from './outline';

const practice = JSON.parse(readFileSync('assets/terrain/practice-sea.outline.json', 'utf8')) as Outline;

describe('부호 있는 거리', () => {
  const sq: Vec2[] = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
  it('안쪽은 +, 바깥은 −', () => {
    expect(signedDistance(sq, 0, 0)).toBeCloseTo(10, 6);
    expect(signedDistance(sq, 15, 0)).toBeCloseTo(-5, 6);
    expect(signedDistance(sq, 13, 14)).toBeCloseTo(-5, 6);
    expect(signedDistance(sq, 9, 0)).toBeCloseTo(1, 6);
  });
  it('점 순서(시계·반시계)와 상관없다', () => {
    const rev = [...sq].reverse() as Vec2[];
    expect(signedDistance(rev, 2, 3)).toBeCloseTo(signedDistance(sq, 2, 3), 9);
  });
});

describe('연습 바다(0단계 시안과 같은 바다)', () => {
  it('윤곽 파일 형식이 맞다', () => {
    expect(validateOutline(practice)).toEqual([]);
  });
  it('모래톱 꼭대기는 −2.0 m 안팎', () => {
    expect(Math.abs(heightAt(practice, 0, 0) + 2.0)).toBeLessThan(0.15);
  });
  it('모래톱 긴 축 0.9 지점은 −2.0 − 2.4×0.81', () => {
    expect(Math.abs(heightAt(practice, 1800 * 0.9, 0) - (-2.0 - 2.4 * 0.81))).toBeLessThan(0.15);
  });
  it('섬 가운데는 산, 먼 바다는 −9.2 m 안팎', () => {
    const top = heightAt(practice, 400, -1800);
    expect(top).toBeGreaterThan(30);
    expect(top).toBeLessThan(48);
    const far = heightAt(practice, -3000, 3000);
    expect(far).toBeGreaterThan(-10.5);
    expect(far).toBeLessThan(-7.9);
  });
  it('해안선 근처는 해변 높이 2.2 m 안팎이고 끊기지 않는다', () => {
    const coastX = 400 + 700; // 섬 동쪽 끝
    const inside = heightAt(practice, coastX - 1, -1800);
    const outside = heightAt(practice, coastX + 1, -1800);
    expect(Math.abs(inside - 2.2)).toBeLessThan(0.3);
    expect(Math.abs(inside - outside)).toBeLessThan(0.3);
  });
  it('격자의 꼭짓점은 같은 자리의 높이와 같다(1/4 축척)', () => {
    const n = 33;
    const g = buildGrid(practice, n, 0.25);
    const L = practice.size * 0.25;
    for (const [i, j] of [[0, 0], [16, 16], [32, 5], [7, 31]]) {
      const xg = -L / 2 + (i * L) / (n - 1);
      const zg = -L / 2 + (j * L) / (n - 1);
      expect(g[j * n + i]).toBeCloseTo(heightAt(practice, xg / 0.25, zg / 0.25), 4);
    }
  });
});

describe('형식 검사', () => {
  it('틀린 곳을 알려 준다', () => {
    const bad = { ...practice, size: 10, sandbars: [{ ...practice.sandbars[0], crest: -5 }] };
    const errs = validateOutline(bad);
    expect(errs.some((e) => e.includes('size'))).toBe(true);
    expect(errs.some((e) => e.includes('꼭대기'))).toBe(true);
  });
});

describe('안쪽 평지와 모래톱 가장자리 울퉁불퉁함(선택 항목)', () => {
  const base: Outline = {
    format: 'iiv-outline',
    version: 1,
    name: 't',
    size: 6000,
    seabed: { depth: -9.2, noise: 0, noiseScale: 1000 },
    islands: [{ id: 'a', name: 'a', outline: [[-1500, -500], [1500, -500], [1500, 500], [-1500, 500]], beachTop: 2.6, beachWidth: 420, coastRise: 60, roughness: 0, peaks: [] }],
    sandbars: [{ id: 'b', name: 'b', cx: 0, cz: 2000, rx: 1000, rz: 500, rotDeg: 0, crest: -2, edge: -4.4, outer: -9.4, falloff: 0.7, noise: 0 }],
  };
  it('안쪽 평지가 없으면 봉우리 없는 곳은 해변 높이 그대로(기본값은 예전과 같다)', () => {
    expect(heightAt(base, 0, 0)).toBeCloseTo(2.6, 6);
  });
  it('안쪽 평지를 주면 해안에서 멀수록 높아지되 해안선에서는 해변 높이다', () => {
    const o: Outline = { ...base, islands: [{ ...base.islands[0], inland: 4 }] };
    expect(heightAt(o, 0, 0)).toBeGreaterThan(2.6 + 3.5);
    expect(heightAt(o, 0, 0)).toBeLessThan(2.6 + 4.8);
    expect(Math.abs(heightAt(o, 0, 499) - 2.6)).toBeLessThan(0.3);
    expect(validateOutline(o)).toEqual([]);
    expect(validateOutline({ ...o, islands: [{ ...o.islands[0], inland: 99 }] }).some((e) => e.includes('inland'))).toBe(true);
  });
  it('가장자리 울퉁불퉁함은 꼭대기 가운데를 바꾸지 않고, 가장자리 모양만 바꾼다', () => {
    const o: Outline = { ...base, sandbars: [{ ...base.sandbars[0], edgeNoise: 0.15 }] };
    expect(heightAt(o, 0, 2000)).toBeCloseTo(heightAt(base, 0, 2000), 6);
    let diff = 0;
    for (let a = 0; a < 360; a += 20) diff = Math.max(diff, Math.abs(heightAt(o, 1000 * Math.cos((a * Math.PI) / 180), 2000 + 500 * Math.sin((a * Math.PI) / 180)) - heightAt(base, 1000 * Math.cos((a * Math.PI) / 180), 2000 + 500 * Math.sin((a * Math.PI) / 180))));
    expect(diff).toBeGreaterThan(0.2);
    expect(validateOutline({ ...o, sandbars: [{ ...o.sandbars[0], edgeNoise: 0.9 }] }).some((e) => e.includes('edgeNoise'))).toBe(true);
  });
});
