import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { level, PROTOTYPE_MODEL } from '../tide';
import { makeHarbor } from '../world/harbor';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { headingFromBearing, toGamePlaces, type Places } from '../world/places';
import { findBerth, planTrip, PORT, PortTravel, portsOf, reopenAt, SeaGrid, type PortPlan, type PortSpec, type TripState } from './port-travel';
import { BOAT_LIMIT_FRAC } from './session';

/* ===== 꾸민 지형: 섬 A(선착장 앞에 얕은 둑으로 둘러싼 물웅덩이), 섬 B, 큰 바다 ===== */

const LIMIT = 600;
/** 섬 A: x −100~100, z −400~−200(남쪽 물가가 z = −200). 선착장은 뿌리 (0, −200)에서 남쪽(+z)으로 30 m */
const A: PortSpec = { id: 'a', name: 'A', root: [0, -200], end: [0, -170] };
/** 섬 B: x 300~400, z 200~300. 선착장은 서쪽 물가 (300, 250)에서 서쪽으로 30 m */
const B: PortSpec = { id: 'b', name: 'B', root: [300, 250], end: [270, 250] };
/** 섬 A 앞 웅덩이: 안쪽 x −60~60, z −200~−120(바닥 −6 m), 둘레 8 m 둑의 꼭대기가 −3 m. 물 높이 −2 m부터 배로 드나든다 */
const SILL = -3;

function terrain(x: number, z: number): number {
  if (x >= -100 && x <= 100 && z >= -400 && z <= -200) return 5;
  if (x >= 300 && x <= 400 && z >= 200 && z <= 300) return 5;
  if (x >= -60 && x <= 60 && z > -200 && z <= -120) return -6;
  if (x >= -68 && x <= 68 && z > -200 && z <= -112) return SILL;
  return -10;
}

const flat = (lv: number) => (): number => lv;
const state = (over: Partial<TripState> = {}): TripState => ({
  mode: 'boat',
  grounded: false,
  pushing: false,
  skipping: false,
  boat: { x: 200, z: 0 },
  t: 0,
  levelAt: flat(0),
  ...over,
});

/** 뱃머리 (sin h, cos h)가 선착장 뿌리를 향하는지 */
function facesRoot(p: { x: number; z: number; h: number }, port: PortSpec): number {
  const dx = port.root[0] - p.x;
  const dz = port.root[1] - p.z;
  const d = Math.hypot(dx, dz);
  return (Math.sin(p.h) * dx + Math.cos(p.h) * dz) / d;
}

function okPlan(plan: PortPlan | null): Extract<PortPlan, { ok: true }> {
  expect(plan?.ok).toBe(true);
  return plan as Extract<PortPlan, { ok: true }>;
}

