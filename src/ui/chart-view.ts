/** 두 해도의 공통 CSS px / 게임 m 좌표 계산. DOM과 렌더러에 의존하지 않는다. */
export type XZ = [number, number];

export interface Bounds {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** 점들이 모두 들어오는 범위(둘레에 pad 비율만큼 여유). 점이 없으면 기본 범위 */
export function mapBounds(points: readonly XZ[], pad = 0.14): Bounds {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const [x, z] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  if (!Number.isFinite(x0)) return { x0: -500, x1: 500, z0: -500, z1: 500 };
  const w = Math.max(x1 - x0, 100);
  const h = Math.max(z1 - z0, 100);
  return { x0: x0 - w * pad, x1: x1 + w * pad, z0: z0 - h * pad, z1: z1 + h * pad };
}

/** 범위의 가로세로 비(높이/너비)를 min~max 안으로 */
export function mapAspect(b: Bounds, min = 0.5, max = 1): number {
  const r = (b.z1 - b.z0) / Math.max(1, b.x1 - b.x0);
  return Math.min(max, Math.max(min, r));
}

/** 범위가 w×h 화면에 가운데로 꼭 맞게: 화면 좌표 = (ox + x·k, oz + z·k) */
export function fitView(b: Bounds, w: number, h: number): { k: number; ox: number; oz: number } {
  const k = Math.min(w / (b.x1 - b.x0), h / (b.z1 - b.z0));
  const ox = (w - (b.x1 - b.x0) * k) / 2 - b.x0 * k;
  const oz = (h - (b.z1 - b.z0) * k) / 2 - b.z0 * k;
  return { k, ox, oz };
}

/** 축척 막대: 화면에서 targetPx쯤 되는 '깔끔한' 게임 m(100·200·250·500·1000…)와 그 길이(px) */
export function scaleBar(k: number, targetPx: number): { m: number; px: number } {
  const want = targetPx / k;
  const pow = 10 ** Math.floor(Math.log10(want));
  let m = pow;
  for (const f of [1, 2, 2.5, 5, 10]) {
    m = pow * f;
    if (m >= want * 0.8) break;
  }
  return { m, px: m * k };
}

/* ===== 보는 틀: 화면 좌표 = (ox + x·k, oz + z·k) ===== */

export interface View {
  k: number;
  ox: number;
  oz: number;
}

/** 배율의 한계: 가장 멀리(전체 보기)부터 그 배수까지 */
export interface Limits {
  min: number;
  max: number;
}

/** 전체 보기에서 이 배수까지 확대할 수 있다 */
export const MAX_ZOOM = 80;

export const limitsOf = (base: View, zoom = MAX_ZOOM): Limits => ({ min: base.k, max: base.k * zoom });

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export const toPx = (v: View, x: number, z: number): XZ => [v.ox + x * v.k, v.oz + z * v.k];
export const toWorld = (v: View, px: number, py: number): XZ => [(px - v.ox) / v.k, (py - v.oz) / v.k];

/**
 * 배율을 한계 안으로 맞추고, 화면 한가운데가 가리키는 자리가 범위(bounds) 밖으로 나가지 않게 한다.
 * (배율이 바뀌어도 화면 한가운데의 자리는 그대로 둔다.)
 */
export function clampView(v: View, b: Bounds, w: number, h: number, lim: Limits): View {
  const k = clamp(v.k, lim.min, lim.max);
  const cx = clamp((w / 2 - v.ox) / v.k, b.x0, b.x1);
  const cz = clamp((h / 2 - v.oz) / v.k, b.z0, b.z1);
  return { k, ox: w / 2 - cx * k, oz: h / 2 - cz * k };
}

/** (px, py) 아래의 자리를 그대로 두고 factor배 확대(1보다 작으면 축소) */
export function zoomAt(v: View, px: number, py: number, factor: number, b: Bounds, w: number, h: number, lim: Limits): View {
  const k = clamp(v.k * factor, lim.min, lim.max);
  const f = k / v.k;
  return clampView({ k, ox: px - (px - v.ox) * f, oz: py - (py - v.oz) * f }, b, w, h, lim);
}

export const panBy = (v: View, dx: number, dy: number, b: Bounds, w: number, h: number, lim: Limits): View =>
  clampView({ k: v.k, ox: v.ox + dx, oz: v.oz + dy }, b, w, h, lim);

/** 게임 좌표 (x, z)가 화면 한가운데에 오고 배율이 k인 틀 */
export const centerOn = (x: number, z: number, k: number, b: Bounds, w: number, h: number, lim: Limits): View =>
  clampView({ k, ox: w / 2 - x * k, oz: h / 2 - z * k }, b, w, h, lim);

/** 두 손가락이 (a0, b0)에서 (a1, b1)로 움직였을 때의 새 틀: 벌린 만큼 확대하고, 가운데가 움직인 만큼 옮긴다 */
export function pinchView(v: View, a0: XZ, b0: XZ, a1: XZ, b1: XZ, b: Bounds, w: number, h: number, lim: Limits): View {
  const d0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
  const d1 = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]);
  if (d0 < 1) return v; // 두 손가락이 거의 한 점이면 배율을 구할 수 없다
  const m0: XZ = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2];
  const m1: XZ = [(a1[0] + b1[0]) / 2, (a1[1] + b1[1]) / 2];
  const k = clamp(v.k * (d1 / d0), lim.min, lim.max);
  const wx = (m0[0] - v.ox) / v.k;
  const wz = (m0[1] - v.oz) / v.k;
  return clampView({ k, ox: m1[0] - wx * k, oz: m1[1] - wz * k }, b, w, h, lim);
}

