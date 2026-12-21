/** Reproduce design §14.4 with real terrain, boat, collision and new observation gates.
 * Coordinates are simulation-only. Usage: node --import tsx scripts/archipelago-route-check.ts */
import { PROTOTYPE_MODEL, level } from '../src/tide/model';
import { readFileSync } from 'node:fs';
import { Heightfield, decodeU16 } from '../src/world/heightfield';
import { makeHarbor } from '../src/world/harbor';
import { toGamePlaces } from '../src/world/places';
import { stepBoat, newBoat } from '../src/play/boat';
import { sweptBoat, angleDifference } from '../src/play/berthing';
import { MungapWorksiteGate, minMungapHullDepth } from '../src/mungap/layout';
import { BoatShoreGate } from '../src/archipelago/boat-shore';
import { MeokGeometry } from '../src/archipelago/meok-geometry';
import { MeokObservation } from '../src/archipelago/meok-observation';
import assert from 'node:assert/strict';
const path='public/terrain/deokjeok';
const meta=JSON.parse(readFileSync(path+'.json','utf8')),raw=readFileSync(path+'.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const places=toGamePlaces(JSON.parse(readFileSync(path+'.places.json','utf8')),meta.scale);
const harbor=makeHarbor(places,(x,z)=>hf.heightAt(x,z)),h=harbor.heightAt;
const geometry=new MeokGeometry(hf);geometry.prepare();
const dt=.05,limit=1880;
const full=[[-1750,-375],[-1310,300],[-740,550],[235,545],[395,315],[460,180],[420,350],[450,545],[450,595],[380,1090],[105,1110],[-250,1110],[-380,880],[-499,840],[-499,1018],[-499,840],[-1230,770],[-1450,450],[-1580,-375],[-1750,-375]];
function run(path:number[][],w:number,comp=0,t0=0,reverse=false){
  const b=newBoat(path[0][0],path[0][1],Math.PI/2),meok=new MeokObservation(geometry);
  const work=new MungapWorksiteGate(),shore=new BoatShoreGate();
  let t=0,min=Infinity,sy=0,mg=0,ink=0,inkDirection:string|null=null;
  const depth=(x:number,z:number)=>w-h(x,z);
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i],atY=x===460&&z===180,atW=x===-499&&z===1018,final=i===path.length-1;
    let stop=false,done=false;
    for(let k=0;k<8000;k++){
      const prev={...b},d=Math.hypot(x-b.x,z-b.z),del=angleDifference(Math.atan2(x-b.x,z-b.z),b.h);
      if(comp)w=level(PROTOTYPE_MODEL,t0+(t+dt)*comp/3600);
      if(d<15){if(atY||atW||final)stop=true;else{done=true;break;}}
      if(stop&&b.v<.04&&final){done=true;break;}
      const input=stop?{x:0,y:0}:{x:-Math.min(1,Math.max(-1,del*3)),y:1};
      const out=stepBoat(b,input,dt,depth,limit),swept=sweptBoat([],prev,b,w,h,{limit,need:.95,harborPathBlocked:harbor.boatPathBlocked});
      assert(!out.bounced&&!swept.blocked&&!b.grounded,`blocked at ${i} t=${t}`);
      const hull=minMungapHullDepth(b,w,h,limit);min=Math.min(min,hull);t+=dt;
      const g={active:true,x:b.x,z:b.z,speed:b.v,normalBoat:true,leverNeutral:stop,directionActive:!stop,minHullDepth:hull,grounded:b.grounded,pushing:false,transforming:false,timeSkipping:false,warning:false,panelOpen:false,berthing:false};
      const captured=meok.update({x:b.x,z:b.z,water:w,dt,rawDt:dt,moving:!stop,eligible:!b.grounded,stationary:stop&&Math.abs(b.v)<=.10&&hull>=.95});
      if(captured.ready&&captured.candidate){
        assert(geometry.art(captured.candidate)?.ridge.length===65,'valid ink required');
        ink++;inkDirection=captured.candidate.direction;meok.recorded();
      }
      if(atY&&shore.update(g,dt).ready){sy++;done=true;break;}
      if(atW&&work.update(g,dt).ready){mg++;done=true;break;}
    }
    assert(done,`route timeout at ${i}`);
  }
  assert.equal(ink,1);assert.equal(inkDirection,reverse?'open':'join');assert.equal(sy,1);assert.equal(mg,1);
  const result={comp,t0,reverse,water:w,minDepth:min,seconds:t,shore:sy,work:mg,ink,inkDirection};
  console.log(JSON.stringify(result));return result;
}
const results=[];
for(const c of [30,60,120])for(const s of [0,3,6]){results.push(run(full,0,c,s));results.push(run([...full].reverse(),0,c,s,true));}
for(const w of [-4.03,0,4.03]){results.push(run(full,w));results.push(run([...full].reverse(),w,0,0,true));}
console.log(JSON.stringify({passed:results.length,minHull:Math.min(...results.map(r=>r.minDepth))}));
