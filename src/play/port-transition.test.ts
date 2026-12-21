import { describe, expect, it, vi } from 'vitest';
import { GameClock } from './clock';
import {
  PORT_TRANSITION_MS, PortTransition,
  type PortCurtain, type PortTransitionRequest, type PortTransitionScheduler,
} from './port-transition';

/** 취소된 콜백도 일부러 다시 실행할 수 있는 가상 스케줄러. */
function scheduler() {
  const jobs: { delay: number; callback: () => void; cancelled: boolean }[] = [];
  const schedule: PortTransitionScheduler = (delay, callback) => {
    const job = { delay, callback, cancelled: false };
    jobs.push(job);
    return () => { job.cancelled = true; };
  };
  return { jobs, schedule, fire: (i: number) => jobs[i].callback() };
}

function fixture(reducedMotion = false) {
  const s = scheduler();
  const events: string[] = [];
  let curtain: PortCurtain = 'hidden';
  let locked = false;
  let otherLock = false;
  let generation = 1;
  let x = 100;
  let routeCuts = 0;
  let motionCount = 0;
  const clock = new GameClock(6, 60);
  const transition = new PortTransition({
    syncLocks: () => {
      locked = otherLock || transition.busy;
      events.push(transition.busy ? 'lock' : 'unlock');
    },
    setCurtain: (p) => { curtain = p; events.push(p); },
  }, s.schedule);

  const request = () => {
    const startGeneration = generation;
    return {
      reducedMotion,
      isCurrent: () => startGeneration === generation,
      canDepart: vi.fn(() => { events.push('depart'); return true; }),
      onStart: vi.fn(() => { expect(locked).toBe(true); events.push('close'); }),
      canArrive: vi.fn(() => { expect(locked).toBe(true); events.push('validate'); return true; }),
      relocate: vi.fn(() => { events.push('relocate'); x = 200; return true; }),
      onArrive: vi.fn(() => { events.push('arrival'); routeCuts++; }),
    } satisfies PortTransitionRequest;
  };

  return {
    transition, s, events, request, clock,
    get x() { return x; },
    get routeCuts() { return routeCuts; },
    get motionCount() { return motionCount; },
    get curtain() { return curtain; },
    get locked() { return locked; },
    changeSession() { generation++; x = 300; },
    setOtherLock(on: boolean) { otherLock = on; },
    // main 쪽 루프가 해야 할 시간·이동·기록 정지를 모의한다.
    tick(seconds: number) {
      if (transition.busy) return;
      clock.advance(seconds);
      motionCount++;
    },
  };
}

