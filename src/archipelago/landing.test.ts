import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {Heightfield,decodeU16,type HeightfieldMeta} from '../world/heightfield';
import {surfaceHeight} from '../render/coastal-grid';
import {toGamePlaces,type Places} from '../world/places';
import {buildPierSites,pierPoint,type XZ} from '../world/pier-plan';
import {trainingPlaces,trainingGroundBlocked,trainingBerthsValid,guardedTrainingWalk,buildMungapTrainingLayout,mungapTrainingWalkable,mungapTrainingNode,deokjeokTrainingWalkable} from './landing';
import {buildDeokjeokLayout} from '../deokjeok/layout';
import {buildSoyaLayout,soyaWalkGate} from '../soya/layout';
import {MUNGAP_POINTS} from '../mungap/layout';
import {PlaySession} from '../play/session';
import {GameClock} from '../play/clock';
import {StampBook} from '../journal/stamps';
const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/deokjeok.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2),meta.hmin,meta.hmax));
const h=(x:number,z:number)=>hf.heightAt(x,z), g=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
const original=toGamePlaces(JSON.parse(readFileSync('public/terrain/deokjeok.places.json','utf8')) as Places,meta.scale);
const gp=trainingPlaces(original);
const blocked=(x:number,z:number)=>trainingGroundBlocked(gp,x,z);
const sites=buildPierSites(gp.piers,g,h,{limit:1880,highWater:4.03,blockedGround:blocked});
const [d,s,m]=sites;
const dl=buildDeokjeokLayout(d,g,4.03,blocked,()=> 'ok',h)!;
const sl=buildSoyaLayout(s,g,4.03,blocked,()=> 'ok',h)!;
const ml=buildMungapTrainingLayout(m,g,h,4.03,blocked,()=> 'ok')!;
const gate=(x0:number,z0:number,x1:number,z1:number)=>guardedTrainingWalk((x,z)=>deokjeokTrainingWalkable(dl,d,x,z),x0,z0,x1,z1)==='ok'||
soyaWalkGate(sl,s,x0,z0,x1,z1)==='ok'||guardedTrainingWalk((x,z)=>mungapTrainingWalkable(ml,m,x,z),x0,z0,x1,z1)==='ok'?'ok':'wall';

describe('통합 가상 잔교',()=>{
  it('세 곳만 열어 기존 실제 분류와 보호구역을 그대로 보존한다',()=>{
    expect(original.piers).toHaveLength(0);
    expect(gp.noLanding).toEqual(original.noLanding);
    expect(gp.piers.map(p=>p.id)).toEqual(['deokjeok-pier','soya-test-pier','mungap-test-pier']);
    expect(blocked(75.25,746.25)).toBe(true);
    expect(blocked(-1078.25,-1568.5)).toBe(true);
    expect(sites.every(a=>trainingBerthsValid(a,sites,h,[-4.03,4.03],1880))).toBe(true);
    expect(dl).not.toBeNull();expect(sl).not.toBeNull();expect(ml.nodes.size).toBe(8);
    expect(ml.reports.some(r=>!r.passes)).toBe(true); // raw terrain remains unchanged
    expect(ml.walkReports).toHaveLength(9);
    expect(ml.walkReports.every(r=>r.passes&&r.maxLongitudinal<=.12&&r.maxCross<=.08)).toBe(true);
    expect(ml.walkSurface(0,0)).toEqual(g(0,0));
    expect(ml.walkSurface(-499,1202)).toBeCloseTo(g(-499,1202),6);
    expect(mungapTrainingNode(ml,MUNGAP_POINTS.O.x,MUNGAP_POINTS.O.z)).toBe('O');
    expect(gate(0,0,0,1)).toBe('wall');
    expect(buildMungapTrainingLayout(m,g,h,10,blocked,()=> 'ok')).toBeNull();
  });
  for(const [idx,site] of sites.entries()) for(const berth of site.berths) it(site.id+' '+berth.side+' 실제 물리 하선·산책·재승선',()=>{
    const play=new PlaySession({model:{z0:3,terms:[]},clock:new GameClock(0,60),heightAt:h,size:hf.size,bar:null,stamps:new StampBook(),
      pier:{sites,terrainSurface:idx===2?ml.walkSurface:g},noLanding:()=>true,gate,events:{toast(){},tone(){},warn(){},missed(){}}});
    play.reset(berth.boat);
    expect(play.canBeachLand()).toBe(false);
    expect(play.displayAct()).toBe('land');expect(play.doAct()).toBe('land');
    const walk=(p:XZ)=>{
      let distance=Infinity;
      for(let i=0;i<2000;i++){
        const dx=p.x-play.pl.x,dz=p.z-play.pl.z;distance=Math.hypot(dx,dz);if(distance<.02)break;
        const angle=Math.atan2(dx,dz);
        play.update(Math.min(.05,distance/2.8),{x:0,y:1},angle-play.pl.yaw);
      }
      expect(distance,site.id+' target '+JSON.stringify(p)+' actual '+JSON.stringify(play.pl)).toBeLessThan(.025);
      expect(play.missedOpen).toBe(false);
    };
    const center=pierPoint(site,site.len-3,0),ramp=site.ramp!.inlandPath.map(p=>pierPoint(site,p.s,p.t)),inland=ramp.at(-1)!;
    walk(center);walk(pierPoint(site,0,0));for(const p of ramp)walk(p);
    const route=idx===0?[dl.zones.I,dl.zones.W,dl.zones.D,dl.zones.G,dl.zones.C,dl.zones.I]:
      idx===1?[sl.points.I,sl.points.T,sl.points.V,sl.points.L,sl.points.D,sl.points.P,sl.points.I]:
      [MUNGAP_POINTS.I,MUNGAP_POINTS.F,MUNGAP_POINTS.N,MUNGAP_POINTS.P,MUNGAP_POINTS.O,MUNGAP_POINTS.B,MUNGAP_POINTS.I];
    for(const p of route)walk(p);
    if(idx===2)expect(mungapTrainingNode(ml,play.pl.x,play.pl.z)).toBe('I');
    walk(inland);for(const p of [...ramp].reverse())walk(p);walk(pierPoint(site,0,0));walk(center);walk(berth.foot);
    expect(play.mooring?.berth.side).toBe(berth.side);
    expect(play.displayAct()).toBe('board');expect(play.doAct()).toBe('board');
    expect(play.mode).toBe('boat');expect(play.mooring).toBeNull();
  },30000);
});
