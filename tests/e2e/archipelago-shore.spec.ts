import {expect,test,type Page,type Locator} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';
import type {PlaySession} from '../../src/play/session';
interface Probe{
  ready:boolean;clock:{t:number;comp:number};play:PlaySession;journal:Journal;
  pause():void;setT(t:number):void;stepSim(n:number,dt:number,keys?:string[]):void;sync():void;renderNow():void;
  sea:{camera:{position:{x:number;y:number;z:number};fov:number;view:{enabled:boolean;fullWidth:number;fullHeight:number}|null}};
  settings:{set(p:Record<string,boolean>):void};level(t:number):number;
}
const panel=(page:Page)=>page.locator('#arch-shore-panel');
const action=(page:Page,label:string)=>panel(page).getByRole('button',{name:label,exact:true});
async function hit(page:Page,loc:Locator,mobile:boolean){
  await expect(loc).toBeEnabled();await expect(loc).toBeVisible();
  await loc.evaluate(e=>e.scrollIntoView({block:'nearest',inline:'nearest'}));
  const box=await loc.boundingBox();
  expect(box).not.toBeNull();
  const {x,y}= {x:box!.x+box!.width/2,y:box!.y+box!.height/2};
  expect(await loc.evaluate((el,p)=>{const top=document.elementFromPoint(p.x,p.y);return top===el||el.contains(top);},{x,y})).toBe(true);
  if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
}
async function enter(page:Page){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?terrain=deokjeok&deokjeok=0');
  await page.waitForFunction(()=>!!window.__iiv?.ready);
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;q.pause();q.settings.set({sound:false,calm:true,camFollow:false});q.clock.comp=0;
  });
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}
async function atY(page:Page,t:number){
  // Development-only fixture for safe starting pose and tide. All stop gates,
  // record actions, physically rendered controls, and IndexedDB writes are real.
  await page.evaluate(t=>{
    const q=window.__iiv as unknown as Probe;
    q.setT(t);Object.assign(q.play.boat,{x:460,z:180,h:0,v:0,grounded:false,anchored:false,push:null});q.play.refresh();
    q.stepSim(22,.05);q.sync();
  },t);
}
const read=(page:Page)=>page.evaluate(async()=> (window.__iiv as unknown as Probe).journal.loadArchipelago());
const pose=(page:Page)=>page.evaluate(()=>{const q=window.__iiv as unknown as Probe;return {t:q.clock.t,x:q.play.boat.x,z:q.play.boat.z,lv:q.play.lv};});
test('Q41–43 소야도 선상 물결 보관과 비교, 조종 잠금, 육상 기록 분리, 새로고침 유지',async({page,isMobile},info)=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1','통합 기능을 명시적으로 켠 시험 빌드에서 실행');
  test.setTimeout(300_000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await enter(page);
  await atY(page,0);
  await hit(page,page.locator('#arch-shore-observe'),isMobile);
  await expect(panel(page)).toBeVisible();
  await expect(action(page,'이 선 남기기')).toBeEnabled();
  const before=await pose(page);
  const aperture=panel(page).locator('.arch-shore-live');
  await expect(aperture).toBeVisible();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(2,.05);q.renderNow();});
  await expect(page.locator('#hud')).not.toBeVisible();
  await aperture.screenshot({path:info.outputPath('base-observation.png')});
  await hit(page,action(page,'4배'),isMobile);
  if(isMobile){const viewport=page.viewportSize();if(viewport)await page.setViewportSize({width:viewport.height,height:viewport.width});}
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.clock.comp=60;q.stepSim(20,.05,['ArrowUp']);});
  expect(await pose(page)).toEqual(before);
  const camera=await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;
    return {position:q.sea.camera.position,fov:q.sea.camera.fov,view:q.sea.camera.view};});
  expect(camera.position).toMatchObject({x:460,y:8,z:180});
  expect(camera.fov).toBeCloseTo(9.84,1);expect(camera.view?.enabled).toBe(true);
  expect(camera.view?.fullWidth).toBe(await aperture.evaluate(el=>el.clientWidth));
  expect(camera.view?.fullHeight).toBe(await aperture.evaluate(el=>el.clientHeight));
  await page.evaluate(()=> (window.__iiv as unknown as Probe).renderNow());
  await aperture.screenshot({path:info.outputPath('fixed-observation.png')});
  await hit(page,action(page,'이 선 남기기'),isMobile);
  await expect.poll(async()=> (await read(page)).memory.shores.length).toBe(1);
  await expect(panel(page).getByText('물결선이 남았어요.')).toBeVisible();
  const saved=(await read(page)).memory.shores[0];
  expect(saved.site).toBe('soya-west-boat');expect(saved.waterlineY).toHaveLength(33);
  await hit(page,action(page,'닫기'),isMobile);
  await expect(panel(page)).not.toBeVisible();
  await expect(page.locator('#hud')).toBeVisible();
  expect(await page.evaluate(()=> (window.__iiv as unknown as Probe).sea.camera.view?.enabled)).toBe(false);
  await page.evaluate(()=>{(window.__iiv as unknown as Probe).clock.comp=0;});
  await atY(page,6.2);
  await hit(page,page.locator('#arch-shore-observe'),isMobile);
  await hit(page,action(page,'이전 그림과 비교'),isMobile);
  await expect(panel(page).getByText(/수위 차 .* 공통 열/)).toBeVisible();
  await hit(page,action(page,'관측으로 돌아가기'),isMobile);
  await hit(page,action(page,'이 선 남기기'),isMobile);
  await expect.poll(async()=> (await read(page)).memory.shores.length).toBe(2);
  await expect(panel(page).getByText('물결선이 남았어요.')).toBeVisible();
  await hit(page,action(page,'닫기'),isMobile);
  // Reopen from the same origin/IDB after releasing the old software 3D context.
  const context=page.context();await page.close();const reopened=await context.newPage();
  reopened.on('pageerror',e=>errors.push(e.message));
  await reopened.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await reopened.goto('/?terrain=deokjeok&deokjeok=0');
  await reopened.waitForFunction(()=>!!window.__iiv?.ready);
  await reopened.evaluate(()=> (window.__iiv as unknown as Probe).pause());
  const after=await read(reopened);expect(after.memory.shores).toHaveLength(2);
  expect(after.memory.shores[0]).toEqual(saved);expect(after.owners.soya.pages).toEqual([]);
  expect(errors).toEqual([]);
});
