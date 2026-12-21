import {test,expect} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';
import type {SeaScene} from '../../src/render/sea-scene';
test('먹도 3D 풍경과 실제 보관한 개인 작품 읽기',async({page},info)=>{
 test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1','덕적군도 통합 설정 필요');
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&/shader|WebGLProgram/i.test(m.text()))errors.push(m.text());});
 await page.goto('/?terrain=deokjeok&deokjeok=0&entry=meok');
 await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
 await page.locator('#go').click();
 const state=await page.evaluate(async()=>{
   const p=window.__iiv as unknown as {journal:Journal;sea:SeaScene;pause():void;sync():void};
   p.pause();
   const current=await p.journal.loadArchipelago();
   const saved=await p.journal.saveArchipelago(current.memory,{id:'search-smoke',action:'addInk',ink:{kind:'ink',terrainRev:'dj-test-1',modelRef:'prototype-m2-s2-v1',frameRev:1,gameMinute:600,waterMm:200,direction:'join',ridge:Array.from({length:65},(_,i)=>i+1),baseline:0}});
   p.sync();
   return {saved:saved.ok,coast:p.sea.U.uMeokCoast.value,birds:!!p.sea.scene.getObjectByName('meok-seabirds')};
 });
 expect(state).toEqual({saved:true,coast:1,birds:true});
 await page.locator('#bSearch').click();
 await page.locator('#searchInput').fill('먹도 가까워진 두 산');
 const item=page.locator('.gs-result').filter({has:page.getByRole('button',{name:'작품 보기'})});
 await expect(item).toHaveCount(1);
 await item.getByRole('button',{name:'작품 보기'}).click();
 await expect(item.locator('.gs-personal-preview svg')).toBeVisible();
 expect(errors,info.project.name).toEqual([]);
});

test('육상 스위치를 끄면 기존 선상 통합판과 보호구역을 유지한다',async({page})=>{
 test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND!=='0','선상 전용 빌드에서 확인');
 await page.goto('/?terrain=deokjeok&deokjeok=0');
 await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
 const status=await page.evaluate(()=>{
   const p=window.__iiv as unknown as {archipelago:{entry:{activePierIds:string[]};land:{training:boolean;bridge:unknown};state:()=>{meok:boolean;shore:boolean;cabin:boolean}}};
   return {ids:p.archipelago.entry.activePierIds,training:p.archipelago.land.training,bridge:!!p.archipelago.land.bridge,state:p.archipelago.state()};
 });
 expect(status.ids).toEqual([]);
 expect(status.training).toBe(false);
 expect(status.bridge).toBe(false);
 expect(status.state).toMatchObject({meok:true,shore:true,cabin:true});
});
