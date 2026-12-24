import type { AskRoute, RouteProfile } from '../journal/record-box';

/**
 * One selected route profile for the note, photograph request and journal copy.
 * The dry lookout alternative is kept in storage for old requests. It is not
 * selected for new play until its end-to-end boarding round trip is approved.
 */
export interface VillageRoute {
  readonly profile: RouteProfile;
  readonly photo: AskRoute;
  readonly firstPaper: 'studio' | 'lookout';
}
export const ACTIVE_VILLAGE_ROUTE: VillageRoute = Object.freeze({
  profile: 'buoy',
  photo: 'buoy-keunpulan',
  firstPaper: 'studio',
});

/** Old observation records remain readable. An unrestricted geodata
 * viewpoint must never become a new village walking objective merely
 * because it shares the original lookout identifier. */
export function villageRouteViewpoints<T extends {id:string}>(points:readonly T[],route:RouteProfile):T[] {
  return points.filter(p=>p.id!=='soijak-lookout'||route==='lookout'&&ACTIVE_VILLAGE_ROUTE.profile==='lookout');
}
