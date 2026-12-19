import { describe, it, expect } from 'vitest';
import { FORM, advanceForm, canStart, formMix, newForm, probeAhead, puldeungSlowZone, type FormBeat, type FormGuards, type FormReason, type FormProbe } from './form';
import { BOAT, newBoat, stepBoat } from './boat';
import { PlaySession, type PlayConfig } from './session';
import { GameClock } from './clock';
import { StampBook } from '../journal/stamps';

const still = { x: 0, y: 0 };
const ahead = { x: 0, y: 1 };
const valid: FormGuards = { enabled: true, boat: true, locked: false, grounded: false, anchored: false, pushing: false };
const deep = { depthAt: () => 5, limit: 1e6 };
const start = { x: 0, z: 0, h: 0 };

function setup(opts: Partial<PlayConfig> = {}) {
  const notices: [FormReason, boolean][] = [], beats: FormBeat[] = [];
  const clock = new GameClock(0, 0);
  const p = new PlaySession({
    model: { z0: 0, terms: [] }, clock, heightAt: () => -10, size: 3000, bar: null,
    formEnabled: true, stamps: new StampBook(),
    events: { toast() {}, tone() {}, warn() {}, missed() {}, formNotice: (why, auto) => notices.push([why, auto]), formBeat: (beat) => beats.push(beat) },
    ...opts,
  });
  p.reset(start);
  return { p, clock, notices, beats };
}
function tick(p: PlaySession, sec: number, inp = still, freq = 60) {
  const count = Math.round(sec * freq);
  for (let i = 0; i < count; i++) p.update(sec / count, inp, 0);
}
function open(p: PlaySession) {
  expect(p.requestForm().ok).toBe(true);
  tick(p, 2.6);
  expect(p.form.p).toBe(1);
}

describe('P01–P02 성능 섞임과 한 시간축', () => {
  it('0~1 제한, .69 경계와 부드러운 섞임', () => {
    expect([formMix(-2), formMix(0), formMix(0.69), formMix(0.845), formMix(1), formMix(2)]).toEqual([0, 0, 0, expect.closeTo(.5, 8), 1, 1]);
  });
  it('진행도 반전과 정확한 끝점, 30·60 Hz', () => {
    for (const hz of [30, 60]) {
      const f = newForm();
      f.dir = 1;
      for (let i = 0; i < Math.round(1.3 * hz); i++) advanceForm(f, 1 / hz);
      expect(f.p).toBeCloseTo(.5);
      f.dir = -1;
      for (let i = 0; i < Math.round(.9 * hz); i++) advanceForm(f, 1 / hz);
      expect([f.p, f.dir]).toEqual([0, 0]);
      f.dir = 1;
      advanceForm(f, 2.6);
      expect([f.p, f.dir]).toEqual([1, 0]);
      f.dir = -1;
      advanceForm(f, 1.8 * .31);
      expect(formMix(f.p)).toBeCloseTo(0, 9);
      advanceForm(f, 1.8 * .69);
      expect([f.p, f.dir]).toEqual([0, 0]);
    }
  });
  it('세션의 전개와 반전 알림은 실제 교차만 반영', () => {
    const { p, beats } = setup();
    expect(p.requestForm().ok).toBe(true);
    tick(p, 1.3);
    expect(p.form.p).toBeCloseTo(.5);
    expect(p.requestForm().ok).toBe(true);
    tick(p, .9);
    expect([p.form.p, p.form.dir]).toEqual([0, 0]);
    expect(beats).toEqual(['start', 'return']);
    open(p);
    tick(p, 1);
    expect(beats).toEqual(['start', 'return', 'start', 'rise']);
    expect(p.formUsed).toBe(true);
    expect(p.boat.v).toBe(0);
  });
});

