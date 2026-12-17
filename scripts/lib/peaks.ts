/**
 * 봉우리 후보 찾기(설계 05의 A-2 4번, 개발 계획 07의 R-2).
 * 섬 안쪽 격자점(coast.ts의 ExtractedIsland.cells)에서 높이를 조금 뭉개(평활화) 지역 최고점을 찾고,
 * 서로 너무 가까운 것은 높은 쪽만 남긴다. 게임 높이는 실제 ÷ 3(기존 윤곽의 봉우리와 같은 규칙)이다.
 * radius·power는 '제안값'이다: 사람이 윤곽 편집기에서 보며 다듬는다.
 * 좌표는 m 격자(원점 중심, 동쪽 +x, 남쪽 +z)이고 위도·경도는 없다(AGENT_RULES 10).
 */
import type { Grid } from './terrain-grid';

export interface PeakOptions {
  /** 땅과 바다를 가르는 높이(m). coast의 level과 같게 준다 */
  level: number;
  /** 평활화 반지름(m). 기본 40 */
  smoothM?: number;
  /** 봉우리 사이 최소 거리(m). 기본 250 */
  minSeparation?: number;
  /** level보다 이만큼(m) 이상 높아야 봉우리로 본다. 기본 6 */
  minRise?: number;
  /**
   * 꼭대기가 둘레보다 이만큼(m) 이상 솟아야 봉우리로 본다. 기본 3.
   * 둘레 = 꼭대기에서 minSeparation의 절반 반지름 안에 든 섬 안쪽 점들의 평균 높이.
   * 평평한 땅(간척지, 논)에서 반올림 잡음 때문에 생기는 가짜 최고점을 거르려는 것이다.
   */
  minRelief?: number;
  /** 섬마다 남길 봉우리 수. 기본 6 */
  maxPeaks?: number;
  /** 게임 높이 = 실제 높이 ÷ 이 값. 기본 3 */
  heightDivisor?: number;
}

export interface PeakCandidate {
  x: number;
  z: number;
  /** 실제 높이(m) */
  elevation: number;
  /** 게임 높이(m) = elevation ÷ divisor */
  height: number;
  /** 제안 반지름(m) */
  radius: number;
  /** 제안 power */
  power: number;
}

const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

