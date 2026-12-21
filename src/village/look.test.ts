import { describe,expect,it } from 'vitest';
import { LookDwell, LOOK, nearbyLook, lookLine, type LookTarget, type LookFrame } from './look';
const point=(x:number,z=0)=>({x,z,y:5});
const target=(id:LookTarget['id'],x:number):LookTarget=>({id,key:id,at:point(x),marker:point(x),title:id});
const low:LookFrame={phase:'low',night:false,calm:false};
describe('살펴보기 판정',()=>{
 it('L01 유효한 가까운 여섯 개만 정렬하고 25m를 포함한다',()=>{
   const list=[target('k09',25.01),target('k08',25),target('k07',4),target('k05',4),target('k01',1),target('k04',1),target('k02',3),target('k03',2)];
   expect(nearbyLook(list,point(0),low).map(x=>x.id)).toEqual(['k01','k04','k03','k02','k05','k07']);
   expect(nearbyLook(list.filter(t=>t.id==='k08'||t.id==='k09'),point(0),low).map(x=>x.id)).toEqual(['k08']);
   expect(nearbyLook([target('k06',1)],point(0),{...low,phase:'high'})).toEqual([]);
 });
 it('L02 0.59초와 0.60초 경계, 경고나 새 대상, 순간 이동은 머묾을 끊는다',()=>{
   const d=new LookDwell();
   expect(d.advance('k01',point(0),.2)).toBe(false);
   expect(d.advance('k01',point(0),.2)).toBe(false);
   expect(d.advance('k01',point(0),.19)).toBe(false);
   expect(d.advance('k01',point(0),.01)).toBe(true);
   expect(d.advance('k01',point(0),.1)).toBe(false);
   d.reset();
   for(const ct of [.2,.2,.19])d.advance('k01',point(0),ct);
   d.reset();
   expect(d.advance('k01',point(0),.01)).toBe(false);
   expect(d.advance('k01',point(100),.2)).toBe(false);
   expect(d.advance('k02',point(100),.25)).toBe(false);
   expect(d.advance('k02',point(100),.26)).toBe(false);
   expect(LOOK.seconds).toBe(8);
   expect(LOOK.readRange).toBe(2.5);
 });
 it('L03 실제 수위·표현 조건에 맞춰 문구를 고른다',()=>{
   const t=target('k10',1);
   expect(lookLine(t,low,-.9)).toContain('이어져요');
   expect(lookLine(t,low,-.89)).not.toContain('이어져요');
   expect(lookLine(target('k05',1),{...low,phase:'high'},4)).not.toContain('솔이');
   expect(lookLine(target('k11',1),{...low,phase:'high'},4)).not.toContain('잠겼');
 });
});

import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { Heightfield,decodeU16,type HeightfieldMeta } from '../world/heightfield';
import { type Places,toGamePlaces,isNoLanding } from '../world/places';
import { makeHarbor } from '../world/harbor';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites, pierLocal, PIER } from '../world/pier-plan';
import { buildIjakLayout } from '../ijak/layout';
import { buildSoijakLayout } from '../soijak/layout';
import { SoijakScene } from '../render/soijak-scene';
import { PROTOTYPE_MODEL } from '../tide/model';
import { coastalPlan } from '../world/coastal-plan';
import { planHarbor } from '../world/harbor-plan';
import { planPier, planTrees } from '../world/props-plan';
import type { ObsSpot } from '../photo/flow';
import { buildLookTargets } from './look';

it('L04 실제 이작 지형과 항구, 장식 배치에서 왕복 관찰 위치를 검증한다',()=>{
  const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
  const raw=readFileSync('public/terrain/ijak.u16');
  const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2),meta.hmin,meta.hmax));
  const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
  const h=(x:number,z:number)=>hf.heightAt(x,z),harbor=makeHarbor(gp,h),harborPlan=planHarbor(gp,h);
  const surface=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
  const ground=(x:number,z:number)=>Math.max(surface(x,z),harbor.raisedAt(x,z));
  const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((s,t)=>s+Math.abs(t.amp),0);
  const blocked=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
  const sites=buildPierSites(gp.piers,ground,harbor.heightAt,{limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked});
  const layout=buildIjakLayout(sites.find(s=>s.id==='ijak-pier')!,ground,high,blocked,harbor.walkGate,harbor.heightAt)!;
  const soijak=buildSoijakLayout(sites.find(s=>s.id==='soijak-pier')!,ground,high,blocked,harbor.walkGate,harbor.heightAt)!;
  const ink={fillRect(){},strokeRect(){},beginPath(){},lineTo(){},moveTo(){},closePath(){},fill(){},stroke(){},quadraticCurveTo(){},fillText(){}};
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>ink})});
  const scene=new SoijakScene(soijak,ground,{highWater:high,blocked,gate:harbor.walkGate,waterGround:harbor.heightAt});
  vi.unstubAllGlobals();
  const scenery=coastalPlan(planTrees(h,{size:hf.size,scale:meta.scale}),gp.piers.map(p=>planPier(p,h)),gp,surface,harborPlan,sites,blocked);
  for(const l of [layout,soijak]){
    const clear=(x:number,z:number)=>Object.values(l.zones).some(v=>v&&Math.hypot(x-v.x,z-v.z)<v.radius+1)||
      l.routes.some(r=>r.points.slice(1).some((b,i)=>{const a=r.points[i],dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz,k=len?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/len)):0;return Math.hypot(x-a.x-k*dx,z-a.z-k*dz)<r.width/2+1.2;}));
    for(const key of ['pine_round','pine_windswept','shore_rock','pebble_patch'] as const)scenery[key]=scenery[key].filter(p=>!clear(p.x,p.z));
  }
  try{
    const vp={...gp.viewpoints!.find(s=>s.id==='seungbong-beach')!,type:'post'} as ObsSpot;
    const gate=(x:number,z:number,a:number,b:number)=>harbor.walkGate(x,z,a,b)==='ok'?scene.walkGate(x,z,a,b):'wall';
    const targets=buildLookTargets({layout,soijak,studio:scene.spots.studio,studioFallback:scene.fallbackStudio,scenery,harbor:harborPlan,sites,viewpoints:[vp],ground,waterGround:harbor.heightAt,high,blocked,gate});
    console.log('village look candidates',JSON.stringify(targets.map(t=>({id:t.key,at:t.at,marker:t.marker,deck:t.deck}))));
    for(const t of targets){
      expect(t.at.y).toBeGreaterThan(high);
      if(t.deck){const s=sites.find(s=>s.id===t.pierId)!,q=pierLocal(s,t.at.x,t.at.z);expect(Math.abs(q.t)).toBeLessThanOrEqual(.651);expect(q.s).toBeGreaterThan(0);expect(q.s).toBeLessThan(s.len);expect(t.at.y).toBe(PIER.DECK_Y);}
      else{expect(harbor.heightAt(t.at.x,t.at.z)).toBeGreaterThan(high);expect(gate(t.at.x,t.at.z,t.at.x,t.at.z)).toBe('ok');}
    }
    expect(new Set(targets.map(t=>t.id)).size).toBe(12);
    const ladders=targets.filter(t=>t.id==='k11');
    expect(ladders).toHaveLength(2);
    for(const t of ladders)expect(nearbyLook(ladders,t.at,low).map(t=>t.key)).toEqual([t.key]);

  } finally {scene.dispose();}
},30000);
