/**
 * 해안선 뽑기(설계 05의 A-2 3번, 개발 계획 07의 R-2): 높이 격자 → 섬 윤곽 후보.
 *
 *  1. traceRings   — 마칭 스퀘어로 '땅(높이 > level)'과 '바다'의 경계를 닫힌 고리로 따라간다.
 *                    땅이 항상 고리의 왼쪽(x 동쪽, z 북쪽을 위로 본 평면에서)이라서, 바깥 둘레는 넓이가 양수, 구멍(호수)은 음수다.
 *                    상자 둘레와 값 없는(NaN) 칸은 '바다'로 보되, 그 곁을 지나는 고리에는 clipped 표시를 단다(윤곽이 잘렸을 수 있다).
 *  2. simplifyRing — 비스바링감–와이엇(Visvalingam–Whyatt)으로 40~120점 안팎까지 줄인다. 줄인 결과가 스스로 겹치면 점을 늘려 다시 한다.
 *  3. extractIslands — 둘레·넓이·도형 중심·최고 높이를 재고, 작은 것을 걸러, 큰 순서대로 번호(c1, c2, …)를 붙인다.
 *
 * 좌표는 격자(Grid)와 같은 틀이다: 원점이 (0, 0), 동쪽이 +x, 남쪽이 +z, 길이는 실제 m. 이 파일에는 위도·경도가 없다(AGENT_RULES 10).
 */
import { TerrainError, type Grid } from './terrain-grid';

export type Pt = [number, number];

export interface Ring {
  /** 닫는 점은 되풀이하지 않는다. 길이 ≥ 3 */
  points: Pt[];
  /** 부호 있는 넓이(m²). 땅이 왼쪽이면 양수(바깥 둘레), 구멍이면 음수 */
  signedArea: number;
  /** 상자 가장자리나 값 없는 칸에 닿아서 윤곽이 잘렸을 수 있다 */
  clipped: boolean;
}

/* ───────────── 마칭 스퀘어 표 ─────────────
 * 칸의 네 꼭짓점: 0 a(왼위=북서) 1 b(오른위=북동) 2 c(오른아래=남동) 3 d(왼아래=남서)
 * 칸의 네 모서리: 0 T(위) 1 R(오른쪽) 2 B(아래) 3 L(왼쪽)
 * 경우 번호 = (a 땅 ? 1) | (b 땅 ? 2) | (c 땅 ? 4) | (d 땅 ? 8). 선분은 '땅이 왼쪽'이 되는 방향의 (시작 모서리, 끝 모서리).
 * 방향은 단위 정사각형의 모서리 가운데점으로 기하학적으로 정해서 표를 만든다(손으로 16칸을 베끼지 않으려고). */
const MID: Pt[] = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
  [0, 0.5],
];
const CORNER: Pt[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const EDGE_ENDS: [number, number][] = [
  [0, 1],
  [1, 2],
  [3, 2],
  [0, 3],
];
/** 꼭짓점을 끼고 있는 두 모서리 */
const ADJ: [number, number][] = [
  [0, 3],
  [0, 1],
  [1, 2],
  [2, 3],
];

function orient(e1: number, e2: number, ref: number, refIsLand: boolean): [number, number] {
  const p = MID[e1];
  const q = MID[e2];
  const c = CORNER[ref];
  const cross = (q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0]);
  return cross > 0 === refIsLand ? [e1, e2] : [e2, e1];
}

const SEGS: [number, number][][] = [];
/** 안장(대각선 두 꼭짓점만 땅) 경우: 칸 가운데가 땅이면 land, 바다이면 sea 쪽 선분 */
const SADDLE: Record<number, { land: [number, number][]; sea: [number, number][] }> = {};
for (let c = 0; c < 16; c++) {
  const isLand = (k: number): boolean => ((c >> k) & 1) === 1;
  const crossing = [0, 1, 2, 3].filter((e) => isLand(EDGE_ENDS[e][0]) !== isLand(EDGE_ENDS[e][1]));
  if (crossing.length === 2) {
    const ref = [0, 1, 2, 3].find(isLand) as number;
    SEGS[c] = [orient(crossing[0], crossing[1], ref, true)];
  } else if (crossing.length === 4) {
    const landCorners = [0, 1, 2, 3].filter(isLand);
    const seaCorners = [0, 1, 2, 3].filter((k) => !isLand(k));
    SEGS[c] = [];
    // 가운데가 땅: 땅이 가운데로 이어지니 바다 꼭짓점 둘을 각각 잘라 낸다. 가운데가 바다: 땅 꼭짓점 둘을 각각 잘라 낸다.
    SADDLE[c] = {
      land: seaCorners.map((k) => orient(ADJ[k][0], ADJ[k][1], k, false)),
      sea: landCorners.map((k) => orient(ADJ[k][0], ADJ[k][1], k, true)),
    };
  } else {
    SEGS[c] = [];
  }
}

