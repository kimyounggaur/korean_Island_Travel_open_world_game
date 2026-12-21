import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IjakScene } from './ijak-scene';
import { buildIjakLayout, type IjakLayout } from '../ijak/layout';
import { surfaceHeight } from './coastal-grid';
import { buildPierSites } from '../world/pier-plan';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { isNoLanding, toGamePlaces, type Places } from '../world/places';
import { makeHarbor } from '../world/harbor';
import { PROTOTYPE_MODEL } from '../tide';

const context={fillRect(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},quadraticCurveTo(){},fillText(){},drawImage(){}};
const layout:IjakLayout={
  rampEnd:{x:-10,y:10,z:0},
  zones:{plaza:{id:'plaza',name:'마당',x:0,y:10,z:0,radius:5},music:{id:'music',name:'음악',x:20,y:10,z:0,radius:4}},
  routes:[{id:'plaza-music',from:'plaza',to:'music',points:[{x:0,y:10,z:0},{x:20,y:10,z:0}],surface:'wood',width:2.2,length:20,maxGrade:0}],
  bridgeWalkable:false,
};
const surface=(x:number,z:number)=>10+.115*x-.193*z;
const data=readFileSync('public/models/ijak_bicycle.glb');
const bin=()=>Uint8Array.from(data).buffer;
function scene(){
  vi.stubGlobal('document',{createElement:()=>({width:0,height:0,getContext:()=>context})});
  return new IjakScene(layout,surface,undefined,{residents:false});
}
function root(s:IjakScene){
  s.group.updateMatrixWorld(true);
  return s.group.getObjectByName('accent-ijak_bicycle')!;
}
function contact(root:THREE.Object3D, mesh:THREE.Mesh, ground=surface) {
  root.updateWorldMatrix(true,true);
  const a=mesh.geometry.getAttribute('position'),p=new THREE.Vector3(), w=new THREE.Vector3();
  const gap={rear:Infinity,front:Infinity,stand:Infinity,all:Infinity};
  for(let i=0;i<a.count;i++){
    p.fromBufferAttribute(a,i);
    const part=p.y<.02&&Math.abs(p.z)<.06?(p.x<-.165?'rear':p.x>.165?'front':null)
      :p.y<.035&&p.z<-.065&&Math.abs(p.x)<.26?'stand':null;
    w.copy(p).applyMatrix4(mesh.matrixWorld);
    const d=w.y-ground(w.x,w.z);
    gap.all=Math.min(gap.all,d);
    if(part)gap[part]=Math.min(gap[part],d);
  }
  return gap;
}
afterEach(()=>vi.unstubAllGlobals());

