import { expect, test, type Page, type Locator } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { Berth, PierSite, Side, XZ } from '../../src/world/pier-plan';
import type { SeungbongLayout, SeungbongNode } from '../../src/seungbong/layout';
import type { SeungbongMemory } from '../../src/seungbong/memory';

type Probe = {
  ready: boolean; play: PlaySession; pierSites: PierSite[];
  clock: { comp: number }; settings: {set(v: object): void};
  level(t: number): number; setT(t: number): void; sync(): void;
  input: {camYaw:number};
  pause(): void; stepSim(n: number, dt: number, keys?: string[]): void;
  journal: {seungbongMemory: SeungbongMemory};
  seungbong: {layout: SeungbongLayout; state?: () => unknown} | null;
};

const id = 'seungbong-pier';
function at(site: PierSite, s: number, t=0): XZ {
  return {x:site.root.x+s*site.forward.x+t*site.right.x,z:site.root.z+s*site.forward.z+t*site.right.z};
}

function rampPath(site: PierSite): XZ[] {
  return [at(site,site.len-3),at(site,0),at(site,-site.ramp!.length/2),...site.ramp!.inlandPath.map(p=>at(site,p.s,p.t))];
}

async function open(page: Page) {
  const errors: string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{if(m.type()==='warning'&&/승봉도.*보류/.test(m.text()))errors.push(m.text());});
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r=>r.abort());
  await page.goto('/?seungbong=1');
  try {
    await page.waitForFunction(() => (window.__iiv as unknown as Probe | undefined)?.ready === true);
  } catch (e) { throw new Error('월드 준비 실패: '+errors.join(' | '),{cause:e}); }
  await page.locator('#go').click();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe; q.pause(); q.clock.comp=0;
    q.settings.set({sound:false,calm:true,bigText:true,camFollow:false,lever:false});
  });
  expect(await page.evaluate(()=>!!(window.__iiv as unknown as Probe).seungbong), errors.join(' | ')).toBe(true);
  return errors;
}

async function tap(page: Page, target: Locator, mobile: boolean) {
  await expect(target).toBeVisible();
  await expect(target).toBeEnabled();
  await target.evaluate(el=>el.scrollIntoView({block:'nearest',inline:'nearest'}));
  const rect=await target.boundingBox();
  expect(rect).not.toBeNull();
  const pt={x:rect!.x+rect!.width/2,y:rect!.y+rect!.height/2};
  expect(await target.evaluate((el,p)=>{
    const top=document.elementFromPoint(p.x,p.y);
    return top===el||el.contains(top);
  },pt)).toBe(true);
  if(mobile)await page.touchscreen.tap(pt.x,pt.y);
  else await page.mouse.click(pt.x,pt.y);
}

async function step(page: Page, n: number, keys: string[]=[]){
  await page.evaluate(({n,keys})=>{
    const q=window.__iiv as unknown as Probe;
    q.stepSim(n,.05,keys);q.sync();
  },{n,keys});
}

async function placeBoat(page: Page, side: Side): Promise<{site:PierSite;berth:Berth}> {
  return page.evaluate(({id,side})=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    const site=q.pierSites.find(v=>v.id===id);
    const berth=site?.berths.find(b=>b.side===side&&b.enabled);
    if(!site?.ramp||!berth)throw Error('승봉도 해당 선석 또는 경사로 없음: '+side);
    // Use only a DEV starting pose. The actual land action is invoked through HUD.
    for(let i=0;i<16*24*60;i++){
      const t=1.13+i/60;
      if(Array.from({length:6},(_,j)=>q.level(t+j/60)).some(v=>v<berth.minWater||v>berth.maxWater))continue;
      q.clock.comp=0;q.setT(t);
      Object.assign(p.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});
      p.mode='boat';p.refresh();
      const assessment=p.pierAssessment();
      if(p.evalAct()!=='land'||assessment?.berth?.pierId!==id||assessment.berth.side!==side)continue;
      q.sync();
      return {site,berth};
    }
    throw Error('실제 하선 가능 자세/시각을 찾지 못함: '+side);
  },{id,side});
}

async function act(page: Page,mobile:boolean,mode:'walk'|'boat'){
  await tap(page,page.locator('#act'),mobile);
  await step(page,8);
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe(mode);
}

async function walk(page: Page, points: XZ[]){
  const result=await page.evaluate(waypoints=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    for(const target of waypoints){
      for(let i=0;i<1200;i++){
        const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);
        if(d<.06)break;
        p.pl.yaw=Math.atan2(dx,dz);
        // Every metre passes through the real frame pipeline so visit continuity is measured.
        q.input.camYaw=0;
        q.stepSim(1,Math.min(.05,d/2.8),['KeyW']);
        if(p.missedOpen)break;
      }
      if(p.missedOpen||Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>.13)
        return{ok:false,target,actual:{x:p.pl.x,z:p.pl.z},missed:p.missedOpen};
    }
    q.stepSim(12,.05);q.sync();return{ok:true};
  },points);
  expect(result.ok,JSON.stringify(result)).toBe(true);
}

