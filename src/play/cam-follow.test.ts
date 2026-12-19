import { describe, expect, it } from 'vitest';
import { CamFollow, FOLLOW, deg, wrap, type FollowAfter, type FollowBefore } from './cam-follow';
import { WALK, moveVector, stepWalk } from './walk';

const DT = 1 / 60;
const B: FollowBefore = { dt: DT, enabled: true, walking: true, walkStart: 0, look: 0, dragged: false, inp: { x: 0, y: 0 } };
const A: FollowAfter = { dt: DT, enabled: true, calm: false, walking: true, facing: 0, moved: false, boatSpeed: 0, steer: 0, look: 0 };
const frames = (secs: number): number => Math.round(secs / DT);

/** 몸이 facing 쪽을 보며 secs초 동안 걷는다(moved). 프레임마다 걷기 카메라 방향을 적는다 */
function walkFacing(f: CamFollow, facing: number, secs: number, o: Partial<FollowAfter> = {}): number[] {
  const out: number[] = [];
  for (let i = 0; i < frames(secs); i++) {
    f.before({ ...B });
    f.after({ ...A, facing, moved: true, ...o });
    out.push(f.base);
  }
  return out;
}
const at = (log: number[], t: number): number => log[frames(t) - 1];
const firstTurn = (log: number[]): number => (log.findIndex((v) => Math.abs(v) > 1e-9) + 1) * DT;
const maxStep = (log: number[]): number => Math.max(...log.slice(1).map((v, i) => Math.abs(wrap(v - log[i]))));

describe('걷기 따라 돌기', () => {
  it('꺼 두면 지금과 같다: 끈 만큼만 돌고, 조작은 그 카메라 기준이며, 몸을 따라 돌지 않는다', () => {
    const f = new CamFollow();
    const r = f.before({ ...B, enabled: false, walkStart: 1, look: 0.4, dragged: true, inp: { x: 1, y: 0 } });
    expect(r.move).toBeCloseTo(0.4, 9);
    expect(r.look).toBe(0);
    for (let i = 0; i < 300; i++) {
      expect(f.before({ ...B, enabled: false, walkStart: 1, inp: { x: 1, y: 0 } }).move).toBeCloseTo(0.4, 9);
      expect(f.after({ ...A, enabled: false, facing: 2.5, moved: true })).toBe(0);
    }
    expect(f.base).toBeCloseTo(1.4, 9);
  });

  it('몸이 90° 돌아 걸으면 0.3초 뒤에 돌기 시작해 2초 안에 몸 뒤로 온다(1초에 150° 넘게는 돌지 않는다)', () => {
    const log = walkFacing(new CamFollow(), deg(90), 2.5);
    expect(firstTurn(log)).toBeGreaterThanOrEqual(0.3);
    expect(firstTurn(log)).toBeLessThan(0.34);
    expect(Math.abs(wrap(deg(90) - at(log, 1.5)))).toBeLessThan(deg(5));
    expect(Math.abs(wrap(deg(90) - at(log, 2.0)))).toBeLessThan(deg(1));
    expect(maxStep(log)).toBeLessThanOrEqual(FOLLOW.walk.maxRate * DT + 1e-9);
  });

  it('0.3초보다 짧게 방향을 바꿨다 멈추면 돌지 않는다', () => {
    const f = new CamFollow();
    walkFacing(f, deg(90), 0.25);
    walkFacing(f, deg(90), 2, { moved: false });
    expect(f.base).toBe(0);
    expect(f.turning).toBe(false);
  });

  it('4°보다 작은 차이로는 돌지 않는다', () => {
    const f = new CamFollow();
    walkFacing(f, deg(3.5), 3);
    expect(f.base).toBe(0);
  });

  it('돌기 시작하면 멈춰도 끝까지 돈다', () => {
    const f = new CamFollow();
    walkFacing(f, deg(90), 0.4);
    expect(f.turning).toBe(true);
    walkFacing(f, deg(90), 3, { moved: false });
    expect(Math.abs(wrap(deg(90) - f.base))).toBeLessThan(FOLLOW.done);
    expect(f.turning).toBe(false);
  });

  it('뒤로 돌아(180°) 걸으면 한쪽으로만 돌아 3초 안에 끝난다', () => {
    const log = walkFacing(new CamFollow(), Math.PI, 3);
    const steps = log.slice(1).map((v, i) => wrap(v - log[i])).filter((d) => d !== 0);
    expect(steps.every((d) => Math.sign(d) === Math.sign(steps[0]))).toBe(true);
    expect(Math.abs(wrap(Math.PI - log[log.length - 1]))).toBeLessThan(deg(1));
  });

  it('흔들림 줄이기: 0.6초 뒤에 돌기 시작하고, 절반 빠르기로 돈다', () => {
    const log = walkFacing(new CamFollow(), deg(90), 4.5, { calm: true });
    expect(firstTurn(log)).toBeGreaterThanOrEqual(0.6);
    expect(firstTurn(log)).toBeLessThan(0.64);
    expect(maxStep(log)).toBeLessThanOrEqual(FOLLOW.walkCalm.maxRate * DT + 1e-9);
    expect(Math.abs(wrap(deg(90) - at(log, 4.5)))).toBeLessThan(deg(1));
  });

  it('화면을 끌면 돌던 것이 그 자리에서 멈춘다', () => {
    const f = new CamFollow();
    walkFacing(f, deg(90), 0.6);
    const mid = f.base;
    expect(mid).toBeGreaterThan(0);
    f.before({ ...B, dragged: true });
    walkFacing(f, deg(90), 2, { moved: false });
    expect(f.base).toBeCloseTo(mid, 9);
  });

  it('설정을 끄면 돌던 중이어도 그 자리에서 멈추고, 되돌아가지 않는다', () => {
    const f = new CamFollow();
    walkFacing(f, deg(90), 0.6);
    const mid = f.base;
    for (let i = 0; i < 120; i++) {
      f.before({ ...B, enabled: false });
      f.after({ ...A, enabled: false, facing: deg(90), moved: true });
    }
    expect(f.base).toBeCloseTo(mid, 9);
  });

  it('걷기 시작 방향이 바뀌면(배에서 내림) 카메라는 그 방향에서 다시 시작한다', () => {
    const f = new CamFollow();
    walkFacing(f, deg(90), 3);
    f.before({ ...B, walking: false });
    f.before({ ...B, walkStart: deg(-40) });
    expect(f.base).toBeCloseTo(deg(-40), 9);
    expect(f.locked || f.turning || f.lookPending).toBe(false);
    f.before({ ...B, walkStart: deg(-40), inp: { x: 1, y: 0 }, look: 0.4, dragged: true });
    expect(f.lookPending && f.locked).toBe(true);
    f.before({ ...B, walkStart: deg(10) });
    expect(f.base).toBeCloseTo(deg(10), 9);
    expect(f.locked || f.turning || f.lookPending).toBe(false);
  });
});

