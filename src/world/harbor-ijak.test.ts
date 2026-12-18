import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAFT, findDeep, isGrounded } from '../play/boat';
import { WALK } from '../play/walk';
import { PROTOTYPE_MODEL } from '../tide/model';
import { checkHarborOnTerrain, HARBOR, HARBOR_CHECK, makeHarbor, shelterFootprintRange, ShelterShape, type Harbor } from './harbor';
import { planHarbor, SHELTER_BASE_MIN_RANGE } from './harbor-plan';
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
/** 방파제 하나만 있는 항구(그 방파제만의 영향을 보려고) */
const onlyHarbor = (id: string) => makeHarbor({ ...gp, breakwaters: gp.breakwaters!.filter((b) => b.id === id) }, ground);
const daeijakOnly = onlyHarbor('daeijak-bw');
const withoutHarbor = makeHarbor({ ...gp, breakwaters: [] }, ground);
const bw = source.breakwaters![0];
const pierReal = source.piers.find((p) => p.id === 'ijak-pier')!;

describe('대이작항 방파제의 자료', () => {
  it('방파제는 세 줄(대이작항, 승봉리항, 벌안항 차례)이고, 대이작항은 곧은 선, 테트라포드 없음, 머리에 초록 5초 등대, 제안(p) 표시다', () => {
    expect(source.breakwaters!.map((b) => b.id)).toEqual(['daeijak-bw', 'seungbong-bw', 'beoran-bw']);
    expect(bw.id).toBe('daeijak-bw');
    expect(bw.pts).toHaveLength(2);
    expect(bw.armor).toBe('none');
    expect(bw.light).toEqual({ color: 'green', sec: 5 });
    expect(bw.p).toBe(true);
    // 대합실은 F-4-3에서 선착장마다 하나씩(아래 '대합실 자료' 묶음)
  });

  it('모양 검사 오류 0, 지형 검사 오류 0, 경고는 대이작 대합실의 "받침 위" 하나뿐(3-2, 3-3, F-4-3)', () => {
    expect(validatePlaces(source, { size: outlineSize })).toEqual([]);
    const check = checkHarborOnTerrain(gp, ground, { highWater: HIGH });
    expect(check.errors).toEqual([]);
    expect(check.warnings).toHaveLength(1);
    expect(check.warnings[0]).toContain('daeijak-sh');
    expect(check.warnings[0]).toContain('받침 위');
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
      expect(reachable(daeijakOnly, lv).seen[cellAt(front.x, front.z)], `물 ${lv} 방파제 있음`).toBe(1);
      expect(reachable(withoutHarbor, lv).seen[cellAt(front.x, front.z)], `물 ${lv} 방파제 없음`).toBe(1);
    }
  });

  it('방파제 때문에 갈 수 없게 되는 물은 방파제가 차지한 칸뿐이다(물이 −2, 0, +1, +2, 높은 물)', () => {
    for (const lv of [-2, 0, 1, 2, HIGH]) {
      const a = reachable(daeijakOnly, lv);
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
    const a = pushStats(daeijakOnly, 2, LOW, 60);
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
        if (Math.hypot(x - head[0], z - head[1]) > 25 || HIGH - daeijakOnly.heightAt(x, z) < DRAFT) continue;
        total++;
        const depth = (px: number, pz: number) => LOW - daeijakOnly.heightAt(px, pz);
        const filtered = (px: number, pz: number) => {
          const d = depth(px, pz);
          return d >= need && daeijakOnly.boatPathBlocked(x, z, px, pz, LOW) ? -99 : d;
        };
        if (findDeep(filtered, x, z, need, WALK.pushSearch)) found++;
      }
    expect(total).toBeGreaterThan(50);
    expect(found).toBe(0);
  });
});

/**
 * 승봉리항과 벌안항(F-4-2): 사람이 값을 주지 않아(표의 칸이 모두 '미확인') 사용자가 '어림으로 놓음'을 골랐다.
 * AI가 지형만 보고 기준 선착장 옆에 곧은 방파제 하나씩을 놓은 제안(p)이다. 시험은 '어림 규칙대로 놓였는가'와 '놀이를 해치지 않는가'를 본다.
 */
const SMALL_PORTS = [
  { id: 'seungbong-bw', pierId: 'seungbong-pier', startBearing: 200, startDist: 80, dirDeg: 290, len: 100 },
  { id: 'beoran-bw', pierId: 'soijak-pier', startBearing: 308, startDist: 120, dirDeg: 38, len: 70 },
] as const;

