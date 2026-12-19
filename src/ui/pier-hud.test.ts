import { describe, expect, it } from 'vitest';
import { pierDepthText, pierHudStatus, type PierHudView } from './pier-hud';
import { pierSideSummary } from './map-sheet';
import type { MapPierSide } from './sea-map';
import { PIER_DIAGRAMS } from './pier-diagrams';

const view: PierHudView = { name: '대이작 선착장', side: 1, mode: 'boat', reason: 'ready', depth: 2.675, gap: 0.577, ready: true };
describe('선착장 안내 화면', () => {
  it('상태는 색상 없이도 기호와 문구로 구분된다', () => {
    expect(pierHudStatus(view).message).toBe('하선 가능');
    expect(pierHudStatus({...view, ladder:true}).message).toBe('사다리로 하선 가능');
    expect(pierHudStatus({...view, ready:false, reason:'slow'}).message).toContain('감속 필요');
    expect(pierHudStatus({...view, ready:false, reason:'align'}).message).toContain('뱃머리');
    expect(pierHudStatus({...view, ready:false, reason:'shallow'}).message).toContain('수심 부족');
    expect(pierHudStatus({...view, ready:false, reason:'noPath'}).message).toContain('하선 위치 없음');
  });
  it('계류 중 같은 사다리로 돌아가고 물때를 기다리며 출항한다', () => {
    expect(pierHudStatus({...view, mode:'walk', ready:false, reason:'align', distance:18}).message).toContain('같은 쪽 사다리');
    expect(pierHudStatus({...view, mode:'walk', ready:false, reason:'shallow', distance:0.2}).message).toContain('다음 승선 시간');
    expect(pierHudStatus({...view, mode:'walk', ready:true, distance:0.5}).message).toContain('출항');
    expect(pierDepthText(NaN)).toBe('확인 중');
    expect(pierDepthText(-0.01)).toBe('0.0 m');
  });
  it('원거리 카드에서 자세와 하선 성공을 약속하지 않는다', () => {
    const side: MapPierSide = {side:1,x:0,z:0,dockBottom:1.325,maxBottom:1.325,minWater:2.275,maxWater:4.677,enabled:true,blockedReason:null};
    expect(pierSideSummary(side,4)).toContain('현장에서 방향 확인');
    expect(pierSideSummary(side,2.2)).toContain('수심 부족');
    expect(pierSideSummary(side,5)).toContain('높이 조건');
    expect(pierSideSummary({...side,enabled:false,blockedReason:'noPath'},4)).toContain('이용 보류');
    expect(pierSideSummary(undefined,4)).toContain('확인 전');
    expect(pierSideSummary(side,4)).not.toContain('하선 가능');
  });
  it('롤북의 하선·귀환·해도 각 항목에 진입 방향과 상태를 설명하는 도식을 제공한다', () => {
    for (const id of ['disembark','return-boat','local-map']) {
      expect(PIER_DIAGRAMS[id].alt.length).toBeGreaterThan(10);
      expect(PIER_DIAGRAMS[id].caption.length).toBeGreaterThan(10);
    }
  });
});
