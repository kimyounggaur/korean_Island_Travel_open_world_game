import { expect, test, type Page } from '@playwright/test';
import { LABEL_IDS } from './gimpo-published';

type Probe = { ready:boolean; clock:{t:number}; play:{boat:{x:number;z:number};mode:string}; journal:{count():number}; stamps:{all():unknown[]}; incheon:{neighborActive:boolean} };
const snapshot = (page:Page) => page.evaluate(() => {
  const p = (window as unknown as {__iiv:Probe}).__iiv;
  return { t:p.clock.t, x:p.play.boat.x, z:p.play.boat.z, mode:p.play.mode, photos:p.journal.count(), stamps:p.stamps.all() };
});
async function selectGimpo(page:Page) {
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as {__iiv?:Probe}).__iiv?.ready === true);
  await page.locator('#go').click();
  await page.locator('#bMap').click();
  await page.locator('#mapTabAll').click();
  const panel=page.locator('#incListPanel');
  if (!(await panel.evaluate(el=>(el as HTMLDetailsElement).open))) await panel.locator('summary').click();
  await page.locator('#neighborJump').click();
  await expect(page.locator('#incInfo #neighborGroup')).toBeVisible();
}
const dialog = (page:Page) => page.locator('#gimpoTraining');
const action = (page:Page) => dialog(page).locator('[data-training-action]');
async function choose(page:Page,id:string) {
  await page.locator(`#incInfo #neighborGroup button[data-neighbor="${id}"]`).click();
  await expect(page.locator('#incInfo .neighbor-card')).toHaveAttribute('data-neighbor-id',id);
}
async function distance(page:Page) {
  return Number((await dialog(page).locator('.gt-metrics').textContent())?.match(/(\d+)m/)?.[1]??-1);
}

test('Gimpo game-only training: entry guards, 3D boat/dock/walk/return and original game state', async ({page},info) => {
  test.setTimeout(180_000);
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  await selectGimpo(page);
  await expect(page.locator('#incListT')).toHaveText('섬 목록 197곳');
  // 해도의 김포 이름표는 승인 장부에서 위치를 승인한 섬 것뿐이다(가상 연습은 해도에 점을 더하지 않는다).
  await expect(page.locator('#neighborLabels button')).toHaveCount(LABEL_IDS.length);
  for(const id of ['gp-yudo','gp-dokdo']) {
    await choose(page,id);
    await expect(page.locator('#incInfo .neighbor-training')).toHaveCount(0);
    await page.locator('#incSelectionClose').click();
  }
  // Both fantasy routes can be entered. Neither writes any actual chart or journal data.
  const before=await snapshot(page);
  for(const id of ['gp-buraedo','gp-baengmado']) {
    await choose(page,id);
    const start=page.locator('#incInfo .neighbor-training');
    await start.click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toHaveAttribute('data-training-id',id);
    await expect(dialog(page)).toHaveAttribute('data-mode','boat');
    await expect(dialog(page).locator('[data-training-viewport] canvas')).toBeVisible();
    await expect(dialog(page)).toContainText('게임용 가상 지형');
    await expect(action(page)).toHaveAttribute('data-ready','false');
    await action(page).click();
    await expect(dialog(page)).toHaveAttribute('data-mode','boat');
    if (id==='gp-buraedo') {
      // Drive straight from the marked practice spawn position. Release at ~7 game metres and brake.
      const initial=await distance(page);
      expect(initial).toBeGreaterThan(25);
      if (info.project.name==='desktop') {
        await page.keyboard.down('ArrowUp');
        try { await page.waitForFunction(()=>Number(document.querySelector('#gimpoTraining .gt-metrics')?.textContent?.match(/(\d+)m/)?.[1]??999)<=7,{},{timeout:50_000}); }
        finally { await page.keyboard.up('ArrowUp'); }
        await page.keyboard.down('KeyX');
        try { await expect.poll(()=>action(page).getAttribute('data-ready'),{timeout:20_000}).toBe('true'); }
        finally { await page.keyboard.up('KeyX'); }
      } else {
        // Pointer-held controls on mobile; movement is tested without a keyboard.
        const forward=dialog(page).locator('[data-training-control="forward"]');
        const box=await forward.boundingBox();
        if (!box) throw Error('missing touch control');
        await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
        await page.mouse.down();
        try { await expect.poll(()=>distance(page),{timeout:50_000}).toBeLessThan(initial-3); }
        finally { await page.mouse.up(); }
      }
      if(info.project.name==='desktop') {
        await action(page).click();
        await expect(dialog(page)).toHaveAttribute('data-mode','moored');
        await action(page).click();
        await expect(dialog(page)).toHaveAttribute('data-mode','walk');
        // Walk away, prove that reboarding requires returning to the gangway.
        await page.keyboard.down('ArrowUp');
        try { await expect.poll(()=>distance(page),{timeout:20_000}).toBeGreaterThanOrEqual(5); }
        finally { await page.keyboard.up('ArrowUp'); }
        await expect(action(page)).toHaveAttribute('data-ready','false');
        await page.keyboard.down('ArrowDown');
        try { await expect.poll(()=>action(page).getAttribute('data-ready'),{timeout:20_000}).toBe('true'); }
        finally { await page.keyboard.up('ArrowDown'); }
        await action(page).click();
        await expect(dialog(page)).toHaveAttribute('data-mode','moored');
        await dialog(page).locator('[data-training-depart]').click();
        await expect(dialog(page)).toHaveAttribute('data-mode','boat');
      }
    }
    await expect.poll(()=>snapshot(page)).toEqual(before);
    // Alternate normal UI close and Escape. Only the parent observation card remains.
    if(id==='gp-buraedo') await page.keyboard.press('Escape');
    else await dialog(page).locator('[data-training-close]').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(start).toBeFocused();
    await expect(page.locator('#incInfo .neighbor-card')).toBeVisible();
    expect(await snapshot(page)).toEqual(before);
    await page.locator('#incSelectionClose').click();
  }
  expect(await snapshot(page)).toEqual(before);
  expect(errors).toEqual([]);
});
