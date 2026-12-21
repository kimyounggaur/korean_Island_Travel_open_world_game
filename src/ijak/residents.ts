import { IJAK_CORE_T, TIDE_RESIDENT_T } from '../ui/texts';
import type { TidePhase } from '../tide/reading';
import type { XZ } from '../world/pier-plan';
import { islandWeather } from './ambience';
import type { IjakPoint, IjakLayout, IjakZoneId } from './layout';
import type { LoopSpots } from './spots';

export type ResidentId = 'yeonok' | 'doyun' | 'haneul' | 'chorong' | 'sol';
export type ResidentActivity = 'idle' | 'walk' | 'work' | 'greet' | 'rope' | 'binoculars' | 'point' | 'crouch';
export interface ResidentLook {
  readonly id: ResidentId;
  readonly name: string;
  readonly coat: number;
  readonly trim: number;
  readonly skin: number;
  readonly size: number;
}

export const RESIDENTS: readonly ResidentLook[] = [
  { id: 'yeonok', name: IJAK_CORE_T.yeonok, coat: 0x4384ac, trim: 0xedd7a1, skin: 0xf4cfb4, size: 0.92 },
  { id: 'doyun', name: IJAK_CORE_T.doyun, coat: 0x9d6744, trim: 0x425d70, skin: 0xcd9971, size: 1.08 },
  { id: 'haneul', name: IJAK_CORE_T.haneul, coat: 0x789b78, trim: 0xd7c899, skin: 0xeec5a2, size: 1 },
  { id: 'chorong', name: IJAK_CORE_T.chorong, coat: 0xea7b42, trim: 0x357c8e, skin: 0xf4d5bf, size: 0.73 },
  { id: 'sol', name: IJAK_CORE_T.soli, coat: 0xa59b91, trim: 0x55504e, skin: 0xf5e4d2, size: 1 },
];

type Zone = NonNullable<IjakLayout['zones'][keyof IjakLayout['zones']]>;
type HourBlock = 0 | 1 | 2;
export function hourBlock(hour: number): HourBlock {
  const h = (hour % 24 + 24) % 24;
  return h >= 7 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : 2;
}

export interface ResidentPose extends IjakPoint {
  yaw: number;
  activity: ResidentActivity;
  visible: boolean;
}

/** 머무름은 검증된 마당/산책 시설의 주변자리에서 한다. 주민이 귀환길을 가로막지 않는다. */
export function residentPose(
  layout: IjakLayout, id: ResidentId, hour: number,
  t: number, calm: boolean, ground: (x: number, z: number) => number,
  greeting = false,
): ResidentPose | null {
  const block = hourBlock(hour);
  const h = (hour % 24 + 24) % 24;
  let zone: Zone | undefined;
  let angle = 0;
  let activity: ResidentActivity = 'idle';
  const plaza = layout.zones.plaza;
  if (!plaza) return null;
  switch (id) {
    case 'yeonok': zone = plaza; angle = 1.1 + block * 0.38; activity = greeting ? 'greet' : block === 0 ? 'work' : 'idle'; break;
    case 'doyun': zone = block === 2 ? layout.zones.village ?? plaza : plaza; angle = -0.95; activity = 'work'; break;
    case 'haneul': zone = block === 0 ? layout.zones.forest : block === 1 ? layout.zones.lookout : layout.zones.village; angle = 2.7; activity = 'work'; break;
    case 'chorong': zone = block === 0 ? layout.zones.village : block === 1 ? layout.zones.music : layout.zones.village; angle = -1.75; activity = block === 1 ? 'work' : 'walk'; break;
    case 'sol': zone = block === 1 ? layout.zones.forest : plaza; angle = -2.5 + 0.8 * block; activity = block === 0 ? 'walk' : 'idle'; break;
  }
  if (!zone) { zone = plaza; angle += 0.6; }
  // 같은 구역의 가장 가까운 검증 지점에서 작은 움직임만 적용한다.
  const r = Math.min(2.8, Math.max(0.1, zone.radius * 0.5));
  let x = zone.x + Math.sin(angle) * r;
  let z = zone.z + Math.cos(angle) * r;
  const initialY = ground(x,z);
  if (!Number.isFinite(initialY) || Math.abs(zone.y - initialY) > 0.4) { x = zone.x; z = zone.z; }
  if (!calm && activity === 'walk') {
    const dx = 0.32 * Math.sin(t * 1.2);
    const dz = 0.25 * Math.cos(t * 1.2);
    const next = ground(x + dx, z + dz);
    if (Math.abs(next - ground(x,z)) < 0.15) { x += dx; z += dz; }
  }
  return { x, z, y: ground(x, z), yaw: Math.atan2(zone.x-x, zone.z-z),
    activity, visible: id === 'yeonok' || id === 'sol' || (h >= 4 && h < 20) };
}

export type Speaker = Exclude<ResidentId, 'sol'>;
export type ResidentLineId = `${Speaker}-${TidePhase | 'extra'}`;
export function isResidentLineId(value: unknown): value is ResidentLineId {
  return typeof value === 'string' && /^(yeonok|doyun|haneul|chorong)-(low|high|ebb|flood|extra)$/.test(value);
}

