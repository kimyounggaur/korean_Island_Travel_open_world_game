import { expect, test } from '@playwright/test';
import type { Journal } from '../../src/journal/journal';
import type { GameClock } from '../../src/play/clock';
import type { PlaySession } from '../../src/play/session';
import type { SailingFeatures } from '../../src/play/sailing-features';
import type { PierSite } from '../../src/world/pier-plan';
import type { SettingsStore } from '../../src/settings/settings';

interface Probe {
  sailing:SailingFeatures;
  settings:SettingsStore;
  nextExtreme(t:number,k:'low'|'high'):number;
  obsSpots:{id:string;x:number;z:number}[];
  play:PlaySession;
  journal:Journal;
  pierSites:PierSite[];
  clock:GameClock;
  setT(t:number):void;
  sync():void;
  pause():void;
  miniRefresh():void;
  stepSim(n:number,dt:number):void;
}

test('K-8 · 제공 조합별 두 스위치, 위치 비교, 줄 길이와 내 배 기록',async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const bits=['VITE_SEAMARK','VITE_SEAMANSHIP','VITE_HAND_MOORING'].map(k=>process.env[k]==='1');
  const [map,craft,hands]=bits;
  const seen:string[]=[];
  page.on('request',r=>seen.push(r.url()));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__iiv?.ready);
  const flags=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause();
    q.settings.set({sound:false,calm:true,miniMap:false});
    return q.sailing;
  });
  expect(flags).toMatchObject({seamarkAvailable:map,craftAvailable:craft,mooringAvailable:hands});
  expect(seen.some(u=>u.includes('/mooring-panel.ts'))).toBe(false);
  if(!craft) expect(seen.some(u=>u.includes('/seamanship-journal.ts'))).toBe(false);
  await page.locator('#go').click();
  await page.locator('#bSettings').click();
  for(const [sel,provided] of [['#tgSeamark',map],['#tgMooring',hands]] as const) {
    const sw=page.locator(sel);
    await expect(sw).toHaveAttribute('aria-checked','false');
    await expect(sw).toBeVisible({visible:provided});
    if(provided) await sw.click();
  }
  await page.locator('#settings [data-close]').click();
  await expect(page.locator('#miniMap')).toBeVisible({visible:map});
  if(map){
    await page.locator('#bMap').click();
    await page.locator('#mapGuessStart').click();
    await page.keyboard.press('Enter');
    await page.locator('#mapGuessCompare').click();
    await expect(page.locator('#mapGuessMessage')).not.toBeEmpty();
    await page.locator('#mapTabAll').click();
    await expect(page.locator('#incPlayer')).toBeHidden();
    await page.locator('#mapTabSea').click();
    await page.locator('#seaMap [data-close]').click();
  }
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    const b=q.pierSites.find(s=>s.id==='soijak-pier')!.berths.find(b=>b.enabled)!;
    q.clock.comp=60;
    q.setT(18+35/60-q.clock.clockOffset);
    Object.assign(q.play.boat,b.boat,{v:0,grounded:false,anchored:false,push:null});
    q.play.refresh(); q.sync();
  });
  await page.locator('#act').click();
  const dialog=page.locator('#mooringPanel');
  if(hands){
    await expect(dialog).toHaveAttribute('data-step','hook');
    if(info.project.name==='phone') {
      await page.setViewportSize({width:320,height:568});
      await page.evaluate(()=>{document.documentElement.dataset.big='1';});
      await expect(dialog.locator('.mh-close')).toBeInViewport();
      await expect(dialog.locator('.mh-main')).toBeInViewport();
    }
    await dialog.getByRole('button',{name:'걸기',exact:true}).click();
    await dialog.getByRole('button',{name:'감기',exact:true}).click();
    const progress=await dialog.locator('.mh-hint').innerText();
    if(info.project.name==='phone') {
      await page.setViewportSize({width:667,height:375});
      await expect(dialog.locator('.mh-hint')).toHaveText(progress);
    }
    for(const name of ['감기','다음 손','다음 손','다음 손','넉넉히'])
      await dialog.getByRole('button',{name,exact:true}).click();
  }
  await expect(dialog).toHaveCount(0);
  const state=await page.evaluate(async()=>{
    const q=window.__iiv as unknown as Probe;
    q.stepSim(9,.04); q.sync(); q.miniRefresh();
    await q.journal.flushForTravel();
    return {deeds:q.journal.seamanship.deeds,mode:q.play.mode,lock:q.play.uiLock};
  });
  expect(state).toMatchObject({mode:'walk',lock:false});
  expect(state.deeds.includes('dock.first')).toBe(craft);
  expect(state.deeds.includes('nav.guess')).toBe(map && craft);
  expect(state.deeds.includes('rope.ebb')).toBe(hands && craft);
  await expect(page.locator('#miniMap')).toBeHidden();
  await page.locator('#bJournal').click();
  if(craft) {
    await page.locator('#jBoatJump:visible, #j-tab-boat:visible').first().click();
    await expect(page.locator('#jBoat')).toBeVisible();
    await expect(page.locator('[data-j-skill]')).toHaveCount(1+Number(hands)+Number(map));
    await expect(page.locator('[data-j-skill=tide]')).toHaveCount(0);
  }else await expect(page.locator('#jBoat, #jBoatJump, #j-tab-boat')).toHaveCount(0);
  await page.locator('#journal [data-close]').first().click();
  if(map && craft && hands && info.project.name==='desktop') {
    // Repeat actual boarding and unboarding after the first lazy import. Never reset locks here.
    expect(await page.evaluate(async()=>{
      const q=window.__iiv as unknown as Probe;
      const click=(s:string)=>document.querySelector<HTMLButtonElement>(s)!.click();
      const advance=()=>{q.stepSim(9,.05);q.sync();};
      q.clock.comp=0;
      for(let i=0;i<20;i++){
        click('#act'); advance();
        if(String(q.play.mode)!=='boat') return 'board '+i;
        click('#bMap'); click('#seaMap [data-close]');
        click('#bJournal');click('#journal [data-close]');
        click('#act');
        await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
        click('#mooringPanel .mh-skip'); advance();
        if(q.play.uiLock || q.play.mode!=='walk' || document.querySelector('.sheet.open,#mooringPanel')) return 'land '+i;
      }
      await q.journal.flushForTravel();
      const ids=q.journal.seamanship.deeds;
      return ids.length===new Set(ids).size?'ok':'duplicate';
    })).toBe('ok');
  }
  if(map && craft && hands && info.project.name==='desktop') {
    const newer=await page.context().newPage();
    await newer.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
    await page.close();
    await newer.goto('/',{waitUntil:'domcontentloaded'});
    await newer.waitForFunction(()=>window.__iiv?.ready);
    expect(await newer.evaluate(()=>{
      const q=window.__iiv as unknown as Probe;
      return [q.settings.value.seamarkEnabled,q.settings.value.mooringEnabled,
        q.journal.seamanship.deeds.includes('rope.ebb')];
    })).toEqual([true,true,true]);
    await newer.close();
  }
  expect(errors).toEqual([]);
});

