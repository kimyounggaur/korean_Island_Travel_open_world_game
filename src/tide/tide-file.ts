import { FIT_SET_30_DAYS, type ConstituentName } from './constituents';
import { fitHarmonics } from './fit';
import { nextSpringNeap, type TideModel } from './model';

/** 자료 받기 스크립트가 만드는 정리된 시계열(data/tide/series.json) */
export interface TideSeries {
  format: 'iiv-tide-series';
  version: 1;
  /** 자료 출처(기관, API 이름) — 출처 장부와 같게 */
  source: string;
  /** 첫 값의 한국 시각(ISO, 예: 2027-04-01T00:00:00+09:00) */
  startISO: string;
  intervalMin: number;
  /** 평균해면 기준 물 높이(m) */
  values: number[];
  /** 같은 지점의 TideBED 4성분(있으면 맞춤 결과와 견준다) */
  reference?: Partial<Record<'M2' | 'S2' | 'K1' | 'O1', { amp: number; phase: number }>>;
}

/** 게임이 읽는 물때 파일(src/data/tide.json) */
export interface TideFile {
  format: 'iiv-tide';
  version: 1;
  model: TideModel;
  start: number;
  clockOffset: number;
  source: string;
  /** 맞춘 자료의 크기. 이 파일은 배포물에 들어가므로 실제 날짜(자료 시작일, 만든 날)는 적지 않는다(AGENT_RULES 10). */
  fittedFrom: { days: number; intervalMin: number; count: number };
  rms: number;
  maxAbs: number;
}

/** 시계열 → 물때 파일. 시작 시각은 첫 사리 무렵 날의 아침 7시. */
export function makeTideFile(s: TideSeries, names: ConstituentName[] = FIT_SET_30_DAYS): TideFile {
  if (s.format !== 'iiv-tide-series') throw new Error("format이 'iiv-tide-series'가 아닙니다");
  const step = s.intervalMin / 60;
  const t = s.values.map((_, i) => i * step);
  const r = fitHarmonics(t, s.values, names);
  const hour0 = hourOfISO(s.startISO);
  const clockOffset = hour0;
  const spring = nextSpringNeap(r.model, 24, 'spring') ?? 24;
  const day = Math.floor((spring + clockOffset) / 24);
  const start = day * 24 + 7 - clockOffset;
  return {
    format: 'iiv-tide',
    version: 1,
    model: { z0: round(r.model.z0, 4), terms: r.model.terms.map((c) => ({ ...c, amp: round(c.amp, 4), phase: round(c.phase, 2) })) },
    start: round(start, 4),
    clockOffset,
    source: s.source,
    fittedFrom: { days: round((s.values.length * step) / 24, 2), intervalMin: s.intervalMin, count: s.values.length },
    rms: round(r.rms, 4),
    maxAbs: round(r.maxAbs, 4),
  };
}

/** '2027-04-01T06:30:00+09:00' → 6.5 (적힌 그대로의 시각) */
export function hourOfISO(iso: string): number {
  const m = iso.match(/T(\d{2}):(\d{2})/);
  if (!m) throw new Error(`시각 형식이 틀렸습니다: ${iso}`);
  return Number(m[1]) + Number(m[2]) / 60;
}

function round(v: number, d: number): number {
  const k = Math.pow(10, d);
  return Math.round(v * k) / k;
}
