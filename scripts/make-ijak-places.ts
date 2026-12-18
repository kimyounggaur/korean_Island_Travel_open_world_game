/**
 * 대이작도 권역 장소 파일(assets/terrain/ijak.places.json) 만들기.
 *
 * AI(Claude)가 윤곽(ijak.outline.json)을 읽고, '해안선에서 가까운 자리와 바다 쪽 방향'을 계산해 정한 제안이다.
 * 설계서는 선착장·관측 지점을 사람이 편집기 화면을 보며 정하라고 하므로, 이 파일은 첫 제안일 뿐이다.
 * 사람이 편집기(/tools/outline-editor.html)에서 자리를 보고 고친 뒤 이 파일의 숫자를 직접 바꾸면 된다.
 * 측량 좌표와 지도 그림은 쓰지 않았다(구상 발전안 9장 원칙).
 *
 * 윤곽이 코페르니쿠스 지형에서 딴 것(설계 05의 A-2)으로 바뀐 뒤로, 자리 어림(hint)은 새 윤곽 위의 자리로 다시 잡았다.
 * 또 '바다에서 보는 섬'(사승봉도·상공경도·금도·하공경도·벌안) 둘레에는 '내리지 않는 구역'을 둔다.
 *
 * 쓰는 법:  npx tsx scripts/make-ijak-places.ts [윤곽 파일] [출력 파일]
 * 좌표는 '실제 크기 미터'(원점 = 권역 가운데, +x 동쪽, +z 남쪽), 방향은 방위각(0 = 북, 90 = 동)이다.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Island, Outline } from '../src/world/outline';
import { buildGrid, heightAt, signedDistance } from '../src/world/terrain-gen';
import { HEIGHT_RANGE, Heightfield, decodeU16, encodeU16, type HeightfieldMeta } from '../src/world/heightfield';
import {
  bearingDir,
  bearingTo,
  canSee,
  distToPoly,
  ellipsePoly,
  pierEnds,
  validatePlaces,
  type CardZone,
  type NoLandingZone,
  type Breakwater,
  type Pier,
  type PlaceLabel,
  type Places,
  type Shelter,
  type Viewpoint,
  toGamePlaces,
} from '../src/world/places';
import { PROTOTYPE_MODEL } from '../src/tide/model';
import { checkHarborOnTerrain, findShelterSpot, shelterFootprintRange } from '../src/world/harbor';
import { planBreakwater, type BreakwaterHint } from './lib/harbor-hint';
import { IJAK_ISLANDS, MOKSEOM, NO_LANDING_MARGIN_M } from './lib/outline-from-dem';

const IN = process.argv[2] ?? 'assets/terrain/ijak.outline.json';
const OUT = process.argv[3] ?? 'assets/terrain/ijak.places.json';
const outline = JSON.parse(readFileSync(IN, 'utf8')) as Outline;
const isl = (id: string): Island => {
  const i = outline.islands.find((q) => q.id === id);
  if (!i) throw new Error(`섬 ${id}이(가) 윤곽에 없습니다`);
  return i;
};
const bar = (id: string) => {
  const b = outline.sandbars.find((q) => q.id === id);
  if (!b) throw new Error(`모래톱 ${id}이(가) 윤곽에 없습니다`);
  return b;
};
const H = (x: number, z: number) => heightAt(outline, x, z);
const r = (v: number) => Math.round(v);

/** 가까운 해안선 점과 바깥(바다 쪽) 방향 */
function coastNear(i: Island, x: number, z: number) {
  let best = { d: Infinity, px: 0, pz: 0 };
  const p = i.outline;
  for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
    const ex = p[a][0] - p[b][0];
    const ez = p[a][1] - p[b][1];
    const len2 = ex * ex + ez * ez;
    let u = len2 ? ((x - p[b][0]) * ex + (z - p[b][1]) * ez) / len2 : 0;
    u = Math.max(0, Math.min(1, u));
    const px = p[b][0] + ex * u;
    const pz = p[b][1] + ez * u;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, px, pz };
  }
  const e = 6;
  const gx = signedDistance(p, best.px + e, best.pz) - signedDistance(p, best.px - e, best.pz);
  const gz = signedDistance(p, best.px, best.pz + e) - signedDistance(p, best.px, best.pz - e);
  const l = Math.hypot(gx, gz) || 1;
  const nx = -gx / l;
  const nz = -gz / l;
  return { px: best.px, pz: best.pz, nx, nz, bearing: bearingTo(0, 0, nx, nz) };
}

