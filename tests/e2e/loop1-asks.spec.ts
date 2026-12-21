import { expect,test } from '@playwright/test';
import { seatWalk } from '../../src/ijak/spots';
import type { IjakLayout } from '../../src/ijak/layout';
import type { PlaySession } from '../../src/play/session';
import type { PierSite, XZ } from '../../src/world/pier-plan';
import type { Journal } from '../../src/journal/journal';
import type { VillageAsks } from '../../src/village/asks';
import type { IjakScene } from '../../src/render/ijak-scene';
import type { GameClock } from '../../src/play/clock';
interface Probe {
  play:PlaySession;clock:GameClock;pierSites:PierSite[];journal:Journal;
  ijak:{layout:IjakLayout};asks:VillageAsks;
  settings:{set(v:{sound?:boolean;calm?:boolean;camFollow?:boolean}):void};
  setT(t:number):void;sync():void;pause():void;stepSim(n:number,dt:number):void;renderNow():void;
}

test('H01·H06: 실제 주민 근접에서 부탁을 수락, 기존 응답 알림, 장식은 아직 없음',async({page})=>{
  test.setTimeout(300_000);
  // Keep the loaded development build stable even if another local test touches sources.
  await page.routeWebSocket(/ws:\/\/127\.0\.0\.1:5199/,ws=>ws.close());
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?terrain=ijak&preview=asks');
  await page.waitForFunction(()=>{if(!window.__iiv?.ready)return false;(window.__iiv as unknown as Probe).pause();return true;},null,{timeout:60_000});
  await page.locator('#go').click();
  const {site,layout}=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.settings.set({sound:false,calm:true,camFollow:false});
    q.clock.comp=0;q.setT(1.13);
    const site=q.pierSites.find(s=>s.id==='ijak-pier')!;
    const berth=site.berths.find(b=>b.enabled&&b.side===-1)!;
    Object.assign(q.play.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});q.play.refresh();q.sync();
    return {site,layout:q.ijak.layout};
  });
  const berth=site.berths.find(b=>b.enabled&&b.side===-1)!;
  await page.locator('#act').click();
  const pose=await page.evaluate(async({plaza,route})=>{
    const q=window.__iiv as unknown as Probe;
    function walk(points:XZ[]){
      for(const goal of points){
        for(let i=0;i<1600;i++){
          const p=q.play,dx=goal.x-p.pl.x,dz=goal.z-p.pl.z,meters=Math.hypot(dx,dz);
          if(meters<.05)break;
          p.pl.yaw=Math.atan2(dx,dz);p.update(Math.min(.05,meters/2.8),{x:0,y:1},0);
        }
        if(Math.hypot(goal.x-q.play.pl.x,goal.z-q.play.pl.z)>.12)throw Error('route blocked');
      }
    }
    q.stepSim(8,.05);if(q.play.mode!=='walk')throw Error('land failed');
    walk(plaza);walk(route);q.stepSim(100,.05);q.renderNow();
    const scene=(q.asks as unknown as {d:{scene:IjakScene}}).d.scene;
    const h=scene.visibleResidents().haneul;
    if(!h?.visible)throw Error('haneul not visible '+JSON.stringify({hour:q.clock.hourOfDay(),at:q.play.at,zones:q.ijak.layout.zones,route,others:scene.visibleResidents()}));
    walk([h]);q.stepSim(3,.05);q.renderNow();q.stepSim(3,.05);q.sync();
    await q.journal.answerQuiz({ok:false,pick:'한 번'});
    return {h,shift:Math.hypot(q.play.pl.x-h.x,q.play.pl.z-h.z),actions:q.asks.actions()};
  },{plaza:seatWalk(layout,site,'plaza',berth)!,route:layout.routes.filter(r=>['plaza','village'].includes(r.from)&&['village','forest'].includes(r.to)).flatMap(r=>r.points)});
  expect(pose.shift).toBeLessThan(3);
  expect(pose.actions.some(a=>a.id==='ask-haneul')).toBe(true);
  const action=page.locator('[data-action="ask-haneul"]');
  if(!await action.isVisible())await page.locator('[data-action="more"]').click();
  await action.click();
  const panel=page.locator('#village-ask-panel');
  await expect(panel).toBeVisible();await expect(panel).toContainText('하늘');
  await panel.getByRole('button',{name:'해 볼게요'}).click();
  await panel.getByRole('button',{name:'결과 알리기'}).click();
  await expect(panel).toContainText('저도 헷갈렸어요');
  const result=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    const scene=(q.asks as unknown as {d:{scene:IjakScene}}).d.scene;
    return {record:q.journal.villageMemory.asks.haneul,picture:scene.group.getObjectByName('village-change-haneul')?.visible};
  });
  expect(result.record).toMatchObject({state:'told',returnPhase:'waiting'});expect(result.picture).toBe(false);
  await page.keyboard.press('Escape');await expect(panel).toBeHidden();
  await page.keyboard.press('j');await expect(page.locator('#journal')).toHaveClass(/open/);
  await expect(page.locator('#journal')).toContainText('한자리의 두 물때');
});
