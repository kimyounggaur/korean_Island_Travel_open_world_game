import { test, expect } from '@playwright/test';

test('U01 · 후보가 여섯인 행동 줄에서도 앉기와 쉬기가 유지되고 더 보기만 먼저 닫힌다',async({page})=>{
  await page.route('**/action-fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1"><body></body></html>'}));
  await page.goto('/action-fixture');
  await page.evaluate(async()=>{
    const path='/src/ui/ijak-panel.ts';
    const {IjakPanel}=await import(path);
    const body=document.body;
    const panel=new IjakPanel({
      onOpenChange:(opened:boolean)=>body.dataset.open=String(opened),
      onAction:(id:string)=>body.dataset.chosen=id,
    });
    panel.setActions(['board','stand','rest','exhibit','replay','talk'].map((id,i)=>({
      id,label:['게시판 보기','일어나기','쉬어 가기','전시 보기','다시 듣기','이야기하기'][i],target:id,
    })));
    document.addEventListener('keydown',e=>{if(e.key==='Escape') body.dataset.escape='true';});
  });
  const buttons=page.locator('#ijak-context button');
  await expect(buttons).toHaveCount(4);
  const more=page.locator('[data-action="more"]');
  await expect(buttons.nth(1)).toHaveAttribute('data-action','stand');
  await expect(buttons.nth(2)).toHaveAttribute('data-action','rest');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('#ijak-more button')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(page.locator('body')).not.toHaveAttribute('data-escape','true');
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).toHaveAttribute('data-escape','true');
  for(const id of ['exhibit','replay','talk']){
    await more.click();
    const item=page.locator('#ijak-more [data-action="'+id+'"]');
    await item.click();
    await expect(page.locator('body')).toHaveAttribute('data-chosen',id);
    await expect(more).toHaveAttribute('aria-expanded','false');
  }
});
