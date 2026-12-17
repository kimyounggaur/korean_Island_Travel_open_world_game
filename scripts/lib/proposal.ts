/**
 * 공식 대표점이 없는 섬의 '해도 자리 제안'(설계 05의 B-2, 개발 계획 07의 R-3).
 * 윤곽 파일(권역의 실제 크기 m 틀)의 섬에서 '해안에서 가장 먼 안쪽 점'을 찾아, '인천 전체' 해도의 틀(게임 m)로 옮긴다.
 * AI가 제안하는 자리이고 사람이 해도 화면에서 확인한다(공식 대표점이 아니다: 해도 자리 파일에 p: true로 표시한다).
 * 같은 윤곽이면 언제나 같은 자리가 나온다. 윤곽을 다듬으면 제안 자리도 따라 바뀐다(geo:chart를 다시 돌릴 때).
 */
import type { Vec2 } from '../../src/world/outline';
import { signedDistance } from '../../src/world/terrain-gen';
import { toChartPoint, unproject, type LatLon, type Plane } from './chart';

export interface Innermost {
  x: number;
  z: number;
  /** 그 점에서 해안까지의 거리(m) */
  d: number;
}

/**
 * 다각형 안에서 해안(둘레)까지 가장 먼 점. 먼저 64×64 격자로 훑어 가장 좋은 칸을 고르고,
 * 둘레 여덟 방향으로 걸음을 줄여 가며(절반씩) precision(m) 아래까지 좁힌다.
 * 안쪽이 하나도 없으면(점이 3개보다 적거나 넓이가 0) null.
 */
export function innermostPoint(poly: readonly Vec2[], precision = 2): Innermost | null {
  if (poly.length < 3) return null;
  const ring = poly as Vec2[];
  const xs = poly.map((p) => p[0]);
  const zs = poly.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  const span = Math.max(x1 - x0, z1 - z0);
  if (!(span > 0)) return null;
  const grid = 64;
  let step = span / grid;
  let best: Innermost | null = null;
  for (let j = 0; j <= grid; j++) {
    for (let i = 0; i <= grid; i++) {
      const x = x0 + i * step;
      const z = z0 + j * step;
      const d = signedDistance(ring, x, z);
      if (d > 0 && (best === null || d > best.d)) best = { x, z, d };
    }
  }
  if (best === null) return null;
  let cur: Innermost = best;
  while (step > precision) {
    let moved = false;
    for (let k = 0; k < 8; k++) {
      const a = (Math.PI / 4) * k;
      const x = cur.x + Math.cos(a) * step;
      const z = cur.z + Math.sin(a) * step;
      const d = signedDistance(ring, x, z);
      if (d > cur.d) {
        cur = { x, z, d };
        moved = true;
      }
    }
    if (!moved) step /= 2;
  }
  return cur;
}

/**
 * 권역 틀의 자리(local, 실제 m)를 '인천 전체' 해도 틀의 점으로 옮긴다.
 * regionOrigin은 그 권역의 원점, chartOrigin은 해도의 원점(지금은 대이작도 권역 원점), scale은 실제 m → 게임 m.
 * 위도·경도는 이 함수 안에서만 거친다(값을 돌려주지 않는다).
 */
export function proposeChartPoint(id: string, local: Plane, regionOrigin: LatLon, chartOrigin: LatLon, scale: number): { id: string; x: number; z: number } {
  return toChartPoint(id, unproject(local, regionOrigin), chartOrigin, scale);
}
