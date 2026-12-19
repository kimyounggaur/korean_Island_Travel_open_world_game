import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coastalPlan, PIER_PROP_IDS, harborPlacements, HARBOR_MODEL_SIZE, LIGHT_LIFT, type Placement } from './coastal-plan';
import { HARBOR } from './harbor';
import { HARBOR_MODEL_IDS, harborModelsNeeded, harborModelsSkipped, planHarbor } from './harbor-plan';
import { decodeU16, Heightfield, type HeightfieldMeta } from './heightfield';
import { distToPoly, toGamePlaces, type Breakwater, type Places } from './places';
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
    // 항구 모델 네 종류는 항구 배치를 넘길 때만 놓인다(아래 '항구 모델의 배치')
    for (const [id, group] of Object.entries(plan)) {
      if ([...HARBOR_MODEL_IDS,...PIER_PROP_IDS].includes(id as never)) expect(group).toEqual([]);
      else expect(group.length).toBeGreaterThan(0);
    }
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

// ---- 항구 모델의 배치(F-3) ----------------------------------------------------------------

/** 모델 안의 점을 놓은 자리(Placement)에 따라 게임 좌표로 옮긴다. three.js의 rotation.y = yaw와 같은 식이다. */
function toWorld(p: Placement, [lx, ly, lz]: [number, number, number]): [number, number, number] {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [p.x + c * lx * p.sx + s * lz * p.sz, p.y + ly * p.sy, p.z - s * lx * p.sx + c * lz * p.sz];
}

/** 북쪽(−z)으로 28 m, 오른쪽으로 꺾어 둘째 구간. 뿌리는 (0, 0). 등대가 있고 오른쪽에 테트라포드가 있다 */
const PTS: [number, number][] = [[0, 0], [0, -28], [8, -42]];
const seaFloor = (x: number, z: number): number => (z > -2 ? 6 : -5) + 0 * x;
const bw0: Breakwater = { id: 'bw-a', name: 'bw-a', pts: PTS, armor: 'right', light: { color: 'green', sec: 5 } };
const harborPlaces: Places = {
  format: 'iiv-places', version: 1, start: { x: 0, z: 0, heading: 0 }, piers: [], viewpoints: [], labels: [],
  breakwaters: [bw0],
  shelters: [{ id: 'sh', name: '대합실', x: 40, z: 40, dirDeg: 90 }],
};
const hPlan = planHarbor(harborPlaces, (x, z) => (z > 30 ? 6 : seaFloor(x, z)));
const hp = harborPlacements(hPlan);

