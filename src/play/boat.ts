/**
 * 배의 움직임과 '깊은 곳·마른 곳 찾기'. 화면(three)을 모르는 순수 계산이다.
 * 수치와 방식은 0단계 시안(docs/prototype/물때시안.html)과 같다.
 */
import { BOAT_T } from '../ui/texts';
import { FORM } from './form';

export const TAU = Math.PI * 2;

/** 배가 물에 잠기는 깊이(m). 물 깊이가 이보다 얕으면 갈 수 없다. */
export const DRAFT = 0.7;

/** 이보다 물 깊이가 낮으면(−0.06 m) 마른 땅으로 친다. 내릴 자리 찾기와 그 길 검사가 같은 기준을 쓴다. */
export const DRY_DEPTH = -0.06;

export const BOAT = {
  /** 앞으로 가속(m/s²), 뒤로 가속 */
  accelFwd: 4.6,
  accelBack: 3.4,
  /** 끌림(1/s) */
  drag: 0.55,
  vMax: 10.5,
  vMin: -3.5,
  /** 돌기(라디안/초, 속도가 붙을수록 잘 돈다) */
  turn: 0.95,
  /** 물 깊이가 흘수의 이 배수보다 얕으면 얹힌 것 */
  groundedFactor: 0.9,
  /** 튕김: 얕은 곳에 닿으면 속도에 곱하는 값 */
  bounce: -0.25,
  /** 얕은 곳 안내를 다시 띄우기까지(초) */
  shallowMsgEvery: 4,
  /** 밀어내기에 걸리는 시간(초) */
  pushSeconds: 1.4,
} as const;

export const MSG = BOAT_T;

/** 깊이(m)를 구하는 함수: 지금 물 높이에서 (x, z) 자리의 물 깊이. 음수면 물 밖. */
export type DepthFn = (x: number, z: number) => number;

export interface Push {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  k: number;
}

export interface BoatState {
  x: number;
  z: number;
  /** 라디안. 앞이 (sin h, cos h)이므로 h = 0이 남쪽(+z) */
  h: number;
  v: number;
  grounded: boolean;
  anchored: boolean;
  push: Push | null;
}

export function newBoat(x = 0, z = 0, h = 0): BoatState {
  return { x, z, h, v: 0, grounded: false, anchored: false, push: null };
}

/** 배 앞쪽 단위 방향 */
export const fwd = (h: number): [number, number] => [Math.sin(h), Math.cos(h)];

const sm = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** 이 깊이면 배가 바닥에 얹혀 있다 */
export const isGrounded = (depth: number): boolean => depth < DRAFT * BOAT.groundedFactor;

export interface BoatStepResult {
  /** 얕은 곳에 닿아 튕겼다 */
  bounced: boolean;
  /** 튕기기 직전 속도의 크기. 검증용 (튕긴 뒤에는 −0.25배가 되어 접근 속도를 알 수 없다). */
  approachSpeed?: number;
}

export interface BoatPerformance {
  mix: number;
  forwardCap: number;
}

/**
 * 배를 dt초 움직인다. 입력 inp.x(오른쪽 +), inp.y(앞 +)는 −1~1.
 * 밀어내는 중이면 그 움직임만 한다. 얹혀 있으면 움직이지 못한다.
 * limit은 권역 가운데에서 갈 수 있는 거리(m).
 */