describe('조작 기준 지키기', () => {
  it('막대를 같은 쪽으로 미는 동안에는 밀기 시작한 때의 카메라 방향을 기준으로 걷는다', () => {
    const f = new CamFollow();
    for (let i = 0; i < frames(4); i++) {
      expect(f.before({ ...B, inp: { x: 1, y: 0 } }).move).toBe(0);
      f.after({ ...A, facing: deg(90), moved: true });
    }
    expect(Math.abs(wrap(deg(90) - f.base))).toBeLessThan(deg(1)); // 그동안 카메라는 몸 뒤로 돌았다
    expect(f.locked).toBe(true);
  });

  it('놓고 0.12초가 지나면 기준을 풀고, 그보다 빨리 다시 누르면 처음 기준을 지킨다', () => {
    const f = new CamFollow();
    for (let i = 0; i < frames(3); i++) {
      f.before({ ...B, inp: { x: 1, y: 0 } });
      f.after({ ...A, facing: deg(90), moved: true });
    }
    for (let i = 0; i < 6; i++) f.before({ ...B }); // 0.1초 놓음
    expect(f.before({ ...B, inp: { x: 1, y: 0 } }).move).toBe(0);
    for (let i = 0; i < 9; i++) f.before({ ...B }); // 0.15초 놓음
    expect(f.locked).toBe(false);
    expect(f.before({ ...B, inp: { x: 1, y: 0 } }).move).toBeCloseTo(f.base, 9);
  });

  it('막대 방향을 35°보다 많이 바꾸면 그때의 카메라 방향으로 기준을 새로 잡는다', () => {
    const f = new CamFollow();
    for (let i = 0; i < frames(3); i++) {
      f.before({ ...B, inp: { x: 1, y: 0 } });
      f.after({ ...A, facing: deg(90), moved: true });
    }
    expect(f.before({ ...B, inp: { x: Math.cos(deg(30)), y: Math.sin(deg(30)) } }).move).toBe(0); // 30°: 그대로
    expect(f.before({ ...B, inp: { x: 0, y: 1 } }).move).toBeCloseTo(f.base, 9); // 90°: 새 기준
  });

  it('가운데 근처(0.3 미만)에서 흔들리는 막대로는 기준이 바뀌지 않는다', () => {
    const f = new CamFollow();
    expect(f.before({ ...B, inp: { x: 1, y: 0 } }).move).toBe(0);
    for (let i = 0; i < 60; i++) f.after({ ...A, facing: deg(90), moved: true });
    for (const a of [0, 90, 180, 270]) {
      expect(f.before({ ...B, inp: { x: 0.2 * Math.sin(deg(a)), y: 0.2 * Math.cos(deg(a)) } }).move).toBe(0);
    }
  });

  it('막대를 미는 중에 화면을 끌면 그만큼 걷는 방향도 돈다(지금처럼 끌면서 방향을 바꿀 수 있다)', () => {
    const f = new CamFollow();
    expect(f.before({ ...B, inp: { x: 0, y: 1 } }).move).toBe(0);
    const r = f.before({ ...B, look: 0.3, dragged: true, inp: { x: 0, y: 1 } });
    expect(r.move).toBeCloseTo(0.3, 9);
    expect(r.look).toBe(0);
    expect(f.base).toBeCloseTo(0.3, 9);
  });

  it('평평한 땅에서 오른쪽을 4초 누르면 곧게 걷는다(카메라가 돌아도 원을 그리지 않는다)', () => {
    const pl = { x: 0, z: 0, yaw: 0 };
    let facing = 0;
    const f = new CamFollow();
    for (let i = 0; i < frames(4); i++) {
      const { move } = f.before({ ...B, walkStart: pl.yaw, inp: { x: 1, y: 0 } });
      const x0 = pl.x;
      const z0 = pl.z;
      const r = stepWalk(pl, moveVector(pl.yaw + move, { x: 1, y: 0 }), DT, () => -1);
      if (!Number.isNaN(r.angle)) facing = r.angle;
      f.after({ ...A, facing, moved: Math.hypot(pl.x - x0, pl.z - z0) > 1e-4 });
    }
    expect(pl.x).toBeCloseTo(-WALK.speed * 4, 8);
    expect(Math.hypot(pl.x, pl.z)).toBeCloseTo(WALK.speed * 4, 8);
    expect(Math.abs(pl.z)).toBeLessThan(1e-6);
    expect(Math.abs(wrap(facing - f.base))).toBeLessThan(deg(1)); // 카메라는 몸 뒤에 와 있다
  });
});

