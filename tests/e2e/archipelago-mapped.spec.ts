import {test,expect} from '@playwright/test';
import type {PlaySession} from '../../src/play/session';
import type {PierSite,Berth,XZ} from '../../src/world/pier-plan';
import type {MappedBridge,MappedWalk} from '../../src/world/archipelago-mapped';
type Probe={ready:boolean;clock:{t:number;comp:number};level(t:number):number;setT(t:number):void;pause():void;stepSim(n:number,dt:number):void;sync():void;play:PlaySession;pierSites:PierSite[];settings:{set(s:Record<string,boolean>):void};archipelago:{land:{mapped:boolean;training:boolean;mapLink:MappedBridge;realWalks:MappedWalk[]}}};
const pierPoint=(s:PierSite,p:number,t=0):XZ=>({x:s.root.x+p*s.forward.x+t*s.right.x,z:s.root.z+p*s.forward.z+t*s.right.z});
test('공개지도 기반 덕적소야교 왕복, 소야 직접 접안 및 세 선착장 육상 탐험',async({page},info)=>{
 test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0'||info.project.name!=='desktop','지도 기반 통합판 PC');
 test.setTimeout(300_000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/shader|WebGLProgram/i.test(m.text()))errors.push(m.text())});
 await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
 await page.goto('/?terrain=deokjeok&deokjeok=0&land=map');await page.waitForFunction(()=>window.__iiv?.ready===true);
 // Verify traversal after the mapped artwork has replaced its fallback visuals.
 await page.evaluate(async()=>{await (window.__iiv as unknown as {mappedArtReady:Promise<unknown>}).mappedArtReady;});
 await expect(page.locator('#start p').first()).toContainText('소야');
 await expect(page.locator('#start p').first()).not.toContainText('소야 직접 접안은 미검증');
 await page.locator('#go').click();await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.pause();q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false,mooringEnabled:false});});
 expect(await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;return {mapped:q.archipelago.land.mapped,training:q.archipelago.land.training,ids:q.pierSites.map(p=>p.id),open:q.archipelago.land.mapLink?.bridge.walkOpen};})).toEqual({mapped:true,training:false,ids:['dj-map-dowu','dj-map-soya','dj-map-mungap'],open:true});
 for(const id of ['dj-map-dowu','dj-map-soya','dj-map-mungap']){
  const {site,berth,route,accessPath,link}=await page.evaluate(id=>{
   const q=window.__iiv as unknown as Probe,p=q.play,w=q.archipelago.land.realWalks.find(w=>w.site.id===id)!,site=w.site,berth=site.berths.find(b=>b.enabled)!;
   for(let i=0;i<1440;i++){
    const t=i/60; if(q.level(t)<berth.minWater+.1||q.level(t)>berth.maxWater-.1)continue;
    q.setT(t);
    // For the newly opened Soya route the probe supplies a sea approach
    // pose, never a docked pose. Every metre of docking uses boat physics.
    if(id==='dj-map-soya'){
     if(q.level(t)<Math.max(3,berth.minWater+.1))continue;
     const shift=site.len+16-(site.len-3);
     const approach={x:berth.boat.x+site.forward.x*shift,z:berth.boat.z+site.forward.z*shift,h:berth.boat.h};
     Object.assign(p.boat,{...approach,v:0,grounded:false,anchored:false,push:null});p.refresh();
     if(p.boat.grounded)throw Error('소야 선석 접근 위치가 얕거나 좌초됨');
     let ok=false;
     for(let n=0;n<1500;n++){
      p.update(.05,{x:0,y:-.1},0);
      if(p.boat.grounded)break;
      if(Math.hypot(p.boat.x-berth.boat.x,p.boat.z-berth.boat.z)<.4&&
        p.pierAssessment()?.action==='land'&&p.evalAct()==='land'){ok=true;break;}
     }
     if(!ok)throw Error('소야 수동 접안 실패: '+JSON.stringify(p.pierAssessment()));
    }else{
     Object.assign(p.boat,{...berth.boat,v:0,grounded:false,anchored:false,push:null});p.refresh();
     if(p.evalAct()!=='land')continue;
    }
    q.sync();return {site,berth,route:w.road,accessPath:w.accessPath,link:{path:q.archipelago.land.mapLink.path,east:q.archipelago.land.mapLink.east}};
   }
   throw Error('검증된 조위 창 없음');
  },id) as {site:PierSite;berth:Berth;route:XZ[];accessPath?:XZ[];link:{path:XZ[];east:XZ[]}};
  if(id==='dj-map-soya'){expect(route.length).toBeGreaterThanOrEqual(4);expect(route.at(-1)).toEqual(link.east[1]);expect(accessPath?.length).toBeGreaterThanOrEqual(2);expect(site.ramp).toBeNull();}
  await page.locator('#act').click();await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(8,.05);q.sync();});
  const approach=site.ramp?[pierPoint(site,0),...site.ramp.inlandPath.map(p=>pierPoint(site,p.s,p.t))]:accessPath??[];
  const points=[pierPoint(site,site.len-3),...approach,...route];
  if(id==='dj-map-dowu')points.push(...link.path,...link.east);
  if(id==='dj-map-soya')points.push(link.east[0],...link.path.slice().reverse());
  const walkPoints=(locations:XZ[])=>page.evaluate(points=>{
    const q=window.__iiv as unknown as Probe,p=q.play;let bridge=0,ground=0,promenade=0;
    for(const target of points){
     for(let i=0;i<5000;i++){const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);if(d<.02)break;p.update(Math.min(.05,d/2.8),{x:0,y:1},Math.atan2(dx,dz)-p.pl.yaw);if(p.walkSupport.kind==='bridge')bridge++;if(p.walkSupport.kind==='ground')ground++;if(p.walkSupport.kind==='promenade')promenade++;}
     if(p.missedOpen||Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>.035)return {ok:false,target,actual:p.pl,bridge};
    }q.stepSim(8,.05);q.sync();return {ok:true,bridge,ground,promenade};
  },locations);
  const visit=await walkPoints(points);
  if(id==='dj-map-mungap'){
   const entry=page.locator('#mungapWorkshop');await expect(entry).toHaveText(/지도 기반 선착장 · 창작 공방 체험/);
   await expect(entry).toBeEnabled();await entry.click();await expect(page.locator('#mungapPanel')).toBeVisible();
   const position=await page.evaluate(()=>{const p=(window.__iiv as unknown as Probe).play;return {mode:p.mode,x:p.pl.x,z:p.pl.z,berth:p.mooring?.berth.pierId};});
   expect(position.mode).toBe('walk');expect(position.berth).toBe(id);expect(Math.hypot(position.x-route.at(-1)!.x,position.z-route.at(-1)!.z)).toBeLessThan(.04);
   await page.locator('#mungapPanel [data-mg-action="close"]').click();await expect(page.locator('#mungapPanel')).not.toBeVisible();
  }
  const returnVisit=await walkPoints([...points.slice().reverse(),berth.foot]);expect(returnVisit.ok,JSON.stringify(returnVisit)).toBe(true);
  expect(visit.ok,JSON.stringify(visit)).toBe(true);if(id==='dj-map-dowu')expect(visit.bridge).toBeGreaterThan(1000);if(id==='dj-map-soya'){expect(visit.promenade).toBeGreaterThan(0);expect(visit.ground).toBeGreaterThan(0);}
  const returnState=await page.evaluate(()=>{const p=(window.__iiv as unknown as Probe).play;return {action:p.evalAct(),pier:p.mooring?.berth.pierId,side:p.mooring?.berth.side};});
  expect(returnState).toEqual({action:'board',pier:id,side:berth.side});
  await expect(page.locator('#act')).toBeEnabled();await page.locator('#act').click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(8,.05);q.sync();});
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe('boat');
 }
 expect(errors).toEqual([]);
});
