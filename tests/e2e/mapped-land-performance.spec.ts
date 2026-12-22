import {test,expect} from '@playwright/test';
test('지도 기반 에셋 장면 성능 및 화면',async({page},info)=>{
 test.skip(process.env.VITE_DJ_ARCHIPELAGO !== '1' || process.env.VITE_DJ_LAND === '0', '지도 기반 모드가 꺼져 있음');
 test.setTimeout(300000);
 await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
 await page.goto('/?terrain=deokjeok&deokjeok=0&land=map');
 await page.waitForFunction(()=>window.__iiv?.ready===true);
 await page.evaluate(async()=>{await (window.__iiv as any).mappedArtReady;});
 await page.locator('#go').click();
 const data=await page.evaluate(()=>{
   const q=window.__iiv as any;q.pause();
   const art=q.mappedLandArt(), rows=q.archipelago.land.mapLink.bridge.plan.sections;
   const mid=rows[Math.floor(rows.length/2)].center;
   q.sea.camera.position.set(mid.x+4,mid.y+4,mid.z-7);
   q.sea.camera.lookAt(mid.x,mid.y,mid.z);q.sea.camera.updateMatrixWorld();q.renderNow();
   const bridge=q.info();
   const site=q.archipelago.land.realWalks[0].site, x=site.root.x+site.len*.75*site.forward.x,z=site.root.z+site.len*.75*site.forward.z;
   q.sea.camera.position.set(x+8,9,z+7);q.sea.camera.lookAt(x,5.1,z);q.sea.camera.updateMatrixWorld();q.renderNow();
   const pier=q.info();return {bridge,pier,loaded:art.loaded.length,canvas:[q.sea.renderer.domElement.width,q.sea.renderer.domElement.height]};
 });
 console.log(info.project.name,JSON.stringify(data));
 expect(data.loaded).toBe(12);
 expect(data.bridge.triangles).toBeLessThanOrEqual(300000);
 expect(data.pier.triangles).toBeLessThanOrEqual(300000);
});