describe('항구 바로 가기: 도착 자리(꾸민 지형)', () => {
  const grid = new SeaGrid(terrain, LIMIT);

  it('물이 넉넉하면 선착장 바로 옆(뿌리에 가장 가까운 칸, 선착장 선에서 3.5 m 넘게)에 닿고 뱃머리는 뿌리 쪽이다', () => {
    const plan = okPlan(planTrip(A, state(), grid));
    expect(plan.kind).toBe('beside');
    expect(plan.fromPier).toBeGreaterThan(PORT.clear);
    expect(plan.fromPier).toBeLessThanOrEqual(PORT.beside);
    expect(Math.hypot(plan.x - A.root[0], plan.z - A.root[1])).toBeLessThan(8);
    expect(terrain(plan.x, plan.z)).toBe(-6);
    expect(facesRoot(plan, A)).toBeGreaterThan(0.999);
    expect(plan.dist).toBeCloseTo(Math.hypot(plan.x - 200, plan.z), 6);
  });

  it('물이 빠져 웅덩이가 끊기면(둑 위 물이 1 m보다 얕으면) 웅덩이 밖, 배로 닿는 가장 가까운 곳에 닿는다(바깥)', () => {
    const plan = okPlan(planTrip(A, state({ levelAt: flat(-2.5) }), grid));
    expect(plan.kind).toBe('outside');
    // 둑 바깥(웅덩이 안이 아니다)이고 큰 바다 바닥
    expect(terrain(plan.x, plan.z)).toBe(-10);
    expect(Math.hypot(plan.x - A.root[0], plan.z - A.root[1])).toBeGreaterThan(68);
    expect(Math.hypot(plan.x - A.root[0], plan.z - A.root[1])).toBeLessThan(80);
    expect(facesRoot(plan, A)).toBeGreaterThan(0.999);
  });

  it('둑 위 물이 1 m를 넘으면 다시 웅덩이 안, 선착장 옆으로 닿는다', () => {
    expect(okPlan(planTrip(A, state({ levelAt: flat(-1.9) }), grid)).kind).toBe('beside');
  });

  it('도착 자리에서 선착장까지 곧은 길이 구조물에 막히면 그 칸은 쓰지 않는다', () => {
    const eastBlocked = (x0: number, _z0: number, x1: number, z1: number): boolean => x0 > 0 && x1 === 0 && z1 >= -200 && z1 <= -170;
    const plan = okPlan(planTrip(A, state(), grid, eastBlocked));
    expect(plan.x).toBeLessThan(0);
    expect(facesRoot(plan, A)).toBeGreaterThan(0.999);
  });

  it('지금 물이 넉넉해도 30분 뒤 물이 모자라는 칸은 쓰지 않는다', () => {
    // 지금 −4.6 m(웅덩이 바닥 −6 m에서 1.4 m), 30분 뒤 −5.2 m(0.8 m): 웅덩이 안은 안 되고, 바다(−10 m)는 된다
    const falling = (t: number): number => -4.6 - 1.2 * t;
    const b = findBerth({ port: A, lv: falling(0), lvLater: falling(PORT.laterH), grid, reach: null });
    expect(b).not.toBeNull();
    expect(terrain(b!.x, b!.z)).toBe(-10);
  });
});

describe('항구 바로 가기: 갈 수 없을 때(꾸민 지형)', () => {
  const grid = new SeaGrid(terrain, LIMIT);

  it('걷는 중·밀어내는 중·얹힘·시간 건너뛰기 중이면 까닭을 돌려준다(W-3)', () => {
    expect(planTrip(A, state({ mode: 'walk' }), grid)).toMatchObject({ ok: false, why: 'walking' });
    expect(planTrip(A, state({ pushing: true }), grid)).toMatchObject({ ok: false, why: 'pushing' });
    expect(planTrip(A, state({ grounded: true }), grid)).toMatchObject({ ok: false, why: 'grounded' });
    expect(planTrip(A, state({ skipping: true }), grid)).toMatchObject({ ok: false, why: 'skipping' });
    expect(planTrip(A, state({ missedOpen: true }), grid)).toMatchObject({ ok: false, why: 'missed' });
    // 거리는 선착장 바다 쪽 끝까지
    const p = planTrip(A, state({ mode: 'walk' }), grid);
    expect(p?.dist).toBeCloseTo(Math.hypot(0 - 200, -170 - 0), 6);
  });

  it('배가 이미 도착 자리에서 40 m 안이면 "이미 이 항구 앞"', () => {
    expect(planTrip(A, state({ boat: { x: 20, z: -180 } }), grid)).toMatchObject({ ok: false, why: 'here' });
  });

  it('배가 끊긴 웅덩이 안에 있으면 밖의 항구는 갈 수 없고, 물이 차올라 이어지는 때를 알려 준다', () => {
    // 물 높이가 시간마다 1 m씩 오른다: −3 m에서 시작해 둑 위 물이 1 m(물 높이 −2 m)가 되는 때는 약 60분 뒤
    const rising = (t: number): number => -3 + t;
    const plan = planTrip(B, state({ boat: { x: 30, z: -150 }, levelAt: rising }), grid);
    expect(plan).toMatchObject({ ok: false, why: 'pool' });
    const min = (plan as { reopenMin?: number | null }).reopenMin;
    expect(min).toBeGreaterThanOrEqual(58);
    expect(min).toBeLessThanOrEqual(62);
  });

  it('물이 더 차오르지 않으면 이어지는 때는 없다(null)', () => {
    const plan = planTrip(B, state({ boat: { x: 30, z: -150 }, levelAt: flat(-3) }), grid);
    expect(plan).toMatchObject({ ok: false, why: 'pool', reopenMin: null });
  });

  it('배는 큰 바다에 있는데 항구 둘레 400 m 안에 배로 닿는 곳이 없으면 "닿을 곳 없음"(cut)', () => {
    // 큰 땅(+5 m) 안의 호수(반지름 50 m)에 있는 선착장. 바다는 x > 450뿐이다
    const lake = (x: number, z: number): number => (x > 450 ? -10 : Math.hypot(x + 300, z - 300) < 50 ? -10 : 5);
    const L: PortSpec = { id: 'l', name: 'L', root: [-300, 350], end: [-300, 330] };
    const plan = planTrip(L, state({ boat: { x: 520, z: 0 } }), new SeaGrid(lake, LIMIT));
    expect(plan).toMatchObject({ ok: false, why: 'cut', reopenMin: null });
  });

  it('배 둘레 32 m 안에 배가 지나갈 칸이 없으면(아주 얕은 곳) 웅덩이와 같이 본다', () => {
    const shoal = (x: number, z: number): number => (Math.hypot(x - 200, z) < 60 ? -0.5 : terrain(x, z));
    const plan = planTrip(A, state({ boat: { x: 200, z: 0 } }), new SeaGrid(shoal, LIMIT));
    expect(plan).toMatchObject({ ok: false, why: 'pool' });
  });
});

