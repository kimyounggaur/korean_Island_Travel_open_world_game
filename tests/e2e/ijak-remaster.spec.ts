import { expect, test, type Locator, type Page } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { PierSite, Berth } from '../../src/world/pier-plan';

type Point = { x: number; z: number };
type Route = { id: string; points: Point[] };
type Probe = {
  ready: boolean;
  pierSites: PierSite[];
  clock: { t: number; comp: number };
  settings: { set: (v: {camFollow?: boolean; sound?: boolean; calm?: boolean; bigText?: boolean}) => void };
  level: (t: number) => number;
  setT: (t: number) => void;
  play: PlaySession;
  sync: () => void;
  pause: () => void;
  stepSim: (n: number, dt: number, keys?: string[]) => void;
  journal: { ijakMemory: { greeting?: { keys: number[]; gapsMs: number[]; phase: string }; display: unknown } };
  ijak?: {layout: {routes: Route[]; zones: Record<string, Point>}};
};

test.use({ actionTimeout: 30_000 });
function pierPoint(site: PierSite, s: number, t = 0): Point {
  return { x: site.root.x + s * site.forward.x + t * site.right.x, z: site.root.z + s * site.forward.z + t * site.right.z };
}
function rampPath(site: PierSite): Point[] {
  return [
    pierPoint(site, 0), pierPoint(site, -site.ramp!.length / 2),
    ...site.ramp!.inlandPath.map(({s,t}) => pierPoint(site,s,t)),
  ];
}
async function hit(page: Page, locator: Locator, touch: boolean) {
  await expect(locator).toBeVisible();
  await expect(locator).toBeEnabled();
  await locator.evaluate(el => el.scrollIntoView({block:'nearest',inline:'nearest'}));
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  const {x,y}= {x:rect!.x+rect!.width/2,y:rect!.y+rect!.height/2};
  expect(await locator.evaluate((el,pt) => {
    const top=document.elementFromPoint(pt.x,pt.y);
    return top===el||el.contains(top);
  }, {x,y})).toBe(true);
  if (touch) await page.touchscreen.tap(x,y);
  else await page.mouse.click(x,y);
}
async function readyAndPause(page:Page){
  await page.waitForFunction(()=>{
    const q=window.__iiv as unknown as Probe|undefined;
    if(!q?.ready)return false;
    q.pause();
    return true;
  });
}
async function open(page: Page, query = '') {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if(m.type()==='warning' && m.text().includes('[IIV] 대이작도')) errors.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/'+query);
  if(query.includes('preview='))await readyAndPause(page);
  else await page.waitForFunction(() => (window.__iiv as unknown as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  // Software rendering is slow. Stop drawing only; game physics is driven by
  // the pre-existing DEV stepSim path and actions by actual buttons.
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.pause();
    q.clock.comp=0;
    q.settings.set({sound:false,camFollow:false,calm:true,bigText:true});
  });
  if (!query.includes('ijak=0') && !query.includes('terrain=')) {
    expect(await page.evaluate(() => Boolean((window.__iiv as unknown as Probe).ijak)), errors.join('\n')).toBe(true);
  }
  return errors;
}
async function placeBoat(page: Page, pierId='ijak-pier') {
  return page.evaluate(id => {
    const q = window.__iiv as unknown as Probe;
    const p = q.play;
    const site=q.pierSites.find(s=>s.id===id);
    if(!site?.ramp) throw Error('안전한 경사로 없음');
    for(const berth of site.berths.filter(b=>b.enabled)) {
      for(let i=0;i<16*24*60;i++) {
        const t=1.13+i/60;
        if (Array.from({length:6},(_,j)=>q.level(t+j/60)).some(v=>v<berth.minWater||v>berth.maxWater)) continue;
        q.clock.comp=0;
        q.setT(t);
        Object.assign(p.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});
        p.mode='boat';
        p.refresh();
        if(p.evalAct()!=='land'||p.pierAssessment()?.berth?.pierId!==id) continue;
        q.sync();
        return {site,berth};
      }
    }
    throw Error('정상 하선 위치와 시각을 찾지 못함');
  },pierId);
}
async function step(page: Page, n: number, keys: string[] = []) {
  await page.evaluate(({n,keys}) => {
    const q = window.__iiv as unknown as Probe;
    q.stepSim(n,.05,keys);
    q.sync();
  },{n,keys});
}
async function walkPoints(page: Page, points: Point[]) {
  const result = await page.evaluate(waypoints=>{
    const q=window.__iiv as unknown as Probe;
    const p=q.play;
    for(const target of waypoints){
      for(let i=0;i<1200;i++){
        const dx=target.x-p.pl.x,dz=target.z-p.pl.z;
        const d=Math.hypot(dx,dz);
        if(d<.06)break;
        p.pl.yaw=Math.atan2(dx,dz);
        p.update(Math.min(.05,d/2.8),{x:0,y:1},0);
        if(p.missedOpen)break;
      }
      if(p.missedOpen||Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>.13) return {ok:false,target,x:p.pl.x,z:p.pl.z,missed:p.missedOpen};
    }
    q.stepSim(2,.05);
    q.sync();
    return {ok:true};
  },points);
  expect(result.ok, JSON.stringify(result)).toBe(true);
}
async function route(page: Page, id: string): Promise<Point[]> {
  return page.evaluate(id => {
    const q=window.__iiv as unknown as Probe;
    const r=q.ijak?.layout.routes.find(p=>p.id===id);
    if(!r) throw Error('걸을 수 있는 길이 없음 '+id);
    return r.points;
  },id);
}
async function act(page: Page, mobile: boolean, mode: 'walk'|'boat') {
  // Do not call PlaySession.doAct directly: the actual app integration must
  // receive board/land events and clear the transfer cooldown.
  await hit(page,page.locator('#act'),mobile);
  await step(page,8);
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe(mode);
}
function toRamp(site: PierSite): Point[] {
  return [pierPoint(site,site.len-3),...rampPath(site)];
}
async function walkToPier(page: Page, site: PierSite, berth: Berth, fromPlaza: Point[]) {
  await walkPoints(page,[...fromPlaza.slice().reverse(),...rampPath(site).slice().reverse(),pierPoint(site,site.len-3),berth.foot]);
}
async function memory(page: Page) {
  return page.evaluate(()=>(window.__iiv as unknown as Probe).journal.ijakMemory);
}
const action=(page: Page,name:string)=>page.locator('#ijak-context [data-action="'+name+'"]');

