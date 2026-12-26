import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { PierSite } from '../../src/world/pier-plan';

type Probe={
  ready:boolean;
  pause():void;
  seungbong:unknown;
  pierSites:PierSite[];
};
async function open(page:Page,query:string){
  await page.goto('/?'+query);
  await page.waitForFunction(()=>!!(window.__iiv as unknown as Probe)?.ready);
  await page.evaluate(()=>{(window.__iiv as unknown as Probe).pause();});
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

test('X02 승봉도 개발 보기와 운영 기능 스위치, 기존 항구·검색·전용 요청 보호',async({page})=>{
  const modelRequests:string[]=[];
  const errors:string[]=[];
  page.on('request',r=>{
    const path=new URL(r.url()).pathname;
    if(/\/models\/seungbong\/|\/rollbook\/seungbong-/.test(path))modelRequests.push(path);
  });
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='warning'&&/승봉도.*보류/.test(m.text()))errors.push(m.text());});
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  // Explicit rollback must work regardless of environment default.
  const offQueries=process.env.VITE_SEUNGBONG_REMASTER==='1'?['seungbong=0']:['terrain=ijak','seungbong=0'];
  for(const query of offQueries){
    await open(page,query);
    const state=await page.evaluate(()=>{
      const q=window.__iiv as unknown as Probe;
      return {active:!!q.seungbong,piers:q.pierSites.filter(s=>s.id==='seungbong-pier'&&s.berths.some(b=>b.enabled)).length};
    });
    expect(state).toEqual({active:false,piers:1});
    await expect(page.locator('#seungbong-context,#seungbong-panel,#seungbong-cabin-open,#seungbong-trail-guide')).toHaveCount(0);
    await page.locator('#bRollbook').click();
    await expect(page.getByRole('button',{name:/승봉도 · 파도가 쉬는 한 박/})).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.locator('#bSearch').click();
    await page.locator('#searchInput').fill('승봉도');
    await expect(page.locator('#searchResults button[data-kind="pier"][data-id="seungbong-pier"]')).toBeVisible();
    await expect(page.locator('#searchResults button[data-kind="rollbook"][data-id^="seungbong-"]')).toHaveCount(0);
    await page.locator('#searchClose').click();
    expect(modelRequests).toEqual([]);
  }
  // Explicit preview is available only in this DEV server. An independently
  // disabled harbor remains unavailable even when the master preview is set.
  await open(page,'seungbong=1');
  const harbor=process.env.VITE_SEUNGBONG_HARBOR!=='0';
  expect(await page.evaluate(()=>!!(window.__iiv as unknown as Probe).seungbong),errors.join(' | ')).toBe(harbor);
  await expect(page.locator('#seungbong-context')).toHaveCount(harbor?1:0);
  await page.locator('#bRollbook').click();
  await expect(page.getByRole('button',{name:/승봉도 · 파도가 쉬는 한 박/})).toHaveCount(harbor?1:0);
  expect(errors).toEqual([]);
});
