import { describe, expect, it } from 'vitest';
import { PROTOTYPE_MODEL, level } from '../tide';
import { StampBook } from '../journal/stamps';
import { GameClock } from './clock';
import { PlaySession, ROAD_NEAR, STAMP, STRUCT_NEAR_R, type PlayConfig, type PlayEvents } from './session';
import { BOAT_T, HUD_T, WALK_T } from '../ui/texts';

const SIZE = 2500;
const BAR = { x: -72.5, z: 272.5, crest: -2 };
const ROAD = { x: 768.75, z: -344.25, crest: -0.5 };

function make(opts: { t: number; at: { x: number; z: number }; road?: boolean; bar?: boolean }) {
  const clock = new GameClock(opts.t, 60, 6);
  const stamps = new StampBook();
  const toasts: string[] = [];
  const events: PlayEvents = { toast: (m) => toasts.push(m), tone: () => undefined, warn: () => undefined, missed: () => undefined };
  const s = new PlaySession({
    model: PROTOTYPE_MODEL,
    clock,
    heightAt: () => -12, // 어디나 깊은 바다
    size: SIZE,
    bar: opts.bar === false ? null : BAR,
    road: opts.road === false ? null : ROAD,
    stamps,
    events,
  });
  s.reset({ x: opts.at.x, z: opts.at.z, h: 0 });
  s.update(0.016, { x: 0, y: 0 }, 0);
  return { s, stamps, toasts, clock };
}

const LOW = 6.149; // 첫 썰물(−4.0 m)
const HIGH_T = 0; // 시작 무렵 높은 물(+3 m쯤)

