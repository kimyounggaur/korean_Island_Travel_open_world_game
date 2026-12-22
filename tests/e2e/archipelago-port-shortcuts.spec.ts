import {expect,test,type Page} from '@playwright/test';
import type {PlaySession} from '../../src/play/session';
import type {PierSite} from '../../src/world/pier-plan';

type Probe={ready:boolean;clock:{t:number;comp:number};play:PlaySession;pierSites:PierSite[];
  pause():void;sync():void;setT(t:number):void;level(t:number):number;
  portTransition:{busy:boolean};mapSheet:{ui:{portMarks:{id:string;x:number;y:number}[]}}};
const state=(page:Page)=>page.evaluate(()=>{const q=window.__iiv as unknown as Probe;return {
  t:q.clock.t,x:q.play.boat.x,z:q.play.boat.z,grounded:q.play.boat.grounded,mode:q.play.mode,
  action:q.play.evalAct(),pier:q.play.pierAssessment()?.berth.pierId};});
async function openMap(page:Page){await page.locator('#bMap').click();await expect(page.locator('#seaMap')).toHaveClass(/open/);}
async function chooseFromList(page:Page,id:string){
  const list=page.locator('#mapListPanel');
  if(!await list.evaluate((el:HTMLDetailsElement)=>el.open))await list.locator('summary').click();
  await page.locator(`#mapPorts button[data-map-id="${id}"]`).click({timeout:12_000});
}
for (const [mode,ids] of [
  ['', ['deokjeok-pier','soya-test-pier','mungap-test-pier']],
  ['&land=map',['dj-map-dowu','dj-map-soya','dj-map-mungap']],
] as const){
  test(`덕적군도 항구 카드·이동·하선 가능 판정 ${mode||'training'}`,async({page},info)=>{
    test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0','통합 육상 모드');
    test.setTimeout(180_000);
    const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
    await page.goto('/?terrain=deokjeok&deokjeok=0'+mode);
    await page.waitForFunction(()=>window.__iiv?.ready===true);
    await page.locator('#go').click();
    await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.pause();q.clock.comp=0;});
    for (const [i,id] of ids.entries()){
      const before=await state(page);
      await openMap(page);
      if((i===0||id==='dj-map-soya')&&info.project.name==='desktop'){
        // The same selection handler is exercised by the anchor and the list.
        const mark=await page.evaluate(id=>(window.__iiv as unknown as Probe).mapSheet.ui.portMarks.find(m=>m.id===id),id);
        expect(mark).toBeDefined();
        const canvas=page.locator('#mapCv'), box=await canvas.boundingBox();
        await page.mouse.click(box!.x+mark!.x,box!.y+mark!.y);
        const candidate=page.locator(`#mapInfo button[data-map-kind="port"][data-map-id="${id}"]`);
        if(await candidate.isVisible())await candidate.click();
      }else await chooseFromList(page,id);
      await expect(page.locator(`[data-port-card="${id}"]`)).toBeVisible({timeout:12_000});
      await expect(page.locator('#mapPortGo')).toBeEnabled({timeout:12_000});
      expect(await state(page)).toMatchObject({x:before.x,z:before.z,t:before.t,mode:before.mode});
      await page.locator('#mapPortGo').click({timeout:12_000});
      await expect(page.locator('#seaMap')).not.toHaveClass(/open/,{timeout:12_000});
      await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).portTransition.busy),{timeout:12_000}).toBe(false);
      await expect.poll(()=>state(page),{timeout:12_000}).toMatchObject({grounded:false,mode:'boat',action:'land',pier:id});
      const after=await state(page);
      expect(after.t).toBe(before.t);
      expect(Math.hypot(after.x-before.x,after.z-before.z)).toBeGreaterThan(40);
      expect(after).toMatchObject({grounded:false,mode:'boat',action:'land',pier:id});
    }
    // At a low tide the card responds but refuses an unsafe ladder transfer.
    await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;for(let t=0;t<24;t+=1/60)if(q.level(t)<1){q.setT(t);q.sync();break;}});
    await openMap(page);await chooseFromList(page,mode==='&land=map'?'dj-map-soya':ids[0]);
    await expect(page.locator('#mapPortGo')).toBeDisabled({timeout:12_000});
    await expect(page.locator('#mapPortNote')).not.toBeEmpty();
    await page.locator('#mapSelectionClose').click();
    expect(errors).toEqual([]);
  });
}
