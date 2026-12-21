import { expect, test, type Locator, type Page } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { PierSite, Berth } from '../../src/world/pier-plan';
import type { SoyaMemory } from '../../src/soya/book';
import type { SoyaLayout } from '../../src/soya/layout';

type Point = {x:number;z:number};
type Probe = {
  ready:boolean;
  clock:{t:number;comp:number;skipping:boolean};
  level:(t:number)=>number;
  setT:(t:number)=>void;
  pause:()=>void;
  stepSim:(n:number,dt:number,keys?:string[])=>void;
  sync:()=>void;
  settings:{set:(s:{sound:boolean;camFollow:boolean;calm:boolean})=>void};
  pierSites:PierSite[];
  play:PlaySession;
  sea:{camera:{fov:number;view:{enabled:boolean}|null}};
  photo:{isOpen:boolean};
  input:{locked:boolean;read:()=>Point};
  journal:{album:unknown[];soyaBook:{memory:SoyaMemory}};
  soya:null|{layout:SoyaLayout|null;controller:{state:()=>{open:boolean;mode:string|null;visitCount:number;ready:boolean};freezeClock:boolean}};
};
test.use({actionTimeout:30_000});

async function open(page:Page,query:string) {
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/'+query);
  await page.waitForFunction(()=>window.__iiv?.ready===true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  // Existing development-only stepping advances the same app simulation; it
  // is not a mock record path. Rendering is paused for software WebGL.
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause();q.clock.comp=0;q.settings.set({sound:false,camFollow:false,calm:true});
  });
  return errors;
}
async function hit(page:Page,loc:Locator,mobile:boolean) {
  await expect(loc).toBeVisible();await expect(loc).toBeEnabled();
  await loc.evaluate(el=>el.scrollIntoView({block:'nearest',inline:'nearest'}));
  const b=await loc.boundingBox();expect(b).not.toBeNull();
  const x=b!.x+b!.width/2,y=b!.y+b!.height/2;
  expect(await loc.evaluate((el,p)=>{const top=document.elementFromPoint(p.x,p.y);return top===el||el.contains(top);},{x,y})).toBe(true);
  if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
}
async function step(page:Page,n:number,keys:string[]=[]) {
  await page.evaluate(({n,keys})=>{const q=window.__iiv as unknown as Probe;q.stepSim(n,.05,keys);q.sync();},{n,keys});
}
async function setT(page:Page,t:number){
  await page.evaluate(t=>{const q=window.__iiv as unknown as Probe;q.setT(t);q.play.refresh();},t);
  await step(page,12);
}
const panel=(page:Page)=>page.locator('#soya-panel');
const action=(page:Page,name:string|RegExp)=>panel(page).getByRole('button',{name,exact:typeof name==='string'});
const memory=(page:Page)=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.soyaBook.memory);
const snapshot=(page:Page)=>page.evaluate(()=>{
  const q=window.__iiv as unknown as Probe,p=q.play;
  return {t:q.clock.t,lv:p.lv,comp:q.clock.comp,mode:p.mode,boat:{x:p.boat.x,z:p.boat.z,h:p.boat.h,v:p.boat.v},person:{x:p.pl.x,z:p.pl.z},
    visits:q.soya?.controller.state().visitCount,version:q.journal.soyaBook.memory.version};
});
function pierPoint(site:PierSite,s:number,t=0):Point{
  return {x:site.root.x+s*site.forward.x+t*site.right.x,z:site.root.z+s*site.forward.z+t*site.right.z};
}
async function approach(page:Page, side:-1|1):Promise<{site:PierSite;berth:Berth;layout:SoyaLayout}>{
  return page.evaluate(side=>{
    const q=window.__iiv as unknown as Probe;
    const site=q.pierSites.find(s=>s.id==='soya-test-pier'),layout=q.soya?.layout;
    if(!site?.ramp||!layout)throw Error('검수된 소야도 시험 잔교와 동선이 필요합니다');
    const berth=site.berths.find(b=>b.enabled&&b.side===side);
    if(!berth)throw Error('두 면 모두 필요합니다');
    // This is permitted dev-only initial pose and tide injection. The real
    // game still validates time horizon, hull, departure, side and action.
    for(let i=0;i<16*24*60;i++){
      const t=1.13+i/60;
      if(Array.from({length:6},(_,j)=>q.level(t+j/60)).some(v=>v<berth.minWater||v>berth.maxWater))continue;
      q.setT(t);Object.assign(q.play.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});q.play.refresh();
      if(q.play.evalAct()!=='land'||q.play.pierAssessment()?.berth.side!==side)continue;
      q.sync();return {site,berth,layout};
    }
    throw Error('실제 하선 조건을 충족하는 물때 없음');
  },side);
}
async function walk(page:Page,points:Point[]){
  const result=await page.evaluate(points=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    for(const target of points){
      for(let i=0;i<1300;i++){
        const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);
        if(d<.06)break;
        p.pl.yaw=Math.atan2(dx,dz);
        p.update(Math.min(.05,d/2.8),{x:0,y:1},0);
        if(p.missedOpen)break;
      }
      if(p.missedOpen||Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>.13)return {ok:false,target,person:{x:p.pl.x,z:p.pl.z},support:p.walkSupport};
    }
    q.stepSim(12,.05);q.sync();return {ok:true};
  },points);
  expect(result.ok,JSON.stringify(result)).toBe(true);
}
async function recordShorebird(page:Page,mobile:boolean){
  await hit(page,page.locator('#soya-context').getByRole('button',{name:'여기서 지켜보기'}),mobile);
  await expect(panel(page)).toHaveAttribute('data-mode','observe');
  await step(page,80);
  const candidate=panel(page).locator('.sy-target-list').getByRole('button',{name:/작은 물새|세 갈래 발자국|현장 흔적판/}).first();
  await hit(page,candidate,mobile);
  await expect(panel(page)).toHaveAttribute('data-mode','review');
  await hit(page,action(page,'도감에 기록하기'),mobile);
  await expect(panel(page)).toHaveAttribute('data-mode','book');
}
async function closePanel(page:Page,mobile:boolean){
  await hit(page,action(page,/^(닫기|그만 보기)$/),mobile);
  await expect(panel(page)).toBeHidden();
  await step(page,10);
}

