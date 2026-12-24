import {expect,test,type Page} from '@playwright/test';
import type {PlaySession} from '../../src/play/session';
import type {PierSite} from '../../src/world/pier-plan';
import type {Journal} from '../../src/journal/journal';
import type {DeokjeokLayout} from '../../src/deokjeok/layout';
import {MUNGAP_POINTS} from '../../src/mungap/layout';

type Pt={x:number;z:number};
interface Probe {
  ready:boolean;play:PlaySession;pierSites:PierSite[];journal:Journal;clock:{comp:number};
  pause():void;stepSim(n:number,dt:number,keys?:string[]):void;sync():void;setT(t:number):void;
  level(t:number):number;deokjeok?:{layout:DeokjeokLayout};
  settings:{set(value:{sound:boolean;calm:boolean;camFollow:boolean}):void};
}
const btn=(p:Page,id:string)=>p.locator('#mungapPanel [data-mg-action="'+id+'"]');
const loc=(s:PierSite,n:number,t=0):Pt=>({x:s.root.x+n*s.forward.x+t*s.right.x,z:s.root.z+n*s.forward.z+t*s.right.z});
const ramp=(s:PierSite)=>[loc(s,0),loc(s,-s.ramp!.length/2),...s.ramp!.inlandPath.map(p=>loc(s,p.s,p.t))];
async function start(page:Page){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?terrain=deokjeok&deokjeok=0');
  await page.waitForFunction(()=>!!window.__iiv?.ready);
  await page.locator('#go').click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.pause();q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false});});
}
async function prepare(page:Page,id:string){
  return page.evaluate(id=>{
    const q=window.__iiv as unknown as Probe,p=q.play,site=q.pierSites.find(p=>p.id===id),berth=site?.berths.find(b=>b.enabled&&b.side===-1);
    if(!site?.ramp||!berth)throw Error('no validated game-only berth: '+id);
    for(let n=0;n<20000;n++){
      const t=1.13+n/60;
      if(Array.from({length:11},(_,i)=>q.level(t+i/120)).some(y=>y<berth.minWater||y>berth.maxWater))continue;
      q.setT(t);Object.assign(p.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});p.mode='boat';p.refresh();
      if(p.evalAct()==='land'&&p.pierAssessment()?.berth?.pierId===id){q.sync();return {site,berth};}
    }
    throw Error('no tide window');
  },id);
}
async function act(page:Page,mode:'boat'|'walk'){
  await expect(page.locator('#act')).toBeEnabled();await page.locator('#act').click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(8,.05);q.sync();});
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe(mode);
}
async function walk(page:Page,points:Pt[]){
  const result=await page.evaluate(points=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    for(const target of points){
      for(let i=0;i<1600;i++){
        const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);if(d<.06)break;
        p.pl.yaw=Math.atan2(dx,dz);p.update(Math.min(.05,d/2.8),{x:0,y:1},0);
        if(p.missedOpen)break;
      }
      if(Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>.13||p.missedOpen)return {ok:false,target,position:{x:p.pl.x,z:p.pl.z}};
    }
    q.stepSim(3,.05);q.sync();return {ok:true};
  },points);
  expect(result.ok,JSON.stringify(result)).toBe(true);
}
test('physical fictional Mungap landing, on-site pottery, one flower slot and return to same berth',async({page},info)=>{
  test.skip(info.project.name!=='desktop'||process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0','통합 육상 검수 데스크톱');
  test.setTimeout(300_000);
  await start(page);
  const {site,berth}=await prepare(page,'mungap-test-pier');
  await act(page,'walk');
  await walk(page,[loc(site,site.len-3),...ramp(site),MUNGAP_POINTS.I,MUNGAP_POINTS.B,MUNGAP_POINTS.O]);
  const entry=page.locator('#mungapWorkshop');
  await expect(entry).toHaveText(/가상 문갑 공방/);await entry.click();
  await expect(page.locator('#mungapPanel')).toBeVisible();
  for(const id of ['start','next-glaze','next-motif','next-plant','plant','water','skip','save'])await btn(page,id).click();
  await expect.poll(()=>page.evaluate(async()=> (await (window.__iiv as unknown as Probe).journal.loadArchipelago()).owners.mungap.firstWorkDone)).toBe(true);
  await btn(page,'close').click();
  await walk(page,[MUNGAP_POINTS.B]);
  await expect(entry).toHaveText(/가상 바다 벤치/);await entry.click();
  await expect(btn(page,'slot-bench')).toBeVisible();await expect(btn(page,'slot-fork')).toHaveCount(0);
  await btn(page,'choose-slot').click();await btn(page,'send').click();
  await expect.poll(()=>page.evaluate(async()=> (await (window.__iiv as unknown as Probe).journal.loadArchipelago()).owners.mungap.gifts[0]?.slot)).toBe('bench');
  await btn(page,'close').click();
  // Actual land position gates G/B; the garden uses loaded game height.
  await walk(page,[MUNGAP_POINTS.O,MUNGAP_POINTS.G,MUNGAP_POINTS.A]);
  await expect(page.locator('#mungapTools')).toBeVisible();
  await page.keyboard.press('g');
  await expect(page.locator('#mungapLifePanel')).toBeVisible();
  const life=(id:string)=>page.locator('#mungapLifePanel [data-mgl-action="'+id+'"]');
  await life('starter-beds').click();await expect(life('save-garden')).toBeEnabled();await life('save-garden').click();
  await expect.poll(()=>page.evaluate(async()=> (await (window.__iiv as unknown as Probe).journal.loadArchipelago()).owners.mungap.placements.length)).toBe(2);
  await life('close').click();await expect(page.locator('#mungapLifePanel')).not.toBeVisible();await btn(page,'close').click();
  await page.keyboard.press('b');await expect(btn(page,'inventory-select')).toBeVisible();await btn(page,'close').click();
  await walk(page,[MUNGAP_POINTS.G,MUNGAP_POINTS.O,MUNGAP_POINTS.B,MUNGAP_POINTS.I,...ramp(site).reverse(),loc(site,site.len-3),berth.foot]);
  await act(page,'boat');
});
test('physical fictional Deokjeok bicycle mount, pedal forward, stop and dismount',async({page},info)=>{
  test.skip(info.project.name!=='desktop'||process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0','통합 육상 검수 데스크톱');
  test.setTimeout(300_000);
  await start(page);
  const layout=await page.evaluate(()=> (window.__iiv as unknown as Probe).deokjeok?.layout);
  expect(layout).toBeTruthy();
  const {site}=await prepare(page,'deokjeok-pier');await act(page,'walk');
  await walk(page,[loc(site,site.len-3),...ramp(site),layout!.zones.I,layout!.zones.W]);
  await page.evaluate(({x,z})=>{const q=window.__iiv as unknown as Probe;q.play.plAngle=Math.atan2(x-q.play.pl.x,z-q.play.pl.z);q.stepSim(2,.05);},layout!.zones.D);
  const bike=page.locator('#deokjeokBikeAction');await expect(bike).toHaveText('가상 자전거 연습');await bike.click();
  const displacement=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,p=q.play,old={...p.pl};
    q.stepSim(30,.05,['ArrowUp']);return Math.hypot(p.pl.x-old.x,p.pl.z-old.z);
  });
  expect(displacement).toBeGreaterThan(.7);
  await expect(bike).toHaveText('자전거 내리기');await bike.click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(50,.05);});
  await expect(bike).toHaveText('가상 자전거 연습');
});