export function findPeaks(grid: Grid, cells: Int32Array, options: PeakOptions): PeakCandidate[] {
  const { n, size, step } = grid;
  const half = size / 2;
  const smoothM = options.smoothM ?? 40;
  const minSep = options.minSeparation ?? 250;
  const minRise = options.minRise ?? 6;
  const minRelief = options.minRelief ?? 3;
  const maxPeaks = options.maxPeaks ?? 6;
  const divisor = options.heightDivisor ?? 3;
  const level = options.level;
  if (cells.length === 0) return [];

  const inMask = new Uint8Array(n * n);
  for (const c of cells) inMask[c] = 1;

  // 평활화: 섬 안쪽 점끼리만 평균(합산표로 한 번에)
  const r = Math.max(1, Math.round(smoothM / step));
  const W = n + 1;
  const sumV = new Float64Array(W * W);
  const sumC = new Float64Array(W * W);
  for (let j = 0; j < n; j++) {
    let rv = 0;
    let rc = 0;
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const v = grid.z[k];
      if (inMask[k] && !Number.isNaN(v)) {
        rv += v;
        rc += 1;
      }
      sumV[(j + 1) * W + (i + 1)] = sumV[j * W + (i + 1)] + rv;
      sumC[(j + 1) * W + (i + 1)] = sumC[j * W + (i + 1)] + rc;
    }
  }
  const box = (a: Float64Array, i0: number, j0: number, i1: number, j1: number): number => a[(j1 + 1) * W + (i1 + 1)] - a[j0 * W + (i1 + 1)] - a[(j1 + 1) * W + i0] + a[j0 * W + i0];
  const smooth = new Float32Array(n * n).fill(-Infinity);
  for (const k of cells) {
    const i = k % n;
    const j = (k - i) / n;
    const i0 = Math.max(0, i - r);
    const i1 = Math.min(n - 1, i + r);
    const j0 = Math.max(0, j - r);
    const j1 = Math.min(n - 1, j + r);
    const cnt = box(sumC, i0, j0, i1, j1);
    if (cnt > 0) smooth[k] = box(sumV, i0, j0, i1, j1) / cnt;
  }

  // 지역 최고점(같은 값이 이어지면 번호가 가장 작은 칸 하나)
  const cand: { k: number; i: number; j: number; s: number }[] = [];
  for (const k of cells) {
    const s = smooth[k];
    if (s === -Infinity) continue;
    const i = k % n;
    const j = (k - i) / n;
    let top = true;
    for (const [di, dj] of DIRS) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
      const nk = nj * n + ni;
      const ns = smooth[nk];
      if (ns > s || (ns === s && nk < k)) {
        top = false;
        break;
      }
    }
    if (top) cand.push({ k, i, j, s });
  }
  cand.sort((a, b) => b.s - a.s || a.k - b.k);

  // 둘레 평균(꼭대기에서 minSeparation/2 반지름 안, 섬 안쪽 점만)을 구하는 도우미
  const reach = Math.max(1, Math.round(minSep / 2 / step));
  const surroundMean = (ci: number, cj: number): number => {
    let sum = 0;
    let cnt = 0;
    for (let dj = -reach; dj <= reach; dj++) {
      for (let di = -reach; di <= reach; di++) {
        if (di * di + dj * dj > reach * reach) continue;
        const i = ci + di;
        const j = cj + dj;
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const k = j * n + i;
        if (!inMask[k]) continue;
        const v = smooth[k];
        if (v === -Infinity) continue;
        sum += v;
        cnt++;
      }
    }
    return cnt > 0 ? sum / cnt : Infinity;
  };

  const out: PeakCandidate[] = [];
  for (const c of cand) {
    if (out.length >= maxPeaks) break;
    if (c.s < level + minRise) break; // 높은 순으로 정렬해 두었으므로 여기서부터는 모두 낮다
    if (c.s - surroundMean(c.i, c.j) < minRelief) continue;
    // 실제 최고점: 평활화 최고점 둘레(r칸) 안에서 가장 높은 원래 값
    let bi = c.i;
    let bj = c.j;
    let bv = grid.z[c.k];
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        const i = c.i + di;
        const j = c.j + dj;
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const k = j * n + i;
        if (!inMask[k]) continue;
        const v = grid.z[k];
        if (!Number.isNaN(v) && (Number.isNaN(bv) || v > bv)) {
          bv = v;
          bi = i;
          bj = j;
        }
      }
    }
    if (Number.isNaN(bv) || bv < level + minRise) continue;
    const x = -half + bi * step;
    const z = -half + bj * step;
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < minSep)) continue;

    // 제안 반지름: 여덟 방향으로 걸어서 (level과 봉우리 사이 40% 높이)로 내려가거나 섬 밖으로 나가는 거리의 평균 × 1.6
    const drop = level + 0.4 * (bv - level);
    let total = 0;
    for (const [di, dj] of DIRS) {
      const unit = Math.hypot(di, dj) * step;
      let d = 0;
      for (let s = 1; s <= Math.ceil(1500 / step); s++) {
        const i = bi + di * s;
        const j = bj + dj * s;
        if (i < 0 || j < 0 || i >= n || j >= n) break;
        const k = j * n + i;
        const v = grid.z[k];
        if (!inMask[k] || Number.isNaN(v) || v <= drop) break;
        d = s * unit;
      }
      total += d;
    }
    const radius = Math.min(900, Math.max(150, Math.round(((total / 8) * 1.6) / 10) * 10));
    out.push({ x, z, elevation: bv, height: Math.round((bv / divisor) * 10) / 10, radius, power: 1.2 });
  }
  return out;
}
