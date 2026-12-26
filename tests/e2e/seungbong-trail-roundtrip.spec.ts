import {expect,test,type Page,type TestInfo} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import type {SeungbongLayout} from '../../src/seungbong/layout';
import type {PlaySession} from '../../src/play/session';
import type {Support} from '../../src/world/pier-surface';
import type {XZ} from '../../src/world/pier-plan';

type Probe={ready:boolean;seungbong:{layout:SeungbongLayout};play:PlaySession;clock:{t:number;comp:number};input:{camYaw:number;camPitch:number};settings:{set(v:object):void};journal:{photos:{id:string;vp:string;slot:string;level:number}[]};photo:{near():{id:string}|null;isOpen:boolean};level(t:number):number;setT(t:number):void;pause():void;sync():void;renderNow():void;stepSim(n:number,dt:number,keys?:string[]):void;info():{calls:number;triangles:number};sea:{camera:{position:{x:number;y:number;z:number}}}};

async function capture(page:Page,info:TestInfo,name:string){
  const result=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.sync();q.renderNow(); const c=q.sea.camera.position;const p=q.play;
    return {p:{x:p.pl.x,z:p.pl.z},support:p.walkSupport,lv:p.lv,camera:{x:c.x,y:c.y,z:c.z},render:q.info(),t:q.clock.t};
  });
  expect(Number.isFinite(result.camera.y)).toBe(true);
  expect(result.camera.y).toBeGreaterThan(result.lv);
  expect(result.render.calls).toBeGreaterThan(0);
  expect(result.render.triangles).toBeGreaterThan(0);
  const path=info.outputPath(name+'.png');await page.screenshot({path,animations:'disabled',timeout:30000});await info.attach(name,{path,contentType:'image/png'});
  return result;
}

/** Full traversal from one DEV-seeded F approach: every subsequent metre uses
 * actual gameplay inputs, physics, time, support and camera pipeline. Each
 * screen covers a different tested lane + speed and two waypoints are rendered
 * in both directions, not simply seeded at the observation platform. */
