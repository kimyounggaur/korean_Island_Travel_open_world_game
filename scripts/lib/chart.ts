/**
 * 인천 전체 해도 좌표 만들기(설계 05의 B-2): 명부 CSV의 대표점 → 게임 해도 좌표(반올림한 게임 m).
 * 이 파일은 순수 함수만 둔다(시험 대상).
 *
 * 지키는 것:
 *  - 실제 위도·경도는 이 파일에 적지 않고, 결과(src/data/incheon-chart.json)에도 옮기지 않는다. 결과는 반올림한 '게임 m'뿐이다(AGENT_RULES 10).
 *  - 권역의 실제 원점은 data/geo/raw/regions.json(git 제외)에만 둔다. 그 값은 화면·보고에 찍지 않는다.
 *  - 좌표는 '지금 바다'의 한가운데가 (0, 0), 동쪽이 +x, 남쪽이 +z인 평면이다. 게임 안의 좌표(지형 자료의 윤곽)와 같은 틀이다.
 */
import { parseCsv } from './registry';

export interface LatLon {
  lat: number;
  lon: number;
}

/** 평면 좌표(m): 동쪽이 +x, 남쪽이 +z */
export interface Plane {
  x: number;
  z: number;
}

/** WGS84 타원체 */
const A = 6378137;
const E2 = 0.00669437999014;
const rad = (d: number): number => (d * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

/** 원점 위도에서의 지구 반지름(m): 남북·동서 곡률 반지름의 기하평균 */
export function radiusAt(latDeg: number): number {
  const s = Math.sin(rad(latDeg));
  const w = 1 - E2 * s * s;
  const n = A / Math.sqrt(w);
  const m = (A * (1 - E2)) / (w * Math.sqrt(w));
  return Math.sqrt(m * n);
}

/**
 * 원점에서 본 평면 좌표(m). 방위 등거리 투영이라 원점에서의 거리와 방향이 맞는다.
 * 원점에서 100 km 떨어진 곳도 수십 m 안으로 맞아 인천 전체(약 150 km)를 한 장에 놓기에 충분하다.
 */
export function project(p: LatLon, o: LatLon): Plane {
  const R = radiusAt(o.lat);
  const f = rad(p.lat);
  const f0 = rad(o.lat);
  const dl = rad(p.lon - o.lon);
  // 두 점 사이의 각거리(하버사인: 가까운 점에서도 정밀하다)
  const h = Math.sin((f - f0) / 2) ** 2 + Math.cos(f) * Math.cos(f0) * Math.sin(dl / 2) ** 2;
  const c = 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  const k = c < 1e-12 ? 1 : c / Math.sin(c);
  const east = R * k * Math.cos(f) * Math.sin(dl);
  const north = R * k * (Math.cos(f0) * Math.sin(f) - Math.sin(f0) * Math.cos(f) * Math.cos(dl));
  return { x: east, z: -north };
}

/** project의 거꾸로: 평면 좌표(m) → 위도·경도 */
export function unproject(q: Plane, o: LatLon): LatLon {
  const R = radiusAt(o.lat);
  const east = q.x;
  const north = -q.z;
  const rho = Math.hypot(east, north);
  if (rho < 1e-9) return { lat: o.lat, lon: o.lon };
  const c = rho / R;
  const f0 = rad(o.lat);
  const f = Math.asin(Math.min(1, Math.max(-1, Math.cos(c) * Math.sin(f0) + (north * Math.sin(c) * Math.cos(f0)) / rho)));
  const dl = Math.atan2(east * Math.sin(c), rho * Math.cos(f0) * Math.cos(c) - north * Math.sin(f0) * Math.sin(c));
  return { lat: deg(f), lon: o.lon + deg(dl) };
}

/** 다각형의 넓이 가중 중심. 넓이가 0에 가까우면 꼭짓점의 평균 */
export function polygonCentroid(poly: ReadonlyArray<readonly [number, number]>): Plane {
  const n = poly.length;
  if (n === 0) return { x: 0, z: 0 };
  let a2 = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % n];
    const cr = x0 * z1 - x1 * z0;
    a2 += cr;
    cx += (x0 + x1) * cr;
    cz += (z0 + z1) * cr;
  }
  if (Math.abs(a2) < 1e-9) {
    let sx = 0;
    let sz = 0;
    for (const [x, z] of poly) {
      sx += x;
      sz += z;
    }
    return { x: sx / n, z: sz / n };
  }
  return { x: cx / (3 * a2), z: cz / (3 * a2) };
}

export interface FitPair {
  name: string;
  /** 실제 대표점 */
  real: LatLon;
  /** 지금 윤곽(모형)에서 그 섬의 가운데(실제 m, 권역 가운데가 원점) */
  model: Plane;
}