describe('항구 모델의 배치(F-3)', () => {
  it('항구 배치가 없으면 네 종류 모두 비어 있고, 넘기면 놓을 자리 수가 배치와 같다', () => {
    for (const id of HARBOR_MODEL_IDS) expect(harborPlacements(null)[id]).toEqual([]);
    expect(hPlan.caps.length).toBeGreaterThan(5);
    expect(hPlan.armor.length).toBeGreaterThan(10);
    expect(hp.breakwater_cap).toHaveLength(hPlan.caps.length);
    expect(hp.breakwater_armor).toHaveLength(hPlan.armor.length);
    expect(hp.harbor_light).toHaveLength(1);
    expect(hp.waiting_shelter).toHaveLength(1);
    const withPlan = coastalPlan(trees, piers, places, ground, hPlan);
    for (const id of HARBOR_MODEL_IDS) expect(withPlan[id]).toEqual(hp[id]);
    // 선착장 모형 네 종류는 항구 배치와 상관없이 같다
    for (const id of ['pier_deck', 'pier_pile', 'rope_rail', 'mooring_bollard'] as const) expect(withPlan[id]).toEqual(plan[id]);
    // 바위·자갈·해송은 빼는 원(F-4-1, 6-7) 밖만 같다
    for (const id of ['shore_rock', 'pebble_patch', 'pine_round', 'pine_windswept'] as const) {
      expect(withPlan[id]).toEqual(plan[id].filter(p => !hPlan.clear.some(c => Math.hypot(p.x - c.x, p.z - c.z) < c.r)));
    }
  });

  it('윗길 판: 윗면 가운데에 놓고 길이만 늘이며 높이와 너비는 그대로다', () => {
    hp.breakwater_cap.forEach((p, i) => {
      const c = hPlan.caps[i];
      expect([p.x, p.y, p.z, p.yaw]).toEqual([c.cx, c.y, c.cz, c.yaw]);
      expect(p.sx).toBeCloseTo(c.wid / HARBOR_MODEL_SIZE.cap.w, 9);
      expect(p.sy).toBe(1);
      expect(p.sz).toBeCloseTo(c.len / HARBOR_MODEL_SIZE.cap.l, 9);
      // 판의 윗면 가운데(0, 0, 0)가 계획의 윗면 가운데, 길이 끝(0, 0, 1.5)은 길이의 절반만큼 앞에 있다
      const end = toWorld(p, [0, 0, HARBOR_MODEL_SIZE.cap.l / 2]);
      expect(Math.hypot(end[0] - c.cx, end[2] - c.cz)).toBeCloseTo(c.len / 2, 6);
    });
  });

  it('테트라포드 더미: 안쪽 윗면이 쐐기 안쪽에, 바깥 끝이 쐐기 바깥에 닿고 비탈이 1.5 : 1로 남는다', () => {
    hp.breakwater_armor.forEach((p, i) => {
      const a = hPlan.armor[i];
      const inner = toWorld(p, [0, 0, 0]);
      expect(inner[0]).toBeCloseTo(a.cx - a.nx * a.wid / 2, 6);
      expect(inner[2]).toBeCloseTo(a.cz - a.nz * a.wid / 2, 6);
      expect(inner[1]).toBeCloseTo(a.yIn, 9);
      // 모델 바깥 끝 아래(비탈의 끝: x = 2.4, y = −3.6)는 쐐기 바깥 끝에 있다
      const out = toWorld(p, [HARBOR_MODEL_SIZE.armor.w, -HARBOR_MODEL_SIZE.armor.h, 0]);
      expect(out[0]).toBeCloseTo(a.cx + a.nx * a.wid / 2, 6);
      expect(out[2]).toBeCloseTo(a.cz + a.nz * a.wid / 2, 6);
      expect((inner[1] - out[1]) / a.wid).toBeCloseTo(HARBOR.ARMOR_SLOPE, 9);
      // 길이 쪽(+Z)이 방파제를 따라 놓인다
      const along = toWorld(p, [0, 0, 1]);
      expect((along[0] - inner[0]) * -a.nz + (along[2] - inner[2]) * a.nx).toBeCloseTo(p.sz, 6);
      expect(p.sz).toBeCloseTo(a.len / HARBOR_MODEL_SIZE.armor.l, 9);
      expect(p.sx).toBe(p.sy);
    });
    // 비탈이 한 방향이라 180도 돌리지 않는다. 대신 밝기를 두 가지로 흔든다.
    expect(new Set(hp.breakwater_armor.map(p => p.shade)).size).toBe(2);
    for (const p of hp.breakwater_armor) expect(p.shade).toBeGreaterThan(0.9);
  });

  it('등대: 머리 가운데에 윗길 높이보다 0.02 m 올려 놓고 문(+Z)이 뿌리 쪽을 본다', () => {
    const p = hp.harbor_light[0];
    const l = hPlan.lights[0];
    expect([p.x, p.z, p.yaw]).toEqual([l.x, l.z, l.yaw]);
    expect(p.y).toBeCloseTo(l.y + LIGHT_LIFT, 9);
    // 받침 윗면이 몸통 윗면(윗길 높이)과 겹쳐 깜박이지 않도록 조금 올리되, 눈에 띄게 뜨지는 않는다
    expect(p.y - l.y).toBeGreaterThan(0);
    expect(p.y - l.y).toBeLessThanOrEqual(0.05);
    expect([p.sx, p.sy, p.sz]).toEqual([1, 1, 1]);
    const door = toWorld(p, [0, 0, 1]);
    expect(door[0] - p.x).toBeCloseTo(Math.sin(l.yaw), 9);
    expect(door[2] - p.z).toBeCloseTo(Math.cos(l.yaw), 9);
  });

  it('대합실: 바닥 가운데에 놓고 열린 앞면(+Z)이 yaw 방향(동쪽)을 본다', () => {
    const p = hp.waiting_shelter[0];
    const s = hPlan.shelters[0];
    expect([p.x, p.y, p.z, p.yaw]).toEqual([s.x, s.floorY, s.z, s.yaw]);
    const front = toWorld(p, [0, 0, 1]);
    expect(front[0] - p.x).toBeCloseTo(1, 9);
    expect(front[2] - p.z).toBeCloseTo(0, 9);
  });

  it('모든 자리의 값이 유한하고 배율이 양수다(뒤집힌 모델이 없다)', () => {
    for (const id of HARBOR_MODEL_IDS) for (const p of hp[id]) {
      expect(Object.values(p).every(Number.isFinite)).toBe(true);
      expect(p.sx).toBeGreaterThan(0); expect(p.sy).toBeGreaterThan(0); expect(p.sz).toBeGreaterThan(0);
    }
  });
});

