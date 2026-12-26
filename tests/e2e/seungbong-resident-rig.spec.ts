import {expect,test} from '@playwright/test';
test('승봉도 주민·동물 GLB 지연 로드, 실재 애니메이션, 악기 정확도 폴백',async({page},testInfo)=>{
  await page.route('**/sb-rig-probe',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="ko"><body><script type="module">
    import * as THREE from '/node_modules/.vite/deps/three.js';
    import {SeungbongResidentsScene} from '/src/render/seungbong-residents.ts';
    const parent=new THREE.Scene(),scene=new SeungbongResidentsScene(parent),camera=new THREE.Vector3(0,2,0);
    parent.background=new THREE.Color(0xe8daca);parent.add(new THREE.HemisphereLight(0xffffff,0x6e786b,2));
    const sun=new THREE.DirectionalLight(0xfff0d0,2);sun.position.set(3,7,4);parent.add(sun);
    const view=new THREE.PerspectiveCamera(37,2,.01,50);view.position.set(2,2.6,6.2);view.lookAt(2,.75,0);let renderer;
    function render(){if(!renderer){renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(800,400);document.body.append(renderer.domElement);}renderer.render(parent,view);}
    const actors=['baram','haesol','yeoul','morae','gureum'].map((id,i)=>({id,name:id,pose:'welcome',phase:'idle',phaseTime:0,point:{x:i,y:0,z:0},visible:true,walking:false,yaw:0,earPulse:0}));
    let elapsed=0,scoreTime,reducedMotion=false,far=true;
    function tick(){elapsed+=.05;camera.set(far?200:0,2,0);scene.update({actors,nearby:null,dialogue:null,followingDog:false},{camera,elapsed,scoreTime,reducedMotion});}
    const timer=setInterval(tick,50);window.probe={near(){far=false},walk(){actors[1].walking=true},calm(){reducedMotion=true},play(){actors[0].pose='performance';scoreTime=2.5;},state(){return scene.rigState()},render,dispose(){clearInterval(timer);scene.dispose();renderer?.dispose();},fallback(){
      const root=parent.getObjectByName('baram');return root.children.some(c=>c.name!=='production-resident-rig'&&c.visible);
    }};
    </script></body></html>`}));
  const requested:string[]=[];
  page.on('request',r=>{if(r.url().includes('/models/seungbong/'))requested.push(r.url())});
  await page.goto('/sb-rig-probe');
  type RigState={clip:string;time:number;visible:boolean};
  type Probe={near():void;walk():void;calm():void;play():void;state():Record<string,RigState>;dispose():void;fallback():boolean;render():void};
  const state=()=>page.evaluate(()=>(window as unknown as {probe:Probe}).probe.state());
  await page.waitForFunction(()=>!!(window as unknown as {probe:Probe}).probe);
  expect(requested).toHaveLength(0);
  await page.evaluate(()=>(window as unknown as {probe:Probe}).probe.near());
  await expect.poll(async()=>Object.keys(await state()).length).toBe(5);
  expect(requested).toHaveLength(5);
  await expect.poll(async()=>Object.values(await state()).every(s=>s.visible)).toBe(true);
  expect(await page.evaluate(()=>(window as unknown as {probe:Probe}).probe.fallback())).toBe(false);
  await page.evaluate(()=>(window as unknown as {probe:Probe}).probe.render());
  await page.locator('canvas').screenshot({path:testInfo.outputPath('rigged-residents.png')});
  await page.evaluate(()=>(window as unknown as {probe:Probe}).probe.walk());
  await expect.poll(async()=> (await state()).haesol.clip).toBe('walk');
  await expect.poll(async()=> (await state()).haesol.time).toBeGreaterThan(.1);
  await page.evaluate(()=>(window as unknown as {probe:Probe}).probe.calm());
  await page.waitForTimeout(200);
  const t=(await state()).haesol.time;
  await page.waitForTimeout(200);expect((await state()).haesol.time).toBeCloseTo(t,5);
  await page.evaluate(()=>(window as unknown as {probe:Probe}).probe.play());
  await expect.poll(async()=> (await state()).baram.visible).toBe(false);
  expect(await page.evaluate(()=>(window as unknown as {probe:Probe}).probe.fallback())).toBe(true);
  await page.evaluate(()=>(window as unknown as {probe:Probe}).probe.dispose());
});