describe('항구 바로 가기: 셈 다시 쓰기', () => {
  it('땅 높이는 한 번만 재고, 같은 칸·같은 물 높이에서는 거리만 새로 잰다', () => {
    let calls = 0;
    const counted = (x: number, z: number): number => {
      calls++;
      return terrain(x, z);
    };
    const travel = new PortTravel([A, B], counted, LIMIT);
    const levelAt = flat(0);
    const p1 = okPlan(travel.plan('a', state({ boat: { x: 200.4, z: 0 }, levelAt })));
    const once = calls;
    expect(once).toBeGreaterThanOrEqual(travel.grid.n * travel.grid.n);
    const p2 = okPlan(travel.plan('a', state({ boat: { x: 201.2, z: 0 }, levelAt })));
    expect(calls - once).toBeLessThan(10);
    expect([p2.x, p2.z]).toEqual([p1.x, p1.z]);
    expect(p2.dist).toBeCloseTo(Math.hypot(p1.x - 201.2, p1.z), 6);
    expect(travel.plan('none', state())).toBeNull();
  });

  it('[이 항구로 가기]를 누른 순간(fresh)에는 앞의 셈을 쓰지 않는다', () => {
    let lv = -1.9998;
    const travel = new PortTravel([A], terrain, LIMIT);
    const levelAt = (): number => lv;
    expect(okPlan(travel.plan('a', state({ levelAt }))).kind).toBe('beside');
    lv = -2.0002; // 0.001 m와 0.025 m의 같은 표시 칸에서도 물길은 끊긴다
    expect(okPlan(travel.plan('a', state({ levelAt }), true)).kind).toBe('outside');
  });

  it('선착장 자료에서 바다 쪽 끝을 셈한다(방위 0 = 북쪽 = −z)', () => {
    const ports = portsOf({ piers: [{ id: 'p', name: 'P', x: 10, z: 20, dirDeg: 90, len: 30 }] } as unknown as Places);
    expect(ports[0].root).toEqual([10, 20]);
    expect(ports[0].end[0]).toBeCloseTo(40, 6);
    expect(ports[0].end[1]).toBeCloseTo(20, 6);
    expect(portsOf(null)).toEqual([]);
  });
});

