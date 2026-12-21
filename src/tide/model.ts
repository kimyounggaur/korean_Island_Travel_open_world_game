import { SPEEDS, type ConstituentName } from './constituents';
import { PHASE_T } from '../ui/texts';

const DEG = Math.PI / 180;

/** 성분 하나: 높이 = amp × cos(speed·t − phase). speed는 도/시간, phase는 도, t는 게임 시간(시). */
export interface TideTerm {
  name: string;
  speed: number;
  amp: number;
  phase: number;
}

/** 물때 모형: 평균 높이 z0(m)에 성분들을 더한다. 높이 기준 0 m는 게임의 평균 해수면. */
export interface TideModel {
  z0: number;
  terms: TideTerm[];
}

export function term(name: ConstituentName, amp: number, phase = 0): TideTerm {
  return { name, speed: SPEEDS[name], amp, phase };
}

/**
 * 0단계 물때 시안의 2성분 모형(인천 평균에서 뽑은 M2 2.92 m, S2 1.11 m).
 * t = 0이 사리 만조. 시안은 t = 1.13(아침 7시)에서 시작한다.
 */
export const PROTOTYPE_MODEL: TideModel = {
  z0: 0,
  terms: [
    { name: 'M2', speed: 360 / 12.4206012, amp: 2.92, phase: 0 },
    { name: 'S2', speed: 30, amp: 1.11, phase: 0 },
  ],
};

/** t시(게임 시간)의 물 높이(m). */
export function level(m: TideModel, t: number): number {
  let h = m.z0;
  for (const c of m.terms) h += c.amp * Math.cos((c.speed * t - c.phase) * DEG);
  return h;
}

/** t시의 물 높이 변화 속도(m/시). 음수면 빠지는 중. */
export function rate(m: TideModel, t: number): number {
  let r = 0;
  for (const c of m.terms) r -= c.amp * c.speed * DEG * Math.sin((c.speed * t - c.phase) * DEG);
  return r;
}

export type ExtremeKind = 'low' | 'high';

export interface SearchOptions {
  /** 훑는 간격(시). 기본 1/30시 = 2분 */
  step?: number;
  /** 최대로 앞을 볼 시간(시) */
  maxHours?: number;
}

/** t 뒤의 다음 저조(low)나 고조(high) 시각. 못 찾으면 null. 시안과 같은 방법(훑기 + 이분법)을 쓴다. */
export function nextExtreme(m: TideModel, t: number, kind: ExtremeKind, opts: SearchOptions = {}): number | null {
  const st = opts.step ?? 1 / 30;
  const steps = Math.ceil((opts.maxHours ?? 30) / st);
  let a = t;
  let ra = rate(m, a);
  for (let i = 0; i < steps; i++) {
    const b = a + st;
    const rb = rate(m, b);
    const hit = kind === 'low' ? ra < 0 && rb >= 0 : ra > 0 && rb <= 0;
    if (hit) {
      let lo = a;
      let hi = b;
      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        if (rate(m, mid) < 0 === ra < 0) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    }
    a = b;
    ra = rb;
  }
  return null;
}

/**
 * t 뒤에 물 높이가 h를 지나는 시각. up = true면 아래에서 위로(물이 그 높이까지 차오름),
 * false면 위에서 아래로. 이미 그 쪽에 있으면 t를 돌려준다. 못 찾으면 null.
 */