/** 선 AB에서 점 P까지의 가장 짧은 거리 */
function distToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}

describe.each(SMALL_PORTS)('$id (어림, F-4-2)', ({ id, pierId, startBearing, startDist, dirDeg, len }) => {
  const b = source.breakwaters!.find((q) => q.id === id)!;
  const pierR = source.piers.find((p) => p.id === pierId)!;
  const only = onlyHarbor(id);

  it('곧은 한 줄이고, 테트라포드는 모름이라 없음, 등대는 확인 전이라 없음, 제안(p) 표시다', () => {
    expect(b).toBeDefined();
    expect(b.pts).toHaveLength(2);
    expect(b.armor).toBe('none');
    expect(b.light).toBeUndefined();
    expect(b.p).toBe(true);
  });

  it('어림 규칙대로다: 선착장 옆에서 시작해 선착장과 나란히(벗어남 20도 이하) 뻗고, 선착장 선과 80 m 이상 떨어진다', () => {
    const [root, head] = b.pts;
    // 시작 자리: 선착장 뿌리에서 어림 방위·거리로 간 점에서 물가와 뿌리를 찾느라 움직인 만큼(60 + 30 m) 안
    const [sx, sz] = bearingDir(startBearing);
    const guess = [pierR.x + sx * startDist, pierR.z + sz * startDist];
    expect(Math.hypot(root[0] - guess[0], root[1] - guess[1])).toBeLessThan(90);
    // 방향: 어림 방위 ±2도(반올림), 그리고 선착장 방향과 20도 이하로 다르다
    const brg = bearingTo(root[0], root[1], head[0], head[1]);
    const off = (a: number, c: number) => Math.min(Math.abs(a - c), 360 - Math.abs(a - c));
    expect(off(brg, dirDeg)).toBeLessThan(2);
    expect(off(brg, pierR.dirDeg)).toBeLessThanOrEqual(20);
    // 길이: 물가에서 머리까지 어림 길이에 뿌리가 물가에서 뭍 쪽으로 들어간 만큼(60 m 안)을 더한 길이
    const total = Math.hypot(head[0] - root[0], head[1] - root[1]);
    expect(total).toBeGreaterThanOrEqual(len);
    expect(total).toBeLessThanOrEqual(len + 60);
    // 선착장 선과의 사이(실제 m): 방파제 선 위의 점에서 선착장 선분까지의 가장 짧은 거리
    const e = pierEnds(pierR);
    let gap = Infinity;
    for (let t = 0; t <= 1.0001; t += 0.05) gap = Math.min(gap, distToSeg(root[0] + (head[0] - root[0]) * t, root[1] + (head[1] - root[1]) * t, e.x0, e.z0, e.x1, e.z1));
    expect(gap).toBeGreaterThanOrEqual(80 - 3);
    expect(gap).toBeLessThanOrEqual(160);
  });

  it('높은 물에도 낮은 물에도 뱃길이 막히지 않는다: 출발점에서 이 선착장 앞까지 닿는 칸과 갇히는 칸이 방파제 때문에 달라지지 않는다', () => {
    const pierG = gp.piers.find((p) => p.id === pierId)!;
    const end = pierEnds(pierG);
    const [dx, dz] = bearingDir(pierG.dirDeg);
    const front = { x: end.x1 + dx * 8, z: end.z1 + dz * 8 };
    const R = Math.ceil((Math.hypot(front.x - gp.start.x, front.z - gp.start.z) + 120) / 10) * 10;
    const step = 6;
    const N = Math.floor((2 * R) / step) + 1;
    const reach = (h: Harbor, lv: number) => {
      const x0 = gp.start.x - R;
      const z0 = gp.start.z - R;
      const afloat = new Uint8Array(N * N);
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (lv - h.heightAt(x0 + i * step, z0 + j * step) >= DRAFT) afloat[j * N + i] = 1;
      const seen = new Uint8Array(N * N);
      const si = Math.round(R / step);
      const q: number[] = [si, si];
      seen[si * N + si] = 1;
      for (let k = 0; k < q.length; k += 2) {
        const i = q[k];
        const j = q[k + 1];
        for (let a = -1; a <= 1; a++)
          for (let c = -1; c <= 1; c++) {
            const ni = i + a;
            const nj = j + c;
            if ((!a && !c) || ni < 0 || nj < 0 || ni >= N || nj >= N || seen[nj * N + ni] || !afloat[nj * N + ni]) continue;
            seen[nj * N + ni] = 1;
            q.push(ni, nj);
          }
      }
      return { seen, afloat };
    };
    const cell = Math.round((front.z - (gp.start.z - R)) / step) * N + Math.round((front.x - (gp.start.x - R)) / step);
    for (const lv of [-2, 0, 1, 2, HIGH]) {
      const a = reach(only, lv);
      const c = reach(withoutHarbor, lv);
      if (lv >= 2) expect(c.seen[cell], `물 ${lv}에서 방파제가 없어도 선착장 앞에 닿아야 이 시험이 뜻이 있다`).toBe(1);
      expect(a.seen[cell], `물 ${lv}에서 선착장 앞에 닿는지(방파제 ${a.seen[cell]}, 없을 때 ${c.seen[cell]})`).toBe(c.seen[cell]);
      let occupied = 0;
      let isolated = 0;
      for (let k = 0; k < c.seen.length; k++) {
        if (!c.seen[k]) continue;
        if (!a.afloat[k]) occupied++;
        else if (!a.seen[k]) isolated++;
      }
      expect(isolated, `물 ${lv}에서 방파제에 갇힌 칸`).toBe(0);
      expect(occupied, `물 ${lv}에서 방파제가 차지한 칸(6 m 칸)`).toBeLessThan(40);
    }
  });

  it('가장 낮은 물에 얹힌 배를 밀어낼 곳을 찾는 자리의 수는 방파제 때문에 줄지 않는다(선착장 앞 60 m 안)', () => {
    const pierG = gp.piers.find((p) => p.id === pierId)!;
    const end = pierEnds(pierG);
    const [dx, dz] = bearingDir(pierG.dirDeg);
    const front = { x: end.x1 + dx * 8, z: end.z1 + dz * 8 };
    const need = DRAFT + WALK.pushMargin;
    const stats = (h: Harbor) => {
      let total = 0;
      let found = 0;
      for (let x = front.x - 60; x <= front.x + 60; x += 3)
        for (let z = front.z - 60; z <= front.z + 60; z += 3) {
          if (Math.hypot(x - front.x, z - front.z) > 60 || 2 - h.heightAt(x, z) < DRAFT) continue;
          total++;
          const depth = (px: number, pz: number) => LOW - h.heightAt(px, pz);
          if (!isGrounded(depth(x, z))) continue;
          const filtered = (px: number, pz: number) => {
            const d = depth(px, pz);
            return d >= need && h.boatPathBlocked(x, z, px, pz, LOW) ? -99 : d;
          };
          if (findDeep(filtered, x, z, need, WALK.pushSearch)) found++;
        }
      return { total, found };
    };
    const a = stats(only);
    const c = stats(withoutHarbor);
    expect(a.total).toBeGreaterThan(300); // 지금 잰 값: 승봉리항 793곳, 벌안항 571곳
    expect(a.found).toBe(c.found);
    expect(a.found / a.total).toBeGreaterThan(0.4); // 지금 잰 값: 승봉리항 52%, 벌안항 85%
  });
});

