/** 탐사선과 쾌속정의 공통 시간축 및 수심 살핌. 화면, 음향, 물때 시계와 독립된 순수 계산. */
export const FORM = {
  unfoldSeconds: 2.6,
  foldSeconds: 1.8,
  mixStart: 0.69,
  riseSecond: 1.8,
  scanDistance: 50,
  scanStep: 5,
  scanEvery: 0.1,
  enterDepth: 3,
  returnDepth: 2,
  cooldown: 3,
  noticeEvery: 8,
  forwardAccel: 8.5,
  drag: 0.5,
  turn: 0.7,
  forwardCap: 18,
  landingDrag: 2,
  sandbarRadius: 520,
  sandbarFloor: -5,
} as const;

export type FormDirection = -1 | 0 | 1;
export type FormReason = 'walk' | 'grounded' | 'anchored' | 'pushing' | 'locked'
  | 'cooldown' | 'shallow' | 'structure' | 'boundary' | 'sandbar' | 'invalid';
export type FormDecision = { ok: true } | { ok: false; reason: FormReason };
export type FormBeat = 'start' | 'rise' | 'return';

export interface FormState {
  p: number;
  dir: FormDirection;
  cooldown: number;
  scanDue: number;
  noticeWait: number;
  autoReturning: boolean;
}

export function newForm(): FormState {
  return { p: 0, dir: 0, cooldown: 0, scanDue: 0, noticeWait: 0, autoReturning: false };
}

const EPS = 1e-9;
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** 마지막 박자까지 탐사선의 가속·끌림·회전을 그대로 쓴다. */
export function formMix(p: number): number {
  const t = clamp01((p - FORM.mixStart) / (1 - FORM.mixStart));
  return t * t * (3 - 2 * t);
}

/** 목표에 도달하면 끝점과 정지 방향을 정확히 맞춘다. 되감기 때 같은 시간축을 사용한다. */
export function advanceForm(state: FormState, dt: number): void {
  if (!state.dir) return;
  const p = state.p + (state.dir === 1 ? dt / FORM.unfoldSeconds : -dt / FORM.foldSeconds);
  if (state.dir === 1 && p >= 1 - EPS) {
    state.p = 1;
    state.dir = 0;
  } else if (state.dir === -1 && p <= EPS) {
    state.p = 0;
    state.dir = 0;
  } else {
    state.p = clamp01(p);
  }
}

export interface FormProbe {
  depthAt: (x: number, z: number) => number;
  limit: number;
  blocked?: (x0: number, z0: number, x1: number, z1: number) => boolean;
  slowZone?: (x: number, z: number) => boolean;
}
export interface FormSample {
  depth: number;
  reason: FormReason;
}
export interface ProbeBoat { x: number; z: number; h: number }

/** 현재 자리 + 정면·좌우 20도 세 줄 위 31곳, 구조물은 줄 전체에서 확인한다. */
export function probeAhead(b: ProbeBoat, o: FormProbe): FormSample {
  const { x, z, h } = b;
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(h) || !Number.isFinite(o.limit) || o.limit < 0)
    return { depth: 0, reason: 'invalid' };
  let best: FormSample = { depth: Infinity, reason: 'shallow' };
  // 구조물/보호 구역/범위 밖은 깊이 0. 같은 깊이면 더 정확한 까닭을 알린다.
  function take(depth: number, reason: FormReason): void {
    if (depth < best.depth || (depth === best.depth && best.reason === 'shallow' && reason !== 'shallow'))
      best = { depth, reason };
  }
  const outside = (px: number, pz: number) => Math.abs(px) > o.limit || Math.abs(pz) > o.limit;
  function point(px: number, pz: number): void {
    if (outside(px, pz)) take(0, 'boundary');
    else if (o.slowZone?.(px, pz)) take(0, 'sandbar');
    else {
      const d = o.depthAt(px, pz);
      if (Number.isFinite(d)) take(d, 'shallow');
      else take(0, 'invalid');
    }
  }
  point(x, z);
  const hereReason = best.reason !== 'shallow' ? best.reason : null;
  for (const a of [h, h - Math.PI / 9, h + Math.PI / 9]) {
    const sx = Math.sin(a), cz = Math.cos(a);
    const ex = x + FORM.scanDistance * sx, ez = z + FORM.scanDistance * cz;
    if (outside(ex, ez)) {
      take(0, 'boundary');
      continue;
    }
    if (o.blocked?.(x, z, ex, ez)) {
      take(0, 'structure');
      continue;
    }
    for (let r = FORM.scanStep; r <= FORM.scanDistance; r += FORM.scanStep) point(x + r * sx, z + r * cz);
  }
  // 실제 현재 위치의 보호 구역·경계·자료 오류는 앞쪽 마른 표본이 더 낮아도 정확히 알린다.
  return hereReason === null ? best : { depth: best.depth, reason: hereReason };
}

export interface FormGuards {
  enabled: boolean;
  boat: boolean;
  locked: boolean;
  grounded: boolean;
  anchored: boolean;
  pushing: boolean;
}

/** 전개 가능 판정. 수동 복귀는 호출자가 깊이/쿨다운 검사를 건너뛴다. */
export function canStart(g: FormGuards, state: FormState, sample: FormSample): FormDecision {
  if (!g.enabled || g.locked) return { ok: false, reason: 'locked' };
  if (!g.boat) return { ok: false, reason: 'walk' };
  if (g.grounded) return { ok: false, reason: 'grounded' };
  if (g.anchored) return { ok: false, reason: 'anchored' };
  if (g.pushing) return { ok: false, reason: 'pushing' };
  if (state.autoReturning || state.cooldown > EPS) return { ok: false, reason: 'cooldown' };
  if (sample.depth < FORM.enterDepth) return { ok: false, reason: sample.reason };
  return { ok: true };
}

/** 실제 풀등 권역에서만 콜백을 만든다. 수위/항구 덧씌우기 전 지형을 이용한다. */
export function puldeungSlowZone(bar: { x: number; z: number }, terrain: FormProbe['depthAt']): (x: number, z: number) => boolean {
  return (x, z) => (x - bar.x) ** 2 + (z - bar.z) ** 2 <= FORM.sandbarRadius ** 2
    && terrain(x, z) > FORM.sandbarFloor;
}
