import { describe, expect, it } from 'vitest';
import { level, PROTOTYPE_MODEL, type TideModel } from '../tide/model';
import { MooringWater, waterDirection } from './mooring-water';

function model(drop: number): TideModel {
  return { z0: 3, terms: [{name:'M2',amp:drop/2,speed:30,phase:0}] };
}

describe('머무는 동안의 최저 수위', () => {
  it('R06 · 높은 물에서도 그 순간 변화율로 방향을 나눈다', () => {
    const s = new MooringWater(PROTOTYPE_MODEL, 1);
    expect(s.initial).toBeGreaterThan(1.5);
    expect(waterDirection(s.velocity)).toBe('ebb');
    expect([-2e-9,-1e-9,0,1e-9,2e-9,NaN,Infinity].map(waterDirection))
      .toEqual(['ebb','steady','steady','steady','flood','unknown','unknown']);
  });
  it.each([.99,1,1+5e-10,1.01])('R07 · %s m 내려갔다 돌아오는 전 구간을 한 번에 넘겨도 같다', drop => {
    const m = model(drop);
    const skip = new MooringWater(m,0), normal = new MooringWater(m,0);
    skip.advance(36);
    for (let i=1;i<=360;i++) normal.advance(i/10);
    expect(skip.minimum).toBeCloseTo(3-drop/2,8);
    expect(skip.minimum).toBeCloseTo(normal.minimum,8);
    expect(skip.appearance('tight')).toBe(drop>1+1e-9 ? 'generous' : 'tight');
    expect(skip.appearance('generous')).toBe('generous');
    expect(skip.appearance(null)).toBeNull();
    expect(skip.takeNotice(null,true)).toBe(false);
    expect(skip.takeNotice('generous',true)).toBe(false);
    expect(skip.takeNotice('tight',false)).toBe(false);
    expect(skip.takeNotice('tight',true)).toBe(drop>1+1e-9);
    expect(skip.takeNotice('tight',true)).toBe(false);
  });
  it('되감기나 미리 보기 시각은 제외하고 실제 진행한 구간의 끝 수위를 반영한다', () => {
    const m = model(4);
    const s = new MooringWater(m,12);
    for (const t of [NaN,Infinity,6,12]) s.advance(t);
    expect(s.minimum).toBe(s.initial);
    s.advance(15);
    expect(s.minimum).toBeCloseTo(level(m,15));
    expect(s.dropped).toBe(true);
    s.advance(18); s.advance(24);
    expect(s.minimum).toBeCloseTo(level(m,18));
    expect(new MooringWater(m,24).dropped).toBe(false);
  });
  it('여러 저조를 건너뛰면 첫 번째보다 낮은 후속 저조도 고려한다', () => {
    const m = PROTOTYPE_MODEL;
    const s = new MooringWater(m, 180);
    s.advance(193);
    const first = s.minimum;
    s.advance(336);
    expect(s.minimum).toBeLessThan(first-1);
    const normal = new MooringWater(m,180);
    for (let i=181;i<=336;i++) normal.advance(i);
    expect(s.minimum).toBeCloseTo(normal.minimum,8);
  });
  it('결측치는 줄을 풀거나 이유를 지어내지 않는다', () => {
    const s = new MooringWater(model(NaN),0);
    s.advance(12);
    expect(s.appearance('tight')).toBe('tight');
    expect(s.takeNotice('tight',true)).toBe(false);
    expect(waterDirection(s.velocity)).toBe('unknown');
  });
});