test('승봉도 F–P 729m 전체 왕복·회차·관측 사진·시야',async({page},info)=>{
  test.skip(process.env.VITE_SEUNGBONG_WALKWAY==='0','Explicit rollback case is separate.');
  test.setTimeout(540_000);
  const lane=info.project.name==='phone'?0:info.project.name==='phone-landscape'?2:1;
  const comp=lane===0?30:lane===2?120:60;
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='warning'&&/승봉도.*보류/.test(m.text()))errors.push(m.text());});
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?seungbong=1');await page.waitForFunction(()=>(window.__iiv as unknown as Probe|undefined)?.ready===true);
  await page.locator('#go').click();
  const initial=await page.evaluate(({lane,comp})=>{
    const q=window.__iiv as unknown as Probe,p=q.play,trail=q.seungbong?.layout.longTrail;
    if(!q.seungbong.layout.longTrailOpen||!trail?.beach)throw Error('Complete route unavailable');
    q.pause();q.settings.set({sound:false,calm:true,camFollow:false,lever:false,bigText:true});
    // Find a changing tide, start at a low/mid/high level and let it evolve.
    const target=lane===0?-3.8:lane===1?0:2.5, direction=lane===2?-1:1;
    let best=0,err=Infinity;
    for(let i=0;i<16*24*60;i++){const t=i/60,v=q.level(t),delta=q.level(t+1/60)-v;if(delta*direction<=0)continue;const d=Math.abs(v-target);if(d<err){err=d;best=t;}}
    q.setT(best);q.clock.comp=comp;
    const path=trail.walkLanes[lane];const start=path[0];p.mode='walk';p.mooring=null;p.runMix=0;
    Object.assign(p.pl,{...start,yaw:0});(p as unknown as {support:Support|null}).support=null;
    p.refresh();q.stepSim(2,.05);q.sync();
    // All original sampled rows are taken; no straight-line shortcut on bends.
    const markerIndices=trail.stops.map(s=>path.reduce((best,p,i)=>Math.hypot(p.x-s.x,p.z-s.z)<Math.hypot(path[best].x-s.x,path[best].z-s.z)?i:best,0));
    return {path,markerIndices,beach:trail.beach,length:trail.length,level:p.lv};
  },{lane,comp});
  expect(initial.path.length).toBeGreaterThan(1400);
  const checkpoints=[...initial.markerIndices,initial.path.length-1];
  const travel=async(points:XZ[])=>page.evaluate(points=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    let length=0,frames=0,minDry=Infinity,warn=false;const ids=new Set<string>();
    for(const target of points){
      // Each row is only ~0.5 m apart. Correct residuals, preserving <=50ms substeps.
      for(let i=0;i<15;i++){
        const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);if(d<.0005)break;
        const from={x:p.pl.x,z:p.pl.z};p.pl.yaw=Math.atan2(dx,dz);q.input.camYaw=0;
        const n=Math.max(1,Math.ceil(d/(2.8*.05)));q.stepSim(n,d/(2.8*n),['KeyW']);frames+=n;
        length+=Math.hypot(p.pl.x-from.x,p.pl.z-from.z);
        const s=p.walkSupport; if(s.kind==='promenade')ids.add(s.pathId);
        minDry=Math.min(minDry,s.y-p.lv);warn ||=p.warnOn;
        if(p.missedOpen)throw Error('Unexpected tide loss '+JSON.stringify({target,from,lv:p.lv,s}));
      }
      if(Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>.06)throw Error('Blocked row '+JSON.stringify({target,actual:p.pl,lv:p.lv,support:p.walkSupport}));
    }
    q.stepSim(1,.05);q.sync();return{length,frames,minDry,warn,ids:[...ids]};
  },points);
  let start=0,total=0,frames=0,minDry=Infinity;const ids=new Set<string>();const views:Awaited<ReturnType<typeof capture>>[]=[];
  for(let i=0;i<checkpoints.length;i++){
    const end=checkpoints[i];const r=await travel(initial.path.slice(start+1,end+1));total+=r.length;frames+=r.frames;minDry=Math.min(minDry,r.minDry);r.ids.forEach(id=>ids.add(id));expect(r.warn).toBe(false);start=end;
    // Pan a real camera at the rest points, then recenter before walking.
    await page.evaluate(({i})=>{const q=window.__iiv as unknown as Probe;q.input.camYaw=i%2?Math.PI*.95:-Math.PI*.95;q.input.camPitch=.16;q.stepSim(16,.05);},{i});
    await expect(page.locator('#seungbong-trail-guide')).toBeVisible();
    expect(await page.locator('#seungbong-trail-guide').evaluate(e=>{const r=e.getBoundingClientRect();return r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})).toBe(true);
    views.push(await capture(page,info,`out-${i+1}`));
    if(i===1&&end>=12){
      const retreat=await travel(initial.path.slice(end-12,end).reverse());const resume=await travel(initial.path.slice(end-11,end+1));
      expect(retreat.length).toBeGreaterThan(2);expect(resume.length).toBeGreaterThan(2);expect(retreat.warn||resume.warn).toBe(false);
      frames+=retreat.frames+resume.frames;minDry=Math.min(minDry,retreat.minDry,resume.minDry);
    }
  }
  expect(total).toBeGreaterThan(initial.length);
  expect(ids.size).toBe(5);
  const beach=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,p=q.play,b=q.seungbong.layout.longTrail!.beach!;
    return{distance:Math.hypot(p.pl.x-b.x,p.pl.z-b.z),support:p.walkSupport,spot:q.photo.near()?.id,water:p.lv};
  });
  expect(beach.distance).toBeLessThanOrEqual(1.5);expect(beach.support.kind).toBe('promenade');expect(beach.spot).toBe('seungbong-beach');
  await page.locator('#shot').click();await expect(page.locator('#finder')).toHaveClass(/on/);
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(1,.05);q.renderNow();});
  await expect(page.locator('#seungbong-trail-guide')).toBeHidden();
  const observationPath=info.outputPath('P-observation-view.png');await page.screenshot({path:observationPath,animations:'disabled',timeout:30000});await info.attach('P-observation-view',{path:observationPath,contentType:'image/png'});
  const photosBefore=await page.evaluate(()=>(window.__iiv as unknown as Probe).journal.photos.length);
  await page.locator('#snap').click();
  await expect(page.locator('#finder')).not.toHaveClass(/on/,{timeout:30000});
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.photos.length),{timeout:30000}).toBeGreaterThan(photosBefore);
  const saved=await page.evaluate(()=>(window.__iiv as unknown as Probe).journal.photos.map(p=>({id:p.id,vp:p.vp,slot:p.slot,level:p.level})));
  expect(saved.some(p=>p.vp==='seungbong-beach'||p.slot==='free')).toBe(true);
  if(lane===0)expect(saved.some(p=>p.vp==='seungbong-beach'&&p.slot==='low')).toBe(true);
  if(lane===2)expect(saved.some(p=>p.vp==='seungbong-beach'&&p.slot==='high')).toBe(true);
  // Some photo results offer the journal automatically; movement cancels it.
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.input.camYaw=0;q.input.camPitch=0;q.stepSim(1,.05);q.sync();});
  let returned=0;const back=[...checkpoints.slice(0,-1).reverse(),0];
  for(let i=0;i<back.length;i++){
    const end=back[i],r=await travel(initial.path.slice(end,start).reverse());returned+=r.length;frames+=r.frames;minDry=Math.min(minDry,r.minDry);expect(r.warn).toBe(false);start=end;
    if(i===1||i===back.length-1)views.push(await capture(page,info,`return-${i+1}`));
  }
  const final=await page.evaluate(()=>{const p=(window.__iiv as unknown as Probe).play;return{x:p.pl.x,z:p.pl.z,support:p.walkSupport,missed:p.missedOpen};});
  expect(returned).toBeGreaterThan(initial.length);expect(minDry).toBeGreaterThan(.09);
  expect(Math.hypot(final.x-initial.path[0].x,final.z-initial.path[0].z)).toBeLessThan(.06);expect(final.support.kind).toBe('ground');expect(final.missed).toBe(false);expect(errors).toEqual([]);
  const metricPath=info.outputPath('route-metrics.json');writeFileSync(metricPath,JSON.stringify({screen:info.project.name,lane,comp,initialLevel:initial.level,total,returned,frames,minDry,beach,saved,views,final},null,2));await info.attach('route-metrics.json',{path:metricPath,contentType:'application/json'});
});
