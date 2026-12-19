/**
 * 방파제와 배·사람의 오감(항구 설계서 F-2-2 보강). 실제 놀이 계산(PlaySession)에 진짜 항구 함수를 꽂아 돌린다.
 *  ① 물이 빠져 물 밖 테트라포드 더미에 얹힌 배도 [밀어내기]로 깊은 쪽으로 나올 수 있다(참고 메모 1번).
 *  ② [내리기]는 사람을 방파제 윗길 건너편에 내려놓지 않는다.
 * 좌표는 모두 게임 m.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { StampBook } from '../journal/stamps';
import { BOAT_T } from '../ui/texts';
import { BreakwaterShape, makeHarbor, type GroundFn, type Harbor } from '../world/harbor';
import { testBreakwater } from '../world/harbor-fixture';
import { Heightfield, decodeU16 } from '../world/heightfield';
import { toGamePlaces, type Breakwater, type Places } from '../world/places';
import { DRAFT, findDry, isGrounded, newBoat, stepBoat } from './boat';
import { GameClock } from './clock';
import { PlaySession, type PlayEvents, type PierAccess } from './session';
import { buildPierSites } from '../world/pier-plan';
import { surfaceHeight } from '../render/coastal-grid';
import { WALK } from './walk';

/** 진짜 항구 함수를 꽂은 놀이 계산. 물 높이는 lv(m)로 고정한다(성분 없는 물때 모형: 오르내리지 않는다) */
function session(H: Harbor, size: number, lv: number, pier?: PierAccess) {
  const toasts: string[] = [];
  const events: PlayEvents = { toast: (m) => toasts.push(m), tone: () => undefined, warn: () => undefined, missed: () => undefined };
  const s = new PlaySession({
    model: { z0: lv, terms: [] },
    clock: new GameClock(0, 0, 6), // 시간은 멈춤
    heightAt: H.heightAt,
    size,
    bar: null,
    road: null,
    noLanding: (x, z) => H.keepOut(x, z),
    gate: (x0, z0, x1, z1) => H.walkGate(x0, z0, x1, z1),
    pathBlocked: (x0, z0, x1, z1, lv) => H.boatPathBlocked(x0, z0, x1, z1, lv),
    structureNear: H.near,
    pier,
    stamps: new StampBook(),
    events,
  });
  return { s, toasts };
}

/** 배를 (x, z)에 놓는다 */
function placeBoat(s: PlaySession, x: number, z: number): void {
  s.reset({ x, z, h: 0 });
}

/** 두 점을 잇는 곧은 길이 방파제 윗길 자리를 지나는가(0.25 m 간격) */
function crossesCrest(shapes: BreakwaterShape[], x0: number, z0: number, x1: number, z1: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const z = z0 + ((z1 - z0) * i) / n;
    if (shapes.some((b) => b.inBox(x, z) && b.onCrest(x, z))) return true;
  }
  return false;
}

/** 출발 자리에서 이어서 물 밖 더미 위를 지난 길이(m) */
function armorRun(shapes: BreakwaterShape[], ground: GroundFn, x0: number, z0: number, x1: number, z1: number): number {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.ceil(len / 0.25));
  let run = 0;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const z = z0 + ((z1 - z0) * i) / n;
    if (!shapes.some((b) => b.inBox(x, z) && b.onArmor(x, z, ground(x, z)))) break;
    run = (i * len) / n;
  }
  return run;
}

