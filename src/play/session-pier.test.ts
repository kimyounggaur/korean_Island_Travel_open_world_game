import { describe, expect, it } from 'vitest';
import { StampBook } from '../journal/stamps';
import { PROTOTYPE_MODEL, level, type TideModel } from '../tide';
import { boatPoints, buildPierSites, pierContains, pierLocal } from '../world/pier-plan';
import { GameClock } from './clock';
import { WALK_T } from '../ui/texts';
import { PlaySession, type PlayConfig, type PlayEvents } from './session';

// A synthetic practice shore permits both sides and a straight walk to dry land.
const terrain = (_x: number, z: number) => z < 0 ? 0.5 : z < 3 ? 2 + 3.1 * z / 3 : 5.1;
const sites = buildPierSites([{ id: 'practice-pier', name: '연습 선착장', x: 0, z: 0, len: 30, dirDeg: 0 }], terrain, terrain, { limit: 94 });
const site = sites[0];
const right = site.berths.find(b => b.side === 1)!;
const left = site.berths.find(b => b.side === -1)!;
const idle = { x: 0, y: 0 };

function make(model: TideModel = PROTOTYPE_MODEL, formEnabled = false, heightAt = terrain) {
  const clock = new GameClock(0, 60);
  const stamps = new StampBook();
  const toasts: string[] = [];
  const events: PlayEvents = { toast: m => toasts.push(m), tone() {}, warn() {}, missed() {} };
  const cfg: PlayConfig = { clock, model, size: 200, heightAt, formEnabled, pier: { sites, terrainSurface: terrain },
    bar: null, stamps, events };
  const play = new PlaySession(cfg);
  play.reset({ x: 25, z: -40, h: Math.PI });
  return { play, clock, stamps, toasts, cfg };
}

function toBerth(play: PlaySession, side: 1 | -1 = 1): void {
  Object.assign(play.boat, (side === 1 ? right : left).boat);
  play.boat.v = 0;
  play.refresh();
}
function land(play: PlaySession, side: 1 | -1 = 1): void {
  toBerth(play, side);
  expect(play.displayAct()).toBe('land');
  expect(play.doAct()).toBe('land');
  play.update(.2, idle, 0);
}
function walkTo(play: PlaySession, targetZ: number): void {
  for (let i = 0; i < 500 && Math.abs(play.pl.z - targetZ) > .11; i++) {
    const distance = targetZ - play.pl.z;
    play.update(.05, { x: 0, y: Math.max(-1, Math.min(1, distance / .14)) }, 0);
  }
  expect(play.pl.z).toBeCloseTo(targetZ, 0);
}

