import {test,expect,type Page} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';
import type {PlaySession} from '../../src/play/session';
interface Probe {ready:boolean;play:PlaySession;journal:Journal;clock:{t:number;comp:number};pause():void;stepSim(n:number,dt:number,keys?:string[]):void;sync():void;settings:{set(p:Record<string,boolean>):void};}
const cabin=(page:Page)=>page.locator('#archipelago-cabin');
const act=(page:Page,label:string)=>cabin(page).getByRole('button',{name:label,exact:true});
async function home(page:Page){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?terrain=deokjeok&deokjeok=0');
  await page.waitForFunction(()=>!!window.__iiv?.ready);
  await page.locator('#go').click();await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;q.pause();q.settings.set({sound:false,calm:true});q.clock.comp=0;
    Object.assign(q.play.boat,{x:-1750,z:-375,h:Math.PI/2,v:0,grounded:false,anchored:false,push:null});q.play.refresh();
    q.stepSim(22,.05);q.sync();
  });
  await page.locator('#djCabin').click();await expect(cabin(page)).toBeVisible();
}
const read=(page:Page)=>page.evaluate(async()=>(window.__iiv as unknown as Probe).journal.loadArchipelago());
test('Q31 Q63–68: 선상 견본, 원본을 보존하는 네 서랍과 무음 귀항곡',async({page})=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1','통합 기능을 켠 개발 빌드에서 실행');
  test.setTimeout(300_000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await home(page);
  const initial=(await read(page)).owners.deokjeok.cabin;
  await act(page,'장식 천').click();
  await act(page,'짝으로 남기기').click();
  await expect.poll(async()=>(await read(page)).owners.deokjeok.flags.length).toBe(1);
  const m=(await read(page)).owners.deokjeok;
  expect(m.flags[0].phase).toBe('paired');expect(m.residents.met).toEqual([]);expect(m.greetings).toEqual([]);
  await act(page,'네 서랍').click();
  await cabin(page).locator('[data-island=deokjeok]').click();
  await act(page,'전시 내리기').click();
  await expect.poll(async()=>(await read(page)).memory.drawers.deokjeok.manualEmpty).toBe(true);
  expect((await read(page)).owners.deokjeok.flags).toHaveLength(1);
  await cabin(page).getByLabel('다른 기록 고르기').selectOption('0');
  await act(page,'대표 기록 적용').click();
  await expect.poll(async()=>(await read(page)).memory.drawers.deokjeok.selection?.kind).toBe('flag');
  await act(page,'귀항곡').click();
  await act(page,'귀항곡 듣기').click();
  await expect(cabin(page).locator('.arch-song-grid [data-playing=true]')).toContainText('덕적도');
  await act(page,'정지').click();
  await expect(cabin(page).locator('.arch-song-grid [data-playing=true]')).toHaveCount(0);
  await act(page,'닫기').click();await expect(cabin(page)).toBeHidden();
  await home(page);
  expect((await read(page)).owners.deokjeok.cabin).toEqual(initial);
  expect((await read(page)).memory.drawers.deokjeok.selection?.kind).toBe('flag');
  expect(errors).toEqual([]);
});
