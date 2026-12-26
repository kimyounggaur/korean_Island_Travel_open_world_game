/** Sample every delivered GLTF clip using actual Three.js animation evaluation. */
import {chromium} from '@playwright/test';
import {readFileSync,writeFileSync} from 'node:fs';
const dir='art/seungbong/production';
const app=process.argv[2]??'http://127.0.0.1:5396';
const b=await chromium.launch({headless:true,...(process.env.PW_CHROME_PATH?{executablePath:process.env.PW_CHROME_PATH}:{}),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try{
 const p=await b.newPage();p.setDefaultTimeout(90000);
 await p.goto(app+'/tools/art/seungbong-production-preview.html');await p.waitForFunction(()=>typeof window.loadModel==='function');
 const data=JSON.parse(readFileSync(dir+'/render-audit.json','utf8')).filter(r=>r.actions.length>0);
 const results=[];
 for(const d of data){
  await p.evaluate(f=>window.loadModel(f),d.file);
  const clips=await p.evaluate(()=>window.sampleMotion());
  if(clips.length!==d.actions.length)throw Error('clip count mismatch: '+d.file);
  results.push({file:d.file,clips});console.log(d.file,clips.length);
 }
 writeFileSync(dir+'/motion-audit.json',JSON.stringify(results,null,2)+'\n');
}finally{await b.close()}
