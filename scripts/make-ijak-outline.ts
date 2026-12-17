/**
 * [옛 모형] 대이작도 권역의 옛 손그림 윤곽 파일 만들기.
 *
 * 지금의 윤곽(assets/terrain/ijak.outline.json)은 이 스크립트가 아니라 코페르니쿠스 지형에서 따는 `npm run geo:outline`이 만든다(설계 05의 A-2).
 * 이 스크립트는 옛 모형을 다시 만들어 비교할 때만 쓰고, 기본 출력은 옛 모형 보관 자리(assets/terrain/old/ijak-handdrawn.outline.json)다.
 * 아래 설명은 옛 모형을 만들 때의 것이다.
 *
 * 이 윤곽은 AI(Claude)가 일반 지식과 공개 설명(한국민족문화대백과 등)에서 읽은
 * "섬의 위치 관계, 대략의 길이·면적, 산 높이"만 보고 손으로 조절점을 찍어 만든 '닮게 만든 모형'이다.
 * 측량 자료, 지도 그림, 위도·경도를 쓰지 않았다(구상 발전안 9장 원칙 1~3).
 * 사람이 윤곽 편집기(/tools/outline-editor.html)에서 열어 다듬는 것을 전제로 한다.
 *
 * 쓰는 법:  npx tsx scripts/make-ijak-outline.ts [출력 파일]
 * 좌표는 '실제 크기 미터'이고 원점은 권역 한가운데, x는 동쪽, z는 남쪽이 +다.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fbm } from '../src/world/noise';
import { signedDistance } from '../src/world/terrain-gen';
import { validateOutline, type Island, type Outline, type Peak, type Sandbar, type Vec2 } from '../src/world/outline';

const OUT = process.argv[2] ?? 'assets/terrain/old/ijak-handdrawn.outline.json';

/** 설계 좌표 → 권역 좌표(그룹 전체를 권역 가운데로 옮김) */
const SHIFT: Vec2 = [-190, -400];

// ───────────────────────── 조절점(설계 좌표, 시계 방향) ─────────────────────────

/** 대이작도: 동서로 긴 섬(약 3.3 km). 서쪽 끝 북쪽 해안에 선착장 포구, 남쪽 해안에 큰풀안·작은풀안, 동쪽 끝에 계남 */
const DAEIJAK: Vec2[] = [
  [-1800, -120], [-1760, -300], [-1620, -440], [-1450, -500], [-1300, -470], [-1150, -560],
  [-950, -650], [-700, -690], [-450, -640], [-200, -590], [50, -620], [300, -690],
  [550, -650], [800, -560], [1050, -470], [1250, -420], [1450, -340], [1530, -180],
  [1500, -30], [1400, 90], [1200, 160], [1000, 230], [780, 260], [600, 330],
  [420, 400], [220, 390], [60, 330], [-120, 330], [-300, 400], [-500, 440],
  [-700, 400], [-900, 330], [-1100, 280], [-1300, 200], [-1500, 120], [-1700, 40],
];

/** 소이작도: 대이작도의 북서쪽, 동서로 긴 섬(약 2.5 km). 동쪽 끝이 대이작도와 좁은 해협을 이룬다 */
const SOIJAK: Vec2[] = [
  [-1530, -800], [-1620, -980], [-1800, -1090], [-2000, -1180], [-2250, -1260], [-2500, -1330],
  [-2750, -1400], [-3000, -1480], [-3250, -1520], [-3500, -1480], [-3750, -1390], [-3950, -1260],
  [-4080, -1090], [-4020, -950], [-3850, -890], [-3600, -880], [-3350, -870], [-3100, -850],
  [-2850, -800], [-2600, -770], [-2350, -745], [-2150, -720], [-1950, -690], [-1800, -690],
  [-1650, -720],
];

/** 승봉도: 대이작도의 동쪽(약 1 km 건너). 남쪽 해안에 긴 모래 해변, 북쪽 해안 모래 해변 끝에 목섬 */
const SEUNGBONG: Vec2[] = [
  [2520, -250], [2560, -430], [2700, -560], [2900, -680], [3100, -800], [3250, -870],
  [3450, -880], [3650, -820], [3850, -760], [4050, -700], [4250, -620], [4400, -480],
  [4460, -300], [4430, -100], [4350, 80], [4250, 240], [4100, 380], [3900, 470],
  [3700, 520], [3500, 540], [3300, 540], [3100, 520], [2900, 470], [2740, 380],
  [2620, 230], [2540, 50],
];

/** 목섬: 승봉도 북쪽 해변 앞의 작은 섬. 물이 빠지면 걸어서 건너간다 */
const MOKSEOM: Vec2[] = [
  [3170, -1165], [3215, -1210], [3290, -1225], [3360, -1195], [3375, -1140], [3330, -1090],
  [3250, -1075], [3190, -1105],
];

// ───────────────────────── 곡선 만들기 ─────────────────────────

function catmull(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (k: 0 | 1) =>
    0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
  return [f(0), f(1)];
}

