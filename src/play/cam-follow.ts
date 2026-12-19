/**
 * 몸이 바라보는 쪽을 따라 도는 카메라(구상 10, V-1~V-6). 화면(three)을 모르는 순수 계산이다.
 *
 * 걷기 카메라는 세상 기준 방향 하나(base)를 본다. 화면 끌기로 돌린 만큼은 곧바로 base에 더해진다.
 * 1. 따라 돌기(V-2): 걷는 동안 몸 방향이 base와 dead보다 크게 다른 채로 wait초가 지나면 몸 쪽으로 돌기 시작하고,
 *    시작하면 멈춰도 끝까지 돈다.
 * 2. 조작 기준 지키기(V-3): 막대를 같은 쪽으로 미는 동안에는 밀기 시작한 때의 카메라 방향을 기준으로 걷는다.
 *    막대를 놓거나(release초) 방향을 rebase보다 크게 바꾸면 그때의 카메라 방향으로 기준을 새로 잡는다.
 *    사람이 화면을 끈 만큼은 기준도 같이 돈다(지금처럼 끌면서 걷는 방향을 바꿀 수 있다).
 * 3. 둘러본 화면 되돌리기(V-4): 화면을 끈 뒤 back.wait초가 지났고 움직이는 중이면 천천히 되돌린다. 멈춰 있으면 그대로 둔다.
 *    걷기에서는 '몸 뒤'로, 배에서는 '배 뒤'로(배 카메라의 look을 0으로) 되돌린다.
 *
 * 따라 돌기를 끄면(enabled = false) 지금까지와 똑같이 움직인다: 끈 만큼만 돌고, 조작은 매 프레임 카메라 기준이며, 저절로 돌지 않는다.
 * 각도는 모두 라디안이고 앞이 (sin, cos)인 게임 방향이다(boat.ts의 fwd와 같다).
 */

export interface TurnParams {
  /** 방향 차이가 dead보다 큰 채로 이만큼(초) 지나야 돌기 시작한다(되돌리기는 마지막으로 끈 때부터) */
  wait: number;
  /** 남은 각도의 63%를 채우는 시간(초) */
  tau: number;
  /** 가장 빠른 빠르기(라디안/초) */
  maxRate: number;
  /** 이보다 작은 차이로는 돌기 시작하지 않는다(라디안) */
  dead: number;
}

export const TAU = Math.PI * 2;
/** 각도·시간 문턱을 비교할 때만 사용하는 부동소수점 오차 여유. */
const EPS = 1e-12;
export const deg = (d: number): number => (d * Math.PI) / 180;

/** 각도를 −π 이상 π 미만으로 */
export function wrap(a: number): number {
  let r = (a + Math.PI) % TAU;
  if (r < 0) r += TAU;
  return r - Math.PI;
}

export const FOLLOW = {
  /** 걷기 따라 돌기 */
  walk: { wait: 0.3, tau: 0.35, maxRate: deg(150), dead: deg(4) } as TurnParams,
  /** 흔들림 줄이기(기기의 동작 줄이기 포함): 늦게, 절반 빠르기로 */
  walkCalm: { wait: 0.6, tau: 0.7, maxRate: deg(75), dead: deg(4) } as TurnParams,
  /** 둘러본 화면 되돌리기 */
  back: { wait: 1.5, tau: 0.5, maxRate: deg(90), dead: 0 } as TurnParams,
  backCalm: { wait: 2.5, tau: 1.0, maxRate: deg(45), dead: 0 } as TurnParams,
  /** 막대를 이만큼 넘게 밀면 조작 기준을 잡는다(walk.ts moveVector가 걷기 시작하는 값과 같다) */
  lockMin: 0.05,
  /** 기준을 새로 잡을지는 이만큼 넘게 밀었을 때만 본다(가운데 근처의 손떨림으로 기준이 바뀌지 않게) */
  rebaseMin: 0.3,
  /** 막대 방향이 기준을 잡을 때보다 이만큼 넘게 바뀌면 기준을 새로 잡는다 */
  rebase: deg(35),
  /** 막대를 놓고 이만큼(초) 지나야 기준을 풀어 준다 */
  release: 0.12,
  /** 다 돌았다고 보는 남은 각도 */
  done: deg(0.5),
  /** 배가 움직인다고 보는 빠르기(m/s)와 키 입력 */
  boatMoving: 0.3,
  steerMin: 0.1,
} as const;

