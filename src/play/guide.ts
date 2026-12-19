/**
 * 처음 10분 안내(구상 발전안 6-2): 흐름 순서대로 짧은 말풍선(알림)을 한 번씩만 낸다.
 *   0:00 큰풀안 앞바다, 물이 높고 빠지는 중 → 0:30 물때 시계의 점선 → 3:00 모래 빛, 풀등이 드러남
 *   → 내릴 수 있을 때 → 썰물 사진 → 물이 차오를 때 밀물 사진 → 짝 사진 뒤 다음 목표(승봉도, 목섬 바닷길)
 * 화면(DOM, three)을 모른다. 관찰값(GuideObs)을 받아 '지금 낼 안내'를 돌려주는 순수한 계산이다.
 * 돌려준 안내를 실제로 보여 줬으면 mark()로 알려야 다시 나오지 않는다(다른 알림이 떠 있어 못 보여 줬으면 다음에 다시 돌려준다).
 */
import type { GuideId, RegionSpec } from '../data/regions';
import { GUIDE_T } from '../ui/texts';
export type { GuideId };

/** 기본 안내 글(대이작도 이야기). 권역 설명이 'default'를 고르면 이 글을 그대로 쓴다 */
export const GUIDE_TEXT: Record<GuideId, { msg: string; sec: number }> = GUIDE_T;

/** 이 권역에서 낼 말풍선 글: 권역 설명이 직접 쓴 글이 있으면 그것, 없으면 기본 글 */
export function guideTextOf(guide: RegionSpec['guide'] | undefined, id: GuideId): { msg: string; sec: number } {
  if (guide && guide !== 'default') {
    const own = guide[id];
    if (own) return { msg: own.msg, sec: own.sec };
  }
  return GUIDE_TEXT[id];
}

/** 낼 차례의 순서(앞선 것이 먼저) */
const ORDER: readonly GuideId[] = ['drive', 'tideline', 'glow', 'emerged', 'canLand', 'observe', 'rising', 'next', 'speedboat'];

export interface GuideObs {
  /** 놀이를 시작한 뒤 흐른 실제 시간(초) */
  elapsed: number;
  mode: 'boat' | 'walk';
  /** 물 높이(m)와 변화율(m/시간) */
  lv: number;
  rt: number;
  /** 풀등 꼭대기 높이(m). 풀등이 없으면 null */
  crest: number | null;
  /** 풀등 가운데까지 거리(게임 m) */
  barDist: number;
  /** 지금 [내리기]가 켜져 있나 */
  canLand: boolean;
  /** 첫 관측 지점의 썰물·밀물 사진이 있나 */
  lowShot: boolean;
  highShot: boolean;
  /** 물때 짝 사진을 한 쌍이라도 완성했나 */
  pairDone: boolean;
  /** 사진기, 항해록, 놓침 화면, 경고, 시간 건너뛰기 중이면 true: 안내를 미룬다 */
  busy: boolean;
  /** 변신이 가능하고 아직 스스로 변신하지 않았나 */
  canTrySpeedboat?: boolean;
}

/** 풀등이 보일 만한 거리(게임 m): 이 안에서만 풀등 안내를 한다 */
export const GUIDE_NEAR = 900;
/** 모래 빛 안내: 물이 꼭대기 위 이만큼(m) 안으로 내려오면 */
export const GLOW_ABOVE = 0.9;
/** 풀등 꼭대기 설명을 하는 때(초) */
export const TIDELINE_AT = 30;

export class Guide {
  private readonly done = new Set<GuideId>();

  /** 처음부터 다시 */
  reset(): void {
    this.done.clear();
  }

  mark(id: GuideId): void {
    this.done.add(id);
  }

  has(id: GuideId): boolean {
    return this.done.has(id);
  }

  /** 지금 낼 안내. 없으면 null */
  next(o: GuideObs): GuideId | null {
    if (o.busy) return null;
    for (const id of ORDER) {
      if (!this.done.has(id) && this.due(id, o)) return id;
    }
    return null;
  }

  private due(id: GuideId, o: GuideObs): boolean {
    const boat = o.mode === 'boat';
    const c = o.crest;
    switch (id) {
      case 'drive':
        return o.elapsed >= 1;
      case 'tideline':
        return o.elapsed >= TIDELINE_AT && boat && c !== null;
      case 'glow':
        return c !== null && boat && o.rt < 0 && o.lv > c && o.lv < c + GLOW_ABOVE && o.barDist < GUIDE_NEAR;
      case 'emerged':
        return c !== null && boat && o.lv < c && o.barDist < GUIDE_NEAR;
      case 'canLand':
        return boat && o.canLand && c !== null && o.lv < c + 0.5;
      case 'observe':
        return boat && c !== null && o.lv <= c - 0.4 && !o.lowShot;
      case 'rising':
        return boat && o.rt > 0 && o.lowShot && !o.highShot;
      case 'next':
        return boat && o.pairDone;
      case 'speedboat':
        return boat && this.has('next') && o.canTrySpeedboat === true;
    }
  }
}
