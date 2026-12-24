import { expect, test, type Page } from '@playwright/test';
import type { SeawayRun } from '../../src/seaway/run';
import type { Course } from '../../src/seaway/courses';

type Probe={ready:boolean;pause():void;seaway:{run:SeawayRun;courses():Course[];flags:{pick:boolean;guide:boolean;close:boolean}}};
async function ready(page:Page,url:string){
  await page.goto(url);
  await page.waitForFunction(()=>!!(window.__iiv as unknown as Probe)?.ready);
  await page.evaluate(()=>(window.__iiv as unknown as Probe).pause());
}

test('뱃길 고르기: 끈 화면 유지, 같은 링크 이동, 선택과 닫기',async({page},info)=>{
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await ready(page,'/');
  await expect(page.locator('#stSeaway')).toBeHidden();
  await expect(page.locator('#stMungap')).toBeVisible();
  await expect(page.locator('#seawayStrip')).toBeHidden();
  const before=await page.locator('#start a[href]').evaluateAll(els=>els.filter(e=>!(e as HTMLElement).hidden).map(e=>e.getAttribute('href')).sort());
  await ready(page,'/?preview=seaway-pick');
  await expect(page.locator('#stSeaway')).toBeVisible();
  await expect(page.locator('#go')).toBeVisible();
  await expect(page.locator('#start .dj-journey-links')).toHaveCount(0);
  const after=await page.locator('#seawayLinks a[href]').evaluateAll(els=>els.map(e=>e.getAttribute('href')).sort());
  expect(after).toEqual(before);
  if(info.project.name==='phone-landscape'){
    expect(await page.locator('#start').evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
  }
  await page.locator('#stSeaway').click();
  const sheet=page.locator('#seawayPick');
  await expect(sheet).toHaveClass(/\bopen\b/);
  await expect(sheet.getByText('주제가 있는 짧은 항해예요.',{exact:false})).toBeVisible();
  await expect(sheet.locator('[data-course="bar"]')).toBeVisible();
  await expect(sheet.locator('[data-course="bar"] .seaway-card-today')).toContainText('풀등');
  if(before.some(href=>href?.includes('entry=meok'))){
    await expect(sheet.locator('[data-course="ink"] a')).toHaveAttribute('href',before.find(href=>href?.includes('entry=meok'))!);
    expect(after.filter(href=>href?.includes('entry=meok'))).toHaveLength(1);
  }
  await page.keyboard.press('Escape');
  await expect(sheet).not.toHaveClass(/\bopen\b/);
  await expect(page.locator('#stSeaway')).toBeFocused();
  await page.locator('#stSeaway').click();
  await sheet.getByRole('button',{name:'풀등 뱃길',exact:true}).click();
  await expect(page.locator('#start')).toBeHidden();
  await expect(page.locator('#seawayStrip')).toBeHidden();
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).seaway.run.course?.id)).toBe('bar');
  await page.locator('#bJournal').click();
  await expect(page.locator('#jSeaway')).toBeVisible();
  await page.locator('#jSeaway').click();
  await expect(sheet.locator('[data-course="bar"]')).toContainText('가는 중');
  await sheet.getByRole('button',{name:'그만두기'}).click();
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).seaway.run.status)).toBe('idle');
});