/** cur에서 target 쪽으로 dt초만큼 돈 각도. 일반 추적에 side를 주면 거의 반 바퀴에서 같은 쪽으로 돈다. 복귀는 가까운 쪽으로. */
export function turnToward(cur: number, target: number, dt: number, p: TurnParams, side?: number): number {
  let d = wrap(target - cur);
  if (side !== undefined && Math.abs(d) > Math.PI - deg(1)) d = Math.abs(d) * (side >= 0 ? 1 : -1);
  const lim = p.maxRate * dt;
  const step = Math.max(-lim, Math.min(lim, d * (1 - Math.exp(-dt / p.tau))));
  return cur + step;
}

export interface FollowBefore {
  dt: number;
  /** 설정 '화면이 몸 따라 돌기'(사진기·시간 건너뛰기 동안은 false로 준다) */
  enabled: boolean;
  /** 걷는 중인가 */
  walking: boolean;
  /** 걷기 시작 방향(session의 pl.yaw: 내릴 때 배 방향). session.update의 셋째 값은 이 방향에 더할 각도다 */
  walkStart: number;
  /** 둘러본 각도(input.camYaw). 걷는 중에는 지난 프레임 뒤로 끈 만큼이다 */
  look: number;
  /** 지난 프레임 뒤로 화면을 끌었나(input.lookMoves가 늘었나) */
  dragged: boolean;
  /** 이번 프레임의 조작 입력(−1~1) */
  inp: { x: number; y: number };
}

export interface FollowStep {
  /** session.update의 셋째 값: 걷기 시작 방향(pl.yaw)에 더할 각도 */
  move: number;
  /** input.camYaw에 다시 넣을 값. 걷는 중에는 base에 더했으므로 0 */
  look: number;
}

export interface FollowAfter {
  dt: number;
  enabled: boolean;
  /** 흔들림 줄이기(기기의 동작 줄이기 포함) */
  calm: boolean;
  walking: boolean;
  /** 몸이 보는 방향(session의 plAngle) */
  facing: number;
  /** 이번 프레임에 걸어서 자리가 바뀌었나 */
  moved: boolean;
  /** 배 빠르기(m/s)와 키 입력(조작 입력 x) */
  boatSpeed: number;
  steer: number;
  /** 둘러본 각도(input.camYaw) */
  look: number;
}

export class CamFollow {
  /** 걷기 카메라가 보는 세상 기준 방향 */
  base = 0;
  private wasWalking: boolean | null = null;
  private lastStart = Number.NaN;
  private hold = 0;
  private engaged = false;
  private side = 1;
  private returning = false;
  private lock: number | null = null;
  private lockAng = 0;
  private idle = 0;
  private sinceLook = Infinity;

  /** 처음으로: 내린 순간이나 다시 시작할 때. 걷기 카메라는 walkStart에서 시작한다 */
  reset(walkStart: number): void {
    this.base = wrap(walkStart);
    this.lastStart = walkStart;
    this.hold = 0;
    this.engaged = false;
    this.side = 1;
    this.returning = false;
    this.lock = null;
    this.lockAng = 0;
    this.idle = 0;
    this.sinceLook = Infinity;
  }

  /** 몸 쪽으로 따라 도는 중인가 */
  get turning(): boolean {
    return this.engaged;
  }

  /** 끌어서 돌려 둔 화면을 되돌릴 차례를 기다리거나 되돌리는 중인가 */
  get lookPending(): boolean {
    return this.returning;
  }

  /** 조작 기준을 지키는 중인가 */
  get locked(): boolean {
    return this.lock !== null;
  }

