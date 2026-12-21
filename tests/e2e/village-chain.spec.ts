import {test,expect,type Page} from '@playwright/test';
import {seatWalk} from '../../src/ijak/spots';
import type {IjakLayout} from '../../src/ijak/layout';
import type {Journal} from '../../src/journal/journal';
import type {PlaySession} from '../../src/play/session';
import type {VillageController} from '../../src/village/board';
import type {ChainController} from '../../src/village/chain';
import type {PierSite} from '../../src/world/pier-plan';

interface Probe {
  journal:Journal; chain:ChainController; village:VillageController; look:unknown;
  play:PlaySession; clock:{comp:number}; pierSites:PierSite[]; ijak:{layout:IjakLayout};
  settings:{set:(v:Record<string,boolean>)=>void};
  mapSheet:{select(kind:'port',id:string,focus:boolean):boolean};
  portTransition:{busy:boolean};
  setT(t:number):void; level(t:number):number; pause():void; stepSim(n:number,dt:number):void; sync():void;
}

async function start(page:Page,preset='chain'){
  await page.goto('/?terrain=ijak&preview='+preset);
  await page.waitForFunction(()=>{
    if(!window.__iiv?.ready)return false;
    (window.__iiv as unknown as Probe).pause();return true;
  });
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.clock.comp=0;
    q.settings.set({sound:false,calm:true,camFollow:false,bigText:true});
  });
}
const read=(page:Page)=>page.evaluate(()=>{
  const q=window.__iiv as unknown as Probe;
  return {memory:q.journal.villageMemory,hints:q.village.hints.map(h=>h.id),
    stamps:q.journal.stamps.all().filter(s=>s.id==='village-chain-tidal-path')};
});
async function board(page:Page){
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,at=q.village.boards.daeijak;
    q.play.mode='walk';
    Object.assign(q.play.pl,{x:at.x+Math.sin(at.yaw)*1.8,z:at.z+Math.cos(at.yaw)*1.8});
    q.stepSim(4,.05);q.sync();
  });
  const action=page.locator('[data-action="board"]:visible');
  if(!await action.count())await page.locator('[data-action="more"]').click();
  await action.click();
  await expect(page.locator('#villageBoard')).toBeVisible();
}
async function readNote(page:Page,id:11|12){
  const note=page.locator('#villageBoard [data-note="'+id+'"]');
  await expect(note).toHaveCount(1);
  if(!await note.isVisible())await page.locator('#villageBoard .vb-more').click();
  await note.click();
  const detail=page.locator('#vb-detail-'+id);
  await expect(detail).toContainText(id===11?'민트빛 지붕':'세 섬을 다 이으셨네요');
  await expect(detail.locator('.vb-map,.vb-card')).toHaveCount(0);
  await expect(note.locator('[data-state=read]')).toHaveCount(1);
  await page.locator('#villageBoardClose').click();
}
async function stand(page:Page,point:'first'|'second',time:number){
  await page.evaluate(({point,time})=>{
    const q=window.__iiv as unknown as Probe,at=q.chain[point]!;
    q.setT(time);q.play.mode='walk';
    Object.assign(q.play.pl,{x:at.x,z:at.z});
    q.stepSim(5,.05);q.sync();
  },{point,time});
}
async function paper(page:Page,body:string){
  await page.locator('#village-chain-action').click();
  const d=page.locator('#village-chain-dialog');
  await expect(d).toContainText(body);
  await d.getByRole('button',{name:'닫기'}).click();
}
async function shortcut(page:Page){
  // Cancel the first selection and verify the second actually arrives in a
  // boat. Neither selecting a port nor the completed transfer is a landing.
  await page.locator('#bMap').click();
  const choose=async()=>{
    await page.evaluate(()=>(window.__iiv as unknown as Probe).mapSheet.select('port','ijak-pier',false));
    await expect(page.locator('#mapPortGo')).toBeEnabled();
  };
  const pose=()=>page.evaluate(()=>{const p=(window.__iiv as unknown as Probe).play;return [p.boat.x,p.boat.z];});
  const before=await pose();
  await choose();
  await page.keyboard.press('Escape');
  await expect(page.locator('#mapSelection')).toBeHidden();
  expect(await pose()).toEqual(before);
  expect((await read(page)).memory.chain.returnPhase).toBe('away');
  await choose();
  await page.locator('#mapPortGo').click();
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
  await page.waitForFunction(()=>!(window.__iiv as unknown as Probe).portTransition.busy);
  expect(await pose()).not.toEqual(before);
  expect(await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.stepSim(5,.05);q.sync();
    return {mode:q.play.mode,action:q.play.evalAct()};
  })).toEqual({mode:'boat',action:'land'});
}
async function landAndWalk(page:Page,viaMap=false){
  // Stage the boat at a real berth. All disembarkation, mooring and walking
  // checks run inside the game. Nothing writes the journal from this test.
  const {site,layout}=await page.evaluate(viaMap=>{
    const q=window.__iiv as unknown as Probe;
    const site=q.pierSites.find(s=>s.id==='ijak-pier')!;
    const source=viaMap?q.pierSites.find(s=>s.id==='seungbong-pier')!:site;
    const berth=source.berths.find(b=>b.enabled&&b.side===-1)!;
    q.play.mode='boat';q.setT(1.13);
    Object.assign(q.play.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});
    q.play.refresh();q.stepSim(4,.05);q.sync();
    return {site,layout:q.ijak.layout};
  },viaMap);
  if(viaMap)await shortcut(page);
  expect((await read(page)).memory.chain.returnPhase).toBe('away');
  await page.locator('#act').click();
  const landing=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.stepSim(8,.05);
    const berth=q.play.mooring?.berth;
    return {mode:q.play.mode,pier:berth?.pierId,side:berth?.side};
  });
  // A successful beach landing also returns 'land' but cannot verify a pier visit.
  expect(landing).toMatchObject({mode:'walk',pier:'ijak-pier'});
  await expect.poll(async()=>(await read(page)).memory.chain.returnPhase).toBe('landed');
  const berth=site.berths.find(b=>b.enabled&&b.side===landing.side)!;
  await page.evaluate(plaza=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    if(p.mode!=='walk'||p.mooring?.berth.pierId!=='ijak-pier')throw Error('Landing not recorded');
    for(const goal of plaza){
      for(let i=0;i<1600;i++){
        const dx=goal.x-p.pl.x,dz=goal.z-p.pl.z,meters=Math.hypot(dx,dz);
        if(meters<.05)break;
        p.pl.yaw=Math.atan2(dx,dz);p.update(Math.min(.05,meters/2.8),{x:0,y:1},0);
      }
      if(Math.hypot(goal.x-p.pl.x,goal.z-p.pl.z)>.12)throw Error('Blocked route to plaza');
    }
    q.stepSim(12,.05);q.sync();
  },seatWalk(layout,site,'plaza',berth)!);
  await expect.poll(async()=>(await read(page)).memory.chain.state).toBe('returned');
}