// ───────────────────────── 선착장 ─────────────────────────
// 뿌리는 해안선에서 10 m 안쪽, 바다 쪽 방향은 해안선의 바깥쪽 법선. 어림 자리(x, z)는 새 윤곽 위에서 잡은 것이고, 가장 가까운 해안선 점으로 붙는다.
//  - 대이작 선착장: 서쪽 덩어리 북쪽 해안의 안쪽으로 파인 포구 자리
//  - 소이작 선착장: 대이작도와 마주 보는 동쪽 끝의 갈고리 해안
//  - 승봉도 선착장: 대이작도 쪽을 향한 서북쪽 덩어리 해안
// 큰풀안은 부두가 아니라 해변이라(설계 09의 F-1) 선착장 목록에 없다. 아래 KEUNPULAN_ANCHOR는 출발점과 부표를 옛 자리에 두려는 계산용 기준점이다.
const PIER_HINTS: { id: string; name: string; island: string; x: number; z: number; len: number }[] = [
  { id: 'ijak-pier', name: '대이작 선착장', island: 'daeijakdo', x: -1500, z: -1000, len: 120 },
  { id: 'soijak-pier', name: '소이작 선착장', island: 'soijakdo', x: -2500, z: -1250, len: 90 },
  { id: 'seungbong-pier', name: '승봉도 선착장', island: 'seungbongdo', x: 2200, z: -800, len: 150 },
];
/** 해안선에 붙여 뿌리와 방위를 정한다(선착장과 같은 방법). 큰풀안 기준점도 이 방법으로 지금과 같은 자리에 붙는다. */
const attach = (h: { id: string; name: string; island: string; x: number; z: number; len: number }): Pier => {
  const c = coastNear(isl(h.island), h.x, h.z);
  return { id: h.id, name: h.name, x: r(c.px - c.nx * 10), z: r(c.pz - c.nz * 10), len: h.len, dirDeg: r(c.bearing) };
};
const piers: Pier[] = PIER_HINTS.map(attach);

// 큰풀안 해변 앞 기준점: 풀등을 마주 보는 남쪽 큰 만의 북쪽 기슭. 장소 파일의 선착장으로 내보내지 않고 출발점·부표 계산에만 쓴다.
const KEUNPULAN_ANCHOR = { id: 'keunpulan-anchor', name: '큰풀안 해변 앞 기준점', island: 'daeijakdo', x: -700, z: -350, len: 170 };

// ───────────────────────── 배 출발점 ─────────────────────────
// 큰풀안 해변 앞 기준점의 끝에서 바다 쪽으로 100 m 이상 나가, 가장 낮은 썰물에도 배가 뜨는 깊은 곳(바닥 ≤ −5.3 m).
const kp = attach(KEUNPULAN_ANCHOR);
const kpEnd = pierEnds(kp);
const [kdx, kdz] = bearingDir(kp.dirDeg);
const DEEP = -5.3;
let start = { x: kpEnd.x1, z: kpEnd.z1 };
for (let d = 100; d <= 500; d += 20) {
  const x = kpEnd.x1 + kdx * d;
  const z = kpEnd.z1 + kdz * d;
  if (H(x, z) <= DEEP) {
    start = { x: r(x), z: r(z) };
    break;
  }
}
const pul = bar('pul-deung');
const heading = r(bearingTo(start.x, start.z, pul.cx, pul.cz));

// ───────────────────────── 관측 지점 ─────────────────────────
/** 눈높이에서 바라볼 자리까지 지형이 가리지 않는지(src/world/places.ts의 canSee) */
const sees = (x: number, z: number, eye: number, tx: number, tz: number) => canSee(H, x, z, eye, tx, tz);