const BIG = 1e6;

/** 땅(높이 > level)과 바다의 경계 고리를 모두 찾는다. 고리마다 점은 실제 m 좌표이고 닫는 점은 되풀이하지 않는다. */
export function traceRings(grid: Grid, level: number): Ring[] {
  const { n, size, step } = grid;
  const N = n + 2; // 둘레에 바다 한 줄씩을 덧대서 상자에 닿은 섬도 닫힌 고리가 되게 한다
  const half = size / 2;
  const S = new Float64Array(N * N).fill(-BIG);
  const U = new Uint8Array(N * N).fill(1); // 덧댄 줄과 NaN 칸은 '모르는 곳'
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = grid.z[j * n + i];
      if (!Number.isNaN(v)) {
        S[(j + 1) * N + (i + 1)] = v - level;
        U[(j + 1) * N + (i + 1)] = 0;
      }
    }
  }
  const VBASE = N * N;
  const next = new Map<number, number>();
  const clampedForCenter = (s: number): number => (s <= -BIG / 2 ? -1 : s);
  for (let pj = 0; pj < N - 1; pj++) {
    for (let pi = 0; pi < N - 1; pi++) {
      const sa = S[pj * N + pi];
      const sb = S[pj * N + pi + 1];
      const sc = S[(pj + 1) * N + pi + 1];
      const sd = S[(pj + 1) * N + pi];
      const c = (sa > 0 ? 1 : 0) | (sb > 0 ? 2 : 0) | (sc > 0 ? 4 : 0) | (sd > 0 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      let segs = SEGS[c];
      if (c === 5 || c === 10) {
        const center = (clampedForCenter(sa) + clampedForCenter(sb) + clampedForCenter(sc) + clampedForCenter(sd)) / 4;
        segs = center > 0 ? SADDLE[c].land : SADDLE[c].sea;
      }
      const id = (e: number): number => (e === 0 ? pj * N + pi : e === 2 ? (pj + 1) * N + pi : e === 3 ? VBASE + pj * N + pi : VBASE + pj * N + pi + 1);
      for (const [e1, e2] of segs) next.set(id(e1), id(e2));
    }
  }

  // 덧댄 줄 쪽 교차점은 가장자리 점에서 1e-4 m쯤 밖으로 밀려 나올 수 있어서 상자 안으로 잘라 둔다
  const clampBox = (v: number): number => Math.min(half, Math.max(-half, v));
  const nodeAt = (id: number): { x: number; z: number; unc: boolean } => {
    if (id < VBASE) {
      const pj = Math.floor(id / N);
      const pi = id - pj * N;
      const s0 = S[pj * N + pi];
      const s1 = S[pj * N + pi + 1];
      const t = s0 / (s0 - s1);
      return { x: clampBox(-half + (pi - 1 + t) * step), z: clampBox(-half + (pj - 1) * step), unc: U[pj * N + pi] === 1 || U[pj * N + pi + 1] === 1 };
    }
    const k = id - VBASE;
    const pj = Math.floor(k / N);
    const pi = k - pj * N;
    const s0 = S[pj * N + pi];
    const s1 = S[(pj + 1) * N + pi];
    const t = s0 / (s0 - s1);
    return { x: clampBox(-half + (pi - 1) * step), z: clampBox(-half + (pj - 1 + t) * step), unc: U[pj * N + pi] === 1 || U[(pj + 1) * N + pi] === 1 };
  };

  const rings: Ring[] = [];
  const visited = new Set<number>();
  for (const start of next.keys()) {
    if (visited.has(start)) continue;
    const pts: Pt[] = [];
    let clipped = false;
    let cur = start;
    for (;;) {
      visited.add(cur);
      const nd = nodeAt(cur);
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(nd.x - last[0], nd.z - last[1]) > 1e-9) pts.push([nd.x, nd.z]);
      if (nd.unc) clipped = true;
      const nx = next.get(cur);
      if (nx === undefined) throw new TerrainError('해안선이 닫히지 않았습니다(내부 오류: 격자 값이 이상합니다)');
      cur = nx;
      if (cur === start) break;
      if (visited.has(cur)) throw new TerrainError('해안선 고리가 서로 엮였습니다(내부 오류)');
    }
    while (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 1e-9) pts.pop();
    if (pts.length < 3) continue;
    rings.push({ points: pts, signedArea: ringArea(pts), clipped });
  }
  return rings;
}

