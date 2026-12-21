/** 소이작도 창작 산책 구역. 런타임의 실제 높이 자료와 부두 통행 규칙으로 검사한다.
 * 지형/수심/선석은 수정하지 않고, 닫힌 연결에는 표지도 보행면도 생성하지 않는다. */
import { isDryPoint, routeGrade, segmentLength } from '../ijak/layout';
import { pierPoint, type HeightAt, type PierSite, type XZ } from '../world/pier-plan';
import { buildPromenade, type PromenadePlan, type PromenadePoint } from '../world/promenade';
import { SOIJAK_LAYOUT_T } from '../ui/texts';


export type SoijakPoint = PromenadePoint;
export type SoijakZoneId = 'harbor' | 'plaza' | 'flowers' | 'studio' | 'rest' | 'turn' | 'lookout';
export type SoijakRouteNode = SoijakZoneId | 'ramp' | 'junction' | 'deckTurn' | 'trailStart';
export type SoijakSurface = 'wood' | 'stone' | 'trail' | 'sand' | 'deck';
export interface SoijakZone extends SoijakPoint {
  id: SoijakZoneId;
  name: string;
  radius: number;
}
export interface SoijakRoute {
  id: string;
  from: SoijakRouteNode;
  to: SoijakRouteNode;
  points: SoijakPoint[];
  width: number;
  surface: SoijakSurface;
  length: number;
  maxGrade: number;
}
export interface SoijakLayout {
  rampEnd: SoijakPoint;
  zones: Record<Exclude<SoijakZoneId, 'lookout'>, SoijakZone> & { lookout?: SoijakZone };
  routes: SoijakRoute[];
  promenade: PromenadePlan | null;
  /** Diagnostic only; never advertise an unverified route. */
  promenadeReason: string | null;
}
type Blocked = (x: number, z: number) => boolean;
type WalkGate = (x0: number, z0: number, x1: number, z1: number) => string;
const ROOT: XZ = { x: -638.25, z: -295.25 };
const candidates: Record<SoijakZoneId, { name: string; x: number; z: number; radius: number }> = {
  harbor: { name: SOIJAK_LAYOUT_T.candidates_harbor_name, x: -641, z: -283, radius: 3 },
  plaza: { name: SOIJAK_LAYOUT_T.candidates_plaza_name, x: -639, z: -278, radius: 3 },
  flowers: { name: SOIJAK_LAYOUT_T.candidates_flowers_name, x: -636, z: -274, radius: 2 },
  studio: { name: SOIJAK_LAYOUT_T.candidates_studio_name, x: -630, z: -271, radius: 4 },
  rest: { name: SOIJAK_LAYOUT_T.candidates_rest_name, x: -630, z: -277, radius: 2.5 },
  turn: { name: SOIJAK_LAYOUT_T.candidates_turn_name, x: -635, z: -280, radius: 1.5 },
  lookout: { name: SOIJAK_LAYOUT_T.candidates_lookout_name, x: -675, z: -400, radius: 2.5 },
};