/** 어림 자리(hint) 가까이에서, 섬 안쪽이고 일정 높이 이상이며 대상이 가리지 않는 가장 가까운 자리 */
function findLookout(island: Island, hx: number, hz: number, tx: number, tz: number, minH: number, radius = 500) {
  let best: { x: number; z: number; d: number } | null = null;
  for (let dx = -radius; dx <= radius; dx += 20)
    for (let dz = -radius; dz <= radius; dz += 20) {
      const x = hx + dx;
      const z = hz + dz;
      const d = Math.hypot(dx, dz);
      if (d > radius || (best && d >= best.d)) continue;
      if (signedDistance(island.outline, x, z) < 15) continue;
      if (H(x, z) < minH) continue;
      if (!sees(x, z, 1.8, tx, tz)) continue;
      best = { x, z, d };
    }
  if (!best) throw new Error(`${island.name}에서 대상이 보이는 자리를 찾지 못했습니다`);
  return { x: r(best.x), z: r(best.z) };
}

// 1) 큰풀안 앞 부표: 출발점에서 150~500 m 떨어진 깊은 곳(250 m에 가까운 자리). 풀등이 보여야 하고,
//    대이작도 카드가 열리는 거리(ISLAND_RANGE) 안쪽이어야 부표에 서도 카드가 닫히지 않는다.
const ISLAND_RANGE = 320;
const BUOY_CARD_MARGIN = 20;
let buoy: { x: number; z: number; off: number } | null = null;
for (let dx = -500; dx <= 500; dx += 10)
  for (let dz = -500; dz <= 500; dz += 10) {
    const d = Math.hypot(dx, dz);
    if (d < 150 || d > 500) continue;
    const x = start.x + dx;
    const z = start.z + dz;
    const off = Math.abs(d - 250);
    if (buoy && off >= buoy.off) continue;
    if (H(x, z) > DEEP) continue;
    if (-signedDistance(isl('daeijakdo').outline, x, z) > ISLAND_RANGE - BUOY_CARD_MARGIN) continue; // 해안에서 멀면 카드가 닫힌다
    if (!sees(x, z, 4, pul.cx, pul.cz)) continue;
    buoy = { x: r(x), z: r(z), off };
  }
if (!buoy) throw new Error('출발점 둘레에서 풀등이 보이고 대이작도 카드가 열리는 깊은 자리를 찾지 못했습니다(부표)');
// 2) 소이작도 풀등전망대: 남쪽 비탈 쪽 언덕 근처. 풀등 서쪽 가장자리를 본다.
const soLook = { x: r(pul.cx - pul.rx * 0.55), z: r(pul.cz - pul.rz * 0.3) };
const soView = findLookout(isl('soijakdo'), -2700, -1600, soLook.x, soLook.z, 8, 600);
// 3) 승봉도 부두치 해변: 목섬 바닷길의 승봉도 쪽 끝 바로 안쪽 해변에서 바닷길을 본다.
const mk = bar('mokseom-road');
const mkAng = (mk.rotDeg * Math.PI) / 180;
const mkU: [number, number] = [Math.cos(mkAng), Math.sin(mkAng)];
const mkEnds: [number, number][] = [
  [mk.cx - mkU[0] * mk.rx, mk.cz - mkU[1] * mk.rx],
  [mk.cx + mkU[0] * mk.rx, mk.cz + mkU[1] * mk.rx],
];
mkEnds.sort((a, b) => signedDistance(isl('seungbongdo').outline, b[0], b[1]) - signedDistance(isl('seungbongdo').outline, a[0], a[1]));
// 바닷길은 승봉도 해안 안쪽 40 m까지 덮으므로, 그 끝(landEnd)이 곧 해안 바로 안쪽이다. 거기서 가장 가까운, 해안에서 15 m 넘게 들어간 낮은 자리
const landEnd = mkEnds[0];
const sbView = findLookout(isl('seungbongdo'), landEnd[0], landEnd[1], mk.cx, mk.cz, 1.5, 120);

