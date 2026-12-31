import { describe, expect, it } from 'vitest';
import { PROTOTYPE_MODEL, level } from '../tide/model';
import { bottomType, currentDepthText, depthSample, depthText, exposureAt, isPuldeungPair, lowTideText, underseaFeatures, underseaReason, type UnderseaState } from './undersea';
const state:UnderseaState={regionId:'ijak',boating:true,explorer:true,blocked:false,speed:0,night:false,bottom:-2.07,water:3.38};
describe('물 밑 읽기: 계산과 참여 조건',()=>{
  it('시안의 07:00 측정 및 최저조 해석, 바닥 색 혼합 기준',()=>{
    expect(depthText(state.bottom,state.water)).toBe('5.4');
    expect(bottomType(-3.9)).toBe('모래');expect(bottomType(-3.9001)).toBe('펄');
    expect(lowTideText(-2.07)).toContain('2.0 m');
    expect(lowTideText(-3.93)).toContain('드러나요');
    expect(lowTideText(-3.93001)).toContain('얹힐');
    expect(lowTideText(-4.73)).toContain('얹힐');
    expect(lowTideText(-4.73001)).toContain('깊이');
    expect(lowTideText(-9.2)).toContain('5.2 m');
    expect(currentDepthText(-2.07,-4.03)).toContain('2.0 m 드러나');
  });
  it('앞으로 13시간 내 노출 예보는 물 모형의 실제 하강 교차점',()=>{
    const t=1.13;const at=exposureAt(PROTOTYPE_MODEL,t,state.bottom)!;
    expect(at).toBeGreaterThan(t);expect(at).toBeLessThan(t+13);expect(level(PROTOTYPE_MODEL,at)).toBeCloseTo(state.bottom,5);
    expect(exposureAt(PROTOTYPE_MODEL,t,-9.2)).toBeNull();
    expect(depthSample({...state,x:1,z:2,heading:0,clock:'07:00'},PROTOTYPE_MODEL,t,()=> '10:01').exposure).toBe('10:01');
  });
  it('0.6 m/s 재기, 2.2 m/s 보기, 밤, 육상, 쾌속정과 다른 패널',()=>{
    expect(underseaReason({...state,speed:.599},'depth')).toBeNull();
    expect(underseaReason({...state,speed:.6},'depth')).toContain('멈추');
    expect(underseaReason({...state,speed:2.199},'look')).toBeNull();
    expect(underseaReason({...state,speed:2.2},'look')).toContain('천천히');
    expect(underseaReason({...state,night:true},'look')).toContain('밤');
    expect(underseaReason({...state,night:true},'depth')).toBeNull();
    expect(underseaReason({...state,boating:false},'depth')).toContain('배에 타');
    expect(underseaReason({...state,explorer:false},'depth')).toContain('탐사선');
    expect(underseaReason({...state,blocked:true},'depth')).not.toBeNull();
    expect(underseaReason({...state,water:-2.1},'depth')).toContain('드러나');
  });
  it('기본 끔, 하나의 미리보기, 그림의 두 선행 기능 및 이작 권역만 허용',()=>{
    expect(underseaFeatures({},'','ijak')).toEqual({depth:false,look:false,pair:false});
    expect(underseaFeatures({},'?preview=depth','ijak')).toEqual({depth:true,look:false,pair:false});
    expect(underseaFeatures({},'?preview=undersea','ijak')).toEqual({depth:false,look:true,pair:false});
    expect(underseaFeatures({},'?preview=undersea-all','ijak')).toEqual({depth:true,look:true,pair:true});
    expect(underseaFeatures({},'?preview=twotides','ijak').pair).toBe(false);
    expect(underseaFeatures({VITE_UNDERSEA_DEPTH:'1',VITE_UNDERSEA_LOOK:'1'},'?preview=twotides','ijak').pair).toBe(true);
    expect(underseaFeatures({},'?preview=undersea-all&preview=depth','ijak').depth).toBe(false);
    expect(underseaFeatures({},'?preview=undersea-all','deokjeok')).toEqual({depth:false,look:false,pair:false});
    expect(underseaFeatures({PROD:true},'?preview=undersea-all','ijak')).toEqual({depth:false,look:false,pair:false});
    expect(underseaFeatures({PROD:true,VITE_ALLOW_PREVIEW:'1'},'?preview=undersea-all','ijak')).toEqual({depth:true,look:true,pair:true});
  });
  it('짝 후보는 풀등 중심 게임 좌표 범위와 드러날 바닥 조건을 함께 만족해야 함',()=>{
    expect(isPuldeungPair({x:-425,z:770,bottom:-3.7})).toBe(true);
    expect(isPuldeungPair({x:-425,z:770.1,bottom:-3.7})).toBe(false);
    expect(isPuldeungPair({x:-425,z:350,bottom:-3.7001})).toBe(false);
  });
});
