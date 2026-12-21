import type {LookTarget} from '../../src/village/look';
import type {Support} from '../../src/world/pier-surface';
import type {VillageController} from '../../src/village/board';
import type {TunesController} from '../../src/village/tunes';
import {test,expect,type Page} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';
import type {PlaySession} from '../../src/play/session';
import type {TideVillage} from '../../src/ijak/tide-village';
type Probe={lookTargets:LookTarget[];village:VillageController;tunes:TunesController;play:PlaySession;journal:Journal;tideVillage:TideVillage;
 clock:{comp:number;clockText():string};level(t:number):number;settings:{set:(v:Record<string,boolean>)=>void};
 setT(t:number):void;pause():void;stepSim(n:number,dt:number):void;sync():void};
async function boot(page:Page){
  await page.goto('/?preview=village-all');
  await page.waitForFunction(()=>{if(!window.__iiv?.ready)return false;(window.__iiv as unknown as Probe).pause();return true;});
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false});q.stepSim(3,.05);});
}
test('바다 수첩 8항목 24칸 · 마을 상호작용과 항해록 입력, 재접속',async({page})=>{
  test.setTimeout(180_000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await boot(page);
  const read=()=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.villageMemory);
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.setT(5.7);q.stepSim(3,.05);
    const pose=q.tideVillage.state().placed.doyun!;
    q.play.mode='walk';q.play.pl.x=pose.x;q.play.pl.z=pose.z;
    q.stepSim(3,.05);q.sync();
  });
  await expect.poll(async()=>(await read()).heard).toContain('doyun-low');
  expect((await read()).residents).toEqual([]);
  // Set the tide from the boat, away from the last resident. Approach the
  // actual visible placement after the schedule has updated, never a target.
  for(const [id,t,activity] of [['haneul',5.7,'binoculars'],['chorong',5.7,'point'],['doyun',8.5,'rope'],['sol',11,'crouch']] as const){
    const pose=await page.evaluate(({id,t})=>{
      const q=window.__iiv as unknown as Probe;
      q.play.mode='boat';q.setT(t);q.stepSim(32,.05);
      const pose=q.tideVillage.state().placed[id]!;
      q.play.mode='walk';q.play.pl.x=pose.x;q.play.pl.z=pose.z;
      q.stepSim(25,.05);q.sync();
      return q.tideVillage.state().placed[id];
    },{id,t});
    expect(pose).toMatchObject({activity,visible:true});
    await expect.poll(async()=>(await read()).residents).toContain(id);
    if(id!=='sol')expect((await read()).book.b07?.sure).toBeUndefined();
  }
  expect((await read()).book.b05?.seen).toBe('music');
  for(const [island,ids] of [['daeijak',[1,3,4]],['soijak',[7]],['seungbong',[8,10]]] as const){
    await page.evaluate(island=>{
      const q=window.__iiv as unknown as Probe;
      const site=q.village.boards[island];
      q.play.pl.x=site.x+Math.sin(site.yaw)*1.8;q.play.pl.z=site.z+Math.cos(site.yaw)*1.8;
      q.stepSim(3,.05);q.sync();
    },island);
    const open=page.locator('[data-action="board"]:visible');
    if(!await open.count())await page.locator('[data-action="more"]').click();
    await open.click();
    for(const id of ids){
      const note=page.locator('#villageBoard [data-note="'+id+'"]');
      await note.click();
      await expect.poll(async()=>(await read()).read).toContain(id);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#villageBoard')).toBeHidden();
  }
  for(const [key,phase,t] of [['k01','low',5.7],['k01','high',11],['k03','any',5.7]] as const){
    await page.evaluate(({key,t})=>{
      const q=window.__iiv as unknown as Probe;
      const target=q.lookTargets.find(v=>v.key===key)!;
      q.setT(t);q.play.mode='walk';q.play.pl.x=target.at.x;q.play.pl.z=target.at.z;
      (q.play as unknown as {support:Support|null}).support=target.deck?{kind:'deck',y:target.at.y,pierId:target.pierId!}:null;
      q.stepSim(3,.05);q.sync();
    },{key,t});
    const scan=page.locator('#look-scan');
    await scan.click();
    await page.evaluate(()=>(window.__iiv as unknown as Probe).stepSim(14,.05));
    await expect.poll(async()=>(await read()).looked[key]?.[phase]).toBe(true);
    await scan.click();
  }
  for(const id of ['soijak','daeijak'] as const){
    await page.evaluate(id=>{
      const q=window.__iiv as unknown as Probe;
      const p=q.tunes.points[id]!;
      q.setT(1.13);q.play.mode='walk';q.play.pl.x=p.x;q.play.pl.z=p.z;
      q.stepSim(8,.05);q.sync();
    },id);
    await expect(page.locator('#village-tunes-action'),id).toBeVisible();
    await page.locator('#village-tunes-action').click();
    const d=page.locator('#village-tunes-dialog');
    if(id==='soijak'){
      await d.getByRole('button',{name:'이 섬의 가락 듣기'}).click();
      await expect.poll(async()=>(await read()).tunes.heard).toContain('soijak');
      await d.getByRole('button',{name:'따라 치기'}).click();
      for(const k of [1,2,3,5])await d.locator('[data-key="'+k+'"]').click();
      await expect.poll(async()=>(await read()).tunes.learned).toContain('soijak');
    }else{
      await d.getByRole('button',{name:'가락 수첩'}).click();
      await d.getByRole('button',{name:'언덕 가락 들려주기'}).click();
      await expect.poll(async()=>(await read()).tunes.carried).toContain('soijak>daeijak');
    }
    await d.getByRole('button',{name:'닫기',exact:true}).click();
  }
  // Replay journal inputs for the independent photo, quiz and lighthouse
  // systems. No evidence or resident-observation action is injected here.
  await page.evaluate(async()=>{
    const q=window.__iiv as unknown as Probe,j=q.journal;
    await j.updateVillage({type:'observeLamp'});
    await j.updateVillage({type:'finishLamp',method:'color'});
    const canvas=document.createElement('canvas');
    const blob=await new Promise<Blob>(resolve=>canvas.toBlob(b=>resolve(b!)));
    for(const vp of ['buoy-keunpulan','seungbong-beach'])for(const slot of ['low','high'] as const){
      const t=slot==='low'?5.7:11;
      q.setT(t);
      await j.addPhoto({vp,slot,clock:q.clock.clockText(),t,level:q.level(t),blob});
    }
    await j.answerQuiz({ok:false,pick:'한 번'});
    q.stepSim(3,.05);q.sync();
  });
  await expect.poll(()=>page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.stepSim(3,.05);
    return Object.values(q.journal.villageMemory.book).flatMap(e=>Object.values(e)).length;
  })).toBe(24);
  await page.keyboard.press('j');
  await page.locator('[data-j-tab="notebook"]').click();
  await expect(page.locator('.book-fact')).toHaveCount(8);
  await expect(page.locator('.book-slot')).toHaveCount(24);
  await expect(page.locator('.book-finish')).toHaveCount(8);
  const saved=await read();
  expect(saved.book.b03).toMatchObject({heard:'line:doyun-low',sure:'compare:k01'});
  expect(saved.book.b07).toMatchObject({heard:'note:4',sure:'residents:all'});
  await boot(page);
  expect((await read()).book).toEqual(saved.book);
  expect((await read()).residents).toEqual(saved.residents);
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).journal.unseen)).toBe(0);
  expect(errors).toEqual([]);
});
