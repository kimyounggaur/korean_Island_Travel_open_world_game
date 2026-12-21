/**
 * MG-1 / MG-2: 창작 문갑도 시험 장소와 작업 진입 판정.
 * 모든 위치는 이미 축척을 적용한 게임 m이며 실제 접안/관광 정보가 아니다.
 * 정식 권역 등록, 접근 등급 검토, 왕복 검증을 이 파일에서 대신하지 않는다.
 */
import { maxBoatBottom, type Pose, type HeightAt } from '../world/pier-plan';
import type { Pier } from '../world/places';
import { MUNGAP_LAYOUT_T } from '../data/mungap-layout';

export const MUNGAP_REGION = 'deokjeok';
export const MUNGAP_REGISTRY_ID = '287201010';

export const MUNGAP_POINTS = {
  W: { x: -499, z: 1018 },
  I: { x: -499, z: 1204, y: 4.853 },
  F: { x: -507, z: 1210, y: 5.447 },
  B: { x: -491, z: 1210, y: 5.752 },
  N: { x: -511, z: 1224, y: 6.088 },
  P: { x: -499, z: 1238, y: 7.690 },
  O: { x: -487, z: 1224, y: 6.307 },
  G: { x: -499, z: 1220 },
  A: { x: -499, z: 1215 },
} as const;

export const MUNGAP_WORKSITE = {
  ...MUNGAP_POINTS.W,
  center: MUNGAP_POINTS.W,
  h: 0,
  approach: { x: -499, z: 750 },
  radius: 10,
  showRadius: 35,
  hideRadius: 45,
  maxSpeed: .10,
  stillSeconds: .8,
  minHullDepth: .95,
} as const;

export const MUNGAP_VIEW = {
  x: MUNGAP_POINTS.W.x, z: MUNGAP_POINTS.W.z, waterOffset: 5,
  target: { x: -499, y: 6, z: 1210 },
  fov: 6, aspect: 4 / 3,
} as const;

/** 원자료 m: 장소 파일 형식으로 한 번만 축척을 적용하는 미검증 후보. */
export const MUNGAP_TEST_PIER: Readonly<Pier> = {
  id: 'mungap-test-pier', name: MUNGAP_LAYOUT_T.pier,
  x: -1996, z: 4752, len: 360, dirDeg: 0,
};
export const MUNGAP_PIER_GEOMETRY = {
  root: { x: -499, z: 1188 }, end: { x: -499, z: 1098 },
  deckY: 5.10, width: 3,
  ramp: { x: -499, z: 1202, width: 2, length: 14 },
  sides: [
    { side: -1, boat: { x: -502.4, z: 1101, h: Math.PI }, foot: { x: -499.6, z: 1101 }, exit: { x: -502.4, z: 1089 } },
    { side: 1, boat: { x: -495.6, z: 1101, h: Math.PI }, foot: { x: -498.4, z: 1101 }, exit: { x: -495.6, z: 1089 } },
  ],
  staticWater: { min: 2.077, max: 4.677 },
} as const;

export function isMungapWorkshopEnabled(terrain: string, enabled: boolean): boolean {
  return enabled === true && terrain === MUNGAP_REGION;
}

export interface MungapLandingReview {
  readonly reviewed?: boolean;
  readonly grade?: number;
  readonly region?: string | null;
  readonly placesVerified?: boolean;
  readonly returnVerified?: boolean;
  readonly routeVerified?: boolean;
}

/** 하나라도 누락·불일치하면 하선은 닫는다. 시험 주소나 선상 플래그는 여기에 영향을 주지 않는다. */
export function allowMungapLanding(review?: MungapLandingReview): boolean {
  return review?.reviewed === true && review.grade === 1 && review.region === MUNGAP_REGION &&
    review.placesVerified === true && review.returnVerified === true && review.routeVerified === true;
}

