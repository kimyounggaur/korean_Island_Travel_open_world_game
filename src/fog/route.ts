/**
 * 안개 뱃길(DA-2·4·5). 기존 대이작도 항구, 관측 부표, 등대에서 계산한
 * 게임 속 연습 항해다. 조종·충돌·물때·하선에는 관여하지 않는다.
 * M-3의 규칙에 붙일 수 있는 순수한 상태/표시 계산. 화면 설정을 쓰거나
 * 저장하지 않고, 위치나 시각을 항해록에 저장하지 않는다.
 */
import { bearingTo, pierEnds, type Places } from '../world/places';

interface Point { x: number; z: number }
interface RouteSpot extends Point { id: string; type?: string }
interface RouteLight extends Point { of: string }
export interface FogRoutePlan {
  port: Readonly<Point>;
  buoy: Readonly<Point>;
  lamp: Readonly<Point>;
}

/** 전부 게임 m. 부표·등대 소리는 게임 속 장치이며 실제 신호 자료가 아니다. */
export const FOG_ROUTE = {
  departureRadius: 65,
  arrivalRadius: 30,
  buoyRadius: 14,
  audibleRadius: 400,
  mistFar: 250,
  denseFar: 120,
} as const;

export { FOG_T as FOG_ROUTE_T } from '../ui/texts';
import { FOG_T as FOG_ROUTE_T } from '../ui/texts';

const finite = (p: Point | null | undefined): p is Point =>
  !!p && Number.isFinite(p.x) && Number.isFinite(p.z);
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);
const at = (p: Point): Point => ({ x: p.x, z: p.z });

/** 게임 자료에서 세 장소를 확인할 수 있는 대이작도 권역에서만 만든다.
 * 좌표가 없거나 잘못된 판에서는 체험 자체를 열지 않는다. */
export function makeFogRoutePlan(
  regionId: string | null | undefined,
  places: Pick<Places, 'piers'> | null | undefined,
  spots: readonly RouteSpot[],
  lights: readonly RouteLight[],
): FogRoutePlan | null {
  if (regionId !== 'ijak' || !places) return null;
  const piers = places.piers.filter(p => p.id === 'ijak-pier');
  const buoys = spots.filter(p => p.id === 'buoy-keunpulan' && (!p.type || p.type === 'buoy'));
  const lamps = lights.filter(p => p.of === 'daeijak-bw');
  if (piers.length !== 1 || buoys.length !== 1 || lamps.length !== 1) return null;
  const p = piers[0], buoy = buoys[0], lamp = lamps[0];
  if (!finite(p) || !Number.isFinite(p.dirDeg) || !Number.isFinite(p.len) || p.len <= 0
      || !finite(buoy) || !finite(lamp)) return null;
  const { x1, z1 } = pierEnds(p);
  const port = { x: x1, z: z1 };
  if (!finite(port) || dist(port, buoy) <= FOG_ROUTE.departureRadius + FOG_ROUTE.buoyRadius
      || dist(port, lamp) > FOG_ROUTE.audibleRadius
      || dist(buoy, lamp) >= FOG_ROUTE.audibleRadius * 2) return null;
  return { port, buoy: at(buoy), lamp: at(lamp) };
}

export interface FogRouteSample extends Point {
  /** 배의 앞쪽 (sin h, cos h), 북쪽은 PI. */
  h: number;
  aboard: boolean;
}

export interface FogSignal {
  id: 'buoy' | 'lamp';
  /** 방위각(도, 북 0·동 90). 실제 숫자가 아니라 게임 계산값. */
  bearing: number;
  /** 배 앞을 0으로 한 상대각(라디안, 오른쪽 +, 왼쪽 −). */
  relative: number;
  /** 0~1: 가까울수록 진해짐. 표시 크기/농도만 정함. */
  strength: number;
  name: string;
}
export interface FogRouteReading {
  visibility: number | null;
  strength?: number;
  compass: boolean;
  next: string | null;
  signals: readonly FogSignal[];
}


/** M-3의 진행만 읽는다. 안개에는 별도 시작·완주·설정 저장 상태가 없다.
 * M-3가 빌린 나침반은 M-3이 돌려주고, 배에서 내려도 즉시 옅은 안개로 돌아간다. */
export interface FogRouteRun {
  readonly fogSegment: 'outbound' | 'return' | null;
}

/** 소리 표시와 시야 변화. 신호 둘 모두 게임 속 장치다.
 * 멀리 벗어난 사람의 자유 항해에는 짙은 안개를 얹지 않는다. */
export function readFogRoute(plan: FogRoutePlan | null, run: FogRouteRun, p: FogRouteSample): FogRouteReading {
  const empty = { visibility: null, compass: false, next: null, signals: [] } as const;
  if (!plan || !run.fogSegment || !p.aboard || !finite(p)) return empty;
  const next = run.fogSegment === 'outbound' ? FOG_ROUTE_T.buoy : FOG_ROUTE_T.departure;
  if (dist(plan.port, p) <= FOG_ROUTE.arrivalRadius) return { ...empty, next };
  const buoyDist = dist(plan.buoy, p), lampDist = dist(plan.lamp, p);
  if (Math.min(buoyDist, lampDist) > FOG_ROUTE.audibleRadius) return { ...empty, next };
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  // 부표 가까이 120 m, 먼 쪽 250 m. 값은 실제 바다 시정이 아니다.
  const t = clamp(buoyDist / FOG_ROUTE.audibleRadius);
  const visibility = FOG_ROUTE.denseFar + (FOG_ROUTE.mistFar - FOG_ROUTE.denseFar) * t;
  const signals: FogSignal[] = [];
  const add = (id: FogSignal['id'], target: Point, d: number, name: string) => {
    if (d > FOG_ROUTE.audibleRadius || !Number.isFinite(p.h)) return;
    const bearing = d > 1e-6 ? bearingTo(p.x, p.z, target.x, target.z) : (180 - p.h * 180 / Math.PI + 3600) % 360;
    const relative = bearing * Math.PI / 180 - (Math.PI - p.h);
    signals.push({ id, bearing, relative: Math.atan2(Math.sin(relative), Math.cos(relative)),
      strength: .15 + .85 * (1 - clamp(d / FOG_ROUTE.audibleRadius)), name });
  };
  add('buoy', plan.buoy, buoyDist, FOG_ROUTE_T.buoy);
  add('lamp', plan.lamp, lampDist, FOG_ROUTE_T.lamp);
  const nearPort=clamp((dist(plan.port,p)-FOG_ROUTE.arrivalRadius)/45);
  const nearSignal=clamp((FOG_ROUTE.audibleRadius-Math.min(buoyDist,lampDist))/55);
  const edge=Math.min(nearPort,nearSignal);
  return { visibility,strength:edge*edge*(3-2*edge),compass: true,next,signals };
}
