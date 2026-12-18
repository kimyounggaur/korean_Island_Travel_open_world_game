/**
 * 방파제 어림표 → 방파제 꺾은선(항구 상세 설계서 9-1). 화면을 모르는 순수 계산이다.
 *
 * 사람이 지도에서 본 값(어느 선착장에서 어느 쪽으로 몇 m 가서 시작해, 어느 쪽으로 몇 m 뻗는가)을 받아
 * 장소 파일의 `breakwaters` 한 항목으로 바꾼다. 단위는 실제 m(원점 = 권역 가운데, +x 동쪽, +z 남쪽)이고 방위각은 0 = 북, 90 = 동이다.
 * 땅 높이 함수도 실제 m 좌표를 받는다. 실제 위도·경도는 여기에도, 어느 파일에도 없다(AGENT_RULES 10).
 */
import { bearingDir, type Breakwater, type Pier } from '../../src/world/places';

export const COMPASS: Readonly<Record<string, number>> = {
  북: 0,
  북동: 45,
  동: 90,
  남동: 135,
  남: 180,
  남서: 225,
  서: 270,
  북서: 315,
};

/** 방위 낱말(북, 북동, …)이나 0 이상 360 미만의 각도를 방위각(도)으로 바꾼다. 모르는 낱말은 오류. */
export function compassDeg(v: number | string): number {
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 0 || v >= 360) throw new Error(`방위각은 0 이상 360 미만이어야 합니다: ${v}`);
    return v;
  }
  const d = COMPASS[v.trim()];
  if (d === undefined) throw new Error(`모르는 방위입니다: "${v}" (북, 북동, 동, 남동, 남, 남서, 서, 북서 가운데 하나여야 합니다)`);
  return d;
}

/** 어림표 한 줄. 사람이 부록 A에 채운 값이다. */
export interface BreakwaterHint {
  id: string;
  /** 장소 파일에만 남는 이름(화면에는 나오지 않는다) */
  name: string;
  /** 잴 때 기준으로 삼은 선착장의 id. 그 선착장의 뿌리에서 잰다 */
  pier: string;
  /** 선착장 뿌리에서 방파제가 시작하는 곳을 본 방위(낱말 또는 각도)와 거리(m) */
  startBearing: number | string;
  startDist: number;
  /** 뻗는 방향(낱말 또는 각도)과, 물가에서 머리까지의 길이(m) */
  dirDeg: number | string;
  len: number;
  /** (선택) 꺾임. 첫 구간의 끝에서 이 방향으로 이만큼 더 간다 */
  bend?: { dirDeg: number | string; len: number };
  /** 테트라포드 쪽. 'outer'는 기준 선착장의 가운데가 있는 쪽의 반대 */
  armor: Breakwater['armor'] | 'outer';
  /** (선택) 머리의 등대 */
  light?: Breakwater['light'];
}

export const HINT = {
  /** 물가를 찾는 걸음과 가장 먼 거리(m) */
  SHORE_STEP: 2,
  SHORE_MAX: 120,
  /** 뿌리를 찾는 걸음, 가장 먼 거리, 뿌리로 쓰는 땅 높이와 '뿌리 한 단이 없어지는' 높이 */
  ROOT_STEP: 1,
  ROOT_MAX: 60,
  ROOT_MARGIN: 0.27,
  ROOT_HIGH: 5.3,
} as const;

export interface BreakwaterPlan {
  breakwater: Breakwater;
  /** 보고용 숫자(모두 실제 m) */
  report: {
    /** 어림 시작점이 이미 뭍이었는지 */
    startWasLand: boolean;
    /** 어림 시작점에서 물가까지 간 거리 */
    shoreMoved: number;
    /** 물가에서 뿌리까지 뭍 쪽으로 더 들어간 거리 */
    rootInland: number;
    rootGround: number;
    headGround: number;
    /** 뿌리에서 머리까지 꺾은선의 전체 길이 */
    totalLen: number;
    /** 뿌리의 땅이 5.3 m 이상이라 뿌리 한 단이 없어지는지 */
    noStep: boolean;
  };
}

/** 1 m로 반올림한다. 음수 영(−0)은 0으로 적는다. */
const r = (v: number): number => Math.round(v) || 0;

/** 기준 선착장 가운데가 방파제 선(뿌리 → 머리)의 어느 쪽에 있는지. 오른쪽이면 'right'. */
function pierSide(root: [number, number], head: [number, number], pier: Pier): 'left' | 'right' {
  const dx = head[0] - root[0];
  const dz = head[1] - root[1];
  const len = Math.hypot(dx, dz) || 1;
  const rx = -dz / len; // 뿌리에서 머리를 볼 때의 오른쪽(지도에서 시계 방향으로 90도)
  const rz = dx / len;
  const [pdx, pdz] = bearingDir(pier.dirDeg);
  const mx = pier.x + (pdx * pier.len) / 2;
  const mz = pier.z + (pdz * pier.len) / 2;
  return (mx - root[0]) * rx + (mz - root[1]) * rz > 0 ? 'right' : 'left';
}