describe('항구 자료·물길·도착 경계', () => {
  const local: PortSpec = { id: 'port', name: '항구', root: [0, 0], end: [0, 12] };
  const localState = state({ boat: { x: 60, z: 40 } });

  it('북쪽·대각선·자료 없음과 중복/잘못된 선착장을 검증하고 원본을 바꾸지 않는다', () => {
    const north = { id: 'north', name: '북쪽', x: 2, z: 3, dirDeg: 0, len: 20 };
    const diagonal = { ...north, id: 'diag', dirDeg: 45 };
    const gp = { piers: [north, diagonal, { ...north, id: 'bad', len: 0 }, { ...north, id: 'bad-dir', dirDeg: 360 }] };
    const original = JSON.stringify(gp);
    const list = portsOf(gp);
    expect(JSON.stringify(gp)).toBe(original);
    expect(list.map((p) => p.id)).toEqual(['north', 'diag']);
    expect(list[0].end).toEqual([2, -17]);
    expect(list[1].end[0]).toBeCloseTo(2 + Math.sqrt(200));
    expect(list[1].end[1]).toBeCloseTo(3 - Math.sqrt(200));
    expect(portsOf({ piers: [north, north] })).toEqual([]);
    expect(portsOf(undefined)).toEqual([]);
    expect(portsOf({ piers: [] })).toEqual([]);
  });

  it('실제 자료는 권역별 3·1·0곳이고 게임 길이를 한 번만 변환한다', () => {
    for (const [name, count] of [['ijak', 3], ['practice-sea', 1]] as const) {
      const source: Places = JSON.parse(readFileSync(`public/terrain/${name}.places.json`, 'utf8'));
      const { scale }: HeightfieldMeta = JSON.parse(readFileSync(`public/terrain/${name}.json`, 'utf8'));
      const list = portsOf(toGamePlaces(source, scale));
      expect(list).toHaveLength(count);
      for (const p of list) expect(Math.hypot(p.end[0] - p.root[0], p.end[1] - p.root[1])).toBeCloseTo(source.piers.find((q) => q.id === p.id)!.len * scale);
    }
    // piers가 없는 권역의 실제 형태
    expect(portsOf({} as Pick<Places, 'piers'>)).toEqual([]);
  });

  it('연결 수심은 정확히 1.0 m부터 허용한다', () => {
    const grid = new SeaGrid(() => 0, 8);
    expect(grid.reach(0.99, 0, 0)).toBeNull();
    expect(grid.reach(1, 0, 0)?.count).toBe(25);
    expect(grid.reach(1.01, 0, 0)?.count).toBe(25);
  });

  it('배 주변의 실제 반경 32 m를 지키고 대각선 모서리는 반경에 넣지 않는다', () => {
    const grid = new SeaGrid((x) => x >= 32 ? -1 : -0.8, 40);
    const start = grid.startCell(0, 0, 0);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(grid.center(start)).toEqual([32, 0]);
    expect(grid.startCell(0, -0.01, 0)).toBe(-1);
    const diagonal = new SeaGrid((x, z) => x >= 24 && z >= 24 ? -1 : -0.8, 40);
    expect(diagonal.startCell(0, 0, 0)).toBe(-1);
    expect(grid.startCell(0, 40.01, 0)).toBe(-1);
  });

  it('스냅과 4방향 탐색은 칸 사이에 있는 좁은 둑도 지나가지 않는다', () => {
    const grid = new SeaGrid((x) => Math.abs(x - 2) < 0.1 ? 0 : -6, 12);
    const reach = grid.reach(0, -4, 0)!;
    expect(reach.mark[grid.colOf(0) * grid.n + grid.colOf(4)]).toBe(0);
    const across = new SeaGrid((x) => x >= 4 ? -10 : Math.abs(x - 2) < 0.6 ? 0 : -0.8, 32);
    expect(across.startCell(0, 0, 0)).toBe(-1);
  });

  it('대각선으로만 닿는 물길과 행 끝의 다음 줄을 연결하지 않는다', () => {
    const diagonal = new SeaGrid((x, z) => x < 0 && z < 0 || x > 0 && z > 0 ? -5 : 1, 8);
    const reach = diagonal.reach(0, -4, -4)!;
    expect(reach.count).toBe(4);
    expect(reach.mark[diagonal.colOf(4) * diagonal.n + diagonal.colOf(4)]).toBe(0);
    const wrapped = new SeaGrid((x, z) => x === 8 && z === -8 || x === -8 && z === -4 ? -5 : 1, 8);
    expect(wrapped.reach(0, 8, -8)?.count).toBe(1);
  });

  it('실행 확정은 같은 수위라도 이미 계산한 방파제 연결을 다시 검사한다', () => {
    let closed = false;
    const grid = new SeaGrid(() => -5, 12);
    const blocker = (x0: number, _z0: number, x1: number): boolean => closed && (x0 < 2) !== (x1 < 2);
    expect(grid.reach(0, -4, 0, blocker)?.count).toBe(49);
    closed = true;
    expect(grid.reach(0, -4, 0, blocker, true)?.count).toBe(28);
  });

  it.each([1.29, 1.3, 1.31])('현재 수심 %s m의 경계', (lv) => {
    expect(!!findBerth({ port: local, lv, lvLater: 0.9, grid: new SeaGrid(() => 0, 8), reach: null }))
      .toBe(lv >= 1.3);
  });

  it.each([0.89, 0.9, 0.91])('30분 뒤 수심 %s m의 경계', (lvLater) => {
    expect(!!findBerth({ port: local, lv: 1.3, lvLater, grid: new SeaGrid(() => 0, 8), reach: null }))
      .toBe(lvLater >= 0.9);
  });

  it.each([3.49, 3.5, 3.51, 399.99, 400, 400.01])('잔교 이격과 뿌리 거리 %s m의 경계', (d) => {
    const port = { ...local, root: [d, 0] as [number, number], end: [d, 4] as [number, number] };
    const grid = new SeaGrid((x, z) => x === 0 && z === 0 ? -5 : 3, 8);
    expect(!!findBerth({ port, lv: 0, lvLater: 0, grid, reach: null })).toBe(d > 3.5 && d <= 400);
  });

  it('바로 옆은 선착장 선분 거리 15 m까지, 더 먼 칸은 떨어진 곳이다', () => {
    // 한 후보만 남기도록 허용 함수를 사용한다. 선택된 칸의 거리 자체는 반올림하지 않는다.
    const grid = new SeaGrid(() => -10, 64);
    for (const d of [14.99, 15, 15.01]) {
      const port: PortSpec = { ...local, root: [d, 0], end: [d, 12] };
      const plan = planTrip(port, localState, grid, undefined, (x, z) => x === 0 && z === 0);
      expect(plan).toMatchObject({ ok: true, fromPier: d, kind: d <= 15 ? 'beside' : 'off' });
    }
  });

  it('도착 후보가 없을 때만 도달 비율 50% 미만을 웅덩이로 판정한다', () => {
    const port: PortSpec = { ...local, root: [550, 0], end: [550, 12] };
    const s = state({ boat: { x: -550, z: 0 } });
    const half = new SeaGrid((x) => Math.abs(x) >= 450 ? -10 : 3, 600);
    expect(planTrip(port, s, half)).toMatchObject({ ok: false, why: 'cut' });
    const smaller = new SeaGrid((x) => x <= -500 || x >= 450 ? -10 : 3, 600);
    expect(planTrip(port, s, smaller)).toMatchObject({ ok: false, why: 'pool' });
  });

  it('정해진 칸에서 39.99 m는 이미 앞, 40 m부터는 이동 가능', () => {
    const grid = new SeaGrid(() => -10, 64);
    const p = okPlan(planTrip(local, localState, grid));
    for (const distance of [39.99, 40, 40.01]) {
      const plan = planTrip(local, { ...localState, boat: { x: p.x + distance, z: p.z } }, grid);
      if (distance < PORT.here) expect(plan).toMatchObject({ ok: false, why: 'here' });
      else expect(plan?.ok).toBe(true);
    }
  });

  it('유효하지 않은 위치·시각·수위·ID는 셈 결과가 없으며 잘못된 권역 밖으로 가지 않는다', () => {
    const travel = new PortTravel([local, { ...local, id: 'dup' }, { ...local, id: 'dup' }], () => -10, 64);
    expect(travel.plan('invalid', localState)).toBeNull();
    expect(travel.plan('dup', localState)).toBeNull();
    for (const patch of [
      { boat: { x: 65, z: 0 } }, { boat: { x: Infinity, z: 0 } },
      { t: NaN }, { levelAt: flat(NaN) }, { levelAt: (t: number) => t === 0 ? 0 : NaN },
    ]) expect(travel.plan(local.id, { ...localState, ...patch })).toBeNull();
  });

  it('같은 현재 수위라도 30분 뒤 썰물일 때 전에 선택한 칸을 사용하지 않는다', () => {
    const travel = new PortTravel([local], () => 0, 64);
    const levelAt = (t: number) => t === 0 || t === 1 ? 1.3 : t < 1 ? 1 : 0.8;
    expect(travel.plan(local.id, { ...localState, t: 0, levelAt })?.ok).toBe(true);
    expect(travel.plan(local.id, { ...localState, t: 1, levelAt })?.ok).toBe(false);
  });

  it('재개 시각은 30분 뒤 수심까지 충족하는 첫 분이어야 한다', () => {
    const grid = new SeaGrid(() => 0, 64);
    const levelAt = (t: number): number => t >= 0.5 && t < 0.6 ? 1.4 : t >= 1 && t < 1.1 ? 0.8 : t >= 2 ? 1.4 : 1;
    const t = reopenAt(local, { ...localState, levelAt }, grid);
    expect(t).toBe(2);
    expect(planTrip(local, { ...localState, levelAt, t: t! }, grid)?.ok).toBe(true);
  });

  it('재개 시각에 하선 가능 콜백도 검증하고 비단조적인 첫 가능 분을 놓치지 않는다', () => {
    const grid = new SeaGrid(() => -10, 64);
    const t = reopenAt(local, localState, grid, undefined, (_x, _z, _h, _lv, _later, when) => when !== undefined && when >= 0.25 && when < 0.3);
    expect(t).toBe(0.25);
  });

  it('미리보기에서 시간별 하선 판정을 재확인해 같은 수위라도 새로 막힌 칸을 쓰지 않는다', () => {
    const travel = new PortTravel([local], () => -10, 64, undefined,
      (_x, _z, _h, _lv, _later, t) => (t ?? 0) < 0.1 || (t ?? 0) >= 0.2);
    expect(travel.plan(local.id, localState)?.ok).toBe(true);
    expect(travel.plan(local.id, { ...localState, t: 0.1 })?.ok).toBe(false);
    expect(travel.plan(local.id, { ...localState, t: 0.2 })?.ok).toBe(true);
  });
});