export interface FitResult {
  origin: LatLon;
  /** 섬마다 남는 어긋남(실제 m) */
  residuals: Array<{ name: string; metres: number }>;
  iterations: number;
}

/**
 * 모형 속 섬 가운데와 실제 대표점이 가장 잘 맞는 원점을 찾는다. 옮기기만 맞춘다(돌리기·늘리기는 하지 않는다).
 * 지금 윤곽은 AI가 위치 관계만 보고 손으로 만든 모형이라, 섬마다 수백 m쯤 남는다(그 값을 residuals로 알린다).
 */
export function fitOrigin(pairs: readonly FitPair[], start?: LatLon): FitResult {
  if (pairs.length === 0) throw new Error('맞출 섬이 없습니다');
  let o: LatLon = start ?? {
    lat: pairs.reduce((s, p) => s + p.real.lat, 0) / pairs.length,
    lon: pairs.reduce((s, p) => s + p.real.lon, 0) / pairs.length,
  };
  let iterations = 0;
  for (let it = 1; it <= 25; it++) {
    iterations = it;
    let dx = 0;
    let dz = 0;
    for (const p of pairs) {
      const d = project(p.real, o);
      dx += d.x - p.model.x;
      dz += d.z - p.model.z;
    }
    dx /= pairs.length;
    dz /= pairs.length;
    // 새 원점은 옛 원점에서 (dx, dz)만큼 떨어진 곳
    o = unproject({ x: dx, z: dz }, o);
    if (Math.hypot(dx, dz) < 0.01) break;
  }
  const residuals = pairs.map((p) => {
    const d = project(p.real, o);
    return { name: p.name, metres: Math.hypot(d.x - p.model.x, d.z - p.model.z) };
  });
  return { origin: o, residuals, iterations };
}

/** 해도에 놓는 점 하나(반올림한 게임 m) */
export interface ChartPoint {
  id: string;
  x: number;
  z: number;
}

/** 실제 점 → 게임 m(정수). 실제 m에 scale(예: 0.25)을 곱해 반올림한다. -0은 0으로 쓴다. */
export function toChartPoint(id: string, real: LatLon, origin: LatLon, scale: number): ChartPoint {
  const p = project(real, origin);
  return { id, x: Math.round(p.x * scale) + 0, z: Math.round(p.z * scale) + 0 };
}

/** 한국 바다 둘레의 범위(이 밖이면 자료가 잘못된 것으로 본다) */
const LAT_RANGE: readonly [number, number] = [33, 39];
const LON_RANGE: readonly [number, number] = [124, 132];

/**
 * 명부 CSV에서 대표점을 읽는다. 위도와 경도가 둘 다 비면 '점 없음'이다.
 * 값은 호출한 쪽의 메모리에만 두고, 오류 문장에도 값을 적지 않는다(줄 번호와 섬 ID만 적는다).
 */
export function readPoints(text: string): { points: Map<string, LatLon>; errors: string[] } {
  const all = parseCsv(text);
  const errors: string[] = [];
  const points = new Map<string, LatLon>();
  if (all.length === 0) return { points, errors: ['CSV가 비었습니다'] };
  const head = all[0].map((h) => h.trim());
  const ci = head.indexOf('섬_ID');
  const cy = head.indexOf('위도');
  const cx = head.indexOf('경도');
  for (const [h, i] of [['섬_ID', ci], ['위도', cy], ['경도', cx]] as const) if (i < 0) errors.push(`머리줄에 '${h}' 칸이 없습니다`);
  if (errors.length) return { points, errors };
  all.slice(1).forEach((r, k) => {
    const line = k + 2;
    const id = (r[ci] ?? '').trim();
    if (!id) return void errors.push(`${line}번째 줄: 섬_ID가 비었습니다`);
    const a = (r[cy] ?? '').trim();
    const b = (r[cx] ?? '').trim();
    if (a === '' && b === '') return;
    const lat = Number(a);
    const lon = Number(b);
    if (a === '' || b === '' || !Number.isFinite(lat) || !Number.isFinite(lon)) return void errors.push(`${line}번째 줄: 위도·경도가 숫자 한 쌍이 아닙니다(${id})`);
    if (lat < LAT_RANGE[0] || lat > LAT_RANGE[1] || lon < LON_RANGE[0] || lon > LON_RANGE[1]) {
      return void errors.push(`${line}번째 줄: 위도·경도가 한국 바다 범위 밖입니다(${id})`);
    }
    if (points.has(id)) return void errors.push(`${line}번째 줄: 섬_ID가 겹칩니다(${id})`);
    points.set(id, { lat, lon });
  });
  return { points, errors };
}
