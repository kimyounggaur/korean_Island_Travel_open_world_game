import { GIMPO_TRAINING_T as T } from '../ui/texts';
/**
 * 김포 가상 조종 연습 — 완전히 창작한 소규모 게임 권역.
 * 여기의 수치는 가상의 게임 단위이며 실제 대표점, 항로, 선착장 또는 개방을 의미하지 않는다.
 * 이 순수 계산은 실제 해도, 출항 시간, 항해록과 독립적으로 동작한다.
 */
import { DRAFT, fwd, newBoat, stepBoat, type BoatState } from '../play/boat';

export type TrainingId = 'gp-buraedo' | 'gp-baengmado';
export type TrainingMode = 'boat' | 'moored' | 'walk';
export interface TrainingPoint { x: number; z: number }
export interface TrainingPose extends TrainingPoint { h: number }
export interface TrainingConfig {
  readonly id: TrainingId;
  readonly title: string;
  readonly limit: number;
  readonly island: TrainingPoint & { rx: number; rz: number; peak: number };
  readonly dock: {
    x1: number; x2: number; z: number; width: number; height: number;
    berth: TrainingPose;
    gangway: TrainingPoint;
    land: TrainingPoint;
  };
  readonly spawn: TrainingPose;
  readonly viewpoint: TrainingPoint;
  readonly route: readonly TrainingPoint[];
}
export interface TrainingInput { steer: number; throttle: number; brake?: boolean }
export interface TrainingState {
  mode: TrainingMode;
  boat: BoatState;
  walker: TrainingPoint & { yaw: number };
  notice: string;
  visitedViewpoint: boolean;
}

const EAST = Math.PI / 2;
const burae = {
  id: 'gp-buraedo',
  title: T.burae,
  limit: 110,
  island: { x: 25, z: 2, rx: 43, rz: 31, peak: 6.8 },
  dock: {
    x1: -57, x2: -8, z: -5, width: 4.8, height: 1.25,
    berth: { x: -48, z: -11.4, h: EAST }, gangway: { x: -48, z: -5 }, land: { x: -8, z: -5 },
  },
  spawn: { x: -86, z: -11.4, h: EAST },
  viewpoint: { x: 30, z: 9 },
  route: [{ x: -48, z: -5 }, { x: -8, z: -5 }, { x: 6, z: -5 }, { x: 16, z: 1 }, { x: 30, z: 9 }],
} satisfies TrainingConfig;
const baengma = {
  id: 'gp-baengmado',
  title: T.baengma,
  limit: 110,
  island: { x: 26, z: 0, rx: 47, rz: 26, peak: 3.2 },
  dock: {
    x1: -60, x2: -4, z: -5, width: 4.8, height: 1.25,
    berth: { x: -51, z: -11.4, h: EAST }, gangway: { x: -51, z: -5 }, land: { x: -4, z: -5 },
  },
  spawn: { x: -89, z: -11.4, h: EAST },
  viewpoint: { x: 38, z: 2 },
  route: [{ x: -51, z: -5 }, { x: -4, z: -5 }, { x: 12, z: -5 }, { x: 25, z: -1 }, { x: 38, z: 2 }],
} satisfies TrainingConfig;

/** 두 가상 연습만 허용. 유도·김포 독도에는 이 모드를 제공하지 않는다. */
export const TRAINING_CONFIGS: Readonly<Record<TrainingId, TrainingConfig>> = {
  'gp-buraedo': burae,
  'gp-baengmado': baengma,
};
export function getTrainingConfig(id: string): TrainingConfig | undefined {
  return id === 'gp-buraedo' || id === 'gp-baengmado' ? TRAINING_CONFIGS[id] : undefined;
}

