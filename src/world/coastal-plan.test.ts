import { createHash } from 'node:crypto';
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

  it('세 선착장에서 상판을 빈틈없이 잇고 양끝에는 난간을 두지 않는다', () => {
    expect(piers).toHaveLength(3);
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

  it('바위·자갈·해송의 배치 지문이 큰풀안 부두를 뺄 때(F-1) 잰 값 그대로다', () => {
    // 선착장 난수와 해안 난수가 따로라서, 선착장 수가 4에서 3으로 바뀌어도 해안 모형의 자리·크기·방향이 한 칸도 달라지지 않아야 한다.
    // 지문은 바위, 자갈, 둥근 해송, 바람 맞은 해송의 (x, y, z, 방향, 가로·세로·앞뒤 크기, 밝기)를 소수 넷째 자리까지 차례로 이어 만든 해시다.
    // 값이 달라졌다면 코드나 지형이 해안 배치를 바꾼 것이다. 일부러 바꾼 것이면 이 값을 새로 재서 고치고 이유를 기록부에 적는다.
    const fingerprint = (['shore_rock', 'pebble_patch', 'pine_round', 'pine_windswept'] as const)
      .map(id => plan[id].map(p => [p.x, p.y, p.z, p.yaw, p.sx, p.sy, p.sz, p.shade].map(v => v.toFixed(4)).join(',')).join(';'))
      .join('|');
    expect(plan.shore_rock).toHaveLength(390);
    expect(plan.pebble_patch).toHaveLength(349);
    expect(plan.pine_round).toHaveLength(248);
    expect(plan.pine_windswept).toHaveLength(152);
    expect(createHash('sha256').update(fingerprint).digest('hex').slice(0, 16)).toBe('87bc8295d8b165df');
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
