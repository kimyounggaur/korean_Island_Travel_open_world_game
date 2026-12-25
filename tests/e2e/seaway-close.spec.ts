import { expect, test, type Page } from '@playwright/test';
import type { Course, StopId } from '../../src/seaway/courses';
import type { SeawayRun } from '../../src/seaway/run';
import type { SeawayRecords } from '../../src/seaway/records';
import type { PlaySession } from '../../src/play/session';
import type { PierSite } from '../../src/world/pier-plan';
import type { GameClock } from '../../src/play/clock';
import type { Journal } from '../../src/journal/journal';
import type { SettingsStore } from '../../src/settings/settings';
import type { SeawayPhoto } from '../../src/seaway/ui';

interface Probe {
  ready: boolean;
  pause(): void;
  sync(): void;
  setT(t:number): void;
  nextExtreme(t:number,k:'low'):number|null;
  clock:GameClock;
  play:PlaySession;
  pierSites:PierSite[];
  journal:Journal;
  settings:SettingsStore;
  seaway: {
    courses():Course[];
    run:SeawayRun;
    records:SeawayRecords;
    tick(dt:number):void;
    photos():SeawayPhoto[];
  };
}

async function openBar(page:Page) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=seaway-all');
  await page.waitForFunction(()=>window.__iiv?.ready === true);
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause(); q.settings.set({sound:false,calm:true,mooringEnabled:false});
  });
  await page.locator('#stSeaway').click();
  await page.getByRole('button',{name:'풀등 뱃길',exact:true}).click();
  await expect(page.locator('#start')).toBeHidden();
  expect(await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.clock.comp=0;
    return q.seaway.run.course?.stops.map(s=>s.id);
  })).toEqual(['bar','buoy','ijak-pier','plaza']);
}

/** The test uses existing game coordinates, water model and mooring plan to
 * reproduce arrival poses; the production voyage tracker and photo flow do
 * every actual reach and capture, no fake completion or saved photo. */
async function reach(page:Page,id:StopId) {
  return page.evaluate(id=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    const stop=q.seaway.run.course!.stops.find(s=>s.id===id)!;
    if(stop.kind==='activity')throw Error('Expected a spatial stop');
    if(id==='bar'){
      const low=q.nextExtreme(q.clock.t,'low'); if(low===null)throw Error('missing low tide');
      q.setT(low);
    }
    p.mooring=null;
    p.mode=stop.kind==='boat'?'boat':'walk';
    Object.assign(p.boat,{v:0,push:null});
    Object.assign(p.mode==='boat'?p.boat:p.pl,{x:stop.x,z:stop.z});
    if(stop.kind==='berth'){
      const berth=q.pierSites.find(s=>s.id===stop.pierId)!.berths.find(b=>b.enabled)!;
      p.mooring={berth,landedAt:q.clock.t,lastSafePose:{...berth.boat}};
    }
    p.refresh();q.sync();q.seaway.tick(.41);
    return {visited:[...q.seaway.run.visited], photos:q.seaway.photos().map(x=>x.id), count:q.journal.count()};
  },id);
}

test('뱃길 완료: 석 장을 임시로 담고 고른 사진만 남기며 앨범이 차면 기존 사진을 지우지 않는다',async({page})=>{
  await openBar(page);
  for(const id of ['bar','buoy','ijak-pier','plaza'] as const) {
    const state=await reach(page,id);
    expect(state.visited).toContain(id);
    expect(state.count).toBe(0);
  }
  expect(await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return {status:q.seaway.run.status, photos:q.seaway.photos().map(p=>p.id), record:JSON.parse(localStorage.getItem('iiv:seaway-done:v1')??'null')};
  })).toEqual({status:'complete',photos:['bar','buoy','plaza'],record:['bar']});

  // Safe dry ground must remain continuously available before the sheet opens.
  await expect(page.locator('#seawayEnd')).not.toHaveClass(/\bopen\b/);
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.seaway.tick(.8);});
  await expect(page.locator('#seawayEnd')).toHaveClass(/\bopen\b/);
  await expect(page.locator('#seawayEndHead')).toHaveText('풀등 뱃길을 다녀왔어요');
  await expect(page.locator('#seawayEnd [data-photo]')).toHaveCount(3);
  const oldIds=await page.evaluate(async()=>{
    const q=window.__iiv as unknown as Probe;
    for(let i=0;i<58;i++){
      const r=await q.journal.addPhoto({vp:'',slot:'free',blob:new Blob(['old'],{type:'image/jpeg'}),clock:'07:00',level:0,t:1});
      if(r.status!=='added')throw Error('fixture photo write failed');
    }
    return q.journal.photos.map(p=>p.id);
  });
  await page.locator('#seawayEnd [data-photo="bar"]').click();
  await page.locator('#seawayEnd [data-photo="buoy"]').click();
  await page.getByRole('button',{name:'고른 사진 남기기 (2장)',exact:true}).click();
  await expect(page.locator('#seawayEnd .seaway-end-notice')).toHaveText('사진 2장을 앨범에 넣었어요.');
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).journal.count())).toBe(60);
  await expect(page.locator('#seawayEnd [data-photo]')).toHaveCount(1);
  await page.locator('#seawayEnd [data-photo="plaza"]').click();
  await page.getByRole('button',{name:'고른 사진 남기기 (1장)',exact:true}).click();
  await expect(page.locator('#seawayEnd .seaway-end-notice')).toContainText('앨범에 자리가 모자라요');
  await expect(page.locator('#photoFull')).not.toHaveClass(/\bon\b/);
  const stored=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return {ids:q.journal.photos.map(p=>p.id),remaining:q.seaway.photos().map(p=>p.id)};
  });
  expect(stored.ids).toHaveLength(60);
  expect(stored.ids).toEqual(expect.arrayContaining(oldIds));
  expect(stored.remaining).toEqual(['plaza']);

  await page.getByRole('button',{name:'마치기',exact:true}).click();
  await expect(page.locator('#seawayEnd')).not.toHaveClass(/\bopen\b/);
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).seaway.run.status)).toBe('idle');
  await page.locator('#bJournal').click();
  const found=page.locator('#j-tab-found');
  if(await found.count())await found.click();
  await expect(page.locator('[data-seaway-done="bar"]')).toBeVisible();
  await expect(page.locator('[data-seaway-done="bar"]')).toContainText('풀등 뱃길');
  await expect(page.locator('#jSeaway')).toBeVisible();

  await page.locator('#jClear').click();await page.locator('#jClear').click();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('iiv:seaway-done:v1')??'null'))).toEqual([]);
  await expect(page.locator('[data-seaway-done="bar"]')).toHaveCount(0);
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).journal.count())).toBe(0);
});
