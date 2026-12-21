import { level, rate, type TideModel } from '../tide/model';
import { extremeAfter, type ExtremeReading } from '../tide/reading';
import type { MooringSlack } from './mooring-hands';

export function waterDirection(velocity: number) {
  if (!Number.isFinite(velocity)) return 'unknown';
  return velocity < -1e-9 ? 'ebb' : velocity > 1e-9 ? 'flood' : 'steady';
}

/** Observes the real clock of one berth, never the time shown by a preview. */
export class MooringWater {
  readonly initial: number;
  readonly velocity: number;
  private min: number;
  private checked: number;
  private next: ExtremeReading | null;
  private notified = false;

  constructor(private readonly model: TideModel, readonly landedAt: number) {
    this.initial = this.min = level(model, landedAt);
    this.velocity = rate(model, landedAt);
    this.checked = landedAt;
    this.next = extremeAfter(model, landedAt, 'low');
  }
  get minimum(): number { return this.min; }
  get dropped(): boolean {
    return Number.isFinite(this.initial) && this.initial - this.min > 1 + 1e-9;
  }
  advance(time: number): void {
    if (!Number.isFinite(time) || time <= this.checked || !Number.isFinite(this.min)) return;
    const value = level(this.model, time);
    if (!Number.isFinite(value)) return;
    this.min = Math.min(value, this.min);
    // Long rest scenes can jump over several complete tides in a single frame.
    while (this.next && this.next.t <= time) {
      const low = this.next;
      this.next = null;
      if (!(low.t > this.checked) || !Number.isFinite(low.water)) break;
      this.min = Math.min(this.min, low.water);
      this.checked = low.t;
      this.next = extremeAfter(this.model, low.t, 'low');
    }
    this.checked = time;
  }
  appearance(chosen: MooringSlack | null): MooringSlack | null {
    return chosen === 'tight' && this.dropped ? 'generous' : chosen;
  }
  takeNotice(chosen: MooringSlack | null, canNotify: boolean): boolean {
    if (!canNotify || chosen !== 'tight' || this.notified || !this.dropped) return false;
    this.notified = true;
    return true;
  }
}