describe('방파제 둘레 비우기(6-7, F-4-1)', () => {
  const CLEARED = ['shore_rock', 'pebble_patch', 'pine_round', 'pine_windswept'] as const;
  const harborPlan = planHarbor(places, ground);
  const withHarbor = coastalPlan(trees, piers, places, ground, harborPlan);
  const inCircle = (p: Placement) => harborPlan.clear.some(c => Math.hypot(p.x - c.x, p.z - c.z) < c.r);

  it('빼는 원이 있다: 방파제 가운데선을 따라 3 m쯤마다 반지름 6 m, 대합실마다 하나씩 반지름 7 m(F-4-3)', () => {
    expect(harborPlan.clear.length).toBeGreaterThan(5);
    const shelterCircles = harborPlan.clear.filter(c => c.r === 7);
    expect(shelterCircles).toHaveLength(places.shelters!.length);
    for (const c of harborPlan.clear) expect([6, 7]).toContain(c.r);
    for (const sh of places.shelters!) expect(shelterCircles.some(c => c.x === sh.x && c.z === sh.z), sh.id).toBe(true);
  });

  it('원 안의 바위·자갈·나무는 모두 빠지고, 원 밖의 것은 자리·크기·방향·순서가 하나도 다르지 않다', () => {
    let removed = 0;
    for (const id of CLEARED) {
      expect(withHarbor[id].filter(inCircle), id).toEqual([]);
      expect(withHarbor[id], id).toEqual(plan[id].filter(p => !inCircle(p)));
      removed += plan[id].length - withHarbor[id].length;
    }
    // 방파제 셋과 대합실 셋의 둘레에서 바위 셋과 자갈 둘이 빠진다(시험이 아무것도 안 빼는 시험이 아님을 확인)
    expect(removed).toBeGreaterThan(0);
    expect(removed).toBeLessThan(10); // 지금 잰 값 5(바위 3, 자갈 2, 나무 0)
  });

  it('빼는 것은 이 네 종류뿐이다. 선착장, 항구 모델, 목섬의 해송 세 그루는 그대로다', () => {
    for (const id of Object.keys(plan) as (keyof typeof plan)[]) {
      if ((CLEARED as readonly string[]).includes(id)) continue;
      if ((HARBOR_MODEL_IDS as readonly string[]).includes(id)) continue;
      expect(withHarbor[id], id).toEqual(plan[id]);
    }
    const island = places.labels.find(p => p.name === '목섬')!;
    expect(withHarbor.pine_windswept.filter(p => Math.hypot(p.x - island.x, p.z - island.z) < 10)).toHaveLength(3);
  });

  it('원이 없으면(항구 없음, 빈 배치) 아무것도 빼지 않는다', () => {
    expect(coastalPlan(trees, piers, places, ground, null)).toEqual(plan);
    expect(coastalPlan(trees, piers, places, ground, { ...harborPlan, clear: [] })).toEqual({ ...withHarbor, ...Object.fromEntries(CLEARED.map(id => [id, plan[id]])) });
  });

  it('난수는 원과 상관없이 똑같이 쓴다: 원 밖의 배치 지문이 항구가 없을 때와 같다', () => {
    const fp = (p: Record<(typeof CLEARED)[number], Placement[]>, keep: (q: Placement) => boolean) =>
      CLEARED.map(id => p[id].filter(keep).map(q => [q.x, q.y, q.z, q.yaw, q.sx, q.sy, q.sz, q.shade].map(v => v.toFixed(4)).join(',')).join(';')).join('|');
    const outside = (q: Placement) => !inCircle(q);
    expect(createHash('sha256').update(fp(withHarbor, outside)).digest('hex')).toBe(createHash('sha256').update(fp(plan, outside)).digest('hex'));
  });
});

