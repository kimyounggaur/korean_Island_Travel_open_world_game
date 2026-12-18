/**
 * 지나온 길(구상 08, M-2): 놀이하는 몸(배 또는 사람)이 지나온 자리를 일정한 간격으로 기록해 두었다가
 * 작은 해도와 '이 바다' 해도에 점선으로 그리게 하는 짧은 기억이다.
 *
 * - 점은 15 게임 m 이상 움직였을 때만 하나씩 찍고, 400개를 넘으면 가장 오래된 것부터 버린다.
 * - 내리기·배에 오르기·배에서 다시 시작처럼 자리가 단번에 바뀐 곳에서는 선을 끊는다(cut). 끊은 뒤 첫 점은 새 선의 시작이다.
 *   게임 밖에서 자리를 옮겨 놓은 경우에 대비해, 마지막 점에서 TRACK.jump m보다 멀리 떨어진 점도 저절로 새 선으로 시작한다.
 * - '처음 물때부터 다시'에서는 모두 지운다(clear).
 * - 기기에 저장하지 않는다. 새로고침하면 사라진다(AGENT_RULES 11).
 * - 3D 장면의 물결·발자국 자국(src/render/trails.ts)과는 따로다. 이 파일은 화면과 게임 상태를 모르는 순수 계산이다.
 * 좌표는 모두 게임 m이다. 실제 위도·경도는 쓰지 않는다(AGENT_RULES 10).
 */

export const TRACK = {
  /** 점을 하나 더 찍는 최소 거리(게임 m) */
  step: 15,
  /** 점의 최대 개수. 넘으면 가장 오래된 것부터 버린다 */
  max: 400,
  /** 마지막 점에서 이보다 멀리 떨어진 점은 이어 그리지 않고 새 선으로 시작한다(게임 m). 배는 한 걸음에 1 m도 못 가므로 단번에 옮겨 놓은 것만 걸린다 */
  jump: 60,
} as const;

export interface TrackPoint {
  x: number;
  z: number;
}

/** 그리는 쪽이 읽는 모양: 선(점 목록)들과, 지금 이어지고 있는 선의 끝점 */
export interface TrackView {
  readonly segments: readonly (readonly TrackPoint[])[];
  readonly tail: TrackPoint | null;
}

/**
 * 길이 달라졌는지 가볍게 알아보는 값: 선의 수, 점의 수, 이어지는 선인지, 마지막 점. 점은 400개까지라 세어도 싸다.
 * 값이 같으면 그림을 다시 그리지 않아도 되고(해도 '인천 전체'), 다르면 다시 그린다.
 */
export function trackSignature(track: TrackView | null | undefined): string {
  if (!track || track.segments.length === 0) return '';
  let n = 0;
  for (const s of track.segments) n += s.length;
  const last = track.segments[track.segments.length - 1];
  const p = last.length > 0 ? last[last.length - 1] : null;
  return `${track.segments.length}:${n}:${track.tail ? 1 : 0}:${p ? `${Math.round(p.x)},${Math.round(p.z)}` : ''}`;
}

export class Track implements TrackView {
  private segs: TrackPoint[][] = [];
  private count = 0;
  /** 마지막 선이 이어지고 있나(끊으면 false: 다음 점이 새 선을 연다) */
  private open = false;

  /** 점의 개수 */
  get size(): number {
    return this.count;
  }

  /** 선(점 목록)들. 오래된 것부터. 바깥에서 바꾸지 않는다 */
  get segments(): readonly (readonly TrackPoint[])[] {
    return this.segs;
  }

  /** 지금 이어지고 있는 선의 끝점. 선이 끊겨 있거나 아무것도 없으면 null */
  get tail(): TrackPoint | null {
    if (!this.open) return null;
    const last = this.segs[this.segs.length - 1];
    return last && last.length > 0 ? last[last.length - 1] : null;
  }

  /** 자리를 알린다. 점을 하나 찍었으면 true */
  record(x: number, z: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (this.open) {
      const last = this.tail;
      if (last) {
        const d = Math.hypot(x - last.x, z - last.z);
        if (d < TRACK.step) return false;
        if (d > TRACK.jump) this.open = false; // 단번에 옮겨 놓은 것: 이어 그리지 않는다
      }
    }
    if (!this.open || this.segs.length === 0) {
      this.segs.push([]);
      this.open = true;
    }
    this.segs[this.segs.length - 1].push({ x, z });
    this.count++;
    this.trim();
    return true;
  }

  /** 선을 끊는다. 다음 점은 새 선의 시작이다(내리기·배에 오르기·배에서 다시 시작) */
  cut(): void {
    this.open = false;
  }

  /** 모두 지운다('처음 물때부터 다시') */
  clear(): void {
    this.segs = [];
    this.count = 0;
    this.open = false;
  }

  private trim(): void {
    while (this.count > TRACK.max) {
      const first = this.segs[0];
      first.shift();
      this.count--;
      if (first.length === 0) this.segs.shift();
    }
    // 이어지고 있던 마지막 선이 모두 버려졌다면 다음 점은 새 선이어야 한다
    if (this.segs.length === 0) this.open = false;
  }
}
