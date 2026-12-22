import {test,expect} from '@playwright/test';
import type { MappedLandArt } from '../../src/render/mapped-land-assets';
import type { MappedBridge, MappedWalk } from '../../src/world/archipelago-mapped';
import * as THREE from 'three';

type Probe={
 ready:boolean; pause():void; renderNow():void;
 mappedArtReady:Promise<MappedLandArt|undefined>;
 mappedLandArt():MappedLandArt|undefined;
 sea:{scene:THREE.Scene;camera:THREE.Camera;renderer:THREE.WebGLRenderer};
 archipelago:{land:{mapLink:MappedBridge;realWalks:MappedWalk[]}};
};
test('지도 기반 모델 12종 로딩, 교량 근원경 전환과 보행면 유지',async({page},info)=>{
 test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0'||info.project.name!=='desktop','지도 기반 PC');
 test.setTimeout(300_000);
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
 await page.goto('/?terrain=deokjeok&deokjeok=0&land=map');
 await page.waitForFunction(()=>window.__iiv?.ready===true);
 const result=await page.evaluate(async()=>{
   const q=window.__iiv as unknown as Probe, art=await q.mappedArtReady;
   if(!art)return null;
   q.pause();
   const names:string[]=[];art.group.traverse(o=>{if(o.name.startsWith('dj-asset-'))names.push(o.name)});
   const types=['deck','pillar','approach','pier','ramp','fender','rail','bench','sign','rock','grass','pine'];
   const bridge=q.archipelago.land.mapLink.bridge,mid=bridge.plan.sections[Math.floor(bridge.plan.sections.length/2)].center;
   art.update(q.sea.camera.position.clone().set(mid.x,mid.y,mid.z));
   const near=art.group.children.filter(o=>o.name==='dj-asset-bridge-detail'&&o.visible).length;
   art.update(q.sea.camera.position.clone().set(mid.x+2000,mid.y,mid.z+2000));
   const far=art.group.children.filter(o=>o.name==='dj-asset-bridge-detail'&&o.visible).length;
   return {loaded:art.loaded,missing:art.missing,decor:Object.keys(art.decor),names,types,near,far,
     walkOpen:bridge.walkOpen,boatClosed:bridge.plan.closedToBoats,piers:q.archipelago.land.realWalks.map(w=>w.site.id),
     soyaAccessVisible:q.sea.scene.getObjectByName('dj-map-soya-game-access')?.visible};
 });
 expect(result).not.toBeNull();
 expect(result!.loaded).toHaveLength(12);
 expect(result!.missing).toEqual([]);
 expect(result!.decor.sort()).toEqual(['bench','grass','pine','rail','rock','sign']);
 for(const n of ['pier','ramp','fender','rail','bench','sign','rock','grass','pine'])expect(result!.names).toContain('dj-asset-'+n);
 expect(result!.near).toBeGreaterThan(0);
 expect(result!.far).toBe(0);
 expect(result!.walkOpen).toBe(true);
 expect(result!.boatClosed).toBe(true);
 expect(result!.piers).toEqual(['dj-map-dowu','dj-map-soya','dj-map-mungap']);
 expect(result!.soyaAccessVisible).toBe(true);
 expect(errors).toEqual([]);
});
test('모델 수신 실패 시 기존 교량과 선착장이 유지된다',async({page},info)=>{
 test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0'||info.project.name!=='desktop','지도 기반 PC');
 await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
 await page.route('**/models/dj-map/*.glb',r=>r.abort());
 await page.goto('/?terrain=deokjeok&deokjeok=0&land=map');
 await page.waitForFunction(()=>window.__iiv?.ready===true);
 const state=await page.evaluate(async()=>{
  const q=window.__iiv as unknown as Probe,art=await q.mappedArtReady;
  const bridge=q.sea.scene.getObjectByName('dj-public-map-bridge');
  const soyaAccess=q.sea.scene.getObjectByName('dj-map-soya-game-access');
  return {missing:art?.missing.length,bridge:bridge?.visible,walk:q.archipelago.land.mapLink.bridge.walkOpen,access:soyaAccess?.visible,piers:q.archipelago.land.realWalks.map(w=>w.site.id)};
 });
 expect(state).toEqual({missing:12,bridge:true,walk:true,access:true,piers:['dj-map-dowu','dj-map-soya','dj-map-mungap']});
});
