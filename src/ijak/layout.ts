import { IJAK_CORE_T } from '../ui/texts';
/**
 * 대이작도 창작 산책 구역. 실제 항해 안내가 아니다.
 * 자리 후보를 게임 좌표에 두고, 런타임에서도 지형·물때·기존 항구 통행 판정을 검증한다.
 * 높이 차가 있는 다리는 독자 보행면을 만들기 전까지 조망용이다.
 */
import { pierPoint, type HeightAt, type PierSite, type XZ } from '../world/pier-plan';

export type IjakPoint = XZ & { y: number };
export type IjakZoneId = 'plaza' | 'village' | 'music' | 'forest' | 'bridge' | 'lookout' | 'smallBeach' | 'largeBeach';
export type IjakRouteNode = IjakZoneId | 'ramp';
export type IjakSurface = 'wood' | 'stone' | 'trail' | 'sand';
export interface IjakZone extends IjakPoint {
  id: IjakZoneId;
  name: string;
  radius: number;
}
export interface IjakRoute {
  id: string;
  from: IjakRouteNode;
  to: IjakRouteNode;
  /** 길 중심선의 소수 꼭짓점. 그 사이의 바닥 형상은 지형에 맞춰 표본화해야 한다. */
  points: IjakPoint[];
  width: number;
  surface: IjakSurface;
  length: number;
  maxGrade: number;
}
export interface IjakLayout {
  rampEnd: IjakPoint;
  zones: Partial<Record<IjakZoneId, IjakZone>> & { plaza: IjakZone; music: IjakZone };
  routes: IjakRoute[];
  /** 기존 게임 물리만 쓰기 때문에 높은 구름다리의 보행 진입은 지원하지 않는다. */
  bridgeWalkable: false;
}

type Blocked = (x: number, z: number) => boolean;
type WalkGate = (x0: number, z0: number, x1: number, z1: number) => string;

/** 새 길의 초기 경사 목표. 지형이 가파른 곳에는 지면을 따르는 산책로만 둔다. */
export const IJAK_GRADE_TARGET = .12;
const SAMPLE_STEP = .5;
const DRY_MARGIN = .1;
const CANDIDATE_ROOT: XZ = { x: -375.75, z: -257.75 };

const candidates: Record<IjakZoneId, { name: string; x: number; z: number; radius: number }> = {
  plaza: { name: IJAK_CORE_T.plazaName, x: -390, z: -236, radius: 5 },
  village: { name: IJAK_CORE_T.villageName, x: -355, z: -227, radius: 4 },
  music: { name: IJAK_CORE_T.musicName, x: -445, z: -247, radius: 4 },
  forest: { name: IJAK_CORE_T.forestName, x: -312, z: -211, radius: 4 },
  bridge: { name: IJAK_CORE_T.bridgeName, x: -245, z: -258, radius: 3 },
  lookout: { name: IJAK_CORE_T.lookoutName, x: -190, z: -297, radius: 3 },
  smallBeach: { name: IJAK_CORE_T.smallBeachName, x: -425, z: -100, radius: 4 },
  largeBeach: { name: IJAK_CORE_T.largeBeachName, x: -260, z: -122, radius: 4 },
};
type RouteCandidate = {
  from: IjakRouteNode;
  to: IjakZoneId;
  width: number;
  surface: IjakSurface;
  bends: [number, number][];
  gradeLimit: number;
};

