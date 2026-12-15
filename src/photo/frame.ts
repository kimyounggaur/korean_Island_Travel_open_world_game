/**
 * 사진기 화면의 4:3 틀 자리와, 틀 안이 정확히 사진 한 장 시야(세로 50°)가 되도록 하는 화면 카메라 시야각.
 */
import { PHOTO } from './kind';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function frameRect(W: number, H: number): Rect {
  const h = Math.min(H * 0.62, (W * 0.92 * 3) / 4);
  const w = (h * 4) / 3;
  return { w, h, x: (W - w) / 2, y: (H - h) / 2 - (H < 500 ? 0 : H * 0.02) };
}

/** 화면 높이 H에서 틀 높이가 frameH일 때, 틀 안이 세로 시야각 50°가 되는 화면 카메라의 세로 시야각(도) */
export function fovForFrame(H: number, frameH: number): number {
  const half = (PHOTO.fov / 2) * (Math.PI / 180);
  return ((2 * Math.atan(Math.tan(half) * (H / frameH))) * 180) / Math.PI;
}
