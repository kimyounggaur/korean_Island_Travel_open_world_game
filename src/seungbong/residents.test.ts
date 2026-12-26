import {describe,it,expect} from 'vitest';
import {residentSchedule,seungbongDay,festivalName,SeungbongResidents, type ResidentFrame} from './residents';
const p=(x=0,z=0)=>({x,y:5.2,z});
function frame(overrides:Partial<ResidentFrame>={}):ResidentFrame{
  return {
    anchors:{
      baram:{stage:p(1),shelter:p(20)},
      haesol:{workshop:p(3),stage:p(21)},
      yeoul:{forest:p(50),sunset:p(60),waitingHall:p(70)},
      morae:{shelter:p(-1.7),workshop:p(-1.8),stage:p(-1.9)},
      gureum:{shelter:p(1,2),workshop:p(4,2),stage:p(3,2)}
    },
    player:p(),dt:.1,hour:12,active:true,onLand:true,
    sameSupport:()=>true,lineOfSight:()=>true,walkable:()=>5.2,
    facing:{x:1,z:0},...overrides
  };
}
describe('승봉도 주민과 시간대',()=>{
  it('exactly applies the 06/11/17/21 schedule boundaries and reply takes priority',()=>{
    expect(residentSchedule('baram',5.999)).toEqual({zone:'shelter',pose:'tidy'});
    expect(residentSchedule('baram',6)).toEqual({zone:'stage',pose:'wash'});
    expect(residentSchedule('baram',11).pose).toBe('practice');
    expect(residentSchedule('baram',17).pose).toBe('welcome');
    expect(residentSchedule('baram',21).pose).toBe('tidy');
    expect(residentSchedule('baram',23,true)).toEqual({zone:'stage',pose:'welcome'});
    expect(residentSchedule('baram',23,true,true).pose).toBe('performance');
    expect(residentSchedule('yeoul',12).zone).toBe('forest');
    expect(residentSchedule('yeoul',17).zone).toBe('sunset');
    expect(residentSchedule('yeoul',21).zone).toBe('waitingHall');
  });
  it('uses the clock, not season or physical tide changes for festival availability',()=>{
    for(const [h,period] of [[3.999,'night'],[4,'mist'],[6.999,'mist'],[7,'day'],[17,'sunset'],[18,'prelude'],
      [18.999,'prelude'],[19,'concert'],[20.999,'concert'],[21,'closing'],[22,'night'],[24,'night']] as const)
      expect(seungbongDay(h).period).toBe(period);
    expect(seungbongDay(19).eveningConcert).toBe(true);
    expect(seungbongDay(21).eveningConcert).toBe(false);
    expect(festivalName('spring')).toBe('숲속 작은 음악회');
    expect(festivalName('winter')).toBe('크리스마스 연주회');
  });
  it('requires explicit action, same support, and line of sight; closes on leaving or warning',()=>{
    const a=new SeungbongResidents();
    expect(a.update(frame({lineOfSight:()=>false})).nearby).toBe(null);
    expect(a.talk('baram')).toBe(false);
    expect(a.update(frame({sameSupport:()=>false})).nearby).toBe(null);
    expect(a.update(frame()).dialogue).toBeNull();
    expect(a.talk('baram')).toBe(true);
    expect(a.talk('haesol')).toBe(false);
    expect(a.update(frame({hour:22})).dialogue?.id).toBe('baram');
    expect(a.update(frame({hour:22})).actors.find(x=>x.id==='baram')?.point).toEqual(p(1));
    expect(a.update(frame({player:p(-1.8)})).dialogue).toBeNull();
    // Re-open after interruption; a warning immediately dismisses it.
    a.update(frame());
    expect(a.talk('baram')).toBe(true);
    expect(a.update(frame({warning:true})).dialogue).toBeNull();
    expect(a.talk('baram')).toBe(false);
  });
  it('opens no dialogue without visibility providers; disables actors outside district',()=>{
    const a=new SeungbongResidents();
    expect(a.update(frame({sameSupport:undefined,lineOfSight:undefined})).nearby).toBeNull();
    expect(a.update(frame({active:false})).actors).toEqual([]);
  });
  it('does not put the dog ahead of, underneath or in inaccessible support',()=>{
    const a=new SeungbongResidents();a.update(frame());
    expect(a.setDogFollowing(true)).toBe(true);
    const state=a.update(frame({player:p(.2),walkable:(x,z)=>x<-.3&&z<1?5.2:undefined}));
    expect(state.actors.find(x=>x.id==='morae')?.point).toEqual(p(-1.8));
    expect(state.followingDog).toBe(false);
    a.update(frame());a.setDogFollowing(true);
    expect(a.update(frame({onLand:false})).followingDog).toBe(false);
  });
  it('cannot create actors on missing anchors and never teleports a visible resident through props',()=>{
    const a=new SeungbongResidents();
    expect(a.update(frame({anchors:{}})).actors).toEqual([]);
    a.update(frame());
    const r=a.update(frame({hour:23,walkable:()=>undefined}));
    expect(r.actors.find(x=>x.id==='haesol')?.point).toEqual(p(3));
  });
});
