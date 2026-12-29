import {expect,test} from '@playwright/test';
import {writeFileSync} from 'node:fs';

if(process.env.PW_SWIFTSHADER==='1')test.use({deviceScaleFactor:1});

test('G11–G13 fixed high: deferred lighting, far shadow, restricted mirror and restore',async({page},testInfo)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&/THREE|shader|webgl/i.test(m.text()))errors.push(m.text());});
  if(process.env.PW_SWIFTSHADER==='1'){
    const view=page.viewportSize()!;
    await page.setViewportSize(view.width>view.height?{width:640,height:360}:{width:360,height:640});
  }
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=gfx-all&gfx=high&gfxfix=1&look=0');
  await page.waitForFunction(()=>window.__iiv?.ready===true);
  await page.evaluate(async()=>{
    const q=window.__iiv as any;
    q.pause();await q.assetsReady;if(q.mappedArtReady)await q.mappedArtReady;
  });
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  const evidence=await page.evaluate(async(checkContext)=>{
    const q=window.__iiv as any,s=q.sea,r=s.renderer,gl=r.getContext() as WebGL2RenderingContext;
    q.pause();q.settings.set({calm:true});q.clock.comp=0;
    // Same harbor pose as GFX reference C; keep world/boat/time fixed for all
    // measured frames so only the scheduled auxiliary pass changes.
    const [x,z,h]=[-405.9,-352.5,.392];
    Object.assign(q.play.boat,{x,z,h,v:0});q.play.refresh();q.sync();q.stepSim(1,0);
    const y=q.play.boatWaterY;
    s.camera.position.set(x-10*Math.sin(h),y+4,z-10*Math.cos(h));
    s.camera.lookAt(x+20*Math.sin(h),y+1,z+20*Math.cos(h));s.camera.updateMatrixWorld();
    s.setTide(q.level(q.clock.t),q.level(q.clock.t)+.1);s.setShadowFocus({x,y:0,z});
    // Restart the preview resources after the real models are loaded; this
    // guarantees the first display frame still has all three tasks pending.
    s.clearGfxResources();s.applyProfile();s.setTimeOfDay(10,.5);s.U.uTime.value=100;
    if(!s.skyLight||!s.farShadow||!s.mirror)throw Error('High lighting resources not active');
    const fixed=q.gfx();
    // Record genuine renderer/post exceptions even when production fallback
    // intentionally catches them. Keep the fallback state in the assertions.
    const exceptions:string[]=[];
    const render=r.render;
    r.render=(...args:any[])=>{
      try{return render.apply(r,args);}catch(e){exceptions.push('render: '+String((e as Error).stack??e));throw e;}
    };
    if(s.post){
      const chain=s.post, finish=chain.finish;
      chain.finish=(...args:any[])=>{
        try{return finish.apply(chain,args);}catch(e){exceptions.push('post: '+String((e as Error).stack??e));throw e;}
      };
    }
    const costs:Record<string,{calls:number;triangles:number;success:boolean}[]>={ibl:[],shadow:[],mirror:[]};
    for(const [name,effect] of Object.entries({ibl:s.skyLight,shadow:s.farShadow,mirror:s.mirror}) as [string,any][]){
      const update=effect.update;
      effect.update=(...args:any[])=>{
        const before={...r.info.render};const success=update.apply(effect,args);
        costs[name].push({calls:r.info.render.calls-before.calls,triangles:r.info.render.triangles-before.triangles,success});
        return success;
      };
    }
    const frames=[];
    for(let i=0;i<3;i++){
      q.renderNow();
      const g=q.gfx();
      frames.push({task:g.task,ibl:s.skyLight.updates,shadow:s.farShadow.updates,mirror:s.mirror.updates,
        mirrorK:s.mirror.uniforms.uMirrorK.value,total:s.info(),post:g.postPasses,gl:gl.getError()});
    }
    const lighting={env:!!s.scene.environment,intensity:s.scene.environmentIntensity,hemi:s.hemi.intensity,
      far:s.farShadow.uniforms.uFarK.value,nearSize:s.sunL.shadow.mapSize.x,
      mirrorSize:[s.mirror.target.width,s.mirror.target.height],touch:s.touch,draw:s.drawSize()};
    // Check actual mirror alpha, not just an allocated texture. Both the
    // clear sky and restricted scene geometry should exist in this view.
    const target=s.mirror.target;
    const reflection=new Uint8Array(target.width*target.height*4);
    r.readRenderTargetPixels(target,0,0,target.width,target.height,reflection);
    let empty=0,solid=0;
    for(let i=3;i<reflection.length;i+=4){if(reflection[i]===0)empty++;if(reflection[i]>0)solid++;}
    const selected=[...s.mirror.selectedNames];
    const snapshot=()=>({info:s.info(),texture:s.mirror.uniforms.uMirror.value?.uuid,
      matrix:s.mirror.uniforms.uMirrorMat.value.toArray(),strength:s.mirror.uniforms.uMirrorK.value,
      size:[s.mirror.target.width,s.mirror.target.height],updates:s.mirror.updates,
      background:s.scene.background?.getHexString(),lin:s.U.uLin.value,hdr:s.U.uHdr.value,
      defaultTarget:r.getRenderTarget()===null,shadowAuto:r.shadowMap.autoUpdate,
      camera:s.camera.matrixWorld.toArray()});
    const before=snapshot(),photoCam=s.camera.clone();
    photoCam.position.x+=1;photoCam.updateMatrixWorld();
    const jpeg=s.capture(photoCam,320,240),after=snapshot();
    const photoImage=new Image();photoImage.src=jpeg;await photoImage.decode();
    const photo={width:photoImage.width,height:photoImage.height,data:jpeg.startsWith('data:image/jpeg'),gl:gl.getError(),mirrorPass:costs.mirror.length};
    // Night never keeps yesterday's far-shadow strength.
    s.setTimeOfDay(22,.5);s.render(0,true);
    const night={far:s.farShadow.uniforms.uFarK.value,day:s.U.uShadow.value,gl:gl.getError()};
    const highMirror=s.mirror,highFar=s.farShadow,highSky=s.skyLight;
    // Exercise the same profile replacement as a governor downgrade. The
    // pinned query intentionally forbids public auto/manual tier switching.
    s.tier='mid';s.applyProfile();s.render(0,true);
    const mid={actual:q.gfx().actual,mirrorDisposed:highMirror.disposed,mirrorScene:!!s.scene.getObjectByName('gfx-mirror-terrain'),
      nearSize:s.sunL.shadow.mapSize.x,mirrorShader:s.waterMat.fragmentShader.includes('uMirrorMat'),gl:gl.getError()};
    s.tier='low';s.applyProfile();s.setTimeOfDay(10,.5);s.render(0,true);
    const low={actual:q.gfx().actual,skyDisposed:highSky.disposed,farDisposed:highFar.disposed,env:!!s.scene.environment,
      nearSize:s.sunL.shadow.mapSize.x,hemi:s.hemi.intensity,mirrorScene:!!s.scene.getObjectByName('gfx-mirror-terrain'),
      farShader:s.waterMat.fragmentShader.includes('uFarMat'),mirrorShader:s.waterMat.fragmentShader.includes('uMirrorMat'),
      gl:gl.getError(),failures:q.gfx().failures};
    // Optional driver recovery probe; not part of default repeated browser
    // runs. Restore has an explicit deadline and unsupported drivers are noted.
    let context:null|{supported:boolean;lost?:boolean;unchanged?:boolean;restored?:boolean;rebuilt?:boolean;tasks?:string[];gl?:number;failures?:string[]}=null;
    if(checkContext){
      const ext=gl.getExtension('WEBGL_lose_context');
      context={supported:!!ext};
      if(ext){
        const awaitEvent=(name:string)=>new Promise<void>((resolve,reject)=>{
          const done=()=>{clearTimeout(timer);resolve();};
          const timer=setTimeout(()=>{r.domElement.removeEventListener(name,done);reject(Error(name+' timeout'));},8000);
          r.domElement.addEventListener(name,done,{once:true});
        });
        s.tier='high';s.applyProfile();s.setTimeOfDay(10,.5);s.render(0,true);
        const priorSky=s.skyLight,priorFar=s.farShadow,priorMirror=s.mirror,priorInfo=JSON.stringify(s.info());
        const lost=awaitEvent('webglcontextlost');ext.loseContext();await lost;
        context.lost=s.contextLost;s.render(0,true);context.unchanged=JSON.stringify(s.info())===priorInfo;
        await new Promise(resolve=>setTimeout(resolve,250));
        const restored=awaitEvent('webglcontextrestored');ext.restoreContext();await restored;
        context.restored=!s.contextLost;
        const tasks:string[]=[];for(let i=0;i<3;i++){s.render(0,true);tasks.push(q.gfx().task);}
        context.rebuilt=s.skyLight!==priorSky&&s.farShadow!==priorFar&&s.mirror!==priorMirror
          &&!!s.scene.environment&&s.skyLight?.updates>0&&s.farShadow?.updates>0&&s.mirror?.updates>0;
        context.tasks=tasks;context.gl=gl.getError();context.failures=q.gfx().failures;
      }
    }
    return {fixed,frames,costs,lighting,exceptions,alpha:{empty,solid},selected,before,after,photo,night,mid,low,context};
  },process.env.GFX_CONTEXT_RESTORE==='1');
  const evidencePath=testInfo.outputPath('lighting-evidence.json');
  writeFileSync(evidencePath,JSON.stringify(evidence,null,2));
  await testInfo.attach('lighting-evidence',{path:evidencePath,contentType:'application/json'});
  console.info('lighting evidence',JSON.stringify({...evidence,before:undefined,after:undefined}));
  expect(evidence.fixed).toMatchObject({tier:'high',scale:1,actual:{ibl:true,shadow2:true,mirror:true}});
  expect(evidence.frames.map(f=>[f.task,f.ibl,f.shadow,f.mirror])).toEqual([
    ['ibl',1,0,0],['shadow',1,1,0],['mirror',1,1,1],
  ]);
  expect(evidence.frames.map(f=>f.mirrorK)).toEqual([0,0,1]);
  expect(evidence.frames.every(f=>f.post?.final===1)).toBe(true);
  expect(evidence.costs.ibl[0]).toEqual({calls:30,triangles:3456,success:true});
  expect(evidence.costs.shadow[0]).toEqual({calls:1,triangles:7938,success:true});
  expect(evidence.costs.mirror[0].success).toBe(true);
  expect(evidence.costs.mirror[0].calls).toBeLessThanOrEqual(20);
  expect(evidence.costs.mirror[0].triangles).toBeLessThanOrEqual(26000);
  expect(evidence.costs.mirror[0].triangles).toBeGreaterThanOrEqual(18050);
  expect(evidence.lighting).toMatchObject({env:true,intensity:.35,nearSize:2048});
  expect(evidence.lighting.hemi).toBeCloseTo((.45+1.33)*.75,7);
  expect(evidence.lighting.far).toBeGreaterThan(0);
  const mirrorScale=evidence.lighting.touch?.35:.5;
  expect(evidence.lighting.mirrorSize).toEqual([
    Math.round(evidence.lighting.draw.width*mirrorScale),Math.round(evidence.lighting.draw.height*mirrorScale),
  ]);
  expect(evidence.alpha.empty).toBeGreaterThan(0);expect(evidence.alpha.solid).toBeGreaterThan(0);
  expect(evidence.selected.length).toBeGreaterThan(0);
  expect(evidence.selected.every((n:string)=>!/trees|pine|foam|wake|trail/i.test(n))).toBe(true);
  expect(evidence.photo).toMatchObject({width:320,height:240,data:true,gl:0,mirrorPass:2});
  expect(evidence.before).toEqual(evidence.after);
  expect(evidence.night).toEqual({far:0,day:0,gl:0});
  expect(evidence.mid).toMatchObject({actual:{mirror:false,ibl:true,shadow2:true,post:true},mirrorDisposed:true,mirrorScene:false,nearSize:1024,mirrorShader:false,gl:0});
  expect(evidence.low).toMatchObject({actual:{mirror:false,ibl:false,shadow2:false,post:false},skyDisposed:true,farDisposed:true,
    env:false,nearSize:1024,mirrorScene:false,farShader:false,mirrorShader:false,gl:0,failures:[]});
  expect(evidence.low.hemi).toBeCloseTo(.45+1.33,7);
  expect(evidence.frames.every(f=>f.gl===0)).toBe(true);
  if(evidence.context?.supported)expect(evidence.context).toMatchObject({lost:true,unchanged:true,restored:true,rebuilt:true,tasks:['ibl','shadow','mirror'],gl:0,failures:[]});
  expect(evidence.exceptions).toEqual([]);
  expect(errors).toEqual([]);
});
