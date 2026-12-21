import { expect, test, type Page } from '@playwright/test';
import type * as THREE from 'three';
import type { SeaScene } from '../../src/render/sea-scene';
import type { Scenery } from '../../src/world/coastal-plan';
import type { PierSite } from '../../src/world/pier-plan';

type Probe = {
  ready: boolean; assetsReady: Promise<string[]>; sea: SeaScene; scenery: Scenery;
  pierSites: PierSite[]; clock: { comp: number }; pause: () => void; renderNow: () => void;
  settings: { set: (v: {sound: boolean; calm: boolean; camFollow: boolean}) => void };
};

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as unknown as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.pause(); q.clock.comp = 0; q.settings.set({sound:false, calm:true, camFollow:false});
  });
  const loaded = await page.evaluate(() => (window.__iiv as unknown as Probe).assetsReady);
  return { errors, loaded };
}

/** 실제 인스턴스가 그려지는 위치·크기와 마지막 판 이음새를 검사한다. */
async function deck(page: Page) {
  return page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    const site = q.pierSites.find(s => s.id === 'ijak-pier')!;
    const along = (x:number,z:number) => (x-site.root.x)*site.forward.x + (z-site.root.z)*site.forward.z;
    const across = (x:number,z:number) => (x-site.root.x)*site.right.x + (z-site.root.z)*site.right.z;
    const placements = q.scenery.pier_deck.filter(p => Math.abs(across(p.x,p.z)) < .01 && along(p.x,p.z) > 0 && along(p.x,p.z) < site.len)
      .sort((a,b) => along(a.x,a.z)-along(b.x,b.z));
    const sample = placements.at(-1)!;
    q.sea.camera.position.set(sample.x+7*site.right.x,sample.y+6,sample.z+7*site.right.z);
    q.sea.camera.lookAt(sample.x,sample.y,sample.z); q.renderNow();
    const meshes = [0,1,2].map(i => q.sea.scene.getObjectByName('pier_deck-'+i) as THREE.InstancedMesh|undefined);
    const bounds = meshes.map(m => {
      if (!m) return null;
      m.geometry.computeBoundingBox();
      return {min:m.geometry.boundingBox!.min.toArray(),max:m.geometry.boundingBox!.max.toArray()};
    });
    const matrix = q.sea.scene.matrix.clone();
    const rendered: number[][] = [];
    for (const mesh of meshes) if (mesh?.visible) for (let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix);
      const e=matrix.elements;
      if (Math.hypot(e[12]-sample.x,e[14]-sample.z)<.002)
        rendered.push([e[13],Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10])]);
    }
    const sections=placements.map(p=>({start:along(p.x,p.z)-1.5*p.sz,end:along(p.x,p.z)+1.5*p.sz,y:p.y}));
    return {bounds,rendered,sections,length:site.len,scale:sample.sz,
      fallback:q.sea.scene.getObjectByName('pier-decks')?.visible,
      neighbor:['pier_pile','pier_fender','mooring_bollard'].map(id=>[0,1,2].some(i=>{
        const m=q.sea.scene.getObjectByName(id+'-'+i) as THREE.InstancedMesh|undefined;
        return !!m?.visible && m.count>0;
      })),error:q.sea.renderer.getContext().getError()};
  });
}

/** 대이작 대합실과 차양은 독립 모델이지만 같은 바닥 원점·회전이어야 한다.
 * 이름만 검색하지 않고 실제 대이작 배치와 대응되는 장면 트리를 확인한다. */
async function shelter(page:Page,distance:number) {
  return page.evaluate(d => {
    const q=window.__iiv as unknown as Probe;
    const island=q.sea.scene.getObjectByName('daeijak-remaster')!;
    const groups=q.scenery.waiting_shelter.flatMap(p=>island.children
      .filter(g=>Math.hypot(g.position.x-p.x,g.position.y-p.y,g.position.z-p.z)<.001)
      .map(g=>({p,g})));
    const {p,g}=groups[0];
    q.sea.camera.position.set(p.x+d*Math.sin(p.yaw),p.y+4,p.z+d*Math.cos(p.yaw));
    q.sea.camera.lookAt(p.x,p.y+1.6,p.z); q.renderNow();
    const root=g.children[0];
    const fallback=root.children.find(o=>(o as THREE.Mesh).isMesh) as THREE.Mesh|undefined;
    const model=root.children.find(o=>!(o as THREE.Mesh).isMesh && o.getObjectByName('LOD0'));
    const describe=(o:THREE.Object3D|undefined)=>{
      if (!o || !(o as THREE.Mesh).isMesh) return null;
      const mesh=o as THREE.Mesh;
      mesh.geometry.computeBoundingBox();
      return {visible:mesh.visible,min:mesh.geometry.boundingBox!.min.toArray(),max:mesh.geometry.boundingBox!.max.toArray(),tris:(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3};
    };
    const levels=[0,1,2].map(i=>describe(model?.getObjectByName('LOD'+i)));
    const shelters=[0,1,2].map(i=>q.sea.scene.getObjectByName('waiting_shelter-'+i) as THREE.InstancedMesh|undefined);
    const matrix=q.sea.scene.matrix.clone();
    g.updateWorldMatrix(true,true);
    const expected=root.matrixWorld.elements;
    const actual:number[]=[];
    for(const mesh of shelters) if(mesh?.visible) for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix); const e=matrix.elements;
      if(Math.hypot(e[12]-p.x,e[13]-p.y,e[14]-p.z)<.002)
        actual.push(Math.max(...e.map((v,j)=>Math.abs(v-expected[j]))));
    }
    return {groups:groups.length, rootChildren:root.children.length,
      visible:g.visible,rootPosition:root.position.toArray(),
      bodyFallback:q.sea.scene.getObjectByName('shelters')?.visible,
      harborSolid:q.sea.scene.getObjectByName('harbor-solid')?.visible,
      bodyStats:shelters.map(describe),matrixError:actual,
      awningFallback:describe(fallback),levels,error:q.sea.renderer.getContext().getError()};
  },distance);
}

