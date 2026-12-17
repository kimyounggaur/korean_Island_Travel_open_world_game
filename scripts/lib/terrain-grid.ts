/**
 * 지형 격자(설계 05의 A-2 1~2번, 개발 계획 07의 R-2).
 * 위도·경도로 놓인 높이 자료(Raster)를 읽어서, 권역 원점을 가운데에 둔 m 격자(Grid)로 바꾼다.
 *
 * 좌표 틀은 게임·해도와 같다(chart.ts): 원점이 (0, 0), 동쪽이 +x, 남쪽이 +z. 줄 0이 북쪽 끝이다.
 * 이 파일은 실제 위도·경도를 어디에도 적지 않는다. 호출하는 쪽이 원점을 넘겨 주고, 결과(Grid)에는 m만 있다(AGENT_RULES 10).
 */
import { unproject, type LatLon } from './chart';
import type { GeoTiff } from './geotiff';

export class TerrainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TerrainError';
  }
}

/** 위도·경도 격자로 놓인 높이(m) 자료 하나. 여러 장을 이어 붙인 것도 같은 모양이다. */
export interface Raster {
  width: number;
  height: number;
  /** 0번 칸 가운데의 경도·위도(도) */
  lon0: number;
  lat0: number;
  /** 칸 간격(도). dLon > 0(동쪽), dLat < 0(북쪽이 위라서 아래로 갈수록 위도가 작아진다) */
  dLon: number;
  dLat: number;
  /** 줄 순서(위에서 아래, 왼쪽에서 오른쪽). NaN은 값 없음 */
  data: Float32Array;
}

/** 권역 원점을 가운데에 둔 정사각형 m 격자 */
export interface Grid {
  /** 한 변의 점 수 */
  n: number;
  /** 한 변의 길이(m) */
  size: number;
  /** 점 간격(m) = size ÷ (n − 1) */
  step: number;
  /** 높이(m). 칸 (i, j)는 z[j * n + i]이고 x = −size/2 + i·step, z = −size/2 + j·step(줄 0이 북쪽). NaN은 값 없음 */
  z: Float32Array;
}

function requireNorthUpGeographic(tiff: GeoTiff): { x0: number; y0: number; dx: number; dy: number } {
  const g = tiff.info.geo;
  if (!g) throw new TerrainError('이 TIFF에는 위치 정보(GeoTIFF 태그)가 없어서 지형으로 쓸 수 없습니다');
  if (g.model !== 'geographic') {
    throw new TerrainError('위도·경도 좌표계(EPSG:4326)의 파일만 읽습니다. 평면 좌표(투영) 파일이면 gdalwarp -t_srs EPSG:4326 같은 도구로 먼저 바꿔 주세요');
  }
  if (!(g.dx > 0 && g.dy < 0)) throw new TerrainError('북쪽이 위인 파일만 읽습니다(칸 간격의 부호가 뒤집힌 파일입니다)');
  return g;
}

/** 파일 전체 또는 한 창을 Raster로 읽는다. */
export function rasterFromTiff(tiff: GeoTiff, window?: { x0: number; y0: number; w: number; h: number }): Raster {
  const g = requireNorthUpGeographic(tiff);
  const w = window ?? { x0: 0, y0: 0, w: tiff.info.width, h: tiff.info.height };
  return {
    width: w.w,
    height: w.h,
    lon0: g.x0 + w.x0 * g.dx,
    lat0: g.y0 + w.y0 * g.dy,
    dLon: g.dx,
    dLat: g.dy,
    data: tiff.readWindow(w.x0, w.y0, w.w, w.h),
  };
}

/**
 * 원점에서 사방 halfSizeM(m) 상자가 들어가는 만큼만 읽는다(상자 둘레에 marginCells칸의 여유).
 * 파일이 그 상자와 하나도 겹치지 않으면 null이다(타일이 여러 장일 때 건너뛰기 위해).
 * 날짜변경선을 가로지르는 곳은 지원하지 않는다.
 */