test('대이작도 첫 인사, 실제 출항 전 재하선 무응답, 재입항 답례 및 저장 복원',async({page,isMobile},info)=>{
  test.setTimeout(240_000);
  const errors=await open(page);
  const {site,berth}=await placeBoat(page);
  await act(page,isMobile,'walk');
  await expect(action(page,'music')).toBeHidden();
  const plazaRoute=await route(page,'ramp-plaza');
  const musicRoute=await route(page,'plaza-music');
  await walkPoints(page,[...toRamp(site),...plazaRoute]);
  await expect(action(page,'exhibit')).toBeVisible();
  await walkPoints(page,musicRoute);
  await hit(page,action(page,'music'),isMobile);
  await expect(page.locator('#ijak-panel')).toBeVisible();
  await expect(page.locator('#ijak-save')).toBeDisabled();
  for(const note of [1,3,4,5,4]){
    await hit(page,page.locator('#ijak-panel [data-note="'+note+'"]'),isMobile);
    // Real taps separated by >90ms, as opposed to patching the recorder.
    await page.waitForTimeout(note===4?250:160);
  }
  await expect(page.locator('#ijak-save')).toBeEnabled();
  await hit(page,page.locator('#ijak-save'),isMobile);
  await expect.poll(async()=> (await memory(page)).greeting?.keys).toEqual([1,3,4,5,4]);
  expect((await memory(page)).greeting?.phase).toBe('waiting');
  const gaps=(await memory(page)).greeting?.gapsMs ?? [];
  expect(gaps[0]).toBe(0);
  expect(gaps.slice(1).every(v=>v>=90&&v<=1500)).toBe(true);
  if(await page.locator('#ijak-panel').isVisible())await hit(page,page.locator('#ijak-close'),isMobile);
  await walkPoints(page,musicRoute.slice().reverse());
  await walkToPier(page,site,berth,plazaRoute);
  await act(page,isMobile,'boat');
  await act(page,isMobile,'walk');
  await walkPoints(page,[...toRamp(site),...plazaRoute]);
  await step(page,12);
  await expect(page.locator('#ijak-reply')).toBeHidden();
  expect((await memory(page)).greeting?.phase).toBe('waiting');

  await walkToPier(page,site,berth,plazaRoute);
  await act(page,isMobile,'boat');
  // Real physics and controller ticks: accelerate in the berth's outward
  // heading and remain away >65m for two seconds.
  await step(page,300,['KeyW']);
  const departure=await page.evaluate(({x,z})=>{
    const p=(window.__iiv as unknown as Probe).play;
    return {distance:Math.hypot(x-p.boat.x,z-p.boat.z),grounded:p.boat.grounded};
  },berth.boat);
  expect(departure.distance).toBeGreaterThan(65);
  expect(departure.grounded).toBe(false);
  await expect.poll(async()=> (await memory(page)).greeting?.phase).toBe('away');

  // DEV only supplies the approach pose; boarding, landing and previous
  // departure were all actual game actions, and the plaza path is walked.
  const returned=await placeBoat(page);
  await act(page,isMobile,'walk');
  await expect(page.locator('#ijak-reply')).toBeHidden();
  await walkPoints(page,[...toRamp(returned.site),...plazaRoute]);
  await step(page,12);
  await expect.poll(async()=> (await memory(page)).greeting?.phase).toBe('answered');
  await expect(page.locator('#ijak-reply')).toBeVisible();
  await expect(page.locator('#ijak-reply [data-note-index]')).toHaveCount(5);
  await step(page,160);
  // Reload must keep the answer consumed. No automatic return on reload.
  await page.reload();
  await page.waitForFunction(()=> (window.__iiv as unknown as Probe | undefined)?.ready===true);
  await expect.poll(async()=> (await memory(page)).greeting?.phase).toBe('answered');
  await expect(page.locator('#ijak-reply')).toBeHidden();
  expect(errors).toEqual([]);
  if(info.project.name==='desktop') expect((await memory(page)).greeting?.keys).toEqual([1,3,4,5,4]);
});