describe('둘러본 화면 되돌리기', () => {
  /** 걷는 중 화면을 start만큼 끈 뒤 secs초 동안, 몸이 facing을 보며 moved인 채로 카메라 방향을 적는다 */
  function walkAfterDrag(start: number, facing: number, secs: number, o: Partial<FollowAfter> = {}): { f: CamFollow; log: number[] } {
    const f = new CamFollow();
    f.before({ ...B, look: start, dragged: true });
    const log: number[] = [];
    for (let i = 0; i < frames(secs); i++) {
      if (i > 0) f.before({ ...B });
      f.after({ ...A, facing, moved: true, ...o });
      log.push(f.base);
    }
    return { f, log };
  }

  /** 배에서 화면을 start만큼 끈 뒤 secs초 동안의 둘러본 각도 */
  function boatAfterDrag(start: number, secs: number, o: Partial<FollowAfter>): number[] {
    const f = new CamFollow();
    let look = f.before({ ...B, walking: false, look: start, dragged: true }).look;
    const out: number[] = [];
    for (let i = 0; i < frames(secs); i++) {
      if (i > 0) look = f.before({ ...B, walking: false, look }).look;
      look = f.after({ ...A, walking: false, ...o, look });
      out.push(look);
    }
    return out;
  }

  it('걷기: 끈 뒤 1.5초 동안은 그대로이고, 그 뒤 걷는 동안 몸 뒤로 천천히 돌아온다', () => {
    const { f, log } = walkAfterDrag(deg(90), 0, 5);
    expect(at(log, 1.45)).toBeCloseTo(deg(90), 9);
    expect(at(log, 2.0)).toBeLessThan(deg(90));
    expect(Math.abs(at(log, 4.5))).toBeLessThan(FOLLOW.done);
    expect(maxStep(log)).toBeLessThanOrEqual(FOLLOW.back.maxRate * DT + 1e-9);
    expect(f.lookPending).toBe(false);
  });

  it('걷기: 멈춰 있으면 끌어 둔 화면을 그대로 둔다', () => {
    const { log } = walkAfterDrag(deg(90), 0, 10, { moved: false });
    expect(log[log.length - 1]).toBeCloseTo(deg(90), 9);
  });

  it('걷기: 끌어서 본 쪽으로 걸어가면 카메라는 그대로다(지나쳐 돌지 않는다)', () => {
    const { f, log } = walkAfterDrag(deg(90), deg(90), 5);
    expect(Math.max(...log.map((v) => Math.abs(wrap(v - deg(90)))))).toBeLessThan(1e-9);
    expect(f.lookPending).toBe(false);
  });

  it('배: 빠르기가 0.3 m/s를 넘거나 키를 돌리면 되돌아오고, 떠 있기만 하면 그대로다', () => {
    expect(at(boatAfterDrag(deg(60), 5, { boatSpeed: 2 }), 5)).toBe(0);
    expect(at(boatAfterDrag(deg(60), 5, { steer: 0.5 }), 5)).toBe(0);
    expect(at(boatAfterDrag(deg(60), 5, { boatSpeed: 0.2 }), 5)).toBe(deg(60));
  });

  it('배: 끈 뒤 1.5초 동안은 그대로이고, 1초에 90° 넘게는 돌지 않는다', () => {
    const log = boatAfterDrag(deg(90), 5, { boatSpeed: 2 });
    expect(at(log, 1.45)).toBe(deg(90));
    expect(at(log, 2.0)).toBeLessThan(deg(90));
    for (let i = 1; i < log.length; i++) expect(log[i - 1] - log[i]).toBeLessThanOrEqual(FOLLOW.back.maxRate * DT + 1e-9);
    expect(at(log, 5)).toBe(0);
  });

  it('흔들림 줄이기: 끈 뒤 2.5초 동안 그대로이고, 절반 빠르기로 되돌아온다', () => {
    const log = boatAfterDrag(deg(90), 9, { boatSpeed: 2, calm: true });
    expect(at(log, 2.45)).toBe(deg(90));
    expect(at(log, 3.0)).toBeLessThan(deg(90));
    for (let i = 1; i < log.length; i++) expect(log[i - 1] - log[i]).toBeLessThanOrEqual(FOLLOW.backCalm.maxRate * DT + 1e-9);
    expect(at(log, 9)).toBe(0);
  });

  it('배: 반 바퀴 넘게 돌려 둔 각도도 가까운 쪽으로 돌아온다', () => {
    const log = boatAfterDrag(deg(300), 6, { boatSpeed: 2 });
    expect(at(log, 2.0)).toBeGreaterThan(deg(-60)); // −60°에서 0 쪽으로
    expect(at(log, 2.0)).toBeLessThan(0);
    expect(at(log, 6)).toBe(0);
  });
});

