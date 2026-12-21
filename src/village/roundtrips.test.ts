import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { GameClock } from '../play/clock';
import { PlaySession } from '../play/session';
import { WALK } from '../play/walk';
import { followPose } from '../play/camera';
import { DRAFT } from '../play/boat';
import { nearViewpoint, PHOTO, photoKind, thresholds } from '../photo/kind';
import { PerspectiveCamera, Vector3 } from 'three';
import { StampBook } from '../journal/stamps';
import { nextCrossing, nextExtreme, PROTOTYPE_MODEL } from '../tide/model';
import type { ObsSpot } from '../photo/flow';
import { soijakPaperApproach, soijakTuneApproach, seungPaperApproach, seungTuneApproach,
  type StoryApproach, type StoryPlacement } from './story-places';
import { Heightfield,decodeU16,type HeightfieldMeta } from '../world/heightfield';
import { type Places,toGamePlaces,isNoLanding } from '../world/places';
import { makeHarbor } from '../world/harbor';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites, pierPoint, PIER, maxBoatBottom, type Berth, type XZ } from '../world/pier-plan';
import { buildIjakLayout, segmentLength } from '../ijak/layout';
import { buildSoijakLayout } from '../soijak/layout';
import { buildLoopSpots, seatWalk } from '../ijak/spots';
import { SoijakScene } from '../render/soijak-scene';

