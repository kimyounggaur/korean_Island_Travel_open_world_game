import { expect, test, type Page } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { PierSite, Berth } from '../../src/world/pier-plan';
import type { DeokjeokMemory } from '../../src/deokjeok/memory';
import type { DeokjeokLayout } from '../../src/deokjeok/layout';

type Point = {x:number;z:number};
type Probe = {
  ready:boolean; region:string; clock:{t:number;comp:number};
  level:(t:number)=>number; setT:(t:number)=>void;
  play:PlaySession; pierSites:PierSite[]; pause:()=>void; sync:()=>void;
  stepSim:(n:number,dt:number,keys?:string[])=>void;
  journal:{deokjeokMemory:DeokjeokMemory;count:()=>number};
  deokjeok?:{layout:DeokjeokLayout;state:()=>unknown};
  settings:{set:(v:{sound?:boolean;calm?:boolean;camFollow?:boolean})=>void};
};

function trackErrors(page:Page):string[]{
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  return errors;
}
async function ready(page:Page){
  await page.waitForFunction(()=> (window.__iiv as unknown as Probe | undefined)?.ready===true);
}
async function start(page:Page,query=''){
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r=>r.abort());
  await page.goto('/'+query);
  await ready(page);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}
async function travelDialog(page:Page, id:string){
  await page.locator('#bMap').click();
  await page.locator('#mapTabAll').click();
  const list=page.locator('#incListPanel');
  if(!await list.evaluate(el=>(el as HTMLDetailsElement).open))await list.locator('summary').click();
  await page.locator('#incList button[data-id="'+id+'"]').click();
  const button=page.locator('[data-travel="'+id+'"]');
  await button.click();
  return page.locator('dialog[open]').filter({has: page.getByRole('button',{name:'이 바다로 이동',exact:true})});
}
const region=(page:Page)=>page.evaluate(()=>(window.__iiv as unknown as Probe).region);
const time=(page:Page)=>page.evaluate(()=>(window.__iiv as unknown as Probe).clock.t);

test('Q01–Q06: 인천 전체에서 실제 덕적도 왕복, 취소 후 정확히 반 시간 인계',async({page},info)=>{
  test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 720_000 : 240_000);
  test.skip(info.project.name!=='desktop','권역·저장 인계는 화면 크기와 무관');
  const errors=trackErrors(page);
  await start(page);
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.pause();q.clock.comp=30;});
  expect(await region(page)).toBe('ijak');
  let dialog=await travelDialog(page,'287201008');
  await expect(dialog).toBeVisible();
  const t0=await time(page);
  await dialog.getByRole('button',{name:'취소',exact:true}).click();
  await expect(dialog).toBeHidden();
  expect(await region(page)).toBe('ijak');
  expect(await time(page)).toBeCloseTo(t0,6);
  // Selection card retains the legitimate destination after cancellation.
  await page.locator('[data-travel="287201008"]').click();
  dialog=page.locator('dialog[open]').filter({has:page.getByRole('button',{name:'이 바다로 이동',exact:true})});
  // Invalid destination terrain fails preflight without navigation or advancing the game clock.
  const broken='**/terrain/deokjeok.json';
  await page.route(broken, r=>r.abort());
  await dialog.getByRole('button',{name:'이 바다로 이동',exact:true}).click();
  // The action is renamed after a failed preflight, so the original dialog filter no longer matches.
  dialog=page.locator('dialog[open]').filter({has:page.getByRole('button',{name:'다시 시도',exact:true})});
  await expect(dialog.getByRole('button',{name:'다시 시도',exact:true})).toBeEnabled();
  expect(await region(page)).toBe('ijak');
  expect(await time(page)).toBeCloseTo(t0,6);
  await page.unroute(broken);
  await Promise.all([page.waitForURL(/terrain=deokjeok/),dialog.getByRole('button',{name:'다시 시도',exact:true}).click()]);
  await ready(page);
  await page.evaluate(()=>(window.__iiv as unknown as Probe).pause());
  expect(await region(page)).toBe('deokjeok');
  const arrival=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return {time:q.clock.t,x:q.play.boat.x,z:q.play.boat.z,h:q.play.boat.h,v:q.play.boat.v};
  });
  expect(arrival.time-t0).toBeCloseTo(.5,1);
  expect(arrival.x).toBeCloseTo(-1750,0);
  expect(arrival.z).toBeCloseTo(-375,0);
  expect(arrival.v).toBeCloseTo(0,3);
  dialog=await travelDialog(page,'287201019');
  await expect(dialog).toBeVisible();
  await Promise.all([page.waitForURL(/terrain=ijak/),dialog.getByRole('button',{name:'이 바다로 이동',exact:true}).click()]);
  await ready(page);
  await page.evaluate(()=>(window.__iiv as unknown as Probe).pause());
  expect(await region(page)).toBe('ijak');
  expect((await time(page))-arrival.time).toBeCloseTo(.5,1);
  expect(errors).toEqual([]);
});