describe('도장: 목섬 바닷길', () => {
  it('물이 꼭대기보다 낮고 가까우면 찍힌다', () => {
    expect(level(PROTOTYPE_MODEL, LOW)).toBeLessThan(ROAD.crest - 0.02);
    const { stamps, toasts } = make({ t: LOW, at: { x: ROAD.x - 100, z: ROAD.z + 50 } });
    expect(stamps.has(STAMP.roadFound.id)).toBe(true);
    expect(toasts.some((m) => m.includes('목섬 바닷길이 열렸어요'))).toBe(true);
  });

  it('한 번만 찍힌다', () => {
    const { s, stamps, toasts } = make({ t: LOW, at: { x: ROAD.x, z: ROAD.z } });
    const n = toasts.length;
    s.update(0.016, { x: 0, y: 0 }, 0);
    s.update(0.016, { x: 0, y: 0 }, 0);
    expect(toasts.length).toBe(n);
    expect(stamps.all().filter((x) => x.id === STAMP.roadFound.id).length).toBe(1);
  });

  it('멀면 찍히지 않는다', () => {
    const d = SIZE * ROAD_NEAR + 20;
    const { stamps } = make({ t: LOW, at: { x: ROAD.x - d, z: ROAD.z } });
    expect(stamps.has(STAMP.roadFound.id)).toBe(false);
  });

  it('물이 높으면(바닷길이 물에 잠겨 있으면) 가까워도 찍히지 않는다', () => {
    expect(level(PROTOTYPE_MODEL, HIGH_T)).toBeGreaterThan(ROAD.crest);
    const { stamps } = make({ t: HIGH_T, at: { x: ROAD.x, z: ROAD.z } });
    expect(stamps.has(STAMP.roadFound.id)).toBe(false);
  });

  it('바닷길 자료가 없으면 이 도장은 없다', () => {
    const { stamps } = make({ t: LOW, at: { x: ROAD.x, z: ROAD.z }, road: false });
    expect(stamps.has(STAMP.roadFound.id)).toBe(false);
  });

  it('풀등 발견 도장은 이전처럼: 물이 풀등 꼭대기보다 낮고 풀등 가까이일 때', () => {
    const near = make({ t: LOW, at: { x: BAR.x + 50, z: BAR.z } });
    expect(near.stamps.has(STAMP.barFound.id)).toBe(true);
    const high = make({ t: HIGH_T, at: { x: BAR.x, z: BAR.z } });
    expect(high.stamps.has(STAMP.barFound.id)).toBe(false);
  });

  it('도장 id가 서로 다르다', () => {
    const ids = [STAMP.barFound.id, STAMP.barTop.id, STAMP.roadFound.id];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('행동(밀어내기·내리기·오르기)과 건너뛰기 가드', () => {
  function makeSlope(opts: { t?: number; x?: number; z?: number; bar?: { x: number; z: number; crest: number } | null } = {}) {
    const clock = new GameClock(opts.t ?? 0, 60, 6);
    const stamps = new StampBook();
    const toasts: string[] = [];
    const events: PlayEvents = { toast: (m) => toasts.push(m), tone: () => undefined, warn: () => undefined, missed: () => undefined };
    // x < 0: 깊은 바다, x = 0: 물가, x > 0: 마른 땅 (물 높이 lv 기준 높이)
    const heightAt = (x: number, _z: number) => (x > 25 ? 2 : x * 0.08);
    const s = new PlaySession({
      model: PROTOTYPE_MODEL,
      clock,
      heightAt,
      size: 200,
      bar: opts.bar ?? null,
      road: null,
      stamps,
      events,
    });
    s.reset({ x: opts.x ?? -30, z: opts.z ?? 0, h: 0 });
    return { s, clock, stamps, toasts };
  }

  it('마른 땅 40 m 안에서 얹혔으면 내리기보다 밀어내기가 먼저다', () => {
    const { s } = makeSlope({ t: LOW, x: -50 }); // lv = -4.0, heightAt(-50) = -4.0 -> depth 0 < 0.63
    // 마른 땅(depth < -0.06)이 20 m 안에 있도록 지형 설정
    const clock = new GameClock(LOW, 60, 6);
    const s2 = new PlaySession({
      model: PROTOTYPE_MODEL,
      clock,
      heightAt: (x) => (x >= 10 ? -3.5 : x < -10 ? -6 : -4.2), // lv=-4: x=-5 -> depth 0.2(grounded), x=10 -> -0.5(dry, dist 15m)
      size: 400,
      bar: null,
      road: null,
      stamps: new StampBook(),
      events: { toast: () => undefined, tone: () => undefined, warn: () => undefined, missed: () => undefined },
    });
    s2.reset({ x: -5, z: 0, h: 0 });
    s2.update(0.016, { x: 0, y: 0 }, 0);
    expect(s2.boat.grounded).toBe(true);
    expect(s2.evalAct()).toBe('push');
    expect(s.evalAct()).not.toBe('board');
  });

  it('밀어내기 중에는 evalAct가 null이고, 내리기·오르기·다시 시작은 push와 grounded를 비운다', () => {
    const clock = new GameClock(LOW, 60, 6);
    const s = new PlaySession({
      model: PROTOTYPE_MODEL,
      clock,
      heightAt: (x) => (x >= 10 ? -3.5 : x <= -15 ? -7 : -4.2),
      size: 400,
      bar: null,
      road: null,
      stamps: new StampBook(),
      events: { toast: () => undefined, tone: () => undefined, warn: () => undefined, missed: () => undefined },
    });
    s.reset({ x: -5, z: 0, h: 0 });
    s.update(0.016, { x: 0, y: 0 }, 0);
    expect(s.doAct()).toBe('push');
    expect(s.boat.push).not.toBeNull();
    expect(s.evalAct()).toBeNull();

    // push 완료 전이라도 다시 시작하면 push/grounded가 정리된다
    s.restartFromBoat();
    expect(s.boat.push).toBeNull();
    expect(s.boat.grounded).toBe(false);

    // 물이 깊은 자리로 옮겨 내리기 → 오르기 때도 push/grounded가 정리된다
    s.boat.x = -12;
    s.boat.push = { x0: 0, z0: 0, x1: 99, z1: 99, k: 0.2 };
    s.boat.grounded = true;
    // force land directly via non-push state
    s.boat.push = null;
    s.boat.grounded = false;
    s.runMix = .8;
    expect(s.doAct()).toBe('land');
    expect(s.mode).toBe('walk');
    expect(s.runMix).toBe(0);
    // 인공적으로 push/grounded 잔여 상태 주입 후 board 시 정리 확인
    s.boat.push = { x0: 0, z0: 0, x1: 50, z1: 50, k: 0.3 };
    s.boat.grounded = true;
    s.pl.x = 5; // x=10에서 5m -> nearWater true
    s.runMix = .8;
    expect(s.doAct()).toBe('board');
    expect(s.mode).toBe('boat');
    expect(s.runMix).toBe(0);
    expect(s.running).toBe(false);
    expect(s.boat.push).toBeNull();
    expect(s.boat.grounded).toBe(false);
  });

  it('시간 건너뛰기 중에는 물이 들기 시작했다는 알림과 도장이 뜨지 않는다', () => {
    const { s, clock, stamps, toasts } = make({ t: LOW - 0.1, at: { x: ROAD.x, z: ROAD.z } });
    // 일단 LOW - 0.1로 이동(rt < 0)
    expect(s.rt).toBeLessThan(0);
    const stampsBefore = stamps.all().length;
    const toastsBefore = toasts.length;
    clock.skipTo(LOW + 0.5);
    expect(clock.skipping).toBe(true);
    // 건너뛰기를 진행시켜 rt < 0 -> rt > 0 전환과 LOW 통과
    for (let i = 0; i < 40 && clock.skipping; i++) {
      clock.advance(0.1);
      s.update(0.1, { x: 0, y: 0 }, 0);
    }
    expect(toasts.slice(toastsBefore)).not.toContain('물이 들기 시작했어요.');
    expect(stamps.all().length).toBe(stampsBefore);
  });

  it('놓침 화면이나 uiLock이 켜져 있으면 trySkip이 false를 돌려준다', () => {
    const { s, clock } = make({ t: LOW, at: { x: 0, z: 0 } });
    s.uiLock = true;
    expect(s.trySkip(clock.t + 1)).toBe(false);
    s.uiLock = false;
    s.missedOpen = true;
    expect(s.trySkip(clock.t + 1)).toBe(false);
  });
});

describe('내리지 않는 구역(noLanding)', () => {
  // 첫 썰물(lv ≈ −4.0 m): x ≥ 10은 마른 땅, x가 −15보다 작으면 깊은 물, 그 사이는 얕은 물
  const heightAt = (x: number) => (x >= 10 ? -3.5 : x <= -15 ? -7 : -4.2);
  const quiet: PlayEvents = { toast: () => undefined, tone: () => undefined, warn: () => undefined, missed: () => undefined };

  function makeShore(noLanding?: (x: number, z: number) => boolean) {
    const s = new PlaySession({
      model: PROTOTYPE_MODEL,
      clock: new GameClock(LOW, 60, 6),
      heightAt,
      size: 400,
      bar: null,
      road: null,
      noLanding,
      stamps: new StampBook(),
      events: quiet,
    });
    s.reset({ x: -20, z: 0, h: 0 }); // 깊은 물 위, 마른 땅까지 30 m
    return s;
  }

  it('기준: 구역이 없으면 가까운 마른 땅에 내릴 수 있다', () => {
    const s = makeShore();
    expect(s.evalAct()).toBe('land');
    expect(s.doAct()).toBe('land');
    expect(s.mode).toBe('walk');
    expect(s.pl.x).toBeGreaterThanOrEqual(10);
  });

  it('마른 땅이 모두 구역 안이면 [내리기]가 열리지 않고 배에 그대로 있다', () => {
    const s = makeShore((x) => x > 0);
    expect(s.evalAct()).toBeNull();
    expect(s.doAct()).toBeNull();
    expect(s.mode).toBe('boat');
    expect(s.actLabel(s.evalAct())).toBe(s.actLabel(null));
    expect(s.actLabel('land')).not.toBe(s.actLabel(null));
  });

  it('구역 밖의 마른 땅이 있으면 거기로만 내린다', () => {
    const s = makeShore((_x, z) => z > 0);
    expect(s.doAct()).toBe('land');
    expect(s.pl.z).toBeLessThanOrEqual(0);
    expect(s.pl.x).toBeGreaterThanOrEqual(10);
  });

  it('멀리 있는 구역은 내리기에 영향이 없다', () => {
    const s = makeShore((x, z) => Math.hypot(x - 5000, z) < 100);
    expect(s.evalAct()).toBe('land');
  });

  it('구역은 내릴 자리에만 쓰인다: 얹힌 배의 밀어내기는 그대로 열린다', () => {
    const s = makeShore(() => true);
    s.boat.grounded = true;
    expect(s.evalAct()).toBe('push');
    s.boat.grounded = false;
    expect(s.evalAct()).toBeNull();
  });

  it('구역 안의 물가에서는 걷는 사람이 없으므로, 내리지 못한 채 시간만 흘러도 놓침 화면이 뜨지 않는다', () => {
    const s = makeShore(() => true);
    for (let i = 0; i < 120; i++) s.update(0.5, { x: 0, y: 0 }, 0);
    expect(s.mode).toBe('boat');
    expect(s.missedOpen).toBe(false);
  });
});


/* ─────────── 항구 시설을 놀이에 붙이는 세 항목(gate, pathBlocked, structureNear. 항구 설계서 5-8) ─────────── */
describe('항구 시설: 튕김 안내, 걷기 문, 배 길 검사', () => {
  const LOW_T = 6.149; // 첫 썰물
  const HIGH = 0; // 높은 물(+3 m쯤)
  type Opt = Pick<PlayConfig, 'gate' | 'pathBlocked' | 'structureNear'> & { t?: number; heightAt?: (x: number, z: number) => number };

  function build(o: Opt = {}) {
    const toasts: string[] = [];
    const events: PlayEvents = { toast: (m) => toasts.push(m), tone: () => undefined, warn: () => undefined, missed: () => undefined };
    const clock = new GameClock(o.t ?? HIGH, 0, 6); // 시간은 멈춤
    const s = new PlaySession({
      model: PROTOTYPE_MODEL,
      clock,
      heightAt: o.heightAt ?? (() => -12),
      size: 2000,
      bar: null,
      road: null,
      gate: o.gate,
      pathBlocked: o.pathBlocked,
      structureNear: o.structureNear,
      stamps: new StampBook(),
      events,
    });
    return { s, toasts };
  }
  /** 땅 높이 6 m의 마른 판(사람이 걸을 곳): 어떤 물때에도 물이 닿지 않는다 */
  const dry = () => 6;
  const walkAt = (s: PlaySession, x: number, z: number, yaw = Math.PI / 2) => {
    s.reset({ x, z, h: yaw });
    s.mode = 'walk';
    s.pl.x = x;
    s.pl.z = z;
    s.pl.yaw = yaw;
  };
  const walkFor = (s: PlaySession, sec: number) => {
    for (let i = 0; i < Math.round(sec / 0.05); i++) s.update(0.05, { x: 0, y: 1 }, 0);
  };

  describe('튕김 안내(structureNear)', () => {
    // 남쪽(+z)으로 20 m 가면 마른 땅(10 m)이라 배가 튕긴다
    const strand = (_x: number, z: number) => (z > 20 ? 10 : -12);
    function bounce(opt: Opt) {
      const { s, toasts } = build({ ...opt, heightAt: strand });
      s.reset({ x: 0, z: 0, h: 0 });
      for (let i = 0; i < 400 && toasts.length === 0; i++) s.update(0.05, { x: 0, y: 1 }, 0);
      return { s, toasts };
    }

    it('둘레 2.5 m 안에 방파제가 있으면 "방파제예요" 안내', () => {
      const calls: number[][] = [];
      const { toasts } = bounce({ structureNear: (x, z, r) => (calls.push([x, z, r]), true) });
      expect(toasts[0]).toBe(BOAT_T.breakwater);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0][2]).toBe(STRUCT_NEAR_R);
      expect(STRUCT_NEAR_R).toBe(2.5);
      expect(calls[0][1]).toBeGreaterThan(10); // 튕긴 배의 자리를 넘김
    });
    it('방파제가 없으면 지금처럼 "너무 얕아요"', () => {
      expect(bounce({ structureNear: () => false }).toasts[0]).toBe(BOAT_T.shallow);
    });
    it('항목이 없으면 지금과 같다', () => {
      expect(bounce({}).toasts[0]).toBe(BOAT_T.shallow);
    });
    it('안내는 4초에 한 번', () => {
      const { s, toasts } = bounce({ structureNear: () => true });
      const n = toasts.length;
      for (let i = 0; i < 60; i++) s.update(0.05, { x: 0, y: 1 }, 0); // 3초
      expect(toasts.length).toBe(n);
      for (let i = 0; i < 40; i++) s.update(0.05, { x: 0, y: 1 }, 0); // 합쳐 5초
      expect(toasts.length).toBeGreaterThan(n);
    });
  });

  describe('걷기 문(gate)', () => {
    it("항목이 없으면 그냥 걷는다", () => {
      const { s, toasts } = build({ heightAt: dry });
      walkAt(s, 0, 0);
      walkFor(s, 2);
      expect(s.pl.x).toBeGreaterThan(4);
      expect(toasts).toEqual([]);
    });
    it("'ok'면 걷는다. 문은 걷기 전 자리와 걸은 뒤 자리를 받는다", () => {
      const seen: number[][] = [];
      const { s } = build({ heightAt: dry, gate: (...a) => (seen.push(a), 'ok') });
      walkAt(s, 3, 4);
      walkFor(s, 1);
      expect(s.pl.x).toBeGreaterThan(5);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen[0][0]).toBe(3);
      expect(seen[0][1]).toBe(4);
      expect(seen[0][2]).toBeGreaterThan(3);
    });
    it("'edge'면 제자리이고 가장자리 알림이 3초에 한 번 뜬다", () => {
      const { s, toasts } = build({ heightAt: dry, gate: () => 'edge' });
      walkAt(s, 3, 4);
      walkFor(s, 2.5);
      expect(s.pl.x).toBe(3);
      expect(s.pl.z).toBe(4);
      expect(toasts).toEqual([WALK_T.bwEdge]);
      walkFor(s, 1); // 3.5초: 두 번째
      expect(toasts).toEqual([WALK_T.bwEdge, WALK_T.bwEdge]);
    });
    it("'armor'면 제자리이고 테트라포드 알림", () => {
      const { s, toasts } = build({ heightAt: dry, gate: () => 'armor' });
      walkAt(s, 3, 4);
      walkFor(s, 1);
      expect([s.pl.x, s.pl.z]).toEqual([3, 4]);
      expect(toasts).toEqual([WALK_T.bwArmor]);
    });
    it("'wall'이면 제자리이고 알림이 없다", () => {
      const { s, toasts } = build({ heightAt: dry, gate: () => 'wall' });
      walkAt(s, 3, 4);
      walkFor(s, 5);
      expect([s.pl.x, s.pl.z]).toEqual([3, 4]);
      expect(toasts).toEqual([]);
    });
    it('경계선까지는 걷고 그 너머는 막는다(걸음마다 본다)', () => {
      const { s, toasts } = build({ heightAt: dry, gate: (_x0, _z0, x1) => (x1 > 5 ? 'edge' : 'ok') });
      walkAt(s, 0, 0);
      walkFor(s, 6);
      expect(s.pl.x).toBeGreaterThan(4.8); // 한 걸음(0.14 m)보다 가깝게 다가간다
      expect(s.pl.x).toBeLessThanOrEqual(5);
      expect(toasts).toContain(WALK_T.bwEdge);
    });
    it('안에서 밖으로는 나갈 수 있다(문이 그쪽만 열어 준다)', () => {
      const { s } = build({ heightAt: dry, gate: (x0, _z0, x1) => (x1 > x0 ? 'ok' : 'edge') });
      walkAt(s, 0, 0);
      walkFor(s, 1);
      expect(s.pl.x).toBeGreaterThan(2);
    });
    it('물이 깊어서 못 가는 것은 지금처럼 "더 깊은 물" 알림이고 문은 보지 않는다', () => {
      let called = 0;
      const { s, toasts } = build({ t: HIGH, heightAt: (x) => (x > 2 ? -12 : dry()), gate: () => (called++, 'ok') });
      walkAt(s, 0, 0);
      walkFor(s, 3);
      expect(toasts).toContain(WALK_T.tooDeep);
      expect(s.pl.x).toBeLessThanOrEqual(2.2);
      expect(called).toBeGreaterThan(0); // 가는 동안은 봤다
    });
    it('문이 막은 걸음은 물때 놓침·경고도 일으키지 않는다(제자리이므로)', () => {
      const { s } = build({ heightAt: dry, gate: () => 'edge' });
      walkAt(s, 0, 0);
      walkFor(s, 5);
      expect(s.missedOpen).toBe(false);
      expect(s.warnOn).toBe(false);
    });
  });

  describe('배 길 검사(pathBlocked): 닻 자리, 배에 오르기, 밀어내기', () => {
    // (0, 0) 둘레 1.5 m만 얕고 나머지는 깊은 바다
    const shoal = (x: number, z: number) => (Math.hypot(x, z) < 1.5 ? 5 : -12);
    /** 동쪽(+x)으로 가는 길은 막힌다고 하는 검사. 부른 인자를 모은다 */
    const blockEast = (calls?: number[][]) => (x0: number, z0: number, x1: number, z1: number, lv: number) => (calls?.push([x0, z0, x1, z1, lv]), x1 > x0 + 0.01);

    it('밀어내기: 막히는 후보는 버려서 동쪽이 아닌 쪽으로 밀어낸다', () => {
      const calls: number[][] = [];
      const free = build({ t: LOW_T, heightAt: shoal });
      free.s.reset({ x: 0, z: 0, h: 0 });
      free.s.boat.grounded = true;
      expect(free.s.doAct()).toBe('push');
      expect(free.s.boat.push!.x1).toBeGreaterThan(2.9); // 막지 않으면 첫 후보인 동쪽(3 m)

      const b = build({ t: LOW_T, heightAt: shoal, pathBlocked: blockEast(calls) });
      b.s.reset({ x: 0, z: 0, h: 0 });
      b.s.boat.grounded = true;
      expect(b.s.doAct()).toBe('push');
      const push = b.s.boat.push!;
      expect(push.x1).toBeLessThanOrEqual(0.01);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0][4]).toBeCloseTo(b.s.lv, 9); // 지금 물 높이를 넘김
      expect(calls[0].slice(0, 2)).toEqual([0, 0]); // 시작 자리는 배
    });
    it('밀어내기: 모든 길이 막히면 "주변이 모두 얕아요"', () => {
      const { s, toasts } = build({ t: LOW_T, heightAt: shoal, pathBlocked: () => true });
      s.reset({ x: 0, z: 0, h: 0 });
      s.boat.grounded = true;
      expect(s.doAct()).toBe('push');
      expect(s.boat.push).toBeNull();
      expect(toasts).toContain(BOAT_T.pushNone);
    });
    it('배에 오르기: 시작 자리는 사람, 막히는 후보는 버린다', () => {
      const calls: number[][] = [];
      const { s } = build({ t: LOW_T, heightAt: shoal, pathBlocked: blockEast(calls) });
      s.reset({ x: 30, z: 0, h: 0 }); // 배는 깊은 바다에 있다
      s.mode = 'walk';
      s.pl.x = 0;
      s.pl.z = 0;
      expect(s.evalAct()).toBe('board');
      expect(s.doAct()).toBe('board');
      expect(s.boat.x).toBeLessThanOrEqual(0.01);
      expect(calls[0].slice(0, 2)).toEqual([0, 0]);
    });
    it('배에 오르기: 모든 길이 막히면 배가 있던 자리에서 탄다', () => {
      const { s } = build({ t: LOW_T, heightAt: shoal, pathBlocked: () => true });
      s.reset({ x: 30, z: 0, h: 0 });
      s.mode = 'walk';
      s.pl.x = 0;
      s.pl.z = 0;
      expect(s.doAct()).toBe('board');
      expect([s.boat.x, s.boat.z]).toEqual([30, 0]);
    });
    it('내린 뒤 닻 자리: 배가 이미 깊은 곳이면 그 자리에 둔다(제자리는 검사하지 않는다)', () => {
      const land = (x: number) => (x > 10 ? 6 : -12);
      // 내릴 자리(동쪽 마른 땅)로 가는 길만 열려 있고 나머지는 모두 막힌다. 깊은 곳으로 옮길 길이 없으니 닻은 제자리에 남는다
      const { s } = build({ t: LOW_T, heightAt: land, pathBlocked: (_x0, _z0, x1) => !(x1 > 10) });
      s.reset({ x: 0, z: 0, h: 0 });
      expect(s.evalAct()).toBe('land');
      expect(s.doAct()).toBe('land');
      expect([s.boat.x, s.boat.z]).toEqual([0, 0]);
      expect(s.mode).toBe('walk');
    });
    describe('내리기: 가는 길이 막히는 마른 땅은 버린다(항구 설계서 F-2-2 보강)', () => {
      // 동쪽 9 m 밖(x > 9)과 서쪽 13 m 밖(x < −13)이 마른 땅이다. 배는 깊은 바다 한가운데(0, 0)
      const banks = (x: number) => (x > 9 || x < -13 ? 6 : -12);
      it('막히지 않으면 가장 가까운 동쪽에 내린다', () => {
        const { s } = build({ t: LOW_T, heightAt: banks });
        s.reset({ x: 0, z: 0, h: 0 });
        expect(s.doAct()).toBe('land');
        expect(s.pl.x).toBeGreaterThan(9);
      });
      it('동쪽 길이 막히면 더 먼 서쪽에 내린다. 길은 마른 땅 후보만 묻고, 시작 자리는 배다', () => {
        const calls: number[][] = [];
        const { s } = build({ t: LOW_T, heightAt: banks, pathBlocked: blockEast(calls) });
        s.reset({ x: 0, z: 0, h: 0 });
        expect(s.evalAct()).toBe('land');
        expect(s.doAct()).toBe('land');
        expect(s.mode).toBe('walk');
        expect(s.pl.x).toBeLessThan(-13);
        expect(calls.length).toBeGreaterThan(0);
        expect(calls.every((c) => c[0] === 0 && c[1] === 0)).toBe(true); // 시작 자리는 배 자리
        // 내릴 자리 후보는 마른 땅만 묻는다(깊은 바다 후보는 묻지 않는다). 닻 자리 찾기가 묻는 제자리(길이 0)는 제외
        expect(calls.filter((c) => c[2] !== 0 || c[3] !== 0).every((c) => c[2] > 9 || c[2] < -13)).toBe(true);
        expect(calls[0][4]).toBeCloseTo(s.lv, 9); // 지금 물 높이를 넘김
      });
      it('모든 길이 막히면 내릴 수 없다(행동 단추가 "내리기"가 되지 않는다)', () => {
        const { s } = build({ t: LOW_T, heightAt: banks, pathBlocked: () => true });
        s.reset({ x: 0, z: 0, h: 0 });
        expect(s.evalAct()).not.toBe('land');
        expect(s.doAct()).toBeNull();
        expect(s.mode).toBe('boat');
      });
    });
    it('항목이 없으면 지금과 같다(막지 않는다)', () => {
      const { s } = build({ t: LOW_T, heightAt: shoal });
      s.reset({ x: 30, z: 0, h: 0 });
      s.mode = 'walk';
      s.pl.x = 0;
      s.pl.z = 0;
      expect(s.doAct()).toBe('board');
      expect(s.boat.x).toBeGreaterThan(2.9);
    });
  });
});

