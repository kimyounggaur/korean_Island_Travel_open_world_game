/**
 * 지형 후보(data/geo/raw/terrain/<권역>/candidates.json) → 윤곽 파일(iiv-outline): 설계 05의 A-2 3·4·6·7번.
 *
 * 자동으로 하는 것(지형 자료에서)
 *   - 섬 윤곽: 후보의 윤곽을 그대로 쓴다(이름은 공식 대표점으로 붙은 것, 아래 IJAK_ISLANDS 표).
 *   - 봉우리: 후보의 높은 곳. 높이는 '실제 − 나무 높이(12 m)'의 약 1/3(걸어 오를 수 있는 비탈, 시안과 같은 규칙).
 * 규칙으로 놓는 것(지형 자료에 없거나 너무 작아서. 사람이 편집기에서 다듬는다)
 *   - 목섬: 30 m 칸 자료로는 승봉도에서 갈라 보이지 않는다. 공식 대표점 쪽 바다에, 승봉도 해안에서 gap(m) 떨어뜨려 작은 섬을 놓는다.
 *   - 목섬 바닷길: 승봉도 해안과 목섬 사이의 가장 가까운 두 자리를 잇는 작은 모래톱.
 *   - 풀등: 큰 모래톱. 대이작도와 사승봉도 둘레에서 같은 거리(약 500 m)쯤 떨어지고 다른 섬과 겹치지 않는 자리를 찾는다.
 *   - 바다 밑 깊이: 지금까지의 모형 값 그대로.
 * 좌표는 후보와 같은 틀(원점 중심, 동쪽 +x, 남쪽 +z, 실제 m)이다. 이 파일에는 위도·경도가 없다(AGENT_RULES 10).
 */
import { validateOutline, type Island, type Outline, type Peak, type Sandbar, type Vec2 } from '../../src/world/outline';
import { distanceToRing, isSimplePolygon, pointInRing, ringArea, type Pt } from './coast';
import type { CandidatesFile } from './terrain-run';

export const PEAK_CANOPY_M = 12;
export const PEAK_RATIO = 3;
/** 봉우리 높이의 아래 한계(게임 m). 나무 높이를 빼고 남는 것이 너무 낮아도 둥근 언덕은 남긴다 */
export const PEAK_MIN_HEIGHT = 3;

export interface IslandSpec {
  /** 섬 명부의 공식 번호(후보의 이름 붙이기에서 온 것) */
  registryId: string;
  /** 윤곽 파일의 섬 id(영문 소문자·붙임표) */
  id: string;
  name: string;
  beachTop: number;
  beachWidth: number;
  coastRise: number;
  roughness: number;
  inland: number;
  /** '④ 바다에서 보는 섬': 장소 파일의 '내리지 않는 구역'에 든다 */
  viewOnly: boolean;
}

const BIG = { beachTop: 2.6, roughness: 0.18, coastRise: 70 } as const;
const SMALL = { beachTop: 2.6, roughness: 0.18 } as const;

/** 대이작도 권역의 섬 표. 크기에 따라 해변 비탈 너비를 달리한다(큰 섬일수록 완만) */
export const IJAK_ISLANDS: readonly IslandSpec[] = [
  { registryId: '287201019', id: 'daeijakdo', name: '대이작도', ...BIG, beachWidth: 420, inland: 4, viewOnly: false },
  { registryId: '287201020', id: 'soijakdo', name: '소이작도', ...BIG, beachWidth: 360, inland: 4, viewOnly: false },
  { registryId: '287201021', id: 'seungbongdo', name: '승봉도', ...BIG, beachWidth: 280, inland: 3.5, viewOnly: false },
  { registryId: '인천-옹진-09-21', id: 'saseungbongdo', name: '사승봉도', ...SMALL, coastRise: 60, beachWidth: 240, inland: 4, viewOnly: true },
  { registryId: '인천-옹진-09-20', id: 'sangonggyeongdo', name: '상공경도', ...SMALL, coastRise: 60, beachWidth: 240, inland: 4, viewOnly: true },
  { registryId: '인천-옹진-09-19', id: 'geumdo', name: '금도', ...SMALL, coastRise: 50, beachWidth: 220, inland: 4, viewOnly: true },
  { registryId: '인천-옹진-09-22', id: 'hagonggyeongdo', name: '하공경도', ...SMALL, coastRise: 50, beachWidth: 220, inland: 4, viewOnly: true },
  { registryId: '인천-옹진-09-17', id: 'beolando', name: '벌안(벌도)', ...SMALL, coastRise: 50, beachWidth: 200, inland: 4, viewOnly: true },
];