const viewpoints: Viewpoint[] = [
  { id: 'buoy-keunpulan', name: '큰풀안 앞 관측 부표', x: buoy.x, z: buoy.z, lookX: r(pul.cx), lookZ: r(pul.cz) },
  { id: 'soijak-lookout', name: '소이작도 풀등전망대', x: soView.x, z: soView.z, lookX: soLook.x, lookZ: soLook.z },
  { id: 'seungbong-beach', name: '승봉도 부두치 해변', x: sbView.x, z: sbView.z, lookX: r(mk.cx), lookZ: r(mk.cz), lowLevel: -0.9, highLevel: 1.5 },
];

// ───────────────────────── 섬 이름표 ─────────────────────────
function centroid(poly: [number, number][]): [number, number] {
  let a = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    a += f;
    cx += (poly[j][0] + poly[i][0]) * f;
    cz += (poly[j][1] + poly[i][1]) * f;
  }
  return [cx / (3 * a), cz / (3 * a)];
}
/**
 * 이름표를 놓을 섬 안쪽 자리: 무게중심이 해안에서 충분히(30 m) 안쪽이면 그 자리,
 * 굽은 섬이라 무게중심이 바깥이거나 해안에 붙으면 해안에서 가장 먼 자리(격자 10 m 탐색)를 쓴다.
 */
function labelSpot(i: Island): { x: number; z: number; d: number } {
  const [cx, cz] = centroid(i.outline);
  const dc = signedDistance(i.outline, cx, cz);
  if (dc >= 30) return { x: cx, z: cz, d: dc };
  const xs = i.outline.map((p) => p[0]);
  const zs = i.outline.map((p) => p[1]);
  let best = { x: cx, z: cz, d: dc };
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 10)
    for (let z = Math.min(...zs); z <= Math.max(...zs); z += 10) {
      const d = signedDistance(i.outline, x, z);
      if (d > best.d) best = { x, z, d };
    }
  return best;
}
const labels: PlaceLabel[] = [];
const LABEL_LIFT: Record<string, number> = { daeijakdo: 22, soijakdo: 22, seungbongdo: 22, [MOKSEOM.id]: 14 };
for (const island of outline.islands) {
  const spot = labelSpot(island);
  if (spot.d < 15) throw new Error(`${island.name}의 이름표 자리가 섬 밖이거나 해안에 붙었습니다`);
  // '바다에서 보는 섬' 이름표는 큰 세 섬보다 조금 낮게
  labels.push({ name: island.name, x: r(spot.x), z: r(spot.z), lift: LABEL_LIFT[island.id] ?? 16 });
}
labels.push({ name: '풀등', x: r(pul.cx), z: r(pul.cz), lift: 8, kind: 'bar' });

// ───────────────────────── 섬 카드 구역 ─────────────────────────
// 카드가 열리는 자리: 섬은 윤곽 다각형, 모래톱은 타원 둘레를 다각형으로 바꾼 것. 둘레에서 range(실제 m) 안이면 열린다.
// id는 src/data/island-facts.ts의 카드 id. 출발점이 대이작도 해안에서 300 m 안쪽에 있어 섬 range는 320 m로 둔다.
const BAR_RANGE = 300;
const barPoly = (id: string) => {
  const b = bar(id);
  return ellipsePoly(b.cx, b.cz, b.rx, b.rz, b.rotDeg);
};
const ring = (id: string): [number, number][] => isl(id).outline.map(([x, z]) => [r(x), r(z)]);
const cards: CardZone[] = [
  { id: 'daeijak', range: ISLAND_RANGE, poly: ring('daeijakdo') },
  { id: 'soijak', range: ISLAND_RANGE, poly: ring('soijakdo') },
  { id: 'seungbong', range: ISLAND_RANGE, poly: ring('seungbongdo') },
  { id: 'pul-deung', range: BAR_RANGE, poly: barPoly('pul-deung') },
  { id: 'mokseom-road', range: BAR_RANGE, poly: barPoly('mokseom-road') },
  { id: 'mokseom-road', range: BAR_RANGE, poly: ring(MOKSEOM.id) },
];

