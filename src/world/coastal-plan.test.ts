import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coastalPlan } from './coastal-plan';
import { decodeU16, Heightfield, type HeightfieldMeta } from './heightfield';
import { distToPoly, toGamePlaces, type Places } from './places';
import { planPier, planTrees, TREE_MAX } from './props-plan';

const meta: HeightfieldMeta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8'));
const raw = readFileSync('public/terrain/ijak.u16');
const samples = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
const hf = new Heightfield(meta, decodeU16(samples, meta.hmin, meta.hmax));
const ground = (x: number, z: number) => hf.heightAt(x, z);
const source: Places = JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8'));
const places = toGamePlaces(source, meta.scale);
const piers = places.piers.map(p => planPier(p, ground));
const trees = planTrees(ground, meta);
const plan = coastalPlan(trees, piers, places, ground);
const all = Object.values(plan).flat();

describe('대이작도 권역의 해안 모형 배치', () => {
  it('같은 지형에서 배치가 재현되고 목섬의 세 해송도 나무 예산에 포함된다', () => {
    expect(coastalPlan(trees, piers, places, ground)).toEqual(plan);
    for (const group of Object.values(plan)) expect(group.length).toBeGreaterThan(0);
    expect(plan.pine_round.length + plan.pine_windswept.length).toBeLessThanOrEqual(TREE_MAX);
    const island = places.labels.find(p => p.name === '목섬')!;
    const crown = plan.pine_windswept.filter(p => Math.hypot(p.x - island.x, p.z - island.z) < 10);
    expect(crown).toHaveLength(3);
    for (const p of crown) expect(p.y).toBeCloseTo(ground(p.x, p.z) - 0.28);
  });

  it('네 부두에서 상판을 빈틈없이 잇고 양끝에는 난간을 두지 않는다', () => {
    expect(piers).toHaveLength(4);
    expect(plan.mooring_bollard).toHaveLength(piers.length * 2);
    for (const p of piers) {
      const dx = Math.sin(p.yaw), dz = Math.cos(p.yaw);
      const along = ({x, z}: {x: number; z: number}) => (x - p.cx) * dx + (z - p.cz) * dz + p.len / 2;
      const decks = plan.pier_deck.filter(d => d.yaw === p.yaw).sort((a, b) => along(a) - along(b));
      let end = 0;
      for (const d of decks) {
        expect((d.x - p.cx) * dz - (d.z - p.cz) * dx).toBeCloseTo(0);
        expect(along(d) - 1.5 * d.sz).toBeCloseTo(end);
        end = along(d) + 1.5 * d.sz;
      }
      expect(end).toBeCloseTo(p.len);
      const rails = plan.rope_rail.filter(r => r.yaw === p.yaw);
      expect(rails).toHaveLength((decks.length - 3) * 2);
      expect(rails.every(r => along(r) >= 3 && along(r) <= p.len - 3)).toBe(true);
    }
    expect(plan.pier_pile).toHaveLength(piers.flatMap(p => p.posts).length);
    for (const p of plan.pier_pile) expect(p.y).toBeCloseTo(ground(p.x, p.z));
  });

  it.each(meta.sandbars!)('$name의 모래톱 안에 장식물을 배치하지 않는다', bar => {
    // 목섬과 바닷길은 카드 ID가 같아서 꼭대기를 포함하는 다각형을 고른다.
    const zone = places.cards!.find(c => c.id === bar.id && distToPoly(c.poly, bar.x, bar.z) === 0)!;
    expect(all.filter(p => distToPoly(zone.poly, p.x, p.z) === 0)).toEqual([]);
  });

  it.each(places.viewpoints)('$name에서 대상 쪽으로 45 m 이내의 촬영 중심선을 비운다', v => {
    const dx = v.lookX - v.x, dz = v.lookZ - v.z;
    const length = Math.hypot(dx, dz);
    const inFrame = all.filter(p => {
      const along = ((p.x - v.x) * dx + (p.z - v.z) * dz) / length;
      const across = Math.abs((p.x - v.x) * dz - (p.z - v.z) * dx) / length;
      return along >= 0 && along <= Math.min(45, length) && across < 3;
    });
    expect(inFrame).toEqual([]);
  });
});