  /** 놀이를 움직이기 전에 부른다 */
  before(o: FollowBefore): FollowStep {
    if (this.wasWalking !== o.walking || (o.walking && o.walkStart !== this.lastStart)) {
      // 걷기가 시작되거나 끝났거나, 걷기 시작 방향이 바뀌었다(내림·다시 시작. 시험이 자리를 옮길 때도):
      // 걷기 카메라는 walkStart에서 다시 시작한다
      if (o.walking) this.reset(o.walkStart);
      else this.lock = null;
      this.wasWalking = o.walking;
    }
    if (o.dragged) {
      // 사람이 끄는 것이 먼저다: 돌던 것을 멈추고, 되돌리기는 끈 뒤 back.wait초를 기다린다
      this.sinceLook = 0;
      this.engaged = false;
      this.hold = 0;
      if (o.walking) this.returning = true;
    }
    if (!o.walking) {
      this.lock = null;
      return { move: this.base + o.look - o.walkStart, look: o.look };
    }
    // 걷는 중: 끈 만큼을 카메라 방향에 바로 더한다. 조작 기준도 같이 돈다
    if (o.look !== 0) {
      this.base = wrap(this.base + o.look);
      if (this.lock !== null) this.lock += o.look;
    }
    if (!o.enabled) {
      this.lock = null;
      return { move: this.base - o.walkStart, look: 0 };
    }
    const m = Math.hypot(o.inp.x, o.inp.y);
    if (m <= FOLLOW.lockMin + EPS) {
      this.idle += o.dt;
      if (this.idle + EPS >= FOLLOW.release) this.lock = null;
    } else {
      this.idle = 0;
      const a = Math.atan2(o.inp.x, o.inp.y);
      if (this.lock === null || (m > FOLLOW.rebaseMin + EPS && Math.abs(wrap(a - this.lockAng)) > FOLLOW.rebase + EPS)) {
        this.lock = this.base;
        this.lockAng = a;
      }
    }
    return { move: (this.lock ?? this.base) - o.walkStart, look: 0 };
  }

  /** 놀이를 움직인 뒤에 부른다. 따라 돌기와 되돌리기를 하고, input.camYaw에 넣을 값을 돌려준다 */
  after(o: FollowAfter): number {
    this.sinceLook += o.dt;
    if (!o.enabled) {
      // 끄면 그 자리에서 멈춘다(되돌아가지 않는다)
      this.engaged = false;
      this.hold = 0;
      this.returning = false;
      return o.look;
    }
    const back = o.calm ? FOLLOW.backCalm : FOLLOW.back;
    if (o.walking) {
      if (!Number.isFinite(o.facing)) return o.look;
      if (this.returning) {
        // 끌어서 돌려 둔 화면: 끈 뒤 back.wait초가 지났고 걷는 중일 때만 몸 뒤로 천천히 돌아온다
        if (o.moved && this.sinceLook + EPS >= back.wait) {
          this.base = wrap(turnToward(this.base, o.facing, o.dt, back));
          if (Math.abs(wrap(o.facing - this.base)) < FOLLOW.done) this.returning = false;
        }
        return o.look;
      }
      const p = o.calm ? FOLLOW.walkCalm : FOLLOW.walk;
      const d = wrap(o.facing - this.base);
      if (!this.engaged) {
        if (o.moved && Math.abs(d) > p.dead + EPS) this.hold += o.dt;
        else this.hold = 0;
        if (this.hold + EPS >= p.wait) {
          this.engaged = true;
          this.side = d >= 0 ? 1 : -1;
        }
      }
      if (this.engaged) {
        this.base = wrap(turnToward(this.base, o.facing, o.dt, p, this.side));
        if (Math.abs(wrap(o.facing - this.base)) < FOLLOW.done) {
          this.engaged = false;
          this.hold = 0;
        }
      }
      return o.look;
    }
    // 배: 둘러본 각도(look)를 0으로 되돌린다
    const moving = Math.abs(o.boatSpeed) > FOLLOW.boatMoving || Math.abs(o.steer) > FOLLOW.steerMin;
    if (!moving || this.sinceLook + EPS < back.wait || o.look === 0) return o.look;
    const next = turnToward(wrap(o.look), 0, o.dt, back);
    return Math.abs(next) < FOLLOW.done ? 0 : next;
  }
}
