import type { LeverStep } from './lever';

/** 안내가 실제 나타난 때부터 8초 동안 재표시를 억제한다. 게임 시간(조석 시각)은 사용하지 않는다. */
export class LeverNotice {
  private last = -Infinity;

  reset(): void {
    this.last = -Infinity;
  }

  update(now: number, active: boolean, step: LeverStep, tooFast: () => boolean, show: () => boolean): boolean {
    if (!active || (step !== 1 && step !== 2) || now - this.last < 8) return false;
    if (!tooFast() || !show()) return false;
    this.last = now;
    return true;
  }
}
