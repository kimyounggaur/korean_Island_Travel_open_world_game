import { SPEEDS, type ConstituentName } from './constituents';
import type { TideModel } from './model';

const DEG = Math.PI / 180;

export interface FitResult {
  model: TideModel;
  /** 맞춘 모형과 자료의 차이의 제곱평균제곱근(m) */
  rms: number;
  /** 가장 크게 어긋난 값(m) */
  maxAbs: number;
  n: number;
}

/**
 * 최소제곱 조화분석: 시계열(t: 시, h: m)에 z0 + Σ(a cos ωt + b sin ωt)를 맞춘다.
 * 결과 위상은 t = 0 기준이다(실제 천문 인수와는 무관). 게임은 이 시간 기준을 그대로 쓴다.
 */
export function fitHarmonics(t: ArrayLike<number>, h: ArrayLike<number>, names: ConstituentName[]): FitResult {
  const n = t.length;
  if (n !== h.length) throw new Error('t와 h의 길이가 다릅니다');
  const k = 1 + names.length * 2;
  if (n < k * 3) throw new Error(`자료가 너무 적습니다(${n}개, 최소 ${k * 3}개)`);
  const speeds = names.map((nm) => SPEEDS[nm]);
  const ata = Array.from({ length: k }, () => new Float64Array(k));
  const atb = new Float64Array(k);
  const row = new Float64Array(k);
  for (let i = 0; i < n; i++) {
    row[0] = 1;
    for (let j = 0; j < speeds.length; j++) {
      const w = speeds[j] * t[i] * DEG;
      row[1 + 2 * j] = Math.cos(w);
      row[2 + 2 * j] = Math.sin(w);
    }
    for (let r = 0; r < k; r++) {
      const v = row[r];
      atb[r] += v * h[i];
      const ar = ata[r];
      for (let c = r; c < k; c++) ar[c] += v * row[c];
    }
  }
  for (let r = 0; r < k; r++) for (let c = 0; c < r; c++) ata[r][c] = ata[c][r];
  const x = solve(ata, atb);
  const model: TideModel = {
    z0: x[0],
    terms: names.map((nm, j) => {
      const a = x[1 + 2 * j];
      const b = x[2 + 2 * j];
      const amp = Math.hypot(a, b);
      const phase = ((Math.atan2(b, a) / DEG) % 360 + 360) % 360;
      return { name: nm, speed: speeds[j], amp, phase };
    }),
  };
  let ss = 0;
  let mx = 0;
  for (let i = 0; i < n; i++) {
    let p = model.z0;
    for (const c of model.terms) p += c.amp * Math.cos((c.speed * t[i] - c.phase) * DEG);
    const e = h[i] - p;
    ss += e * e;
    mx = Math.max(mx, Math.abs(e));
  }
  return { model, rms: Math.sqrt(ss / n), maxAbs: mx, n };
}

/** 가우스 소거(부분 피벗). 작은 정방 행렬용. */
function solve(a: Float64Array[], b: Float64Array): Float64Array {
  const k = b.length;
  const m = a.map((r) => Float64Array.from(r));
  const y = Float64Array.from(b);
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-12) throw new Error('맞춤 행렬이 특이합니다(자료 기간이 성분을 가르기에 짧을 수 있음)');
    if (p !== c) {
      [m[p], m[c]] = [m[c], m[p]];
      [y[p], y[c]] = [y[c], y[p]];
    }
    for (let r = c + 1; r < k; r++) {
      const f = m[r][c] / m[c][c];
      if (f === 0) continue;
      for (let cc = c; cc < k; cc++) m[r][cc] -= f * m[c][cc];
      y[r] -= f * y[c];
    }
  }
  const x = new Float64Array(k);
  for (let r = k - 1; r >= 0; r--) {
    let s = y[r];
    for (let c = r + 1; c < k; c++) s -= m[r][c] * x[c];
    x[r] = s / m[r][r];
  }
  return x;
}
