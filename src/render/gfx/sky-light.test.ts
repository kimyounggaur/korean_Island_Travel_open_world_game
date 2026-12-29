import { expect,it,describe } from 'vitest';
import { hourDistance,skyNeedsUpdate } from './sky-light';
describe('하늘빛 갱신',()=>{
  const prev={hour:23.95,fog:.2,nowMs:1000,size:64 as const};
  it('최초 한 번은 요청하며 잘못된 시간은 거른다',()=>{
    expect(skyNeedsUpdate(undefined,0,0,0,64)).toBe(true);
    expect(skyNeedsUpdate(undefined,NaN,0,0,64)).toBe(false);
    expect(skyNeedsUpdate(undefined,-99,0,0,64)).toBe(false);
  });
  it('자정 전후 0.1시간의 변화를 정확하게 취급한다',()=>{
    expect(hourDistance(23.95,.05)).toBeCloseTo(.1,10);
    expect(skyNeedsUpdate(prev,0,.2,2000,64)).toBe(false);
    expect(skyNeedsUpdate(prev,.05,.2,2000,64)).toBe(true);
  });
  it('안개는 0.1을 초과해야 하며 실제 0.5초 제한이 있다',()=>{
    expect(skyNeedsUpdate(prev,23.95,.3,2000,64)).toBe(false);
    expect(skyNeedsUpdate(prev,23.95,.301,2000,64)).toBe(true);
    expect(skyNeedsUpdate(prev,5,.8,1499,64)).toBe(false);
    expect(skyNeedsUpdate(prev,5,.8,1500,64)).toBe(true);
  });
  it('품질 변경은 다음 첫 생성에 반영한다',()=>expect(skyNeedsUpdate(prev,23.95,.2,1000,128)).toBe(true));
});