// ───────────────────────── 내리지 않는 구역 ─────────────────────────
// '④ 바다에서 보는 섬': 배로 다가가 보기만 하고 [내리기]는 나오지 않는다. 섬 윤곽 둘레 NO_LANDING_MARGIN_M(실제 m) 안.
const noLanding: NoLandingZone[] = IJAK_ISLANDS.filter((s) => s.viewOnly).map((s) => ({ id: s.id, name: s.name, margin: NO_LANDING_MARGIN_M, poly: ring(s.id) }));

// ───────────────────────── 방파제 ─────────────────────────
// 항구 상세 설계서 9-1: 사람이 지도에서 어림잡은 값(부록 A)을 꺾은선으로 바꾼다. 단위는 실제 m이고, 실제 위도·경도는 어디에도 쓰지 않는다.
// 모든 자리는 사람이 편집기에서 보고 맞다고 하기 전의 '제안'(p: true)이다.
//  - 대이작항: 여객선 선착장 동쪽 약 110 m에서 시작해 북동쪽(진북 기준 약 56도)으로 약 130 m 뻗는 곧은 방파제(꺾임 없음).
//    항공영상에서 구조물 중심선을 따라 어림 잰 값이고 준공도면 치수가 아니다. 테트라포드는 사진에서 뚜렷하게 보이지 않아 '없음'으로 시작하고,
//    확인되면 `armor`만 바꾼다. 등대는 바다 쪽 끝의 초록 불빛(5초에 한 번)이다.
const HIGH_WATER = PROTOTYPE_MODEL.z0 + PROTOTYPE_MODEL.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0);
const BREAKWATER_HINTS: BreakwaterHint[] = [
  {
    id: 'daeijak-bw',
    name: '대이작항 방파제',
    pier: 'ijak-pier',
    startBearing: '동',
    startDist: 110,
    dirDeg: 56,
    len: 130,
    armor: 'none',
    light: { color: 'green', sec: 5 },
  },
  // 승봉리항과 벌안항은 사람이 값을 주지 않아(표의 칸이 모두 '미확인') 사용자가 '어림으로 놓음'(결정 4의 다)을 골랐다(2026-12-18).
  // AI가 지형만 보고 정한 어림이고 실제 구조물의 자리가 아니다. 어림 규칙(설계서 10장 F-4-2): 기준 선착장 뿌리에서 선착장 방향에 직각으로
  // 옆으로 간 곳에서 시작해 선착장과 나란히(벗어남 20도 이하) 바다 쪽으로 뻗고, 선착장 선과의 사이가 80~160 m이고, 모양·지형 검사가
  // 오류 0·경고 0이며, 방파제 선 둘레 40 m 안에서 높은 물에 2 m 넘게 잠기는 자리의 비율이 가장 큰 후보를 고른다. 길이는 승봉리항 100 m(어림),
  // 벌안항 70 m(표에 적힌 신설 계획 길이). 테트라포드는 모르니 '없음', 등대는 설치·점등이 확인되지 않아 두지 않는다.
  {
    id: 'seungbong-bw',
    name: '승봉리항 방파제',
    pier: 'seungbong-pier',
    startBearing: 200,
    startDist: 80,
    dirDeg: 290,
    len: 100,
    armor: 'none',
  },
  {
    id: 'beoran-bw',
    name: '벌안항 방파제',
    pier: 'soijak-pier',
    startBearing: 308,
    startDist: 120,
    dirDeg: 38,
    len: 70,
    armor: 'none',
  },
];
const breakwaters: Breakwater[] = [];
const bwReports: ReturnType<typeof planBreakwater>['report'][] = [];
for (const hint of BREAKWATER_HINTS) {
  const pier = piers.find((q) => q.id === hint.pier);
  if (!pier) throw new Error(`방파제 ${hint.id}의 기준 선착장 ${hint.pier}이(가) 없습니다`);
  try {
    const plan = planBreakwater(hint, pier, H, HIGH_WATER);
    breakwaters.push(plan.breakwater);
    bwReports.push(plan.report);
  } catch (e) {
    console.error(`방파제 ${hint.id}을(를) 만들지 못해 멈춥니다: ${(e as Error).message}`);
    process.exit(1);
  }
}