describe('하선 속도 읽기 전용 판정', () => {
  type Opts = Pick<PlayConfig, 'noLanding' | 'pathBlocked'> & { shore?: number };
  const shoreline = (opts: Opts = {}) => {
    const clock = new GameClock(LOW, 0, 6);
    const eventsLog: unknown[] = [];
    const stamps = new StampBook();
    const s = new PlaySession({
      model: PROTOTYPE_MODEL,
      clock,
      heightAt: (x) => (x >= (opts.shore ?? 10) ? -3.5 : -12),
      size: 400,
      bar: null,
      road: null,
      noLanding: opts.noLanding,
      pathBlocked: opts.pathBlocked,
      stamps,
      events: {
        toast: (...args) => { eventsLog.push(args); },
        tone: (...args) => { eventsLog.push(args); },
        warn: (...args) => { eventsLog.push(args); },
        missed: (...args) => { eventsLog.push(args); },
      },
    });
    s.reset({ x: -20, z: 0, h: 0 });
    return { s, clock, stamps, eventsLog };
  };

  it.each([2.49, 2.2, -2.2])('마른 땅까지 30 m, 속도 %s이면 속도만 낮추라는 판정이 참이다', (v) => {
    const { s } = shoreline();
    s.boat.v = v;
    expect(s.evalAct()).toBeNull();
    expect(s.tooFastToLand()).toBe(true);
  });

  it.each([2.0, -2.19])('같은 물가에서 속도 %s이면 내릴 수 있고 감속 안내는 나오지 않는다', (v) => {
    const { s } = shoreline();
    s.boat.v = v;
    expect(s.evalAct()).toBe('land');
    expect(s.tooFastToLand()).toBe(false);
  });

  const unreachable: [string, Opts][] = [
    ['거리 밖', { shore: 30 }],
    ['하선 금지 구역', { noLanding: () => true }],
    ['막힌 접근로', { pathBlocked: () => true }],
  ];
  it.each(unreachable)('마른 땅이 %s이면 속도만 낮춰서는 내릴 수 없다', (_name, opts) => {
    const { s } = shoreline(opts);
    s.boat.v = 2.49;
    expect(s.evalAct()).toBeNull();
    expect(s.tooFastToLand()).toBe(false);
    s.boat.v = 0;
    expect(s.evalAct()).toBeNull();
  });

  it('걷는 중은 해당하지 않으며 오르기 행동은 유지된다', () => {
    const { s } = shoreline();
    s.mode = 'walk';
    s.pl.x = 10;
    s.pl.z = 0;
    s.boat.v = 2.49;
    expect(s.evalAct()).toBe('board');
    expect(s.tooFastToLand()).toBe(false);
  });

  it('배가 얹히면 밀어내기가 우선이며, 밀어내는 중에서는 행동이 없다', () => {
    const { s } = shoreline();
    s.boat.v = 2.49;
    s.boat.grounded = true;
    expect(s.evalAct()).toBe('push');
    expect(s.tooFastToLand()).toBe(false);
    s.boat.grounded = false;
    s.boat.push = { x0: -20, z0: 0, x1: -35, z1: 0, k: 0 };
    expect(s.evalAct()).toBeNull();
    expect(s.tooFastToLand()).toBe(false);
  });

  it('시간 건너뛰기, UI 잠금, 물때 놓침 중에는 판정이 끊긴다', () => {
    const skipping = shoreline();
    skipping.s.boat.v = 2.49;
    skipping.clock.skipTo(LOW + 0.5);
    expect(skipping.clock.skipping).toBe(true);
    expect(skipping.s.tooFastToLand()).toBe(false);
    expect(skipping.s.evalAct()).toBeNull();
    const locked = shoreline();
    locked.s.boat.v = 2.49;
    locked.s.uiLock = true;
    expect(locked.s.tooFastToLand()).toBe(false);
    expect(locked.s.evalAct()).toBeNull();
    const missed = shoreline();
    missed.s.boat.v = 2.49;
    missed.s.missedOpen = true;
    expect(missed.s.tooFastToLand()).toBe(false);
    expect(missed.s.evalAct()).toBeNull();
  });

  it('같은 조건을 여러 번 판정해도 시계, 경고, 배, 사람, 도장, 행동을 바꾸지 않는다', () => {
    const { s, clock, stamps, eventsLog } = shoreline();
    s.boat.v = 2.49;
    const snapshot = () => ({
      boat: { ...s.boat }, person: { ...s.pl }, mode: s.mode, lv: s.lv, rt: s.rt,
      uiLock: s.uiLock, warnOn: s.warnOn, missedOpen: s.missedOpen,
      t: clock.t, comp: clock.comp, skipping: clock.skipping,
      stamps: stamps.all(), events: [...eventsLog], act: s.evalAct(),
    });
    const before = snapshot();
    for (let i = 0; i < 10; i++) expect(s.tooFastToLand()).toBe(true);
    expect(snapshot()).toEqual(before);
  });
});