test('빈 항해록 그림 전시를 고르고 다시 열면 두 그림이 복원된다',async ({page,isMobile})=>{
  test.setTimeout(180_000);
  const errors=await open(page);
  const {site}=await placeBoat(page);
  await act(page,isMobile,'walk');
  await walkPoints(page,[...toRamp(site),...await route(page,'ramp-plaza')]);
  await hit(page,action(page,'exhibit'),isMobile);
  await expect(page.locator('#ijak-panel')).toBeVisible();
  await hit(page,page.locator('#ijak-tab-sketch'),isMobile);
  const before=(await memory(page)).display;
  await hit(page,page.locator('#ijak-sketch-low'),isMobile);
  await hit(page,page.locator('#ijak-exhibit-apply'),isMobile);
  await expect.poll(async()=> JSON.stringify((await memory(page)).display)).not.toBe(JSON.stringify(before));
  const selected=(await memory(page)).display;
  expect(selected).toEqual({left:{kind:'sketch',tide:'low'},right:{kind:'sketch',tide:'high'}});
  await page.reload();
  await page.waitForFunction(()=>(window.__iiv as unknown as Probe | undefined)?.ready===true);
  expect((await memory(page)).display).toEqual(selected);
  expect(errors).toEqual([]);
});

test('기능 스위치 해제 및 대이작도 외 권역에는 추가 조작이 없다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','기능 범위는 한 기기에서 검증한다.');
  const disabled=await open(page,'?ijak=0');
  expect(await page.evaluate(()=>Boolean((window.__iiv as unknown as Probe).ijak))).toBe(false);
  await expect(page.locator('#ijak-context')).toBeHidden();
  const {site,berth}=await placeBoat(page);
  await act(page,false,'walk');
  await walkPoints(page,[...toRamp(site)]);
  await walkPoints(page,[...rampPath(site).slice().reverse(),pierPoint(site,site.len-3),berth.foot]);
  await act(page,false,'boat');
  expect(disabled).toEqual([]);
  const outside=await open(page,'?terrain=practice-sea');
  expect(await page.evaluate(()=>Boolean((window.__iiv as unknown as Probe).ijak))).toBe(false);
  await expect(page.locator('#ijak-context')).toBeHidden();
  expect(outside).toEqual([]);
});