test.beforeEach(async({page})=>{await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());});
test('C01·C03·C04 · 게시판에서 시작해 낮은 물에 한 번에 관찰하고 하선·귀환한 뒤 12번을 다시 읽는다',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await start(page);
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).look)).toBeNull();
  await stand(page,'first',0);
  await expect(page.locator('#village-chain-action')).toBeHidden();
  await board(page);
  await expect(page.locator('#villageBoard [data-note="12"]')).toHaveCount(0);
  expect((await read(page)).memory.chain.state).toBe('hidden');
  await readNote(page,11);
  expect((await read(page)).memory.chain.state).toBe('first');
  await stand(page,'first',0);
  await paper(page,'민서가 그리던 바다');
  await stand(page,'second',6);
  const before=await read(page);
  expect(before.memory.chain.state).toBe('second');
  expect(before.stamps).toHaveLength(0);
  await paper(page,'저 모랫길은');
  await expect.poll(async()=>(await read(page)).memory.chain.state).toBe('awaitDaeijak');
  const done=await read(page);
  expect(done.stamps).toHaveLength(1);
  expect(done.stamps[0].level).toBeLessThanOrEqual(-.9);
  expect(done.hints).toEqual([]);
  await landAndWalk(page);
  await board(page);await readNote(page,12);
  await stand(page,'second',6);
  await expect(page.locator('#village-chain-action')).toBeHidden();
  await board(page);await readNote(page,12);
  await page.keyboard.press('j');
  await expect(page.locator('#village-chain-summary')).toContainText('세 섬을 다 이으셨네요');
  const archive=page.locator('#village-chain-summary [data-chain-history]');
  await archive.locator('summary').click();
  await expect(archive).toContainText(/민트빛 지붕.*민서가 그리던 바다.*저 모랫길은.*다음 자리는 제가 더 찾아볼게요/s);
  await expect(archive).not.toContainText('물이 더 빠졌을 때');
  await expect(page.locator('#journal [data-record-id="village-chain-tidal-path"]')).toHaveText(/세 섬을 이은 날/);
  const final=await read(page);
  expect(final.memory.read).toEqual([11,12]);
  expect(final.hints).toEqual([]);
  expect(final.stamps).toEqual(done.stamps);
  expect(errors).toEqual([]);
  expect(done.memory.version).toBe(before.memory.version+1);
});

