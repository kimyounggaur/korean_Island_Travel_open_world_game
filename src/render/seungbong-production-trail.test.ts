import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {describe,it,expect} from 'vitest';
import {surfaceHeight} from './coastal-grid';
import {buildPierSites} from '../world/pier-plan';
import {decodeU16,Heightfield,type HeightfieldMeta} from '../world/heightfield';
import {isNoLanding,toGamePlaces,type Places} from '../world/places';
import {makeHarbor} from '../world/harbor';
import {PROTOTYPE_MODEL} from '../tide';
import {buildSeungbongLayout,clearSeungbongWalk,isSeungbongActorPoint} from '../seungbong/layout';
import {fitProductionDeck,registerTrailProduction,petRestPlacements} from './seungbong-production-trail';
import {promenadeSurface} from '../world/promenade';
import type {ProductionLayer,ProductionPlacement} from './seungbong-production-layer';

const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/ijak.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
const hAt=(x:number,z:number)=>hf.heightAt(x,z);
const harbor=makeHarbor(gp,hAt);
const ground=(x:number,z:number)=>Math.max(surfaceHeight(hAt,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((s,c)=>s+Math.abs(c.amp),0);
const blocked=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
const sites=buildPierSites(gp.piers,ground,harbor.heightAt,{limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked});
const layout=buildSeungbongLayout(sites.find(s=>s.id==='seungbong-pier')!,ground,high,blocked,harbor.walkGate,harbor.heightAt,true)!;
const trail=layout.longTrail!;
describe('승봉도 실측 산책로 제작 GLB 배치',()=>{
  it('registers all outdoor trail and pet assets on real terrain',()=>{
    const placements:ProductionPlacement[]=[];
    const dummy={addBatch(_parent:THREE.Object3D,_key:string,items:readonly ProductionPlacement[]){placements.push(...items);}} as ProductionLayer;
    registerTrailProduction(dummy,new THREE.Group(),layout,ground);
    const ids=new Set(placements.map(p=>p.id));
    expect([...ids].sort()).toEqual(['SB25','SB26','SB27','SB28','SB29','SB30','SB31','SB32','SB33','SB34','SB35','SB36','SB47','SB48']);
    for(const p of placements){
      expect(p.position.every(Number.isFinite)).toBe(true);
      const [x,,z]=p.position;
      if(['SB25','SB26','SB27','SB28'].includes(p.id)){
        expect(clearSeungbongWalk(layout,x,z)).toBe(false);
        expect(ground(x,z)).toBeGreaterThanOrEqual(layout.dryFloor);
      }
    }
    expect(placements.length).toBeLessThan(40);
  });
  it('fits actual flat and ramp deck markers to the verified triangle surfaces',()=>{
    let flat=0,ramp=0;
    for(const d of trail.decks)for(const id of ['SB29','SB30'] as const){
      const fit=fitProductionDeck(d,id);
      if(!fit)continue;
      if(id==='SB29')flat++;else ramp++;
      const {placement:p}=fit;
      const model=new THREE.Matrix4().compose(new THREE.Vector3(...p.position),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rotation!)),new THREE.Vector3(...p.scale!));
      for(const z of [-.96,0,.96])for(const x of [-1.08,0,1.08]){
        const local=new THREE.Vector3(x,id==='SB29'?.135:.185-.08*z,z).applyMatrix4(model);
        const y=promenadeSurface(d,local.x,local.z);
        expect(y).not.toBeNull();
        expect(Math.abs(local.y-y!)).toBeLessThanOrEqual(.015001);
      }
    }
    expect(flat).toBeGreaterThan(0);expect(ramp).toBeGreaterThan(0);
  });
  it('follows actual tide with a bounded, dry-side-safe horizontal SB35 overlay',()=>{
    const scene=new THREE.Group();
    const dummy={addBatch(){}} as unknown as ProductionLayer;
    const update=registerTrailProduction(dummy,scene,layout,ground);
    const foam=scene.getObjectByName('seungbong-foam-waterline')!;
    const beach=layout.zones.beach!;
    expect(foam.visible).toBe(false);
    const positions:number[]=[];
    for(const water of [3.9,3.1,2.5,3.9]){
      update(water,8);
      expect(foam.visible).toBe(true);
      expect(foam.position.y).toBeCloseTo(water+.018,8);
      expect(foam.rotation.x).toBe(0);expect(foam.rotation.z).toBe(0);
      const distance=Math.hypot(foam.position.x-beach.x,foam.position.z-beach.z);
      expect(distance).toBeLessThanOrEqual(44);
      positions.push(distance);
      const bed=ground(foam.position.x,foam.position.z);
      expect(bed).toBeLessThanOrEqual(water);
      expect(bed).toBeGreaterThanOrEqual(water-.3);
      for(const x of [-.7,0,.7])for(const z of [-.115,0,.115]){
        const p=new THREE.Vector3(x,0,z).applyEuler(foam.rotation).add(foam.position);
        expect(ground(p.x,p.z)).toBeLessThanOrEqual(water+.006);
      }
    }
    expect(positions[0]).toBeLessThan(positions[1]);
    expect(positions[1]).toBeLessThan(positions[2]);
    expect(positions[3]).toBeCloseTo(positions[0],8);
    update(3.9,3.8);expect(foam.visible).toBe(false);
    update(3.9,8);expect(foam.visible).toBe(true);
    for(const level of [-50,50,NaN,undefined]){
      update(level,100);expect(foam.visible).toBe(false);
    }
  });
  it('places actual pet rests beside dry animal zones, not on approach paths',()=>{
    const rests=petRestPlacements(layout,ground);
    expect(rests.map(p=>p.id)).toEqual(['SB47','SB48']);
    for(const p of rests){
      const [x,,z]=p.position;
      expect(ground(x,z)).toBeGreaterThanOrEqual(layout.dryFloor);
      expect(isSeungbongActorPoint(layout,x,z)).toBe(true);
    }
  });
});