export function cropAround(tiff: GeoTiff, origin: LatLon, halfSizeM: number, marginCells = 3): Raster | null {
  const g = requireNorthUpGeographic(tiff);
  let lonMin = Infinity;
  let lonMax = -Infinity;
  let latMin = Infinity;
  let latMax = -Infinity;
  const K = 32;
  for (let s = 0; s <= K; s++) {
    const t = -halfSizeM + (2 * halfSizeM * s) / K;
    for (const [x, z] of [
      [t, -halfSizeM],
      [t, halfSizeM],
      [-halfSizeM, t],
      [halfSizeM, t],
    ]) {
      const ll = unproject({ x, z }, origin);
      lonMin = Math.min(lonMin, ll.lon);
      lonMax = Math.max(lonMax, ll.lon);
      latMin = Math.min(latMin, ll.lat);
      latMax = Math.max(latMax, ll.lat);
    }
  }
  const px0 = Math.floor((lonMin - g.x0) / g.dx) - marginCells;
  const px1 = Math.ceil((lonMax - g.x0) / g.dx) + marginCells;
  const py0 = Math.floor((latMax - g.y0) / g.dy) - marginCells;
  const py1 = Math.ceil((latMin - g.y0) / g.dy) + marginCells;
  const x0 = Math.max(0, px0);
  const y0 = Math.max(0, py0);
  const x1 = Math.min(tiff.info.width, px1 + 1);
  const y1 = Math.min(tiff.info.height, py1 + 1);
  if (x1 <= x0 || y1 <= y0) return null;
  return rasterFromTiff(tiff, { x0, y0, w: x1 - x0, h: y1 - y0 });
}

/**
 * 같은 간격의 칸 격자 위에 놓인 Raster 여러 장을 한 장으로 잇는다(예: 이웃한 두 타일).
 * 간격이 다르거나 칸 격자가 어긋나 있으면(반 칸 이상) 거절한다. 겹치는 곳은 뒤쪽 장의 값(NaN이 아닌 것)이 이긴다.
 */
export function mosaic(parts: readonly Raster[]): Raster {
  if (parts.length === 0) throw new TerrainError('이을 지형 조각이 없습니다');
  if (parts.length === 1) return parts[0];
  const ref = parts[0];
  const offs = parts.map((p, k) => {
    if (Math.abs(p.dLon - ref.dLon) > Math.abs(ref.dLon) * 1e-9 || Math.abs(p.dLat - ref.dLat) > Math.abs(ref.dLat) * 1e-9) {
      throw new TerrainError(`지형 조각 ${k + 1}번의 칸 간격이 첫 조각과 다릅니다. 같은 종류의 타일끼리만 이을 수 있습니다`);
    }
    const ox = (p.lon0 - ref.lon0) / ref.dLon;
    const oy = (p.lat0 - ref.lat0) / ref.dLat;
    if (Math.abs(ox - Math.round(ox)) > 1e-4 || Math.abs(oy - Math.round(oy)) > 1e-4) {
      throw new TerrainError(`지형 조각 ${k + 1}번의 칸 위치가 첫 조각의 칸 격자와 어긋납니다(반 칸 이상). 같은 격자의 타일끼리만 이을 수 있습니다`);
    }
    return { ox: Math.round(ox), oy: Math.round(oy) };
  });
  const minX = Math.min(...offs.map((o) => o.ox));
  const minY = Math.min(...offs.map((o) => o.oy));
  const maxX = Math.max(...parts.map((p, k) => offs[k].ox + p.width));
  const maxY = Math.max(...parts.map((p, k) => offs[k].oy + p.height));
  const width = maxX - minX;
  const height = maxY - minY;
  if (width * height > 400_000_000) throw new TerrainError('이어 붙인 지형이 너무 큽니다. 읽을 범위를 줄여 주세요');
  const data = new Float32Array(width * height).fill(NaN);
  parts.forEach((p, k) => {
    for (let y = 0; y < p.height; y++) {
      const row = (offs[k].oy - minY + y) * width + (offs[k].ox - minX);
      for (let x = 0; x < p.width; x++) {
        const v = p.data[y * p.width + x];
        if (!Number.isNaN(v)) data[row + x] = v;
      }
    }
  });
  return { width, height, lon0: ref.lon0 + minX * ref.dLon, lat0: ref.lat0 + minY * ref.dLat, dLon: ref.dLon, dLat: ref.dLat, data };
}

