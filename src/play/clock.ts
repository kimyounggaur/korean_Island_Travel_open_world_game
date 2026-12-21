/**
 * 게임 시계. t는 게임 시간(시). comp배 빠르게 흐른다(60배면 실제 1초 = 바다 1분).
 * 건너뛰기는 몇 초에 걸쳐 부드럽게 넘어간다(0단계 시안과 같은 길이 규칙).
 */
export class GameClock {
  private _t: number;
  comp: number;
  /** 화면의 시각 = (t + clockOffset) mod 24 */
  clockOffset: number;
  private skip: { from: number; to: number; dur: number; k: number } | null = null;

  constructor(t0: number, comp = 60, clockOffset = 0) {
    this._t = t0;
    this.comp = comp;
    this.clockOffset = clockOffset;
  }

  get t(): number {
    return this._t;
  }

  /** 시각을 직접 바꾸면 진행 중이던 건너뛰기는 취소된다. */
  set t(v: number) {
    this._t = v;
    this.skip = null;
  }

  cancelSkip(): void {
    this.skip = null;
  }

  get skipping(): boolean {
    return this.skip !== null;
  }

  /** 실제 dt초만큼 흐르게 한다. 바뀐 게임 시간(시)을 돌려준다. */
  advance(dtSec: number): number {
    const before = this._t;
    if (this.skip) {
      const s = this.skip;
      s.k = Math.min(1, s.k + dtSec / s.dur);
      const e = s.k < 0.5 ? 2 * s.k * s.k : 1 - Math.pow(-2 * s.k + 2, 2) / 2;
      this._t = s.from + (s.to - s.from) * e;
      if (s.k >= 1) this.skip = null;
    } else {
      this._t += (dtSec * this.comp) / 3600;
    }
    return this._t - before;
  }

  /** to(게임 시)까지 건너뛰기 시작. 걸리는 실제 초 = min(5, 1.4 + 건너뛸 시간×0.4) */
  skipTo(to: number, durationSec?: number): void {
    if (this.skip || !Number.isFinite(to) || !(to > this._t)) return;
    const dur = durationSec ?? Math.min(5, 1.4 + (to - this._t) * 0.4);
    if (!Number.isFinite(dur) || dur <= 0) return;
    this.skip = { from: this._t, to, dur, k: 0 };
  }

  /** 하루 중 시각(0~24) */
  hourOfDay(): number {
    return (((this._t + this.clockOffset) % 24) + 24) % 24;
  }

  /** 'HH:MM' */
  clockText(t = this._t): string {
    const h = (((t + this.clockOffset) % 24) + 24) % 24;
    const H = Math.floor(h);
    const M = Math.floor((h - H) * 60);
    return String(H).padStart(2, '0') + ':' + String(M).padStart(2, '0');
  }
}