describe('P03–P05 전방 살핌과 입수 판정', () => {
  it('3 이상만 전개, 2 미만만 복귀', () => {
    for (const d of [3, 2.99, 2, 1.99]) {
      const sample = probeAhead(start, { ...deep, depthAt: () => d });
      expect(canStart(valid, newForm(), sample).ok).toBe(d >= 3);
      expect(sample.depth < FORM.returnDepth).toBe(d < 2);
    }
  });
  it('31곳을 확인하며 정면·좌우 줄 어느 쪽도 빠지지 않는다', () => {
    const points: [number, number][] = [];
    const o = { ...deep, depthAt: (x: number, z: number) => (points.push([x, z]), x < -12 && z > 30 ? 1.8 : 6) };
    expect(probeAhead(start, o)).toEqual({ depth: 1.8, reason: 'shallow' });
    expect(points).toHaveLength(31);
    expect(new Set(points.map(v => v.join(','))).size).toBe(31);
    expect(points.some(([x]) => x > 15)).toBe(true);
    expect(points.some(([x, z]) => x === 0 && z === 50)).toBe(true);
  });
  it('3m 폭 방파제가 깊은 표본 사이를 지나도 줄 전체 검사에 걸린다', () => {
    const calls: number[][] = [];
    // z=21..24의 좁은 판은 정면 5m 표본에서는 빠진다
    const opts: FormProbe = { ...deep, blocked: (...v) => { calls.push(v); return v[1] < 21 && v[3] >= 24; } };
    expect(probeAhead(start, opts)).toEqual({ depth: 0, reason: 'structure' });
    expect(calls).toHaveLength(3);
    expect(probeAhead(start, deep).depth).toBe(5);
    const { p } = setup({ pathBlocked: () => true });
    expect(p.requestForm()).toEqual({ ok: false, reason: 'structure' });
  });
  it('배 자리, 경계 안쪽/바깥쪽, 잘못된 수심', () => {
    expect(probeAhead(start, { ...deep, depthAt: (x, z) => x === 0 && z === 0 ? 1.9 : 5 }).depth).toBe(1.9);
    expect(probeAhead(start, { ...deep, limit: 50 }).depth).toBe(5);
    expect(probeAhead(start, { ...deep, limit: 49.99 })).toEqual({ depth: 0, reason: 'boundary' });
    expect(probeAhead(start, { ...deep, depthAt: () => NaN })).toEqual({ depth: 0, reason: 'invalid' });
  });
  it('모든 가드의 원인이 독립적이다', () => {
    const f = newForm(), s = { depth: 5, reason: 'shallow' } as const;
    const cases = [
      [{ enabled: false }, 'locked'], [{ boat: false }, 'walk'],
      [{ locked: true }, 'locked'], [{ grounded: true }, 'grounded'],
      [{ anchored: true }, 'anchored'], [{ pushing: true }, 'pushing'],
    ] as const;
    expect(canStart(valid, f, s)).toEqual({ ok: true });
    for (const [over, reason] of cases) expect(canStart({ ...valid, ...over }, f, s)).toEqual({ ok: false, reason });
    f.cooldown = 3;
    expect(canStart(valid, f, s)).toEqual({ ok: false, reason: 'cooldown' });
  });
  it('HUD/길잡이는 한 샘플을 함께 쓰고 T는 새 샘플을 얻는다', () => {
    let samples = 0;
    let depth = 10;
    const { p } = setup({ heightAt: (_x, z) => { if (z > 2) samples++; return -depth; } });
    expect(p.canTransform().ok).toBe(true);
    const n = samples;
    p.canTransform(); p.canTransform();
    expect(samples).toBe(n);
    depth = 2.9;
    expect(p.requestForm()).toEqual({ ok: false, reason: 'shallow' });
    expect(samples).toBeGreaterThan(n);
  });
  it('물가를 향해도 회전하여 깊은 방향이면 즉시 다시 확인한다', () => {
    const { p } = setup({ heightAt: (_x, z) => z >= 30 ? -1 : -8 });
    expect(p.requestForm()).toEqual({ ok: false, reason: 'shallow' });
    p.boat.h = Math.PI;
    expect(p.requestForm().ok).toBe(true);
  });
  it('실제 풀등 규칙은 거리·원 지형 높이 조건을 모두 만족해야 한다', () => {
    for (const d of [519.9, 520, 520.1]) for (const h of [-5.01, -5, -4.99]) {
      const slow = puldeungSlowZone(start, () => h);
      expect(slow(d, 0)).toBe(d <= 520 && h > -5);
    }
    for (const lv of [-4, 2]) {
      const slowZone = puldeungSlowZone({ x: 0, z: 500 }, () => -4.99);
      const { p } = setup({ model: { z0: lv, terms: [] }, slowZone, heightAt: () => -12 });
      expect(p.requestForm()).toEqual({ ok: false, reason: 'sandbar' });
    }
    // 이미 느린 구역 안이라면 앞에 마른 땅이 있어도 풀등의 까닭을 잃지 않는다.
    const sample = probeAhead(start, { ...deep, slowZone: (x, z) => x === 0 && z === 0, depthAt: (_, z) => z > 25 ? -2 : 5 });
    expect(sample).toEqual({ depth: -2, reason: 'sandbar' });
  });
});