test('320px 큰 글씨·무음에서 GLB가 없어도 다섯 음판과 귀환 단추를 사용할 수 있다', async ({page},info)=>{
  test.skip(info.project.name!=='desktop','320px CSS 폭·모델 실패 재현은 한 환경에서 검증한다.');
  test.setTimeout(180_000);
  await page.setViewportSize({width:320,height:568});
  let denied=0;
  await page.route(/\/models\/ijak_(?:awning|bicycle|instrument)\.glb$/,r=>{denied++;return r.abort();});
  const errors=await open(page);
  const {site,berth}=await placeBoat(page);
  await act(page,false,'walk');
  const plazaRoute=await route(page,'ramp-plaza'),musicRoute=await route(page,'plaza-music');
  await walkPoints(page,[...toRamp(site),...plazaRoute,...musicRoute]);
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as {renderNow:()=>void;sea:{camera:{position:{set:(x:number,y:number,z:number)=>void}}};play:PlaySession};
    q.sea.camera.position.set(q.play.pl.x,q.play.walkSupport.y+2,q.play.pl.z+3);
    q.renderNow();
  });
  await expect.poll(()=>denied).toBeGreaterThan(0);
  await hit(page,action(page,'music'),false);
  const rects=[];
  for(const n of [1,2,3,4,5]){
    const pad=page.locator('#ijak-panel [data-note="'+n+'"]');
    const rect=await pad.boundingBox();expect(rect).not.toBeNull();rects.push(rect!);
    await hit(page,pad,false);await page.waitForTimeout(160);
  }
  expect(Math.max(...rects.map(r=>r.y))-Math.min(...rects.map(r=>r.y))).toBeLessThan(2);
  expect(Math.min(...rects.map(r=>r.x))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...rects.map(r=>r.x+r.width))).toBeLessThanOrEqual(320);
  await hit(page,page.locator('#ijak-save'),false);
  await expect.poll(async()=> (await memory(page)).greeting?.keys).toEqual([1,2,3,4,5]);
  if(await page.locator('#ijak-panel').isVisible()) await hit(page,page.locator('#ijak-close'),false);
  await walkPoints(page,musicRoute.slice().reverse());
  await walkToPier(page,site,berth,plazaRoute);
  await act(page,false,'boat');
  expect(errors).toEqual([]);
});

test('실제 IndexedDB 삭제가 느려도 비운 항해록을 보고 즉시 새로고침하면 기록이 돌아오지 않는다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','동일 IndexedDB 저장소의 삭제 순서는 한 기기에서 검증한다.');
  test.setTimeout(120_000);
  await open(page);
  await page.evaluate(async()=>{
    const q=window.__iiv as unknown as {
      stamps:{add:(s:{id:string;title:string;clock:string;level:number})=>boolean};
      journal:{addPhoto:(p:{vp:string;slot:'free';blob:Blob;clock:string;level:number;t:number})=>Promise<unknown>};
    };
    q.stamps.add({id:'qa-clear-reload',title:'QA 도장',clock:'12:34',level:0});
    await q.journal.addPhoto({vp:'',slot:'free',blob:new Blob([Uint8Array.of(7)],{type:'image/png'}),clock:'12:00',level:0,t:1});
  });
  await hit(page,page.locator('#bJournal'),false);
  await expect(page.locator('#jBody .stamp')).toHaveCount(1);
  // Harness only: emulate a busy device by delaying the start of the actual
  // IndexedDB transaction, not by replacing or simulating storage.
  await page.evaluate(()=>{
    const j=(window.__iiv as unknown as {journal:{store:{clear:()=>Promise<unknown>}}}).journal;
    const clear=j.store.clear.bind(j.store);
    j.store.clear=async()=>{await new Promise(r=>setTimeout(r,2000));return clear();};
  });
  await page.locator('#jClear').click();
  await page.locator('#jClear').click();
  await expect(page.locator('#jBody .stamp')).toHaveCount(0);
  await page.reload();
  await page.waitForFunction(()=>(window.__iiv as unknown as Probe|undefined)?.ready===true);
  await page.locator('#go').click();
  await page.evaluate(()=>(window.__iiv as unknown as Probe).pause());
  await hit(page,page.locator('#bJournal'),false);
  expect(await page.locator('#jBody .stamp').count()).toBe(0);
  expect(await page.locator('#jBody .grid img').count()).toBe(0);
});

