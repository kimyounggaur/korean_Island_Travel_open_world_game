import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const models = [
  ['coastal_boat','연안 탐사선'], ['traveler','섬 여행자'], ['observation_buoy','관측 부표'], ['observation_post','관측 표식'],
  ['pier_deck','선착장 상판'], ['pier_pile','선착장 기둥'], ['mooring_bollard','계선주'], ['rope_rail','밧줄 난간'],
  ['pine_windswept','바람 맞은 해송'], ['pine_round','둥근 해송'], ['shore_rock','해안 암반'], ['pebble_patch','물가 잔돌'],
  ['breakwater_cap','방파제 윗길 판'], ['breakwater_armor','테트라포드 더미'], ['harbor_light','방파제 등대'], ['waiting_shelter','간이 대합실'],
  ['pier_fender','고무 완충재'], ['pier_ladder','접안 사다리'], ['pier_lifebuoy','구명환'], ['pier_rope','정박 밧줄'],
  ['pier_sign','선착장 안내판'], ['pier_lamp','선착장 가로등'], ['pier_tide_post','수위 기둥'], ['pier_ramp','목재 경사로'],
];
const select=(id:string)=>document.querySelector<HTMLSelectElement>('#'+id)!;
const item=select('item'), quality=select('quality'), action=select('action');
models.forEach(([key,name],i)=>item.add(new Option(String(i+1).padStart(2,'0')+'  '+name,key)));
const output=document.querySelector('output')!;
const canvas=document.querySelector('canvas')!;
const pause=document.querySelector<HTMLButtonElement>('#pause')!;
const spin=document.querySelector<HTMLButtonElement>('#spin')!;
const formControls=document.querySelector<HTMLElement>('#transform-controls')!;
const formProgress=document.querySelector<HTMLInputElement>('#transform-progress')!;
const formTime=document.querySelector<HTMLElement>('#transform-time')!;
const reverse=document.querySelector<HTMLButtonElement>('#transform-reverse')!;
let formAction:T.AnimationAction|undefined;
let progress=0, direction=1;
const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,60);
const renderer=new T.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(2,devicePixelRatio));
renderer.setClearColor(0xf6f3eb);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
const light=new T.DirectionalLight(0xffedd5,2.2);
light.position.set(3,6,3); light.castShadow=true;
light.shadow.mapSize.set(1024,1024);
Object.assign(light.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.1,far:15});
light.shadow.normalBias=.008; light.shadow.bias=-.0004; light.shadow.radius=3;
const fill=new T.DirectionalLight(0xffe2b0,1.6);
fill.position.set(-2,4,-5);
const plane=new T.Mesh(new T.PlaneGeometry(18,18),new T.ShadowMaterial({opacity:.16,color:0x554530}));
plane.rotation.x=-Math.PI/2; plane.receiveShadow=true;
scene.add(light,fill,new T.HemisphereLight(0xe7faff,0xb8a997,1.95),plane);
const controls=new OrbitControls(camera,canvas);
controls.enablePan=false; controls.autoRotateSpeed=2.3; controls.minZoom=.38; controls.maxZoom=10;
let mixer:T.AnimationMixer|undefined, clips:T.AnimationClip[]=[], current:T.Group|undefined, serial=0;
let front=1, dirty=true;
controls.addEventListener('change',()=>{dirty=true;});
function cameraView(view:string) {
  const flat=['pier_deck','pebble_patch','shore_rock','breakwater_cap','pier_rope','pier_ramp'].includes(item.value);
  const tall=['traveler','observation_buoy','observation_post','pier_pile','harbor_light','pier_lamp','pier_tide_post','pier_ladder','pier_fender'].includes(item.value);
  const d=new T.Vector3(.65, flat ? .8 : tall ? .21 : .4, front);
  if(view==='front') d.set(0,0,front);
  if(view==='back') d.set(0,0,-front);
  if(view==='side') d.set(1,0,0);
  if(view==='top') d.set(0,1,.0001);
  dirty=true;
  camera.position.copy(d.normalize().multiplyScalar(6));
  camera.zoom=1;
  camera.updateProjectionMatrix(); controls.update();
}
function resize(){
  const width=canvas.clientWidth, height=canvas.clientHeight;
  if(!width||!height) return;
  renderer.setSize(width,height,false);dirty=true;
  const span=1.22, ratio=width/height;
  camera.right=span*Math.max(1,ratio);camera.left=-camera.right;
  camera.top=span*Math.max(1,1/ratio);camera.bottom=-camera.top;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
function release(root:T.Group) {
  const resources=new Set<T.Material|T.Texture|T.BufferGeometry|T.Skeleton>();
  root.traverse(o=>{
    if(!(o instanceof T.Mesh)) return;
    if(o instanceof T.SkinnedMesh)resources.add(o.skeleton);
    resources.add(o.geometry);
    for(const mat of [o.material].flat()){
      resources.add(mat);
      for(const x of Object.values(mat)) if(x instanceof T.Texture) resources.add(x);
    }
  });
  resources.forEach(r=>r.dispose());
}
function setPaused(paused:boolean){
  pause.setAttribute('aria-pressed',String(paused));
  pause.textContent=paused?'동작 재생':'동작 멈춤';
}
function seekForm(value:number){
  if(!formAction || !mixer)return;
  progress=Math.max(0,Math.min(1,value));
  formAction.enabled=true;
  formAction.paused=true;
  formAction.time=progress*formAction.getClip().duration;
  mixer.update(0);
  // Scale keys are provided in the GLB for stand-alone tools; hide the inactive
  // distant silhouette from draw submissions at the same threshold.
  const stowed=current?.getObjectByName('Survey2'), deployed=current?.getObjectByName('Hydrofoil2');
  if(stowed)stowed.visible=progress<.69;
  if(deployed)deployed.visible=progress>=.69;
  formProgress.value=String(progress);
  formTime.textContent=(progress*formAction.getClip().duration).toFixed(2)+' / 2.6초';
  dirty=true;
}
function play(){
  mixer?.stopAllAction();
  const clip=clips.find(c=>c.name===action.value);
  if(mixer && clip) mixer.clipAction(clip).play();
  setPaused(false);
}
const loader=new GLTFLoader();
async function openModel(){
  const id=++serial, key=item.value, level=quality.value;
  const url=(level==='master'?'/art/masters/':'/models/')+key+'.glb';
  output.textContent='모형을 불러오고 있습니다';
  try{
    const gltf=await loader.loadAsync(url);
    const root=gltf.scene;
    if(id!==serial){release(root);return;}
    mixer?.stopAllAction(); mixer=undefined;formAction=undefined;
    if(current){scene.remove(current);release(current);}
    if(level!=='master') for(let i=0;i<3;i++){
      const layer=root.getObjectByName('LOD'+i);
      if(layer) layer.visible=i===Number(level);
    }
    const box=new T.Box3();let tris=0;
    root.updateMatrixWorld(true);
    root.traverseVisible(o=>{
      if(!(o instanceof T.Mesh))return;
      o.castShadow=true;o.receiveShadow=true;
      if(o instanceof T.SkinnedMesh) o.computeBoundingBox();
      o.geometry.computeBoundingBox();
      const bounds=o instanceof T.SkinnedMesh?o.boundingBox:o.geometry.boundingBox;
      box.union(bounds!.clone().applyMatrix4(o.matrixWorld));
      tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
    });
    const size=box.getSize(new T.Vector3()), center=box.getCenter(new T.Vector3());
    const scale=(key==='mooring_bollard'?1.64:2)/Math.max(size.x,size.y,size.z);
    root.scale.multiplyScalar(scale);root.position.copy(center).multiplyScalar(-scale);
    plane.position.y=-size.y*scale/2-.003;
    current=root;scene.add(root);
    clips=gltf.animations;
    if(clips.length) mixer=new T.AnimationMixer(root);
    const transform=clips.find(c=>c.name==='Transform');
    formControls.hidden=!transform;
    document.querySelector<HTMLElement>('#motion')!.hidden=!!transform || !clips.length;
    pause.hidden=!clips.length;
    if(transform && mixer){
      formAction=mixer.clipAction(transform);
      formAction.setLoop(T.LoopOnce,1);
      formAction.clampWhenFinished=true;
      formAction.play();
      direction=1;reverse.setAttribute('aria-pressed','false');
      seekForm(0);setPaused(true);
    }else play();
    front=key==='coastal_boat'?-1:1;cameraView('default');
    output.textContent=key+'.glb · 삼각형 '+tris.toLocaleString('ko-KR')+'개';
  }catch(e){
    if(id===serial) output.textContent='모형을 불러오지 못했습니다. 다른 모형이나 화질을 선택해 주세요.';
    console.error(e);
  }
}
item.onchange=quality.onchange=openModel;action.onchange=play;
spin.onclick=()=>{controls.autoRotate=!controls.autoRotate;spin.setAttribute('aria-pressed',String(controls.autoRotate));};
pause.onclick=()=>{
  const stopped=pause.getAttribute('aria-pressed')==='false';
  if(formAction && !stopped){
    if(direction>0 && progress===1)seekForm(0);
    if(direction<0 && progress===0)seekForm(1);
  }
  setPaused(stopped);
};
formProgress.oninput=()=>{setPaused(true);seekForm(Number(formProgress.value));};
document.querySelector<HTMLButtonElement>('#transform-start')!.onclick=()=>{setPaused(true);seekForm(0);};
document.querySelector<HTMLButtonElement>('#transform-end')!.onclick=()=>{setPaused(true);seekForm(1);};
reverse.onclick=()=>{
  direction=-direction;
  reverse.setAttribute('aria-pressed',String(direction<0));
};
document.querySelectorAll<HTMLButtonElement>('[data-angle]').forEach(button=>{
  button.onclick=()=>{if(controls.autoRotate)spin.click();cameraView(button.dataset.angle!);};
});
let last=performance.now();
renderer.setAnimationLoop(now=>{
  const dt=Math.min(.1,(now-last)/1000);last=now;
  if(mixer && pause.getAttribute('aria-pressed')==='false'){
    if(formAction){
      seekForm(progress+direction*dt/(direction>0?2.6:1.8));
      if(progress===0 || progress===1)setPaused(true);
    }else{mixer.update(dt);dirty=true;}
  }
  controls.update(dt);
  if(dirty){renderer.render(scene,camera);dirty=false;}
});
resize();void openModel();
