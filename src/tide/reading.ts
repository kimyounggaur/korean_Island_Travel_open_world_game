import { thresholds } from '../photo/kind';
import { nextBerthWindow } from '../play/berthing';
import { REST_T } from '../ui/texts';
import type { Berth } from '../world/pier-plan';
import { level, nextExtreme, rate, springNeap, type ExtremeKind, type TideModel } from './model';

export type TidePhase = 'low' | 'high' | 'ebb' | 'flood';
export interface ExtremeReading { t: number; water: number }

/** Hysteresis belongs to village poses. Photos and water motion use instantaneous values. */
export function phaseAt(water: number, velocity: number, crest = -2, previous?: TidePhase): TidePhase {
  const {low, high} = thresholds({}, crest);
  if (water <= low || (previous === 'low' && water < low + .1 - 1e-10)) return 'low';
  if (water >= high || (previous === 'high' && water > high - .1 + 1e-10)) return 'high';
  if (Math.abs(velocity) < 1e-9 && (previous === 'ebb' || previous === 'flood')) return previous;
  return velocity < 0 ? 'ebb' : 'flood';
}

export function extremeAfter(model: TideModel, t: number, kind: ExtremeKind): ExtremeReading | null {
  if (!Number.isFinite(t)) return null;
  // The midpoint returned by bisection can be on either side of the turning point.
  const time = nextExtreme(model, t + 1e-7, kind);
  if (time === null || !(time > t) || !Number.isFinite(time)) return null;
  const water = level(model, time);
  return Number.isFinite(water) ? { t: time, water } : null;
}

function forecastLows(model: TideModel, t: number, crest: number) {
  const low = extremeAfter(model, t, 'low');
  const secondLow = low && extremeAfter(model, low.t, 'low');
  const threshold = thresholds({}, crest).low;
  return {
    low, secondLow,
    exposed: !!low && low.water < crest,
    reachesLow: !!low && low.water <= threshold,
    neapHint: !!low && !!secondLow && low.water > threshold && secondLow.water > threshold,
  };
}

/** Call on open / confirm. Berth forecasts are intentionally not on the frame path. */
export function forecastAt(model: TideModel, t: number, crest = -2, berths: readonly Berth[] = []) {
  return {
    ...forecastLows(model, t, crest),
    high: extremeAfter(model, t, 'high'),
    cycle: springNeap(model, t),
    windows: berths.map(berth => ({ pierId: berth.pierId, side: berth.side, window: nextBerthWindow(berth, model, t) })),
  };
}

export function gameDay(t: number, clockOffset: number): number {
  return Math.floor((t + clockOffset) / 24);
}

export function describeReading(time: string, phase: TidePhase, velocity: number) {
  return { now: REST_T.now(time, phase), direction: velocity < 0 ? REST_T.ebb : REST_T.flood };
}

/** One reader per region. Avoid recomputing the next two lows every frame. */
export class TideReader {
  private previous?: TidePhase;
  private lastTime?: number;
  private frozen = false;
  private upcoming?: ReturnType<typeof forecastLows>;
  constructor(private readonly model: TideModel, private readonly crest = -2) {}

  reset(): void {
    this.previous = undefined;
    this.lastTime = undefined;
    this.frozen = false;
    this.upcoming = undefined;
  }

  update(t: number, skipping: boolean) {
    if (this.lastTime !== undefined && t < this.lastTime) this.reset();
    let neapCrossed = false;
    if (!skipping || !this.previous) {
      const v = rate(this.model, t);
      const velocity = Math.abs(v) < 1e-9 ? rate(this.model, t + 1e-5) : v;
      this.previous = phaseAt(level(this.model, t), velocity, this.crest, this.frozen ? undefined : this.previous);
      const next = this.upcoming?.low;
      if (!this.frozen && next && this.lastTime !== undefined && this.lastTime < next.t && next.t <= t) {
        neapCrossed = !!this.upcoming?.neapHint;
      }
      if (!this.upcoming || this.frozen || (next && t >= next.t)) {
        this.upcoming = forecastLows(this.model, t, this.crest);
      }
    }
    this.lastTime = t;
    this.frozen = skipping;
    return { phase: this.previous, neapCrossed, exposed: !!this.upcoming?.exposed, neapHint: !!this.upcoming?.neapHint };
  }
}