type ReturnProbe = Probe & {
  journal: import('../../src/journal/journal').Journal;
  asks: {d:{scene:import('../../src/render/ijak-scene').IjakScene}};
  ijak: {state():{playing:boolean}};
  village: {context:import('../../src/village/notes').VillageContext};
  toaster: import('../../src/ui/toast').Toaster;
  returnNotices:{id:string;playing:boolean;phase?:string}[];
};
async function returnState(page:Page) {
  return page.evaluate(async()=>{
    const q=window.__iiv as unknown as ReturnProbe;
    const ids=['haneul','yeonok','doyun'] as const;
    const scene=q.asks.d.scene;
    const path='/src/village/notes.ts';
    const {boardNotes}=await import(path) as typeof import('../../src/village/notes');
    return {
      phases:ids.map(id=>q.journal.villageMemory.asks[id]?.returnPhase??q.journal.villageMemory.asks[id]?.state),
      props:ids.map(id=>scene.group.getObjectByName('village-change-'+id)?.visible),
      stamps:ids.map(id=>q.journal.stamps.all().filter(s=>s.id==='village-ask-'+id).length),
      note5:boardNotes('daeijak',q.village.context).includes(5),
      greeting:q.journal.ijakMemory.greeting?.phase,
      notices:q.returnNotices,
    };
  });
}

test('V4 세 부탁을 함께 마친 귀항에서 인사 뒤에 한 번만 알리고 세 소품과 5번 쪽지를 복원한다',async({page,isMobile})=>{
  test.setTimeout(300_000);
  const errors=await open(page,'?terrain=ijak&preview=village-all');
  const {site,berth}=await placeBoat(page);
  const plaza=await route(page,'ramp-plaza');
  await act(page,isMobile,'walk');
  await walkPoints(page,[...toRamp(site),...plaza]);

  // Seed evidence and completed conversations through the real store. Departures,
  // disembarkations, walking to the plaza, reply and decorations all use game code.
  await page.evaluate(async()=>{
    const q=window.__iiv as unknown as ReturnProbe;
    const j=q.journal;
    const blob=await new Promise<Blob>((resolve,reject)=>document.createElement('canvas').toBlob(b=>b?resolve(b):reject(Error('blob'))));
    await j.addPhoto({vp:'buoy-keunpulan',slot:'low',blob,level:-3,clock:'08:05',t:4});
    await j.answerQuiz({ok:false,pick:'한 번'});
    await j.updateIjak({
      greeting:{revision:j.ijakMemory.version+1,keys:[1,4],gapsMs:[0,425],phase:'waiting'},
      display:{left:{kind:'sketch',tide:'high'},right:{kind:'slot',vp:'buoy-keunpulan',slot:'low'}},
    });
    await j.updateVillage({type:'observeLamp'});
    await j.updateVillage({type:'finishLamp',method:'color'});
    for(const id of ['haneul','yeonok','doyun'] as const)await j.updateVillage({type:'acceptAsk',id,...(id==='yeonok'?{route:'buoy-keunpulan' as const}:{})});
    for(const id of ['doyun','haneul','yeonok'] as const){
      const r=await j.updateVillage({type:'tellAsk',id,revision:j.villageMemory.asks[id]!.revision,stamp:{title:id,clock:'08:05',level:3}});
      if(!r.changed)throw Error('tell failed '+id);
    }
    q.returnNotices=[];
    const queue=q.toaster.queue.bind(q.toaster);
    q.toaster.queue=(message,id,kind)=>{
      if(id==='village-return-changed')q.returnNotices.push({id,playing:!!q.ijak.state().playing,phase:j.ijakMemory.greeting?.phase});
      queue(message,id,kind);
    };
  });
  const initial={phases:Array(3).fill('waiting'),props:[false,false,false],stamps:[1,1,1],greeting:'waiting',note5:false,notices:[]};
  expect(await returnState(page)).toEqual(initial);

  // Reboarding without sailing must leave every request waiting.
  await walkToPier(page,site,berth,plaza);
  await act(page,isMobile,'boat');
  await act(page,isMobile,'walk');
  await walkPoints(page,[...toRamp(site),...plaza]);
  await step(page,12);
  expect(await returnState(page)).toEqual(initial);
  await walkToPier(page,site,berth,plaza);
  await act(page,isMobile,'boat');
  await step(page,300,['KeyW']);
  await expect.poll(()=>returnState(page)).toEqual({...initial,phases:Array(3).fill('away'),greeting:'away'});

  const returned=await placeBoat(page);
  await act(page,isMobile,'walk');
  await expect.poll(()=>returnState(page)).toEqual({...initial,phases:Array(3).fill('landed'),greeting:'away'});
  await walkPoints(page,[...toRamp(returned.site),...plaza]);
  await step(page,12);
  await expect(page.locator('#ijak-reply')).toBeVisible();
  await expect.poll(async()=>{await step(page,2);return (await returnState(page)).notices;}).toEqual([
    {id:'village-return-changed',playing:false,phase:'answered'},
  ]);
  await step(page,100);
  const finished={phases:Array(3).fill('changed'),props:[true,true,true],stamps:[1,1,1],greeting:'answered',note5:true};
  expect(await returnState(page)).toEqual({...finished,notices:[{id:'village-return-changed',playing:false,phase:'answered'}]});
  await page.reload();
  await readyAndPause(page);
  await expect.poll(()=>returnState(page)).toMatchObject(finished);
  await expect(page.locator('#ijak-reply')).toBeHidden();
  expect(errors).toEqual([]);
});

