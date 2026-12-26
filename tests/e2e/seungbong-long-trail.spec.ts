import {expect,test} from '@playwright/test';
import type {SeungbongLayout} from '../../src/seungbong/layout';
import type {PlaySession} from '../../src/play/session';
import type {Support} from '../../src/world/pier-surface';

type Probe={
  ready:boolean;
  seungbong:{layout:SeungbongLayout}|null;
  play:PlaySession;
  input:{camYaw:number};
  settings:{set(v:object):void};
  pause():void;
  sync():void;
  renderNow():void;
  stepSim(n:number,dt:number,keys?:string[]):void;
};

test('opt-in Seungbong actual deck render and support smoke from DEV start positions',async({page})=>{
  test.skip(process.env.VITE_SEUNGBONG_WALKWAY==='0','Explicit rollback disables this validated path.');
  test.setTimeout(180_000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?seungbong=1');
  await page.waitForFunction(()=>(window.__iiv as unknown as Probe|undefined)?.ready===true);
  await page.locator('#go').click();
  const report=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,p=q.play,layout=q.seungbong?.layout,trail=layout?.longTrail;
    if(!layout?.longTrailOpen||!trail?.beach)throw Error('Full opt-in layout missing');
    q.pause();q.settings.set({sound:false,calm:true,camFollow:false,lever:false});
    const seed=(x:number,z:number,support:Support|null)=>{
      // Test-only seeded poses. No claim that a live visitor walked the whole route.
      p.mode='walk';p.mooring=null;
      Object.assign(p.pl,{x,z,yaw:0});
      (p as unknown as {support:Support|null}).support=support;
      p.refresh();q.stepSim(2,.05);q.sync();
    };
    const walk=(target:{x:number,z:number})=>{
      for(let i=0;i<500;i++){
        const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);
        if(d<.06)return true;
        p.pl.yaw=Math.atan2(dx,dz);q.input.camYaw=0;q.stepSim(1,Math.min(.05,d/2.8),['KeyW']);
        if(p.missedOpen)return false;
      }
      return false;
    };
    const entry=trail.points[0],f=layout.zones.forest!;
    seed(entry.x,entry.z,null);
    if(!walk(f))throw Error('F approach failed');
    const forest={x:p.pl.x,z:p.pl.z,support:p.walkSupport};
    q.renderNow();
    const beach=trail.beach,last=trail.decks.at(-1)!;
    // Retained support seeded to the exact surveyed P plane for a separate visual/collision smoke.
    seed(beach.x,beach.z,{kind:'promenade',pathId:last.id,y:beach.y});
    const center={x:p.pl.x,z:p.pl.z,support:p.walkSupport};
    const end=last.sections.at(-1)!.center;
    const dx=end.x-beach.x,dz=end.z-beach.z,len=Math.hypot(dx,dz);
    p.pl.yaw=Math.atan2(dx,dz);q.input.camYaw=0;q.stepSim(60,.05,['KeyW']);q.sync();
    const capDistance=(end.x-p.pl.x)*dx/len+(end.z-p.pl.z)*dz/len;
    q.renderNow();
    return {forest,center,capDistance,after:p.walkSupport,expectedY:beach.y,deckCount:trail.decks.length};
  });
  expect(report.deckCount).toBe(5);
  expect(report.forest.support.kind).toBe('promenade');
  expect(report.center.support.kind).toBe('promenade');
  expect(report.center.support.y).toBeCloseTo(report.expectedY,3);
  expect(report.after.kind).toBe('promenade');
  expect(report.capDistance).toBeGreaterThanOrEqual(.27);
  expect(errors).toEqual([]);
});
