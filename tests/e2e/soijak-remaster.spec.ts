import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { PierSite, Berth } from '../../src/world/pier-plan';
import type { SoijakLayout } from '../../src/soijak/layout';
import type { SoijakMemory } from '../../src/soijak/memory';

type Point = { x: number; z: number };
type Probe = {
  ready:boolean; play:PlaySession; pierSites:PierSite[]; clock:{ t:number; comp:number };
  settings:{set:(v:{ sound?:boolean; camFollow?:boolean; calm?:boolean; lever?:boolean })=>void};
  level:(t:number)=>number; setT:(t:number)=>void; pause:()=>void; sync:()=>void;
  renderNow:()=>void; input:{camYaw:number}; stepSim:(n:number,dt:number,keys?:string[])=>void;
  soijak?: {layout:SoijakLayout;state:()=>{spots?:Record<string,Point>;placements:Record<string,{action:Point}|null>;actions:string[]}};
  journal:{soijakMemory:SoijakMemory};
};
const point=(site:PierSite,s:number,t=0):Point=>({
  x:site.root.x+s*site.forward.x+t*site.right.x,z:site.root.z+s*site.forward.z+t*site.right.z,
});
const ramp=(site:PierSite)=>[
  point(site,0),point(site,-site.ramp!.length/2),
  ...site.ramp!.inlandPath.map(({s,t})=>point(site,s,t)),
];
const memory=(page:Page)=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.soijakMemory);
const action=(page:Page,name:string)=>page.locator('#soijak-context [data-action="'+name+'"]');
const panel=(page:Page)=>page.locator('#soijak-panel');
const step=(page:Page,n:number,keys:string[]=[])=>page.evaluate(({n,keys})=>{
  const q=window.__iiv as unknown as Probe;q.stepSim(n,.05,keys);q.sync();
},{n,keys});