test('V4 연옥의 전시 미리보기 취소·저장과 도윤의 기존 관찰을 주민 앞에서 직접 알린다',async({page,isMobile})=>{
  test.setTimeout(300_000);
  const errors=await open(page,'?terrain=ijak&preview=asks');
  const {site}=await placeBoat(page);
  await act(page,isMobile,'walk');
  await walkPoints(page,[...toRamp(site),...await route(page,'ramp-plaza')]);
  await page.evaluate(async()=>{
    const q=window.__iiv as unknown as ReturnProbe & {renderNow():void};
    const j=q.journal;
    const blob=await new Promise<Blob>((resolve,reject)=>document.createElement('canvas').toBlob(b=>b?resolve(b):reject(Error('blob'))));
    await j.addPhoto({vp:'buoy-keunpulan',slot:'low',blob,level:-3,clock:'08:05',t:4});
    await j.updateIjak({greeting:{revision:j.ijakMemory.version+1,keys:[1,4],gapsMs:[0,425],phase:'waiting'}});
    await j.updateVillage({type:'observeLamp'});
    await j.updateVillage({type:'finishLamp',method:'color'});
    q.stepSim(100,.05);
    q.renderNow();
    q.stepSim(4,.05);
    q.sync();
  });
  const panel=page.locator('#village-ask-panel');
  async function talk(id:'yeonok'|'doyun') {
    await step(page,2);
    const target=page.locator('[data-action="ask-'+id+'"]');
    if(!await target.isVisible()){
      await hit(page,action(page,'more'),isMobile);
      // More holds the action list while the modal input lock is active.
      await step(page,5);
      await expect(page.locator('#ijak-more')).toBeVisible();
    }
    await hit(page,target,isMobile);
    await expect(panel).toBeVisible();
  }
  const press=(name:string)=>hit(page,panel.getByRole('button',{name,exact:true}),isMobile);
  const records=()=>page.evaluate(()=>(window.__iiv as unknown as ReturnProbe).journal.villageMemory.asks);
  const initial=(await memory(page)).display;
  await hit(page,action(page,'more'),isMobile);
  await step(page,5);
  await expect(page.locator('#ijak-more')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ijak-more')).toBeHidden();
  await talk('yeonok');
  await press('다음에요');
  await expect(page.locator('#toast')).toContainText('오늘은 어느 쪽 바다를 걸까요?');
  expect((await records()).yeonok).toBeUndefined();
  await talk('yeonok');
  await press('해 볼게요');
  await press('액자에 걸기');
  await expect(page.locator('#ijak-exhibit-preview img')).toHaveCount(1);
  await hit(page,page.locator('#ijak-close'),isMobile);
  expect((await memory(page)).display).toEqual(initial);
  expect((await records()).yeonok?.state).toBe('accepted');

  await talk('yeonok');
  await press('액자에 걸기');
  await hit(page,page.locator('#ijak-exhibit-apply'),isMobile);
  await expect(page.locator('#ijak-panel')).toBeHidden();
  expect((await memory(page)).display).toMatchObject({right:{kind:'slot',slot:'low',vp:'buoy-keunpulan'}});
  await talk('yeonok');
  await press('결과 알리기');
  await expect.poll(async()=> (await records()).yeonok).toMatchObject({state:'told',returnPhase:'waiting'});
  await press('닫기');
  await talk('doyun');
  await press('해 볼게요');
  await press('결과 알리기');
  await expect.poll(async()=> (await records()).doyun).toMatchObject({state:'told',returnPhase:'waiting'});
  await press('닫기');
  const stamps=await page.evaluate(()=>(window.__iiv as unknown as ReturnProbe).journal.stamps.all()
    .filter(s=>s.id.startsWith('village-ask-')).map(s=>s.id).sort());
  expect(stamps).toEqual(['village-ask-doyun','village-ask-yeonok']);
  expect(errors).toEqual([]);
});
