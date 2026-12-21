import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { StampBook } from '../journal/stamps';
import { surfaceHeight } from '../render/coastal-grid';
import { level, PROTOTYPE_MODEL, type TideModel } from '../tide';
import { makeHarbor } from '../world/harbor';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { buildPierSites } from '../world/pier-plan';
import { headingFromBearing, isNoLanding, toGamePlaces, type Places } from '../world/places';
import { DRAFT, isGrounded } from './boat';
import { GameClock } from './clock';
import { PORT, PortTravel, portsOf } from './port-travel';
import { BOAT_LIMIT_FRAC, PlaySession, type PlayConfig } from './session';

const idle = { x: 0, y: 0 };
const model: TideModel = { z0: 4, terms: [] };
const shore = (_x: number, z: number) => z < 0 ? 0.5 : z < 3 ? 2 + 3.1 * z / 3 : 5.1;
const sites = buildPierSites([{ id: 'practice-pier', name: '연습 선착장', x: 0, z: 0, len: 30, dirDeg: 0 }],
  shore, shore, { limit: 94 });

function setup(overrides: Partial<PlayConfig> = {}) {
  const clock = new GameClock(0, 60);
  const stamps = new StampBook();
  const events = { toast: vi.fn(), tone: vi.fn(), warn: vi.fn(), missed: vi.fn(),
    formNotice: vi.fn(), formBeat: vi.fn() };
  const cfg: PlayConfig = { model, clock, stamps, events, size: 200, bar: null, heightAt: shore,
    formEnabled: true, pier: { sites, terrainSurface: shore }, ...overrides };
  const play = new PlaySession(cfg);
  play.reset({ x: 25, z: -40, h: Math.PI });
  return { play, cfg, clock: cfg.clock, stamps: cfg.stamps, events };
}

type Fixture = ReturnType<typeof setup>;

function visibleState(f: Fixture) {
  const { play, clock, stamps, events } = f;
  return {
    mode: play.mode, boat: structuredClone(play.boat), person: { ...play.pl }, plAngle: play.plAngle,
    form: structuredClone(play.form), formUsed: play.formUsed, lastApproachSpeed: play.lastApproachSpeed,
    uiLock: play.uiLock, missed: play.missedOpen, warn: play.warnOn, lv: play.lv, rt: play.rt,
    mooring: play.mooring, support: play.walkSupport, t: clock.t, comp: clock.comp, skipping: clock.skipping,
    stamps: [...stamps.all()], events: Object.values(events).map(e => e.mock.calls.length),
  };
}