describe('얹힌 배 밀어내기: 평평한 바닥(−6 m)의 방파제(참고 메모 1번과 같은 설정)', () => {
  const bw: Breakwater = { id: 'm', name: 'm', pts: [[0, 0], [40, 0]], armor: 'right' }; // 테트라포드는 남쪽(+z)
  const ground: GroundFn = () => -6;
  const places = { format: 'iiv-places', version: 1, start: { x: 200, z: 0, heading: 0 }, piers: [], viewpoints: [], labels: [], breakwaters: [bw] } as Places;
  const H = makeHarbor(places, ground);
  const shapes = [new BreakwaterShape(bw, ground(0, 0))];

  it('가장 높은 물에는 윗길 가장자리에서 1.2 m 떨어진 배가 뜬다(얹히지 않는다)', () => {
    const depth = 4.03 - H.heightAt(20, 1.5 + 1.2);
    expect(isGrounded(depth)).toBe(false);
    expect(depth).toBeGreaterThan(0.8);
  });

  it('물이 빠져 더미에 얹힌 배 33번 모두 밀어낼 곳을 찾고, 윗길을 넘지 않으며, 더미 위를 6 m 넘게 미끄러지지 않는다', () => {
    let stranded = 0;
    let pushed = 0;
    let across = 0;
    let longest = 0;
    for (const lv of [-2, 0, 2])
      for (const along of [8, 20, 32])
        for (const e of [0.6, 1.2, 2.0, 3.0]) {
          const x = along;
          const z = 1.5 + e; // 윗길 가장자리에서 e m 남쪽
          if (!(H.raisedAt(x, z) > -Infinity) || !isGrounded(lv - H.heightAt(x, z))) continue;
          stranded++;
          const { s, toasts } = session(H, 2000, lv);
          placeBoat(s, x, z);
          s.boat.grounded = true;
          expect(s.evalAct()).toBe('push');
          expect(s.doAct()).toBe('push');
          const p = s.boat.push;
          if (!p) {
            expect(toasts).toContain(BOAT_T.pushNone);
            continue;
          }
          pushed++;
          if (crossesCrest(shapes, x, z, p.x1, p.z1)) across++;
          longest = Math.max(longest, armorRun(shapes, ground, x, z, p.x1, p.z1));
          expect(lv - H.heightAt(p.x1, p.z1)).toBeGreaterThanOrEqual(DRAFT + WALK.pushMargin);
        }
    expect(stranded).toBe(33);
    expect(pushed).toBe(33);
    expect(across).toBe(0);
    expect(longest).toBeLessThanOrEqual(6.01);
  });

});

/* ─────────── 진짜 대이작도 지형 위의 시험 항구(?harbor=test와 같은 방파제) ─────────── */
const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8'));
const rawU16 = readFileSync('public/terrain/ijak.u16');
const hf = new Heightfield(meta, decodeU16(new Uint16Array(rawU16.buffer, rawU16.byteOffset, rawU16.byteLength / 2), meta.hmin, meta.hmax));
const T: GroundFn = (x, z) => hf.heightAt(x, z);
const real = toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8')), meta.scale);
const bwReal = testBreakwater(real.piers[0]);
const HR = makeHarbor({ ...real, breakwaters: [bwReal], shelters: [] }, T);
const shapeReal = new BreakwaterShape(bwReal, T(bwReal.pts[0][0], bwReal.pts[0][1]));

/** 방파제 가운데선 위 s m 지점과 왼쪽 법선(뿌리에서 머리를 볼 때 왼쪽) */
function alongReal(sm: number): { x: number; z: number; lx: number; lz: number } {
  const legs = [] as { ax: number; az: number; dx: number; dz: number; len: number }[];
  for (let i = 0; i + 1 < bwReal.pts.length; i++) {
    const [ax, az] = bwReal.pts[i];
    const [bx, bz] = bwReal.pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    legs.push({ ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len });
  }
  const g = sm <= legs[0].len ? legs[0] : legs[1];
  const t = sm <= legs[0].len ? sm : sm - legs[0].len;
  return { x: g.ax + g.dx * t, z: g.az + g.dz * t, lx: g.dz, lz: -g.dx };
}