export function stepBoat(b: BoatState, inp: { x: number; y: number }, dt: number, depthAt: DepthFn, limit: number, perf?: BoatPerformance): BoatStepResult {
  const res: BoatStepResult = { bounced: false };
  const wasPushing = b.push !== null;
  if (b.push) {
    const p = b.push;
    p.k = Math.min(1, p.k + dt / BOAT.pushSeconds);
    const e = sm(p.k);
    b.x = Math.max(-limit, Math.min(limit, p.x0 + (p.x1 - p.x0) * e));
    b.z = Math.max(-limit, Math.min(limit, p.z0 + (p.z1 - p.z0) * e));
    if (p.k >= 1) b.push = null;
  }
  b.grounded = isGrounded(depthAt(b.x, b.z)) && !b.push;
  if (!b.grounded && !wasPushing) {
    const mix = perf?.mix ?? 0;
    const forward = BOAT.accelFwd + (FORM.forwardAccel - BOAT.accelFwd) * mix;
    const drag = BOAT.drag + (FORM.drag - BOAT.drag) * mix;
    const turn = BOAT.turn + (FORM.turn - BOAT.turn) * mix;
    const acc = inp.y > 0 ? forward * inp.y : BOAT.accelBack * inp.y;
    b.v += acc * dt;
    b.v -= b.v * drag * dt;
    // 실제 전개·복귀 중에만 착수 저항을 쓴다. 이전 5인자 호출은 한계까지 그대로다.
    if (perf && b.v > BOAT.accelFwd / BOAT.drag) {
      b.v -= (b.v - BOAT.accelFwd / BOAT.drag) * FORM.landingDrag * (1 - mix) * dt;
    }
    b.v = Math.max(BOAT.vMin, Math.min(perf?.forwardCap ?? BOAT.vMax, b.v));
    b.h -= inp.x * turn * dt * Math.min(1, Math.abs(b.v) / 2.5 + 0.3) * (b.v < -0.2 ? -1 : 1);
    const [fx, fz] = fwd(b.h);
    const nx = b.x + fx * b.v * dt;
    const nz = b.z + fz * b.v * dt;
    const curDepth = depthAt(b.x, b.z);
    const nextDepth = depthAt(nx, nz);
    if (nextDepth < DRAFT && nextDepth <= curDepth) {
      res.approachSpeed = Math.abs(b.v);
      b.v *= BOAT.bounce;
      res.bounced = true;
    } else {
      b.x = nx;
      b.z = nz;
    }
    b.x = Math.max(-limit, Math.min(limit, b.x));
    b.z = Math.max(-limit, Math.min(limit, b.z));
  } else if (b.grounded && !wasPushing) {
    b.v = 0;
  }
  return res;
}

/** 가까운 마른 땅(물 깊이 < −0.06). 반지름을 2 m씩 키우며 둘레를 훑는다. 없으면 null. */
export function findDry(depthAt: DepthFn, x: number, z: number, maxR: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bd = 1e9;
  for (let r = 2; r <= maxR; r += 2) {
    const n = Math.max(8, Math.round(r * 1.2));
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (depthAt(px, pz) < DRY_DEPTH && r < bd) {
        bd = r;
        best = { x: px, z: pz };
      }
    }
    if (best) return best;
  }
  return null;
}

/** 물 깊이가 need 이상인 가까운 곳. 지금 자리가 이미 깊으면 그대로. 둘레에서는 가장 깊은 곳을 고른다. */
export function findDeep(depthAt: DepthFn, x: number, z: number, need: number, maxR: number): { x: number; z: number } | null {
  if (depthAt(x, z) >= need) return { x, z };
  for (let r = 3; r <= maxR; r += 3) {
    const n = Math.max(10, Math.round(r * 1.1));
    let best: { x: number; z: number } | null = null;
    let bv = -1e9;
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const d = depthAt(px, pz);
      if (d >= need && d > bv) {
        bv = d;
        best = { x: px, z: pz };
      }
    }
    if (best) return best;
  }
  return null;
}

/** 반지름 r 둘레나 서 있는 자리에 물(0.3 m 넘게 깊은 곳)이 있는지 */
export function nearWater(depthAt: DepthFn, x: number, z: number, r: number): boolean {
  for (let i = 0; i < 12; i++) {
    const a = (TAU * i) / 12;
    if (depthAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > 0.3) return true;
  }
  return depthAt(x, z) > 0.08;
}