describe('A008 대이작 마당 자전거',()=>{
  it('최종 GLB 세 모델이 파일 예산과 지면 기준에 맞는다',async()=>{
    expect(data.length).toBe(131344);
    const loaded=(await new GLTFLoader().parseAsync(bin(),'')).scene;
    const expected=[1912,560,308];
    for(let i=0;i<3;i++){
      const mesh=loaded.getObjectByName('LOD'+i) as THREE.Mesh;
      expect(mesh).toBeInstanceOf(THREE.Mesh);
      expect((mesh.geometry.index?.count??0)/3).toBe(expected[i]);
      expect(mesh.geometry.getAttribute('color')).toBeDefined();
      mesh.geometry.computeBoundingBox();
      expect(mesh.geometry.boundingBox!.min.y).toBeCloseTo(0,6);
    }
  });
  it('복합 경사에서 대체 메시와 각 GLB LOD의 바퀴·받침대가 지면에 닿는다',async()=>{
    const s=scene(),r=root(s);
    const fallback=r.children[0] as THREE.Mesh;
    const m=fallback.material as THREE.MeshStandardMaterial;
    expect(m.side).toBe(THREE.DoubleSide);
    expect(m.roughness).toBe(.78);
    const loaded=(await new GLTFLoader().parseAsync(bin(),'')).scene;
    for(const mesh of [fallback,...[0,1,2].map(i=>loaded.getObjectByName('LOD'+i) as THREE.Mesh)]){
      if(mesh!==fallback)r.add(mesh);
      const gaps=contact(r,mesh);
      for(const part of ['rear','front','stand'] as const)expect(Math.abs(gaps[part])).toBeLessThan(.005);
      expect(gaps.all).toBeGreaterThanOrEqual(-.005);
    }
    s.dispose();
  });
  it('기존 대이작 지형과 마당 배치에서 실제 LOD 세 단계가 접지한다',async()=>{
    vi.stubGlobal('document',{createElement:()=>({width:0,height:0,getContext:()=>context})});
    const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
    const raw=readFileSync('public/terrain/ijak.u16');
    const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
    const places=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
    const h=(x:number,z:number)=>hf.heightAt(x,z),harbor=makeHarbor(places,h);
    const ground=(x:number,z:number)=>Math.max(surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
    const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0);
    const blocked=(x:number,z:number)=>isNoLanding(places.noLanding,x,z)||harbor.keepOut(x,z);
    const site=buildPierSites(places.piers,ground,harbor.heightAt,{
      limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked,
    }).find(p=>p.id==='ijak-pier')!;
    expect(site).toBeDefined();
    const island=buildIjakLayout(site,ground,high,blocked,harbor.walkGate,harbor.heightAt)!;
    expect(island).toBeTruthy();
    const s=new IjakScene(island,ground,undefined,{residents:false}),r=root(s);
    const loaded=(await new GLTFLoader().parseAsync(bin(),'')).scene;
    for(const mesh of [r.children[0] as THREE.Mesh,...[0,1,2].map(i=>loaded.getObjectByName('LOD'+i) as THREE.Mesh)]){
      if(mesh!==r.children[0])r.add(mesh);
      const gaps=contact(r,mesh,ground);
      for(const part of ['rear','front','stand'] as const)expect(Math.abs(gaps[part])).toBeLessThan(.005);
      expect(gaps.all).toBeGreaterThanOrEqual(-.005);
    }
    s.dispose();
  });
  it('파일이 늦게 도착해도 가장 최근 카메라 거리에 맞춘다',async()=>{
    let release!:(r:Response)=>void;
    const pending=new Promise<Response>(resolve=>{release=resolve;});
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
      return url.includes('ijak_bicycle.glb')?pending:new Response(null,{status:404});
    }));
    const s=scene(),r=root(s),p=r.getWorldPosition(new THREE.Vector3());
    s.update(p.clone().add(new THREE.Vector3(0,0,10)),0,12,true);
    s.update(p.clone().add(new THREE.Vector3(0,0,150)),0,12,true);
    expect(r.children[0].visible).toBe(true);
    release(new Response(bin(),{status:200}));
    await vi.waitFor(()=>expect(r.children.length).toBe(2));
    const model=r.children[1];
    expect([0,1,2].map(i=>model.getObjectByName('LOD'+i)!.visible)).toEqual([false,false,true]);
    expect(r.children[0].visible).toBe(false);
    s.dispose();
  });
  it('로드 성공 시 현재 거리에 맞는 LOD만 보이고 실패 시 대체 메시가 남는다',async()=>{
    vi.stubGlobal('fetch',vi.fn(async (url:string)=>{
      if(url.includes('ijak_bicycle.glb'))return new Response(bin(),{status:200});
      return new Response(null,{status:404});
    }));
    const s=scene(),r=root(s),p=r.getWorldPosition(new THREE.Vector3());
    const at=(distance:number)=>s.update(p.clone().add(new THREE.Vector3(0,0,distance)),0,12,true);
    at(60);
    await vi.waitFor(()=>expect(r.children.length).toBe(2));
    expect(r.children[0].visible).toBe(false);
    const model=r.children[1];
    const visible=()=>[0,1,2].map(i=>model.getObjectByName('LOD'+i)!.visible);
    expect(visible()).toEqual([false,true,false]);
    for(const [distance,want] of [[10,[true,false,false]],[60,[false,true,false]],[150,[false,false,true]]] as const){
      at(distance);expect(visible()).toEqual(want);
    }
    s.dispose();

    vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status:404})));
    const failed=scene(), f=root(failed);
    failed.update(f.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,0,10)),0,12,true);
    await vi.waitFor(()=>expect(vi.mocked(fetch)).toHaveBeenCalled());
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(f.children).toHaveLength(1);expect(f.children[0].visible).toBe(true);
    expect(Math.abs(contact(f,f.children[0] as THREE.Mesh).front)).toBeLessThan(.005);
    failed.dispose();
  });
});
