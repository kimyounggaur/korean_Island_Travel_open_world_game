import { describe, expect, it, vi } from 'vitest';
import { StampBook } from '../journal/stamps';
import { level, type TideModel } from '../tide';
import { portArrivalText, portCardText } from '../ui/port-card-text';
import { GameClock } from './clock';
import { PortTransition, type PortCurtain } from './port-transition';
import { PortTravel, type PortPlan, type TripState } from './port-travel';
import { BOAT_LIMIT_FRAC, PlaySession } from './session';

// 실제 세션, 조위 계산, 카드 문구와 전환 순서를 함께 시험한다.
// 지도 이벤트와 화면 렌더링은 별도 통합 단계에서 검증한다.
describe('항구 이동 계산과 실제 세션 및 전환 제어 연결', () => {
  function create() {
    const model: TideModel = { z0: 4, terms: [] };
    const clock = new GameClock(3, 60);
    const stamps = new StampBook();
    const size = 200;
    const heightAt = (_x: number, z: number) => z < 0 ? 0.5 : 5.1;
    const levelAt = (t: number) => level(model, t);
    const play = new PlaySession({ model, clock, size, heightAt, stamps, bar: null,
      events: { toast: vi.fn(), tone: vi.fn(), warn: vi.fn(), missed: vi.fn() } });
    play.reset({ x: 75, z: -65, h: 0 });
    const port = { id: 'test-port', name: '연습 선착장', root: [0, 0] as [number, number],
      end: [0, -30] as [number, number] };
    const travel = new PortTravel([port], heightAt, size * BOAT_LIMIT_FRAC, undefined,
      (x, z, h, lv, lvLater, t) => play.canRelocateTo(x, z, h, lv, lvLater, t));
    const state = (): TripState => ({ mode: play.mode, grounded: play.boat.grounded,
      pushing: !!play.boat.push, skipping: clock.skipping, missedOpen: play.missedOpen,
      boat: { x: play.boat.x, z: play.boat.z }, t: clock.t, levelAt });
    const phases: PortCurtain[] = [];
    const callbacks: (() => void)[] = [];
    const transition = new PortTransition({
      syncLocks: () => { play.uiLock = transition.busy; },
      setCurtain: (p) => phases.push(p),
    }, (_ms, cb) => {
      callbacks.push(cb);
      return () => {};
    });
    let plan: PortPlan | null = null;
    let routeCuts = 0;
    let toast = '';
    const recheck = (): boolean => {
      plan = travel.plan(port.id, state(), true);
      return !!plan?.ok;
    };
    const request = (reducedMotion: boolean) => ({
      reducedMotion, isCurrent: () => true,
      canDepart: recheck, onStart: () => {}, canArrive: recheck,
      relocate: () => !!plan?.ok && play.relocate(plan.x, plan.z, plan.h),
      onArrive: () => {
        if (plan?.ok) toast = portArrivalText(port.name, plan);
        routeCuts++;
      },
    });
    // 호스트의 프레임 정지 계약을 실제 PlaySession 및 GameClock으로 모의한다.
    const tick = (dt: number) => {
      if (transition.busy) return;
      clock.advance(dt);
      play.update(dt, { x: 0, y: 0 }, 0);
    };
    return { play, clock, travel, state, port, transition, phases, callbacks, request, tick,
      get routeCuts() { return routeCuts; }, get toast() { return toast; } };
  }

  it('확인 전 불변, 양수 배속에서 600ms 정지, 도착 후 하선과 시계 재개', async () => {
    const f = create();
    f.tick(1);
    const t = f.clock.t;
    const original = { ...f.play.boat };
    const preview = f.travel.plan(f.port.id, f.state());
    expect(portCardText(preview).ok).toBe(true);
    expect(f.play.boat).toEqual(original);
    const done = f.transition.start(f.request(false));
    expect(f.play.uiLock).toBe(true);
    f.tick(.25);
    expect(f.clock.t).toBe(t);
    expect(f.play.boat).toEqual(original);
    f.callbacks[0]();
    expect(f.play.boat).toMatchObject({ v: 0, anchored: false, grounded: false });
    expect(f.play.boat.x).not.toBe(original.x);
    expect(f.routeCuts).toBe(1);
    expect(f.toast).toContain('연습 선착장');
    f.tick(.35);
    expect(f.clock.t).toBe(t);
    f.callbacks[1]();
    await expect(done).resolves.toMatchObject({ status: 'arrived', moved: true });
    expect(f.phases).toEqual(['cover', 'uncover', 'hidden']);
    expect(f.play.uiLock).toBe(false);
    expect(f.play.evalAct()).toBe('land');
    expect(f.travel.plan(f.port.id, f.state())).toMatchObject({ ok: false, why: 'here' });
    f.tick(1);
    expect(f.clock.t).toBeGreaterThan(t);
    expect(f.clock.comp).toBe(60);
  });

  it('확인 뒤 새 얹힘 상태에서 재검증이 거절되고 부가 효과 없이 잠금을 해제', async () => {
    const f = create();
    const t = f.clock.t;
    const done = f.transition.start(f.request(false));
    f.play.boat.grounded = true;
    const before = { ...f.play.boat };
    f.callbacks[0]();
    f.callbacks[1]();
    await expect(done).resolves.toMatchObject({ status: 'refused', moved: false });
    expect(f.play.boat).toEqual(before);
    expect(f.clock.t).toBe(t);
    expect(f.routeCuts).toBe(0);
    expect(f.toast).toBe('');
    expect(f.play.uiLock).toBe(false);
    expect(f.phases.at(-1)).toBe('hidden');
  });
});