export function mungapLandingExcluded(terrain: string, review?: MungapLandingReview): boolean {
  // 시험 덕적도 지형은 장소 목록과 접근 검수 모두 없어도 로드될 수 있다.
  // 따라서 지역 검증 전에는 그 지형에서 하선을 허용하지 않는 보수적인 기본값을 둔다.
  return terrain === MUNGAP_REGION && !allowMungapLanding(review);
}

/** 기존 탐사선 선체 내부의 조밀 표본으로 확인. 지역 경계/비정상 수치는 거절. */
export function minMungapHullDepth(pose: Pose, water: number, navHeight: HeightAt, limit = Infinity): number {
  if (![pose.x, pose.z, pose.h, water].every(Number.isFinite) || !(limit > 0)) return -Infinity;
  const bottom = maxBoatBottom(pose, navHeight, limit, true);
  return Number.isFinite(bottom) ? water - bottom : -Infinity;
}

export interface MungapWorksiteInput {
  active: boolean;
  x: number; z: number;
  speed: number;
  normalBoat: boolean;
  leverNeutral: boolean;
  directionActive: boolean;
  minHullDepth: number;
  grounded: boolean;
  pushing: boolean;
  transforming: boolean;
  timeSkipping: boolean;
  warning: boolean;
  panelOpen: boolean;
  berthing: boolean;
}
export type MungapWorksiteReason = 'inactive' | 'outside' | 'wrong-form' | 'moving' | 'shallow' | 'busy' | 'ready';
export interface MungapWorksiteState {
  visible: boolean;
  ready: boolean;
  distance: number;
  stillSeconds: number;
  reason: MungapWorksiteReason;
}

/** 실제 프레임의 연속 표본만 정지 시간에 합친다. 탭 숨김/재시작/전환 때 reset한다. */
export class MungapWorksiteGate {
  private visible = false;
  private stillSeconds = 0;
  reset(): void {
    this.visible = false;
    this.stillSeconds = 0;
  }
  update(input: MungapWorksiteInput, dtSeconds: number): MungapWorksiteState {
    const distance = Math.hypot(input.x - MUNGAP_WORKSITE.x, input.z - MUNGAP_WORKSITE.z);
    const out = (reason: MungapWorksiteReason): MungapWorksiteState => ({
      visible: this.visible, ready: reason === 'ready', distance,
      stillSeconds: this.stillSeconds, reason,
    });
    if (!input.active || !Number.isFinite(distance)) {
      this.reset();
      return out('inactive');
    }
    if (distance <= MUNGAP_WORKSITE.showRadius) this.visible = true;
    if (distance > MUNGAP_WORKSITE.hideRadius) this.visible = false;
    const reject = (reason: MungapWorksiteReason) => {
      this.stillSeconds = 0;
      return out(reason);
    };
    if (distance > MUNGAP_WORKSITE.radius) return reject('outside');
    if (!input.normalBoat) return reject('wrong-form');
    if (input.grounded || input.pushing || input.transforming || input.timeSkipping || input.warning ||
        input.panelOpen || input.berthing) return reject('busy');
    if (!Number.isFinite(input.minHullDepth) || input.minHullDepth < MUNGAP_WORKSITE.minHullDepth) return reject('shallow');
    if (!input.leverNeutral || input.directionActive || !Number.isFinite(input.speed) ||
        Math.abs(input.speed) > MUNGAP_WORKSITE.maxSpeed) return reject('moving');
    // 큰 프레임 공백은 연속적으로 정지했다는 증거가 아니므로 새 표본부터 센다.
    if (!Number.isFinite(dtSeconds) || dtSeconds < 0 || dtSeconds > .25) return reject('moving');
    this.stillSeconds = Math.min(MUNGAP_WORKSITE.stillSeconds, this.stillSeconds + dtSeconds);
    if (this.stillSeconds + 1e-9 < MUNGAP_WORKSITE.stillSeconds) return out('moving');
    return out('ready');
  }
}
