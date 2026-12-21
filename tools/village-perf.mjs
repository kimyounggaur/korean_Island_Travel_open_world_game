/**
 * Run from the repo root: node tools/village-perf.mjs > village-perf.json
 * PW_CHROME_PATH and PW_SWIFTSHADER=1 are optional. No external requests.
 * --full uses the design's 10 s warmup plus three 30 s samples per scene.
 * --memory measures only synthetic schema-2 save sizes, with no browser.
 * A short run is a diagnostic only. The camera, time and actor positions are
 * staged with the Vite development probe, never written to a user's profile.
 */
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { deepStrictEqual } from 'node:assert';
import { gzipSync } from 'node:zlib';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

async function storageFixtures(server) {
  const {decodeVillage,noteIds,hintIds,askIds,islandIds,villageStorageRecord} =
    await server.ssrLoadModule('/src/journal/record-box.ts');
  const evidence=[
    ['note:1','stamp:bar-found','pair:buoy-keunpulan'],
    ['note:10','look:k01','quiz'],
    ['line:doyun-ebb','look:k01','compare:k01'],
    ['note:3','lamp:seen','lamp:interval'],
    ['note:7','music','look:k03'],
    ['note:5','stamp:road-found','pair:seungbong-beach'],
    ['note:4','resident:haneul','residents:all'],
    ['tune:daeijak','learn:daeijak','carry:daeijak>soijak'],
  ];
  const base={
    version:160,schema:2,generation:0,read:noteIds,
    hints:Object.fromEntries(hintIds.map(id=>[id,'visited'])),
    heard:['yeonok','doyun','haneul','chorong'].flatMap(speaker=>
      ['low','ebb','high','flood','extra'].map(phase=>speaker+'-'+phase)),
    lastNeapDay:12,
    asks:Object.fromEntries(askIds.map((id,i)=>[id,{state:'changed',revision:111+i}])),
    lamp:{observed:true,method:'interval'},residents:['haneul','doyun','chorong','sol'],
    chain:{state:'returned'},tunes:{heard:islandIds,learned:islandIds,
      carried:islandIds.flatMap(f=>islandIds.filter(t=>t!==f).map(t=>f+'>'+t))},
    book:Object.fromEntries(evidence.map(([heard,seen,sure],i)=>['b0'+(i+1),{heard,seen,sure}])),
  };
  const keys=['k01','k02','k03','k04','k05','k06','k07','k08:studio','k09','k10','k11:left','k11:right','k12'];
  function measure(allPhases,buoy=false) {
    const looked=Object.fromEntries(keys.map(k=>[k,{any:true,
      ...(k==='k01'||allPhases?{low:true}:{}),
      ...(k==='k01'||allPhases&&k!=='k06'?{high:true}:{})}]));
    const bindings=buoy?{1:'buoy-keunpulan',6:'buoy-keunpulan'}:{};
    const {memory}=decodeVillage({...base,looked,bindings},0);
    const stored=JSON.stringify(villageStorageRecord(memory));
    deepStrictEqual(decodeVillage(JSON.parse(stored),0).memory,memory);
    return {expanded:Buffer.byteLength(JSON.stringify(memory)),stored:Buffer.byteLength(stored)};
  }
  // Deliberately dense synthetic observations, not a claim of reachable save maxima.
  return {syntheticUTF8Bytes:{lookout:measure(false),lookoutExtra:measure(true),buoy:measure(false,true),buoyExtra:measure(true,true)}};
}

const full=process.argv.includes('--full');
const memoryOnly=process.argv.includes('--memory');
const git=(...args)=>spawnSync('git',args,{encoding:'utf8'}).stdout?.trim()||null;
const soft=process.env.PW_SWIFTSHADER==='1';
const viewport={width:full?1280:800,height:full?800:500};
const timing=full?{warm:10000,ms:30000,runs:3}:{warm:800,ms:2000,runs:1};
const result={
  revision:git('rev-parse','HEAD'),
  modifiedTrackedFiles:git('diff','--name-only','HEAD')?.split('\n')??[],
  mode:memoryOnly?'memory':full?'full':'diagnostic',timing,viewport,soft,
  settings:{sound:false,calm:true,camFollow:false}, t:1.13,
  profiles:{},errors:[],
};
if(existsSync('dist/assets')&&existsSync('dist/index.html')){
  const files=readdirSync('dist/assets').filter(f=>/\.(js|css)$/.test(f));
  const entry=readFileSync('dist/index.html','utf8');
  const cumulative=(names)=>names.reduce((sum,file)=>{
    const bytes=readFileSync(resolve('dist/assets',file));
    return {raw:sum.raw+bytes.length,gzip:sum.gzip+gzipSync(bytes).length};
  },{raw:0,gzip:0});
  result.builtAssets={htmlLinked:cumulative(files.filter(f=>entry.includes(f))),
    otherChunks:cumulative(files.filter(f=>!entry.includes(f)))};
}
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null}});
let browser;
try {
  result.storage=await storageFixtures(server);
  if(!memoryOnly) await benchmark();
} catch(error) {
  result.errors.push({message:error.message});
  throw error;
} finally {
  console.log(JSON.stringify(result,null,2));
  await browser?.close();await server.close();
}

