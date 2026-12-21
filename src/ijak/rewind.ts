import { VILLAGE_COPY } from "../ui/texts";
import { level, maxOver, previousExtrema, rate, springNeap, type TideModel, type ExtremeKind } from '../tide/model';
import { DRAFT } from '../play/boat';
import type { GameClock } from '../play/clock';
import type { Berth } from '../world/pier-plan';
import { boatReading, type RestSeat } from './rest';
import { PHASE_T } from '../ui/texts';

export const REWIND_MINUTES = 780;
export const REWIND_HOURS = 13;
export const SNAP_MINUTES = 5;
export type RewindView = { t: number; water: number; wet: number; ago: number };
export interface RewindPoint { ago: number; water: number; kind?: ExtremeKind }
export interface RewindWindow {
  t0: number;
  nowWater: number;
  curve: RewindPoint[];
  low: number | null;
  high: number | null;
  uncovered: boolean;
  neap: boolean;
}

export const clampAgo = (value: number) => Number.isFinite(value) ? Math.max(0, Math.min(REWIND_MINUTES, value)) : 0;
export function slideAgo(startAgo: number, dx: number, width: number): number {
  if (!(width > 0)) return clampAgo(startAgo);
  return clampAgo(startAgo - dx * REWIND_MINUTES / width);
}
export function stripAgo(fraction: number): number { return clampAgo(REWIND_MINUTES * (1 - fraction)); }
export function snapAgo(ago: number, window: RewindWindow): number {
  const n = clampAgo(ago);
  if (n === 0 || n === REWIND_MINUTES) return n;
  const candidates = [0, window.low, window.high].filter((v): v is number => v !== null)
    .sort((a, b) => Math.abs(a - n) - Math.abs(b - n));
  return candidates.length && Math.abs(n - candidates[0]) <= SNAP_MINUTES ? candidates[0] : n;
}
export function rewindWindow(model: TideModel, t0: number, crest: number): RewindWindow {
  const extrema = previousExtrema(model, t0, REWIND_HOURS);
  const ago = (t: number) => clampAgo((t0 - t) * 60);
  const curve = Array.from({ length: 157 }, (_, i) => {
    const minutes = REWIND_MINUTES - 5 * i;
    return { ago: minutes, water: level(model, t0 - minutes / 60) } as RewindPoint;
  });
  for (const e of extrema) curve.push({ ago: ago(e.t), water: level(model, e.t), kind: e.kind });
  curve.sort((a,b) => b.ago-a.ago);
  const last = (kind: ExtremeKind) => {
    const e = extrema.find(x => x.kind === kind); return e ? ago(e.t) : null;
  };
  const nowWater = level(model, t0);
  const uncovered = Math.min(nowWater, level(model, t0 - REWIND_HOURS), ...extrema.filter(e => e.kind === 'low').map(e => level(model, e.t))) < crest;
  // The phrase "a neap tide" describes the current regime, never infers it from the height alone.
  const neap = springNeap(model, t0)?.name === PHASE_T.neap;
  return {t0, nowWater, curve, low:last('low'), high:last('high'), uncovered, neap};
}
export function rewindView(model: TideModel, window: RewindWindow, ago: number): RewindView {
  const minutes = clampAgo(ago), t = window.t0 - minutes / 60;
  return { t, water: level(model, t), wet: maxOver(model, t), ago: minutes };
}
export function rewindBoatWater(water: number, berth: Pick<Berth, 'dockBottom'> | null): number {
  return berth ? Math.max(water, berth.dockBottom + DRAFT) : water;
}
export function rewindDuration(before: number, after: number, closing = false): number {
  const hours = Math.abs(before - after) / 60;
  if (hours === 0) return 0;
  return closing ? Math.min(1.2, .3 + .1 * hours) : Math.min(3.5, 1.2 + .25 * hours);
}
export function rewindClock(clock: Pick<GameClock,'clockText'|'clockOffset'>, window: RewindWindow, view: RewindView): string {
  if (view.ago < 1e-6) return (VILLAGE_COPY.rewind.text01 + String(clock.clockText(window.t0)));
  const mins = Math.round(view.ago), h = Math.floor(mins / 60), m = mins % 60;
  const relative = h ? ("" + String(h) + VILLAGE_COPY.rewind.text02 + String(m ? (" " + String(m) + VILLAGE_COPY.rewind.text03) : '')) : ("" + String(m) + VILLAGE_COPY.rewind.text03);
  const rounded = Math.round((view.t + clock.clockOffset) * 12) / 12 - clock.clockOffset;
  const beforeMidnight = Math.floor((view.t + clock.clockOffset) / 24) < Math.floor((window.t0 + clock.clockOffset) / 24);
  const roundedIntoToday = beforeMidnight &&
    Math.floor((rounded + clock.clockOffset + 1e-8) / 24) === Math.floor((window.t0 + clock.clockOffset) / 24);
  // A value just before midnight may round up to 00:00, i.e. the end of the previous day.
  return ("" + String(relative) + VILLAGE_COPY.rewind.text04 + String(beforeMidnight ? VILLAGE_COPY.rewind.text05 : '') + String(roundedIntoToday ? '24:00' : clock.clockText(rounded + 1e-8)) + VILLAGE_COPY.rewind.text06);
}
const fmt = (n: number) => (n > 0 ? '+' : '') + n.toFixed(1) + 'm';
export function rewindStatus(model: TideModel, window: RewindWindow, view: RewindView): string {
  const delta = view.water - window.nowWater;
  const change = Math.abs(delta) < .1 ? VILLAGE_COPY.rewind.text07 : (VILLAGE_COPY.rewind.text08 + String(Math.abs(delta).toFixed(1)) + "m " + String(delta > 0 ? VILLAGE_COPY.rewind.text09 : VILLAGE_COPY.rewind.text10));
  const v = rate(model, view.t);
  const direction = Math.abs(v) < 1e-4
    ? rate(model, view.t - 1/120) < 0 ? VILLAGE_COPY.rewind.text11 : VILLAGE_COPY.rewind.text12
    : v < 0 ? VILLAGE_COPY.rewind.text13 : VILLAGE_COPY.rewind.text14;
  return (VILLAGE_COPY.rewind.text15 + String(fmt(view.water)) + " · " + String(direction) + " · " + String(change));
}
export function rewindContext(
  seat: RestSeat, crest: number, window: RewindWindow, view: RewindView,
  berth: Berth | null, clear: (b: Berth, w: number) => boolean,
): string {
  if (seat === 'largeBeach') {
    if (!window.uncovered) return VILLAGE_COPY.rewind.text16 + (window.neap ? VILLAGE_COPY.rewind.text17 : '');
    return view.water < crest ? VILLAGE_COPY.rewind.text18 : VILLAGE_COPY.rewind.text19;
  }
  if (berth?.pierId !== 'ijak-pier') return VILLAGE_COPY.rewind.text20;
  const state = boatReading(berth, view.water, false, clear);
  switch (state) {
    case 'ready': case 'stillReady': return VILLAGE_COPY.rewind.text21;
    case 'shallow': return VILLAGE_COPY.rewind.text22;
    case 'grounded': return VILLAGE_COPY.rewind.text23;
    default: return VILLAGE_COPY.rewind.text24;
  }
}
export class RewindMotion {
  ago = 0;
  private motion: { from: number; to: number; elapsed: number; duration: number; closing: boolean } | null = null;
  get closing(): boolean { return !!this.motion?.closing; }
  get animating(): boolean { return !!this.motion; }
  choose(ago: number, calm = false, closing = false): boolean {
    const target = clampAgo(ago);
    const duration = calm ? 0 : rewindDuration(this.ago, target, closing);
    if (!duration) { this.set(target); return closing; }
    this.motion = { from: this.ago, to: target, elapsed: 0, duration, closing };
    return false;
  }
  stop(): void { this.motion = null; }
  set(ago: number): void { this.ago = clampAgo(ago); this.stop(); }
  /** Return true only when an exit transition reached the present. */
  advance(dt: number): boolean {
    const m = this.motion;
    if (!m) return false;
    m.elapsed += Number.isFinite(dt) ? Math.max(0, dt) : 0;
    const k = Math.min(1, m.elapsed / m.duration);
    const e = k*k*(3-2*k);
    this.ago = m.from + (m.to - m.from) * e;
    if (k < 1) return false;
    this.set(m.to);
    return m.closing;
  }
}
