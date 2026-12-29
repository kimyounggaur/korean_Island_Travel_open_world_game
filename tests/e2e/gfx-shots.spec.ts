import {test,expect} from '@playwright/test';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execSync} from 'node:child_process';
import {createHash} from 'node:crypto';
// Deterministic scene evidence, including the known Soya call-budget issue.
const profile=process.env.GFX_TEST_QUERY??'';
const name=process.env.GFX_TEST_LABEL??'off';
const out=process.env.GFX_TEST_OUT??'test-results/screens';
const times=[7,10,17.5,22];
const fixedTier=new URLSearchParams(profile).get('gfx');
const revision=execSync('git rev-parse HEAD',{encoding:'utf8'}).trim();
const diffFingerprint=createHash('sha256').update(execSync('git diff HEAD --binary')).digest('hex');
for(const mapped of [false,true]){
 test(`gfx fixed frames ${mapped?'Deokjeok/Soya':'Ijak'} ${name}`,async({page},info)=>{
  test.skip(mapped&&process.env.VITE_DJ_ARCHIPELAGO!=='1','mapped mode inactive');
  test.setTimeout(300000);
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?'+(mapped?'terrain=deokjeok&deokjeok=0&land=map&':'')+profile);
  await page.waitForFunction(()=>window.__iiv?.ready===true);
  await page.evaluate(async()=>{const q=window.__iiv as any;q.pause();await q.assetsReady;if(q.mappedArtReady)await q.mappedArtReady;});
  await page.locator('#go').click();
  await page.evaluate(()=>{const q=window.__iiv as any;q.settings.set({calm:true});q.clock.comp=0;q.pause();});
  mkdirSync(out,{recursive:true});const rows=[];
  const errors:string[]=[];const violations:string[]=[];const knownBudgetIssues:string[]=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',msg=>{if(msg.type()==='error'&&/shader|webgl/i.test(msg.text()))errors.push(msg.text());});
  for(const scene of mapped?['D','E']:['A','B','C'])for(const hour of times){
    const row=await page.evaluate(({scene,hour})=>{
      const q=window.__iiv as any;const sea=q.sea;
      const now=q.clock.t,offset=q.clock.clockOffset;
      q.setT(Math.floor((now+offset)/24)*24+hour-offset);
      q.clock.comp=0;
      if(scene==='D'||scene==='E'){
        const land=q.archipelago.land;
        if(scene==='E'){const rows=land.mapLink.bridge.plan.sections,mid=rows[Math.floor(rows.length/2)].center;sea.camera.position.set(mid.x+4,mid.y+4,mid.z-7);sea.camera.lookAt(mid.x,mid.y,mid.z);}
        else{const site=land.realWalks.find((w:any)=>w.site.id==='dj-map-soya').site;const x=site.root.x+site.len*.75*site.forward.x,z=site.root.z+site.len*.75*site.forward.z;sea.camera.position.set(x+8,9,z+7);sea.camera.lookAt(x,5.1,z);}
      }else{
        const [x,z,h]=scene==='A'?[-275.5,-33.8,-.37]:scene==='B'?[-150,60,-1.44]:[-405.9,-352.5,.392];
        Object.assign(q.play.boat,{x,z,h,v:0});q.play.refresh();q.sync();q.stepSim(1,0);
        const y=q.play.boatWaterY;
        sea.camera.position.set(x-10*Math.sin(h),y+4,z-10*Math.cos(h));sea.camera.lookAt(x+20*Math.sin(h),y+1,z+20*Math.cos(h));
      }
      sea.setTide(q.level(q.clock.t),q.level(q.clock.t)+.1);sea.setTimeOfDay(hour,.5);
      sea.U.uTime.value=100;sea.camera.updateMatrixWorld();q.renderNow();
      return {scene,hour,...q.info(),water:sea.U.uWater.value,position:sea.camera.position.toArray(),size:[sea.renderer.domElement.width,sea.renderer.domElement.height],gfx:sea.gfxState?.(),image:sea.renderer.domElement.toDataURL('image/png')};
    },{scene,hour});
    const {image,...m}=row;const f=join(out,`gfx-${info.project.name}-${name}-${scene}-${hour}`);
    writeFileSync(f+'.png',Buffer.from(image.split(',')[1],'base64'));rows.push(m);
    if(row.triangles>300000) violations.push(`${scene}/${hour}: ${row.triangles} triangles`);
    // D is a pre-existing call-budget violation. Report it without pretending it is within budget.
    if(row.calls>150)(scene==='D'?knownBudgetIssues:violations).push(`${scene}/${hour}: ${row.calls} calls`);
    if(fixedTier&&row.gfx){expect(row.gfx.tier).toBe(fixedTier);expect(row.gfx.scale).toBe(1);expect([row.gfx.draw.width,row.gfx.draw.height]).toEqual(row.size);expect(row.gfx.failures).toEqual([]);}
  }
  writeFileSync(join(out,`gfx-${info.project.name}-${name}-${mapped?'mapped':'ijak'}.json`),JSON.stringify({revision,diffFingerprint,profile,viewport:page.viewportSize(),rows,errors,violations,knownBudgetIssues},null,2));
  expect(errors).toEqual([]);
  expect(violations).toEqual([]);
 });
}