describe('항구 바로 가기의 전환', () => {
  it('정상 배속에서 막을 덮기 전 잠그고, 250/350 ms 뒤 한 번 이동과 정상 재개', async () => {
    const f = fixture();
    const r = f.request();
    f.tick(1);
    const startTime = f.clock.t;
    expect(startTime).toBeGreaterThan(6);

    const done = f.transition.start(r);
    expect(f.events).toEqual(['depart', 'lock', 'close', 'cover']);
    expect(f.transition.busy).toBe(true);
    expect(f.locked).toBe(true);
    expect(f.s.jobs.map(j => j.delay)).toEqual([PORT_TRANSITION_MS.cover]);
    expect(f.x).toBe(100);
    f.tick(.25);
    expect(f.clock.t).toBe(startTime);

    f.s.fire(0);
    expect(f.events).toEqual(['depart', 'lock', 'close', 'cover', 'validate', 'relocate', 'arrival', 'uncover']);
    expect(f.x).toBe(200);
    expect(f.routeCuts).toBe(1);
    expect(f.transition.busy).toBe(true);
    expect(f.s.jobs.map(j => j.delay)).toEqual([250, 350]);
    f.tick(.35);
    expect(f.clock.t).toBe(startTime);
    expect(f.motionCount).toBe(1);

    f.s.fire(1);
    await expect(done).resolves.toEqual({ status: 'arrived', moved: true });
    expect(f.events.slice(-2)).toEqual(['hidden', 'unlock']);
    expect(f.transition.busy).toBe(false);
    expect(f.curtain).toBe('hidden');
    expect(f.locked).toBe(false);
    expect(f.clock.comp).toBe(60);
    f.tick(1);
    expect(f.clock.t).toBeCloseTo(startTime + 1 / 60);
    expect(f.motionCount).toBe(2);
  });

  it('흔들림 줄이기는 타이머나 막 없이 동기로 같은 검증과 이동, 도착 처리를 한다', async () => {
    const f = fixture(true);
    const r = f.request();
    const done = f.transition.start(r);
    expect(f.events).toEqual(['depart', 'lock', 'close', 'validate', 'relocate', 'arrival', 'unlock']);
    expect(f.transition.busy).toBe(false);
    expect(f.curtain).toBe('hidden');
    expect(f.x).toBe(200);
    expect(f.s.jobs).toHaveLength(0);
    await expect(done).resolves.toEqual({ status: 'arrived', moved: true });
  });

  it('연타 또는 실행된 타이머의 중복 호출은 배와 알림을 다시 옮기지 않는다', async () => {
    const f = fixture();
    const r = f.request();
    const done = f.transition.start(r);
    const duplicate = f.request();
    await expect(f.transition.start(duplicate)).resolves.toEqual({ status: 'busy', moved: false });
    expect(duplicate.canDepart).not.toHaveBeenCalled();
    f.s.fire(0);
    f.s.fire(0);
    expect(r.canArrive).toHaveBeenCalledTimes(1);
    expect(r.relocate).toHaveBeenCalledTimes(1);
    expect(r.onArrive).toHaveBeenCalledTimes(1);
    f.s.fire(1);
    f.s.fire(1);
    await expect(done).resolves.toEqual({ status: 'arrived', moved: true });
    expect(f.events.filter(x => x === 'unlock')).toHaveLength(1);
  });

  it('출발 판정이 바뀌면 해도를 닫거나 잠그지 않는다', async () => {
    const f = fixture();
    const r = f.request();
    r.canDepart.mockReturnValue(false);
    await expect(f.transition.start(r)).resolves.toEqual({ status: 'refused', moved: false });
    expect(f.events).toEqual([]);
    expect(f.s.jobs).toHaveLength(0);
    expect(f.x).toBe(100);
    expect(r.onStart).not.toHaveBeenCalled();
  });

  it.each([false, true])('도착 전 재검증 실패(reducedMotion=%s)는 배·시계·항적을 변경하지 않는다', async (reduced) => {
    const f = fixture(reduced);
    const r = f.request();
    r.canArrive.mockReturnValue(false);
    const t = f.clock.t;
    const done = f.transition.start(r);
    if (!reduced) {
      f.tick(.25);
      f.s.fire(0);
      expect(f.curtain).toBe('uncover');
      expect(f.transition.busy).toBe(true);
      f.tick(.35);
      f.s.fire(1);
    }
    await expect(done).resolves.toEqual({ status: 'refused', moved: false });
    expect(r.relocate).not.toHaveBeenCalled();
    expect(r.onArrive).not.toHaveBeenCalled();
    expect(f.x).toBe(100);
    expect(f.routeCuts).toBe(0);
    expect(f.clock.t).toBe(t);
    expect(f.curtain).toBe('hidden');
    expect(f.locked).toBe(false);
  });

  it('세션에서 이동을 거부한 경우는 도착 부가 효과를 호출하지 않는다', async () => {
    const f = fixture();
    const r = f.request();
    r.relocate.mockReturnValue(false);
    const done = f.transition.start(r);
    f.s.fire(0);
    f.s.fire(1);
    await expect(done).resolves.toEqual({ status: 'refused', moved: false });
    expect(r.onArrive).not.toHaveBeenCalled();
    expect(f.x).toBe(100);
    expect(f.curtain).toBe('hidden');
    expect(f.locked).toBe(false);
  });

  it('이동 전 취소는 막과 잠금, 예약을 정리하고 새 요청에서 옛 콜백을 무시한다', async () => {
    const f = fixture();
    const old = f.request();
    const done = f.transition.start(old);
    f.transition.cancel();
    await expect(done).resolves.toEqual({ status: 'cancelled', moved: false });
    expect(f.s.jobs[0].cancelled).toBe(true);
    expect(f.curtain).toBe('hidden');
    expect(f.locked).toBe(false);
    f.changeSession();
    const next = f.request();
    const nextDone = f.transition.start(next);
    f.s.fire(0);
    expect(f.x).toBe(300);
    expect(old.canArrive).not.toHaveBeenCalled();
    expect(f.curtain).toBe('cover');
    expect(f.locked).toBe(true);
    f.s.fire(1);
    f.s.fire(2);
    await expect(nextDone).resolves.toEqual({ status: 'arrived', moved: true });
    expect(next.relocate).toHaveBeenCalledTimes(1);
  });

  it('권역을 바꾼 경우 예약 콜백에서 현재 요청 검증으로 이동이 차단된다', async () => {
    const f = fixture();
    const r = f.request();
    const done = f.transition.start(r);
    f.changeSession();
    f.s.fire(0);
    await expect(done).resolves.toEqual({ status: 'cancelled', moved: false });
    expect(r.relocate).not.toHaveBeenCalled();
    expect(f.x).toBe(300);
    expect(f.curtain).toBe('hidden');
    expect(f.locked).toBe(false);
  });

  it('해도를 닫는 중 세션이 바뀌면 새 세션에 막을 가리지 않는다', async () => {
    const f = fixture();
    const r = f.request();
    r.onStart.mockImplementation(() => f.changeSession());
    await expect(f.transition.start(r)).resolves.toEqual({ status: 'cancelled', moved: false });
    expect(f.x).toBe(300);
    expect(f.s.jobs).toHaveLength(0);
    expect(f.curtain).toBe('hidden');
    expect(f.locked).toBe(false);
  });

  it('이동 후 막을 걷는 동안 취소해도 이동을 중복하지 않으며 다른 잠금은 유지한다', async () => {
    const f = fixture();
    const r = f.request();
    const done = f.transition.start(r);
    f.s.fire(0);
    f.setOtherLock(true);
    f.transition.cancel();
    await expect(done).resolves.toEqual({ status: 'cancelled', moved: true });
    expect(f.s.jobs[1].cancelled).toBe(true);
    expect(f.curtain).toBe('hidden');
    expect(f.transition.busy).toBe(false);
    expect(f.locked).toBe(true);
    f.s.fire(1);
    expect(r.relocate).toHaveBeenCalledTimes(1);
    expect(r.onArrive).toHaveBeenCalledTimes(1);
  });

  it.each(['onStart', 'canArrive', 'relocate', 'onArrive'] as const)('%s 예외 후 막·잠금이 복구되고 이동 성공 여부도 보존된다', async (hook) => {
    const f = fixture();
    const r = f.request();
    const error = new Error(hook);
    r[hook].mockImplementation(() => { throw error; });
    const done = f.transition.start(r);
    if (hook !== 'onStart') f.s.fire(0);
    await expect(done).resolves.toEqual({ status: 'error', moved: hook === 'onArrive', error });
    expect(f.curtain).toBe('hidden');
    expect(f.locked).toBe(false);
    expect(f.x).toBe(hook === 'onArrive' ? 200 : 100);
    if (hook !== 'onArrive') expect(f.routeCuts).toBe(0);
    if (hook !== 'onStart') f.s.fire(0);
    expect(r.relocate.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('막을 가리는 호스트 오류가 나도 잠금을 해제한다', async () => {
    const error = new Error('cover');
    const phases: PortCurtain[] = [];
    const locks: boolean[] = [];
    const transition = new PortTransition({
      syncLocks: () => { locks.push(transition.busy); },
      setCurtain: p => { phases.push(p); if (p === 'cover') throw error; },
    });
    const r: PortTransitionRequest = {
      reducedMotion: false, isCurrent: () => true, canDepart: () => true, onStart: () => {},
      canArrive: () => true, relocate: () => true, onArrive: () => {},
    };
    await expect(transition.start(r)).resolves.toEqual({ status: 'error', moved: false, error });
    expect(phases).toEqual(['cover', 'hidden']);
    expect(locks).toEqual([true, false]);
    expect(transition.busy).toBe(false);
  });
});
