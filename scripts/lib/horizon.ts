/**
 * 수평선의 먼 섬 높이 계산(설계 05의 A-3): 지형 타일(Raster) → 권역 가운데에서 본 '방위별 높이' 목록.
 *
 * 방법: 권역 원점에서 방위마다 광선을 바깥으로 쏘며(권역 상자 가장자리부터) 지형 높이를 읽는다.
 *   각 지점의 '보이는 높이' = 높이 − 지구 곡률로 가려지는 만큼(굴절 반영). 이를 거리로 나눈 값(기울기)이 가장 큰 지점이 그 방위의 능선이다.
 *   그 기울기를 게임의 가로·세로 축척(가로 ×0.25, 세로 ÷3)으로 바꿔 '기준 반지름 위 높이(게임 m)'로 적는다.
 *   권역 상자 안은 3D 지형으로 따로 그리므로 광선이 상자 가장자리에서 시작한다.
 *   두 층: 가까운 섬(split 거리 안)과 먼 섬(그 밖). 앞 층이 뒤 층 위에 그려진다.
 * 방위 0도는 북쪽(게임 −z), 90도는 동쪽(+x), 시계 방향이다(chart.ts의 평면 좌표와 같은 틀).
 *
 * 이 파일은 실제 위도·경도를 어디에도 적지 않는다. 호출하는 쪽이 원점을 넘겨 주고, 결과에는 방위와 게임 m만 있다(AGENT_RULES 10).
 */
import { HORIZON_FORMAT, type HorizonData } from '../../src/world/horizon-data';
import { radiusAt, unproject, type LatLon } from './chart';
import type { Raster } from './terrain-grid';

export interface HorizonParams {
  /** 방위 간격(도). 360을 나누어 떨어뜨린다 */
  stepDeg: number;
  /** 한 칸 안에서 쏘는 광선 수(좁은 봉우리를 놓치지 않으려는 것) */
  subRays: number;
  /** 광선이 닿는 가장 먼 거리(실제 m) */
  dMax: number;
  /** 광선 위 표본 간격(실제 m) */
  dStep: number;
  /** 권역 상자의 반쪽(실제 m). 이 안은 3D 지형으로 그리므로 띠에서 뺀다 */
  innerHalf: number;
  /** 가까운 섬과 먼 섬을 가르는 거리(실제 m) */
  split: number;
  /** 기준 반지름(게임 m) */
  ring: number;
  /** 게임 가로 축척(게임 m ÷ 실제 m) */
  horizontal: number;
  /** 게임 세로 축척의 역수(실제 높이 ÷ vertical = 게임 높이) */
  vertical: number;
  /** 대기 굴절 계수(빛이 휘어 곡률로 가려지는 양이 이만큼 줄어든다. 표준 약 0.13) */
  refraction: number;
  /** 이보다 낮은 능선은 0으로 둔다(게임 m, 기준 반지름 위) */
  minHeight: number;
}

/** 게임의 지형 축척(scripts/build-terrain.ts의 기본 0.25와 outline-from-dem의 PEAK_RATIO 3)과 같다 */
export const DEFAULT_PARAMS: HorizonParams = {
  stepDeg: 0.5,
  subRays: 3,
  dMax: 36000,
  dStep: 40,
  innerHalf: 6000,
  split: 14000,
  ring: 2200,
  horizontal: 0.25,
  vertical: 3,
  refraction: 0.13,
  // 0.04도(= 화면 한 픽셀보다 작은 높이)보다 낮은 능선은 점선처럼 깜빡여 보이기만 해서 뺀다
  minHeight: 1.5,
};

export interface HorizonResult {
  /** 방위 간격(도) */
  step: number;
  /** 방위 칸 수 = 360 ÷ step */
  count: number;
  /** 가까운 섬·먼 섬의 능선 높이(게임 m, 기준 반지름 위). 섬이 없으면 0 */
  near: Float32Array;
  far: Float32Array;
  /** 칸마다 능선을 이룬 지점의 실제 거리(m)와 지형 높이(m). 보고용이며 파일에는 넣지 않는다 */
  nearDist: Float32Array;
  farDist: Float32Array;
  nearElev: Float32Array;
  farElev: Float32Array;
  /** 칸마다 지형 자료가 닿은 가장 먼 거리(m). 타일 가장자리를 만나면 dMax보다 짧다 */
  reach: Float32Array;
}

