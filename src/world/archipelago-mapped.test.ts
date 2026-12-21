import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {Heightfield,decodeU16,type HeightfieldMeta} from './heightfield';
import {surfaceHeight} from '../render/coastal-grid';
import {buildPierSites,pierPoint,type XZ} from './pier-plan';
import {mappedBridge,mappedWalks,mappedGate,MAP_PIERS,MAP_BRIDGE_CENTER,MAPPED_REV,MAP_BRIDGE_ID} from './archipelago-mapped';
import {BRIDGE_HULLS} from './deokjeok-bridge';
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
  expect(walks.map(w=>w.site.id)).toEqual(['dj-map-dowu','dj-map-mungap']);
  expect(mappedGate(walks,link,0,0,1,0)).toBe('wall');
 });
 for(const w of walks)it(w.site.id+' walk and return using physical support',()=>{
  const p=new PlaySession({model:{z0:3,terms:[]},clock:new GameClock(0,30),heightAt:h,size:hf.size,bar:null,stamps:new StampBook(),
   pier:{sites:walks.map(a=>a.site),terrainSurface:g},bridge:link.bridge,noLanding:()=>true,
   gate:(x0,z0,x1,z1)=>mappedGate(walks,link,x0,z0,x1,z1),events:{toast(){},tone(){},warn(){},missed(){}}});
  const s=w.site,b=s.berths.find(b=>b.enabled)!;p.reset(b.boat);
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
  const center=pierPoint(s,s.len-3,0),ramp=s.ramp!.inlandPath.map(q=>pierPoint(s,q.s,q.t));
  const route=[center,pierPoint(s,0,0),...ramp,...w.road];
  if(s.id==='dj-map-dowu')route.push(...link.path,...link.east);
  for(const q of route)walk(q);
  for(const q of [...route].reverse())walk(q);
  walk(b.foot);expect(p.displayAct()).toBe('board');expect(p.doAct()).toBe('board');expect(p.mode).toBe('boat');
 },30000);
});
