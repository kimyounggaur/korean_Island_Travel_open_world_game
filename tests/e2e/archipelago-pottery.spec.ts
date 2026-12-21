import {expect,test,type Page} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';
import type {PlaySession} from '../../src/play/session';
import type {SeaScene} from '../../src/render/sea-scene';

interface Probe {
  ready:boolean;clock:{comp:number};play:PlaySession;journal:Journal;sea:SeaScene;
  pause():void;stepSim(n:number,dt:number,keys?:string[]):void;sync():void;
}
const button=(page:Page,id:string)=>page.locator(`#mungapPanel [data-mg-action="${id}"]`);
const read=(page:Page)=>page.evaluate(async()=> (window.__iiv as unknown as Probe).journal.loadArchipelago());
async function load(page:Page){
  await page.goto('/?terrain=deokjeok&deokjeok=0');
  await page.waitForFunction(()=>!!window.__iiv?.ready);
  await page.locator('#go').click();
  await page.evaluate(()=>{
    const p=window.__iiv as unknown as Probe;p.pause();p.clock.comp=0;
    // The stop gate is real. This development-only fixture isolates the workshop
    // from a separate long voyage test and never authorizes a landing.
    Object.assign(p.play.boat,{x:-499,z:1018,h:0,v:0,grounded:false,anchored:false,push:null});
    p.play.refresh();p.stepSim(22,.05);p.sync();
  });
  await expect(page.locator('#mungapWorkshop')).toBeEnabled();
}
test('Q24–Q25 / Q61 travel motif workshop, shared deck/cabin sketch, cancel and reload',async({page})=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1','통합 설정이 필요합니다');
  test.setTimeout(300_000);
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  const pageErrors:string[]=[];page.on('pageerror',e=>pageErrors.push(e.message));
  await load(page);
  // Save real valid records through the public journal adapter, not by replacing
  // a store object. Separately exercised geometry determines live captures.
  const seeded=await page.evaluate(async()=>{
    const journal=(window.__iiv as unknown as Probe).journal;
    const base={terrainRev:'dj-fixture',modelRef:'tide-fixture',frameRev:1,gameMinute:600,waterMm:0};
    const a=await journal.loadArchipelago();
    const ink=await journal.saveArchipelago(a.memory,{id:'pottery-e2e-ink',action:'addInk',ink:{...base,kind:'ink',direction:'join',ridge:Array.from({length:65},(_,i)=>i===17?255:80+i),baseline:0}});
    const wave=await journal.saveArchipelago(ink.memory,{id:'pottery-e2e-shore',action:'addShore',shore:{...base,kind:'boat-shore',site:'soya-west-boat',phase:'falling',waterlineY:Array.from({length:33},(_,i)=>i===16?null:330-i)}});
    return [ink.ok,wave.ok];
  });
  expect(seeded).toEqual([true,true]);
  await load(page);
  await page.locator('#mungapWorkshop').click();
  await button(page,'start').click();
  await button(page,'square').click();
  await button(page,'next-glaze').click();
  await button(page,'teal').click();
  await button(page,'next-motif').click();
  await button(page,'travel-ink').selectOption({label:'먹도 그림 1 · 가까워진 두 산'});
  await button(page,'travel-shore').selectOption({label:'선상 물결 1'});
  for(const id of ['next-plant','plant','water','skip','save'])await button(page,id).click();
  await expect.poll(async()=> (await read(page)).owners.mungap.firstWorkDone).toBe(true);
  const first=await read(page);
  const pot=first.owners.mungap.pots[0],plant=first.owners.mungap.plants[0],layer=first.memory.layers[0];
  expect(pot.design.form).toBe('square');expect(pot.design.glaze).toBe('teal');
  expect(layer.ink?.id).toBe(first.memory.inks[0].id);expect(layer.shore?.kind).toBe('boat-shore');
  expect(first.memory.exhibit?.id).toBe(pot.id);expect(plant.availableBudId).toBeTruthy();
  await expect(button(page,'decorate')).toBeVisible();
  const deck=await page.evaluate(()=>{
    const scene=(window.__iiv as unknown as Probe).sea.scene;
    return scene.getObjectByName('mungap-deck-work')?.getObjectByName('TravelPattern-ink')?.userData.diagram;
  });
  expect(deck).toHaveLength(65);
  await button(page,'cabin').click();
  const cabin=page.locator('#archipelago-cabin');
  await expect(cabin).toBeVisible();
  const svg=cabin.locator('[data-pattern="ink"]').first();
  await expect(svg).toBeVisible();
  expect(JSON.parse((await svg.getAttribute('data-diagram'))!)).toEqual(deck);
  await cabin.getByRole('button',{name:'닫기',exact:true}).click();
  await load(page);
  await page.locator('#mungapWorkshop').click();
  await button(page,'decorate').click();await button(page,'travel-base').click();
  await button(page,'back').click();
  expect((await read(page)).memory.layers[0]).toEqual(layer);
  await button(page,'decorate').click();await button(page,'travel-base').click();await button(page,'apply-pattern').click();
  await expect.poll(async()=> (await read(page)).memory.layers.length).toBe(0);
  const final=await read(page);
  expect(final.owners.mungap.pots[0]).toEqual(pot);
  expect(final.owners.mungap.plants[0]).toEqual(plant);
  expect(final.memory.exhibit?.id).toBe(pot.id);
  expect(final.memory.inks).toEqual(first.memory.inks);expect(final.memory.shores).toEqual(first.memory.shores);
  expect(pageErrors).toEqual([]);
});