async function start(page:Page){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  let navigations=0;
  const onNavigation=(frame:import('@playwright/test').Frame)=>{if(frame===page.mainFrame())navigations++;};
  page.on('framenavigated',onNavigation);
  await page.goto('/',{waitUntil:'domcontentloaded'});
  // Keep the real DOM start button, but stop drawing before pressing it. The
  // pre-existing development hook keeps physics/controller sequencing intact.
  // Retry only a confirmed Vite reload, never a failed in-game action.
  try {
    for(let attempt=0;attempt<2;attempt++){
      await page.waitForFunction(()=>(window.__iiv as unknown as Probe|undefined)?.ready);
      const before=navigations;
      await page.evaluate(()=>{
        const q=window.__iiv as unknown as Probe;q.pause();
        q.settings.set({sound:false,camFollow:false,calm:true,lever:false});
        q.clock.comp=0; // Hold the same water level for both real journeys.
      });
      await page.locator('#go').click();
      try {await expect(page.locator('#start')).toBeHidden({timeout:20_000});break;}
      catch(error){if(attempt===1||navigations===before)throw error;}
    }
  } finally {page.off('framenavigated',onNavigation);}
  expect(await page.evaluate(()=>!!(window.__iiv as unknown as Probe).soijak),'verified Soijak layout is present').toBe(true);
}
/** Only initial berth and water level are supplied. All later positions come from movement. */
async function initialBerth(page:Page){
  return page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    const site=q.pierSites.find(s=>s.id==='soijak-pier');
    if(!site?.ramp)throw Error('Missing verified Soijak ramp');
    for(const berth of site.berths.filter(b=>b.enabled)){
      for(let i=0;i<16*24*60;i++){
        const time=1.13+i/60;
        if(Array.from({length:6},(_,j)=>q.level(time+j/60)).some(v=>v<berth.minWater||v>berth.maxWater))continue;
        q.setT(time);
        Object.assign(p.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});
        p.mode='boat';p.refresh();
        if(p.evalAct()==='land'&&p.pierAssessment()?.berth?.pierId===site.id){q.sync();return{site,berth,time};}
      }
    }
    throw Error('No normal berth and usable water level');
  });
}
async function act(page:Page,mode:'walk'|'boat'){
  await page.locator('#act').click();
  await step(page,8);
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe(mode);
}
/** Aim the camera using the dev input's normal drag delta and advance through the real main/frame path. */
async function walk(page:Page,points:Point[]){
  const result=await page.evaluate(waypoints=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    for(const to of waypoints){
      for(let n=0;n<1500;n++){
        const dx=to.x-p.pl.x,dz=to.z-p.pl.z,d=Math.hypot(dx,dz);
        if(d<.07)break;
        q.input.camYaw+=Math.atan2(dx,dz)-p.plAngle;
        q.stepSim(1,Math.min(.05,d/2.8),['KeyW']);
        if(p.missedOpen)break;
      }
      if(p.missedOpen||Math.hypot(to.x-p.pl.x,to.z-p.pl.z)>.14)
        return{ok:false,to,at:p.at,support:p.walkSupport,missed:p.missedOpen};
    }
    q.stepSim(2,.05);q.sync();return{ok:true,at:p.at};
  },points);
  expect(result.ok,JSON.stringify(result)).toBe(true);
}
async function path(page:Page,...ids:string[]):Promise<Point[]>{
  return page.evaluate(ids=>{
    const layout=(window.__iiv as unknown as Probe).soijak!.layout;
    return ids.flatMap(id=>{
      const r=layout.routes.find(r=>r.id===id); if(!r)throw Error('Missing route '+id);
      return r.points;
    });
  },ids);
}
async function walkToPier(page:Page,site:PierSite,berth:Berth,fromPlaza:Point[]){
  await walk(page,[...fromPlaza.slice().reverse(),...ramp(site).slice().reverse(),point(site,site.len-3),berth.foot]);
}
async function approachByReverse(page:Page,berth:Berth){
  // The initial berth heading is outward. Re-enter on the same surveyed line
  // in reverse, braking with forward throttle; no write to boat pose/velocity.
  const result=await page.evaluate(origin=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    const fx=Math.sin(origin.h),fz=Math.cos(origin.h);
    for(let i=0;i<2400;i++){
      const b=p.boat, dx=b.x-origin.x,dz=b.z-origin.z,along=dx*fx+dz*fz;
      if(p.evalAct()==='land'&&p.pierAssessment()?.berth?.pierId==='soijak-pier'){
        q.sync();return{ok:true,along,speed:b.v,frames:i};
      }
      let keys:string[];
      if(along>2.0)keys=['KeyS'];
      else if(b.v<-.55)keys=['KeyW'];
      else if(along>.32)keys=['KeyS'];
      else if(along<-.25)keys=['KeyW'];
      else keys=[];
      q.stepSim(1,.05,keys);
      if(p.missedOpen)break;
    }
    q.sync();return{ok:false,boat:{...p.boat},assessment:p.pierAssessment(),at:p.at};
  },berth.boat);
  expect(result.ok,JSON.stringify(result)).toBe(true);
  return result;
}

async function report(info:TestInfo,name:string,data:unknown){
  console.log('[Soijak journey]',name,JSON.stringify(data));
  await info.attach(name,{body:JSON.stringify(data,null,2),contentType:'application/json'});
}