describe('항구 모델 받는 규칙(7-4)', () => {
  it('방파제도 대합실도 없으면 네 모델 모두 받지 않는다', () => {
    expect(harborModelsNeeded(null).size).toBe(0);
    expect(harborModelsSkipped(null)).toEqual([...HARBOR_MODEL_IDS]);
    const none = planHarbor({ ...harborPlaces, breakwaters: [], shelters: [] }, seaFloor);
    expect(harborModelsNeeded(none).size).toBe(0);
    expect(harborModelsSkipped(none)).toEqual([...HARBOR_MODEL_IDS]);
  });

  it('방파제가 있으면 윗길 판과 테트라포드 더미를 받고, 등대와 대합실은 있을 때만 받는다', () => {
    const bwOnly = planHarbor({ ...harborPlaces, breakwaters: [{ ...bw0, light: undefined }], shelters: [] }, seaFloor);
    expect([...harborModelsNeeded(bwOnly)].sort()).toEqual(['breakwater_armor', 'breakwater_cap']);
    expect(harborModelsSkipped(bwOnly)).toEqual(['harbor_light', 'waiting_shelter']);
    expect([...harborModelsNeeded(hPlan)].sort()).toEqual([...HARBOR_MODEL_IDS].sort());
    expect(harborModelsSkipped(hPlan)).toEqual([]);
    // 테트라포드가 없는 방파제는 더미 모델을 받지 않는다
    const noArmor = planHarbor({ ...harborPlaces, breakwaters: [{ ...bw0, armor: 'none' }], shelters: [] }, seaFloor);
    expect(harborModelsNeeded(noArmor).has('breakwater_armor')).toBe(false);
    expect(harborModelsNeeded(noArmor).has('breakwater_cap')).toBe(true);
    // 대합실만 있으면 대합실 모델만 받는다
    const shOnly = planHarbor({ ...harborPlaces, breakwaters: [] }, () => 6);
    expect([...harborModelsNeeded(shOnly)]).toEqual(['waiting_shelter']);
  });

  it('지금 대이작도 권역의 자료에는 방파제 셋(모두 테트라포드 없음, 등대는 대이작항만)과 대합실 셋이 있어 윗길 판, 등대, 대합실 모델을 받는다(F-4-1, F-4-2, F-4-3)', () => {
    expect((places.breakwaters ?? []).map(b => b.id)).toEqual(['daeijak-bw', 'seungbong-bw', 'beoran-bw']);
    expect((places.breakwaters ?? []).every(b => b.armor === 'none')).toBe(true);
    expect((places.breakwaters ?? []).filter(b => b.light).map(b => b.id)).toEqual(['daeijak-bw']);
    expect((places.shelters ?? []).map(s => s.id)).toEqual(['daeijak-sh', 'seungbong-sh', 'soijak-sh']);
    expect(harborModelsSkipped(planHarbor(places, ground))).toEqual(['breakwater_armor']);
  });

  it('연습 바다와 덕적도 권역처럼 방파제도 대합실도 없는 자료는 항구 모델을 받지 않는다', () => {
    const practice = toGamePlaces(JSON.parse(readFileSync('public/terrain/practice-sea.places.json', 'utf8')) as Places, 0.25);
    expect(practice.breakwaters ?? []).toEqual([]);
    expect(practice.shelters ?? []).toEqual([]);
    expect(harborModelsSkipped(planHarbor(practice, ground))).toEqual([...HARBOR_MODEL_IDS]);
    expect(harborModelsSkipped(planHarbor(null, ground))).toEqual([...HARBOR_MODEL_IDS]);
  });
});
