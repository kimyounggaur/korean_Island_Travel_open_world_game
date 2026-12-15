/**
 * 대이작도 권역 장소 파일(assets/terrain/ijak.places.json) 만들기.
 *
 * AI(Claude)가 윤곽(ijak.outline.json)을 읽고, '해안선에서 가까운 자리와 바다 쪽 방향'을 계산해 정한 제안이다.
 * 설계서는 선착장·관측 지점을 사람이 편집기 화면을 보며 정하라고 하므로, 이 파일은 첫 제안일 뿐이다.
 * 사람이 편집기(/tools/outline-editor.html)에서 자리를 보고 고친 뒤 이 파일의 숫자를 직접 바꾸면 된다.
 * 측량 좌표와 지도 그림은 쓰지 않았다(구상 발전안 9장 원칙).
 *
 * 쓰는 법:  npx tsx scripts/make-ijak-places.ts [윤곽 파일] [출력 파일]
 * 좌표는 '실제 크기 미터'(원점 = 권역 가운데, +x 동쪽, +z 남쪽), 방향은 방위각(0 = 북, 90 = 동)이다.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Island, Outline } from '../src/world/outline';
import { heightAt, signedDistance } from '../src/world/terrain-gen';
import { bearingDir, bearingTo, canSee, ellipsePoly, pierEnds, validatePlaces, type CardZone, type Pier, type PlaceLabel, type Places, type Viewpoint } from '../src/world/places';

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
// 뿌리는 해안선에서 10 m 안쪽, 바다 쪽 방향은 해안선의 바깥쪽 법선.
const PIER_HINTS: { id: string; name: string; island: string; x: number; z: number; len: number }[] = [
  { id: 'ijak-pier', name: '대이작 선착장', island: 'daeijakdo', x: -1640, z: -900, len: 120 },
  { id: 'keunpulan-pier', name: '큰풀안 부두', island: 'daeijakdo', x: -740, z: 30, len: 170 },
  { id: 'soijak-pier', name: '소이작 선착장', island: 'soijakdo', x: -1950, z: -1100, len: 90 },
  { id: 'seungbong-pier', name: '승봉도 선착장', island: 'seungbongdo', x: 2350, z: -500, len: 150 },
];
const piers: Pier[] = PIER_HINTS.map((h) => {
  const c = coastNear(isl(h.island), h.x, h.z);
  return { id: h.id, name: h.name, x: r(c.px - c.nx * 10), z: r(c.pz - c.nz * 10), len: h.len, dirDeg: r(c.bearing) };
});

// ───────────────────────── 배 출발점 ─────────────────────────
// 큰풀안 부두 끝에서 바다 쪽으로 100 m 이상 나가, 가장 낮은 썰물에도 배가 뜨는 깊은 곳(바닥 ≤ −5.3 m).
const kp = piers.find((p) => p.id === 'keunpulan-pier')!;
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

// 1) 큰풀안 앞 부표: 출발점 동쪽 250 m 안팎의 깊은 곳. 풀등 쪽을 본다.
let buoy = { x: start.x + 250, z: start.z };
for (let d = 250; d <= 450; d += 25) {
  if (H(start.x + d, start.z) <= DEEP && sees(start.x + d, start.z, 4, pul.cx, pul.cz)) {
    buoy = { x: start.x + d, z: start.z };
    break;
  }
}
// 2) 소이작도 풀등전망대: 동남쪽 끝 언덕 근처. 풀등 서쪽 가장자리를 본다.
const soLook = { x: r(pul.cx - pul.rx * 0.55), z: r(pul.cz - pul.rz * 0.3) };
const soView = findLookout(isl('soijakdo'), -2150, -1000, soLook.x, soLook.z, 8);
// 3) 승봉도 부두치 해변: 북쪽 해변에서 목섬 바닷길을 본다.
const mk = bar('mokseom-road');
const sbView = findLookout(isl('seungbongdo'), mk.cx, mk.cz + 110, mk.cx, mk.cz, 1.5, 150);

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
const labels: PlaceLabel[] = [];
for (const [id, name, lift] of [
  ['daeijakdo', '대이작도', 22],
  ['soijakdo', '소이작도', 22],
  ['seungbongdo', '승봉도', 22],
  ['mokseom', '목섬', 14],
] as const) {
  const [cx, cz] = centroid(isl(id).outline);
  if (signedDistance(isl(id).outline, cx, cz) < 30) throw new Error(`${name}의 이름표 자리가 섬 밖입니다`);
  labels.push({ name, x: r(cx), z: r(cz), lift });
}
labels.push({ name: '풀등', x: r(pul.cx), z: r(pul.cz), lift: 8, kind: 'bar' });

// ───────────────────────── 섬 카드 구역 ─────────────────────────
// 카드가 열리는 자리: 섬은 윤곽 다각형, 모래톱은 타원 둘레를 다각형으로 바꾼 것. 둘레에서 range(실제 m) 안이면 열린다.
// id는 src/data/island-facts.ts의 카드 id. 출발점이 대이작도 해안에서 300 m쯤 떨어져 있어 섬 range는 320 m로 둔다.
const ISLAND_RANGE = 320;
const BAR_RANGE = 300;
const barPoly = (id: string) => {
  const b = bar(id);
  return ellipsePoly(b.cx, b.cz, b.rx, b.rz, b.rotDeg);
};
const cards: CardZone[] = [
  { id: 'daeijak', range: ISLAND_RANGE, poly: isl('daeijakdo').outline.map(([x, z]) => [r(x), r(z)]) },
  { id: 'soijak', range: ISLAND_RANGE, poly: isl('soijakdo').outline.map(([x, z]) => [r(x), r(z)]) },
  { id: 'seungbong', range: ISLAND_RANGE, poly: isl('seungbongdo').outline.map(([x, z]) => [r(x), r(z)]) },
  { id: 'pul-deung', range: BAR_RANGE, poly: barPoly('pul-deung') },
  { id: 'mokseom-road', range: BAR_RANGE, poly: barPoly('mokseom-road') },
  { id: 'mokseom-road', range: BAR_RANGE, poly: isl('mokseom').outline.map(([x, z]) => [r(x), r(z)]) },
];

// ───────────────────────── 쓰기 ─────────────────────────
const places: Places = {
  format: 'iiv-places',
  version: 1,
  notes:
    '윤곽에서 계산한 첫 제안(AI). 선착장은 해안선 가까운 자리에서 바다 쪽으로, 출발점과 부표는 가장 낮은 썰물에도 배가 뜨는 깊은 곳, ' +
    '전망 지점은 대상이 보이는 자리로 골랐다. 사람이 편집기에서 보고 숫자를 직접 고쳐도 된다. 측량 좌표와 지도 그림은 쓰지 않았다.',
  start: { ...start, heading },
  piers,
  viewpoints,
  labels,
  cards,
};
const errs = validatePlaces(places, { size: outline.size });
if (errs.length) {
  console.error('만든 장소 파일이 검사를 통과하지 못했습니다:');
  for (const e of errs) console.error(' - ' + e);
  process.exit(1);
}
const row = (o: object) => '    ' + JSON.stringify(o);
const list = (a: object[]) => '[\n' + a.map(row).join(',\n') + '\n  ]';
const text =
  `{\n  "format": "iiv-places",\n  "version": 1,\n  "notes": ${JSON.stringify(places.notes)},\n` +
  `  "start": ${JSON.stringify(places.start)},\n` +
  `  "piers": ${list(places.piers)},\n  "viewpoints": ${list(places.viewpoints)},\n  "labels": ${list(places.labels)},\n` +
  `  "cards": ${list(cards)}\n}\n`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, text);

// 요약
console.log(`장소 파일을 만들었습니다: ${OUT}`);
for (const p of piers) {
  const e = pierEnds(p);
  console.log(`  선착장 ${p.name}: 뿌리 높이 ${H(p.x, p.z).toFixed(1)} m, 끝 바닥 ${H(e.x1, e.z1).toFixed(1)} m, 길이 ${p.len} m, 방위 ${p.dirDeg}°`);
}
console.log(`  출발점 (${start.x}, ${start.z}) 방위 ${heading}°, 바닥 ${H(start.x, start.z).toFixed(1)} m`);
for (const v of viewpoints) {
  console.log(`  관측 ${v.name}: (${v.x}, ${v.z}) 높이 ${H(v.x, v.z).toFixed(1)} m → 바라봄 (${v.lookX}, ${v.lookZ}) ${Math.round(Math.hypot(v.lookX - v.x, v.lookZ - v.z))} m`);
}
for (const c of cards) console.log(`  카드 구역 ${c.id}: 점 ${c.poly.length}개, 둘레에서 ${c.range} m`);
for (const l of labels) console.log(`  이름표 ${l.name}: (${l.x}, ${l.z}) 땅 높이 ${H(l.x, l.z).toFixed(1)} m`);