async function captureScene(page: Page) {
  const data=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.renderNow();
    return q.sea.renderer.domElement.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(data,'base64');
}

test('A001~A003 실제 모델의 잔교 모듈 이음, 대합실 원점, 지지대형 차양 LOD를 확인한다', async({page},info)=>{
  test.skip(info.project.name!=='desktop','공통 WebGL 렌더러는 컴퓨터에서 상세 검수');
  const {errors,loaded}=await open(page);
  for(const id of ['pier_deck','waiting_shelter','pier_pile','pier_fender','mooring_bollard']) expect(loaded).toContain(id);
  const a=await deck(page);
  expect(a.fallback).toBe(false);
  expect(a.neighbor).toEqual([true,true,true]);
  expect(a.rendered).toHaveLength(1);
  expect(a.rendered[0][0]).toBeCloseTo(5.10,3);
  expect(a.rendered[0][1]).toBeCloseTo(1,4);
  expect(a.rendered[0][2]).toBeCloseTo(1,4);
  expect(a.rendered[0][3]).toBeCloseTo(a.scale,4);
  for(const b of a.bounds){
    expect(b).not.toBeNull();
    for(const i of [0,2]){expect(b!.min[i]).toBeCloseTo(-1.5,2); expect(b!.max[i]).toBeCloseTo(1.5,2);}
    expect(Math.abs(b!.max[1])).toBeLessThanOrEqual(.01);
  }
  expect(a.sections[0].start).toBeCloseTo(0,5);
  expect(a.sections.at(-1)!.end).toBeCloseTo(a.length,5);
  for(let i=1;i<a.sections.length;i++) expect(a.sections[i].start).toBeCloseTo(a.sections[i-1].end,5);
  expect(a.error).toBe(0);
  await info.attach('a001-in-game',{body:await captureScene(page),contentType:'image/png'});

  // 대이작도 가까이에서만 차양 GLB가 비동기로 준비된다.
  await expect.poll(async()=> (await shelter(page,10)).rootChildren).toBe(2);
  const b=await shelter(page,10);
  expect(b.groups).toBe(1);expect(b.rootPosition).toEqual([0,0,0]);
  expect(b.matrixError).toHaveLength(1);expect(b.matrixError[0]).toBeLessThan(.002);
  expect(b.bodyFallback).toBe(false);expect(b.harborSolid).toBe(true);
  expect(b.bodyStats.map(m=>m?.tris)).toEqual([1216,388,74]);
  expect(b.awningFallback?.visible).toBe(false);
  expect(b.levels.map(m=>m?.tris)).toEqual([2888,144,64]);
  for(const l of b.levels){
    expect(l!.min[1]).toBeGreaterThan(1.7); // 바닥에 닿는 기둥이 없다.
    expect(l!.max[2]).toBeGreaterThan(2.7);
  }
  expect(b.levels.map(m=>m?.visible)).toEqual([true,false,false]);
  expect(b.error).toBe(0);
  await info.attach('a002-a003-in-game',{body:await captureScene(page),contentType:'image/png'});
  for(const [d,visible] of [[60,[false,true,false]],[150,[false,false,true]]] as const){
    const c=await shelter(page,d);
    expect(c.visible).toBe(true);expect(c.levels.map(m=>m?.visible)).toEqual(visible);
    expect(c.error).toBe(0);
  }
  expect(errors).toEqual([]);
});

test('A001~A003 파일의 로딩 실패 시 잔교·대합실·지지대형 차양 대체물이 남는다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','로딩 실패는 한 환경에서 검증');
  const failed:string[]=[];
  page.on('requestfailed',r=>{const m=/\/models\/(pier_deck|waiting_shelter|ijak_awning)\.glb$/.exec(r.url());if(m)failed.push(m[1]);});
  await page.route(/\/models\/(pier_deck|waiting_shelter|ijak_awning)\.glb$/,r=>r.abort());
  const {errors,loaded}=await open(page);
  expect(loaded).not.toContain('pier_deck');expect(loaded).not.toContain('waiting_shelter');
  expect(loaded).toContain('pier_pile');expect(loaded).toContain('pier_fender');
  const a=await deck(page);
  expect(a.fallback).toBe(true);expect(a.bounds).toEqual([null,null,null]);
  expect(a.neighbor.slice(0,2)).toEqual([true,true]);expect(a.error).toBe(0);
  await shelter(page,10);
  await expect.poll(()=>failed.slice().sort()).toEqual(['ijak_awning','pier_deck','waiting_shelter']);
  const b=await shelter(page,10);
  expect(b.bodyFallback).toBe(true);expect(b.harborSolid).toBe(true);
  expect(b.bodyStats).toEqual([null,null,null]);expect(b.rootChildren).toBe(1);
  expect(b.awningFallback?.visible).toBe(true);
  expect(b.awningFallback!.min[1]).toBeGreaterThan(1.7);
  expect(b.awningFallback!.max[2]).toBeGreaterThan(2.7);
  expect(b.levels).toEqual([null,null,null]);expect(b.error).toBe(0);
  expect(errors).toEqual([]);
});
