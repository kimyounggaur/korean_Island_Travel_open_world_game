import { PIER, pierPoint, type Berth, type HeightAt, type PierSite, type XZ } from '../world/pier-plan';
import { isDryPoint, segmentLength, type IjakLayout, type IjakPoint } from './layout';

type Seat = 'plaza' | 'largeBeach';
type BoardIsland = 'daeijak' | 'soijak' | 'seungbong';
type Station = 'doyun' | 'haneul' | 'haneulFallback' | 'chorong' | 'sol';
export type LoopSpot = IjakPoint & { valid: boolean };
export type BoardSpot = LoopSpot & { id: BoardIsland; yaw: number };
export interface LoopSpots {
  seats: Record<Seat, LoopSpot>;
  eyes: Record<Seat, LoopSpot>;
  boards: Record<BoardIsland, BoardSpot>;
  residents: Record<Station, LoopSpot>;
  distance: (seat: Seat, berth: Berth) => number | null;
}

// Game metres. Y denotes the surface below the camera, before adding eye height.
export const REST_EYES = {
  plaza: { x: -387.7, z: -241 },
  largeBeach: { x: -261.2, z: -118.6 },
} as const;

/** The specific ramp and paths surveyed for returning to the moored boat. */
export function seatWalk(layout: IjakLayout, site: PierSite, seat: Seat, berth: Berth): XZ[] | null {
  if (site.id !== 'ijak-pier' || !site.ramp?.inlandPath.length || berth.pierId !== site.id || !berth.enabled) return null;
  const actual = site.berths.find(b => b.side === berth.side && b.enabled);
  if (!actual || !layout.zones[seat]) return null;
  const path = [actual.foot, pierPoint(site, site.len - PIER.BERTH_BACK, 0), site.root,
    ...site.ramp.inlandPath.map(p => pierPoint(site, p.s, p.t))];
  function append(id: string, reverse = false) {
    const points = layout.routes.find(r => r.id === id)?.points;
    if (!points || points.length < 2) return false;
    const next = reverse ? [...points].reverse() : points;
    if (segmentLength(path.at(-1)!, next[0]) > .001) return false;
    path.push(...next.slice(1));
    return true;
  }
  if (!append('ramp-plaza')) return null;
  if (seat === 'largeBeach' && (!append('plaza-village') || !append('largeBeach-village', true))) return null;
  return segmentLength(path.at(-1)!, layout.zones[seat]!) < .001 ? path : null;
}

/** A board stands on two 1.24 m-spaced posts. Check the local slope as well as the 1 m baseline. */
function boardGround(p: XZ, yaw: number, ground: HeightAt, dry: (p: XZ) => boolean): boolean {
  return [-.62, 0, .62].every(t => {
    const rear = t === 0 ? 0 : -.095;
    const x = p.x + Math.cos(yaw) * t + Math.sin(yaw) * rear;
    const z = p.z - Math.sin(yaw) * t + Math.cos(yaw) * rear;
    return dry({ x, z }) && [.5, .25, .05].every(d => Math.hypot(
      ground(x + d, z) - ground(x - d, z), ground(x, z + d) - ground(x, z - d),
    ) <= 2 * d * .22);
  });
}

/** Static, dry-only placements. Observation points and tidal flats keep their own water rules. */
export function buildLoopSpots(
  layout: IjakLayout, sites: readonly PierSite[], ground: HeightAt, high: number,
  blocked: (x: number, z: number) => boolean, waterGround: HeightAt,
): LoopSpots {
  const dry = (p: XZ) => isDryPoint(p.x, p.z, ground, high, blocked, waterGround);
  function place(key: string, p: XZ | undefined, condition?: (p: IjakPoint) => boolean): LoopSpot {
    const point = p && Number.isFinite(p.x) && Number.isFinite(p.z)
      ? { x: p.x, z: p.z, y: ground(p.x, p.z) } : null;
    const reason = !point ? 'missing anchor' : !dry(point) ? 'unsafe ground' :
      condition && !condition(point) ? 'invalid support or sight point' : null;
    if (reason && import.meta.env?.DEV) console.warn('[ijak:spots]', key, reason);
    return { ...(point ?? { x: 0, z: 0, y: 0 }), valid: !reason };
  }
  const { plaza, music, largeBeach, smallBeach } = layout.zones;
  const offset = (p: XZ | undefined, dx: number, dz: number) => p && { x: p.x + dx, z: p.z + dz };
  const eyes = {
    plaza: place('eye-plaza', offset(REST_EYES.plaza, plaza.x + 390, plaza.z + 236)),
    largeBeach: place('eye-large', largeBeach && offset(REST_EYES.largeBeach, largeBeach.x + 260, largeBeach.z + 122)),
  };
  const seats = {
    plaza: place('seat-plaza', plaza, () => eyes.plaza.valid),
    largeBeach: place('seat-large', largeBeach, () => eyes.largeBeach.valid),
  };
  function resident(key: string, zone: IjakPoint | undefined, x: number, z: number) {
    return place(key, offset(zone, x, z), p => !!zone && Math.abs(p.y - zone.y) <= .4);
  }
  const residents = {
    doyun: resident('doyun-flood', plaza, 1, -2.4),
    haneul: resident('haneul-low', largeBeach, -1.6, 1.5),
    haneulFallback: resident('haneul-fallback', smallBeach, .5, 1.8),
    chorong: resident('chorong-west', music, -2.1, -1.6),
    sol: resident('sol-high', plaza, -2.7, 2.7),
  };
  const pier = (id: string) => sites.find(s => s.id === id && s.ramp && s.berths.some(b => b.enabled));
  const dae = pier('ijak-pier');
  function board(id: BoardIsland, p: XZ | undefined, yaw: number): BoardSpot {
    return { id, yaw, ...place(id, p, q => boardGround(q, yaw, ground, dry)) };
  }
  const boards = {
    daeijak: board('daeijak', dae && offset(plaza, 4, -1.5), Math.atan2(-4, 1.5)),
    soijak: board('soijak', offset(pier('soijak-pier')?.root, -8.85, 8.85), .67),
    seungbong: board('seungbong', offset(pier('seungbong-pier')?.root, 9.85, 6.55), Math.atan2(2.36, -2.11)),
  };

  function distance(seat: Seat, berth: Berth): number | null {
    if (!dae || !seats[seat].valid) return null;
    const points = seatWalk(layout, dae, seat, berth);
    if (!points) return null;
    const metres = points.slice(1).reduce((sum, p, i) => sum + segmentLength(points[i], p), 0);
    return Number.isFinite(metres) ? metres : null;
  }
  return { eyes, seats, boards, residents, distance };
}