describe('달리기 세션', () => {
  const idle = { x: 0, y: 0 };
  const forward = { x: 0, y: 1 };
  const origin = { x: 0, z: 0, h: 0 };
  function build(depth = -1, gate?: PlayConfig['gate']) {
    let wet = depth;
    const clock = new GameClock(0, 0);
    const toasts: string[] = [];
    const s = new PlaySession({
      model: { z0: 0, terms: [] }, clock, size: 2000, bar: null,
      heightAt: () => -wet, stamps: new StampBook(), gate,
      events: { toast: m => toasts.push(m), tone() {}, warn() {}, missed() {} },
    });
    s.reset(origin);
    const walk = () => { s.mode = 'walk'; };
    return { s, walk, toasts, setDepth: (depth: number) => { wet = depth; } };
  }
  function forSecond(s: PlaySession, run = false, inp = forward) {
    const start = { ...s.pl };
    for (let i = 0; i < 60; i++) s.update(1 / 60, inp, 0, run);
    return Math.hypot(s.pl.x - start.x, s.pl.z - start.z);
  }

  it('걸음 2.8m, 가속 첫 1초 약 5.27m, 정속 5.6m, Shift만 놓으면 계속 같은 방향으로 걷는다', () => {
    const { s, walk } = build();
    walk();
    expect(forSecond(s)).toBeCloseTo(2.8);
    expect(forSecond(s, true)).toBeGreaterThan(5.2);
    expect(s.pl.z - 2.8).toBeLessThan(5.35);
    expect(forSecond(s, true)).toBeCloseTo(5.6);
    for (let i = 0; i < 15; i++) {
      const before = s.pl.z;
      s.update(1 / 60, forward, 0, false);
      expect(s.pl.z).toBeGreaterThan(before);
    }
    expect(s.runMix).toBeCloseTo(0);
    expect(forSecond(s)).toBeCloseTo(2.8);
  });

  it('젖은 땅에서는 즉시 1.3m/s로 제한하고 안내는 일반 재시작과 배에서 재시작을 합쳐도 한 번이다', () => {
    const { s, walk, toasts, setDepth } = build();
    walk();
    forSecond(s, true);
    setDepth(.2);
    const before = s.pl.z;
    s.update(.05, forward, 0, true);
    expect(s.pl.z - before).toBeCloseTo(1.3 * .05);
    expect(s.runMix).toBeCloseTo(.8);
    expect(forSecond(s, true)).toBeCloseTo(1.3);
    expect(s.runMix).toBeCloseTo(0);
    s.reset(origin);
    walk();
    expect(forSecond(s, true)).toBeCloseTo(1.3);
    s.restartFromBoat();
    walk();
    expect(forSecond(s, true)).toBeCloseTo(1.3);
    expect(toasts.filter(t => t === WALK_T.noRunWet)).toEqual(['물이 찬 곳에서는 달릴 수 없어요.']);
  });

  it('Shift로 서 있는 동안에는 미리 가속하지 않고 실제 이동의 섞기 값이 절반보다 커야 달리는 중이라고 표시한다', () => {
    const { s, walk } = build();
    walk();
    expect(forSecond(s, true, idle)).toBe(0);
    expect(s.runMix).toBe(0);
    expect(s.actLabel(null)).toBe(HUD_T.actWalk);
    s.update(.125, forward, 0, true);
    expect(s.runMix).toBe(.5);
    expect(s.actLabel(null)).toBe(HUD_T.actWalk);
    s.update(.05, forward, 0, true);
    expect(s.running).toBe(true);
    expect(s.actLabel(null)).toBe(HUD_T.actRun);
    expect(s.actLabel('board')).not.toBe(HUD_T.actRun);
    s.update(0, forward, 0, true);
    expect(s.running).toBe(false);
    s.update(.05, idle, 0, true);
    expect(s.running).toBe(false);
  });

  it('다시 시작하면 섞기가 0이고 배에서는 달리기 입력이 기존 가속·조향을 바꾸지 않는다', () => {
    const { s, walk, setDepth } = build();
    walk();
    forSecond(s, true);
    expect(s.runMix).toBeCloseTo(1);
    s.restartFromBoat();
    expect(s.runMix).toBe(0);
    expect(s.running).toBe(false);
    s.reset(origin);
    walk();
    forSecond(s, true);
    s.reset(origin);
    expect(s.runMix).toBe(0);
    setDepth(10);
    const other = build(10).s;
    for (let i = 0; i < 60; i++) {
      const inp = { x: .3, y: 1 };
      s.update(1 / 60, inp, 0, true);
      other.update(1 / 60, inp, 0, false);
    }
    expect(s.boat).toEqual(other.boat);
    expect(s.running).toBe(false);
    expect(s.runMix).toBe(0);
  });

  it('행동 잠금과 걷기 문은 달리기를 막고 충돌 뒤 달리는 중으로 표시하지 않는다', () => {
    const { s, walk } = build(-1, (_x0, _z0, _x1, z1) => z1 > 2 ? 'wall' : 'ok');
    walk();
    forSecond(s, true);
    expect(s.pl.z).toBeLessThanOrEqual(2);
    expect(s.runMix).toBeCloseTo(1);
    expect(s.actLabel(null)).toBe(HUD_T.actWalk);
    s.uiLock = true;
    const before = { ...s.pl };
    forSecond(s, true, { x: 0, y: -1 });
    expect(s.pl).toEqual(before);
    expect(s.runMix).toBeCloseTo(0);
    s.uiLock = false;
    expect(forSecond(s, true, { x: 0, y: -1 })).toBeGreaterThan(5.2);
  });

  it('젖은 땅에서 진입 제한 안내가 먼저 나오고 이후 안전한 이동 중 달리기 안내를 표시한다', () => {
    let blocked = true;
    const { s, walk, toasts } = build(.2, () => blocked ? 'edge' : 'ok');
    walk();
    forSecond(s, true);
    expect(toasts).toEqual([WALK_T.bwEdge]);
    blocked = false;
    for (let i = 0; i < 3; i++) forSecond(s, true);
    expect(toasts).toEqual([WALK_T.bwEdge, WALK_T.noRunWet]);
  });
});