// ───────────────────────── 대합실 ─────────────────────────
// 항구 상세 설계서 9-2(F-4-3): 기준 선착장의 뿌리 둘레에서 늘 마르고 가장 평평한 자리를 `findShelterSpot`이 찾는다. 앞면은 선착장 뿌리를 본다.
// 대합실이 실제로 있는지, 어느 쪽에 있는지는 확인하지 못했다(부록 A의 칸이 '모름'·'미확인'이거나 쪽을 모른다). 그래서 세 곳 모두
// AI가 지형만 보고 놓은 제안(p: true)이고, 사람이 알려 준 자리가 생기면 `around`(실제 m)에 적어 그 둘레 15 m 안만 훑게 한다.
// 소이작은 여객선이 닿는 큰말 쪽 선착장(soijak-pier) 곁이며 벌안항 쪽이 아니다.
interface ShelterHint {
  id: string;
  /** 화면 이름표에 쓰는 글 */
  name: string;
  /** 자리를 찾을 때 기준으로 삼는 선착장의 id */
  pier: string;
  /** (선택) 사람이 자리를 알려 준 경우의 실제 m 좌표. 있으면 그 둘레 15 m만 훑는다 */
  around?: { x: number; z: number };
}
const SHELTER_HINTS: ShelterHint[] = [
  { id: 'daeijak-sh', name: '대합실', pier: 'ijak-pier' },
  { id: 'seungbong-sh', name: '대합실', pier: 'seungbong-pier' },
  { id: 'soijak-sh', name: '대합실', pier: 'soijak-pier' },
];
const GAME_SCALE = 0.25;

