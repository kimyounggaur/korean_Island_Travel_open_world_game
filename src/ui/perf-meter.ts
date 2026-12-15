/**
 * 프레임 시간(초)을 받아 지금 fps, 평균 fps, 가장 낮은 fps를 센다.
 * 실제 폰 측정표(docs/측정표.md)를 폰 화면의 숫자만 보고 채울 수 있게 하려고 만들었다.
 *
 * 주의: 넣는 값은 '게임 시간으로 줄인 dt'가 아니라 실제로 흐른 시간이어야 한다.
 * 게임 쪽 dt는 0.05초로 잘라 쓰기 때문에, 그 값으로 재면 느린 폰이 20 fps보다 느려도 20으로 나온다.
 */
export class FpsMeter {
  private winT = 0;
  private winN = 0;
  private totT = 0;
  private totN = 0;
  private lo = Infinity;
  private cur = 0;

  /**
   * @param windowSec 지금 fps를 내는 창의 길이(초). '가장 낮은 fps'도 이 창의 평균 중 가장 낮은 값이다.
   * @param maxGap 이보다 긴 틈(탭을 숨겼다 돌아온 때 등)은 재지 않는다.
   */
  constructor(
    private readonly windowSec = 0.5,
    private readonly maxGap = 1,
  ) {}

  add(dt: number): void {
    if (!(dt > 0) || dt > this.maxGap) return;
    this.winT += dt;
    this.winN++;
    this.totT += dt;
    this.totN++;
    if (this.winT >= this.windowSec) {
      this.cur = this.winN / this.winT;
      if (this.cur < this.lo) this.lo = this.cur;
      this.winT = 0;
      this.winN = 0;
    }
  }

  /** 가장 최근 창의 fps. 아직 한 창도 차지 않았으면 0 */
  get current(): number {
    return this.cur;
  }

  /** 지금까지 전체의 평균 fps */
  get average(): number {
    return this.totT > 0 ? this.totN / this.totT : 0;
  }

  /** 가장 낮았던 창의 fps. 아직 한 창도 차지 않았으면 0 */
  get lowest(): number {
    return Number.isFinite(this.lo) ? this.lo : 0;
  }

  /** 지금까지 센 시간(초) */
  get seconds(): number {
    return this.totT;
  }

  reset(): void {
    this.winT = 0;
    this.winN = 0;
    this.totT = 0;
    this.totN = 0;
    this.lo = Infinity;
    this.cur = 0;
  }
}