/** 쌍선형으로 읽는 표본기. Raster 밖이거나 가중치가 있는 이웃에 값이 없으면 NaN */
export function makeSampler(r: Raster): (lon: number, lat: number) => number {
  const w = r.width;
  const h = r.height;
  const d = r.data;
  return (lon, lat) => {
    if (w < 2 || h < 2) return NaN;
    const fx = (lon - r.lon0) / r.dLon;
    const fy = (lat - r.lat0) / r.dLat;
    if (!(fx >= 0 && fy >= 0 && fx <= w - 1 && fy <= h - 1)) return NaN;
    const x0 = Math.min(Math.floor(fx), w - 2);
    const y0 = Math.min(Math.floor(fy), h - 2);
    const tx = fx - x0;
    const ty = fy - y0;
    const a = d[y0 * w + x0];
    const b = d[y0 * w + x0 + 1];
    const c = d[(y0 + 1) * w + x0];
    const e = d[(y0 + 1) * w + x0 + 1];
    const wa = (1 - tx) * (1 - ty);
    const wb = tx * (1 - ty);
    const wc = (1 - tx) * ty;
    const we = tx * ty;
    if ((Number.isNaN(a) && wa > 1e-9) || (Number.isNaN(b) && wb > 1e-9) || (Number.isNaN(c) && wc > 1e-9) || (Number.isNaN(e) && we > 1e-9)) return NaN;
    return (Number.isNaN(a) ? 0 : a * wa) + (Number.isNaN(b) ? 0 : b * wb) + (Number.isNaN(c) ? 0 : c * wc) + (Number.isNaN(e) ? 0 : e * we);
  };
}

/** 지구 곡률(굴절 반영)로 거리 d(m) 너머의 눈높이 0 시선 아래로 내려앉는 높이(m) */
export function curvatureDrop(d: number, earthRadius: number, refraction: number): number {
  return ((1 - refraction) * d * d) / (2 * earthRadius);
}

export function checkParams(p: HorizonParams): string | null {
  const n = 360 / p.stepDeg;
  if (!(p.stepDeg > 0 && p.stepDeg <= 10) || Math.abs(n - Math.round(n)) > 1e-9) return '방위 간격(stepDeg)은 360을 나누어 떨어뜨리는 0~10 사이 숫자여야 합니다';
  if (!Number.isInteger(p.subRays) || p.subRays < 1 || p.subRays > 9) return '한 칸의 광선 수(subRays)는 1~9의 정수여야 합니다';
  if (!(p.dStep >= 5 && p.dStep <= 500)) return '광선 표본 간격(dStep)은 5~500 m여야 합니다';
  if (!(p.innerHalf > 0 && p.dMax > p.innerHalf * Math.SQRT2 + p.dStep)) return '가장 먼 거리(dMax)는 권역 상자 모서리보다 멀어야 합니다';
  if (!(p.split > p.innerHalf && p.split < p.dMax)) return '가까운 섬과 먼 섬을 가르는 거리(split)는 상자 가장자리와 dMax 사이여야 합니다';
  if (!(p.ring > 0 && p.horizontal > 0 && p.vertical > 0)) return 'ring, horizontal, vertical은 0보다 커야 합니다';
  if (!(p.refraction >= 0 && p.refraction < 1)) return '굴절 계수(refraction)는 0 이상 1 미만이어야 합니다';
  return null;
}

/**
 * 원점(권역 가운데)에서 본 방위별 능선 높이. origin은 실제 위도·경도이며 결과에는 남지 않는다.
 * 광선이 Raster 밖(타일 가장자리)이나 값 없는 칸을 만나면 거기서 멈추고 닿은 거리를 reach에 적는다.
 */