test('미검수 소야도는 개발 시험 단추 없이 일반 해변 하선과 시험 선석이 닫혀 있다',async({page})=>{
  const errors=await open(page,'?terrain=deokjeok&soya=0');
  const state=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.setT(6.13);
    // Probe on the trial coast by a possible beach landing, not opening any
    // unreviewed real coast. Programmatic positions are development only.
    Object.assign(q.play.boat,{x:587,z:111,v:0,grounded:false,anchored:false,push:null});
    q.play.refresh();
    return {trial:q.pierSites.some(p=>p.id==='soya-test-pier'),soya:!!q.soya,
      beach:q.play.canBeachLand(),act:q.play.evalAct()};
  });
  expect(state).toEqual({trial:false,soya:false,beach:false,act:null});
  await expect(page.locator('#soya-context')).toBeHidden();
  expect(errors).toEqual([]);
});

test('현장 접근 검토 전 읽기 예시만 제공하며 비교·손잡이는 실제 기록과 시간을 바꾸지 않는다',async({page,isMobile})=>{
  const errors=await open(page,'?terrain=deokjeok');
  await step(page,12);
  expect(await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;return {layout:!!q.soya?.layout,pier:q.pierSites.some(p=>p.id==='soya-test-pier')};})).toEqual({layout:false,pier:false});
  await hit(page,page.locator('#bJournal'),isMobile);
  await hit(page,page.getByRole('button',{name:'소야도 · 그림도감',exact:true}),isMobile);
  await expect(panel(page)).toHaveAttribute('data-mode','book');
  await hit(page,action(page,'예시 그림 보기'),isMobile);
  await expect(panel(page)).toHaveAttribute('data-mode','compare');
  await expect(panel(page).getByText('하늘의 예시 · 연습 (방문 기록에 저장하지 않아요)')).toBeVisible();
  await page.evaluate(()=>{(window.__iiv as unknown as Probe).clock.comp=60;});
  const before=await snapshot(page);
  await hit(page,action(page,'두 장 포개기'),isMobile);
  await hit(page,action(page,'이번만'),isMobile);
  await hit(page,action(page,'지난번만'),isMobile);
  await step(page,80,['KeyW']);
  expect(await snapshot(page)).toEqual(before);
  expect((await memory(page)).pages).toEqual([]);
  await closePanel(page,isMobile);
  expect((await snapshot(page)).t).toBeGreaterThan(before.t);
  expect(errors).toEqual([]);
});

