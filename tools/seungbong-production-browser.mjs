/** Desktop/mobile EMULATION diagnostics; never a physical-device benchmark.
 * Run at repository root: PW_CHROME_PATH=/path/to/chrome PW_SWIFTSHADER=1 \
 * node tools/seungbong-production-browser.mjs
 * --props-only or --world-only selects an independent part.
 * --stage-only isolates stage screenshot/performance from cumulative world traversal.
 * SB_QA_PROFILE=desktop|phone|phone-landscape selects one sequential profile.
 * Whole-world camera passes inspect actual scene activation without redundant
 * GPU draws; the final stage sample restores and runs the real game renderer.
 * Separate from the existing Playwright 909-case catalog. Output and captures
 * are in the ignored test-results/seungbong-production-browser directory.
 */
import { createServer } from 'vite';
import { chromium, devices } from '@playwright/test';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const dir=resolve(process.env.SB_QA_OUT||'test-results/seungbong-production-browser');
mkdirSync(dir,{recursive:true});
const soft=process.env.PW_SWIFTSHADER==='1';
const stageOnly=process.argv.includes('--stage-only');
const worldOnly=stageOnly||process.argv.includes('--world-only'),propsOnly=process.argv.includes('--props-only');
const residentCabinIds=new Set(['SB19','SB20','SB41','SB42','SB43','SB44','SB45','SB46','SB52']);
const expectedWorldIds=JSON.parse(readFileSync('art/seungbong/production/manifest.json','utf8')).assets
  .filter(a=>a.type==='glb'&&!residentCabinIds.has(a.id)).map(a=>a.id).sort();
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null}});
const result={scope:'Chromium software/hardware desktop and virtual Pixel 7 viewport; no physical mobile device',soft,profiles:{},errors:[]};
let browser;
try {
  await server.listen();
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({executablePath:process.env.PW_CHROME_PATH||undefined,
    args:soft?['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']:[]});
  result.browser=browser.version();
  for(const [profile,device] of Object.entries({desktop:devices['Desktop Chrome'],phone:devices['Pixel 7'],'phone-landscape':devices['Pixel 7 landscape']})) {
    const {defaultBrowserType,...options}=device;
    if(process.env.SB_QA_PROFILE&&profile!==process.env.SB_QA_PROFILE)continue;
    console.error('Starting',profile,stageOnly?'stage-only':worldOnly?'world':propsOnly?'props':'combined');
    const page=await browser.newPage(options),logs=[],requested=new Set();
    const metrics={logs,requested:[],viewport:options.viewport,deviceScaleFactor:options.deviceScaleFactor};
    result.profiles[profile]=metrics;
    try {
      await page.addInitScript(()=>performance.setResourceTimingBufferSize(5000));
      page.on('pageerror',e=>logs.push(e.message));
      page.on('console',m=>{if(m.text().startsWith('SB_QA_AREA '))console.error(profile,m.text());});
      page.on('response',r=>{if(r.url().includes('/models/seungbong/'))requested.add(`${r.status()} ${new URL(r.url()).pathname}`);});
      await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
      if(!worldOnly){
      await page.route('**/sb-production-props-probe',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#e8daca}#residents,#cabin{width:100vw;height:48vh;overflow:hidden}canvas{display:block;width:100%;height:100%}</style></head><body><div id="residents"></div><div id="cabin"></div><script type="module">
        import * as THREE from '/node_modules/.vite/deps/three.js';
        import {SeungbongResidentsScene} from '/src/render/seungbong-residents.ts';
        import {mountSeungbongCabinScene} from '/src/render/seungbong-cabin.ts';
        const parent=new THREE.Scene(),scene=new SeungbongResidentsScene(parent),camera=new THREE.PerspectiveCamera(36,1,.01,50);
        const host=document.getElementById('residents'),renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
        renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));renderer.setSize(host.clientWidth,host.clientHeight,false);host.append(renderer.domElement);
        camera.aspect=host.clientWidth/host.clientHeight;camera.updateProjectionMatrix();camera.position.set(2,2.8,8.8);camera.lookAt(2,.8,0);
        parent.background=new THREE.Color(0xe8daca);parent.add(new THREE.HemisphereLight(0xffffff,0x6e786b,2));
        const light=new THREE.DirectionalLight(0xfff0d0,2);light.position.set(3,7,4);parent.add(light);
        const ids=['baram','haesol','yeoul','morae','gureum'];
        const actors=ids.map((id,i)=>({id,name:id,pose:i===0?'practice':i===2?'notebook':'welcome',phase:'idle',phaseTime:0,point:{x:i,y:0,z:0},visible:true,walking:false,yaw:0,earPulse:0}));
        let elapsed=0,scoreTime;
        const draw=()=>{elapsed+=.05;scene.update({actors,nearby:null,dialogue:null,followingDog:false},{camera:camera.position,elapsed,scoreTime});renderer.render(parent,camera);};
        let timer=setInterval(draw,100);
        const cabin=mountSeungbongCabinScene(document.getElementById('cabin'),'3D cabin diagnostic',()=>{});cabin.setView('desk');
        window.probe={state:()=>({props:scene.productionState(),rigs:scene.rigState(),radio:cabin.productionState(),available:cabin.available}),
          score(){actors[0].pose='performance';scoreTime=0;draw();},draw,freeze(){clearInterval(timer);draw();},
          exactTips(){return ['left','right'].map(side=>{const arm=parent.getObjectByName('baram-mallet-'+side);const tip=arm.getObjectByName('StrikeTip');return tip?tip.getWorldPosition(new THREE.Vector3()).distanceTo(arm.localToWorld(new THREE.Vector3(0,.19,0))):null;});},
          rigGripErrors(){const resident=parent.getObjectByName('baram').getObjectByName('production-resident-rig');const notebookResident=parent.getObjectByName('yeoul').getObjectByName('production-resident-rig');return [[resident,'HandSocketL','GripSocket'],[resident,'HandSocketR','GripSocket'],[notebookResident,'HandSocketL','HandSocket']].map(([r,s,n])=>{const socket=r.getObjectByName(s),prop=socket.getObjectByName(n);return prop?prop.getWorldPosition(new THREE.Vector3()).distanceTo(socket.getWorldPosition(new THREE.Vector3())):null;});},
          fallbackMallets(){return ['left','right'].map(side=>{const arm=parent.getObjectByName('baram-mallet-'+side);return arm.visible&&arm.children.some(c=>c.isMesh&&c.visible);});},
          async sample(){clearInterval(timer);await new Promise(r=>requestAnimationFrame(r));const times=[],calls=[],triangles=[];for(let i=0;i<15;i++){const start=performance.now();draw();await new Promise(r=>requestAnimationFrame(r));if(i>=3){times.push(performance.now()-start);calls.push(renderer.info.render.calls);triangles.push(renderer.info.render.triangles);}}const sorted=times.sort((a,b)=>a-b);return {frames:times.length,medianMs:sorted[Math.ceil(.5*sorted.length)-1],p95Ms:sorted[Math.ceil(.95*sorted.length)-1],calls:[Math.min(...calls),Math.max(...calls)],triangles:[Math.min(...triangles),Math.max(...triangles)],memory:{...renderer.info.memory},canvas:[renderer.domElement.width,renderer.domElement.height]};},
          dispose(){clearInterval(timer);scene.dispose();cabin.dispose();renderer.dispose();}
        };
      </script></body></html>`}));
      await page.goto(origin+'/sb-production-props-probe',{timeout:120000});
      await page.waitForFunction(()=>{
        const q=window.probe?.state();return q&&['SB19','SB20','SB44'].every(id=>q.props.activeIds.includes(id))&&q.radio.activeIds.includes('SB52')&&Object.values(q.rigs).filter(r=>r.visible).length===5;
      },null,{timeout:120000});
      metrics.practice=await page.evaluate(()=>window.probe.state());
      assert.equal(metrics.practice.rigs.baram.clip,'play_alternating');
      assert.equal(metrics.practice.rigs.yeoul.clip,'open_notebook');
      assert.ok(metrics.practice.available);
      metrics.rigGripErrors=await page.evaluate(()=>window.probe.rigGripErrors());
      assert.ok(metrics.rigGripErrors.every(e=>typeof e==='number'&&e<1e-5),'native hand sockets must match animated prop grips');
      await page.evaluate(()=>window.probe.freeze());
      await page.screenshot({path:resolve(dir,profile+'-practice-cabin.png'),timeout:120000});
      await page.evaluate(()=>window.probe.score());
      await page.waitForFunction(()=>{
        const q=window.probe.state();return ['SB19','SB20'].every(id=>q.props.batches.some(b=>b.key==='resident-exact-'+id&&b.visible))&&!q.rigs.baram.visible;
      },null,{timeout:120000});
      metrics.exact=await page.evaluate(()=>({state:window.probe.state(),tipErrors:window.probe.exactTips()}));
      assert.ok(metrics.exact.tipErrors.every(e=>typeof e==='number'&&e<1e-5),'exact world strike tips must match original target');
      await page.screenshot({path:resolve(dir,profile+'-exact-cabin.png'),timeout:120000});
      metrics.residentsRender=await page.evaluate(()=>window.probe.sample());
      await page.evaluate(()=>window.probe.dispose());
      if(profile==='desktop'){
        // Failure isolation: all four new prop URLs fail, original exact
        // mallets and event-rendered radio still work. Existing rigs load.
        const failures=/\/models\/seungbong\/sb_(19|20|44|52)_/;
        await page.route(failures,r=>r.abort('failed'));
        await page.goto(origin+'/sb-production-props-probe',{timeout:120000});
        await page.waitForFunction(()=>{const q=window.probe?.state();return q&&['SB19','SB20','SB44'].every(id=>q.props.failedIds.includes(id))&&q.radio.failedIds.includes('SB52');},null,{timeout:120000});
        await page.evaluate(()=>window.probe.score());
        metrics.failedPropFallback=await page.evaluate(()=>({state:window.probe.state(),mallets:window.probe.fallbackMallets()}));
        assert.ok(metrics.failedPropFallback.state.available);
        assert.deepEqual(metrics.failedPropFallback.mallets,[true,true]);
        await page.evaluate(()=>window.probe.dispose());
        await page.unroute(failures);
      }
      }
      if(!propsOnly){
        // The game itself, not an asset-gallery substitution. Camera staging is
        // test-only and avoids altering walking/support or persisted player data.
        await page.goto(origin+'/?terrain=ijak',{timeout:120000});
        await page.waitForFunction(()=>window.__iiv?.ready&&window.__iiv?.seungbong,{},{timeout:120000});
        await page.locator('#go').click({timeout:120000});
        const world=await page.evaluate(async(stageOnly)=>{
          const q=window.__iiv;q.pause();await q.assetsReady;q.clock.comp=0;
          const resourceEntries=performance.getEntriesByType('resource'),startupGlbs=resourceEntries.filter(r=>r.name.includes('/models/seungbong/'));
          const startupResources={entries:resourceEntries.length,transferBytes:resourceEntries.reduce((n,r)=>n+r.transferSize,0),seungbongGlbs:startupGlbs.length,seungbongTransferBytes:startupGlbs.reduce((n,r)=>n+r.transferSize,0)};
          q.settings.set({sound:false,calm:true,camFollow:false,lever:false});
          const layout=q.seungbong.layout,results={},seen=new Set(),loadedEver=new Set(),failedEver=new Set();
          let maxReadyCache=0;
          const all=()=>q.seungbong.production().world;
          const observe=snap=>{
            for(const id of snap.activeIds)seen.add(id);
            for(const id of snap.loadedIds)loadedEver.add(id);
            for(const id of snap.failedIds)failedEver.add(id);
            maxReadyCache=Math.max(maxReadyCache,snap.loadedIds.length);
            return snap;
          };
          const camera=q.sea.camera,renderer=q.sea.renderer;
          // While visiting the installation graph, avoid redundant full-world
          // GPU draws; q.renderNow still runs the actual game's scene update.
          // Stage frame timing below restores the renderer and draws normally.
          const render=q.sea.render;q.sea.render=()=>{};
          const position=(p,stageSample=false)=>{
            // Tight touch-device LOD needs closer activation inspections.
            // Keep the final measurement camera identical for comparison.
            camera.position.set(p.x+(stageSample?4:1.5),p.y+(stageSample?3.1:2.1),p.z+(stageSample?5.6:2.2));
            camera.lookAt(p.x,p.y+.8,p.z);camera.updateMatrixWorld(true);
          };
          const settle=async()=>{
            let repeats=0,prior='';
            for(let i=0;i<50;i++){
              q.renderNow();await new Promise(r=>setTimeout(r,200));
              const snap=observe(all()),next=JSON.stringify(snap.models);
              repeats=next===prior&&!snap.models.some(m=>m.state==='loading')?repeats+1:0;prior=next;
              if(repeats>=2){q.renderNow();return observe(all());}
            }return observe(all());
          };
          const inspect=async(name,p,stageSample=false)=>{position(p,stageSample);const value=await settle();for(const id of value.activeIds)seen.add(id);console.log('SB_QA_AREA '+name+' '+seen.size);results[name]={activeIds:value.activeIds,loadedIds:value.loadedIds,failedIds:value.failedIds};};
          if(!stageOnly){
          for(const [name,zone] of Object.entries(layout.zones))if(zone)await inspect(name,zone);
          for(const [name,fixture] of Object.entries(layout.fixtures))if(fixture)await inspect('fixture-'+name,fixture);
          const beach=layout.zones.beach;
          if(beach){
            const v=beach.seaDirection;
            await inspect('beach-shore-details',{x:beach.x+v.x*10,y:beach.y,z:beach.z+v.z*10});
          }
          for(const [i,stop] of (layout.longTrail?.stops??[]).entries())await inspect('trail-stop-'+i,stop);
          const {fitProductionDeck}=await import('/src/render/seungbong-production-trail.ts');
          for(const [i,d] of (layout.longTrail?.decks??[]).entries()){
            // Actual authored insets can be far from a long deck midpoint.
            for(const id of ['SB29','SB30']){
              const fit=fitProductionDeck(d,id);
              if(fit){const [x,y,z]=fit.placement.position;await inspect('trail-deck-'+i+'-'+id,{x,y,z});}
            }
            await inspect('trail-deck-'+i+'-end',d.sections.at(-1).center);
          }
          for(const season of ['spring','summer','autumn','winter']){
            await q.journal.updateSeungbong({type:'season',season});await inspect('stage-'+season,layout.fixtures.stage??layout.zones.stage);
          }
          await q.journal.updateSeungbong({type:'season',season:'base'});
          }
          await inspect('stage-final',layout.zones.stage,true);
          q.sea.render=render;
          const times=[];
          for(let i=0;i<8;i++){
            const t=performance.now();q.renderNow();await new Promise(r=>requestAnimationFrame(r));if(i>=2)times.push(performance.now()-t);
          }
          const sorted=times.sort((a,b)=>a-b),snapshot=observe(all());
          return {cameraScope:stageOnly?'stage-only':'full-world-traversal',startupResources,installedIds:snapshot.models.map(m=>m.id),visibleEverIds:[...seen].sort(),loadedEverIds:[...loadedEver].sort(),loadedIds:snapshot.loadedIds,failedEverIds:[...failedEver].sort(),failedIds:snapshot.failedIds,maxReadyCache,areas:results,
            stageFrameSample:{frames:times.length,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,medianMs:sorted[Math.ceil(.5*times.length)-1],p95Ms:sorted[Math.ceil(.95*times.length)-1],memory:{...renderer.info.memory},canvas:[renderer.domElement.width,renderer.domElement.height]}};
        },stageOnly);
        metrics.gameWorld=world;
        console.error(profile,'real game camera passes',world.visibleEverIds.length,'active IDs');
        assert.deepEqual([...world.installedIds].sort(),expectedWorldIds,'Every world GLB in the production manifest must have an installed game scene batch');
        assert.deepEqual(world.failedEverIds,[], 'World production loader failures including any later-evicted model');
        const notVisible=world.installedIds.filter(id=>!world.visibleEverIds.includes(id));
        if(!stageOnly){
          assert.deepEqual(notVisible,[], 'Installed world ids never active in surveyed camera passes');
          assert.deepEqual(world.loadedEverIds,expectedWorldIds,'Every GLB loaded during traversal, even if later evicted');
        }
        await page.screenshot({path:resolve(dir,profile+'-game-stage.png'),timeout:120000});
      }
      metrics.requested=[...requested].sort();
      assert.deepEqual(logs,[]);
    } catch(error) {
      result.errors.push({profile,message:error.message});
      metrics.requested=[...requested].sort();
      console.error(profile,error.message);
    } finally { await page.close(); }
  }
} finally {
  await browser?.close();await server.close();
  writeFileSync(resolve(dir,'report.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
}
if(result.errors.length)process.exitCode=1;