/** Set only pre-approach sea state via existing DEV hook. All disembarkation, walks
 * and boarding are actual PlaySession actions, not teleports into buildings. */
async function prepareBerth(page:Page, side:-1|1){
  return page.evaluate(side=>{
    const q=window.__iiv as unknown as Probe;
    const p=q.play, site=q.pierSites.find(s=>s.id==='deokjeok-pier');
    const berth=site?.berths.find(b=>b.enabled&&b.side===side);
    if(!site?.ramp||!berth)throw Error('시험 선석 및 경사로 검증 실패');
    for(let n=0;n<16*24*60;n++){
      const t=1.13+n/60;
      if(Array.from({length:11},(_,i)=>q.level(t+i/120)).some(y=>y<berth.minWater||y>berth.maxWater))continue;
      q.setT(t);
      Object.assign(p.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});
      p.mode='boat';p.refresh();
      if(p.evalAct()!=='land'||p.pierAssessment()?.berth?.pierId!==site.id)continue;
      q.sync();
      return {site,berth};
    }
    throw Error('유효한 접안 시각 없음');
  },side);
}
function pierPoint(site:PierSite,s:number,t=0):Point{
  return {x:site.root.x+s*site.forward.x+t*site.right.x,z:site.root.z+s*site.forward.z+t*site.right.z};
}
function rampPath(site:PierSite):Point[]{
  return [pierPoint(site,0),pierPoint(site,-site.ramp!.length/2),...site.ramp!.inlandPath.map(({s,t})=>pierPoint(site,s,t))];
}
async function walk(page:Page,points:Point[]){
  const result=await page.evaluate(points=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    for(const target of points){
      for(let i=0;i<1200;i++){
        const dx=target.x-p.pl.x,dz=target.z-p.pl.z,d=Math.hypot(dx,dz);
        if(d<.06)break;
        p.pl.yaw=Math.atan2(dx,dz);
        p.update(Math.min(.05,d/2.8),{x:0,y:1},0);
        if(p.missedOpen)break;
      }
      if(Math.hypot(target.x-p.pl.x,target.z-p.pl.z)>.13||p.missedOpen)
        return {ok:false,target,pos:{x:p.pl.x,z:p.pl.z},missed:p.missedOpen};
    }
    q.stepSim(3,.05);q.sync();
    return {ok:true};
  },points);
  expect(result.ok,JSON.stringify(result)).toBe(true);
}
async function act(page:Page, mode:'boat'|'walk',mobile:boolean){
  await expect(page.locator('#act')).toBeEnabled();
  if(mobile)await page.locator('#act').tap();else await page.locator('#act').click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(8,.05);q.sync();});
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe(mode);
}
const memory=(page:Page)=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.deokjeokMemory);
const active=(m:DeokjeokMemory)=>m.flags.find(f=>f.id===m.pairId);
const action=(page:Page,id:string)=>page.locator('#deokjeok-context [data-action="'+id+'"]');

test('Q11/Q13/Q25/Q29/Q49: 시험 잔교 정상 하선 → 깃발 한 쌍 → 같은 선석 승선', async({page,isMobile},info)=>{
  test.setTimeout(300_000);
  const errors=trackErrors(page);
  await start(page,'?terrain=deokjeok');
  const readyLayout=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause();q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false});
    return q.deokjeok?.layout??null;
  });
  expect(readyLayout,'덕적도 검수용 마을이 활성화돼야 한다').not.toBeNull();
  const {site,berth}:{site:PierSite;berth:Berth}=await prepareBerth(page,-1);
  await act(page,'walk',isMobile);
  await walk(page,[pierPoint(site,site.len-3),...rampPath(site),readyLayout!.zones.I,readyLayout!.zones.W]);
  await expect(action(page,'workshop')).toBeVisible();
  await action(page,'workshop').click();
  await expect(page.locator('#deokjeok-panel')).toBeVisible();
  await page.locator('#deokjeok-stamp').click();
  await page.locator('#deokjeok-preview').click();
  await page.locator('#deokjeok-apply').click();
  await expect.poll(async()=>active(await memory(page))?.phase).toBe('paired');
  expect((await memory(page)).flags).toHaveLength(1);
  expect(active(await memory(page))).toMatchObject({motif:'pine',base:'glass'});
  await page.screenshot({path:'test-results/screens/deokjeok-workshop-'+info.project.name+'.png'});
  if(await page.locator('#deokjeok-panel').isVisible()){
    await page.locator('#deokjeok-close').click();
    // If an explicit confirmation is shown, a completed saved flag is not lost by closing.
    const discard=page.getByRole('button',{name:'변경 버리기',exact:true});
    if(await discard.isVisible())await discard.click();
  }
  await expect(page.locator('#deokjeok-panel')).toBeHidden();
  await walk(page,[readyLayout!.zones.I,...rampPath(site).reverse(),pierPoint(site,site.len-3),berth.foot]);
  await act(page,'boat',isMobile);
  expect(active(await memory(page))?.phase).toBe('paired'); // no departure/return merely for boarding
  expect(errors).toEqual([]);
});
