/**
 * 걷기, 물이 돌아온다는 경고, 물때 놓침 판정. 화면을 모르는 순수 계산이다.
 * 수치와 문구는 0단계 시안과 같다.
 */
import { level, nextCrossing, type TideModel } from '../tide';
import { fwd, type DepthFn } from './boat';
import { WALK_T } from '../ui/texts';

export const WALK = {
  /** 마른 땅에서 걷는 속도(m/s)와, 물이 0.15 m 넘게 찬 곳에서 걷는 속도 */
  speed: 2.8,
  /** 마른 땅 달리기(m/s), 걷기와의 전환 시간(초), 한 달리기 주기(두 걸음, 초) */
  runSpeed: 5.6,
  runRamp: 0.25,
  runCycle: 0.68,
  wadeSpeed: 1.3,
  wadeDepth: 0.15,
  /** 이보다 깊은 곳으로는 걸어갈 수 없다(물때 놓침 0.35 m보다 낮게 두어 스스로 걸어 들어가 놓치지 않게 한다) */
  maxDepth: 0.32,
  /** 선 자리 물이 이보다 깊어지면 물때를 놓친 것 */
  missedDepth: 0.35,
  /** 물이 닿기까지 실제 이 초 안쪽이고 물이 드는 중이면 경고 */
  warnSeconds: 110,
  /** 물이 빠지는 중이어도 이 초 안쪽이면 경고 */
  warnAlwaysSeconds: 30,
  /** 내리기: 배 속도 한도(m/s)와 마른 땅까지 거리(m) */
  landSpeed: 2.2,
  landRange: 40,
  /** 배에 오르기: 배에서 거리(m), 물가까지 거리(m) */
  boardRange: 110,
  boardNearWater: 6,
  /** 내릴 때 배를 둘 깊은 곳을 찾는 반지름(m)과 여유 깊이(m) */
  anchorSearch: 96,
  anchorMargin: 0.3,
  /** 배에 오를 때 깊은 곳 찾기: 반지름, 필요한 깊이(흘수 + 이 값) */
  boardSearch: 40,
  boardMargin: 0.25,
  /** 밀어내기: 반지름, 필요한 깊이(흘수 + 이 값) */
  pushSearch: 70,
  pushMargin: 0.6,
  /** 사람 모양 높이 기준(꼭대기 도장: 모래톱 가운데에서 이 거리 안) */
  crestRadius: 7,
} as const;

export const MSG = WALK_T;

export interface Walker {
  x: number;
  z: number;
  /** 걷기 시작할 때의 방향(배 방향). 카메라 방향은 여기에 둘러보기 각도를 더한다. */
  yaw: number;
}

/** 물이 0.15 m 넘게 차면 섞기와 무관하게 물 건너기 속도로 제한한다. */
export function walkSpeed(depthHere: number, run = 0): number {
  if (depthHere > WALK.wadeDepth) return WALK.wadeSpeed;
  const mix = Math.max(0, Math.min(1, run));
  return WALK.speed + (WALK.runSpeed - WALK.speed) * mix;
}

/** 실제 dt초 동안 걷기와 달리기 사이를 선형으로 전환한다. */
export function rampRun(mix: number, want: boolean, dt: number): number {
  const step = Math.max(0, dt) / WALK.runRamp;
  return Math.max(0, Math.min(1, mix + (want ? step : -step)));
}

/**
 * 조작 입력(inp.x 오른쪽 +, inp.y 앞 +)과 카메라가 바라보는 방향(yaw)에서 땅 위 이동 방향을 만든다.
 * 입력이 아주 작으면 null. 길이는 1을 넘지 않는다.
 */
export function moveVector(yaw: number, inp: { x: number; y: number }): [number, number] | null {
  const [cx, cz] = fwd(yaw);
  const rx = -cz;
  const rz = cx;
  let mx = cx * inp.y + rx * inp.x;
  let mz = cz * inp.y + rz * inp.x;
  const m = Math.hypot(mx, mz);
  if (m <= 0.05) return null;
  mx /= Math.max(1, m);
  mz /= Math.max(1, m);
  return [mx, mz];
}

export interface WalkStep {
  /** 움직였는지 */
  moved: boolean;
  /** 너무 깊은 물이라 막혔는지 */
  blocked: boolean;
  /** 사람이 바라볼 방향(라디안) */
  angle: number;
}

