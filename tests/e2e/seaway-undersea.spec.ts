import { expect, test } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { GameClock } from '../../src/play/clock';
import type { SeawayRun } from '../../src/seaway/run';
import type { Course } from '../../src/seaway/courses';

type Game = {
  ready:boolean; pause():void; sync():void; setT(t:number):void;
  level(t:number):number; heightAt(x:number,z:number):number;
  play:PlaySession; clock:GameClock;
  seaway:{run:SeawayRun;courses():Course[];tick(dt:number):void};
};

test('뱃길과 물 밑 보기를 함께 켜면 보는 중에는 닿음이 잠시 멈춘다',async({page})=>{
  test.skip(process.env.VITE_UNDERSEA_LOOK!=='1' || process.env.VITE_UNDERSEA_DEPTH!=='1', '두 기능을 함께 켜는 통합 시험');
  await page.route(/fonts\.(googleapis|gstatic)\.com/,route=>route.abort());
  await page.goto('/?preview=seaway-all');
  await page.waitForFunction(()=>!!(window.__iiv as unknown as Game)?.ready);
  await page.locator('#stSeaway').click();
  await page.getByRole('button',{name:'풀등 뱃길',exact:true}).click();
  await page.evaluate(()=>{
    const g=window.__iiv as unknown as Game;
    g.clock.comp=0;
    let t=g.clock.t;
    for(let i=0;i<48*60;i++){
      const hour=((t+g.clock.clockOffset)%24+24)%24;
      const depth=g.level(t)-g.heightAt(-425,378);
      if(hour>8&&hour<16&&depth>=2&&depth<=7)break;
      t+=1/60;
    }
    g.setT(t);
    Object.assign(g.play.boat,{x:-425,z:378,h:0,v:0,grounded:false});
    g.play.resetForm();g.play.refresh();g.sync();
  });
  await page.locator('#underseaAction').click();
  await page.locator('#underseaPanel [data-undersea-action="look"]').click();
  await expect(page.locator('#underseaLook')).toBeVisible();
  const during=await page.evaluate(()=>{
    const g=window.__iiv as unknown as Game;
    const buoy=g.seaway.run.course!.stops.find(s=>s.id==='buoy')!;
    if(buoy.kind==='activity')throw Error('Expected a spatial stop');
    Object.assign(g.play.boat,{x:buoy.x,z:buoy.z,v:0,push:null});
    g.play.refresh();g.sync();g.seaway.tick(.45);
    return [...g.seaway.run.visited];
  });
  expect(during).not.toContain('buoy');
  await page.locator('#underseaAction').click();
  await expect(page.locator('#underseaLook')).toBeHidden();
  const after=await page.evaluate(()=>{
    const g=window.__iiv as unknown as Game;
    g.seaway.tick(.45);
    return [...g.seaway.run.visited];
  });
  expect(after).toContain('buoy');
});
