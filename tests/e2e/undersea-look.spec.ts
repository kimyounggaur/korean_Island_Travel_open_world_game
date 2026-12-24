import {expect,test,type Page} from '@playwright/test';
import type { SeaScene } from '../../src/render/sea-scene';
import type { PlaySession } from '../../src/play/session';
import type { GameClock } from '../../src/play/clock';

// Software WebGL uses system RAM instead of a GPU; preserve the mobile CSS viewport and
// touch input in these tests, but avoid the high-DPR backing buffer when on SwiftShader.
if(process.env.PW_SWIFTSHADER==='1')test.use({deviceScaleFactor:1});

type Game={
  ready:boolean; sea:SeaScene; play:PlaySession; clock:GameClock;
  heightAt(x:number,z:number):number;level(t:number):number;setT(t:number):void;
  sync():void;pause():void;renderNow():void;
};

async function start(page:Page,preview='undersea'){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview='+preview);
  await page.waitForFunction(()=>(window.__iiv as unknown as Game)?.ready);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

test('물 밑 창의 셰이더는 그리기를 추가하지 않고 같은 시점의 모래를 드러낸다; 일반 사진은 창 없이 찍는다',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error'&&msg.text().includes('Shader'))errors.push(msg.text());});
  await start(page);
  const frame=await page.evaluate(async()=>{
    const g=window.__iiv as unknown as Game;
    g.pause();
    const sea=g.sea,x=-425,z=378;
    const y=g.heightAt(x,z);
    sea.setTide(3.38,3.5);sea.setTimeOfDay(12,.5);
    sea.camera.position.set(x,8.55,z+13);
    sea.camera.lookAt(x,y+2.6,z-1);
    sea.setUnderseaLens(null);
    sea.render(0,true);
    const before=sea.info(),normal=sea.capture(sea.camera,320,240);
    sea.setUnderseaLens({x:innerWidth/2,y:innerHeight/2,diameter:300},1);
    sea.render(0,true);
    const after=sea.info(),lens=sea.U.uLens.value.toArray();
    const ordinary=sea.capture(sea.camera,320,240),glass=sea.captureUndersea(sea.camera,320,240);
    const restored={on:sea.U.uLensOn.value,lens:sea.U.uLens.value.toArray()};
    async function sample(url:string){
      const img=new Image();img.src=url;await img.decode();
      const c=document.createElement('canvas');c.width=320;c.height=240;
      const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0);
      const d=ctx.getImageData(110,90,100,65).data;
      let r=0,g=0,b=0;const count=d.length/4;
      for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}
      return {r:r/count,g:g/count,b:b/count};
    }
    sea.setUnderseaLens(null);
    return {before,after,lens,restored,same:normal===ordinary,colors:[await sample(normal),await sample(glass)]};
  });
  expect(frame.before).toEqual(frame.after);
  expect(frame.restored).toEqual({on:1,lens:frame.lens});
  expect(frame.same).toBe(true);
  expect(frame.colors[1].r).toBeGreaterThan(frame.colors[0].r+8);
  expect(frame.colors[1].r-frame.colors[1].b).toBeGreaterThan(frame.colors[0].r-frame.colors[0].b+8);
  expect(errors).toEqual([]);
  console.info('undersea frame metrics',JSON.stringify({before:frame.before,after:frame.after,colors:frame.colors}));
});

test('물 밑 버튼은 저속 낮에 열리고 해도나 가속 시 닫히며 HUD와 겹치지 않는다',async({page,isMobile})=>{
  await start(page);
  await page.evaluate(()=>{
    const g=window.__iiv as unknown as Game;
    g.clock.comp=0;
    let t=g.clock.t;
    for(let i=0;i<48*60;i++){
      const hour=((t+g.clock.clockOffset)%24+24)%24;
      const depth=g.level(t)-g.heightAt(-425,378);
      if(hour>8&&hour<16&&depth>=2&&depth<=7)break;
      t+=1/60;
    }
    g.setT(t);
    Object.assign(g.play.boat,{x:-425,z:378,h:0,v:0,grounded:false});
    g.play.resetForm();g.play.refresh();g.sync();
  });
  const open=page.locator('#underseaAction'),lens=page.locator('#underseaLook');
  await expect(open).toBeVisible();
  await open.click();
  await expect(lens).toBeVisible();
  await expect(lens).toContainText('바닥까지');
  const circle=(await lens.boundingBox())!;
  expect(circle.width).toBeGreaterThanOrEqual(220);
  expect(circle.height).toBeCloseTo(circle.width);
  const clearance:Record<string,number>={};
  for(const id of ['tide','acts']){
    const rect=(await page.locator('#'+id).boundingBox())!;
    const x=circle.x+circle.width/2,y=circle.y+circle.height/2;
    const d=Math.hypot(Math.max(rect.x-x,0,x-rect.x-rect.width),Math.max(rect.y-y,0,y-rect.y-rect.height));
    expect(d+1).toBeGreaterThanOrEqual(circle.width/2);
    clearance[id]=d-circle.width/2;
  }
  console.info('undersea layout metrics',JSON.stringify({viewport:page.viewportSize(),circle,clearance}));
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Game).sea.U.uLensOn.value)).toBe(1);
  await page.locator('#bMap').click();
  await expect(lens).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#seaMap')).toBeHidden();
  if(isMobile)await open.click();else await page.keyboard.press('KeyB');
  await expect(lens).toBeVisible();
  // Force the existing boat's speed into the disallowed band without waiting for a long voyage.
  await page.evaluate(()=>{
    const g=window.__iiv as unknown as Game;
    g.play.boat.v=3.5;g.sync();
  });
  await expect(lens).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>(window.__iiv as unknown as Game).sea.U.uLensOn.value)).toBe(0);

  if(isMobile && (page.viewportSize()?.height??0)>(page.viewportSize()?.width??0)){
    await page.setViewportSize({width:360,height:640});
    await page.evaluate(()=>{const g=window.__iiv as unknown as Game;g.play.boat.v=0;g.sync();});
    await expect(open).toBeVisible();
    await open.click();
    // A viewport with too little free screen space should instruct the player to rotate,
    // not make a small or obstructed circle. Test the actual HUD sizes in either branch.
    await expect.poll(async()=>await lens.isVisible()||((await page.locator('#toast').textContent())??'').includes('가로')).toBe(true);
    if(await lens.isVisible()){
      const small=(await lens.boundingBox())!;
      expect(small.width).toBeGreaterThanOrEqual(220);
      for(const id of ['tide','acts']){
        const r=(await page.locator('#'+id).boundingBox())!;
        const x=small.x+small.width/2,y=small.y+small.height/2;
        expect(Math.hypot(Math.max(r.x-x,0,x-r.x-r.width),Math.max(r.y-y,0,y-r.y-r.height))+1).toBeGreaterThanOrEqual(small.width/2);
      }
      console.info('undersea 360x640',JSON.stringify(small));
    }else console.info('undersea 360x640: rotate guidance');
  }
});
