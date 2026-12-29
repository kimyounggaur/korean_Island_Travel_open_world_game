import {expect,test,type Page} from '@playwright/test';

// Keep mobile CSS dimensions and touch behavior, but avoid oversized software
// GPU backing buffers. Hardware runs retain their native profile DPR.
if(process.env.PW_SWIFTSHADER==='1')test.use({deviceScaleFactor:1});

async function start(page:Page,query=''){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?'+query);
  await page.waitForFunction(()=>window.__iiv?.ready===true);
  await page.evaluate(async()=>{
    const q=window.__iiv as any;
    await q.assetsReady;
    if(q.mappedArtReady)await q.mappedArtReady;
  });
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{
    const q=window.__iiv as any;
    q.pause();q.settings.set({calm:true});q.clock.comp=0;
  });
}
async function softwareViewport(page:Page){
  if(process.env.PW_SWIFTSHADER==='1'&&(page.viewportSize()?.width??0)>=1000){
    await page.setViewportSize({width:800,height:450});
  }
}
function captureErrors(page:Page){
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&/THREE|shader|webgl/i.test(m.text()))errors.push(m.text());});
  return errors;
}

test('G01 exact frozen terrain pixel round trip and triangle reduction',async({page})=>{
  const errors=captureErrors(page);
  await start(page);
  const evidence=await page.evaluate(()=>{
    const q=window.__iiv as any,s=q.sea;
    const [x,z,h]=[-275.5,-33.8,-.37];
    Object.assign(q.play.boat,{x,z,h,v:0});q.play.refresh();q.sync();q.stepSim(1,0);
    const y=q.play.boatWaterY;
    s.camera.position.set(x-10*Math.sin(h),y+4,z-10*Math.cos(h));
    s.camera.lookAt(x+20*Math.sin(h),y+1,z+20*Math.cos(h));
    s.setTimeOfDay(10,.5);s.U.uTime.value=100;s.camera.updateMatrixWorld();
    q.renderNow();
    const gl=s.renderer.getContext() as WebGL2RenderingContext;
    function render(on:boolean){
      s.setTiles(on);s.render(0,true);
      const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return {pixels,info:s.info()};
    }
    const a=render(false),b=render(true),c=render(false);
    let onDiff=0,offDiff=0;
    for(let i=0;i<a.pixels.length;i++){
      if(a.pixels[i]!==b.pixels[i])onDiff++;
      if(a.pixels[i]!==c.pixels[i])offDiff++;
    }
    return {onDiff,offDiff,off:a.info,on:b.info,again:c.info};
  });
  console.info('terrain parity',JSON.stringify(evidence));
  expect(evidence.offDiff).toBe(0);
  expect(evidence.onDiff).toBe(0);
  expect(evidence.again).toEqual(evidence.off);
  expect(evidence.on.triangles).toBeLessThan(evidence.off.triangles);
  expect(errors).toEqual([]);
});

test('G02 fixed quality, manual preference persistence, slowdown and responsive drawing size',async({page})=>{
  const errors=captureErrors(page);
  await softwareViewport(page);
  await start(page,'preview=gfx-quality&gfx=low&gfxfix=1');
  await page.locator('#bSettings').click();
  await expect(page.locator('#gfxChoice')).toBeVisible();
  await page.locator('#segGfx [data-v=high]').click();
  await expect(page.locator('#segGfx [data-v=high]')).toHaveAttribute('aria-pressed','true');
  const fixed=await page.evaluate(()=>{
    const q=window.__iiv as any;
    for(let i=0;i<600;i++)q.sea.observeFrame(.03,true);
    return q.gfx();
  });
  expect([fixed.tier,fixed.scale]).toEqual(['low',1]);
  expect(Object.values(fixed.actual).every(v=>!v)).toBe(true);
  // Dispose the old renderer before navigating (two heavy model buffers
  // temporarily coexist on memory-limited software GPU browsers).
  await page.evaluate(()=>{(window.__iiv as any).sea.dispose();});
  await start(page,'preview=gfx-quality');
  const slow=await page.evaluate(()=>{
    const q=window.__iiv as any,s=q.sea;
    const before=q.gfx();
    for(let i=0;i<100;i++)s.observeFrame(.03,false);
    const hidden=q.gfx();
    for(let i=0;i<100;i++)s.observeFrame(.25,true);
    const gap=q.gfx();
    for(let i=0;i<250;i++)s.observeFrame(.03,true);
    return {pref:q.settings.value.gfx,before,hidden,gap,after:q.gfx()};
  });
  expect(slow.pref).toBe('high');
  expect([slow.before.tier,slow.before.scale]).toEqual(['high',1]);
  expect([slow.hidden.tier,slow.hidden.scale]).toEqual(['high',1]);
  expect([slow.gap.tier,slow.gap.scale]).toEqual(['high',1]);
  expect([slow.after.tier,slow.after.scale]).toEqual(['high',.85]);
  expect(Object.values(slow.after.actual).every(v=>!v)).toBe(true);
  const view=page.viewportSize()!;
  await page.setViewportSize({width:view.height,height:view.width});
  await page.evaluate(()=>{(window.__iiv as any).sea.resize();});
  const rotated=await page.evaluate(()=>{
    const q=window.__iiv as any,s=q.sea;
    return {ratio:s.camera.aspect,viewport:innerWidth/innerHeight,draw:s.drawSize(),scale:q.gfx().scale};
  });
  expect(rotated.ratio).toBeCloseTo(rotated.viewport);
  expect(rotated.draw.width/rotated.draw.height).toBeCloseTo(rotated.viewport,1);
  expect(rotated.scale).toBe(.85);
  expect(errors).toEqual([]);
});

