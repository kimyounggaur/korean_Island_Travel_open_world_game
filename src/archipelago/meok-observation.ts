import { meokHintInRange, meokInRange, type MeokCapture, type MeokGeometry, type MeokMeasure } from './meok-geometry';

export interface MeokSample {
  x: number;
  z: number;
  water: number;
  dt: number;     // elapsed real seconds for this physics substep
  rawDt: number;  // original render-frame interval, before subdivision
  moving: boolean; // true only for direct steering/lever input
  eligible: boolean; // boat, no warning/skip/displacement/transition/modal
  stationary: boolean; // neutral, no direction, |speed| <= .10, hull depth >= .95
}
export type MeokPhase = 'idle' | 'approach' | 'near' | 'captured' | 'review' | 'recorded';
export interface MeokObservationState {
  phase: MeokPhase;
  measure: MeokMeasure | null;
  candidate: MeokCapture | null;
  ready: boolean;
}
const EPS = 1e-8;
const ARM = 1, NEAR = .3, DISTANCE = 5, STOP = .8, INTERVAL = .1;
interface DirectBatch { start: MeokSample; end: MeokSample; distance: number; elapsed: number }

export class MeokObservation {
  private previous: MeokSample | null = null;
  private measure: MeokMeasure | null = null;
  private side: 1 | -1 | 0 = 0;
  private traveled = 0;
  private near: MeokCapture | null = null;
  private nearAbs = Infinity;
  private capture: MeokCapture | null = null;
  private still = 0;
  private waitForExit = false;
  private batch: DirectBatch | null = null;
  private refresh = 0;