/** 사람을 dt초 걷게 한다. 0.32 m보다 깊은 곳으로는 못 간다(단, 이미 더 깊은 물에 있으면 얕은 쪽으로는 나올 수 있다). */
export function stepWalk(p: Walker, mv: [number, number] | null, dt: number, depthAt: DepthFn, run = 0): WalkStep {
  if (!mv) return { moved: false, blocked: false, angle: NaN };
  const curDepth = depthAt(p.x, p.z);
  const sp = walkSpeed(curDepth, run);
  const nx = p.x + mv[0] * sp * dt;
  const nz = p.z + mv[1] * sp * dt;
  const angle = Math.atan2(mv[0], mv[1]);
  const nextDepth = depthAt(nx, nz);
  if (nextDepth < WALK.maxDepth || nextDepth < curDepth) {
    p.x = nx;
    p.z = nz;
    return { moved: true, blocked: false, angle };
  }
  return { moved: false, blocked: true, angle };
}

/** 선 자리 물 깊이가 0.35 m를 넘으면 물때를 놓친 것 */
export const isMissed = (depthHere: number): boolean => depthHere > WALK.missedDepth;

export interface WarnInfo {
  /** 이 자리에 물이 닿기까지 실제 초(이미 닿았으면 0) */
  secs: number;
  /** 같은 시간을 바다 시간으로 나타낸 분 */
  seaMinutes: number;
  /** 경고 띠를 보일지 */
  show: boolean;
  /** 삐 소리 단계: 30(30초 안), 60(60초 안), 99(그 밖) */
  bucket: 30 | 60 | 99;
}

/**
 * 서 있는 땅 높이(groundH)에 물이 닿는 때까지의 시간으로 경고를 만든다.
 * comp는 시간 압축(60이면 실제 1초 = 바다 1분). rising은 물이 드는 중인지.
 */
export function warnInfo(model: TideModel, t: number, comp: number, groundH: number, rising: boolean): WarnInfo {
  const tr = nextCrossing(model, t, groundH - 0.02, true);
  const secs = tr === null ? 1e9 : Math.max(0, ((tr - t) * 3600) / comp);
  const seaMinutes = tr === null ? 0 : Math.round((tr - t) * 60);
  const show = secs < WALK.warnSeconds && (rising || secs < WALK.warnAlwaysSeconds);
  const bucket = secs < 30 ? 30 : secs < 60 ? 60 : 99;
  return { secs, seaMinutes, show, bucket };
}

/** 경고 띠 안의 글(HTML). 시안과 같은 문장이다. */
export function warnHtml(w: WarnInfo): string {
  const gh = Math.floor(w.seaMinutes / 60);
  const gm = w.seaMinutes % 60;
  return `<big>${MSG.warnTitle}</big>${WALK_T.warnBody(Math.max(0, Math.round(w.secs)), WALK_T.seaTime(gh, gm))}`;
}

/**
 * 걷는 중에 시간을 건너뛰면 물이 선 자리까지 차오르는지.
 * 24시간 이하에서는 1분 이하 간격으로 가장 높은 물을 검사하고 곡률 상계로 표본 사이의 봉우리도 보호한다.
 * 24시간보다 길면 성분 최대 높이로 판단한다. 땅보다(0.1 m 여유) 높아지면 막는다.
 */
export function skipBlocked(model: TideModel, t: number, to: number, groundH: number): boolean {
  if (!Number.isFinite(t) || !Number.isFinite(to) || !Number.isFinite(groundH) || to < t) return true;
  if (to - t > 24) {
    const maxPossible = model.z0 + model.terms.reduce((s, c) => s + Math.abs(c.amp), 0);
    return maxPossible > groundH - 0.1;
  }
  const steps = Math.max(1, Math.ceil((to - t) * 60));
  const dt = (to - t) / steps;
  // 선형 보간 오차는 max |W''| × dt² / 8 이하이다.
  const curvatureBound = model.terms.reduce((s, c) => s + Math.abs(c.amp) * (c.speed * Math.PI / 180) ** 2, 0);
  const pad = curvatureBound * dt ** 2 / 8;
  let mx = -Infinity;
  for (let i = 0; i <= steps; i++) mx = Math.max(mx, level(model, t + dt * i));
  return mx + pad > groundH - 0.1;
}
