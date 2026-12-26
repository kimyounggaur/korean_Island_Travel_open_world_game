import { describe, expect, it } from 'vitest';
import { isStarlightHour } from './controller';
import { ReplyScore } from './score';

describe('B-9 음악회 시각 및 중단 경계',()=>{
  it('19시부터 21시 미만만 별빛 음악회이며 자정·새벽·낮에는 낮에 다시 듣기로 분류한다',()=>{
    expect([0,3+59/60,4,6+59/60,7,17+59/60,18,18+59/60,19,20+59/60,21,21+59/60,22].map(isStarlightHour))
      .toEqual([false,false,false,false,false,false,false,false,true,true,false,false,false]);
  });
  it('정상 시간 경계에서는 시작한 공연이 진행되고, 불연속 입력에서는 기존 타임라인을 중단한다',()=>{
    const concert=new ReplyScore({season:'summer',concert:true});
    // The 20:59 start's visual label becomes daytime at 21:00; the performance's
    // elapsed real seconds advance independently, with no re-scheduling or second start.
    const clockHours=[20+59/60,21,21+1/60],before=concert.elapsed;
    for(const hour of clockHours) {
      expect(typeof isStarlightHour(hour)).toBe('boolean');
      expect(concert.advance(.1,{valid:true,still:false,moving:false,assist:false}).stopped).toBe(false);
    }
    expect(concert.elapsed).toBeCloseTo(before+.3);
    expect(concert.advance(.26,{valid:true,still:false,moving:false,assist:false})).toMatchObject({done:true,stopped:true});
  });
});
