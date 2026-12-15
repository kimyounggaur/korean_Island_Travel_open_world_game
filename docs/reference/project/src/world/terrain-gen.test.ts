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
