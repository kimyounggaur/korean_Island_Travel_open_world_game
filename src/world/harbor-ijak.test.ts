import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAFT, findDeep, isGrounded } from '../play/boat';
import { WALK } from '../play/walk';
import { PROTOTYPE_MODEL } from '../tide/model';
import { checkHarborOnTerrain, makeHarbor, type Harbor } from './harbor';
import { decodeU16, Heightfield, type HeightfieldMeta } from './heightfield';
import { bearingDir, bearingTo, pierEnds, toGamePlaces, validatePlaces, type Places } from './places';

/**
 * 대이작항 방파제(항구 상세 설계서 10장 F-4-1): 지금 있는 장소 파일과 지형 파일을 그대로 읽어 본다.
 * 자리는 사람이 항공영상에서 어림 잰 제안(p)이라, 시험은 '어림표대로 놓였는가'와 '놀이를 해치지 않는가'를 본다.
 */
const outlineSize = (JSON.parse(readFileSync('assets/terrain/ijak.outline.json', 'utf8')) as { size: number }).size;
const source: Places = JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8'));
const meta: HeightfieldMeta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8'));
const raw = readFileSync('public/terrain/ijak.u16');
const hf = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), meta.hmin, meta.hmax));
const ground = (x: number, z: number) => hf.heightAt(x, z);
const HIGH = PROTOTYPE_MODEL.z0 + PROTOTYPE_MODEL.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0);
const LOW = PROTOTYPE_MODEL.z0 - PROTOTYPE_MODEL.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0);
const gp = toGamePlaces(source, meta.scale);
const withHarbor = makeHarbor(gp, ground);
const withoutHarbor = makeHarbor({ ...gp, breakwaters: [] }, ground);
const bw = source.breakwaters![0];
const pierReal = source.piers.find((p) => p.id === 'ijak-pier')!;

describe('대이작항 방파제의 자료', () => {
  it('방파제는 한 줄이고 곧은 선, 테트라포드 없음, 머리에 초록 5초 등대, 제안(p) 표시다', () => {
    expect(source.breakwaters).toHaveLength(1);
    expect(bw.id).toBe('daeijak-bw');
    expect(bw.pts).toHaveLength(2);
    expect(bw.armor).toBe('none');
    expect(bw.light).toEqual({ color: 'green', sec: 5 });
    expect(bw.p).toBe(true);
    expect(source.shelters ?? []).toEqual([]);
  });

  it('모양 검사 오류 0, 지형 검사 오류 0, 경고 0(3-2, 3-3)', () => {
    expect(validatePlaces(source, { size: outlineSize })).toEqual([]);
    const check = checkHarborOnTerrain(gp, ground, { highWater: HIGH });
    expect(check.errors).toEqual([]);
    expect(check.warnings).toEqual([]);
  });

  it('어림표대로다: 선착장 뿌리에서 동쪽 약 110 m에서 시작해 북동 56도로 뻗고 물가에서 머리까지 약 130 m', () => {
    const [root, head] = bw.pts;
    // 선착장 뿌리에서 동쪽 110 m 어림점과 뿌리 사이: 물가 찾기와 뿌리 찾기로 30 m 안에서만 벗어난다
    const guessX = pierReal.x + 110;
    expect(Math.hypot(root[0] - guessX, root[1] - pierReal.z)).toBeLessThan(30);
    // 방향은 56도(반올림 오차 ±1도)
    expect(bearingTo(root[0], root[1], head[0], head[1])).toBeGreaterThan(55);
    expect(bearingTo(root[0], root[1], head[0], head[1])).toBeLessThan(57);
    // 뿌리에서 머리까지: 130 m에 뿌리가 물가에서 뭍 쪽으로 들어간 만큼(60 m 안)을 더한 길이
    const total = Math.hypot(head[0] - root[0], head[1] - root[1]);
    expect(total).toBeGreaterThanOrEqual(130);
    expect(total).toBeLessThanOrEqual(130 + 60);
  });

  it('출발점, 선착장 세 곳, 관측 지점, 이름표, 카드 구역, 내리지 않는 구역은 F-1 뒤와 같다', () => {
    expect(source.start).toEqual({ x: -1102, z: -135, heading: 201 });
    expect(source.piers.map((p) => [p.id, p.x, p.z, p.len, p.dirDeg])).toEqual([
      ['ijak-pier', -1503, -1031, 120, 354],
      ['soijak-pier', -2553, -1181, 90, 38],
      ['seungbong-pier', 2219, -793, 150, 290],
    ]);
    expect(source.viewpoints).toHaveLength(3);
    expect(source.labels).toHaveLength(10);
    expect(source.cards).toHaveLength(6);
    expect(source.noLanding).toHaveLength(5);
  });

  it('방파제는 선착장 선에서 16 m(실제 m)보다 훨씬 멀고, 출발점에서도 20 m 게임 m 이상 떨어져 있다', () => {
    const e = pierEnds(pierReal);
    const [root, head] = bw.pts;
    for (const [px, pz] of [[pierReal.x, pierReal.z], [e.x1, e.z1]]) {
      expect(Math.min(Math.hypot(px - root[0], pz - root[1]), Math.hypot(px - head[0], pz - head[1]))).toBeGreaterThan(60);
    }
    expect(Math.hypot(source.start.x - head[0], source.start.z - head[1]) * meta.scale).toBeGreaterThan(20);
  });
});

