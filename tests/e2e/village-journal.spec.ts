import {test,expect} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';

type Probe={ready:boolean;pause():void;journal:Journal;clock:{comp:number}};
test('주민 부탁과 수첩 검색 → 해당 기록과 탭 → 검색어·목록·초점 복원 및 하늘의 물음',async({page})=>{
  test.setTimeout(120_000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=village-all');
  await page.waitForFunction(()=>{const q=window.__iiv as unknown as Probe;if(!q?.ready)return false;q.pause();return true;});
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  const input=page.locator('#searchInput');
  await page.locator('#bSearch').click();
  await input.fill('하늘');
  await expect(page.locator('#searchResults [data-id^="village-task-"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.evaluate(async()=>{
    const q=window.__iiv as unknown as Probe;q.clock.comp=0;
    const j=q.journal;
    await j.updateVillage({type:'acceptAsk',id:'haneul'});
    await j.updateVillage({type:'addEvidence',id:'b01',kind:'heard',source:'note:2'});
    const c=document.createElement('canvas');
    const blob=await new Promise<Blob>(resolve=>c.toBlob(b=>resolve(b!)));
    for(const slot of ['low','high'] as const)await j.addPhoto({slot,vp:'buoy-keunpulan',blob,clock:'12:00',level:slot==='low'?-1.2:2,t:slot==='low'?6:12});
  });
  await page.locator('#bSearch').click();
  for(const [query,id,tab] of [['하늘','village-task-haneul','people'],['풀등','village-book-b01','notebook']]){
    await input.fill(query);
    const result=page.locator('#searchResults [data-id="'+id+'"]');
    await result.scrollIntoViewIfNeeded();
    const scroll=await page.locator('#globalSearch .gs-main').evaluate(el=>el.scrollTop);
    await result.click();
    await expect(page.locator('#journal [data-j-tab="'+tab+'"]')).toHaveAttribute('aria-selected','true');
    await expect(page.locator('#journal [data-record-id="'+id+'"]')).toBeFocused();
    await page.locator('#journal [data-close]').click();
    await expect(input).toHaveValue(query);
    await expect(result).toBeFocused();
    expect(await page.locator('#globalSearch .gs-main').evaluate(el=>el.scrollTop)).toBeCloseTo(scroll,0);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#bSearch')).toBeFocused();
  await page.keyboard.press('j');
  const strip=await page.locator('#journal .journal-tabs').evaluate(el=>({width:el.clientWidth,content:el.scrollWidth}));
  expect(strip.content).toBeLessThanOrEqual(strip.width+1);
  const tabs=page.locator('#journal .journal-tabs button');
  const boxes=await tabs.evaluateAll(buttons=>buttons.map(button=>{
    const rect=button.getBoundingClientRect();
    return {width:rect.width,height:rect.height,clipped:button.scrollWidth>button.clientWidth+1};
  }));
  expect(boxes.every(box=>box.width>=44 && box.height>=44 && !box.clipped)).toBe(true);
  await page.locator('[data-j-tab="photos"]').click();
  const wrong=page.locator('#quiz [data-ok="0"]').first();
  await wrong.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#qFb')).toContainText('하늘에게 알려 줄 수 있어요.');
  await expect(page.locator('#qFb')).toBeFocused();
  await expect(page.locator('[data-j-tab="photos"]')).toHaveAttribute('aria-selected','true');
  await page.locator('#journal [data-close]').click();
  await expect(page.locator('#globalSearch')).toBeHidden();
  expect(errors).toEqual([]);
});
