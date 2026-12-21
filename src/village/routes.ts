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
export const ACTIVE_VILLAGE_ROUTE: VillageRoute = {
  profile: 'buoy',
  photo: 'buoy-keunpulan',
  firstPaper: 'studio',
};