describe('얹힌 배 밀어내기: 진짜 대이작도 지형의 시험 항구', () => {
  /** 높은 물에 방파제 오른쪽(테트라포드 쪽)에서 방파제로 전속 전진해 더미에 올라탄 배들 */
  function perchedBoats() {
    const list: { x: number; z: number; high: number }[] = [];
    for (const high of [4.03, 3.5, 3.0])
      for (let sm = 4; sm <= 44; sm += 4) {
        const c = alongReal(sm);
        const sx = c.x - c.lx * 25; // 오른쪽으로 25 m
        const sz = c.z - c.lz * 25;
        const depth = (x: number, z: number) => high - HR.heightAt(x, z);
        if (depth(sx, sz) < DRAFT + 0.1) continue;
        const b = newBoat(sx, sz, Math.atan2(c.x - sx, c.z - sz));
        for (let k = 0; k < 600; k++) stepBoat(b, { x: 0, y: 1 }, 0.05, depth, 1410);
        if (HR.raisedAt(b.x, b.z) > -Infinity && !shapeReal.onCrest(b.x, b.z)) list.push({ x: b.x, z: b.z, high });
      }
    return list;
  }

  it('물이 빠져 더미에 얹힌 배 140번 가운데, 밀어낼 곳을 찾는 것은 모두 윗길을 넘지 않는다. 못 찾는 것은 깊은 물이 윗길 건너편뿐인 경우다', () => {
    const boats = perchedBoats();
    let cases = 0;
    let pushed = 0;
    let across = 0;
    let stuck = 0;
    let stuckOtherSide = 0;
    for (const p of boats)
      for (const lv of [2, 1, 0, -1, -2, -3, -4]) {
        if (lv >= p.high) continue;
        if (!isGrounded(lv - HR.heightAt(p.x, p.z))) continue;
        cases++;
        const { s, toasts } = session(HR, meta.size, lv);
        placeBoat(s, p.x, p.z);
        s.boat.grounded = true;
        expect(s.doAct()).toBe('push');
        if (s.boat.push) {
          pushed++;
          if (crossesCrest([shapeReal], p.x, p.z, s.boat.push.x1, s.boat.push.z1)) across++;
        } else {
          stuck++;
          expect(toasts).toContain(BOAT_T.pushNone);
          // 방파제를 신경 쓰지 않고 가장 가까운 깊은 곳을 찾으면 그곳은 윗길 건너편인가
          const need = DRAFT + WALK.pushMargin;
          const plain = plainDeep(lv, p.x, p.z, need);
          if (plain && crossesCrest([shapeReal], p.x, p.z, plain.x, plain.z)) stuckOtherSide++;
        }
      }
    // 잰 값을 못 박는다: 얹힌 배 20척 × 물 높이 → 140번. 밀어낼 곳을 찾은 것 20번(예전 규칙은 0번), 윗길을 넘은 것 0번.
    // 못 찾은 120번은 물이 빠져 더미 가까이에 깊은 물이 없는 경우이고, 그중 100번은 가장 가까운 깊은 물이 윗길 건너편이다.
    // 이때는 "주변이 모두 얕아요. 물이 들 때까지 기다리세요"가 나온다(물때 놓침 규칙과 같은 안내).
    expect({ boats: boats.length, cases, pushed, across, stuck, stuckOtherSide }).toEqual({ boats: 20, cases: 140, pushed: 20, across: 0, stuck: 120, stuckOtherSide: 100 });
  }, 60000);
});

function plainDeep(lv: number, x: number, z: number, need: number): { x: number; z: number } | null {
  for (let r = 3; r <= WALK.pushSearch; r += 3) {
    const n = Math.max(10, Math.round(r * 1.1));
    let best: { x: number; z: number } | null = null;
    let bv = -1e9;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const d = lv - HR.heightAt(px, pz);
      if (d >= need && d > bv) {
        bv = d;
        best = { x: px, z: pz };
      }
    }
    if (best) return best;
  }
  return null;
}

