import { describe, expect, it } from 'vitest';
import { resolveSeungbongFeatures as flags } from './features';
describe('승봉도 공개 정책', () => {
  const on = { VITE_SEUNGBONG_REMASTER: '1' };
  const all = { harbor:true, walkway:true, listening:true, reply:true, exhibit:true, concert:true };
  const off = { harbor:false, walkway:false, listening:false, reply:false, exhibit:false, concert:false };
  it('운영에서는 기본 공개하며 명시적 0과 운영 URL을 구분한다', () => {
    expect(flags({})).toEqual(all);
    expect(flags({}, '?seungbong=1')).toEqual(all);
    expect(flags({VITE_SEUNGBONG_REMASTER:'0'}, '?seungbong=1')).toEqual(off);
    expect(flags(on, '?seungbong=0')).toEqual(all);
  });
  it('개발 모드의 명시적 보기만 허용하고 권역과 항구 조건이 우선한다', () => {
    expect(flags({}, '', true)).toEqual(off);
    expect(flags({}, '?seungbong=1', true)).toEqual(all);
    expect(flags(on, '?seungbong=0', true)).toEqual(off);
    expect(flags(on, '', true, 'deokjeok')).toEqual(off);
    expect(flags({...on, VITE_SEUNGBONG_HARBOR:'0'}, '?seungbong=1', true)).toEqual(off);
  });
  it('각 하위 기능을 독립적으로 끈다', () => {
    for(const [key, name] of Object.entries({WALKWAY:'walkway', LISTENING:'listening', REPLY:'reply', EXHIBIT:'exhibit', CONCERT:'concert'})){
      expect(flags({...on,['VITE_SEUNGBONG_'+key]:'0'})).toEqual({...all,[name]:false});
    }
  });
});
