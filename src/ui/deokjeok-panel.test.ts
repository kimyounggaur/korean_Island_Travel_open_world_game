import { describe,expect,it } from 'vitest';
import { DEFAULT_FLAG,flagKey } from '../deokjeok/flag';
import { availableVariations,flagDesignKey,flagLabel } from './deokjeok-panel';

describe('덕적도 깃발 제작 접근성 / 선택지',()=>{
  it('색, 모양, 무늬, 실 색을 텍스트로 구별한다',()=>{
    const design={...DEFAULT_FLAG,shape:'fork' as const};
    expect(flagLabel(design)).toContain('바다 유리색');
    expect(flagLabel(design)).toContain('두 갈래 끝');
    expect(flagLabel(design)).toContain('솔가지');
    expect(flagLabel(design)).toContain('밝은 실');
    expect(flagLabel({...design,ink:'dark'})).toContain('어두운 실');
  });
  it('같은 원본 선택은 UI와 저장소에서 동일하게 판정한다',()=>{
    const variants=[DEFAULT_FLAG,{...DEFAULT_FLAG,ink:'dark' as const},{...DEFAULT_FLAG,shape:'fork' as const}];
    expect(new Set(variants.map(flagDesignKey)).size).toBe(new Set(variants.map(flagKey)).size);
    expect(flagDesignKey({...DEFAULT_FLAG})).toBe(flagDesignKey(DEFAULT_FLAG));
  });
  it('관찰한 모티프에 맞는 응용 도장만 선택할 수 있다',()=>{
    expect(availableVariations('pine',[])).toEqual(['plain']);
    expect(availableVariations('pine',['stack','bend'])).toEqual(['plain']);
    expect(availableVariations('pine',['fan','stack'])).toEqual(['plain','fan']);
    expect(availableVariations('reed',['fan','stack','bend'])).toEqual(['plain','bend']);
  });
});