/**
 * 대합실(F-4-3): 세 선착장(대이작, 승봉, 소이작)마다 하나씩, 사람이 자리를 주지 않아 AI가 지형만 보고 놓은 제안(p)이다.
 * 소이작의 것은 큰말 쪽 여객선 선착장 옆이며 벌안항이 아니다. 시험은 '규칙대로 놓였는가'와 '놀이를 해치지 않는가'를 본다.
 */
const SHELTERS = [
  { id: 'daeijak-sh', pierId: 'ijak-pier', base: true },
  { id: 'seungbong-sh', pierId: 'seungbong-pier', base: false },
  { id: 'soijak-sh', pierId: 'soijak-pier', base: true },
] as const;

describe('대합실 셋의 자료(F-4-3)', () => {
  const plan = planHarbor(gp, ground);

  it('선착장마다 하나씩(대이작, 승봉, 소이작 차례)이고 이름은 대합실, 모두 제안(p) 표시다', () => {
    expect(source.shelters!.map((q) => q.id)).toEqual(SHELTERS.map((q) => q.id));
    for (const q of source.shelters!) {
      expect(q.name).toBe('대합실');
      expect(q.p).toBe(true);
      expect(q.dirDeg).toBeGreaterThanOrEqual(0);
      expect(q.dirDeg).toBeLessThan(360);
    }
    expect(plan.shelters.map((q) => q.id)).toEqual(SHELTERS.map((q) => q.id));
  });

  it.each(SHELTERS)('$id: 기준 선착장 뿌리에서 가깝고(게임 7~35 m), 선착장 선과 방파제에서 규칙만큼 떨어져 있다', ({ id, pierId }) => {
    const q = gp.shelters!.find((r) => r.id === id)!;
    const pierG = gp.piers.find((r) => r.id === pierId)!;
    const root = pierEnds(pierG);
    const d = Math.hypot(q.x - root.x0, q.z - root.z0);
    expect(d).toBeGreaterThanOrEqual(7 - 0.5);
    expect(d).toBeLessThanOrEqual(35 + 0.5);
    // validatePlaces가 통과시키는 규칙(선착장 20 m, 방파제 24 m, 대합실끼리 40 m: 실제 m)은 위 '모양 검사 오류 0'이 보장한다
  });

  it.each(SHELTERS)('$id: 발자국의 가장 낮은 땅이 가장 높은 물보다 0.27 m 이상 높고, 높이 차가 3.5 m를 넘지 않는다', ({ id }) => {
    const q = gp.shelters!.find((r) => r.id === id)!;
    const r = shelterFootprintRange(ground, q);
    expect(r.lo).toBeGreaterThanOrEqual(HIGH + HARBOR.ROOT_MARGIN - 1e-9);
    expect(r.range).toBeLessThanOrEqual(HARBOR_CHECK.SHELTER_RANGE_MAX);
  });

  it('높이 차이와 받침 보고: 대이작은 3 m쯤 높이 차라 받침 위에 서고(1.2 m 넘음), 소이작은 낮은 받침(0.15 m 이상), 승봉은 받침 없는 평지다', () => {
    const report = SHELTERS.map(({ id, base }) => {
      const q = gp.shelters!.find((r) => r.id === id)!;
      const r = shelterFootprintRange(ground, q);
      const pl = plan.shelters.find((r2) => r2.id === id)!;
      return { id, base, range: r.range, hasBase: pl.baseY0 !== null, floorY: pl.floorY };
    });
    for (const r of report) {
      expect(r.hasBase, `${r.id} 받침(높이 차 ${r.range.toFixed(2)} m)`).toBe(r.range >= SHELTER_BASE_MIN_RANGE);
      expect(r.hasBase, r.id).toBe(r.base);
      expect(r.range > HARBOR_CHECK.SHELTER_RANGE_FLAT, `${r.id} 받침 위(경고) 여부`).toBe(r.id === 'daeijak-sh');
      expect(r.floorY).toBeGreaterThan(HIGH);
    }
  });

  it.each(SHELTERS)('$id: 걸어서 대합실 안으로 들어갈 수 없고(벽), 발자국 곁 1 m 안에는 배를 내릴 수 없다', ({ id }) => {
    const q = gp.shelters!.find((r) => r.id === id)!;
    const h = makeHarbor(gp, ground);
    const shape = new ShelterShape(q);
    const at = (u: number, v = 0): [number, number] => [q.x + u * shape.fx - v * shape.fz, q.z + u * shape.fz + v * shape.fx];
    const front = HARBOR.SHELTER_D / 2;
    // 앞에서, 옆에서 가운데로
    for (const [fromU, fromV] of [[front + 1.5, 0], [0, HARBOR.SHELTER_W / 2 + 1.5]] as const) {
      const [x0, z0] = at(fromU, fromV);
      expect(h.walkGate(x0, z0, q.x, q.z), `${id} 바깥에서 가운데로`).toBe('wall');
    }
    expect(h.keepOut(q.x, q.z)).toBe(true);
    const [ex, ez] = at(front + 0.8);
    expect(h.keepOut(ex, ez), '앞 모서리 곁 0.8 m').toBe(true);
    const [fx2, fz2] = at(front + 4);
    expect(h.shelterNear(fx2, fz2, HARBOR.SHELTER_NOTICE_R)?.id, '12 m 안 안내 자리').toBe(id);
    expect(h.shelterNear(...at(front + 30), HARBOR.SHELTER_NOTICE_R)?.id ?? null, '30 m 밖에서는 안내가 없다').toBeNull();
  });

  it('장소 파일에는 위도·경도를 뜻하는 열쇠도, 설명(notes)에 그 낱말도, 날짜도 없다(AGENT_RULES 10)', () => {
    const raw = readFileSync('public/terrain/ijak.places.json', 'utf8');
    const keys: string[] = [];
    JSON.parse(raw, function (k) {
      if (k) keys.push(k);
      return this[k];
    });
    for (const k of keys) expect(k, k).not.toMatch(/^(lat|lng|lon|latitude|longitude|위도|경도)$/i);
    expect(String((source as unknown as { notes?: string }).notes ?? '')).not.toMatch(/위도|경도/);
    expect(raw).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
