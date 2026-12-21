import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { Heightfield,decodeU16,type HeightfieldMeta } from '../world/heightfield';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites,PIER } from '../world/pier-plan';
import { sweptBoat, assessReturn } from '../play/berthing';
import { PlaySession } from '../play/session';
import { GameClock } from '../play/clock';
import { StampBook } from '../journal/stamps';
import { PROTOTYPE_MODEL, level } from '../tide';
import type { XZ } from '../world/pier-plan';
import { headingFromBearing } from '../world/places';
import { buildSoyaLayout,measureSoyaRoute,soyaWalkGate,isSoyaWalkable,soyaTidalStatus,soyaTidalSurface,inSoyaTidalSpur } from './layout';
import { CAMP_DEFAULT,CAMP_CENTER,translatedCampGround,validateCamp } from './life';
import { makeSoyaTrialPlaces,soyaTrialRampBlocked } from './trial';
const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/deokjeok.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const h=(x:number,z:number)=>hf.heightAt(x,z);
const g=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
const places=makeSoyaTrialPlaces(meta.scale,meta.realSize);
const site=buildPierSites(places.piers,g,h,{limit:1880,highWater:4.03,blockedGround:soyaTrialRampBlocked})[0];
describe('SY-1/2 실제 시험 지형',()=>{
  it('원자료 축척 1회, 운영 카드 없음, 시험 출발 자세 안전',()=>{
    expect(places.start).toEqual({x:446,z:400,heading:0});
    expect(places.piers[0]).toMatchObject({x:585,z:111,len:70,dirDeg:270});
    expect(places.cards).toEqual([]);
    expect(()=>makeSoyaTrialPlaces(.5,16000)).toThrow();
    const pose={x:places.start.x,z:places.start.z,h:headingFromBearing(0)};
    for(const water of [-4.03,0,4.03]) expect(sweptBoat([site],pose,pose,water,h,{limit:1880,need:PIER.MIN_DEPTH}).blocked).toBe(false);
  });
  it('두 면 선석 및 경사판 명세, 대각면 승선 금지',()=>{
    expect(site.ramp?.length).toBe(13.75);
    expect(site.berths).toHaveLength(2);
    for(const b of site.berths){
      expect(b.enabled).toBe(true);
      expect(b.boat.x).toBeCloseTo(518);
      expect(b.boat.z).toBeCloseTo(b.side===-1?114.4:107.6);
      const other=site.berths.find(a=>a.side!==b.side)!;
      expect(assessReturn(site,b,other.foot,{kind:'deck',pierId:site.id,y:PIER.DECK_Y},0).reason).toBe('align');
    }
  });
  it('검증된 주 동선과 닫힌 가지',()=>{
    const layout=buildSoyaLayout(site,g,4.03,()=>false,()=> 'ok',h);
    expect(layout).not.toBeNull();
    expect(layout!.points.D).toMatchObject({x:601,z:86});
    expect(layout!.closed).toContain('B');
    expect(layout!.closed).toContain('C');
    expect(layout!.routes.find(r=>r.id==='P-I')?.comfortVerified).toBe(false);
    expect(layout!.routes.find(r=>r.id==='P-I')?.maxCross).toBeGreaterThan(.08);
    expect(isSoyaWalkable(layout!,site,0,0)).toBe(false);
    for(const route of layout!.routes)for(let i=1;i<route.points.length;i++){
      const a=route.points[i-1],b=route.points[i];
      expect(soyaWalkGate(layout!,site,a.x,a.z,b.x,b.z)).toBe('ok');
      expect(soyaWalkGate(layout!,site,b.x,b.z,a.x,a.z)).toBe('ok');
    }
    expect(soyaWalkGate(layout!,site,601,86,596,84)).toBe('wall');
  });
  it('검수 실패시 핵심 경로 전체 비개방',()=>{
    expect(buildSoyaLayout(site,g,4.03,(x,z)=>Math.hypot(x-601,z-86)<3,()=> 'ok',h)).toBeNull();
    expect(buildSoyaLayout(site,g,9,()=>false,()=> 'ok',h)).toBeNull();
  });
  it('표면·차선 경사와 장애물 양방향 검사',()=>{
    const pts=[{x:0,z:0},{x:10,z:0}];
    expect(measureSoyaRoute(pts,2.4,(x,z)=>6+.03*x+.05*z,4.03,()=>false,()=> 'ok')).toMatchObject({length:10,maxGrade:expect.closeTo(.03),maxCross:expect.closeTo(.05)});
    expect(measureSoyaRoute(pts,2.4,()=>6,4.03,()=>false,(x,_z,xx,_zz)=>xx<x?'wall':'ok')).toBeNull();
    expect(measureSoyaRoute(pts,2.4,()=>6,4.03,()=>false,()=> 'ok',()=>4)).toBeNull();
  });
});

