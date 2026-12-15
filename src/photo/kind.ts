/**
 * 관측 사진: 어느 때(썰물·밀물·중간)의 사진인지, 관측 지점 가까이에 있는지. 화면을 모르는 순수 계산.
 */
import { PHOTO_T } from '../ui/texts';
export type PhotoKind = 'low' | 'high' | 'mid';

export const PHOTO = {
  /** 관측 지점에서 이 거리(게임 m) 안에서 사진 단추가 '관측 사진'이 된다 */
  range: 14,
  /** 썰물 칸: 풀등 꼭대기(모래톱 꼭대기)보다 이만큼 낮은 물 높이 이하 */
  lowBelowCrest: 0.4,
  /** 밀물 칸: 이 물 높이 이상 */
  highLevel: 1.5,
  /** 사진 크기와 세로 시야각 */
  width: 960,
  height: 720,
  fov: 50,
} as const;

export interface Thresholds {
  low: number;
  high: number;
}

/** 지점 값(places.json의 lowLevel/highLevel)이 있으면 그것을, 없으면 기본값(꼭대기 −0.4 m / +1.5 m)을 쓴다 */
export function thresholds(vp: { lowLevel?: number; highLevel?: number }, crest: number): Thresholds {
  return { low: vp.lowLevel ?? crest - PHOTO.lowBelowCrest, high: vp.highLevel ?? PHOTO.highLevel };
}

export function photoKind(level: number, th: Thresholds): PhotoKind {
  return level <= th.low ? 'low' : level >= th.high ? 'high' : 'mid';
}

/** (x, z)에서 range 안에 있는 가장 가까운 지점. 없으면 null */
export function nearViewpoint<T extends { x: number; z: number }>(list: readonly T[], x: number, z: number, range: number = PHOTO.range): T | null {
  let best: T | null = null;
  let bd = range;
  for (const v of list) {
    const d = Math.hypot(v.x - x, v.z - z);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}

/** 같이 놓고 비교할 '다른 쪽' 사진의 칸: 썰물이면 밀물, 밀물이면 썰물, 중간이면 있는 쪽 */
export function ghostSlot<T>(kind: PhotoKind, pair: { low: T | null; high: T | null }): T | null {
  return kind === 'low' ? pair.high : kind === 'high' ? pair.low : pair.low ?? pair.high;
}

export const TEXT = {
  ...PHOTO_T,
  mid: (low: number, high: number): string => PHOTO_T.mid(fmtM(low), fmtM(high)),
} as const;

/** −2.4 m, +1.5 m 처럼(빼기는 '−' 글자) */
function fmtM(v: number): string {
  return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + ' m';
}