describe('P06 자동 복귀와 물리 속도', () => {
  it('정지 중 수심 2.00은 유지, 1.99는 복귀. 반복 요청과 경고 간격', () => {
    let depth = 6;
    const { p, notices, beats } = setup({ heightAt: () => -depth });
    open(p);
    depth = 2;
    tick(p, 1);
    expect(p.form.p).toBe(1);
    depth = 1.99;
    tick(p, .11);
    expect(p.form.autoReturning).toBe(true);
    expect(p.requestForm()).toEqual({ ok: false, reason: 'cooldown' });
    tick(p, 1.7);
    // scan timing can consume first fraction of tick; step until p=0 then check exact cooldown.
    while (p.form.dir !== 0) p.update(1/60, still, 0);
    expect(p.form.p).toBe(0);
    expect(notices.filter(v => v[1])).toEqual([['shallow', true]]);
    expect(beats.filter(b => b === 'return')).toHaveLength(1);
    depth = 6;
    // cooldown counting is from actual arrival, not renewed on every unsafe sample.
    const remaining = p.form.cooldown;
    tick(p, remaining - .01);
    expect(p.requestForm()).toEqual({ ok: false, reason: 'cooldown' });
    p.update(.01, still, 0);
    expect(p.requestForm().ok).toBe(true);
    tick(p, .2);
    depth = 1.2;
    tick(p, 1.0);
    expect(p.form.p).toBe(0);
    expect(notices.filter(v => v[1])).toHaveLength(1);
  });
  it('가는 길이 막히면 최대속도에서 가속을 계속 쥐어도 탐사선 속도로 돌아온다', () => {
    let blocked = false;
    const { p } = setup({ pathBlocked: () => blocked });
    open(p);
    p.boat.v = 16.8;
    blocked = true;
    p.form.scanDue = 0;
    const z = p.boat.z;
    let speeds: number[] = [];
    for (let i = 1; i <= 108; i++) {
      p.update(1/60, ahead, 0);
      if ([30, 60, 108].includes(i)) speeds.push(p.boat.v);
    }
    expect(p.form.p).toBe(0);
    expect(speeds[0]).toBeCloseTo(12.9, 0);
    expect(speeds[1]).toBeCloseTo(9.7, 0);
    expect(speeds[2]).toBeCloseTo(8.5, 0);
    expect(p.boat.z - z).toBeGreaterThan(19);
    expect(p.boat.z - z).toBeLessThan(23);
  });
  it('물가 앞에서 감속하고 튕기기 직전 속도는 9m/s를 넘지 않는다', () => {
    const { p } = setup({ heightAt: (_x, z) => z > 250 ? 0 : -8 });
    open(p);
    p.boat.v = 16.8;
    let n = 0;
    for (let i = 0; i < 1200; i++) {
      p.update(1/60, ahead, 0);
      if (p.lastApproachSpeed !== null) {
        n++;
        expect(p.lastApproachSpeed).toBeLessThanOrEqual(9);
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(p.form.p).toBe(0);
  });
  it('30·60Hz 정상 운항은 상세설계 속도와 맞는다', () => {
    for (const [hz, survey, foil] of [[30, 8.21, 16.72], [60, 8.29, 16.86]]) {
      const { p } = setup({ size: 1e6 });
      tick(p, 30, ahead, hz);
      expect(Math.abs(p.boat.v - survey)).toBeLessThan(.1);
      open(p);
      tick(p, 30, ahead, hz);
      expect(Math.abs(p.boat.v - foil)).toBeLessThan(.1);
    }
  });
});

describe('P07–P08 종전 운항과 활동 경계', () => {
  it('기능 꺼짐과 탐사선 기본 경로는 5인자 배 물리와 같고 이전 탐사선 인자는 바뀌지 않는다', () => {
    const depthAt = (_x: number, z: number) => z > 90 ? 0 : 5;
    for (const enabled of [false, true]) {
      const { p } = setup({ formEnabled: enabled, heightAt: (x, z) => -depthAt(x, z) });
      const reference = newBoat();
      for (let i = 0; i < 2400; i++) {
        const input = { x: Math.sin(i * .012), y: i < 900 ? 1 : i < 1600 ? -1 : 0 };
        stepBoat(reference, input, 1/60, depthAt, 1410);
        p.update(1/60, input, 0);
        expect(p.boat).toEqual(reference);
      }
    }
  });
  it('T 직후 같은 프레임 E·T, 중간 복귀, 하선·재승선', () => {
    // 남쪽은 깊은 바다, 북쪽 20m 뒤에 마른 땅
    const { p } = setup({ heightAt: (_x, z) => z < -10 ? 2 : -8 });
    expect(p.evalAct()).toBe('land');
    expect(p.requestForm().ok).toBe(true);
    expect(p.doAct()).toBeNull();
    expect(p.requestForm().ok).toBe(true);
    expect([p.form.p, p.form.dir]).toEqual([0, 0]);
    open(p);
    expect(p.requestForm().ok).toBe(true);
    tick(p, .5);
    expect(p.doAct()).toBeNull();
    tick(p, 1.3);
    expect(p.doAct()).toBe('land');
    expect(p.form.p).toBe(0);
    expect(p.requestForm()).toEqual({ ok: false, reason: 'walk' });
    expect(p.doAct()).toBe('board');
    expect(p.form.p).toBe(0);
  });
  it('잠금, 거절된 시간 변경, 재시작, 즉시 복귀 경계', () => {
    const { p, clock } = setup();
    open(p);
    p.boat.v = 16;
    p.uiLock = true;
    expect(p.requestForm()).toEqual({ ok: false, reason: 'locked' });
    expect(p.trySkip(clock.t + 1)).toBe(false);
    expect(p.form.p).toBe(1);
    p.uiLock = false;
    p.resetForm();
    expect([p.form.p, p.form.dir, p.boat.v]).toEqual([0, 0, BOAT.vMax]);
    expect(p.formUsed).toBe(true);
    open(p);
    p.restartFromBoat();
    expect([p.form.p, p.form.dir, p.boat.v]).toEqual([0, 0, 0]);
    p.reset(start);
    expect(p.formUsed).toBe(false);
  });
});