describe('SY-1 양쪽 사다리 왕복과 흐르는 시간의 개발판 모의 조작',()=>{
  for(const side of [-1,1] as const)for(const comp of [30,60,120])it(`면 ${side}, 압축 ${comp}배`,()=>{
    const layout=buildSoyaLayout(site,g,4.03,()=>false,()=> 'ok',h)!;
    const b=site.berths.find(b=>b.side===side)!;
    const clock=new GameClock(1.63,comp,5.87);
    const stamps=new StampBook();
    const play=new PlaySession({model:PROTOTYPE_MODEL,clock,heightAt:h,size:hf.size,
      bar:null,road:null,pier:{sites:[site],terrainSurface:g},stamps,noLanding:()=>true,
      gate:(...args)=>soyaWalkGate(layout,site,...args),
      events:{toast(){},tone(){},warn(){},missed(){}}});
    play.reset({...b.boat});
    expect(play.canBeachLand()).toBe(false);
    expect(play.displayAct()).toBe('land');
    expect(play.doAct()).toBe('land');
    expect(play.mooring?.berth.side).toBe(side);
    const idle={x:0,y:0};
    const tick=(dt:number,input=idle,yaw=0)=>{
      clock.advance(dt);play.update(dt,input,yaw);
    };
    tick(.2);
    const walk=(target:XZ)=>{
      let d=0;
      for(let i=0;i<1400;i++){
        const dx=target.x-play.pl.x,dz=target.z-play.pl.z;
        d=Math.hypot(dx,dz);
        if(d<.005)break;
        tick(Math.min(.05,d/2.8),{x:0,y:1},Math.atan2(dx,dz)-play.pl.yaw);
      }
      expect(d,`target ${target.x},${target.z}`).toBeLessThan(.005);
      expect(play.missedOpen).toBe(false);
    };
    const p=layout.points;
    for(const a of [{x:b.foot.x,z:111},site.root,...layout.rampInland,p.I,p.T,p.V,p.L,p.D,p.P,p.I,...[...layout.rampInland].reverse(),site.root,{x:b.foot.x,z:111},b.foot])walk(a);
    expect(play.mode).toBe('walk');
    expect(play.walkSupport.kind).toBe('deck');
    expect(play.displayAct()).toBeNull();
    expect(play.waitForPier()).toBe(true);
    while(clock.skipping)tick(.05);
    expect(level(PROTOTYPE_MODEL,clock.t)).toBeGreaterThanOrEqual(b.minWater-1e-6);
    expect(play.mode).toBe('walk');
    expect(play.displayAct()).toBe('board');
    expect(play.doAct()).toBe('board');
    expect(play.mode).toBe('boat');
    expect(play.mooring).toBeNull();
  },20000);
});


