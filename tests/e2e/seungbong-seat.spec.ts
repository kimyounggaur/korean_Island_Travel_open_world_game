import {expect,test,type Page} from '@playwright/test';
import type {PlaySession} from '../../src/play/session';
import type {Actors} from '../../src/render/actors';
import type {SeungbongLayout} from '../../src/seungbong/layout';
import type {SeatId,SeatedPose} from '../../src/seungbong/seat';

type Probe={ready:boolean;play:PlaySession;actors:Actors;seungbong:{layout:SeungbongLayout;state:()=>{seat:SeatId|null;seatPose:SeatedPose|null;seatAngles:Partial<Record<SeatId,number>>}};
  assetsReady:Promise<unknown>;setT(t:number):void;clock:{comp:number};settings:{set(v:object):void};input:{camYaw:number};sync():void;pause():void;stepSim(n:number,dt:number,keys?:string[]):void;renderNow():void};

const sample=async(page:Page)=>page.evaluate(()=>{
  const q=window.__iiv as unknown as Probe,p=q.play,s=q.seungbong.state();
  q.actors.person.updateMatrixWorld(true);
  function bone(name:string){const node=q.actors.person.getObjectByName(name);if(!node)return null;const m=node.matrixWorld.elements;return{x:m[12],y:m[13],z:m[14]};}
  return {seat:s.seat,pose:s.seatPose,angles:s.seatAngles,at:{x:p.pl.x,z:p.pl.z},support:p.walkSupport,
    clip:q.actors.personClip,hip:bone('Pelvis'),footL:bone('FootL'),footR:bone('FootR')};
});
const step=async(page:Page,n:number,keys:string[]=[])=>page.evaluate(({n,keys})=>{
  const q=window.__iiv as unknown as Probe;q.stepSim(n,.05,keys);q.sync();
},{n,keys});
async function approach(page:Page,id:SeatId){
  return page.evaluate(id=>{
    const q=window.__iiv as unknown as Probe,p=q.play,a=q.seungbong.layout.seatAccess?.[id];
    if(!a)throw Error('Missing surveyed seat approach '+id);
    // A DEV-only initial position at the activity hub, followed by actual input.
    p.mode='walk';p.pl.x=a.path[0].x;p.pl.z=a.path[0].z;p.refresh();q.sync();
    for(const t of a.path.slice(1)){
      for(let i=0;i<220;i++){
        const dx=t.x-p.pl.x,dz=t.z-p.pl.z,d=Math.hypot(dx,dz);
        if(d<.065)break;
        p.pl.yaw=Math.atan2(dx,dz);q.input.camYaw=0;
        q.stepSim(1,Math.min(.05,d/2.8),['KeyW']);
      }
      if(Math.hypot(t.x-p.pl.x,t.z-p.pl.z)>.13)throw Error('Could not walk certified approach '+id+' at '+JSON.stringify(p.pl));
    }
    q.stepSim(8,.05);q.sync();
    return{x:p.pl.x,z:p.pl.z};
  },id);
}

test('승봉도 흔들의자·그네 실제 리그 착석, 입력 안전 해제, 저동작',async({page,isMobile},testInfo)=>{
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?seungbong=1');
  await page.waitForFunction(()=>(window.__iiv as unknown as Probe|undefined)?.ready===true);
  await page.locator('#go').click();
  await page.evaluate(async()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause();await q.assetsReady;q.clock.comp=0;q.setT(1.13);
    q.settings.set({sound:false,calm:false,bigText:true,camFollow:false,lever:false});
    if(!q.actors.hasSeatedRig)throw Error('Actual traveler rig not loaded');
  });
  for(const id of ['rockingChair','swing'] as const){
    const label=id==='rockingChair'?'흔들의자에 앉기':'그네에 앉기';
    const entry=await approach(page,id);
    const button=page.getByRole('button',{name:label,exact:true});
    await expect(button).toBeVisible();
    const rect=await button.boundingBox();expect(rect).not.toBeNull();
    expect(await button.evaluate(el=>{
      const b=el.getBoundingClientRect(),t=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return el===t||el.contains(t);
    })).toBe(true);
    if(isMobile)await page.touchscreen.tap(rect!.x+rect!.width/2,rect!.y+rect!.height/2);else await button.click();
    await step(page,40);
    let s=await sample(page);
    expect(s.seat).toBe(id);expect(s.clip).toBe('Seat');
    expect(s.at).toEqual(entry);expect(s.support.kind).toBe('ground');
    expect(s.pose?.blend).toBe(1);
    expect(s.hip?.y).toBeCloseTo(s.pose!.pelvis.y,4);
    expect(s.footL?.z).toBeGreaterThan(s.pose!.pelvis.z);
    expect(s.footR?.z).toBeGreaterThan(s.pose!.pelvis.z);
    expect(Math.abs(s.angles[id]??0)).toBeGreaterThan(.002);
    const stand=page.locator('#seungbong-action');
    await expect(stand).toHaveText('일어서기');
    const overlaps=await stand.evaluate(el=>{
      const b=el.getBoundingClientRect();
      return ['#viewb','#shot','#form','#act','#run','#stick'].filter(sel=>{
        const target=document.querySelector(sel);
        if(!target||target.getClientRects().length===0||getComputedStyle(target).visibility==='hidden')return false;
        const r=target.getBoundingClientRect();
        return Math.min(b.right,r.right)-Math.max(b.left,r.left)>1&&Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>1;
      });
    });
    expect(overlaps,'Seating action must not cover movement/photo/view controls').toEqual([]);
    if(id==='rockingChair'){
      await page.evaluate(()=>{(window.__iiv as unknown as Probe).renderNow();});
      await page.screenshot({path:testInfo.outputPath('rocking-chair.png')});
      await page.locator('#seungbong-action').click();
      await step(page,14);
      expect((await sample(page)).seat).toBeNull();
      expect((await sample(page)).at).toEqual(entry);
    }else{
      await step(page,1,['KeyW']);
      s=await sample(page);expect(s.seat).toBeNull();expect(s.clip).not.toBe('Seat');expect(s.support.kind).toBe('ground');
      await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.settings.set({calm:true});});
      await approach(page,id);
      await page.getByRole('button',{name:label,exact:true}).click();
      await step(page,20);s=await sample(page);expect(s.pose?.blend).toBe(1);expect(s.pose?.tilt).toBe(0);expect(s.angles[id]).toBe(0);
      await page.evaluate(()=>{(window.__iiv as unknown as Probe).renderNow();});
      await page.screenshot({path:testInfo.outputPath('swing-calm.png')});
      await page.keyboard.press('Escape');await step(page,2);
      expect((await sample(page)).seat).toBeNull();
      // Dry-certified seats are above the entire tide envelope, so inject the
      // actual warning flag for one frame rather than falsify terrain/tides.
      await page.getByRole('button',{name:label,exact:true}).click();await step(page,2);
      const warned=await page.evaluate(()=>{
        const q=window.__iiv as unknown as Probe,p=q.play;
        p.warnOn=true;(p as unknown as {warnT:number}).warnT=.25;
        q.stepSim(1,.05);const s=q.seungbong.state();const result={warning:p.warnOn,seat:s.seat,support:p.walkSupport.kind};
        p.warnOn=false;return result;
      });
      expect(warned).toEqual({warning:true,seat:null,support:'ground'});
    }
  }
});