export function nextCrossing(m: TideModel, t: number, h: number, up: boolean, opts: SearchOptions = {}): number | null {
  const st = opts.step ?? 1 / 30;
  const steps = Math.ceil((opts.maxHours ?? 36) / st);
  let a = t;
  const va = level(m, a) - h;
  if (up ? va >= 0 : va <= 0) return t;
  for (let i = 0; i < steps; i++) {
    const b = a + st;
    const vb = level(m, b) - h;
    if (up ? vb >= 0 : vb <= 0) {
      let lo = a;
      let hi = b;
      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        const vm = level(m, mid) - h;
        if (up ? vm >= 0 : vm <= 0) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    a = b;
  }
  return null;
}

/** t까지 지난 hours시간 동안의 가장 높은 물 높이. 젖은 모래 자국을 그릴 때 쓴다. */
export function maxOver(m: TideModel, t: number, hours = 1.5, samples = 12): number {
  let mx = -Infinity;
  for (let i = 0; i <= samples; i++) mx = Math.max(mx, level(m, t - (hours * i) / samples));
  return mx;
}

/** from~to 사이에서 물 높이가 crest보다 낮은(그 높이의 땅이 드러난) 구간 목록. */
export function exposedSpans(m: TideModel, from: number, to: number, crest: number, step = 1 / 30): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let t = from;
  let below = level(m, t) < crest;
  let start = below ? t : NaN;
  while (t < to) {
    const n = Math.min(to, t + step);
    const nb = level(m, n) < crest;
    if (nb !== below) {
      let lo = t;
      let hi = n;
      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        if (level(m, mid) < crest === below) lo = mid;
        else hi = mid;
      }
      const x = (lo + hi) / 2;
      if (nb) start = x;
      else spans.push([start, x]);
      below = nb;
    }
    t = n;
  }
  if (below) spans.push([start, to]);
  return spans;
}

export type SpringNeapName = (typeof PHASE_T)[keyof typeof PHASE_T];

/**
 * 사리·조금 단계. M2와 S2가 같은 방향으로 겹칠 때가 사리다. 시안과 같은 기준(사리에서 2.2일 안: 사리 무렵, 5.2일 넘게: 조금 무렵).
 * M2나 S2가 없으면 null.
 */
export function springNeap(m: TideModel, t: number): { daysFromSpring: number; cycleDays: number; name: SpringNeapName } | null {
  const a = m.terms.find((c) => c.name === 'M2');
  const b = m.terms.find((c) => c.name === 'S2');
  if (!a || !b) return null;
  const beatSpeed = b.speed - a.speed; // 도/시간
  const cycleDays = 360 / beatSpeed / 24;
  const psi = (((beatSpeed * t - (b.phase - a.phase)) % 360) + 360) % 360;
  const daysFromSpring = (Math.min(psi, 360 - psi) / 360) * cycleDays;
  const name: SpringNeapName = daysFromSpring < 2.2 ? PHASE_T.spring : daysFromSpring > 5.2 ? PHASE_T.neap : PHASE_T.mid;
  return { daysFromSpring, cycleDays, name };
}

/** 가장 가까운 사리(또는 조금)의 시각. kind = 'spring' | 'neap'. */
export function nextSpringNeap(m: TideModel, t: number, kind: 'spring' | 'neap'): number | null {
  const a = m.terms.find((c) => c.name === 'M2');
  const b = m.terms.find((c) => c.name === 'S2');
  if (!a || !b) return null;
  const beatSpeed = b.speed - a.speed;
  const target = kind === 'spring' ? 0 : 180;
  const psi = (((beatSpeed * t - (b.phase - a.phase)) % 360) + 360) % 360;
  const ahead = (((target - psi) % 360) + 360) % 360;
  return t + ahead / beatSpeed;
}

/** Past extrema in [t0-hours, t0), latest first. Includes turn points at the left boundary. */
export function previousExtrema(m: TideModel, t0: number, hours = 13): { t: number; kind: ExtremeKind }[] {
  if (!Number.isFinite(t0) || !Number.isFinite(hours) || hours <= 0) return [];
  const from = t0 - hours, step = 1 / 30, out: { t: number; kind: ExtremeKind }[] = [];
  // An exact zero at the right endpoint belongs to the present, not the past.
  let b = t0, rb = rate(m,b);
  for (let i = 1, steps = Math.ceil(hours / step); i <= steps; i++) {
    const a = Math.max(from,t0 - i * step), ra = rate(m,a);
    if (!Number.isFinite(ra) || !Number.isFinite(rb)) return [];
    const kind = ra <= 0 && rb > 0 ? 'low' : ra >= 0 && rb < 0 ? 'high' : null;
    if (kind !== null) {
      let lo = a, hi = b;
      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2, r = rate(m, mid);
        if (kind === 'low' ? r <= 0 : r >= 0) lo = mid;
        else hi = mid;
      }
      const t = Math.max(from,(lo + hi) / 2);
      if (t < t0 - 1e-8 && (!out.length || Math.abs(out.at(-1)!.t - t) > 1e-6)) out.push({t,kind});
    }
    b = a; rb = ra;
  }
  return out;
}