/**
 * '내리지 않는 구역'이 섬 둘레에서 뻗는 거리(실제 m). 가장 낮은 썰물(사리 저조 약 −4.03 m)에 땅이 드러나는 해변 비탈은 해안에서
 * 해변 비탈 너비의 약 0.54배(바다에서 보는 섬은 너비 최대 240 m → 약 130 m)까지라서, 200 m면 넉넉히 덮는다.
 */
export const NO_LANDING_MARGIN_M = 200;

/** 목섬은 지형 자료에서 갈라 보이지 않아 대표점 자리에 규칙으로 놓는다 */
export const MOKSEOM = { registryId: '인천-옹진-26-05', id: 'mokseom', name: '목섬', parentId: 'seungbongdo' } as const;

/** 큰 모래톱(풀등)을 놓을 때 사이에 두는 섬 */
export const PUL_DEUNG_BETWEEN: readonly [string, string] = ['daeijakdo', 'saseungbongdo'];

export const round1 = (v: number) => Math.round(v * 10) / 10;
export const toVec = (p: readonly number[]): Vec2 => [round1(p[0]), round1(p[1])];

// ───────────────────────── 기하 도우미 ─────────────────────────

/** 점에서 고리 둘레의 가장 가까운 점 */
export function nearestOnRing(x: number, z: number, ring: readonly Pt[]): { x: number; z: number; d: number } {
  let best = { x: ring[0][0], z: ring[0][1], d: Infinity };
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k];
    const b = ring[(k + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len2 = dx * dx + dz * dz;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
    const px = a[0] + t * dx;
    const pz = a[1] + t * dz;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { x: px, z: pz, d };
  }
  return best;
}

/** 두 고리 둘레 사이의 가장 짧은 거리와 그 두 자리(a 쪽, b 쪽). 꼭짓점에서 상대 둘레까지만 보므로 점이 촘촘한 윤곽에서 쓴다 */
export function closestPair(a: readonly Pt[], b: readonly Pt[]): { d: number; pa: Pt; pb: Pt } {
  let best = { d: Infinity, pa: [0, 0] as Pt, pb: [0, 0] as Pt };
  for (const p of a) {
    const q = nearestOnRing(p[0], p[1], b);
    if (q.d < best.d) best = { d: q.d, pa: [p[0], p[1]], pb: [q.x, q.z] };
  }
  for (const p of b) {
    const q = nearestOnRing(p[0], p[1], a);
    if (q.d < best.d) best = { d: q.d, pa: [q.x, q.z], pb: [p[0], p[1]] };
  }
  return best;
}

export const ringGap = (a: readonly Pt[], b: readonly Pt[]): number => closestPair(a, b).d;

// ───────────────────────── 목섬과 목섬 바닷길 ─────────────────────────

export interface IsletPlan {
  outline: Vec2[];
  center: Vec2;
  /** 승봉도 해안에서 대표점 쪽으로 난 가장 가까운 자리 */
  parentPoint: Vec2;
  /** 대표점에서 이 만큼(m) 바깥으로 밀어 놓았다 */
  shiftFromRep: number;
  /** 두 해안 사이의 실제 거리(m) */
  gap: number;
}

/**
 * 부모 섬(승봉도) 해안에서 대표점 쪽으로 gap(m) 떨어진 바다에 타원형 작은 섬을 놓는다.
 * 타원의 긴 반지름 a는 해안과 나란한 쪽, 짧은 반지름 b는 바다 쪽이다. 가장자리는 조금 울퉁불퉁하게 한다(wiggle 비율).
 */