test('시험 잔교 하선·실제 보행·두 물때 기록·비교 시계 불변·시점 복원 및 동일 면 재승선',async({page,isMobile})=>{
  test.setTimeout(300_000);
  const errors=await open(page,'?terrain=deokjeok&soya=1');
  const {site,berth,layout}=await approach(page,-1);
  await hit(page,page.locator('#act'),isMobile);
  await step(page,8);
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe('walk');
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mooring?.berth.side)).toBe(-1);
  const toGround=[pierPoint(site,site.len-3),pierPoint(site,0),pierPoint(site,-site.ramp!.length/2),
    ...site.ramp!.inlandPath.map(p=>pierPoint(site,p.s,p.t))];
  const via=[layout.points.P,layout.points.D];
  await walk(page,[...toGround,...via]);
  await setT(page,2.13);
  await expect(page.locator('#soya-context')).toBeVisible();

  // Open the binoculars, zoom, try conflicting hotkeys, and close. No free
  // photo, motion, or camera residue should survive.
  const cameraBefore=await page.evaluate(()=>(window.__iiv as unknown as Probe).sea.camera.fov);
  await hit(page,page.locator('#soya-context').getByRole('button',{name:'여기서 지켜보기'}),isMobile);
  await hit(page,action(page,'4배'),isMobile);await step(page,10);
  await page.keyboard.press('KeyF');await page.keyboard.press('KeyV');await page.keyboard.press('KeyJ');
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).photo.isOpen)).toBe(false);
  await closePanel(page,isMobile);
  const cameraAfter=await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;return {fov:q.sea.camera.fov,offset:q.sea.camera.view?.enabled??false,locked:q.input.locked};});
  expect(cameraAfter).toEqual({fov:cameraBefore,offset:false,locked:false});

  await recordShorebird(page,isMobile);
  let m=await memory(page);
  expect(m.pages).toHaveLength(1);expect(m.pages[0].samples).toHaveLength(1);
  expect(m.pages[0].samples[0].heightMm).toBe(Math.round(await page.evaluate(()=>(window.__iiv as unknown as Probe).level(2.13)*1000)));
  expect(m.pages[0].samples[0].waterlineY).toHaveLength(33);
  await closePanel(page,isMobile);

  // Explicitly change DEV fixture tide for second observation; not a claim
  // about natural travel time or production tide editing.
  await setT(page,11.13);
  await recordShorebird(page,isMobile);
  m=await memory(page);
  expect(m.pages).toHaveLength(1);expect(m.pages[0].samples).toHaveLength(2);
  expect(m.pages[0].pair).not.toBeNull();
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).journal.album.length)).toBe(0);
  await hit(page,action(page,'두 장 포개기'),isMobile);
  await hit(page,action(page,'기본 짝으로 바로 보기'),isMobile);
  await expect(panel(page)).toHaveAttribute('data-mode','compare');
  await page.evaluate(()=>{(window.__iiv as unknown as Probe).clock.comp=60;});
  const before=await snapshot(page);
  const slider=panel(page).getByRole('slider');
  if(!await slider.count()) await hit(page,action(page,'두 장 포개기'),isMobile);
  await slider.focus();await slider.press('Home');await slider.press('End');
  await step(page,100,['ArrowUp']);
  expect(await snapshot(page)).toEqual(before);
  await closePanel(page,isMobile);
  expect((await snapshot(page)).t).toBeGreaterThan(before.t);
  await page.evaluate(()=>{(window.__iiv as unknown as Probe).clock.comp=0;});
  // The round-trip uses the same path and same berth in a safe water window.
  await setT(page,11.13);
  await walk(page,[layout.points.P,...toGround.slice().reverse(),berth.foot]);
  await expect(page.locator('#act')).toBeEnabled();
  await hit(page,page.locator('#act'),isMobile);
  await step(page,8);
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe('boat');
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mooring)).toBeNull();
  expect(errors).toEqual([]);
});