/* ───────────── 기하 도우미 ───────────── */

/** 부호 있는 넓이(m²): 신발끈 공식. 땅이 왼쪽인 고리는 양수 */
export function ringArea(p: readonly Pt[]): number {
  let s = 0;
  for (let k = 0; k < p.length; k++) {
    const a = p[k];
    const b = p[(k + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export function ringPerimeter(p: readonly Pt[]): number {
  let s = 0;
  for (let k = 0; k < p.length; k++) {
    const a = p[k];
    const b = p[(k + 1) % p.length];
    s += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return s;
}

export function ringCentroid(p: readonly Pt[]): { x: number; z: number } {
  const A = ringArea(p);
  if (Math.abs(A) < 1e-9) {
    let sx = 0;
    let sz = 0;
    for (const q of p) {
      sx += q[0];
      sz += q[1];
    }
    return { x: sx / p.length, z: sz / p.length };
  }
  let cx = 0;
  let cz = 0;
  for (let k = 0; k < p.length; k++) {
    const a = p[k];
    const b = p[(k + 1) % p.length];
    const cr = a[0] * b[1] - b[0] * a[1];
    cx += (a[0] + b[0]) * cr;
    cz += (a[1] + b[1]) * cr;
  }
  return { x: cx / (6 * A), z: cz / (6 * A) };
}

export function ringBBox(p: readonly Pt[]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const q of p) {
    if (q[0] < minX) minX = q[0];
    if (q[0] > maxX) maxX = q[0];
    if (q[1] < minZ) minZ = q[1];
    if (q[1] > maxZ) maxZ = q[1];
  }
  return { minX, maxX, minZ, maxZ };
}

/** 점이 고리 안인가(짝-홀 규칙) */
export function pointInRing(x: number, z: number, p: readonly Pt[]): boolean {
  let inside = false;
  for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
    const [xa, za] = p[a];
    const [xb, zb] = p[b];
    if (za > z !== zb > z && x < ((xb - xa) * (z - za)) / (zb - za) + xa) inside = !inside;
  }
  return inside;
}

/** 점에서 고리 둘레까지의 가장 짧은 거리(m) */
export function distanceToRing(x: number, z: number, p: readonly Pt[]): number {
  let best = Infinity;
  for (let k = 0; k < p.length; k++) {
    const a = p[k];
    const b = p[(k + 1) % p.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len2 = dx * dx + dz * dz;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
    best = Math.min(best, Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz)));
  }
  return best;
}

function cross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
}

function onSegment(ax: number, az: number, bx: number, bz: number, px: number, pz: number): boolean {
  return Math.min(ax, bx) - 1e-9 <= px && px <= Math.max(ax, bx) + 1e-9 && Math.min(az, bz) - 1e-9 <= pz && pz <= Math.max(az, bz) + 1e-9;
}

function segmentsTouch(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c[0], c[1], d[0], d[1], a[0], a[1]);
  const d2 = cross(c[0], c[1], d[0], d[1], b[0], b[1]);
  const d3 = cross(a[0], a[1], b[0], b[1], c[0], c[1]);
  const d4 = cross(a[0], a[1], b[0], b[1], d[0], d[1]);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const eps = 1e-9;
  if (Math.abs(d1) <= eps && onSegment(c[0], c[1], d[0], d[1], a[0], a[1])) return true;
  if (Math.abs(d2) <= eps && onSegment(c[0], c[1], d[0], d[1], b[0], b[1])) return true;
  if (Math.abs(d3) <= eps && onSegment(a[0], a[1], b[0], b[1], c[0], c[1])) return true;
  if (Math.abs(d4) <= eps && onSegment(a[0], a[1], b[0], b[1], d[0], d[1])) return true;
  return false;
}

