import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {surfaceHeight} from '../render/coastal-grid';
import {buildPierSites,pierPoint} from '../world/pier-plan';
import {decodeU16,Heightfield,type HeightfieldMeta} from '../world/heightfield';
import {isNoLanding,toGamePlaces,type Places} from '../world/places';
import {makeHarbor} from '../world/harbor';
import {PROTOTYPE_MODEL} from '../tide';
import {buildSeungbongLayout,nearestSeungbongZone,inspectSeungbongRoute,seungbongDryPoint,clearSeungbongWalk,seungbongFixtureGate} from './layout';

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
const layout=buildSeungbongLayout(site,surface,high,blocked,harbor.walkGate,harbor.heightAt)!;

describe('승봉도 항구의 현재 지형·통로',()=>{
  it('실제 경사로 끝과 기존 축척을 읽으며 항구 핵심 공간을 연결한다',()=>{
    expect(layout).not.toBeNull();
    const end=site.ramp!.inlandPath.at(-1)!;
    expect(layout.rampEnd).toMatchObject(pierPoint(site,end.s,end.t));
    expect(layout.zones.shelter).toMatchObject({x:571,z:-197});
    expect(layout.zones.stage).toMatchObject({x:577,z:-178});
    expect(layout.routes).toHaveLength(8);
    expect(layout.routes.reduce((s,r)=>s+r.length,0)).toBeCloseTo(114.58,1);
    expect(layout.longTrailOpen).toBe(false);
    expect(layout.longTrailCandidate).toHaveLength(19);
    expect(nearestSeungbongZone(layout,1157,226)).toBeNull();
  });
  it('모든 통로 폭의 건조면과 통행을 양방향 검사할 수 있다',()=>{
    for(const route of layout.routes){
      const actual=inspectSeungbongRoute(route.points,route.width,surface,high,blocked,harbor.walkGate,harbor.heightAt);
      expect(actual?.maxGrade).toBeCloseTo(route.maxGrade,8);
      const reverse=inspectSeungbongRoute([...route.points].reverse(),route.width,surface,high,blocked,harbor.walkGate,harbor.heightAt);
      expect(reverse?.maxGrade).toBeCloseTo(route.maxGrade,8);
    }
    for(const q of Object.values(layout.zones))if(q)expect(seungbongDryPoint(q.x,q.z,surface,high,blocked,harbor.heightAt)).toBe(true);
    expect(nearestSeungbongZone(layout,571,-197)?.id).toBe('shelter');
    expect(clearSeungbongWalk(layout,571,-197)).toBe(true);
  });
  it('승인한 가구만 설치하며 통로는 새 가구로 차단하지 않는다',()=>{
    expect(layout.fixtures.stage).toMatchObject({x:573.5,z:-178,width:3.8,depth:5.2});
    expect(layout.fixtures.canopy).toMatchObject({x:571,z:-197.2,width:4.4,depth:3.2});
    expect(layout.fixtures.workshop).toMatchObject({x:580.3,z:-190,width:3.6,depth:4.8});
    for(const route of layout.routes){
      const [a,b]=route.points;
      expect(seungbongFixtureGate(layout,a.x,a.z,b.x,b.z)).toBe('ok');
      expect(seungbongFixtureGate(layout,b.x,b.z,a.x,a.z)).toBe('ok');
    }
    const s=layout.fixtures.stage!;
    expect(seungbongFixtureGate(layout,s.x+4,s.z,s.x,s.z)).toBe('wall');
    expect(seungbongFixtureGate(layout,s.x,s.z,s.x+4,s.z)).toBe('ok');
  });
  it('공방 전체 규격은 건조·비충돌·실측 기초에만 설치하고 앞 통로를 유지한다',()=>{
    const f=layout.fixtures.workshop!,w=layout.zones.workshop!;
    let lo=Infinity,hi=-Infinity,frontLo=Infinity;
    for(let i=0;i<=15;i++)for(let j=0;j<=20;j++){
      const x=f.x+(i/15-.5)*f.width,z=f.z+(j/20-.5)*f.depth,y=surface(x,z);
      expect(seungbongDryPoint(x,z,surface,high,blocked,harbor.heightAt)).toBe(true);
      expect(y).toBeLessThanOrEqual(f.y);
      lo=Math.min(lo,y);hi=Math.max(hi,y);if(i===0)frontLo=Math.min(frontLo,y);
    }
    expect(hi-lo).toBeLessThanOrEqual(.65);
    expect(f.y-frontLo).toBeLessThanOrEqual(.18);
    expect(Math.hypot(f.x-f.width/2-w.x,f.z-w.z)).toBeLessThan(w.radius);
    expect(seungbongFixtureGate(layout,w.x,w.z,f.x,f.z)).toBe('wall');
    expect(seungbongFixtureGate(layout,w.x,w.z,w.x,w.z-1)).toBe('ok');
  });
  it('경사로 침수, 차단, 반대 방향 차단은 실패로 처리한다',()=>{
    expect(buildSeungbongLayout({...site,ramp:null},surface,high,blocked,harbor.walkGate,harbor.heightAt)).toBeNull();
    expect(buildSeungbongLayout(site,surface,100,blocked,harbor.walkGate,harbor.heightAt)).toBeNull();
    expect(buildSeungbongLayout(site,surface,high,()=>true,harbor.walkGate,harbor.heightAt)).toBeNull();
    expect(inspectSeungbongRoute([{x:0,z:0},{x:0,z:4}],2,()=>10,high,()=>false,(_x,z,_xx,zz)=>z>zz?'wall':'ok')).toBeNull();
    expect(inspectSeungbongRoute([{x:0,z:0},{x:0,z:4}],2,()=>10,high,()=>false,()=> 'ok',(x,z)=>x===0&&z===2?0:10)).toBeNull();
  });
});