export function planIslet(parent: readonly Pt[], rep: Pt, o: { gap: number; a: number; b: number; points?: number; wiggle?: number }): IsletPlan {
  const q = nearestOnRing(rep[0], rep[1], parent);
  const inside = pointInRing(rep[0], rep[1], parent);
  let nx = rep[0] - q.x;
  let nz = rep[1] - q.z;
  if (inside) {
    nx = -nx;
    nz = -nz;
  }
  let len = Math.hypot(nx, nz);
  if (len < 1e-6) {
    // 대표점이 해안 위: 부모 윤곽의 가운데에서 바깥쪽으로
    const cx = parent.reduce((s, p) => s + p[0], 0) / parent.length;
    const cz = parent.reduce((s, p) => s + p[1], 0) / parent.length;
    nx = q.x - cx;
    nz = q.z - cz;
    len = Math.hypot(nx, nz) || 1;
  }
  nx /= len;
  nz /= len;
  const tx = -nz;
  const tz = nx;
  const cxp = q.x + nx * (o.gap + o.b);
  const czp = q.z + nz * (o.gap + o.b);
  const k = o.points ?? 16;
  const w = o.wiggle ?? 0.1;
  const pts: Vec2[] = [];
  for (let i = 0; i < k; i++) {
    const th = (i / k) * Math.PI * 2;
    const r = 1 + w * (0.6 * Math.sin(3 * th + 1.3) + 0.4 * Math.sin(5 * th + 0.7));
    const u = o.a * r * Math.cos(th);
    const v = o.b * r * Math.sin(th);
    pts.push(toVec([cxp + tx * u + nx * v, czp + tz * u + nz * v]));
  }
  const gap = ringGap(parent, pts);
  return {
    outline: pts,
    center: toVec([cxp, czp]),
    parentPoint: toVec([q.x, q.z]),
    shiftFromRep: round1(Math.hypot(cxp - rep[0], czp - rep[1])),
    gap: round1(gap),
  };
}

/** 부모 섬 해안과 작은 섬 사이의 가장 가까운 두 자리를 잇는 작은 모래톱(목섬 바닷길) */
/**
 * 바닷길 끝이 두 땅 안으로 파고드는 길이(m).
 * 승봉도 쪽은 해변 둘레가 넉넉히 겹치도록 40 m, 목섬 쪽은 작은 섬의 가운데까지 길이 덮지 않도록 12 m만 겹친다.
 * (높이는 땅과 모래톱 중 높은 쪽이라, 짧게 겹쳐도 길이 끊기지 않는다.)
 */
export const ROAD_OVERLAP_PARENT_M = 40;
export const ROAD_OVERLAP_ISLET_M = 12;

export function planRoad(parent: readonly Pt[], islet: readonly Pt[]): Sandbar {
  const { d, pa, pb } = closestPair(parent, islet);
  const dx = pb[0] - pa[0];
  const dz = pb[1] - pa[1];
  const deg = (Math.atan2(dz, dx) * 180) / Math.PI;
  // 길의 앞쪽 끝은 목섬 해안 + 12 m, 뒤쪽 끝은 승봉도 해안 − 40 m: 반지름은 두 겹침의 평균, 가운데는 승봉도 쪽으로 그 차이의 절반만큼 옮긴다
  const half = d / 2 + (ROAD_OVERLAP_PARENT_M + ROAD_OVERLAP_ISLET_M) / 2;
  const shift = (ROAD_OVERLAP_PARENT_M - ROAD_OVERLAP_ISLET_M) / 2;
  const ux = dx / d;
  const uz = dz / d;
  return {
    id: 'mokseom-road',
    name: '목섬 바닷길',
    cx: round1((pa[0] + pb[0]) / 2 - ux * shift),
    cz: round1((pa[1] + pb[1]) / 2 - uz * shift),
    rx: Math.round(half),
    rz: 55,
    rotDeg: round1(((deg % 360) + 360) % 360),
    crest: -0.5,
    edge: -1.8,
    outer: -9.4,
    falloff: 0.8,
    noise: 0.05,
  };
}

