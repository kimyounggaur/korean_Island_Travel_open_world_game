import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {surfaceHeight} from '../render/coastal-grid';
import {buildPierSites} from '../world/pier-plan';
import {decodeU16,Heightfield,type HeightfieldMeta} from '../world/heightfield';
import {isNoLanding,toGamePlaces,type Places} from '../world/places';
import {makeHarbor} from '../world/harbor';
import {PROTOTYPE_MODEL} from '../tide';
import {walkSupport,type Support} from '../world/pier-surface';
import {promenadeSurface,promenadeStep,type PromenadePlan} from '../world/promenade';
import {buildSeungbongLayout,clearSeungbongWalk,nearestSeungbongZone,seungbongTrailSurface,seungbongFixtureGate} from './layout';
import {buildLongTrail} from './long-trail';

const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/ijak.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
const hAt=(x:number,z:number)=>hf.heightAt(x,z);
const harbor=makeHarbor(gp,hAt);
const surface=(x:number,z:number)=>Math.max(surfaceHeight(hAt,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((s,c)=>s+Math.abs(c.amp),0);
const blocked=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
const sites=buildPierSites(gp.piers,surface,harbor.heightAt,{limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked});
const site=sites.find(s=>s.id==='seungbong-pier')!;
const layout=buildSeungbongLayout(site,surface,high,blocked,harbor.walkGate,harbor.heightAt,true)!;
const trail=layout.longTrail!;

describe('measured Seungbong long trail',()=>{
  it('enables the complete route only with the opt-in and the actual terrain',()=>{
    expect(layout.longTrailOpen).toBe(true);
    expect(trail.length).toBeCloseTo(729.56,1);
    expect(trail.maxGrade).toBeLessThanOrEqual(.10);
    expect(trail.maxCrossGrade).toBeLessThanOrEqual(.03);
    expect(trail.decks).toHaveLength(5);
    expect(trail.groundRuns).toHaveLength(5);
    expect(trail.stops.map(s=>Math.round(s.distance))).toEqual([101,378,634,667]);
    expect(nearestSeungbongZone(layout,1157,226)?.id).toBe('beach');
    expect(clearSeungbongWalk(layout,891,10)).toBe(true);
    expect(layout.fixtures.stage).toBeDefined();
    expect(layout.fixtures.rockingChair).toBeDefined();
    expect(layout.fixtures.swing).toBeDefined();
    expect(buildLongTrail(layout.longTrailCandidate,surface,high,()=>true,harbor.walkGate,harbor.heightAt)).toBeNull();
  });
  it('walks each full route track in both directions on retained terrain/deck supports',()=>{
    for(const lane of trail.walkLanes){
      let prior:Support={kind:'ground',y:surface(lane[0].x,lane[0].z)};
      for(let i=1;i<lane.length;i++){
        const a=lane[i-1],b=lane[i];
        expect(harbor.walkGate(a.x,a.z,b.x,b.z)).toBe('ok');
        expect(seungbongFixtureGate(layout,a.x,a.z,b.x,b.z)).toBe('ok');
        const next=walkSupport(sites,surface,prior,a,b,null,null,trail.decks);
        if(!next)throw new Error('forward support failed at '+JSON.stringify({a,b,prior,i}));
        expect(next.y).toBeGreaterThan(high+.09);
        const deck=seungbongTrailSurface(layout,b.x,b.z);
        expect(next.y).toBeCloseTo(deck??surface(b.x,b.z),4);
        prior=next;
      }
      expect(prior.kind).toBe('promenade');
      for(let i=lane.length-2;i>=0;i--){
        const a=lane[i+1],b=lane[i];
        expect(harbor.walkGate(a.x,a.z,b.x,b.z)).toBe('ok');
        expect(seungbongFixtureGate(layout,a.x,a.z,b.x,b.z)).toBe('ok');
        const next=walkSupport(sites,surface,prior,a,b,null,null,trail.decks);
        if(!next)throw new Error('return support failed at '+JSON.stringify({a,b,prior,i}));
        expect(next.y).toBeGreaterThan(high+.09);prior=next;
      }
      expect(prior.kind).toBe('ground');
    }
  },30_000);
  it('keeps the observation standing disk level and caps the deck exit',()=>{
    const beach=trail.beach!,deck=trail.decks.at(-1)!;
    expect(deck.closedEnd).toBe(true);
    for(let x=-1.5;x<=1.5;x+=.25)for(let z=-1.5;z<=1.5;z+=.25)if(Math.hypot(x,z)<=1.5){
      expect(promenadeSurface(deck,beach.x+x,beach.z+z)).toBeCloseTo(beach.y,3);
    }
    const end=deck.sections.at(-1)!.center,p=deck.sections.at(-2)!.center;
    const n=Math.hypot(end.x-p.x,end.z-p.z),inside={x:end.x-(end.x-p.x)/n*.32,z:end.z-(end.z-p.z)/n*.32};
    expect(walkSupport(sites,surface,{kind:'promenade',pathId:deck.id,y:beach.y},inside,end,null,null,trail.decks)).toBeNull();
    // The same rendered deck cannot be entered laterally from ground.
    const r=deck.sections[Math.floor(deck.sections.length/2)],d=Math.hypot(r.left.x-r.center.x,r.left.z-r.center.z);
    const outside={x:r.left.x+(r.left.x-r.center.x)/d*.45,z:r.left.z+(r.left.z-r.center.z)/d*.45};
    expect(walkSupport(sites,surface,{kind:'ground',y:surface(outside.x,outside.z)},outside,r.center,null,null,trail.decks)).toBeNull();
  });
  it('handles oblique entry while retaining the existing right-angle opening behavior',()=>{
    for(const skew of [0,.5]){
      const left={x:-1.3,y:5,z:skew},right={x:1.3,y:5,z:-skew},center={x:0,y:5,z:0};
      const next={left:{...left,z:left.z+2},right:{...right,z:right.z+2},center:{...center,z:2}};
      const plan:PromenadePlan={id:'test',width:2.6,railHeight:1.05,maxGrade:0,sections:[{left,right,center},next],triangles:[[left,next.left,right],[right,next.left,next.right]]};
      for(const t of [.13,.5,.87]){
        const seam={x:left.x+(right.x-left.x)*t,z:left.z+(right.z-left.z)*t};
        const a={x:seam.x,z:seam.z-.08},b={x:seam.x,z:seam.z+.08};
        const enter=promenadeStep(plan,()=>5,{kind:'ground',y:5},a,b);
        expect(enter?.kind).toBe('promenade');
        expect(promenadeStep(plan,()=>5,enter!,b,a)?.kind).toBe('ground');
      }
    }
  });
});

// Release gate: actual 50ms walker on each lane and fixed water, full outbound
// and return without reseeding, using the same support and gate as gameplay.
import { GameClock } from '../play/clock';
import { PlaySession } from '../play/session';
import { StampBook } from '../journal/stamps';

describe('F–P release QA: 5 tide levels × 3 lanes × complete round trip',()=>{
  for(const water of [-4.03,-.9,0,1.5,4.03]){
    it(`water ${water} m: left, center, right round trips`,()=>{
      const berth=site.berths.find(b=>b.enabled)!;
      for(const [lane,path] of trail.walkLanes.entries()){
        const clock=new GameClock(0,0),p=new PlaySession({clock,model:{z0:water,terms:[]},size:hf.size,heightAt:harbor.heightAt,bar:null,stamps:new StampBook(),events:{toast(){},tone(){},warn(){},missed(){}},pier:{sites,terrainSurface:surface,walkPromenades:trail.decks},noLanding:blocked,gate:(x0,z0,x1,z1)=>{
          const gate=harbor.walkGate(x0,z0,x1,z1);return gate!=='ok'?gate:seungbongFixtureGate(layout,x0,z0,x1,z1);
        },pathBlocked:harbor.boatPathBlocked});
        p.reset({...berth.boat});p.mode='walk';p.mooring=null;Object.assign(p.pl,path[0]);p.refresh();
        let count=0,dist=0,minDry=Infinity;const used=new Set<string>();
        for(const target of [...path.slice(1),...path.slice(0,-1).reverse()]){
          for(let j=0;j<12;j++){
            const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);if(d<1e-5)break;
            const a={...p.pl};p.pl.yaw=Math.atan2(dx,dz);p.update(Math.min(.05,d/2.8),{x:0,y:1},0);count++;
            const s=p.walkSupport;if(s.kind==='promenade')used.add(s.pathId);
            minDry=Math.min(minDry,s.y-p.lv);dist+=Math.hypot(p.pl.x-a.x,p.pl.z-a.z);
            if(p.missedOpen||p.warnOn)throw Error(JSON.stringify({water,lane,target,a,s,missed:p.missedOpen,warn:p.warnOn}));
          }
          if(Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>1e-4)throw Error(JSON.stringify({water,lane,target,actual:p.pl,s:p.walkSupport}));
        }
        expect(count).toBeGreaterThan(10000);expect(dist).toBeGreaterThan(trail.length*2);expect(minDry).toBeGreaterThan(.09);expect(used.size).toBe(5);expect(p.walkSupport.kind).toBe('ground');
      }
    },120_000);
  }
});
