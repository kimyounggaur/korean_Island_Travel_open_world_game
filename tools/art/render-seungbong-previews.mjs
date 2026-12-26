/** Render transparent PNGs directly from the stand-alone GLBs.
 * Start Vite, then: PW_CHROME_PATH=/path/chromium node tools/art/render-seungbong-previews.mjs http://127.0.0.1:5173
 */
import {chromium} from '@playwright/test';
import {readFileSync, writeFileSync} from 'node:fs';
const base=process.argv[2]??'http://127.0.0.1:5173';
const path='art/seungbong';
const manifest=JSON.parse(readFileSync(`${path}/manifest.json`,'utf8'));
const browser=await chromium.launch({headless:true, ...(process.env.PW_CHROME_PATH?{executablePath:process.env.PW_CHROME_PATH}:{}),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try{
 const page=await browser.newPage({viewport:{width:512,height:512},deviceScaleFactor:1});
 await page.goto(`${base}/tools/art/seungbong-model-preview.html`);await page.waitForFunction(()=>typeof window.previewModel==='function');
 for(const model of manifest.models){
  const png=await page.evaluate(file=>window.previewModel(file),model.file);
  const file=model.file.replace(/\.glb$/,'.png');writeFileSync(`${path}/${file}`,Buffer.from(png,'base64'));console.log(file);
 }
}finally{await browser.close();}
