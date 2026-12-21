export type GuessPoint = Readonly<{ x: number; z: number }>;
export type SeamarkSample = GuessPoint & Readonly<{
  regionId: string;
  voyageId: number | string;
  clock: string;
}>;

export type GuessResult = 'near' | 'middle' | 'far' | 'direct';
export interface SeamarkOverlay {
  confirmed: SeamarkSample | null;
  candidate: GuessPoint | null;
  picking: boolean;
  result: GuessResult | null;
}

function valid(point: GuessPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.z);
}

/** 도중에 배가 움직여도, 호출자가 다른 속성을 덧붙여도 필요한 다섯 값만 남긴다. */
function sampleOf(value: SeamarkSample | null): SeamarkSample | null {
  if (!value || !valid(value)) return null;
  const { regionId, voyageId, clock, x, z } = value;
  return { regionId, voyageId, clock, x, z };
}

function samePassage(a: SeamarkSample | null, b: SeamarkSample | null): boolean {
  return a === b || (!!a && !!b && a.regionId === b.regionId && a.voyageId === b.voyageId);
}

/** 시작 표본은 공개 전까지 그림·안내·저장 자료로 전달하지 않는다. */
export class SeamarkGuess {
  private confirmed: SeamarkSample | null = null;
  private start: SeamarkSample | null = null;
  private candidate: GuessPoint | null = null;
  private result: GuessResult | null = null;

  get overlay(): SeamarkOverlay {
    return { confirmed: this.confirmed, candidate: this.candidate, result: this.result, picking: !!this.start };
  }

  reset(now: SeamarkSample | null): void {
    this.cancel();
    this.confirmed = sampleOf(now);
  }

  /** 권역·항해가 바뀌면 직전 화면에서 넘어온 선택과 대조 요청을 모두 무효화한다. */
  sync(now: SeamarkSample | null): boolean {
    if (samePassage(this.start ?? this.confirmed, now)) return false;
    this.reset(now);
    return true;
  }

  begin(now: SeamarkSample | null): void {
    this.cancel();
    if (!samePassage(this.confirmed, now)) this.confirmed = null;
    this.start = sampleOf(now);
  }

  choose(point: GuessPoint | null, now: SeamarkSample | null): boolean {
    if (!this.start || this.sync(now) || !point || !valid(point)) return false;
    this.candidate = { x: point.x, z: point.z };
    return true;
  }

  compare(now: SeamarkSample | null): GuessResult | null {
    if (!this.start || this.sync(now) || !this.candidate) return null;
    const d = Math.hypot(this.candidate.x - this.start.x, this.candidate.z - this.start.z);
    this.confirmed = this.start;
    this.start = null;
    this.result = d <= 60 ? 'near' : d <= 200 ? 'middle' : 'far';
    return this.result;
  }

  reveal(now: SeamarkSample | null): boolean {
    const sample = sampleOf(now);
    if (!sample) {
      this.cancel();
      return false;
    }
    if ((this.start || this.confirmed) && this.sync(sample)) return false;
    this.reset(sample);
    this.result = 'direct';
    return true;
  }

  cancel(): void {
    this.start = null;
    this.candidate = null;
    this.result = null;
  }
}