/** 이웃하지 않는 두 변이 서로 만나거나 겹치면 false(스스로 겹친 다각형). 점이 수백 개 이하일 때 쓴다(O(n²)). */
export function isSimplePolygon(p: readonly Pt[]): boolean {
  const n = p.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsTouch(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return false;
    }
  }
  return true;
}

/* ───────────── 단순화 ───────────── */

class MinHeap {
  private a: number[] = [];
  private i: number[] = [];
  private s: number[] = [];
  get size(): number {
    return this.a.length;
  }
  push(area: number, idx: number, stamp: number): void {
    let k = this.a.length;
    this.a.push(area);
    this.i.push(idx);
    this.s.push(stamp);
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (this.a[parent] <= this.a[k]) break;
      this.swap(k, parent);
      k = parent;
    }
  }
  pop(): { area: number; idx: number; stamp: number } | null {
    const n = this.a.length;
    if (n === 0) return null;
    const top = { area: this.a[0], idx: this.i[0], stamp: this.s[0] };
    this.swap(0, n - 1);
    this.a.pop();
    this.i.pop();
    this.s.pop();
    let k = 0;
    const m = this.a.length;
    for (;;) {
      const l = 2 * k + 1;
      const r = l + 1;
      let min = k;
      if (l < m && this.a[l] < this.a[min]) min = l;
      if (r < m && this.a[r] < this.a[min]) min = r;
      if (min === k) break;
      this.swap(k, min);
      k = min;
    }
    return top;
  }
  private swap(x: number, y: number): void {
    [this.a[x], this.a[y]] = [this.a[y], this.a[x]];
    [this.i[x], this.i[y]] = [this.i[y], this.i[x]];
    [this.s[x], this.s[y]] = [this.s[y], this.s[x]];
  }
}

/**
 * 비스바링감–와이엇 단순화: 이웃 두 점과 만드는 삼각형이 가장 작은 점부터 하나씩 지워서 target개(최소 3)가 남게 한다.
 * 닫힌 고리 전용이고, 남은 점은 원래 순서를 지킨다.
 */
export function simplifyRing(pts: readonly Pt[], target: number): Pt[] {
  const n = pts.length;
  const keep = Math.max(3, Math.floor(target));
  if (n <= keep) return pts.map((q) => [q[0], q[1]] as Pt);
  const prev = new Int32Array(n);
  const next = new Int32Array(n);
  const alive = new Uint8Array(n).fill(1);
  const stamp = new Int32Array(n);
  const area = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    prev[i] = (i + n - 1) % n;
    next[i] = (i + 1) % n;
  }
  const tri = (i: number): number => {
    const a = pts[prev[i]];
    const b = pts[i];
    const c = pts[next[i]];
    return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  };
  const heap = new MinHeap();
  for (let i = 0; i < n; i++) {
    area[i] = tri(i);
    heap.push(area[i], i, 0);
  }
  let count = n;
  let floor = 0;
  while (count > keep) {
    const top = heap.pop();
    if (!top) break;
    const i = top.idx;
    if (!alive[i] || top.stamp !== stamp[i]) continue;
    floor = Math.max(floor, top.area); // 지운 순서가 넓이 순서를 거스르지 않게(와이엇의 규칙)
    alive[i] = 0;
    count--;
    const p = prev[i];
    const q = next[i];
    next[p] = q;
    prev[q] = p;
    for (const k of [p, q]) {
      stamp[k]++;
      area[k] = Math.max(tri(k), floor);
      heap.push(area[k], k, stamp[k]);
    }
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) if (alive[i]) out.push([pts[i][0], pts[i][1]]);
  return out;
}

/**
 * 목표 점 수까지 줄이되, 줄인 결과가 스스로 겹치면 점을 30%씩 늘려 가며 다시 한다. 끝내 안 되면 원래 고리를 돌려준다.
 */
