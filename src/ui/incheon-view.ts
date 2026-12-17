/**
 * 해도의 '인천 전체' 보기(설계 05의 B-2): 계산은 모두 이 파일의 순수 함수로 두어 시험한다.
 *  - 명부(197곳)와 해도 자리(공식 대표점 165곳과 지형 자료로 정한 제안 자리)를 합친 목록, 등급·확인 여부에 따른 색
 *  - 확대·이동의 한계, 손가락 두 개로 벌리고 모으기, 누른 자리에서 가까운 섬 찾기, 겹치지 않게 이름표 놓기
 * 그리기와 손가락·마우스 처리는 src/ui/incheon-chart.ts가 한다. 좌표는 모두 게임 m다(실제 좌표 없음, AGENT_RULES 10).
 */
import type { ChartFile, ChartIsland } from '../data/incheon-chart';
import type { Grade } from '../data/island-facts';
import { isInhabited, isUnnamed, type People, type RegistryFile, type RegistryIsland } from '../data/island-registry';
import { mapBounds, type Bounds, type XZ } from './sea-map';

/**
 * 등급 색. 색을 가리기 어려운 사람도 구별되도록 오키노-이토 팔레트에서 골랐고, 종이색 바탕에서 읽힌다.
 * ⑥(그리지 않는 것)은 지도에 점으로 그릴 일이 없지만 목록·범례를 위해 잉크색을 둔다.
 */
export const GRADE_CSS: Record<Grade, string> = {
  1: '#009e73',
  2: '#0072b2',
  3: '#e69f00',
  4: '#cc79a7',
  5: '#d55e00',
  6: '#3b2a0b',
};
/** 아직 확인하지 않은 섬(등급은 초안)의 색 */
export const DRAFT_CSS = '#a8a294';

/** 등급이 정해진 근거: 사람이 검수표에서 확인함 / 사람이 등급을 적음 / 게임에서 정함 / 확인 전(규칙으로 맨 초안) */
export type Status = 'reviewed' | 'human' | 'game' | 'draft';

export const statusOf = (s: Pick<RegistryIsland, 'reviewed' | 'why'>): Status => (s.reviewed ? 'reviewed' : s.why === 'human' ? 'human' : s.why === 'game' ? 'game' : 'draft');

/** 해도와 목록이 함께 쓰는 섬 하나 */
export interface ChartItem {
  id: string;
  name: string;
  unnamed: boolean;
  inhabited: boolean;
  people: People;
  grade: Grade;
  status: Status;
  sigungu: string;
  eupmyeon: string | null;
  mgmt: string | null;
  /** 해도 자리(게임 m). 자리가 없으면 null: 목록에만 있다 */
  at: XZ | null;
  /** 자리가 공식 대표점이 아니라 지형 자료로 AI가 대략 정한 제안 자리인가(사람이 확인하기 전) */
  proposed: boolean;
}

/** 명부의 모든 섬(명부 순서)에 해도 자리를 붙인다. 자리 파일에 있는데 명부에 없는 섬은 버린다. */
export function buildItems(reg: RegistryFile, chart: ChartFile): ChartItem[] {
  const spot = new Map<string, ChartIsland>(chart.islands.map((c) => [c.id, c]));
  return reg.islands.map((s) => {
    const c = spot.get(s.id);
    return {
      id: s.id,
      name: s.name,
      unnamed: isUnnamed(s),
      inhabited: isInhabited(s),
      people: s.people,
      grade: s.grade,
      status: statusOf(s),
      sigungu: s.sigungu,
      eupmyeon: s.eupmyeon,
      mgmt: s.mgmt,
      at: c ? ([c.x, c.z] as XZ) : null,
      proposed: c?.p === true,
    };
  });
}

/** 점의 색: 확인 전은 회색, 그 밖은 등급 색 */
export const colorOf = (it: Pick<ChartItem, 'grade' | 'status'>): string => (it.status === 'draft' ? DRAFT_CSS : GRADE_CSS[it.grade]);

/** 목록 순서: 이름순(가나다), 이름 없는 섬은 맨 뒤, 같으면 공식 ID 순 */
export function listOrder(items: readonly ChartItem[]): ChartItem[] {
  return [...items].sort((a, b) => Number(a.unnamed) - Number(b.unnamed) || (a.unnamed ? 0 : a.name.localeCompare(b.name, 'ko')) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** 등급을 정한(확인 전이 아닌) 섬의 수 */
export const decidedCount = (items: readonly ChartItem[]): number => items.filter((i) => i.status !== 'draft').length;

/** 지금 바다의 네모(±half)와 모든 대표점이 들어오는 범위 */
export function chartBounds(items: readonly ChartItem[], half: number): Bounds {
  const pts: XZ[] = [[-half, -half], [half, half]];
  for (const it of items) if (it.at) pts.push(it.at);
  return mapBounds(pts, 0.05);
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
export function placeLabels(reqs: readonly LabelReq[], width: number, height: number, gap = 3): LabelPos[] {
  const order = [...reqs].sort((a, b) => a.prio - b.prio || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
  const out: LabelPos[] = [];
  for (const q of order) {
    const cands: XZ[] = [
      [q.x + q.r + gap, q.y - q.h / 2],
      [q.x - q.r - gap - q.w, q.y - q.h / 2],
      [q.x - q.w / 2, q.y - q.r - gap - q.h],
      [q.x - q.w / 2, q.y + q.r + gap],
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
