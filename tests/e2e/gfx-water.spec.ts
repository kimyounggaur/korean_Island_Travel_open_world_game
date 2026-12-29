import {test,expect} from '@playwright/test';

// Keep viewport geometry while avoiding enormous mobile software GPU buffers.
if(process.env.PW_SWIFTSHADER==='1')test.use({deviceScaleFactor:1});

for(const tier of ['low','mid','high'] as const){
  test(`gfx-sea ${tier}: physical pose, shader compilation, foam fade, spray reduced motion`,async({page})=>{
    const errors:string[]=[];
    if(process.env.PW_SWIFTSHADER==='1'&&test.info().project.name==='desktop')await page.setViewportSize({width:800,height:450});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'&&/THREE|shader|WebGL/.test(m.text()))errors.push(m.text());});
    await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
    await page.goto(`/?preview=gfx-sea&gfx=${tier}&gfxfix=1`);
    await page.waitForFunction(()=>window.__iiv?.ready===true);
    await page.evaluate(async()=>{const q=window.__iiv as any;q.pause();await q.assetsReady;});
    await page.locator('#go').click();
    const result=await page.evaluate(()=>{
      const q=window.__iiv as any,p=q.play,sea=q.sea,U=sea.U;
      q.pause();q.settings.set({calm:false,lever:false,sound:false});q.clock.comp=0;
      const offset=q.clock.clockOffset;
      q.setT(Math.floor((q.clock.t+offset)/24)*24+10-offset);
      p.resetForm();p.refresh();
      // Deterministic deep sea start, independent of start-tide presets.
      let loc:{x:number,z:number}|undefined;
      for(const z of [150,300,450,600,-300,-600])for(const x of [-600,-450,-300,-150,0,150,300,450,600]){
        if(!loc&&p.depthAt(x,z)>6&&p.depthAt(x,z+90)>5)loc={x,z};
      }
      if(!loc)throw new Error('No deep-sailing fixture');
      Object.assign(p.boat,{...loc,h:0,v:0,grounded:false,anchored:false,push:null});
      q.sync();
      const frame=(t:number)=>{
        U.uTime.value=t;q.stepSim(1,0);q.renderNow();
        return {physical:{...p.boat,mode:p.mode,waterY:p.boatWaterY},boatY:q.actors.boat.position.y,cameraY:sea.camera.position.y};
      };
      const first=frame(100),second=frame(102);
      const gfx=q.gfx();
      let foamActive=null,foamExpired=null,sprayActive=0,sprayCalm=0,calmPitch=1,calmRoll=1,speed=0;
      if(sea.foam&&sea.spray){
        sea.foam.stamps.clear();sea.spray.clear();
        p.boat.v=8;
        for(let i=0;i<200;i++){
          U.uTime.value=102+i*.05;
          q.stepSim(1,.05,['ArrowUp']);
        }
        U.uTime.value=112;q.renderNow();
        foamActive=sea.foam.diagnosticRead(sea.renderer);
        sprayActive=sea.spray.particles.count(U.uTime.value);
        speed=p.boat.v;
        q.settings.set({calm:true});q.stepSim(1,.05);q.renderNow();
        sprayCalm=sea.spray.particles.count(U.uTime.value);
        calmPitch=q.actors.boat.rotation.x;calmRoll=q.actors.boat.rotation.z;
        // Stop without trailing a coasting boat; expired stamp texture must be entirely empty.
        p.boat.v=0;U.uTime.value=120.1;q.stepSim(1,0);q.renderNow();
        foamExpired=sea.foam.diagnosticRead(sea.renderer);
      }
      return {first,second,gfx,foamActive,foamExpired,sprayActive,sprayCalm,calmPitch,calmRoll,speed,gl:sea.renderer.getContext().getError()};
    });
    expect(result.gfx.tier).toBe(tier);
    expect(result.gfx.actual.waves).toBe(true);
    expect(result.gfx.actual.post).toBe(false);
    expect(result.first.physical).toEqual(result.second.physical);
    expect(Math.abs(result.first.boatY-result.second.boatY)).toBeGreaterThan(.001);
    expect(result.first.cameraY).toBeCloseTo(result.second.cameraY,4);
    expect(result.gfx.actual.foam).toBe(tier!=='low');
    expect(result.gfx.actual.spray).toBe(tier!=='low');
    if(tier!=='low'){
      expect(result.speed).toBeGreaterThan(3);
      expect(result.foamActive?.centerNonzero).toBeGreaterThan(0);
      expect(result.foamExpired?.nonzero).toBe(0);
      expect(result.sprayActive).toBeGreaterThan(0);
      expect(result.sprayActive).toBeLessThanOrEqual(tier==='mid'?128:384);
      expect(result.sprayCalm).toBe(0);
      expect(result.calmPitch).toBeCloseTo(0);expect(result.calmRoll).toBeCloseTo(0);
    }
    expect(result.gl).toBe(0);
    expect(errors).toEqual([]);
  });
}