describe('전용 선착장 왕복 세션', () => {
  it('선착장 상판 보행에도 카메라 조작 기준을 적용하고 상판 지지를 유지한다', () => {
    const { play } = make();
    land(play);
    const start = { x: play.pl.x, z: play.pl.z };
    const dir = Math.sign(site.root.z - start.z);
    expect(dir).not.toBe(0);
    // 오른쪽 입력이 상판의 뭍 방향을 향하도록 카메라 기준을 돌린다.
    const moveYaw = dir * Math.PI / 2 - play.pl.yaw;
    for (let i = 0; i < 5; i++) play.update(.05, { x: 1, y: 0 }, moveYaw);
    expect((play.pl.z - start.z) * dir).toBeGreaterThan(.5);
    expect(Math.abs(play.pl.x - start.x)).toBeLessThan(1e-6);
    expect(play.walkSupport.kind).toBe('deck');
  });

  it('마른 상판에서는 발밑 물이 없어 달리고 분할 계산도 같은 속도를 유지한다', () => {
    const single = make();
    const split = make();
    land(single.play);
    land(split.play);
    expect(single.play.depthAt(single.play.pl.x, single.play.pl.z)).toBeGreaterThan(3);
    expect(single.play.walkDepthAt(single.play.pl.x, single.play.pl.z)).toBeLessThan(0);
    const origin = { ...single.play.pl };
    const input = { x: 0, y: 1 };
    for (let i = 0; i < 5; i++) {
      single.play.update(.2, input, 0, true);
      for (let j = 0; j < 4; j++) split.play.update(.05, input, 0, true);
    }
    expect(single.play.pl.x).toBeCloseTo(split.play.pl.x, 8);
    expect(single.play.pl.z).toBeCloseTo(split.play.pl.z, 8);
    expect(single.play.runMix).toBeCloseTo(1);
    expect(single.play.walkSupport.kind).toBe('deck');
    expect(single.play.pl.z - origin.z).toBeGreaterThan(5.1);
    expect(single.play.pl.z - origin.z).toBeLessThan(5.6);
    expect(single.play.running).toBe(true);
    const before = single.play.pl.z;
    single.play.update(.2, input, 0, true);
    expect(single.play.pl.z - before).toBeCloseTo(.2 * 5.6);
    expect(single.toasts).not.toContain(WALK_T.noRunWet);
    expect(single.play.missedOpen).toBe(false);

    // 상판에서 뭍으로 이어지는 마른 경사로도 동일한 보행면 판정으로 달린다.
    let reachedRamp = false;
    for (let i = 0; i < 300 && !reachedRamp; i++) {
      single.play.update(.05, input, 0, true);
      reachedRamp = single.play.walkSupport.kind === 'ramp';
    }
    expect(reachedRamp).toBe(true);
    expect(single.play.walkDepthAt(single.play.pl.x, single.play.pl.z)).toBeLessThanOrEqual(.15);
    expect(single.play.running).toBe(true);
    expect(single.toasts).not.toContain(WALK_T.noRunWet);
    for (let i = 0; i < 150 && single.play.walkSupport.kind === 'ramp'; i++) {
      single.play.update(.05, input, 0, true);
    }
    expect(single.play.walkSupport.kind).toBe('ground');
    expect(single.play.missedOpen).toBe(false);
  });

  it('달리기로 잔교 옆 가장자리를 향해도 좌표와 상판 지지면을 보호하며 막힌 뒤 이동 표시를 끈다', () => {
    const { play, toasts } = make();
    land(play);
    for (let i = 0; i < 20; i++) play.update(.1, { x: -1, y: 0 }, 0, true);
    const p = { ...play.pl };
    expect(Math.abs(pierLocal(site, p.x, p.z).t)).toBeLessThanOrEqual(1.22 + 1e-6);
    expect(play.walkSupport).toMatchObject({ kind: 'deck', pierId: site.id, y: 5.1 });
    expect(play.running).toBe(false);
    play.update(.2, { x: -1, y: 0 }, 0, true);
    expect(play.pl).toEqual(p);
    expect(play.running).toBe(false);
    expect(toasts).not.toContain(WALK_T.noRunWet);
  });

  it('실제 선착장 승하선과 복구 성공 시 달리기 섞기 및 이동 표시를 초기화한다', () => {
    const { play } = make();
    toBerth(play);
    play.runMix = .8;
    expect(play.displayAct()).toBe('land');
    expect(play.doAct()).toBe('land');
    expect(play.runMix).toBe(0);
    play.update(.2, idle, 0);
    // 같은 사다리 가까이서 이동한 뒤 실제 돌아오는 행동을 실행한다.
    for (let i = 0; i < 5; i++) play.update(.05, { x: 0, y: 1 }, 0, true);
    expect(play.runMix).toBeCloseTo(1);
    expect(play.displayAct()).toBe('board');
    expect(play.doAct()).toBe('board');
    expect(play.runMix).toBe(0);
    expect(play.running).toBe(false);
    play.update(.2, idle, 0);
    land(play);
    for (let i = 0; i < 5; i++) play.update(.05, { x: 0, y: 1 }, 0, true);
    expect(play.runMix).toBeCloseTo(1);
    expect(play.recoverPier()).toBe(true);
    expect(play.runMix).toBe(0);
    expect(play.running).toBe(false);
  });

  it('변신 중에는 선착장에 내리지 않고 탐사선으로 돌아온 뒤 내린다', () => {
    const { play } = make(PROTOTYPE_MODEL, true);
    toBerth(play);
    play.form.p = 1;
    expect(play.evalAct()).toBeNull();
    expect(play.canBeachLand()).toBe(false);
    play.form.p = 0;
    expect(play.displayAct()).toBe('land');
    expect(play.doAct()).toBe('land');
    expect(play.mode).toBe('walk');
    expect(play.form.p).toBe(0);
  });

  it('쾌속정 전방 검사도 선착장 구조물을 감지한다', () => {
    const { play } = make(PROTOTYPE_MODEL, true, () => -10);
    Object.assign(play.boat, { x: 0, z: -40, h: 0, v: 0, grounded: false, anchored: false, push: null });
    expect(play.requestForm()).toEqual({ ok: false, reason: 'structure' });
  });

  it('쾌속정 속도로 접근해도 선체가 잔교를 관통하지 않는다', () => {
    const { play } = make(PROTOTYPE_MODEL, true, () => -10);
    Object.assign(play.boat, { x: 0, z: -45, h: 0, v: 18, grounded: false, anchored: false, push: null });
    play.form.p = 1;
    let beganReturn = false;
    for (let i = 0; i < 80; i++) {
      play.update(.05, { x: 0, y: 1 }, 0);
      beganReturn ||= play.form.p < 1 || play.form.dir < 0;
      expect(boatPoints(play.boat).some(point => pierContains(sites, point.x, point.z)),
        JSON.stringify({ i, boat: play.boat, form: play.form })).toBe(false);
    }
    expect(beganReturn).toBe(true);
  });

  it('선착장 검사를 켜도 얕은 물에 닿은 선체는 기존처럼 뒤로 튕긴다', () => {
    const shore = (_x: number, z: number) => z >= 0 ? 0 : -5;
    const { play } = make({ z0: 0, terms: [] }, false, shore);
    Object.assign(play.boat, { x: 40, z: -5, h: 0, v: 8, grounded: false, anchored: false, push: null });
    let bounced = false;
    for (let i = 0; i < 40 && !bounced; i++) {
      const before = { x: play.boat.x, z: play.boat.z, v: play.boat.v };
      play.update(.05, { x: 0, y: 1 }, 0);
      if (before.v > 0 && play.boat.v < 0) {
        bounced = true;
        expect(play.boat.x).toBe(before.x);
        expect(play.boat.z).toBe(before.z);
        expect(play.depthAt(play.boat.x, play.boat.z)).toBeGreaterThan(4);
      }
    }
    expect(bounced).toBe(true);
  });

  it('같은 자리에서도 하선 금지 조건이 바뀌면 마른 땅을 다시 찾는다', () => {
    const shore = (_x: number, z: number) => z >= 0 ? 2 : -5;
    const { play, cfg } = make({ z0: 0, terms: [] }, false, shore);
    Object.assign(play.boat, { x: 40, z: -6, h: 0, v: 0, grounded: false, anchored: false, push: null });
    expect(play.evalAct()).toBe('land');
    cfg.noLanding = () => true;
    expect(play.evalAct()).toBeNull();
    cfg.noLanding = undefined;
    expect(play.evalAct()).toBe('land');
  });

  it.each([1, -1] as const)('측면 %i에서 내려 상판·경사로·뭍을 왕복하고 같은 배로 타서 출항한다', side => {
    const { play } = make();
    const b = side === 1 ? right : left;
    expect(b.enabled).toBe(true);
    land(play, side);
    expect(play.mode).toBe('walk');
    expect(play.mooring?.berth).toBe(b);
    expect(play.boat).toMatchObject({ ...b.boat, anchored: true, v: 0, push: null });
    expect(play.walkSupport).toMatchObject({ kind: 'deck', pierId: site.id, y: 5.1 });
    expect(play.depthAt(play.pl.x, play.pl.z)).toBeGreaterThan(3);
    expect(play.walkDepthAt(play.pl.x, play.pl.z)).toBeLessThan(0);
    walkTo(play, 1);
    expect(play.walkSupport.kind).toBe('ramp');
    walkTo(play, site.ramp!.length + 1);
    expect(play.walkSupport.kind).toBe('ground');
    expect(play.evalAct()).toBeNull();
    expect(play.mooring?.berth).toBe(b);
    walkTo(play, b.foot.z);
    expect(play.walkSupport.kind).toBe('deck');
    expect(play.displayAct()).toBe('board');
    expect(play.doAct()).toBe('board');
    expect(play.mooring).toBeNull();
    expect(play.boat).toMatchObject({ ...b.boat, anchored: false, v: 0 });
    const before = play.boat.z;
    for (let i = 0; i < 100; i++) play.update(.05, { x: 0, y: 1 }, 0);
    expect(play.boat.z).toBeLessThan(before - 12);
    expect(play.mode).toBe('boat');
  });

  it('상판 아래 깊은 물 때문에 물때를 놓치거나 상판 밖으로 떨어지지 않는다', () => {
    const { play } = make();
    land(play);
    // 뿌리 방향을 바라보는 사람의 왼쪽은 이 위치에서 +x이다.
    for (let i = 0; i < 20; i++) play.update(.1, { x: -1, y: 0 }, 0);
    expect(Math.abs(pierLocal(site, play.pl.x, play.pl.z).t)).toBeLessThanOrEqual(1.22 + 1e-6);
    expect(play.walkSupport.kind).toBe('deck');
    play.update(60, idle, 0);
    expect(play.missedOpen).toBe(false);
    expect(play.warnOn).toBe(false);
  });

  it('반대쪽 사다리와 육지에서는 기존 해변 승선 규칙으로 돌아가지 않는다', () => {
    const { play } = make();
    land(play);
    walkTo(play, right.foot.z + 2);
    for (let i = 0; i < 10; i++) play.update(.05, { x: 1, y: 0 }, 0);
    walkTo(play, right.foot.z);
    expect(play.pl.x).toBeLessThan(0);
    expect(play.evalAct()).toBeNull();
    expect(play.doAct()).toBeNull();
    expect(play.boat).toMatchObject({ ...right.boat, anchored: true });
  });

  it('직전에 표시한 접안 위치가 반대쪽으로 바뀌면 입력을 취소한다', () => {
    const { play } = make();
    toBerth(play);
    expect(play.displayAct()).toBe('land');
    toBerth(play, -1);
    const before = { ...play.boat };
    expect(play.doAct()).toBeNull();
    expect(play.mode).toBe('boat');
    expect(play.boat).toEqual(before);
    expect(play.displayAct()).toBe('land');
    expect(play.doAct()).toBe('land');
    expect(play.mooring?.berth).toBe(left);
  });

  it('물때가 바뀐 뒤에는 오래된 하선 행동이 해변 하선이나 밀어내기로 바뀌지 않는다', () => {
    const { play, clock } = make();
    toBerth(play);
    expect(play.displayAct()).toBe('land');
    clock.t = 6.149;
    expect(play.doAct()).toBeNull();
    expect(play.mooring).toBeNull();
    expect(play.mode).toBe('boat');
  });

  it('썰물에는 배가 제자리에 남고 다음 승선 시간으로 이동한 후 직접 타야 한다', () => {
    const { play, clock } = make();
    land(play);
    clock.t = 6.149;
    play.update(.05, idle, 0);
    expect(play.walkSupport.kind).toBe('deck');
    expect(play.boat).toMatchObject({ ...right.boat, anchored: true, grounded: true, v: 0 });
    expect(play.boatWaterY).toBeGreaterThan(play.lv);
    expect(play.displayAct()).toBeNull();
    const window = play.pierWindow();
    expect(window?.[0]).toBeGreaterThan(clock.t);
    expect(play.waitForPier()).toBe(true);
    expect(clock.skipping).toBe(true);
    for (let i = 0; i < 120 && clock.skipping; i++) {
      clock.advance(.05);
      play.update(.05, idle, 0);
    }
    expect(clock.skipping).toBe(false);
    expect(level(PROTOTYPE_MODEL, clock.t)).toBeGreaterThanOrEqual(right.minWater - 1e-6);
    expect(play.mode).toBe('walk');
    expect(play.displayAct()).toBe('board');
    expect(play.doAct()).toBe('board');
  });

  it('16일 동안 유효한 수위가 없으면 검증한 마지막 자세로 복구하고 방문 기록을 보존한다', () => {
    const model: TideModel = { z0: 4, terms: [] };
    const { play, clock, stamps } = make(model);
    land(play);
    stamps.add({ id: 'old', title: '기존 도장', clock: '12:00', level: 0 });
    // A changed scenario has no usable future water; a validated last pose still floats.
    model.z0 = 1.8;
    play.update(.05, idle, 0);
    expect(play.pierWindow()).toBeNull();
    expect(play.waitForPier()).toBe(false);
    expect(play.recoverPier()).toBe(true);
    expect(play.mode).toBe('boat');
    expect(play.mooring).toBeNull();
    expect(play.boat.anchored).toBe(false);
    expect(stamps.has('old')).toBe(true);
    expect(clock.skipping).toBe(false);
  });

  it('같은 물때에 마지막 접안 위치가 얕으면 안전했던 시작 자세와 시각으로 돌아온다', () => {
    const { play, clock, stamps } = make();
    land(play);
    stamps.add({ id: 'old', title: '기존 도장', clock: '12:00', level: 0 });
    clock.t = 6.149;
    play.update(.05, idle, 0);
    expect(play.boat.grounded).toBe(true);
    expect(play.recoverPier()).toBe(true);
    expect(clock.t).toBe(0);
    expect(play.boat).toMatchObject({ x: 25, z: -40, anchored: false });
    expect(stamps.has('old')).toBe(true);
  });

  it('55m 진입과 65m 해제 사이에서는 안내만 유지하고 전용 하선으로 전환하지 않는다', () => {
    const { play } = make();
    Object.assign(play.boat, { x: 54, z: -27 });
    expect(play.pierAssessment()).toBeNull();
    expect(play.approachAssessment()?.reason).toBe('approach');
    expect(play.approachAssessment()?.action).toBeNull();
    play.boat.x = 60;
    expect(play.approachAssessment()?.berth.side).toBe(1);
    play.boat.x = 66;
    expect(play.approachAssessment()).toBeNull();
  });

  it('회전·이동 중 선체가 잔교나 모서리를 뚫지 않으며 모델 상태에 의존하지 않는다', () => {
    const { play } = make();
    Object.assign(play.boat, { x: 8, z: -18, h: -Math.PI / 2, v: 10 });
    play.update(2, { x: 0, y: 1 }, 0);
    expect(play.boat.x).toBeGreaterThanOrEqual(1.5 + 3.2);
    expect(play.mode).toBe('boat');
  });

  it('창 잠금을 우회해도 침수 위험이 있는 도보 시간 이동은 거절한다', () => {
    const { play, clock } = make();
    clock.t = 6.149;
    play.mode = 'walk';
    play.pl.x = 20;
    play.pl.z = -1;
    play.uiLock = true;
    play.refresh();
    expect(play.trySkip(clock.t + 6, true)).toBe(false);
  });

  it('얕은 물 반동과 선착장 충돌이 같은 프레임에 겹쳐도 속도를 두 번 뒤집지 않는다', () => {
    const shore = (_x: number, z: number) => z >= -10 ? 0 : -5;
    const { play } = make({ z0: 0, terms: [] }, false, shore);
    // 잔교 끝단 가까이 얕은 경계에서 선수를 돌려 stepBoat 반동 + sweptBoat 차단이 동시에 일어나게 한다.
    Object.assign(play.boat, { x: 4.5, z: -10.05, h: -0.25, v: 6, grounded: false, anchored: false, push: null });
    play.update(0.05, { x: 1, y: 1 }, 0);
    expect(play.boat.v).toBeLessThanOrEqual(0);
  });
});
