import {test,expect,type Page} from '@playwright/test';
import type {PlaySession} from '../../src/play/session';
import type {PierSite,XZ} from '../../src/world/pier-plan';
import type {DeokjeokLayout} from '../../src/deokjeok/layout';
import type {SoyaLayout} from '../../src/soya/layout';
import {MUNGAP_POINTS} from '../../src/mungap/layout';

type Probe={ready:boolean;play:PlaySession;pierSites:PierSite[];clock:{comp:number};level:(t:number)=>number;setT:(t:number)=>void;pause():void;sync():void;stepSim(n:number,dt:number):void;
  deokjeok?:{layout:DeokjeokLayout};soya?:{layout:SoyaLayout};archipelago:{entry:{activePierIds:string[]}}};
const point=(s:PierSite,a:number,t=0):XZ=>({x:s.root.x+a*s.forward.x+t*s.right.x,z:s.root.z+a*s.forward.z+t*s.right.z});
async function walk(page:Page,points:XZ[]){
  const result=await page.evaluate(points=>{
    const q=window.__iiv as unknown as Probe,p=q.play;
    for(const dest of points){
      for(let i=0;i<2000;i++){
        const dx=dest.x-p.pl.x,dz=dest.z-p.pl.z,d=Math.hypot(dx,dz);
        if(d<.015)break;
        const heading=Math.atan2(dx,dz);
        p.update(Math.min(.05,d/2.8),{x:0,y:1},heading-p.pl.yaw);
      }
      if(Math.hypot(dest.x-p.pl.x,dest.z-p.pl.z)>.035||p.missedOpen)return {ok:false,dest,actual:p.pl};
    }
    q.stepSim(3,.05);q.sync();return {ok:true};
  },points);
  expect(result.ok,JSON.stringify(result)).toBe(true);
}
async function act(page:Page,mode:'boat'|'walk',mobile:boolean){
  await expect(page.locator('#act')).toBeEnabled();
  if(mobile)await page.locator('#act').tap();else await page.locator('#act').click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(4,.05);q.sync();});
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Probe).play.mode)).toBe(mode);
}
test('통합 세 가상 잔교: 조작으로 하선하고 마을을 걸어 같은 배에 재승선',async({page,isMobile})=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_DJ_LAND==='0','통합 가상 잔교 활성 빌드 전용');
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?terrain=deokjeok&deokjeok=0');
  await page.waitForFunction(()=>!!window.__iiv?.ready);
  await page.locator('#go').click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.pause();q.clock.comp=0;});
  const active=await page.evaluate(()=>(window.__iiv as unknown as Probe).archipelago.entry.activePierIds);
  expect(active).toEqual(['deokjeok-pier','soya-test-pier','mungap-test-pier']);
  for(const [index,id] of active.entries()){
    const {site,berth,route}=await page.evaluate(({id,index})=>{
      const q=window.__iiv as unknown as Probe,p=q.play;
      const site=q.pierSites.find(s=>s.id===id)!;
      const berth=site.berths.find(b=>b.enabled&&b.side===(index===1?1:-1))!;
      let ready=false;
      for(let n=0;n<24*60;n++){
        q.setT(n/60);
        Object.assign(p.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});
        p.refresh();if(p.evalAct()==='land'){ready=true;break;}
      }
      if(!ready)throw Error('접안 창 없음: '+id);
      const d=q.deokjeok?.layout,s=q.soya?.layout;
      const route=index===0&&d?[d.zones.I,d.zones.W,d.zones.D,d.zones.G,d.zones.C,d.zones.I]:
        index===1&&s?[s.points.I,s.points.T,s.points.V,s.points.L,s.points.D,s.points.P,s.points.I]:[];
      q.sync();return {site,berth,route};
    },{id,index});
    const center=point(site,site.len-3),ramp=[point(site,0),...site.ramp!.inlandPath.map(a=>point(site,a.s,a.t))];
    await act(page,'walk',isMobile);
    await walk(page,[center,...ramp]);
    if(index===2)await walk(page,[MUNGAP_POINTS.I,MUNGAP_POINTS.F,MUNGAP_POINTS.N,MUNGAP_POINTS.P,MUNGAP_POINTS.O,MUNGAP_POINTS.B,MUNGAP_POINTS.I]);
    else await walk(page,route);
    await walk(page,[...ramp].reverse().concat(center,berth.foot));
    expect(await page.evaluate(()=>(window.__iiv as unknown as Probe).play.mooring?.berth.side)).toBe(berth.side);
    await act(page,'boat',isMobile);
  }
  expect(errors).toEqual([]);
});