export function computeHorizon(r: Raster, origin: LatLon, params: HorizonParams): HorizonResult {
  const bad = checkParams(params);
  if (bad) throw new Error(bad);
  const p = params;
  const N = Math.round(360 / p.stepDeg);
  const out: HorizonResult = {
    step: p.stepDeg,
    count: N,
    near: new Float32Array(N),
    far: new Float32Array(N),
    nearDist: new Float32Array(N),
    farDist: new Float32Array(N),
    nearElev: new Float32Array(N),
    farElev: new Float32Array(N),
    reach: new Float32Array(N).fill(p.dMax),
  };
  const sample = makeSampler(r);
  const R = radiusAt(origin.lat);
  // 기울기 → 게임 기울기: (높이 ÷ vertical) ÷ (거리 × horizontal)
  const toGame = p.ring / (p.vertical * p.horizontal);
  for (let j = 0; j < N; j++) {
    let nearBest = 0;
    let farBest = 0;
    let reach = p.dMax;
    for (let s = 0; s < p.subRays; s++) {
      const off = ((s - (p.subRays - 1) / 2) / p.subRays) * p.stepDeg;
      const th = ((j * p.stepDeg + off) * Math.PI) / 180;
      const ux = Math.sin(th);
      const uz = -Math.cos(th);
      const edge = p.innerHalf / Math.max(Math.abs(ux), Math.abs(uz));
      let last = 0;
      let ended = false;
      for (let d = edge + p.dStep; d <= p.dMax + 1e-9; d += p.dStep) {
        const ll = unproject({ x: d * ux, z: d * uz }, origin);
        const hv = sample(ll.lon, ll.lat);
        if (Number.isNaN(hv)) {
          ended = true;
          break;
        }
        last = d;
        const elev = hv > 0 ? hv : 0;
        const visible = elev - curvatureDrop(d, R, p.refraction);
        if (visible <= 0) continue;
        const hr = (visible / d) * toGame;
        if (d < p.split) {
          if (hr > nearBest) {
            nearBest = hr;
            out.nearDist[j] = d;
            out.nearElev[j] = elev;
          }
        } else if (hr > farBest) {
          farBest = hr;
          out.farDist[j] = d;
          out.farElev[j] = elev;
        }
      }
      if (ended) reach = Math.min(reach, last);
    }
    out.near[j] = nearBest;
    out.far[j] = farBest;
    out.reach[j] = reach;
  }
  return out;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** 계산 결과 → 게임이 읽는 파일(iiv-horizon). 낮은 능선은 0으로, 값은 0.1 단위로 줄인다 */
export function buildHorizonFile(res: HorizonResult, params: HorizonParams, notes: string): HorizonData {
  const cut = (a: Float32Array): number[] => Array.from(a, (v) => (v < params.minHeight ? 0 : round1(v)));
  return {
    format: HORIZON_FORMAT,
    version: 1,
    notes,
    ring: params.ring,
    step: res.step,
    layers: [
      { name: '먼 섬', h: cut(res.far) },
      { name: '가까운 섬', h: cut(res.near) },
    ],
  };
}

/** 사람이 읽는 파일 글(한 층 = 한 줄). 줄이 너무 길어지지 않게 숫자를 한 줄에 모은다 */
export function stringifyHorizon(f: HorizonData): string {
  const head = `{\n  "format": ${JSON.stringify(f.format)},\n  "version": ${f.version},\n  "notes": ${JSON.stringify(f.notes)},\n  "ring": ${f.ring},\n  "step": ${f.step},\n  "layers": [\n`;
  const layers = f.layers.map((l) => `    { "name": ${JSON.stringify(l.name)}, "h": [${l.h.join(',')}] }`).join(',\n');
  return `${head}${layers}\n  ]\n}\n`;
}

/** 보고용: 능선이 이어진 방위 묶음(섬 하나쯤에 해당). 위도·경도 없이 방위·거리·높이만 */
export interface HorizonCluster {
  layer: 'near' | 'far';
  /** 시작·끝 방위(도). 북(0도)을 가로지르면 from > to */
  from: number;
  to: number;
  /** 가장 높은 칸의 방위(도), 높이(게임 m), 그 지점의 실제 거리(km)와 지형 높이(m) */
  peakBearing: number;
  peakHeight: number;
  peakDistKm: number;
  peakElev: number;
}

export function clusters(res: HorizonResult, minHeight: number): HorizonCluster[] {
  const out: HorizonCluster[] = [];
  const N = res.count;
  for (const layer of ['near', 'far'] as const) {
    const h = layer === 'near' ? res.near : res.far;
    const dist = layer === 'near' ? res.nearDist : res.farDist;
    const elev = layer === 'near' ? res.nearElev : res.farElev;
    const on = (j: number): boolean => h[j] >= minHeight;
    // 능선이 없는 칸 하나를 기준으로 한 바퀴를 돌아, 이어진 칸을 한 묶음으로 센다(북을 가로지르는 묶음도 하나가 된다)
    let start = -1;
    for (let j = 0; j < N; j++) {
      if (!on(j)) {
        start = j;
        break;
      }
    }
    if (start < 0) {
      let peak = 0;
      for (let j = 1; j < N; j++) if (h[j] > h[peak]) peak = j;
      out.push({ layer, from: 0, to: 360 - res.step, peakBearing: peak * res.step, peakHeight: h[peak], peakDistKm: dist[peak] / 1000, peakElev: elev[peak] });
      continue;
    }
    let run: { from: number; peak: number; last: number } | null = null;
    for (let t = 1; t <= N; t++) {
      const j = (start + t) % N;
      if (on(j)) {
        if (!run) run = { from: j, peak: j, last: j };
        else {
          run.last = j;
          if (h[j] > h[run.peak]) run.peak = j;
        }
      } else if (run) {
        out.push({
          layer,
          from: run.from * res.step,
          to: run.last * res.step,
          peakBearing: run.peak * res.step,
          peakHeight: h[run.peak],
          peakDistKm: dist[run.peak] / 1000,
          peakElev: elev[run.peak],
        });
        run = null;
      }
    }
  }
  return out;
}