async function route(page:Page, from:SeungbongNode,to:SeungbongNode):Promise<XZ[]>{
  return page.evaluate(({from,to})=>{
    const layout=(window.__iiv as unknown as Probe).seungbong!.layout;
    const r=layout.routes.find(v=>v.from===from&&v.to===to||v.from===to&&v.to===from);
    if(!r)throw Error('승인된 통로 없음: '+from+' → '+to);
    return r.from===from?r.points:r.points.slice().reverse();
  },{from,to});
}

async function memory(page:Page){
  return page.evaluate(()=>(window.__iiv as unknown as Probe).journal.seungbongMemory);
}

async function toShelter(page:Page,site:PierSite){
  await walk(page,[...rampPath(site),...await route(page,'ramp','shelter')]);
}
async function returnBerth(page:Page,site:PierSite,berth:Berth){
  await walk(page,[...await route(page,'shelter','ramp'),...rampPath(site).reverse(),berth.foot]);
  const assessment=await page.evaluate(()=>{
    const p=(window.__iiv as unknown as Probe).play;
    return {id:p.mooring?.berth.pierId,side:p.mooring?.berth.side,ready:p.evalAct()};
  });
  expect(assessment).toEqual({id,side:berth.side,ready:'board'});
}

test('승봉도 양쪽 선석 실제 하선→쉼터→원래 발판으로 왕복, 해변 스위치 일치',async({page,isMobile})=>{
  test.setTimeout(240_000);
  const errors=await open(page);
  const initial=await page.evaluate(()=>{
    const layout=(window.__iiv as unknown as Probe).seungbong!.layout;
    return {open:layout.longTrailOpen,routes:layout.routes.length};
  });
  expect(initial.open).toBe(process.env.VITE_SEUNGBONG_WALKWAY!=='0');
  expect(initial.routes).toBeGreaterThanOrEqual(3);
  for(const side of [-1,1] as const){
    const {site,berth}=await placeBoat(page,side);
    await act(page,isMobile,'walk');
    expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mooring?.berth.side)).toBe(side);
    // Shelter activity may not overlay the original board action on the ladder.
    await expect(page.locator('#seungbong-action')).toBeHidden();
    await toShelter(page,site);
    await expect(page.locator('#seungbong-action')).toBeVisible();
    await returnBerth(page,site,berth);
    await expect(page.locator('#seungbong-action')).toBeHidden();
    await act(page,isMobile,'boat');
  }
  expect(errors).toEqual([]);
});

test('승봉도 무음 첫 보관, 즉시 재하선 무효 및 실제 출항 뒤 재입항',async({page,isMobile})=>{
  test.setTimeout(240_000);
  const errors=await open(page);
  const {site,berth}=await placeBoat(page,-1);
  await act(page,isMobile,'walk');
  await toShelter(page,site);
  await step(page,12);
  await tap(page,page.locator('#seungbong-action'),isMobile);
  if(await page.locator('#seungbong-capture').isVisible()){
    await tap(page,page.locator('#seungbong-capture'),isMobile);
  }
  await expect(page.locator('#seungbong-panel')).toBeVisible();
  await tap(page,page.locator('#seungbong-save'),isMobile);
  await expect.poll(async()=> (await memory(page)).cards.length).toBe(1);
  const first=(await memory(page)).cards[0];
  expect(first.phase).toBe('waiting');
  if(await page.locator('#seungbong-panel').isVisible())await tap(page,page.locator('#seungbong-cancel'),isMobile);

  await returnBerth(page,site,berth);
  await act(page,isMobile,'boat');
  await act(page,isMobile,'walk');
  await toShelter(page,site);
  expect((await memory(page)).cards[0].phase).toBe('waiting');

  await returnBerth(page,site,berth);
  await act(page,isMobile,'boat');
  await step(page,350,['KeyW']);
  const departure=await page.evaluate(({x,z})=>{
    const p=(window.__iiv as unknown as Probe).play;
    return {distance:Math.hypot(x-p.boat.x,z-p.boat.z),grounded:p.boat.grounded};
  },berth.boat);
  expect(departure.distance).toBeGreaterThan(65);
  expect(departure.grounded).toBe(false);
  await expect.poll(async()=> (await memory(page)).cards[0].phase).toBe('away');

  const returned=await placeBoat(page,1);
  await act(page,isMobile,'walk');
  expect((await memory(page)).cards[0].phase).toBe('away');
  await toShelter(page,returned.site);
  await expect.poll(async()=> (await memory(page)).cards[0].phase).toBe('ready');
  // This clicks and walks again rather than synthesizing a visit transition.
  await walk(page,[...await route(page,'shelter','workshop'),...await route(page,'workshop','stage')]);
  await step(page,210);
  await expect.poll(async()=> (await memory(page)).cards[0].phase).toBe('answered');
  const answered=(await memory(page)).cards[0];
  expect([13,14,15]).toContain(answered.bellBeat);
  expect(answered.recipe).toEqual(first.recipe);
  await step(page,240);
  expect((await memory(page)).cards[0].bellBeat).toBe(answered.bellBeat);
  expect(errors).toEqual([]);
});