type Station = keyof LoopSpots['residents'] | 'forest' | HourBlock;
export interface PlacedResident extends ResidentPose { station: Station }
export type Placements = Partial<Record<ResidentId, PlacedResident>>;
type Ground = (x: number, z: number) => number;
type ResidentSpots = LoopSpots['residents'];

/** Choose a dry verified tide spot, falling back to the existing hour schedule. */
export function residentTarget(
  layout: IjakLayout, spots: ResidentSpots, ground: Ground,
  id: ResidentId, hour: number, phase: TidePhase, elapsed: number, calm: boolean,
): PlacedResident | null {
  const base = residentPose(layout, id, hour, elapsed, calm, ground);
  if (!base) return null;
  const at = (station: keyof ResidentSpots, zoneId: IjakZoneId, activity: ResidentActivity, yaw: number): PlacedResident | null => {
    const spot = spots[station], zone = layout.zones[zoneId];
    if (!zone || !spot?.valid || !(Math.abs(spot.y - zone.y) <= .4)) return null;
    const { x, y, z } = spot;
    return { x, y, z, yaw, activity, visible: base.visible, station };
  };
  let target: PlacedResident | null = null;
  if (id === 'doyun' && phase === 'flood') target = at('doyun', 'plaza', 'rope', Math.PI - .19);
  if (id === 'haneul' && phase === 'low') {
    target = at('haneul', 'largeBeach', 'binoculars', -Math.PI / 9)
      ?? at('haneulFallback', 'smallBeach', 'binoculars', -Math.PI / 9);
  }
  if (id === 'chorong' && (phase === 'low' || phase === 'ebb')) target = at('chorong', 'music', 'point', -Math.PI / 2);
  if (id === 'sol' && phase === 'high') target = at('sol', 'plaza', 'crouch', .6);
  const block = hourBlock(hour);
  return target ?? { ...base, station: id === 'haneul' && block === 0 && layout.zones.forest ? 'forest' : block };
}

function distant(a: XZ, b: XZ): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) > 45;
}

/** Re-evaluate the latest target on each step. Never enqueue superseded tide changes. */
export function placeResident(
  current: PlacedResident | undefined, target: PlacedResident, player: XZ, camera: XZ, force: boolean,
): PlacedResident {
  if (!current || force || current.station === target.station ||
    (distant(player, current) && distant(player, target) && distant(camera, current) && distant(camera, target))) return target;
  return { ...current, visible: target.visible };
}

export interface ResidentLine {
  speaker: Speaker;
  id: ResidentLineId | null;
  text: string;
}
export function residentLine(
  speaker: Speaker, phase: TidePhase, hour: number, time: number, placed: Placements,
  preferExtra: boolean, exposed: boolean, willExpose: boolean,
): ResidentLine {
  const pose = placed[speaker];
  const extra = preferExtra && (
    (speaker === 'yeonok' && islandWeather(hour, time) === 'mist') ||
    (speaker === 'doyun' && hour >= 17 && hour < 20) ||
    (speaker === 'haneul' && hour >= 7 && hour < 12 && pose?.station === 'forest') ||
    (speaker === 'chorong' && (pose?.activity === 'walk' || pose?.activity === 'idle'))
  );
  const key = extra ? 'extra' : phase;
  const text = TIDE_RESIDENT_T[speaker][key];
  const haneulAtBeach = placed.haneul?.visible && placed.haneul.station === 'haneul';
  const short = (speaker === 'yeonok' && key === 'low' && !haneulAtBeach) ||
    (speaker === 'yeonok' && key === 'ebb' && !exposed && !willExpose) ||
    (speaker === 'haneul' && key === 'ebb' && (exposed || !willExpose));
  if (short) return { speaker, id: null, text: text.slice(0, text.indexOf('.') + 1) };
  return { speaker, id: `${speaker}-${key}`, text };
}

/** Cooldowns are in real play seconds. A blocked entry never consumes a cooldown. */
export class ResidentSpeech {
  private readonly inside = new Set<Speaker>();
  private readonly next = new Map<Speaker, number>();
  private seconds = 0;
  private end = 0;
  active: ResidentLine | null = null;

  advance(dt: number, player: XZ, placed: Placements, blocked: boolean): Speaker | null {
    this.seconds += Math.max(0, dt);
    if (this.active && (blocked || !placed[this.active.speaker]?.visible || this.seconds + 1e-9 >= this.end)) this.active = null;
    let closest: Speaker | null = null, best = Infinity;
    for (const {id} of RESIDENTS) {
      if (id === 'sol') continue;
      const pose = placed[id];
      const dist = pose?.visible ? Math.hypot(player.x - pose.x, player.z - pose.z) : Infinity;
      if (dist > 6) { this.inside.delete(id); continue; }
      if (!this.inside.has(id) && !blocked && !this.active && this.seconds + 1e-9 >= (this.next.get(id) ?? 0)
        && (dist < best || (dist === best && closest && id < closest))) {
        closest = id;
        best = dist;
      }
      this.inside.add(id);
    }
    return closest;
  }

  shown(line: ResidentLine): void {
    this.active = line;
    this.end = this.seconds + 4;
    this.next.set(line.speaker, this.seconds + 60);
  }
}