/* ===== 실제 대이작 권역 지형(public/terrain/ijak.*)과 방파제 ===== */

describe('항구 바로 가기: 대이작 권역 실제 지형', () => {
  const source: Places = JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8'));
  const meta: HeightfieldMeta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8'));
  const raw = readFileSync('public/terrain/ijak.u16');
  const hf = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), meta.hmin, meta.hmax));
  const gp = toGamePlaces(source, meta.scale);
  const harbor = makeHarbor(gp, (x, z) => hf.heightAt(x, z));
  const limit = hf.size * BOAT_LIMIT_FRAC;
  const travel = new PortTravel(portsOf(gp), harbor.heightAt, limit, harbor.boatPathBlocked);
  const lvAt = (t: number): number => level(PROTOTYPE_MODEL, t);
  const start = { x: gp.start.x, z: gp.start.z, h: headingFromBearing(gp.start.heading) };

  /** 첫 15일 안에서 물 높이가 target을 지나는 첫 때(falling이면 빠질 때, 아니면 들 때) */
  function crossing(target: number, falling: boolean): number {
    for (let t = 0; t < 360; t += 0.01) {
      const a = lvAt(t);
      const b = lvAt(t + 0.01);
      if ((a - target) * (b - target) <= 0 && b < a === falling) return t;
    }
    throw new Error('no crossing');
  }
  function extreme(sign: 1 | -1): number {
    let best = 0;
    for (let t = 0; t < 360; t += 0.02) if (sign * lvAt(t) > sign * lvAt(best)) best = t;
    return best;
  }
  const TIMES: [string, number][] = [
    ['가장 낮은 물', extreme(-1)],
    ['−3 m 빠지는 중', crossing(-3, true)],
    ['−2 m 빠지는 중', crossing(-2, true)],
    ['0 m 빠지는 중', crossing(0, true)],
    ['+2 m 빠지는 중', crossing(2, true)],
    ['0 m 드는 중', crossing(0, false)],
    ['가장 높은 물', extreme(1)],
  ];

  it('선착장 세 곳(대이작, 소이작, 승봉도)이 닻 자리가 된다', () => {
    expect(travel.ports.map((p) => p.id)).toEqual(['ijak-pier', 'soijak-pier', 'seungbong-pier']);
  });

  const combinations = TIMES.flatMap(([name, t]) => travel.ports.map((port) => ({ name, t, port })));
  it.each(combinations)('$name / $port.id: 시작 자리에서 갈 수 있고 수심·연결·방향 조건을 지킨다', ({ t, port }) => {
    const plan = okPlan(travel.plan(port.id, { ...state({ t, levelAt: lvAt }), boat: start }, true));
    expect(Math.hypot(plan.x - port.root[0], plan.z - port.root[1])).toBeLessThanOrEqual(PORT.radius);
    expect(lvAt(t) - harbor.heightAt(plan.x, plan.z)).toBeGreaterThanOrEqual(PORT.needNow);
    expect(lvAt(t + PORT.laterH) - harbor.heightAt(plan.x, plan.z)).toBeGreaterThanOrEqual(PORT.needLater);
    expect(plan.fromPier).toBeGreaterThan(PORT.clear);
    expect(facesRoot(plan, port)).toBeGreaterThan(0.999);
  });

  it('가장 낮은 물에는 대이작·소이작 선착장 앞바다가 끊겨 바깥에 닿고, 승봉도는 끊기지 않는다', () => {
    const t = TIMES[0][1];
    const kinds = travel.ports.map((port) => okPlan(travel.plan(port.id, { mode: 'boat', grounded: false, pushing: false, skipping: false, boat: start, t, levelAt: lvAt }, true)).kind);
    expect(kinds).toEqual(['outside', 'outside', 'off']);
  });

  it('가장 높은 물에는 세 곳 모두 선착장 바로 옆(15 m 안)에 닿는다', () => {
    const t = TIMES[6][1];
    for (const port of travel.ports) expect(okPlan(travel.plan(port.id, { mode: 'boat', grounded: false, pushing: false, skipping: false, boat: start, t, levelAt: lvAt }, true)).kind).toBe('beside');
  });

  it('가장 낮은 물에 대이작 선착장 앞 웅덩이에 있는 배는 승봉도로 갈 수 없고, 물이 차올라 이어지는 때를 알려 준다', () => {
    const t = TIMES[0][1];
    // 웅덩이 안의 뜨는 자리: 물이 넉넉할 때의 대이작 도착 자리(선착장 옆)
    const high = okPlan(travel.plan('ijak-pier', { mode: 'boat', grounded: false, pushing: false, skipping: false, boat: start, t: TIMES[6][1], levelAt: lvAt }, true));
    const plan = travel.plan('seungbong-pier', { mode: 'boat', grounded: false, pushing: false, skipping: false, boat: { x: high.x, z: high.z }, t, levelAt: lvAt }, true);
    expect(plan).toMatchObject({ ok: false });
    const why = (plan as { why: string }).why;
    expect(['pool', 'cut']).toContain(why);
    const min = (plan as { reopenMin?: number | null }).reopenMin!;
    expect(min).toBeGreaterThan(0);
    // 그때가 되면 실제로 갈 수 있다(1분 늦게 보면 확실히)
    const later = travel.plan('seungbong-pier', { mode: 'boat', grounded: false, pushing: false, skipping: false, boat: { x: high.x, z: high.z }, t: t + (min + 1) / 60, levelAt: lvAt }, true);
    expect(later?.ok).toBe(true);
  });

  it('권역 계산과 셈 재사용의 실행 시간을 기록한다', () => {
    const t = TIMES[3][1];
    const measured = new PortTravel(portsOf(gp), harbor.heightAt, limit, harbor.boatPathBlocked);
    const s = { ...state({ t, levelAt: lvAt }), boat: start };
    const p0 = performance.now();
    measured.grid.warm();
    const warmMs = performance.now() - p0;
    const p1 = performance.now();
    expect(measured.plan('ijak-pier', s)?.ok).toBe(true);
    const firstMs = performance.now() - p1;
    const p2 = performance.now();
    for (let k = 0; k < 10; k++) expect(measured.plan('ijak-pier', s)?.ok).toBe(true);
    const repeatMs = (performance.now() - p2) / 10;
    const p3 = performance.now();
    for (const port of measured.ports) expect(measured.plan(port.id, s, true)?.ok).toBe(true);
    const freshMs = (performance.now() - p3) / measured.ports.length;
    console.info('port-travel 성능(ms)', { warmMs, firstMs, repeatMs, freshMs });
    // 실행 환경에 따라 시간이 달라진다. 실제 수치를 기록하며 결과 검증을 시간 제한으로 대체하지 않는다.
    expect([warmMs, firstMs, repeatMs, freshMs].every(Number.isFinite)).toBe(true);
  }, 20_000);
});

