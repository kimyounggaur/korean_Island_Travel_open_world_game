import { expect, test, type Page } from '@playwright/test';
import type { MungapMemory } from '../../src/mungap/memory';

const action=(page:Page,id:string)=>page.locator(`#mungapPanel [data-mg-action="${id}"]`);
async function startWorkshop(page:Page):Promise<void>{
  await page.route('**/mungap-workshop-probe',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Workshop test</title>'}));
  await page.goto('/mungap-workshop-probe');
  await page.evaluate(async()=>{
    const journal='/src/journal/store.ts',ui='/src/ui/mungap-panel.ts';
    const {openJournalStore}=await import(journal) as typeof import('../../src/journal/store');
    const {MungapPanel}=await import(ui) as typeof import('../../src/ui/mungap-panel');
    const store=await openJournalStore();
    const panel=new MungapPanel({read:()=>store.loadMungap(),apply:(m,op)=>store.saveMungap(m,op),onClose:()=>{},persistent:store.kind==='idb',walkableVillage:true});
    await panel.open(undefined,'workshop','inventory');
  });
  await expect(action(page,'new-pot')).toBeVisible();
}
async function memory(page:Page):Promise<MungapMemory>{
  return page.evaluate(async()=>{
    const path='/src/journal/store.ts';const {openJournalStore}=await import(path) as typeof import('../../src/journal/store');
    return (await (await openJournalStore()).loadMungap()).memory;
  });
}
async function make(page:Page,form:string):Promise<void>{
  await action(page,'new-pot').click();
  await expect(page.locator('#mungapPanel [data-mg-action^="craft-"][aria-pressed]')).toHaveCount(10);
  await action(page,'craft-'+form).click();
  for(let i=0;i<6;i++)await action(page,'craft-next').click();
  await action(page,'kiln-skip').click();
  await action(page,'craft-save').click();
  await expect(action(page,'inventory-select')).toBeVisible();
}
test('문갑도 공방에서 꽃병과 화분을 만들고 꽃 선택 및 카페 선물 보관',async({page})=>{
  await startWorkshop(page);
  // A device with WebGL should reuse its canvas across pot/village views;
  // the accessible illustration remains supported when WebGL is unavailable.
  const canvas=await page.locator('#mungapPanel .mg-preview canvas').elementHandle({timeout:1000}).catch(()=>null);
  await make(page,'vase');
  await expect.poll(async()=> (await memory(page)).pots[0]?.design.form).toBe('vase');
  await make(page,'round');
  await expect.poll(async()=> (await memory(page)).pots.length).toBe(2);
  await action(page,'choose-flower').click();
  await action(page,'all-flowers').click();
  await expect(page.locator('#mungapPanel [data-mg-action^="flower-"]')).toHaveCount(12);
  await action(page,'flower-cosmos').click();
  await action(page,'seedling').click();
  await action(page,'plant-selected').click();
  await action(page,'water-plant').click();
  await expect.poll(async()=> (await memory(page)).plants[0]?.watered).toBe(true);
  expect((await memory(page)).plants[0]?.species).toBe('cosmos');
  await action(page,'back').click();await action(page,'village').click();
  if(canvas&&await page.locator('#mungapPanel .mg-preview canvas').count())
    expect(await canvas.evaluate(el=>el===document.querySelector('#mungapPanel .mg-preview canvas'))).toBe(true);
  for(const slot of ['fork','bench','cafe','seat','light','birdhouse'])await expect(action(page,'slot-'+slot)).toBeVisible();
  await action(page,'slot-cafe').click();await action(page,'choose-slot').click();await action(page,'send').click();
  await expect.poll(async()=> (await memory(page)).gifts[0]?.slot).toBe('cafe');
  const saved=await memory(page);
  expect(saved.pots).toHaveLength(2);expect(saved.gifts[0]?.state).toBe('sent');
  const snapshot=saved.gifts[0]?.snapshot;
  expect(snapshot?.design).toEqual(saved.pots[0]?.design);
});