/** 배가 뜨는 자리(물 깊이 ≥ 흘수)만 걸어 다니며, 출발점에서 닿는 칸을 모은다. 물 높이 lv, 칸 간격 4 m. */
const STEP = 4;
const REACH_R = 520;
const GRID_N = Math.floor((2 * REACH_R) / STEP) + 1;
function reachable(h: Harbor, lv: number): { seen: Uint8Array; afloat: Uint8Array } {
  const x0 = gp.start.x - REACH_R;
  const z0 = gp.start.z - REACH_R;
  const afloat = new Uint8Array(GRID_N * GRID_N);
  for (let i = 0; i < GRID_N; i++) for (let j = 0; j < GRID_N; j++) if (lv - h.heightAt(x0 + i * STEP, z0 + j * STEP) >= DRAFT) afloat[j * GRID_N + i] = 1;
  const seen = new Uint8Array(GRID_N * GRID_N);
  const si = Math.round(REACH_R / STEP);
  const q: number[] = [si, si];
  seen[si * GRID_N + si] = 1;
  for (let k = 0; k < q.length; k += 2) {
    const i = q[k];
    const j = q[k + 1];
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const ni = i + a;
        const nj = j + b;
        if ((!a && !b) || ni < 0 || nj < 0 || ni >= GRID_N || nj >= GRID_N || seen[nj * GRID_N + ni] || !afloat[nj * GRID_N + ni]) continue;
        seen[nj * GRID_N + ni] = 1;
        q.push(ni, nj);
      }
  }
  return { seen, afloat };
}
const cellAt = (x: number, z: number) => Math.round((z - (gp.start.z - REACH_R)) / STEP) * GRID_N + Math.round((x - (gp.start.x - REACH_R)) / STEP);

describe('방파제가 뱃길을 막지 않는다(출발점 → 대이작 선착장 앞)', () => {
  const pierG = gp.piers.find((p) => p.id === 'ijak-pier')!;
  const end = pierEnds(pierG);
  const [dx, dz] = bearingDir(pierG.dirDeg);
  /** 선착장 끝에서 바다 쪽으로 8 m 나간 자리 */
  const front = { x: end.x1 + dx * 8, z: end.z1 + dz * 8 };

  it('물이 +2 m 이상이면 출발점에서 선착장 앞까지 배로 갈 수 있고, 방파제가 있어도 없을 때와 같다', () => {
    for (const lv of [2, HIGH]) {
      expect(reachable(withHarbor, lv).seen[cellAt(front.x, front.z)], `물 ${lv} 방파제 있음`).toBe(1);
      expect(reachable(withoutHarbor, lv).seen[cellAt(front.x, front.z)], `물 ${lv} 방파제 없음`).toBe(1);
    }
  });

  it('방파제 때문에 갈 수 없게 되는 물은 방파제가 차지한 칸뿐이다(물이 −2, 0, +1, +2, 높은 물)', () => {
    for (const lv of [-2, 0, 1, 2, HIGH]) {
      const a = reachable(withHarbor, lv);
      const b = reachable(withoutHarbor, lv);
      let occupied = 0;
      let isolated = 0;
      for (let c = 0; c < b.seen.length; c++) {
        if (!b.seen[c]) continue;
        if (!a.afloat[c]) occupied++; // 방파제(윗길, 테트라포드)가 올라선 칸
        else if (!a.seen[c]) isolated++; // 물이 남았는데도 닿지 못하게 된 칸
      }
      expect(isolated, `물 ${lv}에서 방파제에 갇힌 칸`).toBe(0);
      expect(occupied, `물 ${lv}에서 방파제가 차지한 칸(4 m 칸)`).toBeLessThan(40);
      // 높은 물에서는 방파제가 실제로 물 칸을 차지한다(이 시험이 아무것도 안 보는 시험이 아님을 확인)
      if (lv === HIGH) expect(occupied).toBeGreaterThan(0);
    }
  });
});

