/** 물 밑 읽기 계산. 좌표와 높이는 실제 해도가 아닌 게임 속 바다 모형의 값이다. */
import { nextCrossing, type TideModel } from '../tide/model';
import { UNDERSEA_T as T } from '../ui/texts';

export interface UnderseaFeatures { depth: boolean; look: boolean; pair: boolean }
export function underseaFeatures(env: Record<string, unknown>, search: string, regionId: string): UnderseaFeatures {
  const allowPreview = env.PROD !== true || env.VITE_ALLOW_PREVIEW === '1';
  const values = allowPreview ? new URLSearchParams(search).getAll('preview') : [];
  const preview = values.length === 1 ? values[0] : '';
  const local = regionId === 'ijak';
  const depth = local && (env.VITE_UNDERSEA_DEPTH === '1' || preview === 'depth' || preview === 'undersea-all');
  const look = local && (env.VITE_UNDERSEA_LOOK === '1' || preview === 'undersea' || preview === 'undersea-all');
  return { depth, look, pair: depth && look && (env.VITE_UNDERSEA_PAIR === '1' || preview === 'twotides' || preview === 'undersea-all') };
}

export const UNDERSEA = { measureSpeed: .6, lookSpeed: 2.2, minWater: -4.03, bottomSand: -3.9, maxVisibleDepth: 8,
  draft: .7, measureMs: 1400, markLimit: 20, mergeRange: 6, pairZone: {x: -425, z: 350, range: 420}, pairMinBottom: -3.7 } as const;
export interface DepthSample {
  x: number; z: number; heading: number; bottom: number; water: number;
  clock: string; exposure?: string;
}
export type UnderseaAction = 'depth' | 'look';
export interface UnderseaState {
  regionId: string; boating: boolean; explorer: boolean; blocked: boolean;
  speed: number; night: boolean; bottom: number; water: number;
}
export const MODEL_NOTE = T.disclaimer;
export function underseaReason(s: UnderseaState, action: UnderseaAction): string | null {
  if (s.regionId !== 'ijak') return T.regionOnly;
  if (!s.boating) return T.boatOnly;
  if (!s.explorer) return T.explorerOnly;
  if (s.blocked || !Number.isFinite(s.bottom) || !Number.isFinite(s.water) || !Number.isFinite(s.speed)) return T.blocked;
  if (s.water <= s.bottom) return T.uncovered;
  if (Math.abs(s.speed) >= (action === 'depth' ? UNDERSEA.measureSpeed : UNDERSEA.lookSpeed)) return action === 'depth' ? T.measureSpeed : T.lookSpeed;
  if (action === 'look' && s.night) return T.night;
  return null;
}
export function bottomType(bottom: number): typeof T.sand | typeof T.mud { return bottom >= UNDERSEA.bottomSand ? T.sand : T.mud; }
export function depthNumber(bottom: number, water: number): number { return Math.max(0, water - bottom); }
export function depthText(bottom: number, water: number): string { return depthNumber(bottom, water).toFixed(1); }
export function currentDepthText(bottom: number, water: number): string {
  return water <= bottom ? T.currentExposed(Math.max(0, bottom-water).toFixed(1)) : T.currentDepth(depthText(bottom,water));
}
export function markDepthText(bottom: number, water: number): string { return bottom >= water ? T.markDry : depthText(bottom, water); }
export function lowTideText(bottom: number): string {
  if (bottom >= -3.93) return T.lowestExposed((bottom-UNDERSEA.minWater).toFixed(1));
  if (bottom >= -4.73) return T.lowestShallow;
  return T.lowestWater((UNDERSEA.minWater-bottom).toFixed(1));
}
/** 앞으로 13 게임 시간 이내에 실제 물 모형이 바닥보다 내려갈 때만 표시한다. */
export function exposureAt(model: TideModel, t: number, bottom: number): number | null {
  if (!Number.isFinite(bottom) || !Number.isFinite(t)) return null;
  const at = nextCrossing(model, t, bottom, false, { maxHours: 13 });
  return at !== null && at > t && at <= t+13+1e-8 ? at : null;
}
export function depthSample(sample: DepthSample, model?: TideModel, t?: number, formatClock?: (t: number)=>string): DepthSample {
  const exposure = model && t !== undefined && formatClock ? exposureAt(model,t,sample.bottom) : null;
  return {...sample, ...(exposure !== null && formatClock ? {exposure:formatClock(exposure)} : {})};
}
export function isPuldeungPair(mark: {x:number;z:number;bottom:number}): boolean {
  const p = UNDERSEA.pairZone;
  return Number.isFinite(mark.x) && Number.isFinite(mark.z) && mark.bottom >= UNDERSEA.pairMinBottom &&
    Math.hypot(mark.x-p.x,mark.z-p.z) <= p.range;
}
