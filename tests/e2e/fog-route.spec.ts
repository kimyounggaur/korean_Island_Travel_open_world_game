import {expect,test} from '@playwright/test';
import type {SeawayRun} from '../../src/seaway/run';
import type {SeawayRecords} from '../../src/seaway/records';
import type {PlaySession} from '../../src/play/session';
import type {GameClock} from '../../src/play/clock';
import type {FogRoutePlan,FogRouteReading} from '../../src/fog/route';
import type {SeaFogSample} from '../../src/fog/weather';
import type {PierSite} from '../../src/world/pier-plan';

type Probe={ready:boolean;play:PlaySession;clock:GameClock;setT(t:number):void;sync():void;pause():void;miniRefresh():void;
  fog:{plan():FogRoutePlan|null;reading():FogRouteReading;sample():SeaFogSample;refresh():void};settings:{set(v:Record<string,boolean>):void;value:{seamarkEnabled:boolean;miniMap:boolean}};
  seaway:{run:SeawayRun;tick(dt:number):void;records:SeawayRecords};pierSites:PierSite[];nextExtreme(t:number,k:'high'):number|null};
test('DA-4/5 · 안개 뱃길 선택, 무음 방향 표시, 나침반 반환과 취소',async({page})=>{
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=fog');
  await page.waitForFunction(()=>!!(window.__iiv as unknown as Probe)?.ready);
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause();
    q.settings.set({sound:false,seamarkEnabled:false,miniMap:true,calm:true});
    q.clock.clockOffset=0;q.setT(12);q.clock.comp=0;
  });
  await page.locator('#stSeaway').click();
  await expect(page.locator('[data-course="fog"] .seaway-card-select')).toBeVisible();
  await page.locator('[data-course="fog"] .seaway-card-select').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe, p=q.play, at=q.fog.plan()!.buoy;
    p.mode='boat';p.mooring=null;
    Object.assign(p.boat,{x:at.x,z:at.z,v:0,grounded:false,anchored:false,push:null});
    p.refresh();q.fog.refresh();q.miniRefresh();
  });
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).fog.reading().visibility)).toBeCloseTo(120,0);
  await expect(page.locator('#fogHudStatus')).toContainText('게임 속 신호');
  await expect(page.locator('#fogSignals .fog-signal')).not.toHaveCount(0);
  await expect(page.locator('#miniMap[data-compass]')).toBeVisible();
  await page.locator('#bSettings').click();
  await expect(page.locator('#tgSeamark')).toBeDisabled();
  await page.locator('#tgFog').click();
  await expect(page.locator('#tgFog')).toHaveAttribute('aria-checked','false');
  await expect(page.locator('#tgSeamark')).toBeEnabled();
  await expect(page.locator('#tgSeamark')).toHaveAttribute('aria-checked','false');
  await page.locator('#settings [data-close]').click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.fog.refresh();q.miniRefresh();});
  await expect(page.locator('#fogHud')).toBeHidden();
  await expect(page.locator('#miniMap[data-compass]')).toHaveCount(0);
  expect(await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;return {course:q.seaway.run.course,stored:q.settings.value.seamarkEnabled,completed:q.seaway.records.ids.has('fog')};})).toEqual({course:null,stored:false,completed:false});
});

test('DA-4/5 · 부표 관측 후 입항 기록 한 줄, 재접속에 보존',async({page},info)=>{
  test.skip(info.project.name!=='desktop','기록 저장 경로는 세 화면에서 동일');
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=fog');
  await page.waitForFunction(()=>!!(window.__iiv as unknown as Probe)?.ready);
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.pause();q.settings.set({sound:false,miniMap:true});q.clock.comp=0;q.clock.clockOffset=0;q.setT(12);});
  await page.locator('#stSeaway').click();
  await page.locator('[data-course="fog"] .seaway-card-select').click();
  const observed=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,p=q.play,at=q.fog.plan()!.buoy;
    p.mode='boat';p.mooring=null;Object.assign(p.boat,{x:at.x,z:at.z,v:0,grounded:false,anchored:false,push:null});
    p.refresh();q.sync();for(let i=0;i<10;i++)q.seaway.tick(.05);
    return [...q.seaway.run.visited];
  });
  expect(observed).toEqual(['buoy']);
  const returned=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,p=q.play,site=q.pierSites.find(s=>s.id==='ijak-pier')!,b=site.berths.find(b=>b.enabled)!;
    const high=q.nextExtreme(q.clock.t,'high');
    if(high===null)throw Error('missing high tide');
    q.setT(high);
    p.mode='walk';p.mooring={berth:b,landedAt:q.clock.t,lastSafePose:b.boat};
    Object.assign(p.pl,{x:site.root.x,z:site.root.z});p.refresh();q.sync();q.seaway.tick(.1);
    return {visited:[...q.seaway.run.visited],done:[...q.seaway.records.ids],compass:q.fog.reading().compass};
  });
  expect(returned.visited).toEqual(['buoy','ijak-pier']);
  expect(returned.done).toContain('fog');expect(returned.compass).toBe(false);
  await page.reload();await page.waitForFunction(()=>!!(window.__iiv as unknown as Probe)?.ready);
  await page.locator('#go').click();
  await page.locator('#bJournal').click();
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).seaway.records.ids.has('fog'))).toBe(true);
  await expect(page.locator('[data-seaway-done="fog"]')).toBeVisible();
  await expect(page.locator('[data-seaway-done="fog"]')).toContainText('안개 속에서 부표와 등대의 게임 신호를 읽고 포구로 돌아왔어요.');
  await page.locator('#j-tab-boat').click();
  await expect(page.locator('#j-panel-boat')).toContainText('안개 읽기');
});