describe('항구 이동의 세션 검증과 원자적 반영', () => {
  it('잠겨 있는 동안 배와 사람을 안전한 새 자리에 옮기고 정지한 뒤 실제 해변 하선을 할 수 있다', () => {
    const f = setup();
    const { play, clock, stamps } = f;
    stamps.load([{ id: 'test', title: '기록', clock: '03:00', level: 3 }]);
    play.boat.v = 12;
    play.form.p = 1;
    play.form.dir = -1;
    play.boat.anchored = true;
    play.uiLock = true;
    const oldT = clock.t;
    expect(play.relocate(40, -6, 0)).toBe(true);
    expect(play.boat).toEqual({ x: 40, z: -6, h: 0, v: 0, grounded: false, anchored: false, push: null });
    expect(play.pl).toEqual({ x: 40, z: -6, yaw: 0 });
    expect(play.plAngle).toBe(0);
    expect(play.form).toMatchObject({ p: 0, dir: 0 });
    expect(play.formEnabled).toBe(true);
    expect(play.mode).toBe('boat');
    expect(play.uiLock).toBe(true);
    expect(play.evalAct()).toBeNull();
    expect(clock.t).toBe(oldT);
    expect(clock.comp).toBe(60);
    expect(stamps.all()).toHaveLength(1);
    play.uiLock = false;
    expect(play.displayAct()).toBe('land');
    expect(play.doAct()).toBe('land');
    expect(play.mode).toBe('walk');
    expect(play.displayAct()).toBe('board');
    expect(play.doAct()).toBe('board');
    expect(play.mode).toBe('boat');
    play.update(.25, { x: 0, y: 1 }, 0);
    expect(play.boat.v).toBeGreaterThan(0);
  });

  it.each([
    ['걷는 중', (f: Fixture) => { f.play.mode = 'walk'; }],
    ['얹힘', (f: Fixture) => { f.play.boat.grounded = true; }],
    ['밀어내는 중', (f: Fixture) => { f.play.boat.push = { x0: 25, z0: -40, x1: 25, z1: -60, k: 0 }; }],
    ['놓침', (f: Fixture) => { f.play.missedOpen = true; }],
    ['시간 건너뛰기', (f: Fixture) => { f.clock.skipTo(f.clock.t + 3); }],
  ] as const)('%s에는 시계, 경고, 선체, 사람과 기록을 모두 그대로 둔다', (_label, set) => {
    const f = setup();
    set(f);
    f.play.boat.v = 2;
    f.play.form.p = .35;
    f.play.form.dir = 1;
    const before = visibleState(f);
    expect(f.play.relocate(40, -6, 0)).toBe(false);
    expect(visibleState(f)).toEqual(before);
  });

  it('깊다고 표시됐지만 최신 수위에서 출발 중심이 얹혔으면 이동하지 않는다', () => {
    const f = setup();
    f.cfg.heightAt = (x, z) => x === 25 && z === -40 ? 4 : shore(x, z);
    expect(f.play.boat.grounded).toBe(false);
    const before = visibleState(f);
    expect(f.play.relocate(40, -6, 0)).toBe(false);
    expect(visibleState(f)).toEqual(before);
  });

  it('카드의 도착 후보가 최신 썰물에는 불안전하면 선체 상태, 표시 수위와 시계는 그대로 둔다', () => {
    const f = setup({ model: PROTOTYPE_MODEL });
    f.cfg.heightAt = (x, z) => x < 30 ? -10 : shore(x, z);
    expect(f.play.canRelocateTo(40, -6, 0)).toBe(true);
    f.clock.t = 6.15;
    expect(f.play.lv).toBeCloseTo(4.03); // 아직 화면의 이전 조건
    expect(isGrounded(level(PROTOTYPE_MODEL, f.clock.t) - f.cfg.heightAt(f.play.boat.x, f.play.boat.z))).toBe(false);
    const before = visibleState(f);
    expect(f.play.relocate(40, -6, 0)).toBe(false);
    expect(visibleState(f)).toEqual(before);
  });

  it.each([
    ['NaN', Number.NaN, -6, 0],
    ['Infinity', 40, -6, Infinity],
    ['경계 밖', 95, -6, 0],
    ['선체 모서리 경계 밖', 93.5, -6, 0],
    ['육지', 35, 10, 0],
    ['잔교 충돌', 0, -20, 0],
    ['해변 하선 없음', 45, -92, 0],
  ] as const)('%s 후보는 거부되고 원래 배와 캐시된 상태가 유지된다', (_label, x, z, h) => {
    const f = setup();
    const before = visibleState(f);
    expect(f.play.canRelocateTo(x, z, h)).toBe(false);
    expect(f.play.relocate(x, z, h)).toBe(false);
    expect(visibleState(f)).toEqual(before);
  });

  it('30분 뒤의 수심과 중심 외의 선체 부유를 확인하며 미리보기는 상태를 변경하지 않는다', () => {
    const f = setup();
    const { play } = f;
    const before = visibleState(f);
    expect(play.canRelocateTo(40, -6, 0, 4, 1.2)).toBe(false); // 중심 수심 .7m
    expect(play.canRelocateTo(40, -6, 0, 4, 4)).toBe(true);
    const toLand = sites[0].berths.find(b => b.side === 1)!;
    expect(toLand.enabled).toBe(true);
    expect(play.canRelocateTo(toLand.boat.x, toLand.boat.z, toLand.boat.h)).toBe(true);
    expect(visibleState(f)).toEqual(before);
    // 중심 수심이 충분해도 선수 아래의 얕은 지형이 있으면 도착하면 안 된다.
    f.cfg.heightAt = (x, z) => Math.abs(x - 40) < .2 && Math.abs(z + 2.8) < .2 ? 4 : shore(x, z);
    expect(play.canRelocateTo(40, -6, 0, 4, 4)).toBe(false);
  });

  it('실제 접안 하선·재승선은 유지하며 정해진 승하선 전환 중에는 이동하지 않는다', () => {
    const f = setup();
    const { play } = f;
    const berth = sites[0].berths.find(b => b.side === 1)!;
    expect(play.relocate(berth.boat.x, berth.boat.z, berth.boat.h)).toBe(true);
    expect(play.displayAct()).toBe('land');
    expect(play.doAct()).toBe('land');
    expect(play.mooring?.berth).toBe(berth);
    play.update(.2, idle, 0);
    expect(play.displayAct()).toBe('board');
    expect(play.doAct()).toBe('board');
    expect(play.mooring).toBeNull();
    const before = visibleState(f);
    expect(play.relocate(40, -6, 0)).toBe(false);
    expect(visibleState(f)).toEqual(before);
    play.update(.2, idle, 0);
    expect(play.relocate(40, -6, 0)).toBe(true);
    expect(play.mooring).toBeNull();
    expect(play.displayAct()).toBe('land');
    expect(play.actLabel('land')).not.toContain('선착장');
    expect(play.doAct()).toBe('land');
    expect(play.walkSupport.kind).toBe('ground');
  });

  it('내리지 않는 구역과 방파제 때문에 기존 하선 판정이 막히면 도착 후보도 거부한다', () => {
    const f = setup({ noLanding: () => true });
    expect(f.play.canRelocateTo(40, -6, 0)).toBe(false);
    f.cfg.noLanding = undefined;
    f.cfg.pathBlocked = (_x0, z0, _x1, z1) => z0 < 0 && z1 > 0;
    expect(f.play.canRelocateTo(40, -6, 0)).toBe(false);
  });
});

