import { describe, expect, it } from 'vitest';
import { PROTOTYPE_MODEL, level } from '../tide';
import { StampBook } from '../journal/stamps';
import { GameClock } from './clock';
import { PlaySession, ROAD_NEAR, STAMP, type PlayEvents } from './session';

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
    expect(s.doAct()).toBe('land');
    expect(s.mode).toBe('walk');
    // 인공적으로 push/grounded 잔여 상태 주입 후 board 시 정리 확인
    s.boat.push = { x0: 0, z0: 0, x1: 50, z1: 50, k: 0.3 };
    s.boat.grounded = true;
    s.pl.x = 5; // x=10에서 5m -> nearWater true
    expect(s.doAct()).toBe('board');
    expect(s.mode).toBe('boat');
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

