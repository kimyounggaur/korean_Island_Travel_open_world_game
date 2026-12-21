/**
 * MG-3: 문갑도 생활 동선 후보와 검증기.
 * 눈에 보이는 지면과 물리 지면에서 건조 여부를 모두 확인하고,
 * 길 중앙 및 가장자리의 양방향 통행·종단·횡단 경사를 측정한다.
 * 결과는 개발 시험 자료이지 하선을 개방할 권한이 아니다.
 */
import { MUNGAP_POINTS } from './layout';
import { MUNGAP_LAYOUT_T } from '../data/mungap-layout';
import type { HeightAt, XZ } from '../world/pier-plan';

export type MungapRouteNode = Exclude<keyof typeof MUNGAP_POINTS, 'W'>;
export interface MungapRoute {
  id: string;
  from: MungapRouteNode;
  to: MungapRouteNode;
  width: number;
}
export const MUNGAP_ROUTE_LIMITS = {
  longitudinal: .12, cross: .08, minClearWidth: 1.6, gardenClearWidth: 2,
  sampleStep: .25, dryMargin: .06, personRadius: .28,
} as const;
export const MUNGAP_ROUTES: readonly MungapRoute[] = [
  { id: 'I-F', from: 'I', to: 'F', width: 2.4 },
  { id: 'F-N', from: 'F', to: 'N', width: 2.4 },
  { id: 'N-P', from: 'N', to: 'P', width: 2.4 },
  { id: 'P-O', from: 'P', to: 'O', width: 2.4 },
  { id: 'O-B', from: 'O', to: 'B', width: 2.4 },
  { id: 'B-I', from: 'B', to: 'I', width: 2.4 },
  { id: 'N-G', from: 'N', to: 'G', width: 2.4 },
  { id: 'G-O', from: 'G', to: 'O', width: 2.4 },
  { id: 'G-A', from: 'G', to: 'A', width: 2 },
];

export const MUNGAP_LIFE_SPACES = [
  { id: 'pier', name: MUNGAP_LAYOUT_T.spaces.pier, anchor: 'I' },
  { id: 'fork', name: MUNGAP_LAYOUT_T.spaces.fork, anchor: 'F' },
  { id: 'plaza', name: MUNGAP_LAYOUT_T.spaces.plaza, anchor: 'P' },
  { id: 'seeds', name: MUNGAP_LAYOUT_T.spaces.seeds, anchor: 'N' },
  { id: 'workshop', name: MUNGAP_LAYOUT_T.spaces.workshop, anchor: 'O' },
  { id: 'private-garden', name: MUNGAP_LAYOUT_T.spaces.privateGarden, anchor: 'A' },
  { id: 'homes', name: MUNGAP_LAYOUT_T.spaces.homes, anchor: 'P' },
  { id: 'shared-garden', name: MUNGAP_LAYOUT_T.spaces.sharedGarden, anchor: 'P' },
  { id: 'cafe', name: MUNGAP_LAYOUT_T.spaces.cafe, anchor: 'B' },
  // 외곽 시설의 실제 후보 좌표/복귀 경로는 확인하지 않았으므로 넣지 않는다.
  { id: 'pines', name: MUNGAP_LAYOUT_T.spaces.pines, anchor: null },
  { id: 'secret-garden', name: MUNGAP_LAYOUT_T.spaces.secretGarden, anchor: null },
  { id: 'lookout', name: MUNGAP_LAYOUT_T.spaces.lookout, anchor: null },
] as const;

export interface RouteCheckOptions {
  ground: HeightAt;
  /** 선박/보행의 실제 물리 높이 함수. 미지정시 표시 지형과 동일한 경우에 한해 사용한다. */
  waterGround: HeightAt;
  highWater: number;
  blocked: (x: number, z: number) => boolean;
  walkGate: (x0: number, z0: number, x1: number, z1: number) => string;
}
export interface RouteMeasure {
  length: number;
  maxLongitudinal: number;
  maxCross: number;
  minGround: number;
  clear: boolean;
  passes: boolean;
  reason: 'ok' | 'blocked' | 'wet' | 'width' | 'cross' | 'grade' | 'invalid';
}