// ───────────────────────── 풀등 놓기 ─────────────────────────

export interface BigSandbarPlan {
  cx: number;
  cz: number;
  rotDeg: number;
  /** 타원 가장자리에서 두 섬까지의 가장 짧은 거리(m) */
  distA: number;
  distB: number;
  /** 가장자리에서 어느 섬까지든 가장 짧은 거리(m) */
  distAny: number;
}

export interface BigSandbarOptions {
  rx: number;
  rz: number;
  /** 두 섬에서 이만큼(m) 떨어지는 자리를 좋은 자리로 본다 */
  target: number;
  /** 가장자리가 어느 섬에서든 이 거리(m)보다 가까우면 안 된다 */
  minGap: number;
  /** 가장자리 1.3배 둘레(얕은 바깥 비탈)가 어느 섬에서든 이 거리(m)보다 가까우면 안 된다 */
  minOuter: number;
  /** 놓을 수 있는 가운데 자리의 범위와 간격(m), 기울기(도) 후보 */
  range: { x0: number; x1: number; z0: number; z1: number };
  step: number;
  rots: readonly number[];
  /** 권역 한 변(m): 타원 둘레가 이 정사각형(여유 margin) 안에 있어야 한다 */
  size: number;
}

function ellipseRing(cx: number, cz: number, rx: number, rz: number, rotDeg: number, scale: number, k = 72): Pt[] {
  const a = (rotDeg * Math.PI) / 180;
  const out: Pt[] = [];
  for (let i = 0; i < k; i++) {
    const t = (i / k) * Math.PI * 2;
    const lx = rx * scale * Math.cos(t);
    const lz = rz * scale * Math.sin(t);
    out.push([cx + lx * Math.cos(a) - lz * Math.sin(a), cz + lx * Math.sin(a) + lz * Math.cos(a)]);
  }
  return out;
}

const minDist = (pts: readonly Pt[], ring: readonly Pt[]): number => pts.reduce((m, p) => Math.min(m, distanceToRing(p[0], p[1], ring)), Infinity);

interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

const boxOf = (pts: readonly Pt[]): Box => ({
  x0: Math.min(...pts.map((p) => p[0])),
  x1: Math.max(...pts.map((p) => p[0])),
  z0: Math.min(...pts.map((p) => p[1])),
  z1: Math.max(...pts.map((p) => p[1])),
});

/** 점에서 네모(Box)까지의 거리. 네모 안이면 0. 고리 둘레까지의 거리는 이보다 작을 수 없다 */
const boxDist = (x: number, z: number, b: Box): number => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));

/**
 * 점들 가운데 하나라도 어느 고리에서든 limit(m)보다 가까우면 true. 가까운 것을 찾는 즉시 끝낸다.
 * 고리의 네모에서 limit 넘게 떨어진 점은 둘레 거리를 재지 않고 건너뛴다(느린 계산을 줄이려고).
 */
function anyCloser(pts: readonly Pt[], rings: readonly { points: readonly Pt[]; box: Box }[], limit: number): boolean {
  for (const r of rings) {
    for (const p of pts) {
      if (boxDist(p[0], p[1], r.box) >= limit) continue;
      if (distanceToRing(p[0], p[1], r.points) < limit) return true;
    }
  }
  return false;
}

/** 점이 기울어진 타원(가운데 cx, cz, 반지름 rx, rz, 기울기 rotDeg) 안인가 */
function inEllipse(x: number, z: number, cx: number, cz: number, rx: number, rz: number, rotDeg: number): boolean {
  const a = (rotDeg * Math.PI) / 180;
  const dx = x - cx;
  const dz = z - cz;
  const u = dx * Math.cos(a) + dz * Math.sin(a);
  const v = -dx * Math.sin(a) + dz * Math.cos(a);
  return (u * u) / (rx * rx) + (v * v) / (rz * rz) < 1;
}

