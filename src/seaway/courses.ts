import type { PierSite, XZ } from '../world/pier-plan';

export type CourseId = 'bar' | 'compass' | 'ink' | 'fog';
export type SpatialStopId = 'bar' | 'buoy' | 'ijak-pier' | 'plaza' | 'soijak-pier' | 'lookout';
export type ActivityId = 'ink-record' | 'pot-confirm' | 'cabin-open';
export type StopId = SpatialStopId | ActivityId;
export type StopKind = 'bar' | 'boat' | 'berth' | 'walk' | 'activity';
export type MapTarget = { kind: 'bar' | 'spot' | 'pier'; id: string };

export interface SpatialStop extends XZ {
  id: SpatialStopId;
  kind: Exclude<StopKind, 'activity'>;
  radius?: number;
  crest?: number;
  pierId?: string;
  photo: boolean;
  map: MapTarget;
}

/** Activities are real completed interactions, not spatial destinations.
 * Existing chart points guide the player but proximity cannot complete them. */
export interface ActivityStop {
  id: ActivityId;
  kind: 'activity';
  photo: false;
  map: MapTarget | null;
}

export type Stop = SpatialStop | ActivityStop;
export const isSpatialStop = (stop: Stop): stop is SpatialStop => stop.kind !== 'activity';

export interface Course {
  id: CourseId;
  region: 'ijak' | 'deokjeok';
  host: 'haneul' | 'doyun' | null;
  rule: 'slow' | 'compass' | 'ink' | 'fog';
  /** An empty ink course is intentionally a card-only, different-sea entry. */
  stops: Stop[];
}

export interface CoursePlaces {
  /** Ijak is the default for older callers. */
  regionId?: string | null;
  bar?: (XZ & { id: string; crest: number }) | null;
  buoy?: XZ | null;
  plaza?: XZ | null;
  lookout?: XZ | null;
  piers: readonly PierSite[];
  seamarkAvailable: boolean;
  inkAvailable?: boolean;
  /** Fog is an optional fourth route, enabled only with the live M-3 guide. */
  fogAvailable?: boolean;
  /** True only on the enabled Deokjeok build with all three activities available. */
  inkActive?: boolean;
}
const valid = (p: XZ | null | undefined): p is XZ => !!p && Number.isFinite(p.x) && Number.isFinite(p.z);
const usable = (p: PierSite | undefined): p is PierSite => !!p && valid(p.root) && p.berths.some(b => b.enabled);

/** Resolve each stop from the running game's verified places (never estimated coordinates). */
export function resolveCourses(p: CoursePlaces): Course[] {
  if (p.regionId === 'deokjeok') return p.inkActive ? [{
    id: 'ink', region: 'deokjeok', host: null, rule: 'ink', stops: [
      { id: 'ink-record', kind: 'activity', photo: false, map: { kind: 'spot', id: 'dj-a' } },
      { id: 'pot-confirm', kind: 'activity', photo: false, map: { kind: 'spot', id: 'dj-w' } },
      { id: 'cabin-open', kind: 'activity', photo: false, map: null },
    ],
  }] : [];
  if (p.regionId !== undefined && p.regionId !== 'ijak') return [];
  const ijak = p.piers.find(site => site.id === 'ijak-pier');
  const soijak = p.piers.find(site => site.id === 'soijak-pier');
  const bar: Stop | null = p.bar && valid(p.bar) && Number.isFinite(p.bar.crest) && p.bar.id
    ? { id: 'bar', kind: 'bar', x: p.bar.x, z: p.bar.z, radius: 350, crest: p.bar.crest, photo: true, map: { kind: 'bar', id: p.bar.id } } : null;
  const buoy: Stop | null = valid(p.buoy)
    ? { id: 'buoy', kind: 'boat', x: p.buoy.x, z: p.buoy.z, radius: 14, photo: true, map: { kind: 'spot', id: 'buoy-keunpulan' } } : null;
  const berth = (site: PierSite | undefined, id: 'ijak-pier' | 'soijak-pier', photo: boolean): Stop | null =>
    usable(site) ? { id, kind: 'berth', x: site.root.x, z: site.root.z, pierId: id, photo, map: { kind: 'pier', id } } : null;
  const ijakPier = berth(ijak, 'ijak-pier', false);
  const soijakPier = berth(soijak, 'soijak-pier', true);
  const plaza: Stop | null = valid(p.plaza) && usable(ijak)
    ? { id: 'plaza', kind: 'walk', x: p.plaza.x, z: p.plaza.z, radius: 4, photo: true, map: { kind: 'pier', id: 'ijak-pier' } } : null;
  const lookout: Stop | null = valid(p.lookout)
    ? { id: 'lookout', kind: 'walk', x: p.lookout.x, z: p.lookout.z, radius: 12, photo: true, map: { kind: 'spot', id: 'soijak-lookout' } } : null;
  const stops = (xs: (Stop | null)[]): Stop[] => xs.filter((s): s is Stop => s !== null);
  const courses: Course[] = [];
  const barStops = stops([bar, buoy, ijakPier, plaza]);
  if (barStops.length >= 2) courses.push({ id: 'bar', region: 'ijak', host: 'haneul', rule: 'slow', stops: barStops });
  const compassStops = stops([ijakPier, plaza, soijakPier, lookout]);
  if (p.seamarkAvailable && compassStops.length >= 2)
    courses.push({ id: 'compass', region: 'ijak', host: 'doyun', rule: 'compass', stops: compassStops });
  if (p.inkAvailable !== false) courses.push({ id: 'ink', region: 'deokjeok', host: null, rule: 'ink', stops: [] });
  // Use both existing, verified game landmarks; never fabricate a route or allow a one-stop exercise.
  if (p.fogAvailable && p.seamarkAvailable && buoy && ijakPier) {
    courses.push({ id: 'fog', region: 'ijak', host: 'doyun', rule: 'fog', stops: [{ ...buoy, photo: false }, ijakPier] });
  }
  return courses;
}