export function simplifyKeepingSimple(pts: readonly Pt[], target: number): Pt[] {
  let t = Math.max(3, Math.floor(target));
  for (;;) {
    if (t >= pts.length) return pts.map((q) => [q[0], q[1]] as Pt);
    const s = simplifyRing(pts, t);
    if (isSimplePolygon(s)) return s;
    t = Math.ceil(t * 1.3) + 1;
  }
}

/* ───────────── 고리 안의 격자점 ───────────── */

/**
 * 고리 안에 든 격자점마다 cb(i, j)를 부른다(짝-홀 규칙, 줄마다 만나는 곳을 정렬해 칸을 채움).
 * 점이 고리 위에 딱 걸리면 어느 쪽에 들든 상관없다.
 */
export function forEachInside(p: readonly Pt[], grid: Grid, cb: (i: number, j: number) => void): void {
  const { n, size, step } = grid;
  const half = size / 2;
  const bb = ringBBox(p);
  const jMin = Math.max(0, Math.ceil((bb.minZ + half) / step));
  const jMax = Math.min(n - 1, Math.floor((bb.maxZ + half) / step));
  if (jMax < jMin) return;
  const rows: number[][] = Array.from({ length: jMax - jMin + 1 }, () => []);
  for (let k = 0; k < p.length; k++) {
    const a = p[k];
    const b = p[(k + 1) % p.length];
    if (a[1] === b[1]) continue;
    const lo = Math.min(a[1], b[1]);
    const hi = Math.max(a[1], b[1]);
    // 줄 z_j가 lo ≤ z_j < hi 이면 이 변과 만난다(반 열린 구간이라 꼭짓점이 두 번 세어지지 않는다)
    const j0 = Math.max(jMin, Math.ceil((lo + half) / step));
    const j1 = Math.min(jMax, Math.ceil((hi + half) / step) - 1);
    for (let j = j0; j <= j1; j++) {
      const zj = -half + j * step;
      rows[j - jMin].push(a[0] + ((zj - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
  }
  for (let r = 0; r < rows.length; r++) {
    const xs = rows[r].sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] + half) / step));
      const i1 = Math.min(n - 1, Math.floor((xs[k + 1] + half) / step));
      for (let i = i0; i <= i1; i++) cb(i, jMin + r);
    }
  }
}

/* ───────────── 섬 후보 ───────────── */

export interface CoastOptions {
  /** 땅과 바다를 가르는 높이(m). 이보다 높으면 땅. 기본 0.5 */
  level?: number;
  /** 이보다 좁은 섬은 버린다(m²). 기본 20,000 (약 140 m × 140 m) */
  minArea?: number;
  /** 이보다 좁은 구멍(호수·못)은 버린다(m²). 기본 5,000 */
  minHoleArea?: number;
  /** 단순화한 윤곽의 점 수 범위. 기본 40~120 */
  minPoints?: number;
  maxPoints?: number;
  /** 목표 점 간격(m). 점 수 = 둘레 ÷ 간격을 범위 안으로. 기본 150 */
  spacing?: number;
}

export interface HoleCandidate {
  /** m² (양수) */
  area: number;
  points: Pt[];
}

export interface IslandCandidate {
  /** 'c1', 'c2', … 넓이가 큰 순서 */
  id: string;
  /** 단순화한 윤곽(실제 크기 m, 원점 중심, 동쪽 +x, 남쪽 +z) */
  points: Pt[];
  rawPointCount: number;
  /** 원래 고리 기준 바깥 둘레가 두른 넓이(m²). 구멍을 빼지 않은 값 */
  area: number;
  /** 구멍(걸러 낸 작은 것 포함)을 뺀 땅 넓이(m²) */
  landArea: number;
  perimeter: number;
  /** 단순화한 윤곽의 넓이(m²)와 원래와의 차이(%) */
  simplifiedArea: number;
  areaErrorPct: number;
  centroid: { x: number; z: number };
  bbox: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** 고리 안 격자점 중 가장 높은 값(m). 안에 점이 없으면 null */
  maxElevation: number | null;
  maxAt: { x: number; z: number } | null;
  /** 상자 가장자리나 값 없는 칸에 닿아 윤곽이 잘렸을 수 있다 */
  clipped: boolean;
  holes: HoleCandidate[];
}

/** 이 섬의 안쪽 격자점 번호(j * n + i). 봉우리 찾기에 쓰고, 파일로는 저장하지 않는다. */
export interface ExtractedIsland extends IslandCandidate {
  cells: Int32Array;
}

