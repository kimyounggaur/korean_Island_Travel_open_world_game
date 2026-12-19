/** 배 조종대의 유지형 추진 입력과 속도 단위 변환. */
export type LeverStep = -1 | 0 | 1 | 2 | 3;

export const LEVER_Y: Readonly<Record<LeverStep, number>> = Object.freeze({
  [-1]: -0.4,
  [0]: 0,
  [1]: 0.3,
  [2]: 0.6,
  [3]: 1,
});

export class Lever {
  private value: LeverStep = 0;

  get step(): LeverStep {
    return this.value;
  }

  /** 칸 변경에 성공했을 때만 true다. */
  set(value: number): boolean {
    if (!Number.isInteger(value) || value < -1 || value > 3 || value === this.value) return false;
    this.value = value as LeverStep;
    return true;
  }

  up(): boolean {
    return this.set(this.value + 1);
  }

  down(): boolean {
    return this.set(this.value - 1);
  }

  neutral(): boolean {
    return this.set(0);
  }

  y(): number {
    return LEVER_Y[this.value];
  }
}

export const toKnots = (v: number): number => Math.abs(v) * 1.943844;

export function formatKnots(v: number): string {
  const kn = toKnots(v);
  const tenths = Math.round(kn * 10);
  return tenths >= 100 ? String(Math.round(kn)) : (tenths / 10).toFixed(1);
}