describe('경계값·프레임률·실제 이동 회귀', () => {
  const stick = (angle: number, m = 1) => ({ x: Math.sin(deg(angle)) * m, y: Math.cos(deg(angle)) * m });

  it('4°는 추적을 시작하지 않고 4.01°에서는 대기가 끝나면 시작한다', () => {
    const f = new CamFollow();
    walkFacing(f, deg(4), 3);
    expect(f.base).toBe(0);
    expect(f.turning).toBe(false);
    walkFacing(f, deg(4.01), 0.3);
    expect(f.base).toBeGreaterThan(0);
    expect(f.turning).toBe(true);
  });

  it('35° 정확히와 ±180° 경계 2°는 기준 유지, 35.01°는 새 기준', () => {
    const f = new CamFollow();
    expect(f.before({ ...B, inp: stick(0) }).move).toBe(0);
    f.base = deg(90);
    expect(f.before({ ...B, inp: stick(35) }).move).toBe(0);
    expect(f.before({ ...B, inp: stick(35.01) }).move).toBeCloseTo(deg(90), 9);

    const cross = new CamFollow();
    cross.before({ ...B, inp: stick(179) });
    cross.base = deg(90);
    expect(cross.before({ ...B, inp: stick(-179) }).move).toBe(0);
  });

  it('최초 고정은 0.05 초과, 갱신은 0.30 초과에서만 한다', () => {
    const f = new CamFollow();
    f.before({ ...B, inp: { x: 0, y: 0.05 } });
    expect(f.locked).toBe(false);
    f.before({ ...B, inp: { x: 0, y: 0.051 } });
    expect(f.locked).toBe(true);
    f.base = deg(90);
    expect(f.before({ ...B, inp: { x: 0.3, y: 0 } }).move).toBe(0);
    expect(f.before({ ...B, inp: { x: 0.301, y: 0 } }).move).toBeCloseTo(deg(90), 9);
  });

  it('10 ms 11프레임 놓음은 유지, 12프레임이면 기준 해제', () => {
    const f = new CamFollow();
    f.before({ ...B, inp: { x: 1, y: 0 } });
    for (let i = 0; i < 11; i++) f.before({ ...B, dt: 0.01 });
    expect(f.locked).toBe(true);
    f.before({ ...B, dt: 0.01 });
    expect(f.locked).toBe(false);
  });

  it('세기 0.12로 오른쪽을 8초 밀면 2.688 m를 곧게 간다', () => {
    const f = new CamFollow();
    const pl = { x: 0, z: 0, yaw: 0 };
    const inp = { x: 0.12, y: 0 };
    for (let i = 0; i < frames(8); i++) {
      const { move } = f.before({ ...B, inp });
      const r = stepWalk(pl, moveVector(pl.yaw + move, inp), DT, () => -1);
      f.after({ ...A, facing: r.angle, moved: r.moved });
    }
    expect(pl.x).toBeCloseTo(-2.688, 9);
    expect(Math.abs(pl.z)).toBeLessThan(1e-6);
    expect(Math.hypot(pl.x, pl.z)).toBeCloseTo(2.688, 9);
    expect(Math.abs(wrap(f.base - deg(-90)))).toBeLessThan(FOLLOW.done);
    expect(f.locked).toBe(true);
  });

  it('깊은 물·방파제로 실제 이동이 막히면 몸이 돌아도 새 추적을 시작하지 않는다', () => {
    for (const blocked of ['water', 'gate']) {
      const f = new CamFollow();
      const pl = { x: 0, z: 0, yaw: 0 };
      const inp = { x: 1, y: 0 };
      let facing = 0;
      for (let i = 0; i < frames(3); i++) {
        const x0 = pl.x, z0 = pl.z;
        const { move } = f.before({ ...B, inp });
        const r = stepWalk(pl, moveVector(pl.yaw + move, inp), DT, (x, z) =>
          blocked === 'water' && (x !== x0 || z !== z0) ? 1 : -1);
        if (!Number.isNaN(r.angle)) facing = r.angle;
        if (blocked === 'gate') Object.assign(pl, { x: x0, z: z0 });
        // session의 게이트 복원 후 좌표 차이를 본다.
        f.after({ ...A, facing, moved: Math.hypot(pl.x - x0, pl.z - z0) > 1e-4 });
      }
      expect(facing).toBeCloseTo(deg(-90), 9);
      expect(f.base).toBe(0);
      expect(f.turning).toBe(false);
      // 앞서 시작한 일반 추적은 움직이지 못하는 동안에도 끝까지 진행한다.
      walkFacing(f, facing, 0.6);
      expect(f.turning).toBe(true);
      walkFacing(f, facing, 3, { moved: false });
      expect(Math.abs(wrap(facing - f.base))).toBeLessThan(FOLLOW.done);
      expect(f.turning).toBe(false);
    }
  });

  it('배의 전진·후진과 조타 경계(±0.30, ±0.10), 초과(−0.31, −0.11)를 구별한다', () => {
    for (const [boatSpeed, steer, returns] of [
      [0.30, 0, false], [-0.30, 0, false], [0, 0.10, false], [0, -0.10, false],
      [-0.31, 0, true], [0, -0.11, true],
    ] as const) {
      const f = new CamFollow();
      let look = deg(60);
      for (let i = 0; i < frames(5); i++) {
        look = f.before({ ...B, walking: false, look, dragged: i === 0 }).look;
        look = f.after({ ...A, walking: false, boatSpeed, steer, look });
      }
      expect(look).toBe(returns ? 0 : deg(60));
    }
  });

  it('배에 ±420°와 ±179.5°를 끌어 두어도 가장 가까운 방향으로 복귀한다', () => {
    for (const start of [420, -420, 179.5, -179.5]) {
      const f = new CamFollow();
      let look = deg(start);
      f.before({ ...B, walking: false, look, dragged: true });
      const prev = look;
      look = f.after({ ...A, dt: 1.5, walking: false, boatSpeed: 0, look });
      expect(look).toBe(prev);
      look = f.after({ ...A, walking: false, boatSpeed: 2, look });
      expect(Math.abs(look)).toBeLessThan(Math.abs(wrap(prev)));
      expect(Math.sign(wrap(prev))).toBe(Math.sign(look));
      for (let i = 0; i < frames(6); i++) {
        f.before({ ...B, walking: false, look });
        const next = f.after({ ...A, walking: false, boatSpeed: 2, look });
        expect(Math.abs(next)).toBeLessThanOrEqual(Math.abs(look));
        look = next;
      }
      expect(look).toBe(0);
    }
  });

  it('걷기 복귀 중 정지는 각도 유지, 다시 걸으면 이어지고 재끌기는 대기를 재시작한다', () => {
    const f = new CamFollow();
    f.before({ ...B, look: deg(90), dragged: true });
    walkFacing(f, 0, 2);
    const mid = f.base;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(deg(90));
    walkFacing(f, 0, 2, { moved: false });
    expect(f.base).toBe(mid);
    walkFacing(f, 0, DT);
    expect(f.base).toBeLessThan(mid);
    const resumed = f.base;
    // 세로 끌기: 유효 끌기 횟수는 증가하지만 수평각 변화는 0.
    f.before({ ...B, dragged: true, look: 0 });
    walkFacing(f, 0, 1.45);
    expect(f.base).toBe(resumed);
    walkFacing(f, 0, 0.2);
    expect(f.base).toBeLessThan(resumed);
    f.before({ ...B, dragged: true, look: deg(15) });
    const redrag = f.base;
    walkFacing(f, 0, 1.45);
    expect(f.base).toBe(redrag);
    walkFacing(f, 0, 0.2);
    expect(f.base).toBeLessThan(redrag);
  });

  it('30·60·120 Hz의 90/180° 일반 추적은 대기·회전 한도를 지키고 한쪽으로 수렴한다', () => {
    for (const hz of [30, 60, 120]) {
      const dt = 1 / hz;
      for (const angle of [90, -90, 180, -180]) {
        const f = new CamFollow();
        const facing = deg(angle);
        let prev = f.base;
        let started = 0;
        let sign = 0;
        for (let i = 1; i <= hz * 4; i++) {
          f.before({ ...B, dt });
          f.after({ ...A, dt, facing, moved: true });
          const delta = wrap(f.base - prev);
          if (i * dt < FOLLOW.walk.wait - 1e-12) expect(delta).toBe(0);
          expect(Math.abs(delta)).toBeLessThanOrEqual(FOLLOW.walk.maxRate * dt + 1e-9);
          if (Math.abs(delta) > 1e-9) {
            if (!started) {
              started = i * dt;
              sign = Math.sign(delta);
            }
            expect(Math.sign(delta)).toBe(sign);
          }
          prev = f.base;
        }
        expect(started).toBeGreaterThanOrEqual(FOLLOW.walk.wait - 1e-12);
        expect(started).toBeLessThanOrEqual(FOLLOW.walk.wait + dt + 1e-12);
        expect(Math.abs(wrap(facing - f.base))).toBeLessThan(FOLLOW.done);
        expect(f.turning).toBe(false);
      }
    }
  });
});
