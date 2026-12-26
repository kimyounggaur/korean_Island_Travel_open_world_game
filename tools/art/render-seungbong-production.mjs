/** Render/QA transparent game art without editing pixels; use a running Vite server. */
import {chromium} from '@playwright/test';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
const app=process.argv[2]??'http://127.0.0.1:5396';
const dir='art/seungbong/production';const proof=dir+'/views';mkdirSync(proof,{recursive:true});
const b=await chromium.launch({headless:true,...(process.env.PW_CHROME_PATH?{executablePath:process.env.PW_CHROME_PATH}:{}),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try{
 const p=await b.newPage({viewport:{width:512,height:512},deviceScaleFactor:1});p.setDefaultTimeout(90000);p.on('pageerror',e=>console.error('PAGE',e));await p.goto(app+'/tools/art/seungbong-production-preview.html');await p.waitForFunction(()=>typeof window.loadModel==='function');
 const results=[];
 for(const file of readdirSync(dir).filter(x=>x.endsWith('.glb')).sort()){
  const info=await p.evaluate(f=>window.loadModel(f),file);const base=file.replace('.glb','');
  for(const [view,w,h] of [['iso',512,512],['front',192,192],['side',192,192],['back',192,192],['mobile',180,320]]){
   const frame=await p.evaluate(spec=>window.raster(spec),{view,w,h});writeFileSync((view==='iso'?dir:proof)+'/'+base+(view==='iso'?'':'_'+view)+'.png',Buffer.from(frame.data,'base64'));
   if(view==='iso')info.dimensions=frame.bounds.map(x=>+x.toFixed(4));
  }
  if(!info.meshes||info.triangles<2||info.dimensions.some(v=>!Number.isFinite(v)||v<=0))throw Error('malformed:'+file);
  results.push({file,...info});console.log(file,info.triangles,info.actions.length);
 }
 for(const name of readdirSync(dir).filter(x=>x.endsWith('.svg')).sort()){
  const base=name.replace('.svg',''),src=readFileSync(dir+'/'+name,'utf8'),sz=name.startsWith('sb_49_')?[[1024,768,''],[256,192,'_thumb']]:[[256,256,''],[24,24,'_24'],[32,32,'_32'],[48,48,'_48']];
  for(const [w,h,suffix] of sz){const data=await p.evaluate(({src,w,h})=>window.svgRaster(src,w,h),{src,w,h});writeFileSync(dir+'/'+base+suffix+'.png',Buffer.from(data,'base64'));}
 }
 writeFileSync(dir+'/render-audit.json',JSON.stringify(results,null,2)+'\n');
}finally{await b.close()}