export function measureMungapRoute(route: MungapRoute, opts: RouteCheckOptions): RouteMeasure {
  const a: XZ = MUNGAP_POINTS[route.from], b: XZ = MUNGAP_POINTS[route.to];
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const result: RouteMeasure = { length, maxLongitudinal: 0, maxCross: 0, minGround: Infinity, clear: false, passes: false, reason: 'invalid' };
  if (!(length > 0) || !Number.isFinite(route.width) || !Number.isFinite(opts.highWater)) return result;
  const required = route.id === 'G-A' ? MUNGAP_ROUTE_LIMITS.gardenClearWidth : MUNGAP_ROUTE_LIMITS.minClearWidth;
  if (route.width < required) return { ...result, reason: 'width' };
  const dx = b.x - a.x, dz = b.z - a.z;
  const nx = dz / length, nz = -dx / length;
  const steps = Math.ceil(length / MUNGAP_ROUTE_LIMITS.sampleStep);
  const across = 2 * Math.ceil(route.width / (2 * MUNGAP_ROUTE_LIMITS.sampleStep));
  let previous: { point: XZ; height: number }[] = [];
  const point = (step: number, lane: number): XZ => {
    const side = route.width * (lane / across - .5);
    return { x: a.x + dx * step / steps + nx * side, z: a.z + dz * step / steps + nz * side };
  };
  const clearPoint = (p: XZ): boolean => !opts.blocked(p.x, p.z);
  const bothWays = (p: XZ, q: XZ) => opts.walkGate(p.x, p.z, q.x, q.z) === 'ok' &&
    opts.walkGate(q.x, q.z, p.x, p.z) === 'ok';
  for (let k = 0; k <= steps; k++) {
    const heights: { point: XZ; height: number }[] = [];
    for (let lane = 0; lane <= across; lane++) {
      const p = point(k, lane), y = opts.ground(p.x, p.z), waterY = opts.waterGround(p.x, p.z);
      if (![y, waterY].every(Number.isFinite)) return result;
      result.minGround = Math.min(result.minGround, y, waterY);
      if (Math.min(y, waterY) < opts.highWater + MUNGAP_ROUTE_LIMITS.dryMargin)
        return { ...result, reason: 'wet' };
      if (!clearPoint(p) || (k > 0 && !bothWays(previous[lane].point, p))) return { ...result, reason: 'blocked' };
      if (k > 0) result.maxLongitudinal = Math.max(result.maxLongitudinal, Math.abs(y - previous[lane].height) / (length / steps));
      if (lane > 0 && !bothWays(heights[lane - 1].point, p)) return { ...result, reason: 'blocked' };
      heights.push({ point: p, height: y });
    }
    // 설계서 정의: 길 양끝 사이 고도 차를 전체 폭으로 나눈 횡단 경사.
    result.maxCross = Math.max(result.maxCross, Math.abs(heights[0].height - heights[across].height) / route.width);
    previous = heights;
  }
  result.clear = true;
  if (result.maxCross > MUNGAP_ROUTE_LIMITS.cross + 1e-9) result.reason = 'cross';
  else if (result.maxLongitudinal > MUNGAP_ROUTE_LIMITS.longitudinal + 1e-9) result.reason = 'grade';
  else { result.reason = 'ok'; result.passes = true; }
  return result;
}

export function inspectMungapRoutes(opts: RouteCheckOptions) {
  return MUNGAP_ROUTES.map(route => ({ route, ...measureMungapRoute(route, opts) }));
}

/** From the verified inlet, only keep bidirectionally verified edges that
 * can be walked from the inlet. Each admitted node inherits a return path.
 * Do not infer new beaches from a disconnected but dry route. */
export function reachableMungapRoutes(reports:ReturnType<typeof inspectMungapRoutes>, entryVerified:boolean): {nodes:ReadonlySet<MungapRouteNode>; routes:readonly MungapRoute[]} {
  const nodes=new Set<MungapRouteNode>(), routes:MungapRoute[]=[];
  if(!entryVerified)return {nodes,routes};
  nodes.add('I');
  const candidate=reports.filter(r=>r.passes&&r.reason==='ok'&&r.clear);
  for(let changed=true;changed;){
    changed=false;
    for(const {route} of candidate){
      if(routes.some(r=>r.id===route.id))continue;
      if(nodes.has(route.from)||nodes.has(route.to)){
        routes.push(route);nodes.add(route.from);nodes.add(route.to);changed=true;
      }
    }
  }
  return {nodes,routes};
}