// ───────────────────────── 쓰기 ─────────────────────────
const places: Places = {
  format: 'iiv-places',
  version: 1,
  notes:
    '윤곽에서 계산한 첫 제안(AI). 선착장은 해안선 가까운 자리에서 바다 쪽으로 놓은 세 곳이다(큰풀안은 부두로 확인되지 않은 해변이라 선착장을 두지 않았다). ' +
    '출발점과 부표는 큰풀안 해변 앞의 기준점에서 바다 쪽으로, 가장 낮은 썰물에도 배가 뜨는 깊은 곳을 골랐고, ' +
    '전망 지점은 대상이 보이는 자리로 골랐다. 내리지 않는 구역은 바다에서 보는 섬 다섯 곳의 둘레 ' +
    `${NO_LANDING_MARGIN_M} m다. 사람이 편집기에서 보고 숫자를 직접 고쳐도 된다. 측량 좌표와 지도 그림은 쓰지 않았다. ` +
    '방파제(대이작항)는 사람이 항공영상을 보고 어림잡은 방위와 거리를 선착장 기준으로 옮긴 제안(p)이다. ' +
    '승봉리항과 벌안항의 방파제는 사람이 값을 주지 않아 AI가 지형만 보고 선착장 옆에 어림으로 놓은 제안(p)이고 실제 자리와 다를 수 있다. ' +
    '대합실 세 곳(선착장마다 하나)은 선착장 뿌리 둘레에서 늘 마르고 가장 평평한 자리를 AI가 계산해 놓은 제안(p)이며, 실제 건물이 있는지와 자리는 확인하지 못했다.',
  start: { ...start, heading },
  piers,
  viewpoints,
  labels,
  cards,
  noLanding,
  breakwaters,
  shelters: [],
};
// 대합실 자리 찾기(9-2). 찾는 일은 게임 m(실제 × 0.25)에서 하고, 고른 자리는 실제 m로 되돌려 1 m로 반올림해 적는다.
const gameBase = toGamePlaces(places, GAME_SCALE);
// 게임이 읽는 땅 높이는 scripts/build-terrain.ts가 만드는 높이 지형(512×512, 16비트로 줄인 값)이다. 대합실은 발자국 높이 차를 0.5 m 격자로 재고
// 늘 마른지(0.27 m 여유)를 보는 자리라 윤곽에서 바로 계산한 값이 아니라 같은 방법으로 만든 그 지형으로 고른다(미리보기 H와 조금 다르다).
const TERRAIN_N = 512;
const terrainGrid = buildGrid(outline, TERRAIN_N, GAME_SCALE);
const terrainMeta: HeightfieldMeta = {
  format: 'iiv-heightfield',
  version: 1,
  name: outline.name,
  n: TERRAIN_N,
  size: outline.size * GAME_SCALE,
  realSize: outline.size,
  scale: GAME_SCALE,
  hmin: HEIGHT_RANGE.hmin,
  hmax: HEIGHT_RANGE.hmax,
  source: IN,
  sandbars: [],
};
const terrainHf = new Heightfield(terrainMeta, decodeU16(encodeU16(terrainGrid, HEIGHT_RANGE.hmin, HEIGHT_RANGE.hmax), HEIGHT_RANGE.hmin, HEIGHT_RANGE.hmax));
const gameGround = (x: number, z: number): number => terrainHf.heightAt(x, z);
const shelters: Shelter[] = [];
const shReports: { id: string; range: number; flat: boolean; fromRoot: number; ground: number }[] = [];
for (const hint of SHELTER_HINTS) {
  const pier = gameBase.piers.find((q) => q.id === hint.pier);
  if (!pier) throw new Error(`대합실 ${hint.id}의 기준 선착장 ${hint.pier}이(가) 없습니다`);
  const spot = findShelterSpot(pier, gameGround, {
    highWater: HIGH_WATER,
    breakwaters: gameBase.breakwaters ?? [],
    ...(hint.around ? { around: { x: hint.around.x * GAME_SCALE, z: hint.around.z * GAME_SCALE } } : {}),
  });
  if (!spot) {
    console.error(`대합실 ${hint.id}을(를) 놓을 자리를 못 찾아 멈춥니다(선착장 ${hint.pier} 둘레에 늘 마른 땅이 없음)`);
    process.exit(1);
  }
  const sh: Shelter = { id: hint.id, name: hint.name, x: Math.round(spot.x / GAME_SCALE), z: Math.round(spot.z / GAME_SCALE), dirDeg: Math.round(spot.dirDeg) % 360, p: true };
  shelters.push(sh);
  // 반올림한 자리에서 다시 잰 값을 보고한다
  const g = { ...sh, x: sh.x * GAME_SCALE, z: sh.z * GAME_SCALE };
  const r = shelterFootprintRange(gameGround, g);
  shReports.push({ id: sh.id, range: r.range, flat: r.range <= 1.2, fromRoot: Math.hypot(g.x - pier.x, g.z - pier.z), ground: gameGround(g.x, g.z) });
}
places.shelters = shelters;
const errs = validatePlaces(places, { size: outline.size });
if (errs.length) {
  console.error('만든 장소 파일이 검사를 통과하지 못했습니다:');
  for (const e of errs) console.error(' - ' + e);
  process.exit(1);
}
// 지형과 맞는지 미리 본다(3-3). 진짜 검사는 지형을 만들 때(scripts/build-terrain.ts)에 방금 만든 지형으로 한다. 여기서는 같은 윤곽의 땅 높이 함수를 게임 좌표로 감싸 넘긴다.
const harborCheck = checkHarborOnTerrain(toGamePlaces(places, GAME_SCALE), gameGround, { highWater: HIGH_WATER });
for (const w of harborCheck.warnings) console.warn(' ! 경고: ' + w);
if (harborCheck.errors.length) {
  console.error('방파제가 지형과 맞지 않아 아무 파일도 만들지 않았습니다:');
  for (const e of harborCheck.errors) console.error(' - ' + e);
  process.exit(1);
}
const row = (o: object) => '    ' + JSON.stringify(o);
const list = (a: object[]) => '[\n' + a.map(row).join(',\n') + '\n  ]';
const text =
  `{\n  "format": "iiv-places",\n  "version": 1,\n  "notes": ${JSON.stringify(places.notes)},\n` +
  `  "start": ${JSON.stringify(places.start)},\n` +
  `  "piers": ${list(places.piers)},\n  "viewpoints": ${list(places.viewpoints)},\n  "labels": ${list(places.labels)},\n` +
  `  "cards": ${list(cards)},\n  "noLanding": ${list(noLanding)},\n  "breakwaters": ${list(breakwaters)},\n  "shelters": ${list(shelters)}\n}\n`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, text);

