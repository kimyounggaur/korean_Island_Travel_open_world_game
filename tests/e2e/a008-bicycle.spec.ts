import { expect, test, type Page } from '@playwright/test';
import type * as THREE from 'three';
import type { SeaScene } from '../../src/render/sea-scene';

type Probe = {
  ready:boolean; sea:SeaScene; pause:()=>void; renderNow:()=>void;
  settings:{set:(v:{sound:boolean;calm:boolean;camFollow:boolean})=>void};
};
async function open(page:Page) {
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/');
  await page.waitForFunction(()=>(window.__iiv as unknown as Probe|undefined)?.ready===true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause();q.settings.set({sound:false,calm:true,camFollow:false});
  });
  return errors;
}
async function inspect(page:Page,distance:number) {
  return page.evaluate(d=>{
    const q=window.__iiv as unknown as Probe;
    const root=q.sea.scene.getObjectByName('accent-ijak_bicycle')!;
    if(!root)throw Error('마당 자전거가 없습니다');
    const p=root.getWorldPosition(q.sea.camera.position.clone());
    q.sea.camera.position.set(p.x,p.y+1,p.z+d);
    q.sea.camera.lookAt(p.x,p.y+.5,p.z);
    q.renderNow();
    const fallback=root.children[0] as THREE.Mesh;
    const model=root.children.find(o=>o!==fallback && !!o.getObjectByName('LOD0'));
    const levels=[0,1,2].map(i=>model?.getObjectByName('LOD'+i) as THREE.Mesh|undefined);
    return {
      loaded:!!model, fallbackVisible:fallback.visible,
      fallbackTriangles:(fallback.geometry.index?.count??fallback.geometry.getAttribute('position').count)/3,
      levels:levels.map(m=>m?{visible:m.visible,triangles:(m.geometry.index?.count??m.geometry.getAttribute('position').count)/3}:null),
      position:root.position.toArray(),quaternion:root.quaternion.toArray(),
      glError:q.sea.renderer.getContext().getError(),
    };
  },distance);
}
test('실제 마당에서 A008 모델이 표시되고 거리에 따라 하나의 LOD만 보인다',async({page},info)=>{
  const errors=await open(page);
  await expect.poll(async()=>(await inspect(page,10)).loaded).toBe(true);
  const near=await inspect(page,10);
  expect(near.fallbackVisible).toBe(false);
  expect(near.fallbackTriangles).toBe(1912);
  expect(near.levels.map(v=>v?.triangles)).toEqual([1912,560,308]);
  expect(near.levels.map(v=>v?.visible)).toEqual([true,false,false]);
  expect(Math.abs(near.quaternion[0])+Math.abs(near.quaternion[2])).toBeGreaterThan(.01);
  expect(near.glError).toBe(0);
  const img=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    const root=q.sea.scene.getObjectByName('accent-ijak_bicycle')!;
    const local=q.sea.camera.position.clone().set(1.5,5,7);
    const target=q.sea.camera.position.clone().set(0,.5,0);
    root.localToWorld(local);root.localToWorld(target);
    q.sea.camera.clearViewOffset();q.sea.camera.position.copy(local);q.sea.camera.lookAt(target);
    q.renderNow();return q.sea.renderer.domElement.toDataURL('image/png').split(',')[1];
  });
  await info.attach('A008-game',{body:Buffer.from(img,'base64'),contentType:'image/png'});
  for(const [d,visible] of [[60,[false,true,false]],[150,[false,false,true]],[10,[true,false,false]]] as const){
    const state=await inspect(page,d);
    expect(state.levels.map(v=>v?.visible)).toEqual(visible);
    expect(state.fallbackVisible).toBe(false);expect(state.glError).toBe(0);
    expect(state.position).toEqual(near.position);expect(state.quaternion).toEqual(near.quaternion);
  }
  expect(errors).toEqual([]);
});

test('A008 파일을 받지 못할 때 같은 자세의 대체 모델이 남는다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','로딩 실패는 데스크톱에서 확인');
  let requests=0;
  await page.route(/\/models\/ijak_bicycle\.glb$/,route=>{requests++;return route.abort();});
  const errors=await open(page);
  await inspect(page,10);
  await expect.poll(()=>requests).toBeGreaterThan(0);
  const result=await inspect(page,10);
  expect(result.loaded).toBe(false);expect(result.fallbackVisible).toBe(true);
  expect(result.fallbackTriangles).toBe(1912);
  expect(Math.abs(result.quaternion[0])+Math.abs(result.quaternion[2])).toBeGreaterThan(.01);
  expect(result.glError).toBe(0);expect(errors).toEqual([]);
});