/* ===== 누른 자리에서 섬 찾기 ===== */

export interface Hit {
  id: string;
  /** 누른 자리와 점 사이의 거리(화면 px) */
  d: number;
}

/** (px, py)에서 radius px 안에 있는 점들을 가까운 순으로. 자리가 없는 섬은 건너뛴다. */
export function hitTest(items: ReadonlyArray<{ id: string; at: XZ | null }>, v: View, px: number, py: number, radius: number): Hit[] {
  const out: Hit[] = [];
  for (const it of items) {
    if (!it.at) continue;
    const [x, y] = toPx(v, it.at[0], it.at[1]);
    const d = Math.hypot(x - px, y - py);
    if (d <= radius) out.push({ id: it.id, d });
  }
  return out.sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/* ===== 이름표 놓기 ===== */

export interface LabelReq {
  id: string;
  /** 점의 화면 자리와 반지름 */
  x: number;
  y: number;
  r: number;
  /** 글 상자의 크기(px) */
  w: number;
  h: number;
  /** 작을수록 먼저 놓는다 */
  prio: number;
  /** 앵커 중심에 지명을 놓을 수 있는 경우 */
  centered?: boolean;
  /** 좁은 지도에서 인출선을 더 길게 쓸 수 있게 한다. */
  wide?: boolean;
}

export interface LabelPos {
  id: string;
  /** 글 상자의 왼쪽 위 */
  x: number;
  y: number;
}

/**
 * 우선순위 순으로, 점의 오른쪽 → 왼쪽 → 위 → 아래 중 이미 놓은 이름표와 겹치지 않고 화면 안에 들어가는 첫 자리에 놓는다.
 * 놓을 곳이 없는 이름표는 빠진다(그 섬은 점만 보인다).
 */
export interface LabelBox { x: number; y: number; w: number; h: number }

export function placeLabels(reqs: readonly LabelReq[], width: number, height: number, gap = 3, reserved: readonly LabelBox[] = []): LabelPos[] {
  const order = [...reqs].sort((a, b) => a.prio - b.prio || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const placed: LabelBox[] = [...reserved];
  const out: LabelPos[] = [];
  for (const q of order) {
    const cands: XZ[] = [
      ...(q.centered ? [[q.x - q.w / 2, q.y - q.h / 2] as XZ] : []),
      [q.x + q.r + gap, q.y - q.h / 2],
      [q.x - q.r - gap - q.w, q.y - q.h / 2],
      [q.x - q.w / 2, q.y - q.r - gap - q.h],
      [q.x - q.w / 2, q.y + q.r + gap],
      ...(q.wide ? [
        [q.x + q.r, q.y - q.h - gap],
        [q.x - q.w - q.r, q.y - q.h - gap],
        [q.x + q.r, q.y + gap],
        [q.x - q.w - q.r, q.y + gap],
        [q.x - q.w / 2, q.y - q.r - q.h - 22],
        [q.x - q.w / 2, q.y + q.r + 22],
        [q.x + q.r + 22, q.y - q.h / 2],
        [q.x - q.w - q.r - 22, q.y - q.h / 2],
      ] as XZ[] : []),
    ];
    for (const [cx, cy] of cands) {
      if (cx < 2 || cy < 2 || cx + q.w > width - 2 || cy + q.h > height - 2) continue;
      if (placed.some((p) => cx < p.x + p.w + 2 && cx + q.w + 2 > p.x && cy < p.y + p.h + 2 && cy + q.h + 2 > p.y)) continue;
      placed.push({ x: cx, y: cy, w: q.w, h: q.h });
      out.push({ id: q.id, x: cx, y: cy });
      break;
    }
  }
  return out;
}

/** 화면 크기 변화 시 보던 게임 좌표와 상대 배율을 보존한다. */
export function resizeView(v: View, b: Bounds, oldW: number, oldH: number, w: number, h: number, maxZoom: number, panBounds = b): View {
  const base = fitView(b, w, h);
  if (oldW <= 0 || oldH <= 0 || v.k <= 0) return base;
  const prevBase = fitView(b, oldW, oldH);
  const [x, z] = toWorld(v, oldW / 2, oldH / 2);
  return centerOn(x, z, base.k * v.k / prevBase.k, panBounds, w, h, limitsOf(base, maxZoom));
}