// 요약
console.log(`장소 파일을 만들었습니다: ${OUT}`);
for (const p of piers) {
  const e = pierEnds(p);
  console.log(`  선착장 ${p.name}: 뿌리 높이 ${H(p.x, p.z).toFixed(1)} m, 끝 바닥 ${H(e.x1, e.z1).toFixed(1)} m, 길이 ${p.len} m, 방위 ${p.dirDeg}°`);
}
{
  const e = pierEnds(kp);
  console.log(`  (선착장 아님) ${kp.name}: 뿌리 높이 ${H(kp.x, kp.z).toFixed(1)} m, 끝 바닥 ${H(e.x1, e.z1).toFixed(1)} m, 길이 ${kp.len} m, 방위 ${kp.dirDeg}° — 출발점·부표 계산에만 씀`);
}
console.log(`  출발점 (${start.x}, ${start.z}) 방위 ${heading}°, 바닥 ${H(start.x, start.z).toFixed(1)} m, 풀등 가운데까지 ${Math.round(Math.hypot(pul.cx - start.x, pul.cz - start.z))} m`);
const toIsland = (id: string) => Math.round(distToPoly(ring(id), start.x, start.z));
console.log(`  출발점에서 대이작도 해안까지 ${toIsland('daeijakdo')} m (카드 구역 ${ISLAND_RANGE} m 안이어야 함)`);
for (const v of viewpoints) {
  console.log(`  관측 ${v.name}: (${v.x}, ${v.z}) 높이 ${H(v.x, v.z).toFixed(1)} m → 바라봄 (${v.lookX}, ${v.lookZ}) ${Math.round(Math.hypot(v.lookX - v.x, v.lookZ - v.z))} m`);
}
for (const c of cards) console.log(`  카드 구역 ${c.id}: 점 ${c.poly.length}개, 둘레에서 ${c.range} m`);
for (const l of labels) console.log(`  이름표 ${l.name}: (${l.x}, ${l.z}) 땅 높이 ${H(l.x, l.z).toFixed(1)} m`);
for (const [i, b] of breakwaters.entries()) {
  const q = bwReports[i];
  console.log(`  방파제 ${b.id}: 점 ${b.pts.map((t) => `(${t[0]}, ${t[1]})`).join(' → ')}, 전체 ${Math.round(q.totalLen)} m, 뿌리 땅 ${q.rootGround.toFixed(1)} m(물가에서 ${q.rootInland} m 안쪽${q.noStep ? ', 뿌리 한 단 없음' : ''}), 머리 땅 ${q.headGround.toFixed(1)} m, 어림 시작점이 ${q.startWasLand ? '뭍' : '바다'}였고 물가까지 ${q.shoreMoved} m, 테트라포드 ${b.armor}, 등대 ${b.light ? `${b.light.color} ${b.light.sec}초` : '없음'}`);
}
for (const q of shReports) console.log(`  대합실 ${q.id}: 발자국 높이 차 ${q.range.toFixed(2)} m(${q.flat ? '평지' : '받침 위'}), 선착장 뿌리에서 ${q.fromRoot.toFixed(1)} m(게임 m), 가운데 땅 ${q.ground.toFixed(2)} m`);
console.log(`  지형 검사(미리): 오류 ${harborCheck.errors.length}, 경고 ${harborCheck.warnings.length}`);
for (const q of noLanding) console.log(`  내리지 않는 구역 ${q.name}: 점 ${q.poly.length}개, 둘레에서 ${q.margin} m`);
