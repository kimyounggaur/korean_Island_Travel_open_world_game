import { readFileSync } from 'node:fs';
import { describe,it,expect } from 'vitest';
import { Heightfield,decodeU16,type HeightfieldMeta } from '../world/heightfield';
import { type Places, validatePlaces } from '../world/places';
import { PROTOTYPE_MODEL } from '../tide';
import { ARRIVAL_POSES, decodeTravelState, departureAllowed, departureWait, DJ_TEST_PIER_ID, testWalkBounds, verifyArrival, withDeokjeokTestPier } from './region-travel';
function fixture(name:string){
  const meta=JSON.parse(readFileSync('public/terrain/'+name+'.json','utf8')) as HeightfieldMeta;
  const raw=readFileSync('public/terrain/'+name+'.u16');
  const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2),meta.hmin,meta.hmax));
  const gp=JSON.parse(readFileSync('public/terrain/'+name+'.places.json','utf8')) as Places;
  return {hf,gp};
}
describe('덕적도 권역 이동과 시험 선석',()=>{
  it('공개용 장소 파일은 미검수 시설이 비어 있고 다섯 섬의 일반 하선을 허용하지 않는다',()=>{
    const {hf,gp}=fixture('deokjeok');
    expect(validatePlaces(gp,{size:hf.meta.realSize})).toEqual([]);
    expect(gp.piers).toEqual([]);
    expect(gp.noLanding?.length).toBe(5);
  });
  it('두 권역의 공개 도착 수면이 최저 수면에서도 안전하다',()=>{
    for(const target of ['deokjeok','ijak'] as const){
      const {hf,gp}=fixture(target);
      expect(verifyArrival(target,hf,gp,PROTOTYPE_MODEL,1.63,false).pose).toEqual(ARRIVAL_POSES[target]);
    }
  },20000);
  it('시험 피어의 양면 선회·접안과 육지 램프를 검증한다',()=>{
    const {hf,gp}=fixture('deokjeok');
    expect(withDeokjeokTestPier(gp).noLanding?.length).toBe(4);
    const checked=verifyArrival('deokjeok',hf,gp,PROTOTYPE_MODEL,1.63,true);
    const site=checked.berthSites.find(s=>s.id===DJ_TEST_PIER_ID)!;
    expect(site).toBeDefined();expect(site.ramp).not.toBeNull();
    expect(site.berths.map(b=>b.enabled)).toEqual([true,true]);
    expect(checked.window).not.toBeNull();
    expect(testWalkBounds(-1006,-378)).toBe(true);
    expect(testWalkBounds(0,0)).toBe(false);
  },30000);
  it('걷기·좌초·건너뛰기·전환 중에는 권역 이동을 거절한다',()=>{
    const p={mode:'boat',warnOn:false,missedOpen:false,boat:{push:null,grounded:false},form:{p:0,dir:0}};
    expect(departureAllowed(p,false)).toBeNull();
    expect(departureAllowed({...p,mode:'walk'},false)).toBeTruthy();
    expect(departureAllowed({...p,boat:{push:null,grounded:true}},false)).toBeTruthy();
    expect(departureAllowed({...p,form:{p:.5,dir:1}},false)).toBeTruthy();
    expect(departureAllowed(p,true)).toBeTruthy();
  });
  it('승인된 전환 시간은 30분 한번만 가산하고 틀린 목적지 데이터는 거절한다',()=>{
    const state={schema:1,target:'deokjeok',source:'ijak',sourceTime:1,sourcePose:ARRIVAL_POSES.ijak,pose:ARRIVAL_POSES.deokjeok,t:1.5,comp:60,clockOffset:5.87,test:true,formWasSpeedboat:false};
    expect(decodeTravelState(JSON.stringify(state),'deokjeok')).toEqual(state);
    expect(decodeTravelState(JSON.stringify({...state,t:2}),'deokjeok')).toBeNull();
    expect(decodeTravelState(JSON.stringify(state),'ijak')).toBeNull();
  });
});