describe('통합 가상 소야도 생활과 물때 시험길',()=>{
  const extended=buildSoyaLayout(site,g,4.03,()=>false,()=> 'ok',h,{gameOnlyExtensions:true})!;
  const at=(t:number)=>({model:PROTOTYPE_MODEL,now:t,comp:60});
  const times=Array.from({length:480},(_,i)=>i*.025);
  const low=times.reduce((a,b)=>level(PROTOTYPE_MODEL,b)<level(PROTOTYPE_MODEL,a)?b:a);
  const high=times.reduce((a,b)=>level(PROTOTYPE_MODEL,b)>level(PROTOTYPE_MODEL,a)?b:a);
  it('pinned game terrain supports dry camping equipment and roundtrip lookout',()=>{
    expect(extended.points.C).toMatchObject({x:618,z:127});
    expect(extended.points.S).toMatchObject({x:610,z:127});
    expect(extended.radii.C).toBe(4);
    const point=extended.points.C!,ground=translatedCampGround(g,point);
    expect(ground(CAMP_CENTER.x,CAMP_CENTER.z)).toBeCloseTo(point.y);
    expect(validateCamp(CAMP_DEFAULT,ground)).toEqual({ok:true});
    for(const route of extended.routes.filter(r=>['L-W','W-K','K-C','C-S'].includes(r.id))){
      for(let i=1;i<route.points.length;i++){const a=route.points[i-1],b=route.points[i];
        expect(soyaWalkGate(extended,site,a.x,a.z,b.x,b.z)).toBe('ok');
        expect(soyaWalkGate(extended,site,b.x,b.z,a.x,a.z)).toBe('ok');
      }
    }
    const c=extended.points.C!,opts={...at(low),camp:{revision:1,layoutRev:1,items:structuredClone([...CAMP_DEFAULT])}};
    expect(soyaWalkGate(extended,site,c.x,c.z,c.x+2,c.z,opts)).toBe('ok');
    // The tent's footprint is inaccessible, and edits can't block the center aisle.
    expect(soyaWalkGate(extended,site,c.x,c.z,c.x+.75,c.z-1.75,opts)).toBe('wall');
  });
  it('shore opening depends on forecast and never opens protected access by static layout',()=>{
    const spur=extended.tidalSpur!;
    expect(spur.length).toBeGreaterThan(20);
    expect(spur.review.cells.every(c=>c.stepM<=.5)).toBe(true);
    const [a,b]=spur.points;
    expect(inSoyaTidalSpur(extended,b.x,b.z)).toBe(true);
    expect(isSoyaWalkable(extended,site,b.x,b.z)).toBe(false);
    for(const comp of [30,60,120]){
      const lowOpts={model:PROTOTYPE_MODEL,now:low,comp};
      expect(soyaTidalStatus(extended,PROTOTYPE_MODEL,low,comp).safe).toBe(true);
      expect(soyaTidalSurface(extended,level(PROTOTYPE_MODEL,low))).toBe('connected');
      expect(soyaWalkGate(extended,site,a.x,a.z,b.x,b.z,lowOpts)).toBe('ok');
      expect(soyaWalkGate(extended,site,b.x,b.z,a.x,a.z,lowOpts)).toBe('ok');
      const highOpts={...lowOpts,now:high};
      expect(soyaTidalStatus(extended,PROTOTYPE_MODEL,high,comp).safe).toBe(false);
      expect(soyaWalkGate(extended,site,a.x,a.z,b.x,b.z,highOpts)).toBe('wall');
      // Forecast closure never denies returning toward the dry station. Actual
      // wet-depth constraints still run in PlaySession; explicit in-game recall
      // remains available until the standard missed-tide warning takes over.
      expect(soyaWalkGate(extended,site,b.x,b.z,a.x,a.z,highOpts)).toBe('ok');
    }
  });
  it('simulates actual walks along the exposed spur both ways at the three time speeds',()=>{
    const route=extended.tidalSpur!;
    for(const comp of [30,60,120]){
      const clock=new GameClock(low,comp,0),b=site.berths[0];
      const play=new PlaySession({model:PROTOTYPE_MODEL,clock,heightAt:h,size:hf.size,bar:null,road:null,
        pier:{sites:[site],terrainSurface:g},stamps:new StampBook(),noLanding:()=>true,
        gate:(...args)=>soyaWalkGate(extended,site,...args,{model:PROTOTYPE_MODEL,now:clock.t,comp:clock.comp}),events:{toast(){},tone(){},warn(){},missed(){}}});
      // Start on high observation deck to isolate the tide-sensitive leg.
      // The legacy six berth-return checks above exercise the whole ladder.
      play.reset(b.boat);play.mode='walk';play.pl.x=route.points[0].x;play.pl.z=route.points[0].z;
      const go=(target:XZ)=>{for(let i=0;i<1500;i++){
        const dx=target.x-play.pl.x,dz=target.z-play.pl.z,d=Math.hypot(dx,dz);
        if(d<.01)break;
        const dt=Math.min(.05,d/2.8);clock.advance(dt);play.update(dt,{x:0,y:1},Math.atan2(dx,dz)-play.pl.yaw);
      }expect(Math.hypot(target.x-play.pl.x,target.z-play.pl.z)).toBeLessThan(.015);expect(play.missedOpen).toBe(false);};
      go(route.points[1]);go(route.points[0]);
    }
  },20000);
});