export interface CoastResult {
  level: number;
  islands: ExtractedIsland[];
  /** 너무 작아 버린 섬 */
  dropped: { count: number; totalArea: number; largestArea: number };
  /** 너무 작아 버린 구멍 */
  holesDropped: { count: number; totalArea: number };
}

export function extractIslands(grid: Grid, options: CoastOptions = {}): CoastResult {
  const level = options.level ?? 0.5;
  const minArea = options.minArea ?? 20_000;
  const minHoleArea = options.minHoleArea ?? 5_000;
  const minPoints = Math.max(3, options.minPoints ?? 40);
  const maxPoints = Math.max(minPoints, options.maxPoints ?? 120);
  const spacing = options.spacing ?? 150;

  const rings = traceRings(grid, level);
  const outers = rings.filter((r) => r.signedArea > 0);
  const holeRings = rings.filter((r) => r.signedArea < 0);

  const kept = outers.filter((r) => r.signedArea >= minArea);
  const small = outers.filter((r) => r.signedArea < minArea);
  const dropped = { count: small.length, totalArea: small.reduce((s, r) => s + r.signedArea, 0), largestArea: small.reduce((m, r) => Math.max(m, r.signedArea), 0) };
  kept.sort((a, b) => b.signedArea - a.signedArea);

  // 구멍은 자기를 품은 가장 작은 바깥 고리에 붙인다
  const holesOf = new Map<Ring, Ring[]>();
  const holesDropped = { count: 0, totalArea: 0 };
  const smallHoles: Ring[] = [];
  for (const h of holeRings) {
    const area = -h.signedArea;
    let owner: Ring | null = null;
    for (const o of outers) {
      if (owner && o.signedArea >= owner.signedArea) continue;
      if (pointInRing(h.points[0][0], h.points[0][1], o.points)) owner = o;
    }
    if (!owner || !kept.includes(owner)) continue; // 버린 섬이나 상자 밖 둘레의 구멍은 따로 셀 필요가 없다
    if (area < minHoleArea) {
      holesDropped.count++;
      holesDropped.totalArea += area;
      smallHoles.push(h);
      continue;
    }
    holesOf.set(owner, [...(holesOf.get(owner) ?? []), h]);
  }

  const islands: ExtractedIsland[] = kept.map((ring, k) => {
    const perimeter = ringPerimeter(ring.points);
    const target = Math.min(maxPoints, Math.max(minPoints, Math.round(perimeter / spacing)));
    const simp = simplifyKeepingSimple(ring.points, target);
    const simplifiedArea = ringArea(simp);
    const holes = (holesOf.get(ring) ?? []).map((h) => ({
      area: -h.signedArea,
      points: simplifyKeepingSimple(h.points, Math.min(40, Math.max(8, Math.round(ringPerimeter(h.points) / spacing)))),
    }));
    const holeTotal = [...(holesOf.get(ring) ?? []), ...smallHoles.filter((h) => pointInRing(h.points[0][0], h.points[0][1], ring.points))].reduce((s, h) => s - h.signedArea, 0);
    const cells: number[] = [];
    let maxElevation: number | null = null;
    let maxAt: { x: number; z: number } | null = null;
    const half = grid.size / 2;
    forEachInside(ring.points, grid, (i, j) => {
      const idx = j * grid.n + i;
      cells.push(idx);
      const v = grid.z[idx];
      if (!Number.isNaN(v) && (maxElevation === null || v > maxElevation)) {
        maxElevation = v;
        maxAt = { x: -half + i * grid.step, z: -half + j * grid.step };
      }
    });
    return {
      id: `c${k + 1}`,
      points: simp,
      rawPointCount: ring.points.length,
      area: ring.signedArea,
      landArea: ring.signedArea - holeTotal,
      perimeter,
      simplifiedArea,
      areaErrorPct: (Math.abs(simplifiedArea - ring.signedArea) / ring.signedArea) * 100,
      centroid: ringCentroid(ring.points),
      bbox: ringBBox(ring.points),
      maxElevation,
      maxAt,
      clipped: ring.clipped,
      holes,
      cells: Int32Array.from(cells),
    };
  });
  return { level, islands, dropped, holesDropped };
}