describe('[내리기]: 진짜 대이작도 지형의 시험 항구', () => {
  it('방파제 옆에 뜬 배에서 내리면 윗길 건너편에 내려서지 않는다(예전 방식은 건너편에 내리는 경우가 있었다)', () => {
    let tries = 0;
    let landed = 0;
    let across = 0;
    let oldAcross = 0;
    let lost = 0;
    for (const lv of [4.03, 3, 2, 1, 0])
      for (let sm = 2; sm <= 44; sm += 3)
        for (const side of [1, -1])
          for (const off of [4, 6, 9, 12, 16, 22]) {
            const c = alongReal(sm);
            const x = c.x + c.lx * side * off;
            const z = c.z + c.lz * side * off;
            if (lv - HR.heightAt(x, z) < DRAFT) continue; // 배가 뜨는 자리만
            if (HR.raisedAt(x, z) > -Infinity) continue; // 더미 위는 따로 본다
            tries++;
            // 예전 방식: 내리지 않는 자리만 빼고 가장 가까운 마른 땅을 고른다
            const old = findDry((qx, qz) => (HR.keepOut(qx, qz) ? 99 : lv - HR.heightAt(qx, qz)), x, z, WALK.landRange);
            if (old && crossesCrest([shapeReal], x, z, old.x, old.z)) oldAcross++;
            const { s } = session(HR, meta.size, lv);
            placeBoat(s, x, z);
            if (s.evalAct() !== 'land') {
              if (old) lost++;
              continue;
            }
            expect(s.doAct()).toBe('land');
            landed++;
            expect(s.mode).toBe('walk');
            if (crossesCrest([shapeReal], x, z, s.pl.x, s.pl.z)) across++;
          }
    // 잰 값을 못 박는다: 360번 가운데 337번 내렸고 윗길 건너편에 내린 것은 0번(예전 방식은 34번). 내릴 곳을 잃은 것은 1번.
    expect({ tries, landed, across, oldAcross, lost }).toEqual({ tries: 360, landed: 337, across: 0, oldAcross: 34, lost: 1 });
  }, 60000);
});


describe('전용 잔교가 함께 있는 시험 항구: 기존 방파제 동작 유지', () => {
  const surface = (x: number, z: number) => Math.max(surfaceHeight(T, hf.size, hf.size / (hf.n - 1), x, z), HR.raisedAt(x, z));
  const pier: PierAccess = { sites: buildPierSites(real.piers, surface, HR.heightAt, {
    limit: meta.size * .47, highWater: 4.03, blockedGround: HR.keepOut, harborPathBlocked: HR.boatPathBlocked,
  }), terrainSurface: surface };

  it('방파제 윗길에서 사람의 승선 경로를 조사하고 물 위에서 안전한 선체 자세를 고른다', () => {
    for (const along of [8, 16, 24, 34]) {
      const { s } = session(HR, meta.size, 4.03, pier);
      const p = alongReal(along);
      s.reset({ x: p.x + p.lx * 60, z: p.z + p.lz * 60, h: 0 });
      s.mode = 'walk';
      s.pl.x = p.x;
      s.pl.z = p.z;
      expect(s.displayAct()).toBe('board');
      expect(s.doAct()).toBe('board');
      expect(s.mode).toBe('boat');
      expect(HR.raisedAt(s.boat.x, s.boat.z)).toBe(-Infinity);
      expect(s.depthAt(s.boat.x, s.boat.z)).toBeGreaterThanOrEqual(DRAFT + WALK.boardMargin);
    }
  });

  it('선수·선미 충돌로 중심이 방파제에서 멀리 멈추더라도 방파제 안내를 보여 준다', () => {
    for (const side of [-1, 1]) {
      const { s, toasts } = session(HR, meta.size, 4.03, pier);
      const p = alongReal(20);
      const x = p.x + p.lx * side * 14, z = p.z + p.lz * side * 14;
      s.reset({ x, z, h: Math.atan2(p.x - x, p.z - z) });
      for (let i = 0; i < 400; i++) s.update(.05, { x: 0, y: 1 }, 0);
      expect(toasts.at(-1)).toBe(BOAT_T.breakwater);
      expect(s.depthAt(s.boat.x, s.boat.z)).toBeGreaterThanOrEqual(.6);
    }
  });
});
