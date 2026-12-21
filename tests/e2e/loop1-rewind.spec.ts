import { expect, test, type Page } from '@playwright/test';
import { seatWalk } from '../../src/ijak/spots';
import type { IjakLayout } from '../../src/ijak/layout';
import type { LoopSpots } from '../../src/ijak/spots';
import type { PlaySession } from '../../src/play/session';
import type { GameClock } from '../../src/play/clock';
import type { PierSite, XZ } from '../../src/world/pier-plan';
import type { RewindController } from '../../src/ijak/rewind-controller';
import type { SeaScene } from '../../src/render/sea-scene';
interface Probe {
  play:PlaySession; clock:GameClock; pierSites:PierSite[];
  ijak:{layout:IjakLayout;spots:LoopSpots;state():{seat:string|null}};
  rewind:RewindController;
  sea:SeaScene;
  stamps:{has(id:string):boolean};
  settings:{set(v:{sound?:boolean;calm?:boolean;camFollow?:boolean;bigText?:boolean}):void};
  setT(t:number):void; sync():void; pause():void; stepSim(frames:number,dt:number):void;
}
const action=(page:Page,id:string)=>page.locator(`#ijak-context [data-action="${id}"]`);
async function step(page:Page,n=1) {
  return page.evaluate(n=>{
    const q=window.__iiv as unknown as Probe;q.stepSim(n,.05);q.sync();
    const p=q.play,c=q.sea.camera;
    return {t:q.clock.t,x:p.pl.x,z:p.pl.z,bx:p.boat.x,bz:p.boat.z,h:p.boat.h,lv:p.lv,
      water:q.sea.U.uWater.value,wet:q.sea.U.uWet.value,seen:q.rewind.view?.ago??null,
      mode:p.mode,seat:q.ijak.state().seat,found:q.stamps.has('bar-found'),fov:c.fov,cam:c.position.toArray()};
  },n);
}
async function walk(page:Page,points:XZ[]){
  await page.evaluate(points=>{
    const q=window.__iiv as unknown as Probe;
    for(const goal of points){
      for(let i=0;i<1200;i++){
        const p=q.play,dx=goal.x-p.pl.x,dz=goal.z-p.pl.z,meters=Math.hypot(dx,dz);
        if(meters<.05)break;
        p.pl.yaw=Math.atan2(dx,dz);
        p.update(Math.min(.05,meters/2.8),{x:0,y:1},0);
      }
      if(Math.hypot(goal.x-q.play.pl.x,goal.z-q.play.pl.z)>.12)throw Error('route blocked');
    }
    q.stepSim(2,.05);q.sync();
  },points);
}

test('W02–W10: two seats, rewind lock, current scene restore and rest interoperation',async({page})=>{
  test.setTimeout(300_000);
  page.on('pageerror',e=>console.error('rewind pageerror:',e.message));
  page.on('console',m=>{if(m.type()==='error')console.error('rewind console:',m.text());});
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?terrain=ijak&preview=rest-rewind');
  await page.waitForFunction(()=>{
    if(!window.__iiv?.ready)return false;
    (window.__iiv as unknown as Probe).pause();return true;
  },null,{timeout:90_000,polling:100});
  await page.locator('#go').click();
  await expect(action(page,'rewind')).toBeHidden();
  const {site,layout}=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.settings.set({sound:false,calm:false,camFollow:false,bigText:true});
    q.clock.comp=0;q.setT(1.13);
    const site=q.pierSites.find(s=>s.id==='ijak-pier')!;
    const berth=site.berths.find(b=>b.enabled&&b.side===-1)!;
    Object.assign(q.play.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});q.play.refresh();q.sync();
    return {site,layout:q.ijak.layout};
  });
  const berth=site.berths.find(b=>b.enabled&&b.side===-1)!;
  const plaza=seatWalk(layout,site,'plaza',berth)!;
  const beach=seatWalk(layout,site,'largeBeach',berth)!.slice(plaza.length-1);
  await page.locator('#act').click();
  expect((await step(page,8)).mode).toBe('walk');
  await walk(page,plaza);
  await expect(action(page,'rewind')).toBeHidden();
  await action(page,'sit').click();
  const before=await step(page);
  await action(page,'rewind').click();
  await expect(page.locator('#rewind-panel')).toBeVisible();
  const track=await page.locator('#rewind-track').boundingBox();
  expect(track).not.toBeNull();
  await page.mouse.click(track!.x+track!.width/2,track!.y+track!.height/2);
  expect(Math.abs((await step(page)).seen!-390)).toBeLessThanOrEqual(5);
  await page.keyboard.press('Home');
  const past=await step(page,10);
  expect(past.seen).toBe(780);
  expect(past.t).toBe(before.t);expect(past.lv).toBe(before.lv);
  expect(past.x).toBe(before.x);expect(past.z).toBe(before.z);
  expect(past.bx).toBe(before.bx);expect(past.bz).toBe(before.bz);expect(past.h).toBe(before.h);
  expect(past.found).toBe(before.found);
  await page.keyboard.press('End');
  const present=await step(page);
  expect(present.seen).toBe(0);
  expect(present.water).toBeCloseTo(before.lv,7);
  await page.keyboard.press('Home');await step(page);
  await page.locator('#rewind-close').click();
  for(let i=0;i<30;i++){if((await step(page)).seen===null)break;}
  const exit=await step(page,0);
  await expect(page.locator('#rewind-panel')).toBeHidden();
  expect(exit.t).toBe(before.t);expect(exit.lv).toBe(before.lv);expect(exit.water).toBeCloseTo(before.lv,7);
  expect(exit.cam).toEqual(before.cam);expect(exit.fov).toBe(before.fov);
  await action(page,'rest').click();
  await expect(page.locator('#rest-dialog')).toBeVisible();
  await expect(page.locator('#rewind-panel')).toBeHidden();
  await page.keyboard.press('Escape');
  await action(page,'stand').click();
  await walk(page,beach);
  await action(page,'sit').click();
  expect((await step(page)).seat).toBe('largeBeach');
  await action(page,'rewind').click();
  await page.keyboard.press('Home');await step(page);
  await page.keyboard.press('j');
  await expect(page.locator('#rewind-panel')).toBeHidden();
  await expect(page.locator('#journal')).toHaveClass(/open/);
});