test('G03 neutral post versus direct game rendering, matching legacy photo and frame stats',async({page})=>{
  const errors=captureErrors(page);
  await softwareViewport(page);
  await start(page,'preview=gfx-post&gfx=mid&gfxfix=1');
  const evidence=await page.evaluate(()=>{
    const q=window.__iiv as any,s=q.sea,p=s.post;
    if(!p)throw Error('Post chain not available');
    const [x,z,h]=[-275.5,-33.8,-.37];
    Object.assign(q.play.boat,{x,z,h,v:0});q.play.refresh();q.sync();q.stepSim(1,0);
    const y=q.play.boatWaterY;
    s.camera.position.set(x-10*Math.sin(h),y+4,z-10*Math.cos(h));
    s.camera.lookAt(x+20*Math.sin(h),y+1,z+20*Math.cos(h));
    s.setTimeOfDay(7,.5);s.U.uTime.value=100;s.camera.updateMatrixWorld();
    q.renderNow();
    const gl=s.renderer.getContext() as WebGL2RenderingContext;
    function sample(){
      s.render(0,true);
      const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const info=s.info();
      const photo=s.capture(s.camera,320,240);
      return {pixels,info,photo,restored:s.info()};
    }
    const on=sample();
    let off:ReturnType<typeof sample>;
    // GFX_HDR shader revision has uHdr=0 outside the post target.
    // Temporarily detach the chain to compare exactly the same scene.
    try{s.post=null;off=sample();}finally{s.post=p;}
    let sum=0,big=0;
    for(let i=0;i<on.pixels.length;i+=4){
      let max=0;
      for(let k=0;k<3;k++){const d=Math.abs(on.pixels[i+k]-off.pixels[i+k]);sum+=d;max=Math.max(d,max);}
      if(max>8)big++;
    }
    const n=on.pixels.length/4;
    return {mean:sum/(3*n),ratioOver8:big/n,on:on.info,off:off.info,restored:[on.restored,off.restored],photoSame:on.photo===off.photo};
  });
  console.info('neutral parity',JSON.stringify(evidence));
  expect(evidence.mean).toBeLessThanOrEqual(2);
  expect(evidence.on.calls).toBe(evidence.off.calls+1);
  expect(evidence.on.triangles).toBe(evidence.off.triangles+2);
  expect(evidence.photoSame).toBe(true);
  expect(evidence.restored).toEqual([evidence.on,evidence.off]);
  expect(errors).toEqual([]);
});

