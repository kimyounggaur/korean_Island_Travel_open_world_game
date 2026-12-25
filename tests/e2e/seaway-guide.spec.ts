import { expect, test, type Page } from '@playwright/test';
import type { SeawayRun } from '../../src/seaway/run';
import type { Course, StopId } from '../../src/seaway/courses';
import type { PlaySession } from '../../src/play/session';
import type { GameClock } from '../../src/play/clock';
import type { MapSheet } from '../../src/ui/map-sheet';
import type { PierSite } from '../../src/world/pier-plan';
import type { SettingsStore } from '../../src/settings/settings';

type Probe={
  ready:boolean;pause():void;sync():void;miniRefresh():void;stepSim(n:number,dt:number):void;setT(t:number):void;
  nextExtreme(t:number,type:'low'|'high'):number|null;
  seaway:{run:SeawayRun;courses():Course[];tick(dt:number):void};
  play:PlaySession;clock:GameClock;mapSheet:MapSheet;settings:SettingsStore;pierSites:PierSite[];
};
async function openPick(page:Page){
  await page.locator('#bJournal').click();
  await page.locator('#jSeaway').click();
  await expect(page.locator('#seawayPick')).toHaveClass(/\bopen\b/);
}
async function progress(page:Page){
  return page.evaluate(()=>{
    const s=(window.__iiv as unknown as Probe).seaway.run;
    return {next:s.next?.id??null,visited:[...s.visited],status:s.status,borrow:s.borrowCompass};
  });
}
/** Put a boat or a walking person at the game's verified stop, then use the actual reach tick. */
async function moveTo(page:Page,id:StopId){
  await page.evaluate(stop=>{
    const q=window.__iiv as unknown as Probe;const p=q.play;
    const s=q.seaway.run.course!.stops.find(item=>item.id===stop)!;
    if(s.kind==='activity')throw Error('Expected a spatial stop');
    const pose={x:s.x,z:s.z,h:0};
    p.boat.v=0;p.boat.push=null;
    if(s.kind==='boat'){
      p.mode='boat';p.boat.x=s.x;p.boat.z=s.z;p.mooring=null;
    }else{
      p.mode='walk';p.pl.x=s.x;p.pl.z=s.z;
      const pierId=s.pierId ?? (stop==='plaza'?'ijak-pier':null);
      const berth=q.pierSites.find(pier=>pier.id===pierId)?.berths.find(b=>b.enabled);
      p.mooring=berth?{berth,landedAt:q.clock.t,lastSafePose:pose}:null;
    }
    p.refresh();q.sync();q.seaway.tick(.45);
  },id);
}
test('뱃길 띠, 해도 고르기, 순서 건너뛰기, 나침반 빌려 쓰기, 다시 하기',async({page},info)=>{
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=seaway');
  await page.waitForFunction(()=>!!(window.__iiv as unknown as Probe)?.ready);
  await page.evaluate(()=>(window.__iiv as unknown as Probe).pause());
  await page.locator('#stSeaway').click();
  await page.locator('#seawayPick').getByRole('button',{name:'풀등 뱃길',exact:true}).click();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;q.clock.comp=0;q.stepSim(4,.05);q.sync();
  });
  const strip=page.locator(info.project.name==='phone-landscape'?'#seawayLandscape':'#seawayStrip');
  await expect(strip).toBeVisible();
  await expect(strip).toContainText('다음 · 풀등');
  if(info.project.name==='phone-landscape')await expect(page.locator('#seawayStrip')).toBeHidden();
  await openPick(page);
  await page.locator('#seawayPick').getByRole('button',{name:'해도에서 보기'}).click();
  await expect(page.locator('#seaMap')).toHaveClass(/\bopen\b/);
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).mapSheet.selected?.kind)).toBe('bar');
  await page.locator('#seaMap [data-close]').click();

  // Later stops count, but the earliest unvisited stop is still the next one.
  await moveTo(page,'buoy');
  expect((await progress(page)).visited).toContain('buoy');
  expect((await progress(page)).next).toBe('bar');
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.setT(q.nextExtreme(q.clock.t,'low')!);
  });
  await moveTo(page,'bar');
  expect((await progress(page)).visited).toContain('bar');
  expect((await progress(page)).next).toBe('ijak-pier');

  await openPick(page);
  await page.locator('#seawayPick').getByRole('button',{name:'옛 뱃사람 뱃길',exact:true}).click();
  await expect(page.locator('#seawaySwitch')).toContainText('바꿀까요');
  await page.getByRole('button',{name:'그대로 가기',exact:true}).click();
  expect((await progress(page)).next).toBe('ijak-pier');
  await page.locator('#seawayPick').getByRole('button',{name:'옛 뱃사람 뱃길',exact:true}).click();
  await page.getByRole('button',{name:'바꾸기',exact:true}).click();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;q.setT(q.nextExtreme(q.clock.t,'high')!);
  });
  await moveTo(page,'plaza');
  expect(await progress(page)).toMatchObject({borrow:true,next:'soijak-pier'});
  await page.locator('#bSettings').click();
  await expect(page.locator('#tgSeamark')).toHaveAttribute('aria-checked','true');
  await expect(page.locator('#tgSeamark')).toBeDisabled();
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).settings.value.seamarkEnabled)).toBe(false);
  await page.locator('#settings [data-close]').click();
  const compass=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;q.play.mode='boat';q.play.mooring=null;q.sync();q.stepSim(3,.05);q.sync();
    // Animation is paused and this fixture directly changes travel mode, so
    // it must reproduce the actual boarding path's map/settings refresh.
    q.settings.set({calm:!q.settings.value.calm});q.miniRefresh();
    return {mode:q.play.mode,borrow:q.seaway.run.borrowCompass,
      compass:document.getElementById('miniMap')!.hasAttribute('data-compass')};
  });
  expect(compass).toEqual({mode:'boat',borrow:true,compass:true});
  await expect(page.locator('#miniMap[data-compass]')).toBeVisible();
  for(const [big,lever] of [[false,false],[true,false],[false,true],[true,true]]){
    await page.locator('#bSettings').click();
    for(const [id,enabled] of [['tgBig',big],['tgLever',lever]] as const){
      const b=page.locator('#'+id);
      if(await b.getAttribute('aria-checked')!==String(enabled))await b.click();
    }
    await page.locator('#settings [data-close]').click();
    await expect.poll(()=>page.evaluate(()=>{
      const s=document.getElementById(innerHeight<=480?'seawayLandscape':'seawayStrip')!;
      const a=s.getBoundingClientRect();
      if(!a.width||!a.height)return [];
      return ['#miniMap','#tools','#viewb','#shot','#act','#helm','#stick'].filter(sel=>{
        const e=document.querySelector<HTMLElement>(sel)!;const b=e.getBoundingClientRect();const style=getComputedStyle(e);
        return b.width&&b.height&&style.visibility!=='hidden'&&style.display!=='none'&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
      });
    })).toEqual([]);
  }
  await page.locator('#bSettings').click();
  await page.locator('#restart').click();
  expect(await progress(page)).toMatchObject({visited:[],borrow:false,next:'ijak-pier'});
  await page.locator('#bSettings').click();
  await expect(page.locator('#tgSeamark')).not.toBeDisabled();
  await expect(page.locator('#tgSeamark')).toHaveAttribute('aria-checked','false');
  await page.locator('#settings [data-close]').click();
  await openPick(page);
  await page.locator('#seawayPick').getByRole('button',{name:'그만두기'}).click();
  expect((await progress(page)).status).toBe('idle');
  await expect(strip).toBeHidden();
});
