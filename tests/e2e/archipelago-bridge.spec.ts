import {test,expect} from '@playwright/test';
import type {PlaySession} from '../../src/play/session';
import type {PierSite,Berth} from '../../src/world/pier-plan';
import type {SoyaLayout} from '../../src/soya/layout';
import {TRAINING_BRIDGE_ENDS,trainingBridgePassPose} from '../../src/world/archipelago-training-bridge';
type Point={x:number;z:number};
type Probe={
 ready:boolean;clock:{t:number;comp:number};level(t:number):number;setT(t:number):void;pause():void;
 stepSim(n:number,dt:number,keys?:string[]):void;sync():void;play:PlaySession;pierSites:PierSite[];
 settings:{set(s:Record<string,boolean>):void};
 soya?:{layout:SoyaLayout};
 archipelago:{land:{bridge:{walkOpen:boolean}|null}};
};
function pierPoint(site:PierSite,s:number,t=0):Point{
 return {x:site.root.x+s*site.forward.x+t*site.right.x,z:site.root.z+s*site.forward.z+t*site.right.z};
}
test('창작 연결교 선상 양방향 통과 및 소야도 접안→덕적 동쪽 쉼터→같은 배로 귀환',async({page},info)=>{
 test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0'||info.project.name!=='desktop','통합판 PC의 실제 긴 항해·보행 시험');
 test.setTimeout(300_000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
 await page.goto('/?terrain=deokjeok&deokjeok=0');await page.waitForFunction(()=>window.__iiv?.ready===true);
 await page.locator('#go').click();await expect(page.locator('#start')).toBeHidden();
 expect(await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.pause();q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false,mooringEnabled:false});return q.archipelago.land.bridge?.walkOpen;})).toBe(true);
 // A development-only start pose. Every metre of crossing is driven by
 // the normal PlaySession physics, including boat collision and depth.
 for(const reverse of [false,true]){
  const start=trainingBridgePassPose(reverse?16:-16,reverse),finish=trainingBridgePassPose(reverse?-16:16,reverse);
  const result=await page.evaluate(({start,finish})=>{
   const q=window.__iiv as unknown as Probe,p=q.play;
   q.setT(0);Object.assign(p.boat,{...start,v:0,grounded:false,anchored:false,push:null});p.refresh();
   let crossed=false;
   for(let i=0;i<1000;i++){
    p.update(.05,{x:0,y:1},0);
    if(Math.hypot(p.boat.x-finish.x,p.boat.z-finish.z)<1.1){crossed=true;break;}
   }
   return {crossed,grounded:p.boat.grounded,pose:{x:p.boat.x,z:p.boat.z}};
  },{start,finish});
  expect(result.crossed,JSON.stringify(result)).toBe(true);expect(result.grounded).toBe(false);
 }
 const {site,berth,layout}=await page.evaluate(()=>{
  const q=window.__iiv as unknown as Probe,p=q.play;
  const site=q.pierSites.find(s=>s.id==='soya-test-pier'),layout=q.soya?.layout;
  const berth=site?.berths.find(b=>b.side===-1&&b.enabled);
  if(!site?.ramp||!layout||!berth)throw Error('소야 가상 잔교 검사 실패');
  for(let i=0;i<16*24*60;i++){
   const t=1.13+i/60;
   if(Array.from({length:6},(_,j)=>q.level(t+j/60)).some(v=>v<berth.minWater||v>berth.maxWater))continue;
   q.setT(t);Object.assign(p.boat,{...berth.boat,v:0,grounded:false,anchored:false,push:null});p.refresh();
   if(p.evalAct()!=='land'||p.pierAssessment()?.berth.side!==berth.side)continue;
   q.sync();return {site,berth,layout};
  }
  throw Error('안전 하선 물때 없음');
 }) as {site:PierSite;berth:Berth;layout:SoyaLayout};
 await page.locator('#act').click();await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(8,.05);q.sync();});
 expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe('walk');
 const toGround=[pierPoint(site,site.len-3),pierPoint(site,0),pierPoint(site,-site.ramp!.length/2),...site.ramp!.inlandPath.map(p=>pierPoint(site,p.s,p.t))];
 const end=TRAINING_BRIDGE_ENDS;
 const mid={x:(end.deokjeok.x+end.soya.x)/2,z:(end.deokjeok.z+end.soya.z)/2};
 const visit=await page.evaluate(points=>{
  const q=window.__iiv as unknown as Probe,p=q.play;let bridgeSteps=0;
  for(const target of points){
   for(let i=0;i<2500;i++){
    const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);
    if(d<.06)break;
    p.pl.yaw=Math.atan2(dx,dz);p.update(Math.min(.05,d/2.8),{x:0,y:1},0);
    if(p.walkSupport.kind==='bridge')bridgeSteps++;
    if(p.missedOpen)break;
   }
   if(p.missedOpen||Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>.13)return {ok:false,target,person:{x:p.pl.x,z:p.pl.z},support:p.walkSupport,bridgeSteps};
  }
  q.stepSim(8,.05);q.sync();return {ok:true,bridgeSteps,support:p.walkSupport};
 },[...toGround,layout.points.P,layout.points.D,mid,end.lookout,mid,layout.points.D,layout.points.P,...toGround.slice().reverse(),berth.foot]);
 expect(visit.ok,JSON.stringify(visit)).toBe(true);expect(visit.bridgeSteps).toBeGreaterThan(2600);
 await expect(page.locator('#act')).toBeEnabled();await page.locator('#act').click();
 await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(8,.05);q.sync();});
 expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe('boat');
 expect(errors).toEqual([]);
});
