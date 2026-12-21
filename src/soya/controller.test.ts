import { describe, expect, it } from 'vitest';
import { aimProjection, observationFov } from './controller';
import { soyaFixedFrame } from './observe';

describe('소야도 쌍안경 구도',()=>{
  const cam=soyaFixedFrame(()=>5.918);
  it('고정 4:3 구도에서 F/B의 시각적 위치를 보존한다',()=>{
    const f=aimProjection({x:590,z:86,y:4.812},cam),b=aimProjection({x:580,z:90,y:2.829},cam);
    expect(Math.abs((f?.[0]??0)-572)).toBeLessThanOrEqual(2);expect(Math.abs((f?.[1]??0)-412)).toBeLessThanOrEqual(2);
    expect(Math.abs((b?.[0]??0)-379)).toBeLessThanOrEqual(2);expect(Math.abs((b?.[1]??0)-386)).toBeLessThanOrEqual(2);
  });
  it('수직 화각의 정확한 배율과 프레임 밖 후보 제외',()=>{
    expect(observationFov(1)).toBeCloseTo(38,8);expect(observationFov(2)).toBeCloseTo(19.54,1);expect(observationFov(4)).toBeCloseTo(9.84,1);
    expect(aimProjection({x:602,y:7.518,z:86},cam)).toBeNull();
  });
});
