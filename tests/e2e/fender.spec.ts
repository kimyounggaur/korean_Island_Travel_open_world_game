import { expect, test, type Page } from '@playwright/test';
import type * as THREE from 'three';
import type { SeaScene } from '../../src/render/sea-scene';
import type { PierSite } from '../../src/world/pier-plan';
import type { Placement } from '../../src/world/coastal-plan';
import { nextCrossing, type TideModel } from '../../src/tide/model';

type Probe = {
  ready: boolean; assetsReady: Promise<string[]>; sea: SeaScene;
  pierSites: PierSite[]; scenery: {pier_fender:Placement[]};
  model: TideModel; clock: {comp:number}; pause:()=>void;
  setT:(t:number)=>void; stepSim:(n:number,dt:number,keys?:string[])=>void; renderNow:()=>void;
  settings:{set:(values:{sound:boolean;calm:boolean;camFollow:boolean})=>void};
};

async function open(page:Page,query=''){
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('Failed to load resource'))errors.push(m.text());});
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/'+query);
  await page.waitForFunction(()=>(window.__iiv as unknown as Probe | undefined)?.ready===true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause();q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false});
  });
  const loaded=await page.evaluate(()=>(window.__iiv as unknown as Probe).assetsReady);
  return {errors,loaded};
}

async function inspect(page:Page,siteId:string,distance:number,time?:number){
  return page.evaluate(({siteId,distance,time})=>{
    const q=window.__iiv as unknown as Probe;
    if(time!==undefined){q.setT(time);q.stepSim(1,.016);}
    const site=q.pierSites.find(s=>s.id===siteId)!;
    const side=site.berths.find(b=>b.enabled)!.side;
    const point=q.scenery.pier_fender.find(p=>p.pierId===site.id&&Math.sign((p.x-site.root.x)*site.right.x+(p.z-site.root.z)*site.right.z)===side)!;
    q.sea.camera.position.set(point.x+distance*side*site.right.x,point.y-.45,point.z+distance*side*site.right.z);
    q.sea.camera.lookAt(point.x,point.y-.50,point.z);
    q.renderNow();
    const meshes=[0,1,2].map(i=>{
      const mesh=q.sea.scene.getObjectByName('pier_fender-'+i) as THREE.InstancedMesh|undefined;
      if(!mesh)return null;
      const mat=mesh.material as THREE.MeshStandardMaterial;
      return {count:mesh.count,visible:mesh.visible,triangles:mesh.geometry.index!.count/3,
        pbr:!!(mat.map&&mat.normalMap&&mat.roughnessMap&&mat.metalnessMap),key:mat.customProgramCacheKey()};
    });
    const fallback=q.sea.scene.getObjectByName('pier_fender') as THREE.InstancedMesh;
    return {meshes,fallback:fallback.visible,water:q.sea.U.uWater.value,wet:q.sea.U.uWet.value,
      error:q.sea.renderer.getContext().getError(),triangles:q.sea.info().triangles};
  },{siteId,distance,time});
}

test('A006 GLB의 실제 잔교 인스턴스·PBR·거리별 모델·조석 연동을 확인한다',async({page},info)=>{
  test.skip(info.project.name==='phone','컴퓨터와 가로 휴대폰에서 같은 렌더러를 검증');
  const seen:string[]=[];
  page.on('request',r=>{if(r.url().includes('/models/pier_fender.glb'))seen.push(r.url());});
  const {errors,loaded}=await open(page);
  expect(loaded.filter(n=>n==='pier_fender')).toHaveLength(1);
  expect(seen).toHaveLength(1);
  const fixture=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return {model:q.model,sites:q.pierSites.map(s=>[s.id,s.berths.filter(b=>b.enabled).length]),
      mounts:q.scenery.pier_fender.length};
  });
  expect(fixture.sites).toEqual([['ijak-pier',2],['soijak-pier',2],['seungbong-pier',2]]);
  expect(fixture.mounts).toBe(12);
  const ebb=nextCrossing(fixture.model,0,3.80,false),flood=nextCrossing(fixture.model,5,3.80,true);
  expect(ebb).not.toBeNull();expect(flood).not.toBeNull();
  const close=await inspect(page,'ijak-pier',5,ebb!);
  expect(close.fallback).toBe(false);
  expect(close.meshes.map(m=>m?.triangles)).toEqual([96,38,12]);
  expect(close.meshes.every(m=>m?.pbr&&m.key==='iiv-fender-a006-pbr-v1')).toBe(true);
  expect(close.meshes[0]!.count).toBeGreaterThan(0);
  expect(close.water).toBeCloseTo(3.80,2);
  expect(close.wet).toBeGreaterThan(3.91);
  expect(close.error).toBe(0);
  const rising=await inspect(page,'ijak-pier',5,flood!);
  expect(rising.water).toBeCloseTo(close.water,2);
  expect(rising.wet).toBeCloseTo(rising.water,2);
  expect(rising.error).toBe(0);
  const mid=await inspect(page,'ijak-pier',40);
  expect(mid.meshes[1]!.count).toBeGreaterThan(0);
  expect(mid.error).toBe(0);
  const far=await inspect(page,'ijak-pier',95);
  expect(far.meshes[2]!.count).toBeGreaterThan(0);
  expect(far.error).toBe(0);
  // Same rendered scene at the other two islands, using their real placement.
  for(const id of ['soijak-pier','seungbong-pier']){
    const sample=await inspect(page,id,5,ebb!);
    expect(sample.meshes[0]!.count).toBeGreaterThan(0);
    expect(sample.error).toBe(0);
    expect(sample.triangles).toBeGreaterThan(0);
  }
  expect(errors).toEqual([]);
});

test('A006 파일을 받지 못해도 해당 방현재 대체 모형은 남고 사다리는 모델을 사용한다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','네트워크 차단은 한 환경에서 검증');
  await page.route('**/models/pier_fender.glb',r=>r.abort());
  const {errors,loaded}=await open(page,'?terrain=practice-sea');
  expect(loaded).not.toContain('pier_fender');
  expect(loaded).toContain('pier_ladder');
  const sample=await inspect(page,'practice-pier',5);
  expect(sample.fallback).toBe(true);
  expect(sample.meshes).toEqual([null,null,null]);
  expect(sample.error).toBe(0);
  expect(await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return q.sea.scene.getObjectByName('pier_ladder')?.visible;
  })).toBe(false);
  expect(errors).toEqual([]);
});