async function benchmark() {
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({executablePath:process.env.PW_CHROME_PATH||undefined,
    args:soft?['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']:[]});
  result.browser=browser.version();
  let islands;
  for(const profile of ['village-all','tide-story','default']){
    const page=await browser.newPage({viewport});
    page.on('pageerror',e=>result.errors.push({profile,message:e.message}));
    await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
    await page.goto(url+'/?terrain=ijak'+(profile==='default'?'':'&preview='+profile),{timeout:90000});
    await page.waitForFunction(()=>window.__iiv?.ready,null,{timeout:90000});
    await page.locator('#go').click({timeout:60000});
    const data=await page.evaluate(async ({timing,islands,settings,t})=>{
      const q=window.__iiv;
      await q.assetsReady;
      if(!q.ijak)throw Error('Ijak layout unavailable');
      q.settings.set(settings);q.clock.comp=0;q.setT(t);
      const {camera,renderer,scene}=q.sea;
      const place=(p,yaw=0)=>{
        q.play.mode='walk';Object.assign(q.play.pl,{x:p.x,z:p.z,yaw});
        q.play.refresh();q.camFollow.reset(yaw);q.input.camYaw=0;q.rig.snap();
        q.stepSim(20,.05);q.sync();
        if(q.play.mode!=='walk'||q.play.warnOn||q.play.missedOpen)throw Error('Unsafe staging point');
      };
      const geometry={};
      scene.traverse(n=>{
        if(!n.geometry||!n.name.startsWith('village-'))return;
        const count=n.geometry.index?.count??n.geometry.getAttribute('position').count;
        geometry[n.name]=n.isPoints?{points:count}:{triangles:count/3};
      });
      const frame=()=>new Promise(r=>requestAnimationFrame(r));
      const snapshot=()=>({
        ...q.info(),elements:document.getElementsByTagName('*').length,memory:{...renderer.info.memory},camera:camera.position.toArray().map(v=>+v.toFixed(3)),
        rotation:camera.quaternion.toArray().map(v=>+v.toFixed(5)),
        water:+q.sea.U.uWater.value.toFixed(4),
      });
      const click=(selector)=>{
        const b=document.querySelector(selector);
        if(!b||b.hidden||b.disabled)throw Error('Inactive control '+selector);
        b.click();
      };
      const sample=async (drive=()=>{})=>{
        const start=performance.now(),out=[];
        let prev=start;
        while(performance.now()-start<timing.warm){drive();await frame();}
        for(let i=0;i<timing.runs;i++){
          const times=[],calls=[],triangles=[];
          const begin=prev=performance.now();
          do {
            drive();await frame();
            const now=performance.now(),info=q.info();
            times.push(now-prev);prev=now;calls.push(info.calls);triangles.push(info.triangles);
          }while(prev-begin<timing.ms||times.length<3);
          times.sort((a,b)=>a-b);
          const quantile=p=>+times[Math.ceil(times.length*p)-1].toFixed(2);
          out.push({elapsedMs:Math.round(prev-begin),frames:times.length,medianMs:quantile(.50),p95Ms:quantile(.95),
            calls:[Math.min(...calls),Math.max(...calls)],triangles:[Math.min(...triangles),Math.max(...triangles)]});
        }
        return out;
      };
      const zones=q.ijak.layout.zones;
      if(!islands){
        const points=q.tunes?.points;
        if(!points?.soijak||!points?.seungbong)throw Error('Expected both island boards');
        islands={soijak:points.soijak,seungbong:points.seungbong};
      }
      place(zones.plaza);
      const samples={plaza:await sample()};
      const draws={};
      const draw=name=>{q.renderNow();draws[name]=snapshot();};
      draw('plaza');
      if(q.asks){
        // Display the exact three existing meshes, without forging achievements.
        q.asks.d.scene.setVillageChanges(['haneul','yeonok','doyun']);
        draw('plazaDecorated');
        q.asks.d.scene.setVillageChanges([]);
      }
      for(const [id,point] of Object.entries(islands)){
        place(point,point.yaw+Math.PI);
        draw(id);
      }
      if(q.look){
        q.setT(5.7);
        const footprint=q.lookTargets.find(x=>x.id==='k06');
        if(!footprint)throw Error('Missing k06');
        place(footprint.at);draw('beforeScan');
        click('#look-scan');q.stepSim(2,.05);draw('scan');
        samples.scan=await sample(()=>{if(!q.look.active)click('#look-scan');});
        q.look.cancel();q.setT(t);
      }
      if(q.tunes){
        place(islands.soijak);draw('beforeTune');
        const open=()=>click('#village-tunes-action');
        open();q.stepSim(1,.05);draw('tune');
        if(!q.tunes.isOpen)throw Error('Tune menu did not open');
        let started=false;
        samples.tune=await sample(()=>{
          // A completed phrase may be waiting for its save to resolve. The
          // previous dialog still has a stop button until the menu refreshes.
          if(!q.tunes.isPlaying&&q.tunes.mode==='free')click('#village-tunes-dialog > button');
          started ||= q.tunes.isPlaying;
        });
        if(!started)throw Error('Tune did not start');
        q.tunes.close();q.stepSim(2,.05);
        for(let i=0;i<20;i++){open();q.tunes.close();q.stepSim(2,.05);}
        draw('tuneAfter20');
      }
      if(q.rewind){
        place(zones.plaza);
        click('[data-action="sit"]');q.stepSim(50,.05);draw('sitting');
        if(!q.rewind.open())throw Error('Rewind did not open');
        q.stepSim(1,.05);draw('rewindNow');
        const move=code=>window.dispatchEvent(new KeyboardEvent('keydown',{code,key:code,bubbles:true,cancelable:true}));
        move('Home');q.stepSim(1,.05);draw('rewindPast');
        if(q.rewind.view?.ago!==780)throw Error('Rewind did not reach the past');
        const track=document.querySelector('#rewind-track'),bounds=track.getBoundingClientRect();
        if(!bounds.width)throw Error('No rewind slider');
        const pointer=(type,fraction)=>track.dispatchEvent(new PointerEvent(type,{
          pointerId:42,pointerType:'mouse',bubbles:true,cancelable:true,
          clientX:bounds.left+fraction*bounds.width,clientY:bounds.top+bounds.height/2,
          buttons:type==='pointerup'?0:1,
        }));
        pointer('pointerdown',0);
        const start=performance.now();
        let moved=false;
        samples.rewind=await sample(()=>{
          pointer('pointermove',1-Math.abs(((performance.now()-start)/2000)%2-1));
          moved ||= q.rewind.view?.ago<780;
        });
        pointer('pointerup',0);
        if(!moved)throw Error('Rewind drag had no effect');
        q.rewind.cancel(false);q.stepSim(50,.05);draw('restored');
        for(let i=0;i<20;i++){if(!q.rewind.open())throw Error('Reopen failed');q.rewind.cancel(false);q.stepSim(2,.05);}
        draw('rewindAfter20');
      }
      q.pause();
      return {flags:q.loop,canvas:[renderer.domElement.width,renderer.domElement.height],islands,geometry,draws,samples};
    },{timing,islands,settings:result.settings,t:result.t});
    islands=data.islands;
    result.profiles[profile]=data;
    console.error(profile,JSON.stringify(data.samples));
    await page.close();
  }
  const reference=result.profiles.default.draws;
  for(const profile of ['village-all','tide-story']){
    const draws=result.profiles[profile].draws;
    for(const k of ['plaza','plazaDecorated','soijak','seungbong']){
      if(!draws[k])continue;
      const a=draws[k],b=reference[k==='plazaDecorated'?'plaza':k];
      if(JSON.stringify([a.camera,a.rotation,a.water])!==JSON.stringify([b.camera,b.rotation,b.water]))
        throw Error('Camera mismatch in '+profile+' '+k);
      a.deltaVsDefault={calls:a.calls-b.calls,triangles:a.triangles-b.triangles};
    }
  }
  if(result.errors.length)process.exitCode=1;
}