describe('validated deck return poses',()=>{
  const dock={x:3.6,z:-173,h:0};
  it('uses the same connected berth in preview and on arrival, only when requested',()=>{
    let active=false;
    const travel=new PortTravel([A],terrain,LIMIT,undefined,()=>true,id=>active&&id===A.id?[dock]:undefined);
    const before=travel.plan(A.id,state());
    expect(before).toMatchObject({ok:true,kind:'beside'});
    active=true;
    const shown=travel.plan(A.id,state());
    expect(shown).toMatchObject({ok:true,kind:'beside',...dock});
    expect(travel.plan(A.id,state(),true)).toEqual(shown);
    active=false;
    expect(travel.plan(A.id,state())).toEqual(before);
    expect(before).not.toEqual(shown);
  });
  it('never turns an unsafe, disconnected or invalid pose into a deck arrival',()=>{
    for(const s of [state(),state({levelAt:flat(-3.8)}),state({mode:'walk'})]){
      const allowed=(x:number)=>x!==dock.x;
      const ordinary=new PortTravel([A],terrain,LIMIT,undefined,allowed).plan(A.id,s);
      const travel=new PortTravel([A],terrain,LIMIT,undefined,allowed,()=>[
        {...dock,x:NaN},{...dock,x:3.4},dock,{...dock,x:200},
      ]);
      expect(travel.plan(A.id,s,true)).toEqual(ordinary);
    }
    const disconnected=state({levelAt:flat(-3.8)});
    const travel=new PortTravel([A],terrain,LIMIT,undefined,()=>true,()=>[dock]);
    expect(travel.plan(A.id,disconnected)).toMatchObject({ok:true,kind:'outside'});
  });
});

