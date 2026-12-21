import { readFileSync } from 'node:fs';
import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites } from '../world/pier-plan';
import { buildDeokjeokLayout } from './layout';
import { deokjeokBicycleRoute,BicycleVisual } from './bicycle';
import { IslandBicycle } from '../world/deokjeok-access';

const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/deokjeok.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const h=(x:number,z:number)=>hf.heightAt(x,z);
const ground=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
const highWater=4.03,waterGround=h;
const [site]=buildPierSites([{id:'dj-test-pier',name:'창작 선착장',x:-1022,z:-378,len:70,dirDeg:270}],ground,h,{limit:meta.size*.47,highWater});
const layout=buildDeokjeokLayout(site,ground,highWater,()=>false,()=> 'ok',h)!;
describe('fictional Deokjeok bicycle practice',()=>{
  it('admits both directions of a dry workshop path and rejects all buildings, ramp, and wet data',()=>{
    const route=deokjeokBicycleRoute(layout,{ground,waterGround,highWater});
    const {W,D}=layout.zones;
    expect(route.canMount(W.x,W.z)).toBe(true);
    expect(route.canMount(D.x,D.z)).toBe(true);
    expect(route.canMount(layout.rampEnd.x,layout.rampEnd.z)).toBe(false);
    for(const b of layout.buildings)expect(route.canMount(b.x,b.z)).toBe(false);
    const wrong=deokjeokBicycleRoute(layout,{ground,waterGround:()=>0,highWater});
    expect(wrong.canMount(W.x,W.z)).toBe(false);
    for(const [a,b] of [[W,D],[D,W]]){
      const cycle=new IslandBicycle(route),heading=Math.atan2(b.x-a.x,b.z-a.z);
      expect(cycle.mount(a,heading)).toBe(true);
      for(let i=0;i<200;i++){
        const s=cycle.sample!,dist=Math.hypot(b.x-s.x,b.z-s.z);
        cycle.tick(.05,dist<3?0:1,0);
        if(dist<3&&cycle.sample!.speed<=.1)break;
      }
      const s=cycle.sample!;
      expect(Math.hypot(s.x-a.x,s.z-a.z)).toBeGreaterThan(10);
      expect(route.canMount(s.x,s.z)).toBe(true);
      expect(s.speed).toBeLessThanOrEqual(5);
      cycle.cancel();expect(cycle.sample!.mounted).toBe(false);
    }
  });
  it('creates the rider and cycle, updates transforms, and disposes scene',()=>{
    const v=new BicycleVisual(),scene=new THREE.Scene();scene.add(v.group);
    expect(v.group.visible).toBe(false);
    v.place({x:4,z:9},1.3,6,2.7,.05);
    expect(v.group.position.toArray()).toEqual([4,6,9]);
    expect(v.group.rotation.y).toBe(1.3);
    expect(v.group.visible).toBe(true);
    v.dispose();expect(scene.children).toHaveLength(0);
  });
});