/* 현행 잔교·경사로·하선 정책으로 원본의 일곱 가지 물때마다 계획과 실행을 함께 검사한다. */
describe('대이작 실제 지형과 선착장 리마스터가 함께 적용된 도착 자리', () => {
  const source: Places = JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8'));
  const meta: HeightfieldMeta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8'));
  const raw = readFileSync('public/terrain/ijak.u16');
  const hf = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), meta.hmin, meta.hmax));
  const gp = toGamePlaces(source, meta.scale);
  const hAt = (x: number, z: number) => hf.heightAt(x, z);
  const harbor = makeHarbor(gp, hAt);
  const terrainSurface = (x: number, z: number) => Math.max(
    surfaceHeight(hAt, hf.size, hf.size / (hf.n - 1), x, z), harbor.raisedAt(x, z));
  const limit = hf.size * BOAT_LIMIT_FRAC;
  const highWater = PROTOTYPE_MODEL.z0 + PROTOTYPE_MODEL.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0);
  const noLanding = (x: number, z: number) => isNoLanding(gp.noLanding, x, z) || harbor.keepOut(x, z);
  const pierSites = buildPierSites(gp.piers, terrainSurface, harbor.heightAt,
    { highWater, limit, blockedGround: noLanding, harborPathBlocked: harbor.boatPathBlocked });
  const start = { x: gp.start.x, z: gp.start.z, h: headingFromBearing(gp.start.heading) };
  const ports = portsOf(gp);
  const lvAt = (t: number) => level(PROTOTYPE_MODEL, t);
  function crossing(target: number, falling: boolean): number {
    for (let t = 0; t < 360; t += .01) {
      const a = lvAt(t), b = lvAt(t + .01);
      if ((a - target) * (b - target) <= 0 && (b < a) === falling) return t;
    }
    throw new Error('no crossing');
  }
  function extreme(sign: 1 | -1): number {
    let best = 0;
    for (let t = 0; t < 360; t += .02) if (sign * lvAt(t) > sign * lvAt(best)) best = t;
    return best;
  }
  const times: [string, number][] = [
    ['최저', extreme(-1)], ['−3 m 썰물', crossing(-3, true)], ['−2 m 썰물', crossing(-2, true)],
    ['0 m 썰물', crossing(0, true)], ['+2 m 썰물', crossing(2, true)], ['0 m 밀물', crossing(0, false)],
    ['최고', extreme(1)],
  ];
  const f = setup({ model: PROTOTYPE_MODEL, size: hf.size, heightAt: harbor.heightAt, noLanding,
    pier: { sites: pierSites, terrainSurface }, pathBlocked: harbor.boatPathBlocked, gate: harbor.walkGate });
  const travel = new PortTravel(ports, harbor.heightAt, limit, harbor.boatPathBlocked,
    (x, z, h, lv, lvLater, t) => f.play.canRelocateTo(x, z, h, lv, lvLater, t));

  it.each(times.flatMap(([name, t]) => ports.map(port => [name, port.id, t, port] as const)))('%s %s: 선체 부유와 실제 하선 판정', (name, id, t, port) => {
    f.clock.t = t;
    f.play.reset(start);
    f.play.uiLock = false;
    const s = visibleState(f);
    const plan = travel.plan(port.id, { mode: 'boat', grounded: false, pushing: false, skipping: false,
      missedOpen: false, boat: start, t, levelAt: lvAt }, true);
    expect(visibleState(f)).toEqual(s);
    // 변경된 잔교·선체 판정을 통과하는 도착 칸만 사용한다.
    expect(plan?.ok, JSON.stringify({ port: port.id, t, plan })).toBe(true);
    if (!plan?.ok) return;
    if (process.env.PORT_TRAVEL_TEST_TRACE === '1') {
      const root = Math.hypot(plan.x - port.root[0], plan.z - port.root[1]);
      console.log(`${name} ${id} ${plan.kind}: 선착장까지 ${plan.fromPier.toFixed(1)} m, 뿌리까지 ${root.toFixed(1)} m`);
    }
    expect(Math.hypot(plan.x - port.root[0], plan.z - port.root[1])).toBeLessThanOrEqual(PORT.radius);
    expect(f.play.relocate(plan.x, plan.z, plan.h)).toBe(true);
    expect(f.play.boat).toMatchObject({ x: plan.x, z: plan.z, v: 0, anchored: false, grounded: false });
    expect(isGrounded(lvAt(t) - harbor.heightAt(plan.x, plan.z))).toBe(false);
    expect(lvAt(t + PORT.laterH) - harbor.heightAt(plan.x, plan.z)).toBeGreaterThanOrEqual(DRAFT + .2 - 1e-9);
    expect(f.play.evalAct()).toBe('land');
    expect(f.clock.t).toBe(t);
  });
});