/**
 * 큰 모래톱을 놓을 자리를 찾는다. 후보를 정해진 순서로 훑어서, 조건(어느 섬과도 minGap·minOuter 이상 떨어짐, 섬을 통째로 덮지 않음, 권역 안)을 채우고
 * 두 섬(A, B)까지 거리가 target에 가장 가까운 자리를 고른다. 같은 점수면 먼저 훑은 쪽. 못 찾으면 null.
 */
export function placeBigSandbar(rings: readonly { id: string; points: readonly Pt[] }[], between: readonly [string, string], o: BigSandbarOptions): BigSandbarPlan | null {
  const prep = rings.map((r) => ({ ...r, box: boxOf(r.points) }));
  const a = prep.find((r) => r.id === between[0]);
  const b = prep.find((r) => r.id === between[1]);
  if (!a || !b) return null;
  const half = o.size / 2 - 100;
  let best: { score: number; plan: BigSandbarPlan } | null = null;
  for (let cx = o.range.x0; cx <= o.range.x1; cx += o.step) {
    for (let cz = o.range.z0; cz <= o.range.z1; cz += o.step) {
      for (const rot of o.rots) {
        const outer = ellipseRing(cx, cz, o.rx, o.rz, rot, 1.3, 36);
        if (outer.some((p) => Math.abs(p[0]) > half || Math.abs(p[1]) > half)) continue;
        const edge = ellipseRing(cx, cz, o.rx, o.rz, rot, 1, 48);
        if (anyCloser(edge, prep, o.minGap) || anyCloser(outer, prep, o.minOuter)) continue;
        // 둘레가 어느 섬에서도 떨어져 있어도, 섬이 통째로 타원 안에 들어 있을 수 있다(둘레 점 하나로 안팎을 가린다)
        if (prep.some((r) => inEllipse(r.points[0][0], r.points[0][1], cx, cz, o.rx, o.rz, rot))) continue;
        const dA = minDist(edge, a.points);
        const dB = minDist(edge, b.points);
        const near = Math.min(dA, dB, ...prep.filter((r) => r !== a && r !== b).map((r) => minDist(edge, r.points)));
        const score = Math.abs(dA - o.target) + 0.5 * Math.abs(dB - o.target);
        if (!best || score < best.score) best = { score, plan: { cx, cz, rotDeg: rot, distA: Math.round(dA), distB: Math.round(dB), distAny: Math.round(near) } };
      }
    }
  }
  return best ? best.plan : null;
}

// ───────────────────────── 윤곽 조립 ─────────────────────────

export interface BuildResult {
  outline: Outline;
  report: string[];
  /** 장소 파일에서 쓰는 정보 */
  info: {
    viewOnlyIds: string[];
    islet: IsletPlan;
    bigSandbar: BigSandbarPlan;
    unusedCandidates: string[];
  };
}

/** 윤곽 파일에 적는 출처·설명의 앞부분: 출처와 저작권 표시. '사람이 다듬음' 문구는 설계 05 A-2의 끝나면 되는 것과 같다 */
export const NOTES_CREDIT =
  '섬 윤곽과 봉우리는 코페르니쿠스 지형에서 따서 사람이 다듬음(produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. 이 자료를 가공해 만들었다). ';
/** 다듬기 전이라는 말과 땅 높이({level}) 자리, 봉우리 높이 규칙 */
export const NOTES_PENDING =
  '단, 지금 파일은 땅 높이 {level} m로 자동으로 딴 첫 윤곽이라 사람이 편집기에서 다듬기 전이다(다듬은 뒤 이 문장을 지운다). ' +
  '봉우리 높이는 실제에서 나무 높이 약 12 m를 뺀 값의 약 1/3이다. ';
/** 윤곽 파일에 적는 출처·설명(대이작도 권역) */
export const OUTLINE_NOTES =
  NOTES_CREDIT +
  NOTES_PENDING +
  '목섬·목섬 바닷길·풀등은 지형 자료에 없거나 너무 작아서 AI가 규칙으로 놓은 모형이고, 바다 밑 깊이도 모형 값이다. 측량 좌표와 지도 그림은 쓰지 않았다.';

