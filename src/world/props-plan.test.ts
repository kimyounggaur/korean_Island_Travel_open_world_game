import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeU16, Heightfield, type HeightfieldMeta } from './heightfield';
import type { Places } from './places';
import { toGamePlaces } from './places';
import { DECK_Y, planPier, planTrees, POSTS_PER_SIDE, TREE_MAX } from './props-plan';

/** 가운데가 솟은 둥근 섬(반지름 300 m, 꼭대기 30 m). 바깥은 −9 m 바다. */
const cone = (x: number, z: number) => {
  const r = Math.hypot(x, z);
  return r > 300 ? -9 : 30 * (1 - r / 300) + 0;
};

describe('나무 심을 자리 계산', () => {
  it('높이 6~40 m, 경사가 완만한 곳에만, 400그루를 넘지 않는다', () => {
    const t = planTrees(cone, { size: 1000, scale: 0.25, max: 999 });
    expect(t.length).toBeGreaterThan(20);
    expect(t.length).toBeLessThanOrEqual(TREE_MAX);
    for (const s of t) {
      const h = cone(s.x, s.z);
      expect(h).toBeGreaterThanOrEqual(6);
      expect(h).toBeLessThanOrEqual(40);
      expect(s.y).toBeCloseTo(h - 0.3, 9);
      expect(s.sx).toBeGreaterThanOrEqual(0.8);
      expect(s.sx).toBeLessThanOrEqual(1.4);
      expect(s.shade).toBeGreaterThanOrEqual(0);
      expect(s.shade).toBeLessThanOrEqual(1);
    }
  });
  it('같은 시드면 같은 자리, 다른 시드면 다른 자리', () => {
    const a = planTrees(cone, { size: 1000, scale: 0.25 });
    const b = planTrees(cone, { size: 1000, scale: 0.25 });
    const c = planTrees(cone, { size: 1000, scale: 0.25, seed: 8 });
    expect(b).toEqual(a);
    expect(c).not.toEqual(a);
  });
  it('가파른 곳은 거른다(경사 한도를 낮추면 그루가 줄거나 같다)', () => {
    const loose = planTrees(cone, { size: 1000, scale: 0.25, maxSlope: 4.5 });
    const tight = planTrees(cone, { size: 1000, scale: 0.25, maxSlope: 0.5 });
    expect(tight.length).toBeLessThanOrEqual(loose.length);
  });
  it('평평한 바다만 있으면 한 그루도 없다', () => {
    expect(planTrees(() => -9, { size: 1000, scale: 0.25 })).toEqual([]);
  });
});

describe('대이작도 권역에 심는 나무(실제로 만든 높이 지형)', () => {
  const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as HeightfieldMeta;
  const raw = readFileSync('public/terrain/ijak.u16');
  const u16 = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const hf = new Heightfield(meta, decodeU16(u16, meta.hmin, meta.hmax));
  const hAt = (x: number, z: number) => hf.heightAt(x, z);

  it('150~400그루, 모두 마른 땅(6 m 이상) 위', () => {
    const t = planTrees(hAt, { size: hf.size, scale: meta.scale });
    expect(t.length).toBeGreaterThanOrEqual(150);
    expect(t.length).toBeLessThanOrEqual(400);
    for (const s of t) expect(hAt(s.x, s.z)).toBeGreaterThanOrEqual(6);
  });

  it('섬 세 곳 모두에 나무가 있다', () => {
    const places = JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8')) as Places;
    const g = toGamePlaces(places, meta.scale);
    const t = planTrees(hAt, { size: hf.size, scale: meta.scale });
    const near = (name: string, r: number) => {
      const l = g.labels.find((q) => q.name === name)!;
      return t.filter((s) => Math.hypot(s.x - l.x, s.z - l.z) < r).length;
    };
    expect(near('대이작도', 450)).toBeGreaterThan(10);
    expect(near('소이작도', 350)).toBeGreaterThan(5);
    expect(near('승봉도', 350)).toBeGreaterThan(5);
  });
});

describe('선착장 계산', () => {
  it('동쪽으로 뻗는 선착장: 널판 가운데와 길이, 회전, 기둥 24개', () => {
    const p = planPier({ id: 'e', name: '동', x: 100, z: 50, len: 40, dirDeg: 90 }, () => -3);
    expect(p.cx).toBeCloseTo(120);
    expect(p.cz).toBeCloseTo(50);
    expect(p.len).toBe(40);
    expect(p.yaw).toBeCloseTo(Math.PI / 2, 9); // 널판의 긴 쪽(z)이 동쪽(+x)으로 돈다
    expect(p.posts).toHaveLength(POSTS_PER_SIDE * 2);
  });
  it('널판 긴 쪽(local z)을 yaw만큼 돌리면 뻗는 방향이 된다', () => {
    for (const d of [0, 60, 90, 180, 192, 268]) {
      const p = planPier({ id: 'x', name: 'x', x: 0, z: 0, len: 10, dirDeg: d }, () => 0);
      const dx = Math.sin(p.yaw); // local (0,0,1)을 Y축으로 yaw 돌린 x
      const dz = Math.cos(p.yaw);
      const r = (d * Math.PI) / 180;
      expect(dx).toBeCloseTo(Math.sin(r), 9);
      expect(dz).toBeCloseTo(-Math.cos(r), 9);
    }
  });
  it('기둥은 바닥에서 널판 바로 밑까지 닿는다(낮은 곳은 최소 0.2 m)', () => {
    const bed = (x: number) => -5 + x * 0.05; // 바깥으로 갈수록 깊어지는 바닥(동쪽 +x가 얕음)
    const p = planPier({ id: 'e', name: '동', x: 0, z: 0, len: 100, dirDeg: 90 }, bed);
    for (const b of p.posts) {
      expect(b.base + b.height).toBeCloseTo(Math.max(DECK_Y - 0.1, b.base + 0.2), 9);
      expect(b.height).toBeGreaterThanOrEqual(0.2);
    }
    // 두 줄로 서 있다(옆으로 ±1.3 m)
    const zs = new Set(p.posts.map((b) => b.z.toFixed(2)));
    expect([...zs].sort()).toEqual(['-1.30', '1.30']);
  });
  it('대이작도 권역의 선착장 셋이 모두 만들어진다', () => {
    const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as HeightfieldMeta;
    const raw = readFileSync('public/terrain/ijak.u16');
    const u16 = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
    const hf = new Heightfield(meta, decodeU16(u16, meta.hmin, meta.hmax));
    const g = toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8')) as Places, meta.scale);
    const plans = g.piers.map((p) => planPier(p, (x, z) => hf.heightAt(x, z)));
    expect(plans).toHaveLength(3);
    for (const pl of plans) {
      expect(pl.len).toBeGreaterThan(20); // 게임 m
      expect(pl.len).toBeLessThan(60);
      // 뿌리 쪽 기둥은 짧고, 바깥 쪽 기둥은 길다(바닥이 깊어지므로)
      expect(pl.posts[0].height).toBeLessThan(pl.posts[pl.posts.length - 1].height);
    }
  });
});