test('소이작도 엽서와 실제 두 번째 재하선, 미개봉 편지·명시 읽음 저장',async({page},info)=>{
  test.skip(info.project.name!=='desktop','이번 실제 왕복 및 저장 검사는 데스크톱에서 시작한다.');
  test.setTimeout(280_000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await start(page);console.log('[Soijak journey] entered real game');
  const {site,berth,time}=await initialBerth(page);
  await report(info,'initial-berth',{site:site.id,berth,time});
  await act(page,'walk');console.log('[Soijak journey] first landing');
  const plaza=await path(page,'ramp-harbor','harbor-plaza');
  const studio=await path(page,'plaza-flowers','flowers-studio');
  await walk(page,[point(site,site.len-3),...ramp(site),...plaza,...studio]);
  if(!await action(page,'editor').isVisible()){
    const spot=await page.evaluate(()=>{const s=(window.__iiv as unknown as Probe).soijak!.state();return s.spots?.studio??s.placements.table?.action??s.placements.studio?.action??null;});
    if(spot)await walk(page,[spot]);
  }
  console.log('[Soijak journey] editor action reached');
  await action(page,'editor').click();
  await expect(panel(page)).toBeVisible();
  await panel(page).getByRole('button',{name:'솔잎',exact:true}).click();
  for(let i=0;i<5;i++)await panel(page).getByRole('button',{name:'다음',exact:true}).click();
  await panel(page).getByRole('button',{name:'엽서 저장',exact:true}).click();
  await expect.poll(async()=> (await memory(page)).reply?.phase).toBe('waiting');
  expect((await memory(page)).cards).toHaveLength(1);
  expect((await memory(page)).placements.rack).toBeNull();
  await panel(page).getByRole('button',{name:'그림대에 꽂기',exact:true}).click();
  await panel(page).getByRole('button',{name:'오른쪽',exact:true}).click();
  await panel(page).getByRole('button',{name:'여기에 꽂기',exact:true}).click();
  await expect(panel(page)).toBeHidden();
  expect((await memory(page)).placements.rack).toEqual({cardId:'s1',face:'cover',clip:'right'});
  await report(info,'saved',await memory(page));
  await walk(page,studio.slice().reverse());
  // Immediate re-landing is insufficient to make an answer.
  await walkToPier(page,site,berth,plaza);await act(page,'boat');await act(page,'walk');
  await walk(page,[point(site,site.len-3),...ramp(site),...plaza]);await step(page,12);
  expect((await memory(page)).reply?.phase).toBe('waiting');
  expect((await memory(page)).letters).toHaveLength(0);
  // The same surveyed boat line is followed under actual forward control.
  await walkToPier(page,site,berth,plaza);await act(page,'boat');
  await step(page,300,['KeyW']);
  const departure=await page.evaluate(origin=>{
    const p=(window.__iiv as unknown as Probe).play;
    return{distance:Math.hypot(p.boat.x-origin.x,p.boat.z-origin.z),boat:{...p.boat}};
  },berth.boat);
  await report(info,'physical-departure',departure);
  expect(departure.distance).toBeGreaterThan(65);
  expect(departure.boat.grounded).toBe(false);
  await expect.poll(async()=> (await memory(page)).reply?.phase).toBe('away');
  // No second teleport: actual reverse throttle and normal landing.
  await report(info,'physical-return',await approachByReverse(page,berth));
  await act(page,'walk');
  expect((await memory(page)).letters).toHaveLength(0);
  await walk(page,[point(site,site.len-3),...ramp(site),...plaza]);await step(page,12);
  await expect.poll(async()=> (await memory(page)).reply?.phase).toBe('delivered');
  const delivered=await memory(page);
  expect(delivered.letters).toEqual([{id:'s1-r1',cardId:'s1',revision:1,bookmark:'pine',template:'pine',read:false}]);
  expect(delivered.cards[0].answeredRevision).toBe(1);
  await report(info,'delivered',delivered);
  if(!await action(page,'mail').isVisible()){
    const spot=await page.evaluate(()=>{const s=(window.__iiv as unknown as Probe).soijak!.state();return s.spots?.mailbox??s.placements.mailbox?.action??null;});
    if(spot)await walk(page,[spot]);
  }
  await action(page,'mail').click();
  await panel(page).getByRole('button',{name:/새 편지 · 바람이 남긴 자리/}).click();
  await expect(panel(page).getByText('솔잎 옆에 작은 배 한 척 그려 두었어요.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page).getByRole('button',{name:/새 편지 · 바람이 남긴 자리/})).toBeVisible();
  expect((await memory(page)).letters[0].read).toBe(false);
  await panel(page).getByRole('button',{name:/새 편지 · 바람이 남긴 자리/}).click();
  await panel(page).getByRole('button',{name:'읽었어요',exact:true}).click();
  await expect.poll(async()=> (await memory(page)).letters[0].read).toBe(true);
  await page.reload();
  await page.waitForFunction(()=>(window.__iiv as unknown as Probe|undefined)?.ready);
  expect((await memory(page)).cards[0].answeredRevision).toBe(1);
  expect((await memory(page)).letters.map(l=>({id:l.id,read:l.read}))).toEqual([{id:'s1-r1',read:true}]);
  await report(info,'restored-after-reload',await memory(page));
  expect(errors).toEqual([]);
});