export const TRAINING_DOCK_RANGE = 7;
export const TRAINING_DOCK_MAX_SPEED = 1.25;
export const TRAINING_BOARD_RANGE = 3.5;
export const TRAINING_VIEW_RANGE = 4;
const HULL_MARGIN = 2.2;
const TURN_LIMIT = Math.PI / 5;
const WALK_SPEED = 3.3;
const WALK_TURN = 1.7;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const axis = (v: number) => Number.isFinite(v) ? clamp(v, -1, 1) : 0;
const distance = (a: TrainingPoint, b: TrainingPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** 타원 해안과 완만한 언덕을 가진 결정적 높이 함수. 가상 수심과 렌더링에 같은 함수를 쓴다. */
export function trainingHeight(c: TrainingConfig, x: number, z: number): number {
  const u = (x - c.island.x) / c.island.rx;
  const v = (z - c.island.z) / c.island.rz;
  const a = Math.atan2(v, u);
  const profile = 1 + .045 * Math.sin(3 * a + .7) + .025 * Math.cos(5 * a - .2);
  const r = Math.hypot(u, v) / profile;
  if (r >= 1) return -Math.min(8, (r - 1) * 14);
  const interior = 1 - r;
  // 내부의 다양한 낮은 둔덕; 해안에서 높이가 연속으로 0에 모인다.
  return c.island.peak * Math.pow(interior, 1.12) +
    .36 * interior * Math.sin(x * .15) * Math.cos(z * .13);
}

/** 부두 전체를 동일한 평평한 데크로 간주한다. */
export function trainingDeckHeight(c: TrainingConfig, x: number, z: number): number | null {
  const d = c.dock;
  return x >= d.x1 && x <= d.x2 && Math.abs(z - d.z) <= d.width / 2 ? d.height : null;
}

export function trainingWalkHeight(c: TrainingConfig, x: number, z: number): number | null {
  if (Math.abs(x) > c.limit || Math.abs(z) > c.limit) return null;
  const terrain = trainingHeight(c, x, z);
  const deck = trainingDeckHeight(c, x, z);
  if (deck !== null) return Math.max(deck, terrain);
  return terrain >= .18 ? terrain : null;
}

/** 선체가 부두 여유 간격과 가상 수심을 침범하지 않는지 확인한다. */
export function trainingBoatDepth(c: TrainingConfig, x: number, z: number): number {
  if (Math.abs(x) > c.limit - HULL_MARGIN || Math.abs(z) > c.limit - HULL_MARGIN) return 0;
  const dock = c.dock;
  if (x >= dock.x1 - HULL_MARGIN && x <= dock.x2 + HULL_MARGIN &&
      Math.abs(z - dock.z) <= dock.width / 2 + HULL_MARGIN) return 0;
  let depth = -trainingHeight(c, x, z);
  for (let i = 0; i < 8; i++) {
    const h = i * Math.PI / 4;
    depth = Math.min(depth, -trainingHeight(c, x + Math.cos(h) * HULL_MARGIN, z + Math.sin(h) * HULL_MARGIN));
  }
  return depth;
}

const mooringReason = (s: TrainingState, c: TrainingConfig): string | null => {
  const b = c.dock.berth;
  if (distance(s.boat, b) > TRAINING_DOCK_RANGE) return T.near;
  if (Math.abs(s.boat.v) > TRAINING_DOCK_MAX_SPEED) return T.slow;
  if (Math.abs(angleDelta(s.boat.h, b.h)) > TURN_LIMIT) return T.heading;
  if (trainingBoatDepth(c, s.boat.x, s.boat.z) < DRAFT) return T.deep;
  // Snap 전체 선분도 접안 가능한 수역 안인지 확인한다.
  for (let i = 1; i <= 16; i++) {
    const u = i / 16;
    const x = s.boat.x + (b.x - s.boat.x) * u;
    const z = s.boat.z + (b.z - s.boat.z) * u;
    if (trainingBoatDepth(c, x, z) < DRAFT) return T.avoidDock;
  }
  return null;
};

export function createTrainingState(c: TrainingConfig): TrainingState {
  return {
    mode: 'boat',
    boat: newBoat(c.spawn.x, c.spawn.z, c.spawn.h),
    walker: { ...c.dock.gangway, yaw: c.dock.berth.h },
    notice: T.initial,
    visitedViewpoint: false,
  };
}

export function trainingCanAction(s: TrainingState, c: TrainingConfig): boolean {
  if (s.mode === 'boat') return mooringReason(s, c) === null;
  if (s.mode === 'walk') return distance(s.walker, c.dock.gangway) <= TRAINING_BOARD_RANGE;
  return true;
}

export function trainingActionLabel(s: TrainingState): string {
  return s.mode === 'boat' ? T.dock : s.mode === 'moored' ? T.land : T.board;
}

/** 정박·하선·승선은 명시적 조작만 허용. 해변에서는 하선/승선할 수 없다. */
export function trainingAction(s: TrainingState, c: TrainingConfig): boolean {
  if (s.mode === 'boat') {
    const reason = mooringReason(s, c);
    if (reason) { s.notice = reason; return false; }
    s.boat = newBoat(c.dock.berth.x, c.dock.berth.z, c.dock.berth.h);
    s.boat.anchored = true;
    s.mode = 'moored';
    s.notice = T.docked;
    return true;
  }
  if (s.mode === 'moored') {
    s.walker = { ...c.dock.gangway, yaw: c.dock.berth.h };
    s.mode = 'walk';
    s.notice = T.landed;
    return true;
  }
  if (!trainingCanAction(s, c)) {
    s.notice = T.returnDock;
    return false;
  }
  s.mode = 'moored';
  s.notice = T.boarded;
  return true;
}

export function trainingDepart(s: TrainingState, c: TrainingConfig): boolean {
  if (s.mode !== 'moored') return false;
  s.mode = 'boat';
  s.boat = newBoat(c.dock.berth.x, c.dock.berth.z, c.dock.berth.h);
  s.notice = T.departed;
  return true;
}

/**
 * 최대 0.12초를 0.025초 이하 작은 걸음으로 처리해 프레임 정지 뒤 관통을 막는다.
 * 정박 시에는 배가 완전히 고정되며 보행이 활성화되어도 배는 움직이지 않는다.
 */
export function stepTraining(s: TrainingState, c: TrainingConfig, input: TrainingInput, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0 || s.mode === 'moored') return;
  const steer = axis(input.steer);
  const throttle = axis(input.throttle);
  const elapsed = Math.min(.12, dt);
  const n = Math.ceil(elapsed / .025);
  const h = elapsed / n;
  if (s.mode === 'boat') {
    let collided = false;
    for (let i = 0; i < n; i++) {
      if (input.brake) {
        s.boat.v *= Math.exp(-6 * h);
        if (Math.abs(s.boat.v) < .05) s.boat.v = 0;
      }
      const result = stepBoat(s.boat, { x: steer, y: input.brake ? 0 : throttle },
        h, (x,z) => trainingBoatDepth(c, x,z), c.limit);
      collided ||= result.bounced;
    }
    if (collided) s.notice = T.blockedBoat;
    return;
  }
  let blocked = false;
  for (let i = 0; i < n; i++) {
    s.walker.yaw -= steer * WALK_TURN * h;
    const [fx, fz] = fwd(s.walker.yaw);
    const x = s.walker.x + fx * throttle * WALK_SPEED * h;
    const z = s.walker.z + fz * throttle * WALK_SPEED * h;
    if (trainingWalkHeight(c, x, z) !== null) {
      s.walker.x = x;
      s.walker.z = z;
    } else {
      blocked = true;
    }
  }
  if (blocked) s.notice = T.blockedWalk;
  if (!s.visitedViewpoint && distance(s.walker, c.viewpoint) <= TRAINING_VIEW_RANGE) {
    s.visitedViewpoint = true;
    s.notice = T.viewReached;
  }
}
