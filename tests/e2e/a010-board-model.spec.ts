import { expect, test, type Page } from '@playwright/test';
import type { Mesh } from 'three';
import type { SeaScene } from '../../src/render/sea-scene';
import type { PlaySession } from '../../src/play/session';
import type { VillageController } from '../../src/village/board';
import type { Journal } from '../../src/journal/journal';

type Probe = {
  ready:boolean; sea:SeaScene; play:PlaySession; village:VillageController|null; journal:Journal;
  clock:{comp:number}; settings:{set:(values:Record<string,boolean>)=>void};
  pause:()=>void; stepSim:(n:number,dt:number)=>void; renderNow:()=>void; sync:()=>void;
};

async function start(page:Page, preview='loop1') {
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r=>r.abort());
  await page.goto('/?terrain=ijak&preview='+preview);
  await page.waitForFunction(() => (window.__iiv as unknown as Probe|undefined)?.ready===true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause(); q.clock.comp=0; q.settings.set({sound:false,calm:true,camFollow:false,bigText:true});
  });
  return errors;
}

async function near(page:Page, distance=1.8, walking=true, screenshot=false) {
  return page.evaluate(({distance,walking,screenshot})=>{
    const q=window.__iiv as unknown as Probe;
    const spot=q.village!.boards.daeijak;
    q.play.mode=walking?'walk':'boat';
    Object.assign(walking?q.play.pl:q.play.boat,{x:spot.x+Math.sin(spot.yaw)*distance,z:spot.z+Math.cos(spot.yaw)*distance});
    q.stepSim(3,.05); q.sync();
    const mesh=q.sea.scene.getObjectByName('board-daeijak') as Mesh|undefined;
    if(!mesh)throw Error('대이작 게시판이 없습니다.');
    mesh.geometry.computeBoundingBox();
    let frame='';
    if(screenshot){
      const camera=q.sea.camera;
      const origin=mesh.getWorldPosition(camera.position.clone());
      camera.clearViewOffset();
      const eye=mesh.localToWorld(origin.clone().set(.40,1.35,3.1));
      const target=mesh.localToWorld(origin.clone().set(0,.98,0));
      camera.position.copy(eye); camera.lookAt(target); q.renderNow();
      frame=q.sea.renderer.domElement.toDataURL('image/png').split(',')[1];
    }
    const others=['soijak','seungbong'].map(id=>q.sea.scene.getObjectByName('board-'+id)?.userData.modelDetail??null);
    return {detail:mesh.userData.modelDetail??null,visible:mesh.visible,at:mesh.position.toArray(),
      rotation:mesh.rotation.y,feet:mesh.geometry.boundingBox!.min.y,top:mesh.geometry.boundingBox!.max.y,
      triangles:(mesh.geometry.index?.count??mesh.geometry.getAttribute('position').count)/3,
      others,action:q.village?.action?.target??null,frame};
  },{distance,walking,screenshot});
}

test('A010 마당 게시판 GLB, 거리 전환과 기존 쪽지 열람', async ({page},info)=>{
  const errors=await start(page);
  await expect.poll(async()=>(await near(page)).detail).toBe(0);
  const state=await near(page,1.8,true,true);
  expect(state.visible).toBe(true); expect(state.action).toBe('daeijak');
  expect(state.at[0]).toBeCloseTo(-386); expect(state.at[2]).toBeCloseTo(-237.5);
  expect(state.rotation).toBeCloseTo(Math.atan2(-4,1.5));
  expect(state.feet).toBeCloseTo(-.25,3);expect(state.top).toBeLessThanOrEqual(1.903);
  expect(state.triangles).toBeLessThanOrEqual(1200);expect(state.others).toEqual([null,null]);
  await info.attach('A010-in-game',{body:Buffer.from(state.frame,'base64'),contentType:'image/png'});
  const open=page.locator('[data-action="board"]:visible');
  if(!(await open.count())) await page.locator('[data-action="more"]').click();
  await open.click(); await expect(page.locator('#villageBoard')).toBeVisible();
  await page.locator('#villageBoard [data-note="1"]').click();
  await expect(page.locator('#villageBoard [data-note="1"]')).toContainText('읽음');
  await page.locator('#villageBoardClose').click();
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).journal.villageMemory.read)).toContain(1);
  const mid=await near(page,40,false);
  expect(mid.visible).toBe(true);expect(mid.detail).toBe(1);
  expect(mid.triangles).toBeLessThanOrEqual(320);expect(mid.triangles).toBeLessThan(state.triangles);
  expect((await near(page,65,false)).visible).toBe(false);
  expect((await near(page,1.8)).detail).toBe(0);
  expect(errors).toEqual([]);
});

test('A010 수신 지연 이후 현재 거리의 GLB가 선택되고 실패 시 기본 모형 유지',async({page},info)=>{
  test.skip(info.project.name!=='desktop','데스크톱에서 수신 지연·실패를 확인');
  let release!:()=>void, requested=0;
  const gate=new Promise<void>(resolve=>{release=resolve});
  await page.route('**/models/village_board.glb',async route=>{requested++;await gate;await route.continue();});
  await start(page);
  expect((await near(page)).detail).toBeNull();
  await expect.poll(()=>requested).toBe(1);
  const moved=await near(page,40,false);
  expect(moved.visible).toBe(true);expect(moved.detail).toBeNull();
  release();
  await expect.poll(async()=>(await near(page,40,false)).detail).toBe(1);
  await page.unroute('**/models/village_board.glb');
  let failed=0;
  await page.route('**/models/village_board.glb',r=>{failed++;return r.abort();});
  await start(page);
  await near(page);
  await expect.poll(()=>failed).toBe(1);
  const fallback=await near(page);
  expect(fallback.visible).toBe(true);expect(fallback.detail).toBeNull();expect(fallback.action).toBe('daeijak');
  expect((await near(page)).detail).toBeNull();
  expect(failed).toBe(1);
});

test('A010 게시판 기능이 꺼져 있으면 게임이 GLB를 받지 않는다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','데스크톱에서 비활성 경로를 확인');
  let requests=0;
  await page.route('**/models/village_board.glb',r=>{requests++;return r.abort();});
  await start(page,'none');
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.play.mode='walk';Object.assign(q.play.pl,{x:-387.6854,z:-236.868});q.stepSim(3,.05);q.sync();
  });
  expect(await page.evaluate(()=>!!(window.__iiv as unknown as Probe).sea.scene.getObjectByName('board-daeijak'))).toBe(false);
  expect(requests).toBe(0);
});
