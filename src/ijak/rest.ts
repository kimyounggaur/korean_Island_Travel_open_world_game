import { berthReady, nextBerthWindow } from '../play/berthing';
import { DRAFT } from '../play/boat';
import type { GameClock } from '../play/clock';
import { WALK } from '../play/walk';
import { level, type ExtremeKind, type TideModel } from '../tide/model';
import { extremeAfter, forecastAt } from '../tide/reading';
import type { Berth } from '../world/pier-plan';

export type RestSeat = 'plaza' | 'largeBeach';
export type RestKind = ExtremeKind | 'board' | 'fog';
export type BoatReading = 'ready' | 'stillReady' | 'grounded' | 'shallow' | 'blocked';
type Departure = (berth: Berth, water: number) => boolean;
// nextExtreme uses a 2-minute bracket and 24 bisections.
const TIME_EPS = 3e-9;

export function boatReading(berth: Berth, water: number, readyNow: boolean, clear: Departure): BoatReading {
  if (!berth.enabled || ![water, berth.dockBottom, berth.minWater, berth.maxWater].every(Number.isFinite)) return 'blocked';
  if (berthReady(berth, water)) {
    return clear(berth, water) ? (readyNow ? 'stillReady' : 'ready') : 'blocked';
  }
  if (water <= berth.dockBottom + DRAFT) return 'grounded';
  return water < berth.minWater ? 'shallow' : 'blocked';
}

export function longEnough(start: number, end: number, meters: number, comp: number): boolean {
  if (![start, end, meters, comp].every(Number.isFinite) || meters <= 0 || comp <= 0) return false;
  const required = 2 * meters / WALK.speed * comp;
  // Don't turn a mathematically equal interval into a pass through cancellation at large t.
  const rounding = Number.EPSILON * 8 * Math.max(1, Math.abs(start), Math.abs(end)) * 3600;
  return (end - start) * 3600 > required + rounding;
}

export interface RestChoice {
  kind: RestKind;
  target: number | null;
  enabled: boolean;
  water?: number;
  exposed?: boolean;
  neapHint?: boolean;
  boat?: BoatReading;
  minutes?: number;
}

interface RestInputs {
  model: TideModel;
  clock: Pick<GameClock, 't' | 'comp'>;
  crest: number;
  berth: Berth | null;
  meters: number | null;
  clear: Departure;
  /** Predicted end of the current game-only dawn event; absent when disabled or already clear. */
  fogClearTarget?: number | null;
}

/** Forecast only. Do not test ladder proximity or move the walker to make a future boarding possible. */
export function restMenu({model, clock, crest, berth, meters, clear, fogClearTarget}: RestInputs) {
  const { t, comp } = clock;
  const forecast = forecastAt(model, t, crest);
  const local = berth?.pierId === 'ijak-pier' ? berth : null;
  const water = level(model, t);
  const open = !!local && berthReady(local, water);
  const ready = open && clear(local, water);
  const choice = (kind: ExtremeKind): RestChoice => {
    const next = forecast[kind];
    if (!next) return { kind, target: null, enabled: false };
    return {
      kind, target: next.t, water: next.water, enabled: next.t - t + TIME_EPS >= .5,
      ...(kind === 'low' && { exposed: forecast.exposed, neapHint: forecast.neapHint }),
      ...(local && { boat: boatReading(local, next.water, ready, clear) }),
    };
  };
  const choices = [choice('low'), choice('high')].sort((a,b) => (a.target ?? Infinity) - (b.target ?? Infinity));
  let shortWindow: { start: number; minutes: number } | null = null;
  if (local?.enabled && !open && meters !== null && meters > 0 && Number.isFinite(meters) && comp > 0 && Number.isFinite(comp)) {
    const window = nextBerthWindow(local, model, t);
    if (window && window[0] > t) {
      const [start, end] = window;
      const minutes = Math.round((end - start) * 60);
      if (boatReading(local, level(model, start), false, clear) === 'ready') {
        if (longEnough(start, end, meters, comp)) choices.push({kind:'board', target:start, enabled:true, minutes});
        else shortWindow = {start, minutes};
      }
    }
  }
  if (fogClearTarget != null && Number.isFinite(fogClearTarget) && fogClearTarget > t) {
    const nextWater = level(model, fogClearTarget);
    choices.push({ kind: 'fog', target: fogClearTarget, enabled: true, water: nextWater,
      ...(local && { boat: boatReading(local, nextWater, ready, clear) }) });
  }
  return { choices, shortWindow, comp, berth };
}
export type RestMenu = ReturnType<typeof restMenu>;