/** 닫힌 조절점을 부드러운 곡선으로 바꾸고, 해안선이 자연스럽게 흔들리도록 법선 방향으로 조금 밀어 준다 */
function smoothClosed(ctrl: Vec2[], step: number, wiggle: number, wiggleBig: number, seed: number): Vec2[] {
  const n = ctrl.length;
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n];
    const p3 = ctrl[(i + 2) % n];
    const k = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let s = 0; s < k; s++) pts.push(catmull(p0, p1, p2, p3, s / k));
  }
  if (wiggle <= 0 && wiggleBig <= 0) return pts;
  const m = pts.length;
  const out: Vec2[] = [];
  let arc = 0;
  for (let i = 0; i < m; i++) {
    const a = pts[(i - 1 + m) % m];
    const b = pts[(i + 1) % m];
    const tx = b[0] - a[0];
    const tz = b[1] - a[1];
    const tl = Math.hypot(tx, tz) || 1;
    const off = wiggle * fbm(arc / 150 + seed, seed * 1.7) + wiggleBig * fbm(arc / 520 + seed * 0.7, seed * 2.3 + 11);
    out.push([pts[i][0] + (-tz / tl) * off, pts[i][1] + (tx / tl) * off]);
    const nx = pts[(i + 1) % m];
    arc += Math.hypot(nx[0] - pts[i][0], nx[1] - pts[i][1]);
  }
  return out;
}