export function buildSoijakLayout(
  site: PierSite, ground: HeightAt, highWater: number, blocked: Blocked, gate: WalkGate,
  waterGround: HeightAt = ground, promenadeEnabled = true,
): SoijakLayout | null {
  if (site.id !== 'soijak-pier' || !site.ramp || !site.berths.some(b => b.enabled)) return null;
  const end = site.ramp.inlandPath.at(-1);
  if (!end || end.s >= -site.ramp.length) return null;
  const surface = (p: XZ): SoijakPoint => ({ x: p.x, z: p.z, y: ground(p.x, p.z) });
  const shift = (p: XZ): XZ => ({ x: p.x + site.root.x - ROOT.x, z: p.z + site.root.z - ROOT.z });
  const point = (x: number, z: number) => surface(shift({ x, z }));
  const rampEnd = surface(pierPoint(site, end.s, end.t));
  const toZone = (id: SoijakZoneId): SoijakZone | null => {
    const c = candidates[id], p = shift(c);
    const clear = (x: number, z: number): boolean =>
      isDryPoint(x, z, ground, highWater, blocked, waterGround) &&
      gate(p.x, p.z, x, z) === 'ok' && gate(x, z, p.x, p.z) === 'ok';
    for (let x = -c.radius; x <= c.radius; x += .25) for (let z = -c.radius; z <= c.radius; z += .25) {
      if (x * x + z * z <= c.radius * c.radius && !clear(p.x + x, p.z + z)) return null;
    }
    for (let i = 0; i < Math.ceil(2 * Math.PI * c.radius / .25); i++) {
      const t = i * Math.PI * 2 / Math.ceil(2 * Math.PI * c.radius / .25);
      if (!clear(p.x + c.radius * Math.cos(t), p.z + c.radius * Math.sin(t))) return null;
    }
    return { id, name: c.name, radius: c.radius, ...surface(p) };
  };
  const harbor = toZone('harbor'), plaza = toZone('plaza'), flowers = toZone('flowers'), studio = toZone('studio'),
    rest = toZone('rest'), turn = toZone('turn');
  if (!harbor || !plaza || !flowers || !studio || !rest || !turn) return null;
  const zones: SoijakLayout['zones'] = { harbor, plaza, flowers, studio, rest, turn };
  const route = (from: SoijakRouteNode, to: SoijakRouteNode, points: readonly SoijakPoint[], width: number,
    material: SoijakSurface, gradeLimit: number, id = from + '-' + to): SoijakRoute | null => {
    // Preserve surveyed slope data; this is ground, not a flattened platform.
    const maxGrade = routeGrade(points, width, ground, highWater, blocked, gate, waterGround);
    if (maxGrade > gradeLimit + 1e-6) return null;
    return { id, from, to, points: points.map(surface), width, surface: material, maxGrade,
      length: points.slice(1).reduce((s, q, i) => s + segmentLength(points[i], q), 0) };
  };
  const core = [
    route('ramp', 'harbor', [rampEnd, harbor], 1.44, 'stone', .25),
    route('harbor', 'plaza', [harbor, plaza], 2, 'stone', .25),
    route('plaza', 'flowers', [plaza, flowers], 2, 'trail', .25),
    route('flowers', 'studio', [flowers, studio], 2, 'stone', .25),
    route('studio', 'rest', [studio, rest], 2, 'stone', .25),
    route('rest', 'turn', [rest, turn], 2, 'trail', .25),
    route('turn', 'harbor', [turn, harbor], 2, 'stone', .25),
  ];
  if (core.some(r => !r)) return null;
  const layout: SoijakLayout = { rampEnd, zones, routes: core as SoijakRoute[], promenade: null,
    promenadeReason: 'disabled' };
  // Long route is independently gated: if any section fails, no new deck,
  // wayfinding or destination is exposed. Existing terrain is untouched.
  if (!promenadeEnabled) return layout;
  const j = point(-651, -290), k = point(-654.5, -302), l = point(-661, -311);
  const lookout = toZone('lookout');
  const approach = route('harbor', 'junction', [harbor, point(-643, -285.5), point(-648, -285), point(-649, -286), j],
    1.44, 'trail', .35, 'harbor-junction');
  const trail = lookout && route('trailStart', 'lookout', [l, ...[
    [-664, -312], [-672, -310], [-684, -308], [-687, -310], [-684, -310], [-678, -314], [-672, -320],
    [-672, -326], [-676, -338], [-672, -350], [-671, -352], [-664, -373], [-668, -379],
  ].map(([x, z]) => point(x, z)), lookout], 2, 'trail', .35, 'trail-lookout');
  if (!approach || !trail || !lookout) {
    layout.promenadeReason = 'land-route-blocked';
    return layout;
  }
  const deck = buildPromenade([j, k, l], [null, 5.35, null], ground, highWater, blocked, gate, waterGround);
  if (!deck.plan) {
    layout.promenadeReason = deck.reason;
    return layout;
  }
  layout.promenade = deck.plan;
  layout.promenadeReason = null;
  zones.lookout = lookout;
  const points = deck.plan.sections.map(s => s.center);
  layout.routes.push(approach, {
    id: 'promenade', from: 'junction', to: 'trailStart', surface: 'deck', points,
    width: deck.plan.width, length: points.slice(1).reduce((s, p, i) => s + segmentLength(points[i], p), 0),
    maxGrade: deck.plan.maxGrade,
  }, trail);
  return layout;
}
