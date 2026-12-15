/**
 * 관측 지점의 사진기 자리와 방향. 늘 같은 자리·같은 방향이라야 썰물 사진과 밀물 사진을 겹쳐 비교할 수 있다.
 * 높이만 그때 물 높이를 따라간다(물 위 2.4 m).
 */
export type MarkerType = 'buoy' | 'post';

export interface ObsViewpoint {
  x: number;
  z: number;
  lookX: number;
  lookZ: number;
}

export interface ObsPose {
  px: number;
  py: number;
  pz: number;
  lx: number;
  ly: number;
  lz: number;
}

/** 지점에서 바라볼 쪽으로 이만큼 앞(m)에 사진기를 둔다. 표시(부표, 말뚝)가 사진에 안 걸리게 뒤에 남는다. */
export const AHEAD = 3.5;
export const EYE = 2.4;
export const TARGET_UP = 4;

export function obsPose(vp: ObsViewpoint, type: MarkerType, level: number, groundY: number): ObsPose {
  const dx = vp.lookX - vp.x;
  const dz = vp.lookZ - vp.z;
  const n = Math.hypot(dx, dz) || 1;
  const px = vp.x + (dx / n) * AHEAD;
  const pz = vp.z + (dz / n) * AHEAD;
  const base = type === 'buoy' ? level : Math.max(groundY, level);
  return { px, py: base + EYE, pz, lx: vp.lookX, ly: level + TARGET_UP, lz: vp.lookZ };
}
