/** One puzzle per panel. Only a deliberate length choice completes a berth. */
export type MooringSlack = 'tight' | 'generous';
export type HandStep = 'hook' | 'wrap' | 'knot' | 'length' | 'closing';
export const HOLD_MS = 600;
const HOOK_RADIUS = [24, 32, 44] as const;

export class MooringHands {
  step: HandStep;
  hookMisses = 0;
  halfTurns = 0;
  knotIndex = 0;
  knotMisses = 0;
  private priorAngle: number | null = null;
  private direction = 0;
  private arc = 0;

  constructor(readonly lesson = false, readonly quick = false) {
    this.step = lesson ? 'knot' : 'hook';
  }
  get hookRadius(): number { return HOOK_RADIUS[this.hookMisses] ?? Infinity; }
  get turns(): number { return (this.halfTurns + this.arc / Math.PI) / 2; }
  hook(distance = 0): void {
    if (this.step !== 'hook' || !Number.isFinite(distance) || distance < 0) return;
    if (distance <= this.hookRadius) this.step = 'wrap';
    else this.hookMisses++;
  }

  /** Finger-up/cancel preserves only completed half turns. */
  release(): void {
    this.priorAngle = null;
    this.direction = this.arc = 0;
  }
  private addHalves(count: number): void {
    this.halfTurns = Math.min(4, this.halfTurns + count);
    if (this.halfTurns === 4) {
      this.step = 'knot';
      this.release();
    }
  }
  wind(): void {
    if (this.step !== 'wrap') return;
    this.release();
    this.addHalves(2);
  }
  /** x,y are CSS pixels relative to the bollard. Keep the ±π seam continuous. */
  move(x: number, y: number): void {
    if (this.step !== 'wrap') return;
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x, y) <= 16) {
      this.priorAngle = null;
      return;
    }
    const angle = Math.atan2(y, x);
    const prior = this.priorAngle;
    this.priorAngle = angle;
    if (prior === null) return;
    const delta = Math.atan2(Math.sin(angle - prior), Math.cos(angle - prior));
    if (Math.abs(delta) > Math.PI / 2 + 1e-9 || Math.abs(delta) < 1e-9) return;
    if (!this.direction) this.direction = Math.sign(delta);
    this.arc = Math.max(0, this.arc + delta * this.direction);
    if (this.arc < 1e-9) this.arc = this.direction = 0;
    if (this.arc >= Math.PI - 1e-9) {
      this.arc = Math.max(0, this.arc - Math.PI);
      // A sample can cross the half-turn boundary. Its remainder already
      // establishes a direction for the next half, unless the hand stops there.
      this.direction = this.arc > 1e-9 ? Math.sign(delta) : 0;
      this.addHalves(1);
    }
  }
  join(hit = true): void {
    if (this.step !== 'knot') return;
    if (!hit && ++this.knotMisses < 3) return;
    this.knotMisses = 0;
    if (++this.knotIndex === 3) this.step = this.lesson ? 'closing' : 'length';
  }
  shortcut(): void {
    if (this.lesson || !this.quick || this.step !== 'wrap') return;
    this.release();
    this.halfTurns = 4;
    this.knotIndex = 3;
    this.step = 'length';
  }
  choose(): boolean {
    if (this.step !== 'length') return false;
    this.step = 'closing';
    return true;
  }
}