  constructor(private geometry: Pick<MeokGeometry, 'measure'>) {}
  get candidate(): MeokCapture | null { return this.capture; }
  get ready(): boolean { return this.capture !== null && this.still + EPS >= STOP; }
  get state(): MeokObservationState {
    return {
      phase: this.ready ? 'review' : this.capture ? 'captured' : this.waitForExit ? 'recorded' :
        this.near ? 'near' : this.side ? 'approach' : 'idle',
      candidate: this.candidate, ready: this.ready, measure: this.measure,
    };
  }
  private abandonApproach() {
    this.side = 0; this.traveled = 0; this.near = null; this.nearAbs = Infinity; this.batch = null;
  }
  /** Invalidation clears tracking and the safe-stop gate, never a captured picture. */
  invalidate() {
    this.previous = null; this.measure = null; this.still = 0; this.refresh = 0; this.abandonApproach();
  }
  interrupt(): void { this.invalidate(); }
  /** One successful write or explicit retry clears the candidate.
   * A distinct departure and reentry is required before a second picture.
   */
  retry(): void {
    this.capture = null; this.waitForExit = true; this.invalidate();
  }
  recorded(): void {
    this.retry();
  }
  private chooseArm(gap: number): void {
    if (gap >= ARM) this.side = 1;
    else if (gap <= -ARM) this.side = -1;
  }
  private captureNear() {
    if (this.near) this.capture = Object.freeze({ ...this.near });
    this.batch = null; this.near = null; this.nearAbs = Infinity;
  }
  private consider(x: number, z: number, water: number, abs: number) {
    if (Math.abs(abs) >= this.nearAbs - EPS || !meokInRange(x, z)) return;
    this.near = { x, z, water, direction: this.side > 0 ? 'join' : 'open' };
    this.nearAbs = Math.abs(abs);
  }
  /** Evaluate the direct segment endpoints at ONE current water level.
   * Movement is batched at roughly 10 Hz but each input step is continuity-checked.
   */
  private evaluate(batch: DirectBatch, water: number) {
    if (this.capture) return;
    const a = this.geometry.measure(batch.start.x, batch.start.z, water);
    const b = this.geometry.measure(batch.end.x, batch.end.z, water);
    this.measure = b;
    if (!a || !b) { this.abandonApproach(); return; }
    if (!this.side) this.chooseArm(a.gap);
    if (!this.side) { this.chooseArm(b.gap); return; }
    if (!this.near && a.gap * this.side <= -ARM) {
      // Water may have changed the original side. Re-arm there; prior direct
      // progress must not count as movement toward this new crossing.
      this.side = a.gap > 0 ? 1 : -1;
      this.traveled = 0;
    }
    this.traveled += batch.distance;
    const prev = a.gap * this.side, next = b.gap * this.side;
    if (this.near && prev > NEAR + EPS) {
      this.near = null; this.nearAbs = Infinity;
    }
    if (this.traveled + EPS >= DISTANCE && next < prev - EPS) {
      if (prev >= 0 && next <= 0) {
        let lo = 0, hi = 1, best = 0, bestAbs = Infinity;
        // Refine along the actual moved segment, not a fixed world trigger.
        for (let i = 0; i < 14; i++) {
          const t = (lo + hi) / 2;
          const x = batch.start.x + (batch.end.x - batch.start.x) * t;
          const z = batch.start.z + (batch.end.z - batch.start.z) * t;
          const mid = this.geometry.measure(x, z, water);
          if (!mid) break;
          const abs = Math.abs(mid.gap);
          if (abs < bestAbs) { best = t; bestAbs = abs; }
          if (this.side * mid.gap > 0) lo = t;
          else hi = t;
          if (bestAbs < .0001) break;
        }
        if (Number.isFinite(bestAbs)) this.consider(
          batch.start.x + (batch.end.x - batch.start.x) * best,
          batch.start.z + (batch.end.z - batch.start.z) * best, water, bestAbs);
      } else if (prev >= -NEAR - EPS && Math.abs(next) <= NEAR + EPS) {
        this.consider(batch.end.x, batch.end.z, water, Math.abs(b.gap));
      }
    }
    if (this.near) {
      // A valid directly approached near-image already exists. A moving tide
      // may shift the -0.3° boundary between batches; only a new, same-water
      // segment that continues toward the opposite side may confirm it.
      if (next <= -NEAR + EPS && next < prev - EPS) this.captureNear();
      else if (next > NEAR + EPS || prev < -NEAR - EPS) { this.near = null; this.nearAbs = Infinity; }
    }
  }
  private checkStop(sample: MeokSample, distance: number) {
    if (!sample.stationary || sample.moving || distance > .10 * sample.dt + EPS) { this.still = 0; return; }
    if (!this.capture && !this.near) { this.still = 0; return; }
    if (!this.capture) {
      // Check the live angle as well as the last valid direct entry.
      this.measure = this.geometry.measure(sample.x, sample.z, sample.water);
      if (!this.measure || Math.abs(this.measure.gap) > NEAR + EPS) {
        this.near = null; this.nearAbs = Infinity; this.still = 0; return;
      }
    }
    this.still = Math.min(STOP, this.still + sample.dt);
    if (!this.capture && this.still + EPS >= STOP) this.captureNear();
  }
  update(sample: MeokSample): MeokObservationState {
    const { x, z, water, dt, rawDt } = sample;
    if (!sample.eligible || ![x, z, water, dt, rawDt].every(Number.isFinite) ||
        !(dt > 0 && dt <= .25 && rawDt > 0 && rawDt <= .25)) {
      this.invalidate(); return this.state;
    }
    const old = this.previous;
    const distance = old ? Math.hypot(x - old.x, z - old.z) : 0;
    if (old && distance > 24 * dt + .00001) {
      this.invalidate(); return this.state;
    }
    this.previous = { ...sample };
    const inside = meokInRange(x, z);
    if (this.waitForExit && !inside) this.waitForExit = false;
    this.refresh += dt;
    if (!meokHintInRange(x, z)) this.measure = null;
    else if (this.refresh + EPS >= INTERVAL || !this.measure) {
      this.measure = this.geometry.measure(x, z, water);
      this.refresh = 0;
    }
    if (this.capture) {
      this.checkStop(sample, distance); return this.state; // works outside the corridor
    }
    if (!inside || this.waitForExit) {
      this.abandonApproach(); this.still = 0; return this.state;
    }
    if (!this.measure) { this.abandonApproach(); this.still = 0; return this.state; }
    if (!this.side) this.chooseArm(this.measure.gap);
    const direct = old && meokInRange(old.x, old.z) && sample.moving && distance > 1e-7;
    if (direct) {
      this.still = 0;
      if (this.batch) {
        this.batch.end = { ...sample }; this.batch.distance += distance; this.batch.elapsed += dt;
      } else {
        this.batch = { start: old, end: { ...sample }, distance, elapsed: dt };
      }
      if (this.batch.elapsed + EPS >= INTERVAL) {
        const batch = this.batch; this.batch = null; this.evaluate(batch, water);
      }
    } else {
      if (this.batch) {
        const batch = this.batch; this.batch = null;
        // Closing an unfinished movement batch at a stationary frame must
        // use the final directly controlled water value, not a later tide.
        this.evaluate(batch, batch.end.water);
      }
      // Natural drift never adds movement or completes a crossing.
      this.checkStop(sample, distance);
    }
    return this.state;
  }
}