test('B01·C02 · 첫날 다섯째 쪽지와 높은 물의 기록을 복원하고 −0.90 m에서만 마무리한다',async({page})=>{
  await start(page,'village-all');
  await board(page);
  const notes=page.locator('#villageBoard [data-note]');
  expect(await notes.evaluateAll(rows=>rows.map(row=>row.getAttribute('data-note')))).toEqual(['1','2','3','4','11']);
  await expect(notes.last()).toBeHidden();
  await readNote(page,11);
  await stand(page,'first',0);
  await paper(page,'민서가 그리던 바다');
  await stand(page,'second',0);
  await paper(page,'물이 더 빠졌을 때');
  expect((await read(page)).memory.chain.state).toBe('observe');
  // Reload into an independent flag combination using the same IndexedDB.
  await start(page);
  expect((await read(page)).memory.chain.state).toBe('observe');
  const times=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return [-.89,-.90].map(level=>{
      let a=0,b=6;
      for(let i=0;i<50;i++){
        const t=(a+b)/2;
        if(q.level(t)>level)a=t;else b=t;
      }
      return b;
    });
  });
  await stand(page,'second',times[0]);
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.lv)).toBeCloseTo(-.89,8);
  const waiting=await read(page);
  expect(waiting.stamps).toHaveLength(0);
  expect(waiting.memory.chain.state).toBe('observe');
  await stand(page,'second',times[1]);
  await expect.poll(async()=>(await read(page)).memory.chain.state).toBe('awaitDaeijak');
  const done=await read(page);
  expect(done.hints).toEqual([]);
  expect(done.stamps).toHaveLength(1);
  expect(done.stamps[0].level).toBeCloseTo(-.90,8);
  await page.keyboard.press('j');
  const archive=page.locator('#village-chain-summary [data-chain-history]');
  await archive.locator('summary').click();
  await expect(archive).toContainText(/민트빛 지붕.*민서가 그리던 바다.*물이 더 빠졌을 때.*물길이 열렸어요/s);
  await expect(archive).not.toContainText('다음 자리는 제가 더 찾아볼게요');
  if(test.info().project.name==='desktop'){
    await page.keyboard.press('Escape');
    await expect(page.locator('#journal')).not.toHaveClass(/open/);
    await landAndWalk(page,true);
    await board(page);await readNote(page,12);
    expect((await read(page)).stamps).toEqual(done.stamps);
  }
});