import { toGamePlaces, isNoLanding } from '../world/places';
import { buildPierSites } from '../world/pier-plan';
import { makeHarbor } from '../world/harbor';
import { surfaceHeight } from '../render/coastal-grid';
import { GameClock } from './clock';
import { PlaySession } from './session';
import { StampBook } from '../journal/stamps';
describe('실제 높이장 시험 잔교: PlaySession 승하선 왕복',()=>{
  const {hf,gp:raw}=fixture('deokjeok');
  const gp=toGamePlaces(withDeokjeokTestPier(raw),hf.meta.scale);
  const h=(x:number,z:number)=>hf.heightAt(x,z),harbor=makeHarbor(gp,h);
  const surface=(x:number,z:number)=>Math.max(surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
  const sites=buildPierSites(gp.piers,surface,harbor.heightAt,{limit:hf.size*.47,highWater:4.03,blockedGround:(x,z)=>isNoLanding(gp.noLanding,x,z)});
  const site=sites[0];
  it.each([-1,1] as const)('선석 %i에서 내려 실제 지지면을 왕복하고 원래 사다리에서 돌아온다',side=>{
    const b=site.berths.find(v=>v.side===side)!;
    const stamps=new StampBook();
    const clock=new GameClock(0,60);
    const model={z0:3,terms:[]};
    const play=new PlaySession({model,clock,heightAt:harbor.heightAt,size:hf.size,pier:{sites,terrainSurface:surface},bar:null,stamps,
      noLanding:()=>true,gate:(x0,z0,x,z)=>testWalkBounds(x,z)?harbor.walkGate(x0,z0,x,z):'wall',
      events:{toast(){},tone(){},warn(){},missed(){}}});
    play.reset(b.boat);
    expect(play.displayAct()).toBe('land');expect(play.doAct()).toBe('land');
    expect(play.mooring?.berth.side).toBe(side);
    play.update(.2,{x:0,y:0},0);
    const walk=(x:number,z:number)=>{
      let d=Infinity;
      for(let i=0;i<1100;i++){
        const dx=x-play.pl.x,dz=z-play.pl.z;d=Math.hypot(dx,dz);if(d<.12)break;
        const h=Math.atan2(dx,dz);
        play.update(.05,{x:0,y:Math.min(1,d/.14)},h-play.pl.yaw);
      }
      expect(d,`(${x},${z}) actual (${play.pl.x},${play.pl.z})`).toBeLessThan(.13);
    };
    // Align on deck before following the ramp and the dry village loop.
    const route=[{x:b.foot.x,z:-378},{x:-1006,z:-378},{x:-1000,z:-386},{x:-986,z:-390},{x:-972,z:-378},{x:-986,z:-366},{x:-1006,z:-378},{x:b.foot.x,z:-378},b.foot];
    for(const point of route)walk(point.x,point.z);
    expect(play.missedOpen).toBe(false);
    expect(play.displayAct()).toBe('board');expect(play.doAct()).toBe('board');
    expect(play.mode).toBe('boat');expect(play.mooring).toBeNull();
    expect(stamps.all().find(v=>v.id==='visit-deokjeok-deokjeokdo')).toBeUndefined();
  },30000);
  it('boat-side tide timing reserves an adequate window at the deep arrival, but not while moving',()=>{
    const args=[sites,harbor.heightAt,PROTOTYPE_MODEL,1.63,60,hf.size*.47] as const;
    expect(departureWait(ARRIVAL_POSES.deokjeok,.5,0,...args)).toBeNull();
    expect(departureWait({x:-1089,z:-374.6,h:-Math.PI/2},0,0,...args)).toBeNull();
    const w=departureWait(ARRIVAL_POSES.deokjeok,0,0,...args);
    expect(w).not.toBeNull();
    expect(w![0]).toBeGreaterThan(1.63);
    expect(w![1]-w![0]).toBeGreaterThanOrEqual(85*60/3600+5/60);
  });
  it('public sea has no berth or beach land action',()=>{
    const clock=new GameClock(0,60), model={z0:0,terms:[]};
    const publicSession=new PlaySession({model,clock,heightAt:h,size:hf.size,bar:null,stamps:new StampBook(),
      noLanding:()=>true,pier:{sites:[],terrainSurface:surface},events:{toast(){},tone(){},warn(){},missed(){}}});
    publicSession.reset({x:-1022,z:-378,h:Math.PI/2});
    expect(publicSession.canBeachLand()).toBe(false);
    expect(publicSession.evalAct()).not.toBe('land');
  });
});
