import { readFileSync } from 'node:fs';
import { describe, expect,it } from 'vitest';
import * as THREE from 'three';
import { surfaceHeight } from './coastal-grid';
import { buildPierSites } from '../world/pier-plan';
import { decodeU16,Heightfield,type HeightfieldMeta } from '../world/heightfield';
import { isNoLanding,toGamePlaces,type Places } from '../world/places';
import { makeHarbor } from '../world/harbor';
import { PROTOTYPE_MODEL } from '../tide';
import { buildSoijakLayout } from '../soijak/layout';
import { SoijakScene } from './soijak-scene';
import { hourOfDay,residentSchedule,residentPath } from '../soijak/residents';
const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/ijak.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
const hAt=(x:number,z:number)=>hf.heightAt(x,z);
const harbor=makeHarbor(gp,hAt);
const surface=(x:number,z:number)=>Math.max(surfaceHeight(hAt,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0);
const blocked=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
const sites=buildPierSites(gp.piers,surface,harbor.heightAt,{limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked});
const layout=buildSoijakLayout(sites.find(p=>p.id==='soijak-pier')!,surface,high,blocked,harbor.walkGate,harbor.heightAt)!;
const mount=()=>new SoijakScene(layout,surface,{highWater:high,blocked,waterGround:harbor.heightAt,gate:harbor.walkGate});
describe('소이작도 마을 단순 모형과 주민',()=>{
  it('실제 지형에서 필수 소품을 놓고 검증된 통행 중심선을 막지 않는다',()=>{
    expect(layout).toBeTruthy();const s=mount();
    console.log('placements',JSON.stringify(s.placementReport));
    for(const id of ['studio','table','rack','mailbox','bench','harbor-sign','return-sign'])expect(s.placementReport[id],id).toBeTruthy();
    for(const route of layout.routes)for(let j=1;j<route.points.length;j++){
      const a=route.points[j-1],b=route.points[j];
      expect(s.walkGate(a.x,a.z,b.x,b.z),route.id).toBe('ok');
      expect(s.walkGate(b.x,b.z,a.x,a.z),route.id).toBe('ok');
    }
    const p=s.placementReport.rack!;
    expect(s.walkGate(p.action.x,p.action.z,p.pos.x,p.pos.z)).toBe('wall');
    let meshes=0,triangles=0;s.group.traverse(o=>{if(o instanceof THREE.Mesh){meshes++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position?.count??0)/3;}});
    console.log('scene mesh/triangles',meshes,triangles);
    expect(triangles).toBeLessThan(40000);expect(meshes).toBeLessThan(30);
    s.dispose();expect(s.group.children).toHaveLength(0);
  });
  it('05,09,14,18,22 포함 경계와 자정을 구분한다',()=>{
    expect(hourOfDay(-1)).toBe(23);expect(hourOfDay(24)).toBe(0);
    for(const [h,zone,visible] of [[0,'studio',false],[4.999,'studio',false],[5,'studio',true],[8.999,'studio',true],[9,'rest',true],[13.999,'rest',true],[14,'plaza',true],[17.999,'plaza',true],[18,'studio',true],[21.999,'studio',true],[22,'studio',false]] as const){
      const s=residentSchedule('soijak-minseo',h,false);expect(s.zone).toBe(zone);expect(s.visible).toBe(visible);
    }
    expect(residentSchedule('soijak-minseo',9,true).zone).toBe('lookout');
    expect(residentSchedule('soijak-inkspot',9,true,false).zone).toBe('harbor');
    expect(residentSchedule('soijak-inkspot',9,true,true).zone).toBe('flowers');
  });
  it('실제 활동 시간에 걷고 대화 중 위치를 고정한다',()=>{
    const s=mount(),camera=new THREE.Vector3(layout.zones.harbor.x,8,layout.zones.harbor.z);
    s.update(camera,.05,8,false,1);const initial={...s.minseoPosition};
    s.update(camera,.05,14,false,1);const after={...s.minseoPosition};
    expect(Math.hypot(after.x-initial.x,after.z-initial.z)).toBeLessThanOrEqual(.055001);
    expect(after.activity).toBe('walk');
    for(let i=0;i<100;i++)s.update(camera,.05,14,false,1,undefined,true);
    expect(s.minseoPosition).toEqual(after);
    const path=residentPath(layout,layout.zones.harbor,layout.zones.flowers,true);expect(path.length).toBeGreaterThan(2);
    s.dispose();
  });
});