/** 가파른 기존 해안 지형과 항구 장애물을 피해서 준비한 후보. */
const routeCandidates: RouteCandidate[] = [
  { from: 'ramp', to: 'plaza', width: 1.44, surface: 'stone', bends: [[-400, -242]], gradeLimit: .35 },
  { from: 'plaza', to: 'music', width: 2.2, surface: 'wood', bends: [[-420, -236]], gradeLimit: .2 },
  { from: 'plaza', to: 'village', width: 2.4, surface: 'stone', bends: [[-364, -230]], gradeLimit: .12 },
  { from: 'village', to: 'forest', width: 2, surface: 'trail', bends: [[-330, -214]], gradeLimit: .2 },
  { from: 'forest', to: 'bridge', width: 2, surface: 'trail', bends: [[-288, -226], [-266, -246], [-256, -254], [-256, -266]], gradeLimit: .2 },
  { from: 'bridge', to: 'lookout', width: 2.2, surface: 'trail', bends: [[-232, -284], [-214, -302], [-190, -302], [-186, -300]], gradeLimit: .35 },
  { from: 'lookout', to: 'village', width: 2, surface: 'trail', bends: [[-196, -292], [-198, -296], [-208, -292], [-228, -292], [-248, -272], [-266, -248], [-294, -242], [-320, -230], [-348, -228]], gradeLimit: .36 },
  { from: 'forest', to: 'smallBeach', width: 2.2, surface: 'trail', bends: [[-330, -188], [-350, -166], [-370, -146], [-394, -132], [-414, -112]], gradeLimit: .2 },
  { from: 'smallBeach', to: 'largeBeach', width: 2.2, surface: 'sand', bends: [[-400, -116], [-386, -126], [-356, -126], [-328, -122], [-298, -122], [-268, -122]], gradeLimit: .12 },
  { from: 'largeBeach', to: 'village', width: 2.2, surface: 'trail', bends: [[-286, -136], [-308, -154], [-326, -176], [-338, -200], [-352, -222]], gradeLimit: .2 },
];

export function segmentLength(a: XZ, b: XZ): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** 실제 렌더링 표면과 기존 물리용 높이 자료를 모두 확인한다. */
export function isDryPoint(
  x: number, z: number, ground: HeightAt, highWater: number, blocked: Blocked, waterGround: HeightAt = ground,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(highWater) || blocked(x, z)) return false;
  const y = ground(x, z), waterY = waterGround(x, z);
  return Number.isFinite(y) && Number.isFinite(waterY) && Math.min(y, waterY) >= highWater + DRY_MARGIN;
}

/** 폭 방향과 통행 양방향을 검사한다. 0.5m보다 긴 검사 틈을 남기지 않는다. */
export function routeGrade(
  points: readonly XZ[], width: number, ground: HeightAt, highWater: number, blocked: Blocked,
  gate: WalkGate, waterGround: HeightAt = ground,
): number {
  if (points.length < 2 || !Number.isFinite(width) || width <= 0) return Infinity;
  let max = 0;
  const clear = (p: XZ) => isDryPoint(p.x, p.z, ground, highWater, blocked, waterGround);
  const bothWays = (a: XZ, b: XZ) => gate(a.x, a.z, b.x, b.z) === 'ok' && gate(b.x, b.z, a.x, a.z) === 'ok';
  // 짝수 구간이면 좌우 끝과 중앙선을 항상 검사한다.
  const lanes = Math.max(2, Math.ceil(width / (2 * SAMPLE_STEP)) * 2);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const len = segmentLength(a, b);
    if (!Number.isFinite(len) || len < .001) return Infinity;
    const n = Math.ceil(len / SAMPLE_STEP), step = len / n;
    const nx = (b.z - a.z) / len, nz = (a.x - b.x) / len;
    // 굽이의 중심도 건조해야 한다. 구간 끝에서는 다음 구간의 검사와 함께 꺾인 통로를 덮는다.
    if (!clear(a) || !clear(b)) return Infinity;
    let oldY = ground(a.x, a.z);
    for (let k = 0; k <= n; k++) {
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
      const y = ground(x, z);
      if (k) max = Math.max(max, Math.abs(y - oldY) / step);
      oldY = y;
      for (let lane = 0; lane <= lanes; lane++) {
        const w = width * (lane / lanes - .5);
        const p = { x: x + nx * w, z: z + nz * w };
        if (!clear(p) || (k && !bothWays({ x: p.x - (b.x - a.x) / n, z: p.z - (b.z - a.z) / n }, p))) return Infinity;
      }
    }
  }
  // 굽이에서 방향을 돌릴 수 있도록 중심 주변 원도 표본화한다.
  for (const p of points) {
    for (let r = SAMPLE_STEP; r <= width / 2 + SAMPLE_STEP; r += SAMPLE_STEP) {
      const rr = Math.min(r, width / 2);
      const count = Math.max(8, Math.ceil(2 * Math.PI * rr / SAMPLE_STEP));
      for (let a = 0; a < count; a++) {
        const q = { x: p.x + rr * Math.cos(a * 2 * Math.PI / count), z: p.z + rr * Math.sin(a * 2 * Math.PI / count) };
        if (!clear(q) || !bothWays(p, q)) return Infinity;
      }
    }
  }
  return max;
}

