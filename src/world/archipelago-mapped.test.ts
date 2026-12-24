import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {Heightfield,decodeU16,type HeightfieldMeta} from './heightfield';
import {surfaceHeight} from '../render/coastal-grid';
import {buildPierSites,pierPoint,pierBoatCollision,PIER,type XZ} from './pier-plan';
import {mappedBridge,mappedWalks,mappedGate,mappedSoyaPractice,safeRoad,MAP_PIERS,MAP_BRIDGE_CENTER,MAPPED_REV,MAP_BRIDGE_ID,verifiedSoyaLink} from './archipelago-mapped';
import {BRIDGE_HULLS} from './deokjeok-bridge';
import {walkSupport} from './pier-surface';
import {sweptBoat} from '../play/berthing';
import {PlaySession} from '../play/session';
import {GameClock} from '../play/clock';
import {StampBook} from '../journal/stamps';
const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/deokjeok.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2),meta.hmin,meta.hmax));
const h=(x:number,z:number)=>hf.heightAt(x,z),g=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
const ctx={terrainRev:MAPPED_REV,ground:g,waterGround:h,highWater:4.03,limit:1880};
const link=mappedBridge(ctx)!;
const sites=buildPierSites([...MAP_PIERS],g,h,{limit:1880,highWater:4.03});
const walks=mappedWalks(sites,link,ctx,-4.03);
describe('public map reconstruction on unchanged regional terrain',()=>{
 it('registered line matches announced length, width; model validates mapped crossing, no vessel transit, no actual survey claim',()=>{
  const len=MAP_BRIDGE_CENTER.slice(1).reduce((a,b,i)=>a+Math.hypot(b[0]-MAP_BRIDGE_CENTER[i][0],b[1]-MAP_BRIDGE_CENTER[i][1]),0)/meta.scale;
  expect(len).toBeCloseTo(650.55,0);
  expect(link.bridge.plan.id).toBe(MAP_BRIDGE_ID);
  expect(link.bridge.plan.width).toBe(8.5*.25);
  expect(link.bridge.walkOpen).toBe(true);
  expect(link.bridge.check({x:485,z:20,h:0},-4.03,BRIDGE_HULLS.allForms)).not.toBe('clear');
  expect(mappedBridge({...ctx,terrainRev:'wrong'})).toBeNull();
  expect(mappedBridge({...ctx,ground:()=>0})).toBeNull();
  expect(walks.map(w=>w.site.id)).toEqual(['dj-map-dowu','dj-map-soya','dj-map-mungap']);
  expect(mappedGate(walks,link,0,0,1,0)).toBe('wall');
 });
 it('extends only the dry sourced road and exposes paper practice only on reviewed ground endpoints',()=>{
  expect(link.east.at(-1)).toEqual({x:644.71,z:125.69});
  expect(safeRoad(link.east,ctx)).toBe(true);
  const soya=walks.find(v=>v.site.id==='dj-map-soya')!,end=soya.road.at(-1)!;
  const p={mode:'walk',pl:end,mooring:{berth:{pierId:soya.site.id}},walkSupport:{kind:'ground' as const,y:g(end.x,end.z)},lv:4.03};
  expect(mappedSoyaPractice(walks,p,link)).toBe(true);
  expect(mappedSoyaPractice(walks,{...p,mode:'boat'},link)).toBe(false);
  expect(mappedSoyaPractice(walks,{...p,walkSupport:{kind:'deck',pierId:soya.site.id,y:p.walkSupport.y}},link)).toBe(false);
  expect(mappedSoyaPractice(walks,{...p,lv:p.walkSupport.y},link)).toBe(false);
  expect(mappedSoyaPractice(walks,{...p,pl:{x:end.x+3,z:end.z}},link)).toBe(false);
  expect(mappedSoyaPractice([],p,link)).toBe(false);
  const east=link.east.at(-1)!;
  expect(mappedSoyaPractice(walks,{...p,mooring:{berth:{pierId:'dj-map-dowu'}},pl:east,walkSupport:{kind:'ground',y:g(east.x,east.z)}},link)).toBe(true);
 });
 it('Soya keeps the failed ordinary ramp closed, validates both berths, and forbids entry through the elevated side or below it',()=>{
  const w=walks.find(v=>v.site.id==='dj-map-soya')!,site=w.site,access=site.access!;
  expect(site.ramp).toBeNull();
  expect(w.soyaLinked).toBe(true);
  expect(w.road.at(-1)).toEqual(link.east[1]);
  expect(verifiedSoyaLink(w.road.at(-2)!,w.road.at(-1)!,ctx)).toBe(true);
  expect(verifiedSoyaLink(w.road.at(-2)!,w.road.at(-1)!,{...ctx,blockedGround:()=>true})).toBe(false);
  expect(verifiedSoyaLink(w.road.at(-2)!,w.road.at(-1)!,{...ctx,highWater:20})).toBe(false);
  expect(access.walkOpen).toBe(true);
  expect(access.plan.closedToBoats).toBe(true);
  expect(access.deck.maxGrade).toBeLessThanOrEqual(.12);
  expect(site.berths.map(b=>b.enabled)).toEqual([true,true]);
  // An obstruction in the added segment must not revoke the independently
  // verified original landing access.
  const a=w.road.at(-2)!,b=w.road.at(-1)!;
  const obstruction={x:(a.x+b.x)/2,z:(a.z+b.z)/2};
  const restricted={...ctx,blockedGround:(x:number,z:number)=>Math.hypot(x-obstruction.x,z-obstruction.z)<1};
  const otherSites=buildPierSites([...MAP_PIERS],g,h,{limit:1880,highWater:4.03});
  const fallback=mappedWalks(otherSites,link,restricted,-4.03).find(v=>v.site.id==='dj-map-soya');
  expect(fallback?.soyaLinked).toBe(false);
  expect(fallback?.road.at(-1)).toEqual(a);
  expect(fallback?.site.berths.map(b=>b.enabled)).toEqual([true,true]);

  for(const b of site.berths){
   const approach={...pierPoint(site,site.len+16,b.side*PIER.BERTH_OFFSET),h:site.heading};
   for(const water of [b.minWater+.03,ctx.highWater]){
    expect(sweptBoat(sites,approach,b.boat,water,h,{limit:ctx.limit,need:PIER.MIN_DEPTH}).blocked).toBe(false);
    expect(link.bridge.sweep(approach,b.boat,water,BRIDGE_HULLS.allForms)).toBe('clear');
   }
  }
  const row=access.deck.sections[Math.floor(access.deck.sections.length/2)];
  const pose={x:row.center.x,z:row.center.z,h:0};
  expect(access.check(pose,-4,BRIDGE_HULLS.allForms)).not.toBe('clear');
  expect(pierBoatCollision(sites,pose)).toBe(true);
  const from={x:row.left.x+(row.left.x-row.center.x)*.5,z:row.left.z+(row.left.z-row.center.z)*.5};
  expect(walkSupport(sites,g,{kind:'ground',y:g(from.x,from.z)},from,row.center,null,link.bridge)).toBeNull();
  expect(mappedGate(walks,link,from.x,from.z,row.center.x,row.center.z)).toBe('wall');
  const noSite=buildPierSites([...MAP_PIERS],g,h,{limit:1880,highWater:4.03});
  expect(mappedWalks(noSite,link,{...ctx,terrainRev:'wrong'},-4.03)).toEqual([]);
  expect(noSite.find(v=>v.id==='dj-map-soya')?.access).toBeUndefined();
 });
 for(const w of walks)it(w.site.id+' walk and return using physical support',()=>{
  const s=w.site,b=s.berths.find(b=>b.enabled)!;
  const water=Math.min(b.maxWater-.1,Math.max(3,b.minWater+.1));
  const p=new PlaySession({model:{z0:water,terms:[]},clock:new GameClock(0,30),heightAt:h,size:hf.size,bar:null,stamps:new StampBook(),
   pier:{sites:walks.map(a=>a.site),terrainSurface:g},bridge:link.bridge,noLanding:()=>true,
   gate:(x0,z0,x1,z1)=>mappedGate(walks,link,x0,z0,x1,z1),events:{toast(){},tone(){},warn(){},missed(){}}});
  p.reset(b.boat);
  if(s.id==='dj-map-soya'){
   expect(w.road.length).toBeGreaterThanOrEqual(2);
   expect(w.accessPath?.length).toBeGreaterThanOrEqual(2);
   expect(s.ramp).toBeNull();
   p.reset({...pierPoint(s,s.len+16,b.side*PIER.BERTH_OFFSET),h:b.boat.h});
   expect(p.boat.grounded).toBe(false);
   for(let i=0;i<1500&&Math.hypot(p.boat.x-b.boat.x,p.boat.z-b.boat.z)>.4;i++)p.update(.05,{x:0,y:-.1},0);
   expect(Math.hypot(p.boat.x-b.boat.x,p.boat.z-b.boat.z)).toBeLessThanOrEqual(.4);
   expect(p.boat.grounded).toBe(false);
   expect(p.pierAssessment()?.action).toBe('land');
  }
  expect(p.canBeachLand()).toBe(false);
  expect(p.doAct()).toBe('land');
  const walk=(q:XZ)=>{
   for(let i=0;i<10000;i++){
    const dx=q.x-p.pl.x,dz=q.z-p.pl.z,d=Math.hypot(dx,dz);
    if(d<.02)break;
    p.update(Math.min(.05,d/2.8),{x:0,y:1},Math.atan2(dx,dz)-p.pl.yaw);
   }
   expect(Math.hypot(q.x-p.pl.x,q.z-p.pl.z),JSON.stringify(q)).toBeLessThan(.025);
   expect(p.missedOpen).toBe(false);
  };
  const center=pierPoint(s,s.len-3,0),access=s.ramp?[pierPoint(s,0,0),...s.ramp.inlandPath.map(q=>pierPoint(s,q.s,q.t))]:w.accessPath??[];
  const route=[center,...access,...w.road];
  if(s.id==='dj-map-dowu')route.push(...link.path,...link.east);
  if(s.id==='dj-map-soya'&&w.soyaLinked)route.push(link.east[0],...link.path.slice().reverse(),...link.west.slice().reverse());
  for(const q of route)walk(q);
  expect(p.walkSupport.kind).toBe('ground');
  for(const q of [...route].reverse())walk(q);
  walk(b.foot);expect(p.mooring?.berth.pierId).toBe(s.id);expect(p.mooring?.berth.side).toBe(b.side);expect(p.displayAct()).toBe('board');expect(p.doAct()).toBe('board');expect(p.mode).toBe('boat');
 },30000);
});
