import { DEOKJEOK_COPY } from "../ui/deokjeok-wardrobe-copy";
/** Small, independent editors. Rendering only when the selected content changes,
 * with owned geometry/materials, one context and no simulation side effects. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BoatFormPose } from './model-library';
import { BoatDecoration, makeDecorationFlagTexture } from './boat-decoration';
import { BUILTIN_ITEMS, CABIN_SLOTS, type Cabin, type CabinReference, type CabinSlot, type Appearance } from '../deokjeok/wardrobe';
import type { FlagDesign, FlagRecord } from '../deokjeok/flag';
import { renderFace } from '../soijak/postcard';
import type { LinkResult } from '../deokjeok/links';
import { CABIN_START, CABIN_FURNITURE, cabinHeading, canStandInCabin, stepCabin, type CabinDirection } from '../deokjeok/cabin-walk';

type Resolve=(ref:CabinReference)=>LinkResult|undefined;
type FlagLookup=(id:string)=>FlagRecord|null|undefined;
interface Owned {dispose():void}
function material(color:number,opts:THREE.MeshStandardMaterialParameters={}){
  return new THREE.MeshStandardMaterial({color,roughness:.84,...opts});
}
class Preview {
  readonly scene=new THREE.Scene();
  readonly camera=new THREE.PerspectiveCamera(39,1,.05,100);
  renderer:THREE.WebGLRenderer|null=null;
  readonly group=new THREE.Group();
  private resize:ResizeObserver|null=null;
  private dead=false;
  private lost=false;
  private readonly onContextLost=(e:Event):void=>{e.preventDefault();this.lost=true;};
  private readonly onContextRestored=():void=>{this.lost=false;this.render();};
  constructor(readonly container:HTMLElement,readonly description:string){
    this.scene.background=new THREE.Color(0xe7e8df);
    this.scene.add(this.group);
    this.scene.add(new THREE.HemisphereLight(0xfff9e9,0x719299,2.4));
    const key=new THREE.DirectionalLight(0xffeac8,2.5);key.position.set(-4,7,6);this.scene.add(key);
    try{
      this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
      const c=this.renderer.domElement;c.style.width='100%';c.style.height='100%';c.setAttribute('role','img');c.setAttribute('aria-label',description);
      c.addEventListener('webglcontextlost',this.onContextLost);
      c.addEventListener('webglcontextrestored',this.onContextRestored);
      this.renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));this.renderer.outputColorSpace=THREE.SRGBColorSpace;
      this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
      this.container.replaceChildren(c);
      if(typeof ResizeObserver!=='undefined'){this.resize=new ResizeObserver(()=>this.render());this.resize.observe(container);}
    }catch{
      this.resize?.disconnect();this.resize=null;
      if(this.renderer){
        const c=this.renderer.domElement;
        c.removeEventListener('webglcontextlost',this.onContextLost);
        c.removeEventListener('webglcontextrestored',this.onContextRestored);
        this.renderer.dispose();this.renderer.forceContextLoss();c.remove();
        this.renderer=null;
      }
      this.container.textContent=DEOKJEOK_COPY.deokjeok_preview_01;
    }
  }
  render(){
    if(!this.renderer||this.dead||this.lost)return;
    const w=Math.max(160,this.container.clientWidth),h=Math.max(124,this.container.clientHeight||220);
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.renderer.setSize(w,h,false);this.renderer.render(this.scene,this.camera);
  }
  dispose(){
    if(this.dead)return;this.dead=true;this.resize?.disconnect();
    if(this.renderer){
      const c=this.renderer.domElement;
      c.removeEventListener('webglcontextlost',this.onContextLost);
      c.removeEventListener('webglcontextrestored',this.onContextRestored);
      this.renderer.dispose();this.renderer.forceContextLoss();c.remove();
    }
  }
}
/** Loaded GLB uses the same socket transforms and decoration geometry as the live boat. */
export function mountBoatPreview(container:HTMLElement,appearance:Appearance,flag:FlagDesign|null=null,view:'survey'|'speed'='survey'){
  const preview=new Preview(container,DEOKJEOK_COPY.deokjeok_preview_02), group=preview.group;
  let current=appearance,active=flag,currentView=view,angle:'back'|'side'|'top'='back',dead=false,pose:BoatFormPose|undefined;
  let asset:THREE.Group|undefined;
  const progress=()=>currentView==='speed'?1:0;
  const decoration=new BoatDecoration(group);
  const updateView=()=>{
    pose?.setProgress(progress(),true);
    decoration.update(current,active,progress(),true);
    const positions={back:[6,4.1,7.8],side:[9,3.4,2.7],top:[5.4,10,6.2]} as const;const [x,y,z]=positions[angle];preview.camera.position.set(x,y,z);preview.camera.lookAt(0,1.1,0);
    preview.render();
  };
  const disposeAsset=(root:THREE.Object3D)=>{
    const ds=new Set<Owned>();
    root.traverse(n=>{
      if(!(n as THREE.Mesh).isMesh)return;
      const m=n as THREE.Mesh;ds.add(m.geometry);
      for(const mat of Array.isArray(m.material)?m.material:[m.material]){
        ds.add(mat);
        for(const v of Object.values(mat))if(v instanceof THREE.Texture)ds.add(v);
      }
    });
    for(const d of ds)d.dispose();
  };
  if(preview.renderer){
    const loading=document.createElement('span');loading.className='dj-preview-loading';loading.textContent=DEOKJEOK_COPY.deokjeok_preview_03;container.append(loading);
    void new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/coastal_boat.glb').then(gltf=>{
      if(dead){disposeAsset(gltf.scene);return;}
      group.add(gltf.scene);asset=gltf.scene;
      for(let i=0;i<3;i++){const lod=asset.getObjectByName('LOD'+i);if(lod)lod.visible=i===0;}
      const clip=gltf.animations.find(c=>c.name==='Transform');
      if(clip)pose=new BoatFormPose(asset,clip);
      loading.remove();updateView();
    }).catch(()=>{if(!dead)loading.textContent=DEOKJEOK_COPY.deokjeok_preview_04;});
  }
  updateView();
  return {
    update(next:Appearance,nextFlag:FlagDesign|null=active,nextView:'survey'|'speed'=currentView){
      current=next;active=nextFlag;currentView=nextView;updateView();
    },
    angle(next:'back'|'side'|'top'){angle=next;updateView();},
    dispose(){dead=true;decoration.dispose();pose?.dispose();if(asset)disposeAsset(asset);preview.dispose();}
  };
}
const POSITION:Record<CabinSlot,readonly [number,number,number]> = {
  wallA:[-1.03,1.55,-.84],wallB:[.92,1.65,-.84],
  shelfL:[CABIN_FURNITURE.shelfL.x,.90,CABIN_FURNITURE.shelfL.z],shelfR:[CABIN_FURNITURE.shelfR.x,.90,CABIN_FURNITURE.shelfR.z],
  desk:[.67,.68,CABIN_FURNITURE.desk.z],radio:[1.17,.68,CABIN_FURNITURE.desk.z],
};
const ARTS:Record<string,number>={beachPrint:0x77afb6,ijakSketchHigh:0x6193a6,ijakSketchLow:0xc9ac72,woodFrame:0xd9e7d6,boatCard:0x84afbd,autumnFrame:0xb28b5a};
function imageMapForArtwork(key:string):THREE.Texture|null{
  const c=document.createElement('canvas');c.width=256;c.height=192;
  const t=c.getContext('2d');if(!t)return null;
  t.fillStyle='#F2DFC0';t.fillRect(0,0,256,192);
  t.fillStyle='#D1E8E4';t.fillRect(12,12,232,105);
  t.fillStyle=new THREE.Color(ARTS[key]??0x5f9eae).getStyle();t.fillRect(12,105,232,69);
  t.fillStyle='#E5C694';t.beginPath();t.moveTo(12,153);t.quadraticCurveTo(90,122,149,161);t.lineTo(244,174);t.lineTo(12,174);t.fill();
  t.fillStyle='#426A72';t.beginPath();t.moveTo(12,100);t.lineTo(51,64);t.lineTo(99,101);t.lineTo(155,79);t.lineTo(192,103);t.lineTo(244,92);t.lineTo(244,110);t.lineTo(12,110);t.fill();
  t.fillStyle='#FCEDC9';t.beginPath();t.arc(185,48,18,0,Math.PI*2);t.fill();
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;return tex;
}
/** Isolated cutaway cabin. No claim that the vessel's real collision interior exists. */
export interface TravelCabinDisplay {
  mask:number;
  createExhibit?:()=>THREE.Object3D;
}
export function mountCabinPreview(container:HTMLElement,cabin:Cabin,resolve?:Resolve,flagLookup?:FlagLookup,travel?:TravelCabinDisplay){
  const preview=new Preview(container,DEOKJEOK_COPY.deokjeok_preview_05);
  const shell=preview.group, furnishings=new THREE.Group();shell.add(furnishings);
  const baseResources:Owned[]=[], dyn:Owned[]=[];
  let revision=0,disposed=false,yaw=0,pitch=0,travelDisplay=travel;
  let position={...CABIN_START},walking=false,moving=false,frame=0,avatarLoaded=false;
  const avatar=new THREE.Group(),fallback=new THREE.Group();avatar.name='DJ_CabinTraveler';avatar.add(fallback);avatar.visible=false;shell.add(avatar);
  let avatarModel:THREE.Group|undefined,mixer:THREE.AnimationMixer|undefined;
  let idle:THREE.AnimationAction|undefined,walk:THREE.AnimationAction|undefined;
  const own=<T extends Owned>(x:T,group=baseResources):T=>{group.push(x);return x;};
  const box=(parent:THREE.Object3D,w:number,h:number,d:number,color:number,x:number,y:number,z:number,owned=baseResources)=>{
    const mesh=new THREE.Mesh(own(new THREE.BoxGeometry(w,h,d),owned),own(material(color),owned));
    mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  };
  const cylinder=(parent:THREE.Object3D,r1:number,r2:number,height:number,color:number,x:number,y:number,z:number)=>{
    const m=new THREE.Mesh(own(new THREE.CylinderGeometry(r1,r2,height,20),dyn),own(material(color),dyn));m.position.set(x,y,z);parent.add(m);return m;
  };
  // Real furniture surfaces, not a diagram placed on game geometry.
  if(preview.renderer){
    box(shell,3.4,.13,2.45,0xa17d5b,0,-.06,.12);
    box(shell,3.4,2.1,.12,0xf5e8ca,0,1.06,-.99);
    box(shell,.12,2.1,2.45,0xe7d7ba,-1.69,1.06,.12);
    box(shell,.09,1.01,2.45,0xc2c3ab,1.69,.51,.12);
    for(let x=-1.5;x<1.6;x+=.27)box(shell,.01,.003,2.30,0x6f5949,x,0,.12);
    for(const shelf of [CABIN_FURNITURE.shelfL,CABIN_FURNITURE.shelfR]){
      box(shell,shelf.w,.11,shelf.d,0xb88c60,shelf.x,.845,shelf.z);
      box(shell,.065,.84,shelf.d,0x94704f,shelf.x-shelf.w*.43,.42,shelf.z);
      box(shell,.065,.84,shelf.d,0x94704f,shelf.x+shelf.w*.43,.42,shelf.z);
    }
    const desk=CABIN_FURNITURE.desk;
    box(shell,desk.w,.12,desk.d,0xaa784d,desk.x,.61,desk.z);
    for(const sign of [-1,1])box(shell,.12,.61,.48,0xa77850,desk.x+sign*desk.w*.40,.30,desk.z);
    // Always-available local avatar fallback; the original traveler model replaces
    // this only after a successful load. No extra external assets.
    const figure=(geo:THREE.BufferGeometry,color:number,x:number,y:number,z:number)=>{
      const mesh=new THREE.Mesh(own(geo),own(material(color)));mesh.position.set(x,y,z);fallback.add(mesh);
    };
    figure(new THREE.CapsuleGeometry(.16,.30,5,12),0xb97b46,0,.62,0);
    figure(new THREE.SphereGeometry(.14,14,10),0xd6b08a,0,1.01,0);
    figure(new THREE.CylinderGeometry(.143,.16,.09,14),0x3a5b56,0,1.14,0);
    for(const side of [-1,1]){
      figure(new THREE.CapsuleGeometry(.055,.30,4,8),0x385758,side*.08,.24,0);
      figure(new THREE.CapsuleGeometry(.038,.22,4,8),0x98623c,side*.18,.65,0);
      figure(new THREE.BoxGeometry(.12,.07,.20),0x463e37,side*.08,.04,.04);
    }
    box(shell,.95,.60,.012,0x73a8b7,0,1.73,-.92);
    box(shell,.045,.65,.03,0xf3e2bd,0,1.73,-.90);
    box(shell,1.02,.045,.03,0xf3e2bd,0,1.73-.31,-.90);
  }
  const render=()=>{
    const a=(yaw+22)*Math.PI/180,b=(pitch+22)*Math.PI/180;
    const r=walking?4.25:5.3,cx=walking?position.x*.38:0,cz=walking?position.z*.38:.02;
    preview.camera.position.set(cx+r*Math.sin(a)*Math.cos(b),1+r*Math.sin(b),cz+r*Math.cos(a)*Math.cos(b));
    preview.camera.lookAt(cx,walking?.75:.9,cz);preview.render();
  };
  const disposeAvatar=(root:THREE.Object3D)=>{
    const resources=new Set<Owned>();
    root.traverse(node=>{
      const mesh=node as THREE.Mesh;if(!mesh.isMesh)return;
      resources.add(mesh.geometry);
      if((mesh as THREE.SkinnedMesh).isSkinnedMesh)resources.add((mesh as THREE.SkinnedMesh).skeleton);
      for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
        resources.add(mat);for(const v of Object.values(mat))if(v instanceof THREE.Texture)resources.add(v);
      }
    });
    for(const d of resources)d.dispose();
  };
  const loadAvatar=()=>{
    if(avatarLoaded||!preview.renderer)return;avatarLoaded=true;
    void new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/traveler.glb').then(gltf=>{
      if(disposed){disposeAvatar(gltf.scene);return;}
      avatarModel=gltf.scene;avatarModel.scale.setScalar(.64);
      for(let i=0;i<3;i++){const lod=avatarModel.getObjectByName('LOD'+i);if(lod)lod.visible=i===0;}
      avatar.add(avatarModel);fallback.visible=false;
      mixer=new THREE.AnimationMixer(avatarModel);
      const idleClip=gltf.animations.find(c=>c.name==='Idle'),walkClip=gltf.animations.find(c=>c.name==='Walk');
      if(idleClip)idle=mixer.clipAction(idleClip);
      if(walkClip)walk=mixer.clipAction(walkClip);
      (moving?walk:idle)?.play();mixer.update(0);render();
    }).catch(()=>{ /* the simple in-room traveler remains available */ });
  };
  const stopMove=()=>{
    if(frame)cancelAnimationFrame(frame);frame=0;moving=false;
    walk?.stop();idle?.reset().play();mixer?.update(0);
    avatar.position.set(position.x,.006,position.z);
  };
  const setWalking=(active:boolean)=>{
    if(disposed||!preview.renderer)return false;
    if(walking===active)return walking;
    stopMove();walking=active;avatar.visible=active;
    if(active){
      position={...CABIN_START};avatar.rotation.y=0;avatar.position.set(position.x,.006,position.z);loadAvatar();
    }
    render();return walking;
  };
  const step=(direction:CabinDirection,reducedMotion=false):'moved'|'blocked'|'busy'|'inactive'=>{
    if(disposed||!walking||!preview.renderer)return 'inactive';
    if(moving)return 'busy';
    const next=stepCabin(position,direction,!!travelDisplay,!!travelDisplay?.createExhibit);
    if(next===position)return 'blocked';
    const start=position;
    avatar.rotation.y=cabinHeading(direction);
    if(reducedMotion){position=next;avatar.position.set(next.x,.006,next.z);render();return 'moved';}
    moving=true;idle?.stop();walk?.reset().play();
    const begin=performance.now();let previous=begin;
    const animate=(now:number)=>{
      if(disposed||!walking)return;
      const t=Math.min(1,Math.max(0,(now-begin)/180));
      position={x:THREE.MathUtils.lerp(start.x,next.x,t),z:THREE.MathUtils.lerp(start.z,next.z,t)};
      avatar.position.set(position.x,.006,position.z);
      mixer?.update(Math.min(.05,(now-previous)/1000));previous=now;
      if(t<1){render();frame=requestAnimationFrame(animate);}
      else{stopMove();render();}
    };
    frame=requestAnimationFrame(animate);return 'moved';
  };
  const picture=(g:THREE.Group,texture:THREE.Texture|null,width=.69,height=.51,wall=true)=>{
    if(texture)own(texture,dyn);
    if(wall)box(g,width+.06,height+.06,.065,0x815431,0,0,0,dyn);
    else box(g,width+.06,.024,height+.06,0x99744b,0,.018,0,dyn);
    const m=new THREE.Mesh(own(new THREE.PlaneGeometry(width,height),dyn),own(material(texture?0xffffff:0xceb998,{map:texture}),dyn));
    if(wall)m.position.z=.038;else{m.rotation.x=-Math.PI/2;m.position.y=.036;}
    g.add(m);return m;
  };
  const linkPhoto=(ref:CabinReference,g:THREE.Group,slot:CabinSlot,source:LinkResult,seq:number)=>{
    const m=picture(g,imageMapForArtwork('beachPrint'),slot==='desk'?.57:.72,slot==='desk'?.42:.54,slot==='wallA');
    if(source.status==='ready'&&source.postcard){
      const {card,face,photo}=source.postcard;
      const url=photo?URL.createObjectURL(photo.blob):null;
      void renderFace(card,face,photo&&url?[{...photo,url}]:[],{width:480}).then(canvas=>{
        const latest=resolve?.(ref)?.postcard;
        if(disposed||revision!==seq||!latest||latest.card.revision!==card.revision||latest.face!==face||latest.photo?.id!==photo?.id)return;
        const t=own(new THREE.CanvasTexture(canvas),dyn);t.colorSpace=THREE.SRGBColorSpace;
        const target=m.material as THREE.MeshStandardMaterial;target.map=t;target.needsUpdate=true;render();
      }).catch(()=>{}).finally(()=>{if(url)URL.revokeObjectURL(url);});
      return;
    }
    const blob=source.photo?.blob??source.artwork;
    if(!blob||source.status!=='ready')return;
    // Uses source Blob only in transient view; after async completion trust the
    // current generation/revision, not the stale previous editor selection.
    void createImageBitmap(blob,{imageOrientation:'flipY'}).then(bitmap=>{
      if(disposed||revision!==seq||resolve?.(ref)?.status!=='ready'){bitmap.close();return;}
      const t=own(new THREE.Texture(bitmap),dyn);t.colorSpace=THREE.SRGBColorSpace;t.flipY=false;t.needsUpdate=true;
      own({dispose:()=>bitmap.close()},dyn);
      const target=m.material as THREE.MeshStandardMaterial;target.map=t;target.needsUpdate=true;
      // preserve original aspect, never crop
      const ratio=bitmap.width/bitmap.height,planeRatio=(m.geometry.parameters.width??.72)/(m.geometry.parameters.height??.54);
      if(ratio>planeRatio)m.scale.y=planeRatio/ratio;else m.scale.x=ratio/planeRatio;
      render();
    }).catch(()=>{ /* keep built-in art on decode failure */ });
  };
  const rebuild=(next:Cabin)=>{
    const seq=++revision;
    furnishings.clear();for(const d of dyn)d.dispose();dyn.length=0;
    if(!preview.renderer)return;
    if(travelDisplay){
      // Independent rear cabinet, below the window and away from the desk.
      // No original six slots are used or changed by these objects.
      const cupboard=new THREE.Group();cupboard.position.set(CABIN_FURNITURE.cupboard.x,0,CABIN_FURNITURE.cupboard.z);cupboard.name='DJ_TravelFourDrawers';furnishings.add(cupboard);
      box(cupboard,1.20,.32,.32,0x583d2d,0,.16,0,dyn);
      box(cupboard,1.23,.025,.34,0x8d6347,0,.32,0,dyn);
      for(let i=0;i<4;i++){
        const x=(i-1.5)*.29,has=!!(travelDisplay.mask&(1<<i));
        box(cupboard,.269,.248,.025,has?0xa98357:0x70523c,x,.169,.169,dyn);
        const grip=box(cupboard,.087,.022,.027,0xceae76,x,.17,.190,dyn);
        grip.name=['PineGrip','WaveGrip','MountainGrip','FlowerGrip'][i];
        grip.rotation.z=[-.35,.25,-.5,0][i];
      }
      if(travelDisplay.createExhibit){
        const display=new THREE.Group();display.position.set(CABIN_FURNITURE.exhibit.x,0,CABIN_FURNITURE.exhibit.z);display.name='DJ_TravelExhibit';furnishings.add(display);
        box(display,.23,.42,.24,0x856144,0,.21,0,dyn);
        box(display,.27,.028,.28,0xb28c62,0,.426,0,dyn);
        const item=travelDisplay.createExhibit();item.position.y=.44;display.add(item);
        const resources=new Set<Owned>();
        item.traverse(node=>{
          const mesh=node as THREE.Mesh;
          if(!mesh.isMesh)return;
          resources.add(mesh.geometry);
          for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
            resources.add(mat);for(const v of Object.values(mat))if(v instanceof THREE.Texture)resources.add(v);
          }
        });
        dyn.push(...resources);
      }
    }
    for(const slot of CABIN_SLOTS){
      const ref=next[slot],g=new THREE.Group();g.position.set(...POSITION[slot]);g.rotation.y=THREE.MathUtils.degToRad(ref?.angle??0);furnishings.add(g);
      if(slot==='wallB')box(g,.64,.06,.03,0x9d6c42,0,.29,.02,dyn);
      if(!ref)continue;
      if(ref.kind==='flag'){
        const f=flagLookup?.(ref.id);if(f){
          const t=makeDecorationFlagTexture(f);
          if(t)own(t,dyn);
          const m=new THREE.Mesh(own(new THREE.PlaneGeometry(.66,.314),dyn),own(material(0xffffff,{map:t,transparent:true,alphaTest:.12,side:THREE.DoubleSide}),dyn));m.position.z=.022;g.add(m);
        }continue;
      }
      if('generation'in ref){
        const source=resolve?.(ref);
        if(slot==='wallA'||slot==='desk')linkPhoto(ref,g,slot,source??{status:'missing',label:DEOKJEOK_COPY.deokjeok_preview_06},seq);
        else if(source?.status==='ready'&&(ref.kind==='ijakGreeting'||ref.kind==='sound'||ref.kind==='stitch')){
          if(ref.kind==='stitch'){box(g,.58,.20,.03,0x5d7e76,0,0,.02,dyn);}
          else if(ref.kind==='sound'){box(g,.50,.21,.32,0x354f53,0,.12,0,dyn);}
          else marimba(g);
        }continue;
      }
      const item=ref.item;
      if(item in ARTS||item==='logbook'){
        picture(g,imageMapForArtwork(item),slot==='desk'?.57:.71,slot==='desk'?.42:.53,slot==='wallA');continue;
      }
      if(item==='lighthouse'){
        cylinder(g,.09,.13,.37,0xece0c7,0,.18,0);
        cylinder(g,.105,.105,.075,0xb7654d,0,.36,0);
        cylinder(g,.10,.1,.085,0x89bfc0,0,.42,0);
        const hat=new THREE.Mesh(own(new THREE.ConeGeometry(.12,.11,20),dyn),own(material(0xa34332),dyn));hat.position.y=.53;g.add(hat);
      }else if(item==='glassBottle'||item==='flowerVase'||item==='springPot'){
        cylinder(g,.085,.115,.21,item==='glassBottle'?0x70b9b2:0xb9755a,0,.105,0);
        cylinder(g,.044,.06,.10,0x8aa993,0,.26,0);
        if(item!=='glassBottle'){for(let i=0;i<3;i++){const s=(i-1)*.045;const stalk=cylinder(g,.01,.01,.18,0x47754c,s,.35,0);stalk.rotation.z=(i-1)*.25;const bloom=new THREE.Mesh(own(new THREE.SphereGeometry(.05,12,8),dyn),own(material(0xe8b37f),dyn));bloom.position.set(s,.45,0);g.add(bloom);}}
      }else if(item==='compass'){
        cylinder(g,.145,.145,.042,0x9b7442,0,.04,0);cylinder(g,.127,.127,.008,0xfff2c5,0,.065,0);
        const hand=box(g,.025,.007,.18,0x8d4642,0,.074,0,dyn);hand.rotation.y=.6;
      }else if(item==='marimba')marimba(g);
      else if(item==='knot'){
        const torus=new THREE.Mesh(own(new THREE.TorusGeometry(.105,.025,8,24),dyn),own(material(0xbe9c63),dyn));
        if(slot==='wallB'){torus.position.set(0,0,.025);}else{torus.rotation.x=Math.PI/2;torus.position.y=.052;}
        g.add(torus);
      }else if(item==='woodBoat'){
        box(g,.45,.11,.18,0xb88755,0,.1,0,dyn);box(g,.18,.14,.13,0x567e78,.025,.22,0,dyn);
        cylinder(g,.011,.011,.31,0x785c36,0,.32,.019);
      }else if(item==='starLamp'){
        cylinder(g,.10,.13,.09,0xa9794f,0,.045,0);
        const glow=new THREE.Mesh(own(new THREE.IcosahedronGeometry(.11,0),dyn),own(material(0xffd27e,{emissive:0xffde85,emissiveIntensity:.45}),dyn));glow.position.y=.21;g.add(glow);
      }else if(item==='twoCloths'){
        box(g,.5,.24,.31,0x384e51,0,.12,0,dyn);box(g,.25,.07,.012,0xd2a46b,-.08,.14,.16,dyn);
      }else if(item in BUILTIN_ITEMS){box(g,.32,.10,.21,0xc39c6e,0,.05,0,dyn);}
    }
    // Radio remains physically present but off when there is no record.
    if(!next.radio)box(furnishings,.43,.21,.31,0x6a665c,POSITION.radio[0],POSITION.radio[1]+.12,POSITION.radio[2],dyn);
    render();
  };
  function marimba(g:THREE.Group){
    box(g,.53,.08,.25,0x604c3e,0,.065,0,dyn);
    for(let i=0;i<5;i++)box(g,.087,.035,.27-i*.023,0xb78d59,i*.10-.20,.122,0,dyn);
  }
  rebuild(cabin);
  return {
    update(next:Cabin,nextTravel:TravelCabinDisplay|undefined=travelDisplay){
      travelDisplay=nextTravel;if(disposed)return;
      if(walking){stopMove();if(!canStandInCabin(position,!!travelDisplay,!!travelDisplay?.createExhibit)){position={...CABIN_START};avatar.position.set(position.x,.006,position.z);}}
      rebuild(next);
    },
    canWalk:()=>!!preview.renderer&&!disposed,
    isWalking:()=>walking,
    setWalking,step,
    view(y:number,p:number){yaw=THREE.MathUtils.clamp(y,-30,30);pitch=THREE.MathUtils.clamp(p,-12,12);render();},
    dispose(){if(disposed)return;disposed=true;revision++;stopMove();mixer?.stopAllAction();if(avatarModel){mixer?.uncacheRoot(avatarModel);disposeAvatar(avatarModel);}
      for(const d of [...dyn,...baseResources])d.dispose();preview.dispose();}
  };
}