test('F03 · 실제 접안 및 같은 부표의 두 장만으로 물때 읽기 한 줄을 연다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','저장 단위와 사진 짝을 확인한다.');
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=craft',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__iiv?.ready);
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause(); q.settings.set({calm:true,sound:false});
  });
  await page.locator('#go').click();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    const b=q.pierSites.find(s=>s.id==='ijak-pier')!.berths[0];
    q.clock.comp=0; q.setT(17.5-q.clock.clockOffset);
    Object.assign(q.play.boat,b.boat,{v:0,grounded:false,anchored:false,push:null});
    q.play.refresh(); q.sync();
    for (const mode of ['walk','boat']) {
      document.getElementById('act')!.click(); q.stepSim(10,.05); q.sync();
      if(q.play.mode!==mode) throw Error(mode);
    }
  });
  for(const k of ['low','high'] as const){
    await page.evaluate(kind=>{
      const q=window.__iiv as unknown as Probe;
      const sp=q.obsSpots.find(s=>s.id==='buoy-keunpulan')!;
      q.setT(q.nextExtreme(q.clock.t,kind));
      Object.assign(q.play.boat,{x:sp.x,z:sp.z,v:0,push:null});
      q.play.refresh(); q.sync();
    },k);
    await page.locator('#shot').click();
    await page.locator('#snap').click();
    await expect(page.locator('#finder')).not.toHaveClass(/on/);
    await expect.poll(()=>page.evaluate(()=>{
      const q=window.__iiv as unknown as Probe;
      return q.journal.seamanship.deeds.includes('tide.pair');
    })).toBe(k==='high');
  }
  await expect(page.locator('#journal')).toHaveClass(/open/);
  await expect(page.locator('#quiz')).toBeVisible();
  await expect(page.locator('#jBody .pair .slot img')).toHaveCount(2);
  await page.locator('#jBoatJump:visible, #j-tab-boat:visible').first().click();
  await expect(page.locator('[data-j-skill=dock], [data-j-skill=tide]')).toHaveCount(2);
  await expect(page.locator('[data-j-skill=nav], [data-j-skill=rope]')).toHaveCount(0);
});
