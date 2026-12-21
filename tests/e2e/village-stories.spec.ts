import {test,expect,type Page} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';
import type {ChainController} from '../../src/village/chain';
import type {TunesController} from '../../src/village/tunes';
import type {PlaySession} from '../../src/play/session';
import type {IslandId} from '../../src/journal/record-box';
import type {IjakPoint} from '../../src/ijak/layout';
type Probe={ready:boolean;chain:ChainController;tunes:TunesController;journal:Journal;play:PlaySession;
  clock:{comp:number};settings:{set:(v:Record<string,boolean>)=>void};
  setT:(t:number)=>void;pause:()=>void;stepSim:(n:number,dt:number)=>void;sync:()=>void};
async function boot(page:Page,preset:string){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview='+preset);
  await page.waitForFunction(()=>{if(!window.__iiv?.ready)return false;(window.__iiv as unknown as Probe).pause();return true;});
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false});});
}
const read=(page:Page)=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.villageMemory);
async function stand(page:Page,point:'first'|'second'|IslandId,t:number){
  await page.evaluate(({point,t})=>{
    const q=window.__iiv as unknown as Probe;
    const at=(point==='first'||point==='second'?q.chain[point]:q.tunes.points[point]) as IjakPoint;
    if(!at)throw Error('unverified location '+point);
    q.setT(t);q.play.mode='walk';Object.assign(q.play.pl,{x:at.x,z:at.z});q.stepSim(4,.05);q.sync();
  },{point,t});
}
test('이어 찾기는 읽은 순서와 실제 관측 수위에 맞춰 진행된다',async({page})=>{
  await boot(page,'chain');
  await stand(page,'second',6);
  await expect(page.locator('#village-chain-action')).toBeHidden();
  await page.evaluate(async()=>{const q=window.__iiv as unknown as Probe;await q.journal.updateVillage({type:'readNote',id:11});});
  await stand(page,'second',6);
  await expect(page.locator('#village-chain-action')).toBeHidden();
  await stand(page,'first',0);
  await page.locator('#village-chain-action').click();
  await expect(page.locator('#village-chain-dialog')).toBeVisible();
  await expect.poll(async()=>(await read(page)).chain.state).toBe('second');
  await page.getByRole('button',{name:'닫기',exact:true}).last().click();
  await stand(page,'second',0);
  // Emulate a previously queued dialog close after this new interaction appears.
  await page.locator('#village-chain-dialog').dispatchEvent('close');
  await expect(page.locator('#village-chain-action')).toBeVisible();
  await page.locator('#village-chain-action').click();
  await expect.poll(async()=>(await read(page)).chain.state).toBe('observe');
  await page.locator('#village-chain-dialog').getByRole('button',{name:'닫기'}).click();
  await stand(page,'second',6);
  await expect.poll(async()=>(await read(page)).chain.state).toBe('awaitDaeijak');
});
test('무음 가락 듣기, 순서 맞추기, 타향 전하기',async({page})=>{
  await boot(page,'tunes');
  await stand(page,'soijak',0);
  await page.locator('#village-tunes-action').click();
  const d=page.locator('#village-tunes-dialog');await expect(d).toBeVisible();
  await d.getByRole('button',{name:'이 섬의 가락 듣기'}).click();
  await expect.poll(async()=>(await read(page)).tunes.heard).toContain('soijak');
  await d.getByRole('button',{name:'따라 치기'}).click();
  for(const k of [1,2,3,5])await d.locator('[data-key="'+k+'"]').click();
  await expect.poll(async()=>(await read(page)).tunes.learned).toContain('soijak');
  await d.getByRole('button',{name:'닫기',exact:true}).click();
  await stand(page,'daeijak',0);
  await page.locator('#village-tunes-action').click();
  await d.getByRole('button',{name:'가락 수첩'}).click();
  await d.getByRole('button',{name:'언덕 가락 들려주기'}).click();
  await expect.poll(async()=>(await read(page)).tunes.carried).toContain('soijak>daeijak');
});