const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/ijak.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2),meta.hmin,meta.hmax));
const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
const h=(x:number,z:number)=>hf.heightAt(x,z),harbor=makeHarbor(gp,h);
const ground=(x:number,z:number)=>Math.max(surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
const highWater=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((s,t)=>s+Math.abs(t.amp),0);
const blockedGround=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
const sites=buildPierSites(gp.piers,ground,harbor.heightAt,{limit:meta.size*.47,highWater,blockedGround,harborPathBlocked:harbor.boatPathBlocked});
const layout=buildIjakLayout(sites.find(s=>s.id==='ijak-pier')!,ground,highWater,blockedGround,harbor.walkGate,harbor.heightAt)!;
const soijak=buildSoijakLayout(sites.find(s=>s.id==='soijak-pier')!,ground,highWater,blockedGround,harbor.walkGate,harbor.heightAt)!;
const scene=new SoijakScene(soijak,ground,{highWater,blocked:blockedGround,gate:harbor.walkGate,waterGround:harbor.heightAt});

const vp={...gp.viewpoints!.find(s=>s.id==='seungbong-beach')!,type:'post'} as ObsSpot;
const d:StoryPlacement={
  layout,soijak,studio:scene.spots.studio,viewpoints:[vp],ground,waterGround:harbor.heightAt,highWater,blockedGround,
  gate:(x,z,a,b)=>harbor.walkGate(x,z,a,b)==='ok'&&scene.walkGate(x,z,a,b)!=='wall',
  sites,boards:buildLoopSpots(layout,sites,ground,highWater,blockedGround,harbor.heightAt).boards,
  seungShelter:gp.shelters?.find(s=>s.id==='seungbong-sh'),
};
afterAll(()=>scene.dispose());
const first=soijakPaperApproach(d)!;
const second=seungPaperApproach(d,vp)!;
const soTune=soijakTuneApproach(d,first.at)!;
const seTune=seungTuneApproach(d)!;
const bar=meta.sandbars!.find(s=>s.id==='pul-deung')!;
const road=meta.sandbars!.find(s=>s.id==='mokseom-road')!;
const low=nextExtreme(PROTOTYPE_MODEL,0,'low')!;
const zero=nextCrossing(PROTOTYPE_MODEL,0,0,false)!;

function game(clock:GameClock) {
  return new PlaySession({
    clock,model:PROTOTYPE_MODEL,heightAt:harbor.heightAt,size:hf.size,bar,road,
    gate:(x,z,a,b)=>d.gate(x,z,a,b)?'ok':'wall',noLanding:blockedGround,pathBlocked:harbor.boatPathBlocked,
    pier:{sites,terrainSurface:ground,promenade:soijak.promenade},stamps:new StampBook(),
    events:{toast(){},tone(){},warn(){},missed(){}},
  });
}
function fromBerth(berth:Berth,destination:StoryApproach|'plaza'|'largeBeach'):XZ[] {
  const site=sites.find(s=>s.id===berth.pierId)!;
  if(typeof destination==='string')return seatWalk(layout,site,destination,berth)!;
  const path=[berth.foot,pierPoint(site,site.len-PIER.BERTH_BACK,0),site.root,
    ...site.ramp!.inlandPath.map(p=>pierPoint(site,p.s,p.t))];
  expect(segmentLength(path.at(-1)!,destination.path[0])).toBeLessThan(.001);
  return [...path,...destination.path.slice(1)];
}

type TideCase='low'|'mid'|'high'|'60x'|'60xAfterLow';
function roundTrip(berth:Berth,destination:StoryApproach|'plaza'|'largeBeach',tide:TideCase) {
  const path=fromBerth(berth,destination);
  const dynamic=tide==='60x'||tide==='60xAfterLow';
  const clock=new GameClock(tide==='60xAfterLow'?1.7:dynamic?1.13:0,dynamic?60:0);
  const p=game(clock);
  p.reset(berth.boat);
  expect(p.displayAct()).toBe('land');
  expect(p.doAct()).toBe('land');
  expect(p.mooring?.berth.side).toBe(berth.side);
  // A low-water disembarkation is unsafe. Move only the fixture clock after a
  // valid landing. The changing-water runs never jump between the two actions.
  if(tide==='low')clock.t=low;
  if(tide==='mid')clock.t=zero;
  function idle(){ clock.advance(.05); p.update(.05,{x:0,y:0},0); }
  for(let i=0;i<5;i++)idle();
  const start=p.lv;
  if(!dynamic)expect(start).toBeCloseTo(tide==='high'?highWater:tide==='mid'?0:-highWater,2);
  let clearance=Infinity;
  function walk(via:XZ[]) {
    let elapsed=0;
    for(const q of via) {
      let remaining=segmentLength(p.pl,q);
      while(remaining>1e-5){
        const dt=Math.min(.05,remaining/WALK.speed);
        clock.advance(dt);
        p.update(dt,{x:0,y:1},Math.atan2(q.x-p.pl.x,q.z-p.pl.z)-p.pl.yaw);
        elapsed+=dt;
        const next=segmentLength(p.pl,q);
        const support=p.walkSupport;
        clearance=Math.min(clearance,support.y-p.lv);
        if(!(next<remaining)||p.missedOpen||p.warnOn||!(clearance>0)||elapsed>400)
          throw new Error(JSON.stringify({berth:berth.pierId,tide,at:p.pl,target:q,support,
            level:p.lv,clearance,missed:p.missedOpen,warning:p.warnOn,elapsed}));
        remaining=next;
      }
    }
    return elapsed;
  }
  const seconds=walk(path.slice(1));
  const metres=path.slice(1).reduce((sum,x,i)=>sum+segmentLength(path[i],x),0);
  expect(seconds*WALK.speed).toBeCloseTo(metres,4);
  expect(p.walkSupport.kind).toBe('ground');
  const arrival=p.lv;
  if(typeof destination!=='string') expect(segmentLength(p.pl,destination.at)).toBeLessThan(.001);
  if(destination===second&&dynamic){
    expect(arrival).toBeLessThanOrEqual(-.9);
    expect(clock.t>low).toBe(tide==='60xAfterLow');
  }
  expect(walk(path.slice(0,-1).reverse())).toBeCloseTo(seconds,4);
  expect(p.walkSupport.kind).toBe('deck');
  expect(p.mooring?.berth).toBe(berth);
  expect(segmentLength(p.pl,berth.foot)).toBeLessThan(.001);
  const end=p.lv,returned=clock.t;
  const ready=p.displayAct()==='board';
  if(tide==='low'||tide==='mid')expect(ready).toBe(false);
  if(tide==='high'||(dynamic&&destination===second))expect(ready).toBe(true);
  if(!ready){
    expect(p.waitForPier()).toBe(true);
    for(let i=0;clock.skipping&&i<110;i++)idle();
    expect(clock.skipping).toBe(false);
  }
  expect(p.mode).toBe('walk');
  expect(p.displayAct()).toBe('board');
  expect(p.doAct()).toBe('board');
  expect(p.mode).toBe('boat');
  if(process.env.IIV_ROUTE_REPORT==='1')console.log(berth.pierId,berth.side,tide,
    JSON.stringify({metres,seconds,start,arrival,end,clearance,wait:clock.t-returned,board:p.lv}));
}

for(const [pier,name,target] of [
  ['ijak-pier','마당','plaza'],['ijak-pier','큰풀안','largeBeach'],
  ['soijak-pier','민서 화실 앞',first],['soijak-pier','화실 소리판',soTune],
  ['seungbong-pier','부두치 두 번째 종이',second],['seungbong-pier','대합실 소리판',seTune],
] as const){
  describe(name,()=>{
    const berths=sites.find(s=>s.id===pier)!.berths.filter(b=>b.enabled);
    const cases:TideCase[]=['low','mid','high','60x'];
    if(target===second)cases.push('60xAfterLow');
    it.each(cases)('%s 양쪽 선석 왕복 후 제자리 승선',tide=>{
      expect(berths.map(b=>b.side).sort()).toEqual([-1,1]);
      for(const berth of berths)roundTrip(berth,target,tide);
    },30000);
  });
}

it('소이작 경사로가 끊기면 화실 주변이 마른 땅이어도 두 활동을 숨긴다',()=>{
  const isolated={...d,gate:(x:number,z:number,a:number,b:number)=>
    segmentLength({x,z},soijak.rampEnd)>1&&d.gate(x,z,a,b)};
  const absent={...d,sites:sites.filter(s=>s.id!=='soijak-pier')};
  const severed={...d,soijak:{...soijak,routes:soijak.routes.filter(r=>r.from!=='ramp')}};
  for(const world of [isolated,absent,severed]){
    expect(soijakPaperApproach(world)).toBeNull();
    expect(soijakTuneApproach(world,first.at)).toBeNull();
  }
});

it('읽기 원 내부와 둘레 16방향 모두 최고조에도 마르고 종이까지 이동할 수 있다',()=>{
  for(const {at} of [first,second]){
    let min=Infinity,maxDelta=0;
    function check(x:number,z:number){
      const y=ground(x,z);
      min=Math.min(min,y,harbor.heightAt(x,z));
      maxDelta=Math.max(maxDelta,Math.abs(y-at.y));
      if(blockedGround(x,z)||!d.gate(x,z,at.x,at.z)||!d.gate(at.x,at.z,x,z))
        throw new Error('blocked reading position '+JSON.stringify({x,z}));
    }
    for(let x=-2.5;x<=2.5;x+=.25)for(let z=-2.5;z<=2.5;z+=.25)
      if(x*x+z*z<=6.25)check(at.x+x,at.z+z);
    for(let i=0;i<16;i++)check(at.x+2.5*Math.cos(i*Math.PI/8),at.z+2.5*Math.sin(i*Math.PI/8));
    if(process.env.IIV_ROUTE_REPORT==='1')console.log('reading disk',{at,min,maxDelta});
    expect(min).toBeGreaterThanOrEqual(highWater+.1);
    expect(maxDelta).toBeLessThanOrEqual(1.3);
  }
  expect(segmentLength(second.at,vp)+2.5).toBeLessThanOrEqual(12.00001);
});

it.each([16/9,390/844])('승봉 종이에서 보행 시야 안에 모랫길과 목섬이 보인다 (화면비 %f)',aspect=>{
  const {at}=second;
  const yaw=Math.atan2(road.x-at.x,road.z-at.z);
  const water=thresholds(vp,road.crest).low;
  const pose=followPose({...at,yaw},true,false,0,ground,water,aspect);
  const camera=new PerspectiveCamera(55,aspect,.1,1000);
  camera.position.set(pose.px,pose.py,pose.pz);
  camera.lookAt(pose.lx,pose.ly,pose.lz);camera.updateMatrixWorld();
  const island=gp.labels.find(l=>l.name==='목섬')!;
  for(const q of [road,island]){
    const target=new Vector3(q.x,ground(q.x,q.z)+.1,q.z);
    const screen=target.clone().project(camera);
    expect(Math.max(Math.abs(screen.x),Math.abs(screen.y),Math.abs(screen.z))).toBeLessThan(1);
    const samples=Math.ceil(target.distanceTo(camera.position)/.25);
    let margin=Infinity;
    for(let i=0;i<=samples;i++){
      const p=camera.position.clone().lerp(target,i/samples);
      margin=Math.min(margin,p.y-Math.max(ground(p.x,p.z),water));
    }
    if(process.env.IIV_ROUTE_REPORT==='1')console.log('sight line',{target,margin});
    expect(margin).toBeGreaterThan(0);
  }
});

it.each(['high','low'] as const)('큰풀안 부표에서 %s 먼저 관측하고 반대 물때로 이동한 뒤 항해한다',kind=>{
  const buoy=gp.viewpoints!.find(s=>s.id==='buoy-keunpulan')!;
  const clock=new GameClock(kind==='high'?0:low,60);
  const p=game(clock);
  p.reset({...buoy,h:Math.atan2(buoy.lookX-buoy.x,buoy.lookZ-buoy.z)});
  const th=thresholds(buoy,bar.crest);
  function observe(){
    expect(nearViewpoint(gp.viewpoints!,p.boat.x,p.boat.z)).toBe(buoy);
    expect(p.mode).toBe('boat');
    expect(clock.skipping).toBe(false);
    return photoKind(p.lv,th);
  }
  expect(observe()).toBe(kind);
  const other=kind==='high'?'low':'high';
  const target=nextExtreme(PROTOTYPE_MODEL,clock.t,other)!;
  expect(p.trySkip(target)).toBe(true);
  clock.skipTo(target);
  let minDepth=Infinity;
  function sail(y:number){
    clock.advance(.05);p.update(.05,{x:0,y},0);
    minDepth=Math.min(minDepth,p.lv-maxBoatBottom(p.boat,harbor.heightAt,Infinity,true));
  }
  for(let i=0;clock.skipping&&i<110;i++)sail(0);
  expect(observe()).toBe(other);
  for(let i=0;i<100;i++)sail(1);
  if(process.env.IIV_ROUTE_REPORT==='1')console.log('buoy departure',{kind,minDepth,distance:segmentLength(p.boat,buoy)});
  expect(minDepth).toBeGreaterThan(DRAFT);
  expect(segmentLength(p.boat,buoy)).toBeGreaterThan(PHOTO.range);
});

it('승봉 조사 지형이 바뀌면 직선상 침수 구간을 피하는 경로를 다시 검증한다',()=>{
  const origin=second.path[0];
  const other={...vp,x:origin.x+45,z:origin.z};
  // A synthetic flooded strip forces the fallback path search to turn.
  const terrain=(x:number,z:number)=>
    Math.abs(x-origin.x-18)<2&&Math.abs(z-origin.z)<7?0:6;
  const alternate=seungPaperApproach({...d,ground:terrain,waterGround:terrain,
    gate:()=>true,blockedGround:()=>false},other)!;
  expect(alternate.path[0]).toEqual(origin);
  expect(segmentLength(alternate.path.at(-1)!,alternate.at)).toBeLessThan(.001);
  expect(segmentLength(alternate.at,other)+2.5).toBeLessThanOrEqual(12.00001);
  expect(alternate.path.some(p=>Math.abs(p.z-origin.z)>=7)).toBe(true);
  for(const [i,b] of alternate.path.slice(1).entries()){
    const a=alternate.path[i],n=Math.ceil(segmentLength(a,b)/.1);
    for(let j=0;j<=n;j++){
      const x=a.x+(b.x-a.x)*j/n,z=a.z+(b.z-a.z)*j/n;
      if(!(terrain(x,z)>highWater))throw new Error('flooded edge '+JSON.stringify({a,b,x,z}));
    }
  }
});