/** Compare actual timestamps; matching HH:MM can describe a different tide on a later day. */
export function confirmedTarget(before: RestMenu, now: RestMenu, kind: RestKind): number | null {
  if (before.berth !== now.berth || before.comp !== now.comp) return null;
  const a = before.choices.find(c => c.kind === kind);
  const b = now.choices.find(c => c.kind === kind);
  if (!a?.enabled || !b?.enabled || a.target === null || b.target === null) return null;
  if (Math.abs(a.target - b.target) > TIME_EPS || a.boat !== b.boat || a.minutes !== b.minutes) return null;
  return b.target;
}

export function countHighs(model: TideModel, first: number, tail: number): number | null {
  let t = first;
  // The berth forecast is bounded to 16 days. Refuse malformed or non-progressing models.
  for (let n = 0; n < 16 * 24; n++) {
    const next = extremeAfter(model, t, 'high');
    if (!next) return null;
    if (next.t >= tail - TIME_EPS) return n;
    t = next.t;
  }
  return null;
}

export interface RestPlan {
  target: number;
  duration: number;
  long?: { first: number; tail: number; cycles: number };
}

export function restPlan(model: TideModel, from: number, target: number, kind: RestKind): RestPlan | null {
  const hours = target - from;
  if (!(hours > 0) || !Number.isFinite(hours)) return null;
  if (kind !== 'board' || hours <= 12.5) return { target, duration: Math.min(14, 5 + 1.2 * hours) };
  const low = extremeAfter(model, from, 'low');
  const high = extremeAfter(model, from, 'high');
  if (!low || !high) return null;
  const first = Math.min(low.t, high.t), tail = target - 2;
  if (!(from < first && first < tail && tail < target)) return null;
  const cycles = countHighs(model, first, tail);
  if (cycles === null) return null;
  return { target, duration: 10.4, long: { first, tail, cycles } };
}

/** Owns the game clock until the last frame, including holds where clock.skipping is false. */
export class RestScene {
  private elapsed = 0;
  private cancelled = false;

  constructor(private readonly clock: GameClock, readonly plan: RestPlan) {
    if (plan.long) clock.skipTo(plan.long.first, 4);
    else clock.skipTo(plan.target, plan.duration);
  }

  get progress(): number { return this.elapsed / this.plan.duration; }
  get opacity(): number {
    if (!this.plan.long || this.cancelled) return 0;
    return Math.max(0, Math.min(1, (this.elapsed - 4) / .6, (6.4 - this.elapsed) / .6));
  }
  get cycles(): number | null {
    return !this.cancelled && this.plan.long && this.elapsed >= 4.6 && this.elapsed < 5.8 ? this.plan.long.cycles : null;
  }
  get done(): boolean { return this.elapsed >= this.plan.duration; }

  cancel(): void {
    if (this.cancelled || this.done) return;
    this.cancelled = true;
    this.clock.cancelSkip();
  }

  advance(dt: number): void {
    if (this.cancelled || this.done || !Number.isFinite(dt) || dt <= 0) return;
    const { long, duration, target } = this.plan;
    const prev = this.elapsed;
    const next = prev + dt;
    this.elapsed = next >= duration - 1e-10 ? duration : next;
    if (!long) {
      this.clock.advance(this.elapsed - prev);
    } else {
      // Absolute boundaries consume excess dt once, even if a single frame spans both fades.
      for (const edge of [4, 4.6, 5.8, 6.4]) {
        if (Math.abs(this.elapsed - edge) < 1e-10) this.elapsed = edge;
      }
      if (prev < 4) {
        this.clock.advance(Math.min(4, this.elapsed) - prev);
        if (this.elapsed >= 4) this.clock.t = long.first;
      }
      if (prev < 4.6 && this.elapsed >= 4.6) this.clock.t = long.tail;
      if (prev < 6.4 && this.elapsed >= 6.4) this.clock.skipTo(target, 4);
      if (this.elapsed > 6.4) this.clock.advance(this.elapsed - Math.max(prev, 6.4));
    }
    if (this.done) this.clock.t = target;
  }
}