export function buildIjakLayout(
  site: PierSite, ground: HeightAt, highWater: number, blocked: Blocked, gate: WalkGate,
  waterGround: HeightAt = ground,
): IjakLayout | null {
  if (site.id !== 'ijak-pier' || !site.ramp || !site.berths.some(b => b.enabled)) return null;
  const localEnd = site.ramp.inlandPath.at(-1);
  if (!localEnd || localEnd.s >= -site.ramp.length) return null;
  const elevated = (p: XZ): IjakPoint => ({ ...p, y: ground(p.x, p.z) });
  const rampEnd = elevated(pierPoint(site, localEnd.s, localEnd.t));
  const dx = site.root.x - CANDIDATE_ROOT.x, dz = site.root.z - CANDIDATE_ROOT.z;
  const shift = (p: XZ): XZ => ({ x: p.x + dx, z: p.z + dz });
  const validZones: Partial<Record<IjakZoneId, IjakZone>> = {};
  for (const id of Object.keys(candidates) as IjakZoneId[]) {
    const c = candidates[id], p = shift(c);
    let valid = true;
    // 마당·쉼터·악기 주변의 접근 반경 전체가 안전한지 검사한다.
    for (let i = -c.radius; valid && i <= c.radius; i += SAMPLE_STEP) {
      for (let j = -c.radius; j <= c.radius; j += SAMPLE_STEP) {
        if (i * i + j * j > c.radius * c.radius) continue;
        const x = p.x + i, z = p.z + j;
        if (!isDryPoint(x, z, ground, highWater, blocked, waterGround) ||
          gate(p.x, p.z, x, z) !== 'ok' || gate(x, z, p.x, p.z) !== 'ok') {
          valid = false; break;
        }
      }
    }
    if (valid) validZones[id] = { id, ...elevated(p), radius: c.radius, name: c.name };
  }
  if (!validZones.plaza || !validZones.music) return null;
  const routes: IjakRoute[] = [];
  const reached = new Set<IjakRouteNode>(['ramp']);
  // 도달 가능한 구역부터 열린다. 연결이 검증되지 않은 구역을 지도/장면에 독립해서 노출하지 않는다.
  for (let pass = 0; pass < routeCandidates.length; pass++) {
    let expanded = false;
    for (const c of routeCandidates) {
      const a = c.from === 'ramp' ? rampEnd : validZones[c.from], b = validZones[c.to];
      if (!a || !b || (!reached.has(c.from) && !reached.has(c.to))) continue;
      const id = c.from + '-' + c.to;
      if (routes.some(r => r.id === id)) continue;
      const points = [a, ...c.bends.map(([x, z]) => elevated(shift({ x, z }))), b].map(({ x, y, z }) => ({ x, y, z }));
      const grade = routeGrade(points, c.width, ground, highWater, blocked, gate, waterGround);
      if (grade > c.gradeLimit + 1e-6) continue;
      const length = points.slice(1).reduce((sum, q, i) => sum + segmentLength(points[i], q), 0);
      routes.push({ id, from: c.from, to: c.to, points, width: c.width, surface: c.surface, length, maxGrade: grade });
      reached.add(c.from);
      reached.add(c.to);
      expanded = true;
    }
    if (!expanded) break;
  }
  if (!reached.has('plaza') || !reached.has('music')) return null;
  const zones: IjakLayout['zones'] = {
    plaza: validZones.plaza, music: validZones.music,
  };
  for (const id of Object.keys(validZones) as IjakZoneId[]) {
    const zone = validZones[id];
    if (reached.has(id) && zone) zones[id] = zone;
  }
  return { rampEnd, zones, routes, bridgeWalkable: false };
}