describe('가장 낮은 물에서 항구 안에서 밖으로 나가기(14장의 3번)', () => {
  const pierG = gp.piers.find((p) => p.id === 'ijak-pier')!;
  const end = pierEnds(pierG);
  const [dx, dz] = bearingDir(pierG.dirDeg);
  const front = { x: end.x1 + dx * 8, z: end.z1 + dz * 8 };

  /** 선착장 앞 radius m 안에서 물이 lvAfloat일 때 뜨는 자리를 골라, 물이 lvLow로 빠졌을 때 얹히는지와 밀어낼 곳(session.ts와 같은 규칙)이 있는지를 센다 */
  function pushStats(h: Harbor, lvAfloat: number, lvLow: number, radius: number) {
    let total = 0;
    let grounded = 0;
    let found = 0;
    const need = DRAFT + WALK.pushMargin;
    for (let x = front.x - radius; x <= front.x + radius; x += 3)
      for (let z = front.z - radius; z <= front.z + radius; z += 3) {
        if (Math.hypot(x - front.x, z - front.z) > radius || lvAfloat - h.heightAt(x, z) < DRAFT) continue;
        total++;
        const depth = (px: number, pz: number) => lvLow - h.heightAt(px, pz);
        if (!isGrounded(depth(x, z))) continue;
        grounded++;
        const filtered = (px: number, pz: number) => {
          const d = depth(px, pz);
          return d >= need && h.boatPathBlocked(x, z, px, pz, lvLow) ? -99 : d;
        };
        if (findDeep(filtered, x, z, need, WALK.pushSearch)) found++;
      }
    return { total, grounded, found };
  }

  it('선착장 앞 항구 안에서 가장 낮은 물에 얹힌 배를 밀어낼 곳을 찾는 자리의 수는 방파제 때문에 줄지 않는다', () => {
    const a = pushStats(withHarbor, 2, LOW, 60);
    const b = pushStats(withoutHarbor, 2, LOW, 60);
    expect(a.total).toBeGreaterThan(300);
    expect(a.grounded).toBe(a.total); // 가장 낮은 물에는 모두 얹힌다
    expect(a.found).toBe(b.found);
    expect(a.found / a.total).toBeGreaterThan(0.5); // 지금 잰 값 65%
  });

  it('방파제 머리 쪽은 가장 낮은 물에 얹히면 70 m 안에 밀어낼 깊은 곳이 없다(지금 안내 글이 나온다). 방파제 때문에 달라지지 않는다', () => {
    let total = 0;
    let found = 0;
    const need = DRAFT + WALK.pushMargin;
    const head = gp.breakwaters![0].pts[1];
    for (let x = head[0] - 25; x <= head[0] + 25; x += 3)
      for (let z = head[1] - 25; z <= head[1] + 25; z += 3) {
        if (Math.hypot(x - head[0], z - head[1]) > 25 || HIGH - withHarbor.heightAt(x, z) < DRAFT) continue;
        total++;
        const depth = (px: number, pz: number) => LOW - withHarbor.heightAt(px, pz);
        const filtered = (px: number, pz: number) => {
          const d = depth(px, pz);
          return d >= need && withHarbor.boatPathBlocked(x, z, px, pz, LOW) ? -99 : d;
        };
        if (findDeep(filtered, x, z, need, WALK.pushSearch)) found++;
      }
    expect(total).toBeGreaterThan(50);
    expect(found).toBe(0);
  });
});