/**
 * 원점 중심, 한 변 sizeM(m)의 정사각형을 한 변 n개 점으로 뽑는다(점 간격 sizeM ÷ (n − 1)).
 * 점마다 위도·경도로 되돌려 Raster에서 쌍선형(bilinear)으로 읽는다. 둘레 네 칸 중 하나라도 값이 없거나 Raster 밖이면 NaN이다.
 */
export function sampleBox(r: Raster, origin: LatLon, sizeM: number, n: number): Grid {
  if (!(sizeM > 0) || !Number.isInteger(n) || n < 2) throw new TerrainError('격자 크기와 점 수가 올바르지 않습니다');
  if (n * n > 60_000_000) throw new TerrainError('격자가 너무 큽니다. 점 간격을 늘리거나 범위를 줄여 주세요');
  const step = sizeM / (n - 1);
  const half = sizeM / 2;
  const z = new Float32Array(n * n).fill(NaN);
  if (r.width >= 2 && r.height >= 2) {
    const eps = 1e-6;
    const w = r.width;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const ll = unproject({ x: -half + i * step, z: -half + j * step }, origin);
        const fx = (ll.lon - r.lon0) / r.dLon;
        const fy = (ll.lat - r.lat0) / r.dLat;
        if (fx < -eps || fy < -eps || fx > r.width - 1 + eps || fy > r.height - 1 + eps) continue;
        const x0 = Math.min(Math.max(Math.floor(fx), 0), r.width - 2);
        const y0 = Math.min(Math.max(Math.floor(fy), 0), r.height - 2);
        const tx = Math.min(Math.max(fx - x0, 0), 1);
        const ty = Math.min(Math.max(fy - y0, 0), 1);
        const a = r.data[y0 * w + x0];
        const b = r.data[y0 * w + x0 + 1];
        const c = r.data[(y0 + 1) * w + x0];
        const d = r.data[(y0 + 1) * w + x0 + 1];
        // 가중치가 사실상 0인(1e-9 이하) 이웃의 NaN은 무시한다. 칸 한가운데에 딱 맞는 점이 곁 칸의 NaN 때문에 사라지지 않게 하려는 것이다
        const wa = (1 - tx) * (1 - ty);
        const wb = tx * (1 - ty);
        const wc = (1 - tx) * ty;
        const wd = tx * ty;
        if ((Number.isNaN(a) && wa > 1e-9) || (Number.isNaN(b) && wb > 1e-9) || (Number.isNaN(c) && wc > 1e-9) || (Number.isNaN(d) && wd > 1e-9)) continue;
        z[j * n + i] = (Number.isNaN(a) ? 0 : a * wa) + (Number.isNaN(b) ? 0 : b * wb) + (Number.isNaN(c) ? 0 : c * wc) + (Number.isNaN(d) ? 0 : d * wd);
      }
    }
  }
  return { n, size: sizeM, step, z };
}

export interface GridStats {
  count: number;
  missing: number;
  min: number;
  max: number;
  /** 값이 0 이하인 점의 수(바다 판별용 참고) */
  atOrBelowZero: number;
}

export function gridStats(g: Grid): GridStats {
  let missing = 0;
  let below = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let k = 0; k < g.z.length; k++) {
    const v = g.z[k];
    if (Number.isNaN(v)) {
      missing++;
      continue;
    }
    if (v <= 0) below++;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { count: g.z.length, missing, min: missing === g.z.length ? NaN : min, max: missing === g.z.length ? NaN : max, atOrBelowZero: below };
}
