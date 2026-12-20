import { IJAK_CORE_T } from '../ui/texts';
import type { IjakPoint, IjakLayout } from './layout';

export type ResidentId = 'yeonok' | 'doyun' | 'haneul' | 'chorong' | 'sol';
export type ResidentActivity = 'idle' | 'walk' | 'work' | 'greet';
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
