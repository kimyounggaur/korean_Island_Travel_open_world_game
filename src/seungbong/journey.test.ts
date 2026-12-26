import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { StampBook } from '../journal/stamps';
import { GameClock } from '../play/clock';
import { PlaySession, STAMP, type PlayConfig } from '../play/session';
import { stepWalk, WALK, walkSpeed, isMissed } from '../play/walk';
import { nearViewpoint, photoKind, thresholds } from '../photo/kind';
import { surfaceHeight } from '../render/coastal-grid';
import { PROTOTYPE_MODEL } from '../tide';
import { makeHarbor } from '../world/harbor';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { buildPierSites, PIER, pierPoint, type Berth, type XZ } from '../world/pier-plan';
import { walkSupport, type Support } from '../world/pier-surface';
import { isNoLanding, toGamePlaces, type Places } from '../world/places';
import { buildSeungbongLayout } from './layout';

// Real current checked-in terrain. No dummy terrain replaces the harbor here.
const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/ijak.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
const h=(x:number,z:number)=>hf.heightAt(x,z);
const harbor=makeHarbor(gp,h);
const surface=(x:number,z:number)=>Math.max(surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((v,c)=>v+Math.abs(c.amp),0);
const blocked=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
const sites=buildPierSites(gp.piers,surface,harbor.heightAt,{limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked});
const site=sites.find(p=>p.id==='seungbong-pier')!;
const layout=buildSeungbongLayout(site,surface,high,blocked,harbor.walkGate,harbor.heightAt)!;
const ws=site.ramp!.inlandPath.map(p=>pierPoint(site,p.s,p.t));
const loop=[layout.routes[0].points[0], ...layout.routes.flatMap(r=>r.points.slice(1))];
const dist=(a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);
const pathTo=(berth:Berth)=>[berth.foot,pierPoint(site,site.len-PIER.BERTH_BACK,0),pierPoint(site,0,0),...ws];

// Match the existing walker integrator rather than validating only drawn lines.
// These tests start already on the deck, including water levels at which no
// actual docking is legal; they intentionally do not count as successful land.
function walkRoute(path: readonly XZ[], water:number): {support:Support;length:number;end:XZ} {
  const walker={...path[0],yaw:0};
  let support:Support={kind:'deck',pierId:site.id,y:PIER.DECK_Y};
  let length=0;
  for(const target of path.slice(1)){
    for(let n=0;dist(walker,target)>1e-5&&n<20000;n++){
      const old={x:walker.x,z:walker.z};
      const d=dist(old,target);
      const mv:[number,number]=[(target.x-old.x)/d,(target.z-old.z)/d];
      let next:Support|null=support;
      const result=stepWalk(walker,mv,Math.min(.05,d/WALK.speed),(x,z)=>{
        if(x===old.x&&z===old.z)return water-support.y;
        next=walkSupport(sites,surface,support,old,{x,z});
        return next?water-next.y:Infinity;
      });
      if(!result.moved||!next||harbor.walkGate(old.x,old.z,walker.x,walker.z)!=='ok'){
        throw Error(JSON.stringify({target,old,water,support}));
      }
      support=next;
      length+=dist(old,walker);
      expect(water-support.y).toBeLessThanOrEqual(WALK.wadeDepth);
    }
    expect(dist(walker,target)).toBeLessThan(1e-5);
  }
  return {support,length,end:walker};
}

describe('승봉도 실지형 보행과 선석 경계 Q01-Q06',()=>{
  for(const side of [-1,1] as const)for(const reverse of [false,true])for(const water of [-4.03,-.9,0,1.5,2.077,4.03]){
    it(`선석 ${side}, ${reverse?'반시계':'시계'}, 물높이 ${water}m 발판 왕복`,()=>{
      const berth=site.berths.find(b=>b.side===side&&b.enabled)!;
      expect(berth).toBeDefined();
      expect(layout.routes).toHaveLength(8);
      const start=pathTo(berth);
      const ring=reverse?loop.slice().reverse():loop;
      const path=[...start,...ring.slice(1),...start.slice().reverse().slice(1)];
      const result=walkRoute(path,water);
      expect(result.support).toMatchObject({kind:'deck',pierId:site.id});
      expect(dist(result.end,berth.foot)).toBeLessThan(1e-5);
      expect(result.length).toBeCloseTo(210.78,1);
    });
  }

  function session(water:number,berth:Berth){
    const cfg:PlayConfig={
      clock:new GameClock(0,0), model:{z0:water,terms:[]},size:hf.size,
      heightAt:harbor.heightAt,bar:null,stamps:new StampBook(),
      events:{toast(){},tone(){},warn(){},missed(){}},
      pier:{sites,terrainSurface:surface},
      noLanding:blocked, gate:harbor.walkGate, pathBlocked:harbor.boatPathBlocked,
    };
    const p=new PlaySession(cfg);
    p.reset({...berth.boat});
    Object.assign(p.boat,{...berth.boat,v:0,grounded:false,anchored:false,push:null});
    p.refresh();
    return p;
  }
  for(const side of [-1,1] as const){
    it(`선석 ${side}: 접안 높이 아래를 거부하고 허용 경계에선 기존 실제 하선·승선을 따른다`,()=>{
      const berth=site.berths.find(b=>b.side===side&&b.enabled)!;
      const below=session(berth.minWater-.001,berth);
      expect(below.displayAct()).not.toBe('land');
      expect(below.mode).toBe('boat');
      for(const water of [berth.minWater,berth.minWater+.001,2.5]){
        const p=session(water,berth);
        expect(p.displayAct()).toBe('land');
        expect(p.doAct()).toBe('land');
        expect(p.mode).toBe('walk');
        expect(p.mooring?.berth.side).toBe(side);
        p.update(.2,{x:0,y:0},0);
        expect(p.displayAct()).toBe('board');
        expect(p.doAct()).toBe('board');
        expect(p.mode).toBe('boat');
      }
    });
  }
});

describe('기존 부두치 사진과 목섬 도장 계약을 엽서와 분리한다',()=>{
  it('Q06: 기존 수심 경계와 탈출 조건 유지',()=>{
    expect(walkSpeed(.15)).toBe(2.8);
    expect(walkSpeed(.16)).toBe(1.3);
    expect(isMissed(.35)).toBe(false);
    expect(isMissed(.36)).toBe(true);
    const walker={x:0,z:0,yaw:0};
    expect(stepWalk(walker,[0,1],.05,(_x,z)=>z>0?.32:0).moved).toBe(false);
    expect(stepWalk(walker,[0,-1],.05,(_x,z)=>z<0?.3:.35).moved).toBe(true);
  });
  it('Q13~Q14: 기존 관측점 정확히 14m는 제외되고 여섯 수면 경계 유지',()=>{
    const vp=gp.viewpoints.find(v=>v.id==='seungbong-beach')!;
    expect(nearViewpoint([vp],1157,226)).toBe(vp);
    // P의 원 내부 전체는 관측점 14m 이내.
    for(let i=0;i<360;i+=5){
      const a=i*Math.PI/180;
      expect(nearViewpoint([vp],1157+1.5*Math.cos(a),226+1.5*Math.sin(a))).toBe(vp);
    }
    expect(nearViewpoint([vp],vp.x+14,vp.z)).toBeNull();
    const th=thresholds(vp,-.5);
    expect([-.901,-.9,-.899,1.499,1.5,1.501].map(v=>photoKind(v,th)))
      .toEqual(['low','low','mid','mid','high','high']);
    expect(layout.longTrailOpen).toBe(false);
  });
  it('Q15: 목섬 실제 자료의 높이 -0.520 제외, -0.521만 발견',()=>{
    const road=meta.sandbars?.find(r=>r.id==='mokseom-road');
    expect(road).toBeDefined();
    for(const [level,expected] of [[-.52,false],[-.521,true]] as const){
      const stamps=new StampBook();
      const p=new PlaySession({
        clock:new GameClock(0,0),model:{z0:level,terms:[]},heightAt:()=>-12,
        size:hf.size,bar:null,road,stamps,events:{toast(){},tone(){},warn(){},missed(){}},
      });
      p.reset({x:road!.x,z:road!.z,h:0});p.update(.05,{x:0,y:0},0);
      expect(stamps.has(STAMP.roadFound.id)).toBe(expected);
    }
  });
});