/** 다듬기 전 표지: 이 글이 notes에 있으면 geo:outline이 새로 만들어 덮어써도 된다 */
export const PENDING_MARK = '다듬기 전이다';

/** 후보의 봉우리 → 윤곽 파일의 봉우리(게임 높이는 (실제 − 나무 12 m) ÷ 3, 낮아도 3 m는 남김). 덕적도 권역 등 다른 권역의 윤곽도 같은 규칙을 쓴다 */
export const peakOf = (c: CandidatesFile['islands'][number]['peaks'][number]): Peak => ({
  x: round1(c.x),
  z: round1(c.z),
  height: round1(Math.max(PEAK_MIN_HEIGHT, (c.elevation - PEAK_CANOPY_M) / PEAK_RATIO)),
  radius: Math.round(c.radius),
  power: c.power,
});
const pk = peakOf;

export class OutlineBuildError extends Error {}

export function buildOutline(cand: CandidatesFile, options: { specs?: readonly IslandSpec[] } = {}): BuildResult {
  const specs = options.specs ?? IJAK_ISLANDS;
  const report: string[] = [];
  const used = new Set<string>();
  const islands: Island[] = [];
  const rings: { id: string; points: Pt[] }[] = [];
  const idOf = new Map<string, string>(); // 윤곽 섬 id → 후보 번호

  for (const spec of specs) {
    const c = cand.islands.find((i) => i.names.some((n) => n.id === spec.registryId));
    if (!c) throw new OutlineBuildError(`${spec.name}(${spec.registryId})에 붙은 섬 후보가 없습니다. geo:terrain을 같은 상자·땅 높이로 다시 돌려 보세요.`);
    if (c.clipped) throw new OutlineBuildError(`${spec.name}의 윤곽이 상자 가장자리에서 잘렸습니다. --size를 키워 다시 돌려 보세요.`);
    if (c.nameStatus === 'several' && c.names.filter((n) => n.relation === 'inside').length > 1) report.push(`주의: ${spec.name}의 후보 ${c.id}에는 대표점이 여럿 들어 있습니다(붙어 있는 섬일 수 있음).`);
    if (c.outline.length < 3) throw new OutlineBuildError(`${spec.name}의 윤곽 점이 3개보다 적습니다`);
    if (!isSimplePolygon(c.outline)) throw new OutlineBuildError(`${spec.name}의 윤곽이 스스로 겹칩니다`);
    used.add(c.id);
    idOf.set(spec.id, c.id);
    rings.push({ id: spec.id, points: c.outline });
    islands.push({
      id: spec.id,
      name: spec.name,
      outline: c.outline.map(toVec),
      beachTop: spec.beachTop,
      beachWidth: spec.beachWidth,
      coastRise: spec.coastRise,
      roughness: spec.roughness,
      inland: spec.inland,
      peaks: c.peaks.map(pk),
    });
    report.push(
      `${spec.name}: 점 ${c.outline.length}개, 넓이 ${(Math.abs(ringArea(c.outline)) / 1e6).toFixed(2)} ㎢, 봉우리 ${c.peaks.length}개(최고 ${c.peaks.length ? Math.max(...c.peaks.map((p) => pk(p).height)) : 0} 게임 m)${spec.viewOnly ? ' [바다에서 보는 섬]' : ''}`,
    );
  }

  // 목섬: 대표점은 이름이 붙은 후보(near) 또는 못 붙은 점 목록에 있다
  const named = cand.islands.flatMap((i) => i.names).find((n) => n.id === MOKSEOM.registryId);
  const lone = cand.unmatchedNames.find((n) => n.id === MOKSEOM.registryId);
  const rep: Pt | null = named ? [named.x, named.z] : lone ? [lone.x, lone.z] : null;
  if (!rep) throw new OutlineBuildError('목섬의 공식 대표점이 후보 파일에 없습니다(대표점 CSV가 있는 상태로 geo:terrain을 돌려야 합니다)');
  const parentRing = rings.find((r) => r.id === MOKSEOM.parentId);
  if (!parentRing) throw new OutlineBuildError(`목섬의 부모 섬(${MOKSEOM.parentId})이 윤곽에 없습니다`);
  const islet = planIslet(parentRing.points, rep, { gap: 200, a: 75, b: 55 });
  if (!isSimplePolygon(islet.outline)) throw new OutlineBuildError('목섬 윤곽이 스스로 겹칩니다');
  const isletPts: Pt[] = islet.outline.map((p) => [p[0], p[1]]);
  const mokseom: Island = {
    id: MOKSEOM.id,
    name: MOKSEOM.name,
    outline: islet.outline,
    beachTop: 3,
    beachWidth: 110,
    coastRise: 20,
    roughness: 0,
    peaks: [{ x: islet.center[0], z: islet.center[1], height: 8, radius: 95, power: 1.1 }],
  };
  // 목섬은 승봉도 다음에 둔다
  const at = islands.findIndex((i) => i.id === MOKSEOM.parentId);
  islands.splice(at + 1, 0, mokseom);
  rings.push({ id: MOKSEOM.id, points: isletPts });
  report.push(`목섬: 대표점에서 ${islet.shiftFromRep} m 바깥, 승봉도 해안과 ${islet.gap} m 떨어짐(규칙으로 놓음)`);

  const road = planRoad(parentRing.points, isletPts);

  const bigRx = 1800;
  const bigRz = 600;
  const big = placeBigSandbar(rings, PUL_DEUNG_BETWEEN, {
    rx: bigRx,
    rz: bigRz,
    target: 500,
    minGap: 350,
    minOuter: 120,
    range: { x0: -3000, x1: 2000, z0: 0, z1: 3000 },
    step: 100,
    rots: [-10, 0, 10],
    size: cand.size,
  });
  if (!big) throw new OutlineBuildError('풀등을 놓을 빈 자리를 찾지 못했습니다(섬 사이가 너무 좁음)');
  const pul: Sandbar = {
    id: 'pul-deung',
    name: '풀등',
    cx: big.cx,
    cz: big.cz,
    rx: bigRx,
    rz: bigRz,
    rotDeg: big.rotDeg,
    crest: -2,
    edge: -4.4,
    outer: -9.4,
    falloff: 0.7,
    noise: 0.1,
    edgeNoise: 0.06,
  };
  report.push(`풀등: 가운데 (${big.cx}, ${big.cz}), 기울기 ${big.rotDeg}°, 대이작도까지 ${big.distA} m, 사승봉도까지 ${big.distB} m(규칙으로 놓음)`);
  report.push(`목섬 바닷길: 길이 ${road.rx * 2} m, 방향 ${road.rotDeg}°`);

  const outline: Outline = {
    format: 'iiv-outline',
    version: 1,
    name: '대이작도 권역',
    size: cand.size,
    seabed: { depth: -9.2, noise: 1.1, noiseScale: 1100, noiseOffset: [5.2, 2.4] },
    islands,
    sandbars: [pul, road],
    notes: OUTLINE_NOTES.replace('{level}', String(cand.level)),
  };
  const errs = validateOutline(outline);
  if (errs.length) throw new OutlineBuildError('만든 윤곽이 형식 검사를 통과하지 못했습니다:\n - ' + errs.join('\n - '));

  const unusedCandidates = cand.islands.filter((i) => !used.has(i.id)).map((i) => i.id);
  if (unusedCandidates.length) report.push(`쓰지 않은 섬 후보: ${unusedCandidates.join(', ')}`);
  return { outline, report, info: { viewOnlyIds: specs.filter((s) => s.viewOnly).map((s) => s.id), islet, bigSandbar: big, unusedCandidates } };
}

/** 점 하나를 한 줄로 쓰는 JSON(편집기 저장 형식과 같다) */
export function stringifyOutline(o: Outline): string {
  const s = JSON.stringify(o, null, 1);
  return s.replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n';
}
