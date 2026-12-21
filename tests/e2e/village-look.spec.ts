import {test,expect} from '@playwright/test';
import type {PlaySession} from '../../src/play/session';
import type {Journal} from '../../src/journal/journal';
import type {Support} from '../../src/world/pier-surface';
import type {LookTarget} from '../../src/village/look';
type Probe={ready:boolean;play:PlaySession;lookTargets:LookTarget[];journal:Journal;
 clock:{comp:number};setT(t:number):void;settings:{set(v:Record<string,boolean>):void};
 pause():void;stepSim(n:number,dt:number):void;sync():void;renderNow():void};
test('실제 12곳의 살펴보기, 분리된 두 사다리, 수첩의 독립 증거',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=village-all');
  await page.waitForFunction(()=>{if(!window.__iiv?.ready)return false;(window.__iiv as unknown as Probe).pause();return true;});
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.clock.comp=0;q.setT(6);q.settings.set({sound:false,calm:true,camFollow:false});});
  const ids=await page.evaluate(()=>(window.__iiv as unknown as Probe).lookTargets.map(t=>t.key));
  expect(new Set(ids.map(s=>s.split(':')[0])).size).toBe(12);
  const button=page.locator('#look-scan');
  for(const id of ids){
    await page.evaluate(key=>{
      const q=window.__iiv as unknown as Probe;
      const target=q.lookTargets.find(t=>t.key===key)!;
      q.play.mode='walk';q.play.pl.x=target.at.x;q.play.pl.z=target.at.z;
      (q.play as unknown as {support:Support|null}).support=target.deck?{kind:'deck',pierId:target.pierId!,y:target.at.y}:null;
      q.stepSim(3,.05);q.sync();
    },id);
    await expect(button).toBeVisible();
    if(await button.getAttribute('aria-pressed')==='true')await button.click();
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed','true');
    await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(14,.05);});
    await expect.poll(()=>page.evaluate(key=>!!(window.__iiv as unknown as Probe).journal.villageMemory.looked[key]?.any,id)).toBe(true);
    await expect(page.locator('#village-look-line')).toBeVisible();
    if(id==='k03')await page.evaluate(()=>(window.__iiv as unknown as Probe).renderNow());
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed','false');
  }
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(12,.05);});
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.villageMemory.book.b05?.seen)).toBe('music');
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.villageMemory.book.b05?.sure)).toBe('look:k03');
  expect(errors).toEqual([]);
});
