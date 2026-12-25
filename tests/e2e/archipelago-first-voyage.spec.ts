import { expect,test,type Page } from '@playwright/test';
import type { Journal } from '../../src/journal/journal';
import type { PlaySession } from '../../src/play/session';
import type { SeaScene } from '../../src/render/sea-scene';
import type { ArchipelagoRead } from '../../src/archipelago/memory';
import type { SeawayRun } from '../../src/seaway/run';
import type { SeawayRecords } from '../../src/seaway/records';
import { potPatternStrokes } from '../../src/mungap/travel-pattern';

interface Probe {
  input:{stick:{x:number;y:number}};ready:boolean; startPose:{x:number;z:number;h:number};play:PlaySession;clock:{t:number;comp:number};
  journal:Journal;sea:SeaScene;archipelago:{state:()=>{meok:boolean;shore:boolean;cabin:boolean;open:boolean};read:()=>Promise<ArchipelagoRead>};
  seaway:{run:SeawayRun;records:SeawayRecords};
  pause():void;stepSim(n:number,dt:number,keys?:string[]):void;sync():void;
  settings:{set:(p:{lever?:boolean;calm?:boolean;sound?:boolean})=>void};
}
const read=(page:Page)=>page.evaluate(()=> (window.__iiv as unknown as Probe).archipelago.read());
const sim=(page:Page,n:number,dt:number,keys:string[]=[])=>page.evaluate(({n,dt,keys})=>{
  const p=window.__iiv as unknown as Probe;p.stepSim(n,dt,keys);p.sync();
},{n,dt,keys});
const mg=(page:Page,id:string)=>page.locator(`#mungapPanel [data-mg-action="${id}"]`);
const route=(page:Page)=>page.evaluate(()=>{
  const q=(window.__iiv as unknown as Probe).seaway;
  return {course:q.run.course?.id??null,visited:[...q.run.visited],done:[...q.records.ids]};
});
const boat=(page:Page)=>page.evaluate(()=>{
  const q=window.__iiv as unknown as Probe,b=q.play.boat;
  return {x:b.x,z:b.z,h:b.h,v:b.v,grounded:b.grounded,t:q.clock.t};
});
async function load(page:Page,intro=false,inkRoute=false,handoff=false){
  await page.goto('/?terrain=deokjeok&deokjeok=0'+(intro?'&entry=meok':'')+(inkRoute?'&preview=seaway-ink':'')+(handoff?'&seaway=ink':''));
  await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
  await page.locator('#go').click();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause();q.settings.set({lever:false,calm:true,sound:false});q.clock.comp=30;
  });
  await expect(page.locator('#start')).toBeHidden();
}
for(const inkRoute of [false,true])test(inkRoute?'M-6 먹빛 뱃길 실항해: 세 가지 활동·안전한 맺음·기존 기록 제외':'Q61 실항해 먹도 기록 → 문갑도 작업대 → 선실 → 다시 열기',async({page},info)=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1','통합 설정이 필요합니다');
  test.skip(info.project.name!=='desktop','물리 흐름의 한 바퀴는 데스크톱에서 검증');
  test.setTimeout(300_000);
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  const pageErrors:string[]=[];page.on('pageerror',e=>{pageErrors.push(e.message);console.log('browser error:',e.message);});
  await load(page,true,inkRoute,inkRoute);
  if(inkRoute){
    expect(new URL(page.url()).searchParams.has('seaway')).toBe(false);
    expect(await route(page)).toEqual({course:'ink',visited:[],done:[]});
    await expect(page.locator('#seawayStrip')).toContainText('먹도 먹선 남기기');
  }
  console.log("Q61: 시작 완료");
  const start=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return {pose:q.startPose,modes:q.archipelago.state()};
  });
  expect(start.pose).toMatchObject({x:450,z:595});expect(start.pose.h).toBeCloseTo(Math.atan2(-70,495),12);
  expect(start.modes).toMatchObject({meok:true,cabin:true});
  expect((await read(page)).memory.inks).toEqual([]);
  const panel=page.locator('.dj-observe');
  await sim(page,2,.05);
  await expect(panel).toBeVisible();
  // Every pose comes from PlaySession's normal physics along the verified A→B
  // corridor. No injected illustration, no coordinate write during this leg.
  for(let i=0;i<24;i++){
    const summary=await panel.locator('.dj-observe-label').textContent();
    if(summary?.includes('먹선을 담았어요'))break;
    await sim(page,40,.05,['ArrowUp']);
  }
  await expect(panel).toContainText('먹선을 담았어요');
  console.log('Q61: 실제 항해 후보 포착',await boat(page));
  const moved=await boat(page);
  expect(Math.hypot(moved.x-start.pose.x,moved.z-start.pose.z)).toBeGreaterThan(5);
  expect(moved.grounded).toBe(false);
  await sim(page,180,.05);
  await expect(panel.getByRole('button',{name:'담은 그림 보기'})).toBeEnabled();
  await panel.getByRole('button',{name:'담은 그림 보기'}).click();
  const draft=page.getByRole('dialog',{name:'먹도 그림 검토'});
  await expect(draft).toContainText('가까워진 두 산');
  if(inkRoute){
    expect((await route(page)).visited).toEqual([]);
    await expect(page.locator('#seawayStrip')).toBeHidden();
  }
  await draft.getByRole('button',{name:'남기기',exact:true}).click();
  await expect.poll(async()=> (await read(page)).memory.inks.length).toBe(1);
  const captured=(await read(page)).memory.inks[0];
  console.log("Q61: 저장",captured.id);
  expect(captured.ridge).toHaveLength(65);
  expect(captured.ridge.every(v=>Number.isInteger(v)&&v>=0&&v<=255)).toBe(true);
  await expect(draft).toBeHidden();
  if(inkRoute){
    expect((await route(page)).visited).toEqual(['ink-record']);
    await expect(page.locator('#seawayStrip')).toContainText('문갑도 화분 확정하기');
  }
  // Actual physics route. The development probe drives the same analog axes as
  // the touch stick, never editing the boat position or tide during the leg.
  const arrival=await page.evaluate(()=>{
    const p=window.__iiv as unknown as Probe;
    const destinations=[[380,1090],[105,1110],[-250,1110],[-380,880],[-499,840],[-499,1018]];
    let steps=0;let minSpeed=0;let abort='';
    try{
      for(const [x,z] of destinations){
        let n=0;
        while(Math.hypot(x-p.play.boat.x,z-p.play.boat.z)>=15&&n<8000){
          const b=p.play.boat;const delta=Math.atan2(x-b.x,z-b.z)-b.h;
          const error=Math.atan2(Math.sin(delta),Math.cos(delta));
          p.input.stick={x:-Math.max(-1,Math.min(1,error*3)),y:1};
          p.stepSim(2,.05);n+=2;steps+=2;minSpeed=Math.min(minSpeed,b.v);
          if(b.grounded||b.push||p.play.warnOn||b.v<-.05){abort='unsafe';break;}
        }
        if(abort||n>=8000){abort=abort||'route timeout';break;}
      }
    }finally{p.input.stick={x:0,y:0};}
    p.stepSim(200,.05);p.sync();
    return {x:p.play.boat.x,z:p.play.boat.z,v:p.play.boat.v,steps,minSpeed,abort};
  });
  console.log('Q61: 직접 조타 문갑도 도착',arrival);
  expect(arrival.abort).toBe('');
  expect(Math.hypot(arrival.x+499,arrival.z-1018)).toBeLessThanOrEqual(10);
  expect(Math.abs(arrival.v)).toBeLessThanOrEqual(.1);
  await expect(page.locator('#mungapWorkshop')).toBeEnabled();
  await page.locator('#mungapWorkshop').click();
  await mg(page,'start').click();await mg(page,'next-glaze').click();await mg(page,'next-motif').click();
  await mg(page,'travel-ink').selectOption({label:'먹도 그림 1 · 가까워진 두 산'});
  for(const id of ['next-plant','plant','water','skip'])await mg(page,id).click();
  if(inkRoute)expect((await route(page)).visited).toEqual(['ink-record']);
  await mg(page,'save').click();
  await expect.poll(async()=> (await read(page)).owners.mungap.firstWorkDone).toBe(true);
  const completed=await read(page),pot=completed.owners.mungap.pots[0];
  expect(completed.memory.layers[0].ink?.id).toBe(captured.id);
  expect(completed.memory.exhibit?.id).toBe(pot.id);
  expect(completed.owners.mungap.plants[0].availableBudId).toBeTruthy();
  if(inkRoute){
    expect((await route(page)).visited).toEqual(['ink-record','pot-confirm']);
    await expect(page.locator('#seawayStrip')).toBeHidden();
  }
  const deck=await page.evaluate(()=>{
    const scene=(window.__iiv as unknown as Probe).sea.scene;
    return scene.getObjectByName('mungap-deck-work')?.getObjectByName('TravelPattern-ink')?.userData.diagram;
  });
  const uv=potPatternStrokes({ink:captured.ridge})[0].points.map(({u,v})=>[u,v]);
  expect(deck).toHaveLength(65);
  expect(deck).toEqual(uv);
  await mg(page,'cabin').click();
  const cabin=page.locator('#archipelago-cabin');
  await expect(cabin).toBeVisible();
  if(inkRoute){
    expect(await route(page)).toEqual({course:'ink',visited:['ink-record','pot-confirm','cabin-open'],done:[]});
    await expect(page.locator('#seawayEnd')).toHaveAttribute('aria-hidden','true');
    await expect(page.locator('#seawayStrip')).toBeHidden();
  }
  const diagram=cabin.locator('[data-pattern=ink]').first();
  await expect(diagram).toBeVisible();
  expect(JSON.parse((await diagram.getAttribute('data-diagram'))!)).toEqual(deck);
  await cabin.getByRole('button',{name:'닫기',exact:true}).click();
  if(inkRoute){
    await sim(page,30,.05);
    const finish=page.locator('#seawayEnd');
    await expect(finish).toHaveAttribute('aria-hidden','true');
    await expect(page.locator('#seawayStrip')).toContainText('맺음 한 장 보기');
    expect((await route(page)).done).toEqual(['ink']);
    await page.locator('#seawayStrip').click();
    await expect(finish).toHaveAttribute('aria-hidden','false');
    await expect(finish).toContainText('먹빛 뱃길을 다녀왔어요');
    await expect(finish.getByText('먹도 먹선 남기기 → 문갑도 화분 확정하기 → 탐사선 선실 열기',{exact:true})).toBeVisible();
    await expect(finish.locator('[data-photo]')).toHaveCount(0);
    await expect(finish.getByRole('button',{name:/고른 사진 남기기/})).toHaveCount(0);
    await finish.getByRole('button',{name:'마치기',exact:true}).click();
    expect((await route(page)).course).toBeNull();
    await page.locator('#bJournal').click();
    const found=page.locator('#j-tab-found');if(await found.count())await found.click();
    await expect(page.locator('[data-seaway-done=ink]')).toContainText('먹빛 뱃길');
  }
  await load(page,false,inkRoute);
  const restored=await read(page);
  expect(restored.memory.inks).toEqual([captured]);
  expect(restored.memory.layers[0].ink?.id).toBe(captured.id);
  expect(restored.owners.mungap.pots[0]).toEqual(pot);
  expect(restored.owners.mungap.plants[0].availableBudId).toBe(completed.owners.mungap.plants[0].availableBudId);
  if(inkRoute){
    expect(await route(page)).toEqual({course:null,visited:[],done:['ink']});
    await page.locator('#bJournal').click();
    const found=page.locator('#j-tab-found');if(await found.count())await found.click();
    await page.locator('#jSeaway').click();
    await page.locator('[data-course=ink] .seaway-card-select').click();
    expect(await route(page)).toEqual({course:'ink',visited:[],done:['ink']});
    await expect(page.locator('#seawayStrip')).toContainText('먹도 먹선 남기기');
  }
  expect(pageErrors).toEqual([]);
});