/**
 * 어림표 한 줄 → 방파제 한 항목(9-1의 1~9번). 물가를 못 찾으면 오류를 던지니, 부른 쪽이 멈추고 사용자에게 보고한다.
 * `ground`는 실제 m 좌표를 받는 땅 높이 함수, `highWater`는 가장 높은 물(지금 4.03 m)이다.
 */
export function planBreakwater(hint: BreakwaterHint, pier: Pier, ground: (x: number, z: number) => number, highWater: number): BreakwaterPlan {
  const dirDeg = compassDeg(hint.dirDeg);
  const [fx, fz] = bearingDir(dirDeg); // 바다 쪽으로 뻗는 방향
  const [sx, sz] = bearingDir(compassDeg(hint.startBearing));

  // 2. 어림 시작점 = 선착장 뿌리에서 '시작 방위'로 '시작 거리'만큼
  const ex = pier.x + sx * hint.startDist;
  const ez = pier.z + sz * hint.startDist;

  // 3. 물가 찾기: 뭍 쪽(뻗는 방향의 반대)으로 걸으며 땅이 가장 높은 물 이상이 되는 첫 자리. 이미 뭍이면 바다 쪽으로 나가며 뭍이 끝나는 자리
  const wasLand = ground(ex, ez) >= highWater;
  let shoreAt = -1;
  if (!wasLand) {
    for (let d = HINT.SHORE_STEP; d <= HINT.SHORE_MAX; d += HINT.SHORE_STEP) {
      if (ground(ex - fx * d, ez - fz * d) >= highWater) {
        shoreAt = -d;
        break;
      }
    }
  } else {
    for (let d = HINT.SHORE_STEP; d <= HINT.SHORE_MAX; d += HINT.SHORE_STEP) {
      if (ground(ex + fx * d, ez + fz * d) < highWater) {
        shoreAt = d - HINT.SHORE_STEP; // 뭍의 마지막 자리
        break;
      }
    }
  }
  if (shoreAt === -1 && !wasLand) throw new Error(`${hint.id}: 어림 시작점에서 ${HINT.SHORE_MAX} m 안에 물가를 찾지 못했습니다(뭍 쪽으로 걸어도 땅이 ${highWater} m에 이르지 않음)`);
  if (shoreAt === -1) throw new Error(`${hint.id}: 어림 시작점이 뭍인데 ${HINT.SHORE_MAX} m 안에 물가를 찾지 못했습니다(바다 쪽으로 나가도 땅이 ${highWater} m 아래로 내려가지 않음)`);
  const shore: [number, number] = [ex + fx * shoreAt, ez + fz * shoreAt];

  // 4. 뿌리: 물가에서 뭍 쪽으로 더 들어가 땅이 (가장 높은 물 + 0.27) 이상인 첫 자리. 60 m 안에 5.3 m 이상인 자리가 있으면 그 자리
  const dry = highWater + HINT.ROOT_MARGIN;
  let rootD = -1;
  for (let d = 0; d <= HINT.ROOT_MAX; d += HINT.ROOT_STEP) {
    if (ground(shore[0] - fx * d, shore[1] - fz * d) >= dry) {
      rootD = d;
      break;
    }
  }
  if (rootD < 0) throw new Error(`${hint.id}: 물가에서 뭍 쪽으로 ${HINT.ROOT_MAX} m 안에 마른 땅(${dry.toFixed(2)} m 이상)이 없습니다`);
  let noStep = false;
  for (let d = rootD; d <= HINT.ROOT_MAX; d += HINT.ROOT_STEP) {
    if (ground(shore[0] - fx * d, shore[1] - fz * d) >= HINT.ROOT_HIGH) {
      rootD = d;
      noStep = true;
      break;
    }
  }
  const root: [number, number] = [shore[0] - fx * rootD, shore[1] - fz * rootD];

  // 5. 머리: 물가에서 뻗는 방향으로 길이만큼. 꺾임이 있으면 첫 구간의 끝에서 둘째 방향으로 둘째 길이만큼 더
  const first: [number, number] = [shore[0] + fx * hint.len, shore[1] + fz * hint.len];
  const pts: [number, number][] = [[r(root[0]), r(root[1])], [r(first[0]), r(first[1])]];
  if (hint.bend) {
    const [bx, bz] = bearingDir(compassDeg(hint.bend.dirDeg));
    pts.push([r(first[0] + bx * hint.bend.len), r(first[1] + bz * hint.bend.len)]);
  }
  const head = pts[pts.length - 1];

  // 7. 테트라포드 쪽
  let armor: Breakwater['armor'];
  if (hint.armor === 'outer') armor = pierSide(pts[0], pts[1], pier) === 'right' ? 'left' : 'right';
  else armor = hint.armor;

  // 8, 9. 등대와 제안 표시
  const breakwater: Breakwater = { id: hint.id, name: hint.name, pts, armor, ...(hint.light ? { light: { ...hint.light } } : {}), p: true };

  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) totalLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return {
    breakwater,
    report: {
      startWasLand: wasLand,
      shoreMoved: Math.abs(shoreAt),
      rootInland: rootD,
      rootGround: ground(root[0], root[1]),
      headGround: ground(head[0], head[1]),
      totalLen,
      noStep,
    },
  };
}
