import {test,expect} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';
import type {PlaySession} from '../../src/play/session';
import type {TideVillage} from '../../src/ijak/tide-village';

type Probe={ready:boolean;pause():void;sync():void;renderNow():void;setT(t:number):void;stepSim(n:number,dt:number):void;
  journal:Journal;play:PlaySession;clock:{comp:number};tideVillage:TideVillage;
  settings:{set(v:Record<string,boolean>):void}};

test('마을 이야기와 항해 놀이가 같은 저장소와 항해록에서 함께 열린다',async({page})=>{
  test.skip(process.env.VITE_SEAMANSHIP !== '1' || process.env.VITE_SEAMARK !== '1',
    '교차 기능 시험: VITE_SEAMANSHIP=1과 VITE_SEAMARK=1을 함께 설정해야 합니다.');
  test.setTimeout(120_000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=village-all');
  await page.waitForFunction(()=>{const q=window.__iiv as unknown as Probe;if(!q?.ready)return false;q.pause();return true;});
  await page.locator('#go').click();
  await page.evaluate(async()=>{
    const q=window.__iiv as unknown as Probe;
    q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false});
    await q.journal.updateVillage({type:'acceptAsk',id:'haneul'});
    await q.journal.updateVillage({type:'addEvidence',id:'b01',kind:'heard',source:'note:2'});
  });
  await page.keyboard.press('j');
  const tabs=page.getByRole('tab');
  await expect(tabs).toHaveText(['찾은 것','사진과 그림','사람들','바다 수첩','내 배']);
  await page.locator('[data-j-tab="boat"]').click();
  await expect(page.locator('#jBoat')).toBeVisible();
  await page.locator('[data-j-tab="people"]').click();
  await expect(page.locator('[data-record-id="village-task-haneul"]')).toBeVisible();
  await page.locator('[data-j-tab="notebook"]').click();
  await expect(page.locator('[data-record-id="village-book-b01"]')).toBeVisible();
  await page.locator('#journal [data-close]').click();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.setT(8.5);q.stepSim(32,.05);
    const pose=q.tideVillage.state().placed.doyun!;
    q.play.mode='walk';q.play.pl.x=pose.x;q.play.pl.z=pose.z;
    q.stepSim(25,.05);q.renderNow();q.stepSim(4,.05);q.sync();
  });
  async function choose(selector:string){
    const option=page.locator(selector);
    if(!await option.isVisible())await page.locator('#ijak-context [data-action="more"]').click();
    await expect(option).toBeVisible();await option.click();
  }
  await choose('[data-action="ask-doyun"]');
  await expect(page.locator('#village-ask-panel')).toBeVisible();
  await page.locator('#village-ask-panel').getByRole('button',{name:'해 볼게요',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.villageMemory.asks.doyun?.state)).toBe('accepted');
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(3,.05);q.sync();});
  await choose('[data-action="talk"][data-target="doyun"]');
  if(await page.locator('#ijak-ask').isVisible())await page.locator('#ijak-ask').click();
  await page.locator('#ijak-route-soijak-pier').click();
  await expect(page.locator('#ijak-talk-line')).toContainText('북쪽');
  await page.locator('#ijak-close').click();
  await expect(page.locator('#ijak-panel')).toBeHidden();
  expect(errors).toEqual([]);
});