/** 거의 일직선인 점을 덜어 낸다(허용 오차 tol m) */
function simplify(poly: Vec2[], tol: number): Vec2[] {
  const p = poly.slice();
  let i = 0;
  while (i < p.length && p.length > 8) {
    const a = p[(i - 1 + p.length) % p.length];
    const c = p[i];
    const b = p[(i + 1) % p.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len = Math.hypot(ex, ez) || 1;
    const dist = Math.abs((c[0] - a[0]) * ez - (c[1] - a[1]) * ex) / len;
    if (dist < tol) p.splice(i, 1);
    else i++;
  }
  return p;
}

const area = (poly: Vec2[]) => {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(s) / 2;
};
const perimeter = (poly: Vec2[]) => poly.reduce((s, p, i) => s + Math.hypot(p[0] - poly[(i + 1) % poly.length][0], p[1] - poly[(i + 1) % poly.length][1]), 0);
const shift = (p: Vec2): Vec2 => [Math.round((p[0] + SHIFT[0]) * 10) / 10, Math.round((p[1] + SHIFT[1]) * 10) / 10];

/** 두 다각형 해안선 사이의 가장 가까운 거리(m) */
function gap(a: Vec2[], b: Vec2[]): number {
  let best = Infinity;
  for (const p of a) best = Math.min(best, Math.abs(signedDistance(b, p[0], p[1])));
  for (const p of b) best = Math.min(best, Math.abs(signedDistance(a, p[0], p[1])));
  return best;
}

// ───────────────────────── 봉우리 ─────────────────────────
// 높이는 가로를 1/4로 줄인 데 맞추어 실제 산 높이의 약 1/3로 낮췄다(걸어 오를 수 있는 비탈).
// 물 높이(조위)는 줄이지 않는다. 낮고 넓은 언덕은 사리 때 가장 높은 물(약 +4 m)에도 섬 안쪽이 잠기지 않게 하려는 것이다.
const pk = (x: number, z: number, height: number, radius: number, power: number): Peak => {
  const [sx, sz] = shift([x, z]);
  return { x: sx, z: sz, height, radius, power };
};

const daeijakPeaks: Peak[] = [
  pk(-900, -130, 52, 520, 1.25), // 부아산(실제 약 160 m)
  pk(300, -110, 50, 560, 1.25), // 송이산(실제 약 150~180 m)
  pk(1150, -90, 22, 520, 1.0), // 계남 쪽 언덕
];
const soijakPeaks: Peak[] = [
  pk(-3000, -1230, 52, 620, 1.25), // 소이작도 가장 높은 산(실제 약 159 m)
  pk(-3750, -1200, 30, 420, 1.2),
  pk(-2250, -1090, 28, 400, 1.2),
];
const seungbongPeaks: Peak[] = [
  pk(3950, -220, 32, 560, 1.2), // 동쪽의 높은 산지
  pk(2900, -330, 16, 380, 1.0), // 서쪽 구릉
  pk(3400, 330, 10, 500, 1.1), // 남쪽 해변 뒤 숲
  pk(3300, -700, 10, 350, 1.1), // 북쪽 구릉
];
const mokseomPeaks: Peak[] = [pk(3270, -1150, 8, 95, 1.1)];

// ───────────────────────── 윤곽 조립 ─────────────────────────

function makeIsland(id: string, name: string, ctrl: Vec2[], opts: { step: number; wiggle: number; wiggleBig: number; seed: number; tol: number }, rest: Omit<Island, 'id' | 'name' | 'outline'>): Island {
  const poly = simplify(smoothClosed(ctrl, opts.step, opts.wiggle, opts.wiggleBig, opts.seed), opts.tol);
  return { id, name, outline: poly.map(shift), ...rest };
}

const islands: Island[] = [
  makeIsland('daeijakdo', '대이작도', DAEIJAK, { step: 90, wiggle: 14, wiggleBig: 30, seed: 1.3, tol: 3.5 }, { beachTop: 2.6, beachWidth: 420, coastRise: 70, roughness: 0.18, inland: 4, peaks: daeijakPeaks }),
  makeIsland('soijakdo', '소이작도', SOIJAK, { step: 90, wiggle: 12, wiggleBig: 26, seed: 4.1, tol: 3.5 }, { beachTop: 2.6, beachWidth: 360, coastRise: 70, roughness: 0.18, inland: 4, peaks: soijakPeaks }),
  makeIsland('seungbongdo', '승봉도', SEUNGBONG, { step: 90, wiggle: 14, wiggleBig: 30, seed: 7.7, tol: 3.5 }, { beachTop: 2.6, beachWidth: 280, coastRise: 70, roughness: 0.18, inland: 3.5, peaks: seungbongPeaks }),
  makeIsland('mokseom', '목섬', MOKSEOM, { step: 28, wiggle: 4, wiggleBig: 0, seed: 9.9, tol: 1.5 }, { beachTop: 3.0, beachWidth: 110, coastRise: 20, roughness: 0, peaks: mokseomPeaks }),
];

const [pcx, pcz] = shift([-100, 1490]);
const [mcx, mcz] = shift([3265, -977]);
const sandbars: Sandbar[] = [
  // 풀등: 대이작도 남쪽 바다의 큰 모래톱. 동서 약 3.6 km, 남북 약 1.2 km, 썰물에만 드러난다(0단계 시안과 같은 단면)
  { id: 'pul-deung', name: '풀등', cx: pcx, cz: pcz, rx: 1800, rz: 600, rotDeg: 0, crest: -2.0, edge: -4.4, outer: -9.4, falloff: 0.7, noise: 0.1, edgeNoise: 0.06 },
  // 목섬 바닷길: 승봉도 북쪽 해변과 목섬을 잇는 작은 모래톱. 풀등보다 높아서 거의 매번 썰물에 열린다
  { id: 'mokseom-road', name: '목섬 바닷길', cx: mcx, cz: mcz, rx: 100, rz: 55, rotDeg: 90, crest: -0.5, edge: -1.8, outer: -9.4, falloff: 0.8, noise: 0.05 },
];

const outline: Outline = {
  format: 'iiv-outline',
  version: 1,
  name: '대이작도 권역',
  size: 10000,
  seabed: { depth: -9.2, noise: 1.1, noiseScale: 1100, noiseOffset: [5.2, 2.4] },
  islands,
  sandbars,
  notes:
    '대이작도·소이작도·승봉도·목섬과 풀등을 실제와 닮게 만든 모형(측량 자료 아님). AI(Claude)가 위치 관계, 대략의 길이·면적, 산 높이만 공개 설명에서 읽고 조절점을 찍어 만들었다. ' +
    '산 높이는 실제의 약 1/3, 소이작도와 대이작도 사이 해협은 배가 드나들도록 약 300 m로 넓혔다. 사람이 윤곽 편집기에서 다듬을 것. 측량 좌표와 지도 그림은 쓰지 않았다.',
};

// ───────────────────────── 점검과 저장 ─────────────────────────

const errors = validateOutline(outline);
if (errors.length) {
  console.error('윤곽 파일에 문제가 있습니다:');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

const byId = new Map(islands.map((i) => [i.id, i]));
for (const isl of islands) {
  const xs = isl.outline.map((p) => p[0]);
  const zs = isl.outline.map((p) => p[1]);
  console.log(
    `${isl.name}: 점 ${isl.outline.length}개, 면적 ${(area(isl.outline) / 1e6).toFixed(2)} ㎢, 해안선 ${(perimeter(isl.outline) / 1000).toFixed(1)} km, ` +
      `동서 ${((Math.max(...xs) - Math.min(...xs)) / 1000).toFixed(2)} km × 남북 ${((Math.max(...zs) - Math.min(...zs)) / 1000).toFixed(2)} km`,
  );
}
const g = (a: string, b: string) => gap(byId.get(a)!.outline, byId.get(b)!.outline);
console.log(`소이작도–대이작도 해협 ${g('soijakdo', 'daeijakdo').toFixed(0)} m, 대이작도–승봉도 ${g('daeijakdo', 'seungbongdo').toFixed(0)} m, 승봉도–목섬 ${g('seungbongdo', 'mokseom').toFixed(0)} m`);
{
  const pd = sandbars[0];
  const north = [pd.cx, pd.cz - pd.rz] as Vec2;
  console.log(`풀등 북쪽 끝에서 대이작도 해안까지 ${Math.abs(signedDistance(byId.get('daeijakdo')!.outline, north[0], north[1])).toFixed(0)} m`);
}

/** 점 한 개를 한 줄로 쓰는 JSON */
function stringify(o: Outline): string {
  const s = JSON.stringify(o, null, 1);
  return s.replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n';
}
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, stringify(outline));
console.log(`저장: ${OUT}`);
