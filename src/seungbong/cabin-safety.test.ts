import { describe,it,expect,vi } from 'vitest';
import type { PlaySession } from '../play/session';
import { newBoat } from '../play/boat';
import { newForm } from '../play/form';
import { canInspectSeungbongCabin } from './cabin-safety';

function create(){
  return {mode:'boat',boat:newBoat(),warnOn:false,missedOpen:false,transferring:false,form:newForm(),
    stationaryBerthAssessment:vi.fn(()=>null),stationaryHullSafe:vi.fn(()=>true)} as unknown as PlaySession;
}
describe('승봉도 선실 정박 안전',()=>{
  it('단순 정지, 불량 선체 및 부적합 선석은 허용하지 않는다',()=>{
    const p=create();
    expect(canInspectSeungbongCabin(p,true)).toBe(false);
    p.boat.anchored=true;
    expect(canInspectSeungbongCabin(p,true)).toBe(true);
    expect(canInspectSeungbongCabin(p,false)).toBe(false);
    p.boat.v=.11;
    expect(canInspectSeungbongCabin(p,true)).toBe(false);
    p.boat.v=0;
    vi.mocked(p.stationaryHullSafe).mockReturnValue(false);
    expect(canInspectSeungbongCabin(p,true)).toBe(false);
  });
  it('선석의 실제 하선 가능 판정을 요구하며 정박 중에도 형태·경고·이동을 검증한다',()=>{
    const p=create();
    const ready={action:'land'} as NonNullable<ReturnType<PlaySession['stationaryBerthAssessment']>>;
    vi.mocked(p.stationaryBerthAssessment).mockReturnValue(ready);
    expect(canInspectSeungbongCabin(p,true)).toBe(true);
    vi.mocked(p.stationaryBerthAssessment).mockReturnValue({...ready,action:null});
    expect(canInspectSeungbongCabin(p,true)).toBe(false);
    p.boat.anchored=true;
    for(const patch of [{warnOn:true},{missedOpen:true},{transferring:true},{mode:'walk'}]){
      expect(canInspectSeungbongCabin({...p,...patch} as PlaySession,true)).toBe(false);
    }
    p.boat.grounded=true;expect(canInspectSeungbongCabin(p,true)).toBe(false);
    p.boat.grounded=false;p.form.p=.01;expect(canInspectSeungbongCabin(p,true)).toBe(false);
  });
});