test('G16 calm look, ordinary/undersea JPEG colors, and restoration after capture failure',async({page})=>{
  const errors=captureErrors(page);
  await softwareViewport(page);
  await start(page,'preview=gfx-grade&gfx=mid&gfxfix=1&look=1');
  const evidence=await page.evaluate(async()=>{
    const q=window.__iiv as any,s=q.sea;
    if(!s.post)throw Error('Post chain not available');
    const x=-425,z=378,y=q.heightAt(x,z);
    s.setTide(3.38,3.5);s.setTimeOfDay(12,.5);
    s.camera.position.set(x,8.55,z+13);s.camera.lookAt(x,y+2.6,z-1);s.camera.updateMatrixWorld();
    s.setUnderseaLens(null);s.U.uTime.value=100;
    const gl=s.renderer.getContext() as WebGL2RenderingContext;
    function draw(look:number,time:number){
      s.setLook(look);s.U.uTime.value=time;s.render(0,true);
      const px=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,px);
      let l=0;for(let i=0;i<px.length;i+=4)l+=.2126*px[i]+.7152*px[i+1]+.0722*px[i+2];
      return {px,l:l/(px.length/4),passes:{...s.post.last}};
    }
    const neutral=draw(0,100),gentle=draw(1,100),movie=draw(2,100);
    // Keep continuous water simulation time unchanged, but verify calm time
    // reaches the post chain as a constant, not a changing grain phase.
    s.setLook(1);s.render(0,true);
    s.post.finish({...s.postOptions(s.camera),time:1001,calm:true});
    const gentleAgain=new Uint8Array(gentle.px.length);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,gentleAgain);
    let repeatDiff=0;for(let i=0;i<gentle.px.length;i++)if(gentle.px[i]!==gentleAgain[i])repeatDiff++;
    const normal=s.capture(s.camera,320,240);
    s.setUnderseaLens({x:innerWidth/2,y:innerHeight/2,diameter:300},1);s.render(0,true);
    const snapshot=()=>({info:s.info(),draw:s.drawSize(),lin:s.U.uLin.value,hdr:s.U.uHdr.value,
      lens:s.U.uLens.value.toArray(),lensOn:s.U.uLensOn.value,wave:s.U.uSea.value,
      defaultTarget:s.renderer.getRenderTarget()===null,camera:s.camera.matrixWorld.toArray(),
      viewport:s.renderer.getCurrentViewport(s.post.target.viewport.clone()).toArray(),
      scissor:s.renderer.getScissor(s.post.target.scissor.clone()).toArray(),scissorTest:s.renderer.getScissorTest()});
    const before=snapshot(),ordinary=s.capture(s.camera,320,240),glass=s.captureUndersea(s.camera,320,240),after=snapshot();
    const renderer=s.renderer,read=renderer.readRenderTargetPixels;
    let injected=false;
    try{renderer.readRenderTargetPixels=()=>{throw Error('forced photo read failure');};
      s.capture(s.camera,320,240);
    }catch(e){injected=String(e).includes('forced photo read failure');}
    finally{renderer.readRenderTargetPixels=read;}
    const restored=snapshot();
    s.render(0,true);const afterNext=snapshot();
    async function sample(url:string){
      const image=new Image();image.src=url;await image.decode();
      const c=document.createElement('canvas');c.width=320;c.height=240;
      const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0);
      const d=ctx.getImageData(110,90,100,65).data;
      let r=0,b=0;for(let i=0;i<d.length;i+=4){r+=d[i];b+=d[i+2];}
      return {r:r/(d.length/4),b:b/(d.length/4),width:image.width,height:image.height};
    }
    return {ratio:gentle.l/neutral.l,look2:movie.l/neutral.l,repeatDiff,
      passes:[neutral.passes,gentle.passes,movie.passes],before,after,restored,afterNext,injected,
      same:normal===ordinary,colors:[await sample(normal),await sample(glass)]};
  });
  console.info('graded frame evidence',JSON.stringify({ratio:evidence.ratio,look2:evidence.look2,repeatDiff:evidence.repeatDiff,colors:evidence.colors,passes:evidence.passes}));
  expect(evidence.ratio).toBeGreaterThanOrEqual(.94);
  expect(evidence.ratio).toBeLessThanOrEqual(1.06);
  expect(evidence.repeatDiff).toBe(0);
  expect(evidence.passes[0]).toMatchObject({bright:0,blur:0,final:1});
  expect(evidence.passes[1]).toMatchObject({bright:1,blur:2,final:1});
  expect(evidence.same).toBe(true);
  expect(evidence.injected).toBe(true);
  expect(evidence.after).toEqual(evidence.before);
  expect(evidence.restored).toEqual(evidence.before);
  expect(evidence.afterNext).toEqual(evidence.before);
  for(const c of evidence.colors)expect([c.width,c.height]).toEqual([320,240]);
  expect(evidence.colors[1].r).toBeGreaterThan(evidence.colors[0].r+8);
  expect(evidence.colors[1].r-evidence.colors[1].b).toBeGreaterThan(evidence.colors[0].r-evidence.colors[0].b+8);
  expect(errors).toEqual([]);
});

test('G14 standalone high sun rays, shared extraction and off-camera suppression',async({page})=>{
  const errors=captureErrors(page);
  await softwareViewport(page);
  await start(page,'preview=gfx-rays&gfx=high&gfxfix=1');
  const evidence=await page.evaluate(()=>{
    const q=window.__iiv as any,s=q.sea;
    if(!s.post)throw Error('Post chain not available');
    s.setTimeOfDay(7,.5);s.U.uTime.value=100;
    s.camera.position.set(-150,5,60);
    const target=s.camera.position.clone().addScaledVector(s.sunDir,100);
    s.camera.lookAt(target);s.camera.updateMatrixWorld();s.render(0,true);
    const lit={...s.post.last};
    s.camera.lookAt(s.camera.position.clone().addScaledVector(s.sunDir,-100));
    s.camera.updateMatrixWorld();s.render(0,true);
    const behind={...s.post.last};
    s.setTimeOfDay(22,.5);s.camera.lookAt(s.camera.position.clone().addScaledVector(s.U.uSun.value,100));
    s.camera.updateMatrixWorld();s.render(0,true);
    return {lit,behind,night:{...s.post.last},flags:q.gfx().flags};
  });
  expect(evidence.flags).toMatchObject({rays:true,grade:false,post:true,quality:true});
  expect(evidence.lit).toMatchObject({bright:1,blur:0,rays:1,final:1});
  expect(evidence.lit.raysStrength).toBeGreaterThan(0);
  for(const suppressed of [evidence.behind,evidence.night])expect(suppressed).toMatchObject({bright:0,blur:0,rays:0,final:1,raysStrength:0});
  expect(errors).toEqual([]);
});