describe('사다리 전용 항구의 바로가기', () => {
  const Z: PortSpec = {id:'ladder',name:'Ladder',root:[0,0],end:[0,70]};
  const pose = {x:3.6,z:67,h:0};
  const boat = {x:100,z:100};
  it('일반 격자 방향 대신 검증된 접안 방향을 쓰고 확정 시 다시 검사한다', () => {
    const seen: number[] = [];
    let allowed = true;
    const travel = new PortTravel([Z],()=>-10,150,undefined,
      (x,z,h)=>{seen.push(h);return allowed && x===pose.x && z===pose.z && h===pose.h;},
      undefined,()=>[pose]);
    const s=state({boat});
    expect(travel.plan(Z.id,s)).toMatchObject({ok:true,kind:'beside',...pose,fromPier:3.6});
    expect(seen).toEqual([0]);
    allowed=false;
    expect(travel.plan(Z.id,s,true)).toMatchObject({ok:false,why:'berth'});
    expect(seen).toEqual([0,0]);
  });
  it('하선 불가 시 후보당 한 번만 검사하고 미래의 전역 탐색을 하지 않는다', () => {
    let calls=0, levels=0, heights=0;
    const travel=new PortTravel([Z],()=>{heights++;return -10;},150,undefined,()=>{calls++;return false;},undefined,()=>[pose]);
    const s=state({boat,levelAt:()=>{levels++;return 0;}});
    expect(travel.plan(Z.id,s)).toMatchObject({ok:false,why:'berth'});
    expect(calls).toBe(1);
    expect(levels).toBeLessThan(10);
    expect(heights).toBe(0);
    expect(travel.plan(Z.id,{...s,mode:'walk'})).toMatchObject({ok:false,why:'walking'});
    expect(calls).toBe(1);
  });
  it('검증된 접안 자세라도 막힌 물길은 건너지 않는다', () => {
    const travel=new PortTravel([Z],(x)=>x>=40&&x<=60?5:-10,150,undefined,()=>true,undefined,()=>[pose]);
    expect(travel.plan(Z.id,state({boat}))).toMatchObject({ok:false,why:'pool'});
  });
  it('비어 있거나 선착장과 겹치는 후보는 허용하지 않는다', () => {
    for (const poses of [[],[{...pose,x:0}]]) {
      const travel=new PortTravel([Z],()=>-10,150,undefined,()=>true,undefined,()=>poses);
      expect(travel.plan(Z.id,state({boat}))).toMatchObject({ok:false,why:'berth'});
    }
  });
});
