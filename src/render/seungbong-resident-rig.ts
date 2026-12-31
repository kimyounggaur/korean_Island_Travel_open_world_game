import * as THREE from 'three';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import type {ActorSnapshot,SeungbongActorId} from '../seungbong/residents';

export const RESIDENT_MODEL:Record<SeungbongActorId,string>={
  baram:'sb_41_baram.glb',haesol:'sb_42_haesol.glb',yeoul:'sb_43_yeoul.glb',morae:'sb_45_morae.glb',gureum:'sb_46_gureum.glb',
};
const once=new Set(['greet','return','prepare','hold_sample','place_sample','open_notebook','close_notebook','look_distance','lie_down','curl','yield','prick_ears']);
/** Score performance keeps the existing exact world-space mallet IK. All
 * animation choices here are visual and never deliver or schedule sound. */
export function residentClip(a:ActorSnapshot):string{
  if(a.walking)return 'walk';
  if(a.id==='gureum'||a.id==='morae'){
    if(a.pose==='lie'||a.pose==='doze')return 'lie_down';
    if(a.pose==='sleep')return 'curl';
    if(a.pose==='sit')return 'yield';
    if(a.earPulse>.05)return 'prick_ears';
    return 'idle';
  }
  if(a.phase==='notice')return 'greet';
  if(a.phase==='interact')return 'speak';
  if(a.phase==='release')return 'return';
  switch(a.id){
    case 'baram':return a.pose==='practice'?'play_alternating':a.pose==='welcome'?'prepare':'idle';
    case 'haesol':return a.pose==='carve'?'hold_sample':a.pose==='inspect'?'place_sample':'idle';
    case 'yeoul':return a.pose==='notebook'||a.pose==='sketch'?'open_notebook':a.pose==='tide'||a.pose==='pines'?'look_distance':'idle';
  }
}
/** Only owns resources unique to one independently exported GLB. */
export function disposeResidentModel(root:THREE.Object3D):void{
  const geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>(),textures=new Set<THREE.Texture>(),skins=new Set<THREE.Skeleton>();
  root.traverse(o=>{
    if(o instanceof THREE.Mesh){geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m);}
    if(o instanceof THREE.SkinnedMesh)skins.add(o.skeleton);
  });
  for(const m of mats){for(const v of Object.values(m))if(v instanceof THREE.Texture)textures.add(v);m.dispose();}
  for(const t of textures){t.dispose();if(typeof ImageBitmap!=='undefined'&&t.image instanceof ImageBitmap)t.image.close();}
  for(const g of geos)g.dispose();
  for(const s of skins)s.dispose();
  root.removeFromParent();
}
export class ResidentRig {
  readonly root:THREE.Group;
  private readonly mixer:THREE.AnimationMixer;
  private readonly clips=new Map<string,THREE.AnimationAction>();
  private active='';
  private frozen=false;
  constructor(gltf:GLTF){
    this.root=gltf.scene;this.root.name='production-resident-rig';
    this.mixer=new THREE.AnimationMixer(this.root);
    this.root.traverse(o=>{
      if(o instanceof THREE.SkinnedMesh){o.frustumCulled=false;o.castShadow=true;o.receiveShadow=true;}
    });
    for(const clip of gltf.animations){
      const a=this.mixer.clipAction(clip);if(once.has(clip.name))a.setLoop(THREE.LoopOnce,1).clampWhenFinished=true;
      this.clips.set(clip.name,a);
    }
  }
  get clip():string{return this.active;}
  get time():number{return this.clips.get(this.active)?.time??0;}
  update(snapshot:ActorSnapshot,dt:number,animate:boolean):void{
    const requested=residentClip(snapshot),name=this.clips.has(requested)?requested:'idle';
    const action=this.clips.get(name);if(!action)return;
    const changed=name!==this.active;
    if(changed||animate===this.frozen){
      const previous=this.clips.get(this.active);
      if(!animate||this.frozen){
        this.mixer.stopAllAction();
        action.reset().setEffectiveWeight(1).play();
        action.time=once.has(name)?action.getClip().duration*.68:0;
      }else{
        previous?.fadeOut(.18);
        action.reset().setEffectiveWeight(1).fadeIn(previous?.isRunning() ? .18 : 0).play();
      }
      this.active=name;this.frozen=!animate;
    }
    this.mixer.update(animate?Math.max(0,Math.min(dt,.1)):0);
  }
  dispose():void{this.mixer.stopAllAction();this.mixer.uncacheRoot(this.root);disposeResidentModel(this.root);}
}
export async function loadResidentRig(id:SeungbongActorId,signal:AbortSignal):Promise<ResidentRig>{
  // Packaged local file only. No startup prefetch, credentials, telemetry, or
  // network dependencies. The scene retains its procedural fallback on error.
  const url=import.meta.env.BASE_URL+'models/seungbong/'+RESIDENT_MODEL[id];
  const r=await fetch(url,{signal});if(!r.ok)throw Error('Resident GLB unavailable');
  const bytes=await r.arrayBuffer();
  if(bytes.byteLength<20||new DataView(bytes).getUint32(0,true)!==0x46546c67)throw Error('Resident GLB invalid');
  const gltf=await new GLTFLoader().parseAsync(bytes,'');
  let skinned=false;gltf.scene.traverse(o=>{if(o instanceof THREE.SkinnedMesh)skinned=true;});
  if(signal.aborted||!skinned||!['idle','walk'].every(n=>gltf.animations.some(a=>a.name===n))){
    disposeResidentModel(gltf.scene);throw Error('Resident rig incomplete');
  }
  return new ResidentRig(gltf);
}
