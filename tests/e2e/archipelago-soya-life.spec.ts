import { test, expect, type Page } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { PierSite, XZ } from '../../src/world/pier-plan';
import type { SoyaLayout } from '../../src/soya/layout';
import type { SoyaMemory } from '../../src/soya/book';
type Probe={
  ready:boolean;play:PlaySession;pierSites:PierSite[];clock:{t:number;comp:number;advance(dt:number):void};
  level(t:number):number;setT(t:number):void;pause():void;sync():void;stepSim(n:number,dt:number):void;
  soya?:{layout:SoyaLayout};journal:{soyaBook:{memory:SoyaMemory}};
  settings:{set(s:Record<string,boolean>):void};
};
const point=(site:PierSite,s:number,t=0):XZ=>({x:site.root.x+s*site.forward.x+t*site.right.x,z:site.root.z+s*site.forward.z+t*site.right.z});
async function walking(page:Page,points:XZ[],advance=false){
  const result=await page.evaluate(({points,advance})=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    for(const dest of points){
      for(let i=0;i<2000;i++){
        const dx=dest.x-p.pl.x,dz=dest.z-p.pl.z,d=Math.hypot(dx,dz);
        if(d<.015)break;
        const dt=Math.min(.05,d/2.8);if(advance)q.clock.advance(dt);
        p.update(dt,{x:0,y:1},Math.atan2(dx,dz)-p.pl.yaw);
      }
      if(Math.hypot(dest.x-p.pl.x,dest.z-p.pl.z)>.035||p.missedOpen)return {ok:false,dest,actual:p.pl};
    }
    q.stepSim(12,.05);q.sync();return {ok:true};
  },{points,advance});
  expect(result.ok,JSON.stringify(result)).toBe(true);
}
test('통합 가상 소야도 실제 하선·캠핑 저장·물때 시험길 왕복·같은 배 재승선',async({page},info)=>{
  test.skip(info.project.name!=='desktop'||process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0','통합 육상 검수 데스크톱');
  test.setTimeout(300_000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?terrain=deokjeok&deokjeok=0');
  await page.waitForFunction(()=>!!window.__iiv?.ready);
  await page.locator('#go').click();
  const {site,berth,layout,landingT}=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,p=q.play;q.pause();q.clock.comp=0;q.settings.set({sound:false,calm:true,camFollow:false});
    const site=q.pierSites.find(s=>s.id==='soya-test-pier')!,layout=q.soya?.layout;
    if(!site?.ramp||!layout?.points.C||!layout.tidalSpur)throw Error('가상 소야도 생활 동선 없음');
    const berth=site.berths.find(b=>b.enabled&&b.side===-1)!;
    for(let i=0;i<1440;i++){
      const t=i/60;
      q.setT(t);Object.assign(p.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});p.refresh();
      if(p.evalAct()==='land'){q.sync();return {site,berth,layout,landingT:t};}
    }
    throw Error('가상 잔교 접안 창 없음');
  });
  const step=()=>page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(8,.05);q.sync();});
  await expect(page.locator('#act')).toBeEnabled();await page.locator('#act').click();await step();
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe('walk');
  const p=layout.points;
  const ramp=[point(site,site.len-3),point(site,0),...site.ramp!.inlandPath.map(q=>point(site,q.s,q.t))];
  await walking(page,[...ramp,p.I,p.T,p.V,p.L,p.W!,p.K!,p.C!]);
  const context=page.locator('#soya-context'),panel=page.locator('#soya-panel');
  await context.getByRole('button',{name:'캠핑 장비 배치'}).click();
  await expect(panel).toHaveAttribute('data-mode','camp');
  await panel.getByRole('button',{name:'기본 배치',exact:true}).click();
  await panel.getByRole('button',{name:'캠핑 배치 저장'}).click();
  await expect(panel).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).journal.soyaBook.memory.camp.items.length)).toBe(8);
  await walking(page,[p.S!]);await context.getByRole('button',{name:'별빛 전망대',exact:true}).click();
  await expect(panel).toHaveAttribute('data-mode','stars');await panel.locator('header button').click();
  await walking(page,[p.C!,p.K!,p.W!,p.L,p.D]);
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    const low=Array.from({length:480},(_,i)=>i*.025).reduce((a,b)=>q.level(b)<q.level(a)?b:a);
    q.setT(low);q.clock.comp=30;q.play.refresh();q.stepSim(12,.05);q.sync();
  });
  await context.getByRole('button',{name:'물때 시험길 안내'}).click();
  await expect(panel.getByText(/지금은 왕복 시간과 여유 시간을 확보했습니다/)).toBeVisible();
  await panel.getByRole('button',{name:'창 닫기'}).click();
  await walking(page,[layout.tidalSpur!.points[1],p.D],true);
  await page.evaluate(t=>{const q=window.__iiv as unknown as Probe;q.clock.comp=0;q.setT(t);q.play.refresh();q.stepSim(8,.05);q.sync();},landingT);
  await walking(page,[p.P,p.I,...ramp.reverse(),berth.foot]);
  await expect(page.locator('#act')).toBeEnabled();await page.locator('#act').click();await step();
  expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe('boat');
  expect(errors).toEqual([]);
});
