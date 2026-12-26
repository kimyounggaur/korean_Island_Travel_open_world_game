import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PRODUCTION_MODELS,type ProductionId } from './seungbong-production-catalog';
export { PRODUCTION_MODELS,type ProductionId };
type Triple=readonly [number,number,number];
export interface ProductionPlacement {
  id:ProductionId;
  position:Triple;
  rotation?:Triple;
  size?:Triple;
  scale?:Triple;
  anchor?:'floor'|'center'|'top'|'native';
  hideNodes?:readonly string[];
  name?:string;
}
export interface ProductionBatchOptions {
  fallback?:ReadonlyArray<THREE.Object3D>;
  supplemental?:ReadonlyArray<THREE.Object3D>;
  range?:number;
  enabled?:()=>boolean;
  onChange?:()=>void;
}
type ModelState='idle'|'loading'|'ready'|'error';
interface Cached {state:ModelState;root?:THREE.Group;variants:Map<string,THREE.Group>;lastUsed:number}
interface Batch {parent:THREE.Object3D;key:string;placements:readonly ProductionPlacement[];options:ProductionBatchOptions;
  group:THREE.Group;fallback:Map<THREE.Object3D,boolean>;near:boolean;mounted:boolean;motion:MotionUpdate[];}
interface MotionFrame {elapsed:number;calm:boolean;wind:boolean}
type MotionUpdate=(frame?:MotionFrame)=>void;
type FetchModel=(id:ProductionId,signal:AbortSignal)=>Promise<THREE.Group>;
const visibleAncestors=(o:THREE.Object3D):boolean=>{for(let p:THREE.Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true;};
const hiddenBy=(name:string,excluded:readonly string[])=>excluded.some(n=>name.startsWith(n));
function release(root:THREE.Object3D):void{
  const geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();
  root.traverse(o=>{if(o instanceof THREE.Mesh){geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m);}});
  for(const m of mats)for(const v of Object.values(m))if(v instanceof THREE.Texture)textures.add(v);
  const bitmaps=new Set<ImageBitmap>();
  for(const g of geos)g.dispose();for(const m of mats)m.dispose();
  for(const t of textures){if(typeof ImageBitmap!=='undefined'&&t.image instanceof ImageBitmap)bitmaps.add(t.image);t.dispose();}
  for(const bitmap of bitmaps)bitmap.close();
}
async function fetchModel(id:ProductionId,signal:AbortSignal):Promise<THREE.Group>{
  const controller=new AbortController(),cancel=()=>controller.abort();
  const timeout=setTimeout(cancel,18000);signal.addEventListener('abort',cancel,{once:true});
  if(signal.aborted)cancel();
  try{
    const res=await fetch(import.meta.env.BASE_URL+'models/seungbong/'+PRODUCTION_MODELS[id],{signal:controller.signal});
    if(!res.ok)throw Error('Production GLB unavailable: '+id);
    const bytes=await res.arrayBuffer();if(bytes.byteLength<20||new DataView(bytes).getUint32(0,true)!==0x46546c67)throw Error('Invalid GLB: '+id);
    const gltf=await new GLTFLoader().parseAsync(bytes,'');
    // The wind clapper is the single small, authored moving-fixture clip.
    if(id==='SB07')gltf.scene.animations=gltf.animations;
    for(const name of ['ChairPivot','SwingPivot'])gltf.scene.getObjectByName(name)?.quaternion.identity();
    let meshes=0;
    gltf.scene.traverse(o=>{if(o instanceof THREE.Mesh&&o.geometry.attributes.position?.count)meshes++;});
    const bounds=new THREE.Box3().setFromObject(gltf.scene);
    const chimeValid=id!=='SB06'&&id!=='SB07'||!!gltf.scene.getObjectByName('ClapperPivot')&&!!gltf.scene.getObjectByName('ClapperContact')&&
      (id!=='SB07'||gltf.animations.some(c=>c.name==='wind'&&c.tracks.some(t=>t.name==='ClapperPivot.quaternion')));
    if(controller.signal.aborted||!meshes||!chimeValid||bounds.isEmpty()||![...bounds.min.toArray(),...bounds.max.toArray()].every(Number.isFinite)){
      release(gltf.scene);throw Error('Cancelled or invalid model: '+id);
    }
    return gltf.scene;
  }finally{clearTimeout(timeout);signal.removeEventListener('abort',cancel);}
}
/** Merge compatible mesh geometry by actual authored material/layout; reuse the result across placements. */
function staticVariant(source:THREE.Group,excluded:readonly string[]):THREE.Group{
  source.updateMatrixWorld(true);
  const groups=new Map<string,{material:THREE.Material;parts:THREE.BufferGeometry[]}>();
  const root=new THREE.Group();
  const visit=(object:THREE.Object3D)=>{
    if(!object.visible||hiddenBy(object.name,excluded))return;
    if(object instanceof THREE.Mesh&&!Array.isArray(object.material)){
      const geo=object.geometry.clone().applyMatrix4(object.matrixWorld);
      const signature=Object.entries(geo.attributes as Record<string,THREE.BufferAttribute|THREE.InterleavedBufferAttribute>).sort(([a],[b])=>a.localeCompare(b)).map(([k,a])=>k+':'+a.itemSize+':'+a.normalized+':'+a.array.constructor.name).join(',');
      const key=object.material.uuid+'|'+(geo.index?'i':'n')+'|'+signature;
      let bucket=groups.get(key);if(!bucket){bucket={material:object.material,parts:[]};groups.set(key,bucket);}
      bucket.parts.push(geo);
    }else if(object instanceof THREE.Mesh){
      const mesh=new THREE.Mesh(object.geometry.clone().applyMatrix4(object.matrixWorld),object.material);mesh.receiveShadow=true;root.add(mesh);
    }
    if(!(object instanceof THREE.Mesh)&&object!==source&&object.name&&/Socket|Tip|Pivot|Mount|Surface|ClapperContact/i.test(object.name)){
      const anchor=new THREE.Object3D();anchor.name=object.name;object.matrixWorld.decompose(anchor.position,anchor.quaternion,anchor.scale);root.add(anchor);
    }
    for(const child of object.children)visit(child);
  };
  visit(source);
  for(const {material,parts} of groups.values()){
    const merged=parts.length===1?parts[0]:mergeGeometries(parts,false);
    if(merged){const mesh=new THREE.Mesh(merged,material);mesh.receiveShadow=true;root.add(mesh);if(parts.length>1)parts.forEach(g=>g.dispose());}
    else for(const geo of parts){const mesh=new THREE.Mesh(geo,material);mesh.receiveShadow=true;root.add(mesh);}
  }
  return root;
}
/** Only two low-cost authored props need a moving subtree. Keep the rest of
 * the world on its material-batched path and preserve shared resources. */
function productionVariant(id:ProductionId,source:THREE.Group,excluded:readonly string[]):THREE.Group{
  if(id==='SB07'){
    const result=source.clone(true);
    result.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry=o.geometry.clone();o.receiveShadow=true;}});
    result.updateMatrixWorld(true);
    const pivot=result.getObjectByName('ClapperPivot'),contact=result.getObjectByName('ClapperContact');
    // Authored contact marker is a root-level sibling: move the marker into
    // the authored pivot with its neutral world transform preserved.
    if(pivot&&contact)pivot.attach(contact);
    return result;
  }
  if(id==='SB63'){
    // Keep one original leaf/vein pair separate (two additional small draws).
    // The loader sanitizes raw Blender dots out of glTF node names.
    const nodes:THREE.Mesh[]=[];
    source.traverse(o=>{if(o instanceof THREE.Mesh&&/^(fallen_leaf|leaf_vein)[._]?003$/.test(o.name))nodes.push(o);});
    if(nodes.length===2){
      const result=staticVariant(source,[...excluded,...nodes.map(o=>o.name)]),fall=new THREE.Group();
      fall.name='seungbong-falling-leaf';
      for(const o of nodes){
        const mesh=new THREE.Mesh(o.geometry.clone().applyMatrix4(o.matrixWorld),o.material);mesh.receiveShadow=true;fall.add(mesh);
      }
      result.add(fall);return result;
    }
  }
  return staticVariant(source,excluded);
}
function productionMotion(id:ProductionId,instance:THREE.Group):MotionUpdate|null{
  if(id==='SB07'){
    const pivot=instance.getObjectByName('ClapperPivot'),clip=instance.animations.find(c=>c.name==='wind');
    if(!pivot||!clip||clip.duration<=0)return null;
    const neutral=pivot.quaternion.clone();
    let start:number|undefined,mixer:THREE.AnimationMixer|undefined;
    return frame=>{
      if(!frame||!frame.wind||frame.calm||!Number.isFinite(frame.elapsed)){
        if(mixer){mixer.stopAllAction();mixer.uncacheRoot(instance);mixer=undefined;}
        start=undefined;pivot.quaternion.copy(neutral);return;
      }
      if(start===undefined||frame.elapsed<start||!mixer){
        start=frame.elapsed;mixer=new THREE.AnimationMixer(instance);mixer.clipAction(clip).play();
      }
      mixer.setTime((frame.elapsed-start)%clip.duration);
    };
  }
  if(id==='SB63'){
    const fall=instance.getObjectByName('seungbong-falling-leaf');if(!fall)return null;
    let start:number|undefined;
    return frame=>{
      if(!frame||!Number.isFinite(frame.elapsed)){start=undefined;fall.position.y=0;return;}
      if(frame.calm){start=frame.elapsed-1;fall.position.y=0;return;}
      if(start===undefined||frame.elapsed<start)start=frame.elapsed;
      const remaining=1-THREE.MathUtils.clamp((frame.elapsed-start)/.90,0,1);
      fall.position.y=.15*remaining*remaining;
    };
  }
  return null;
}
function fit(template:THREE.Group,p:ProductionPlacement):THREE.Group{
  const instance=template.clone(true);
  instance.name=p.name??'production-'+p.id;
  instance.userData.productionId=p.id;
  const bounds=new THREE.Box3().setFromObject(instance),dims=bounds.getSize(new THREE.Vector3());
  if(p.size)instance.scale.set(p.size[0]/Math.max(.00001,dims.x),p.size[1]/Math.max(.00001,dims.y),p.size[2]/Math.max(.00001,dims.z));
  if(p.scale)instance.scale.multiply(new THREE.Vector3(...p.scale));
  if(p.rotation)instance.rotation.set(...p.rotation);
  instance.updateMatrixWorld(true);
  if((p.anchor??'floor')!=='native'){
    const box=new THREE.Box3().setFromObject(instance),center=box.getCenter(new THREE.Vector3());
    if((p.anchor??'floor')==='floor')center.y=box.min.y;
    else if(p.anchor==='top')center.y=box.max.y;
    instance.position.sub(center);
  }
  instance.position.add(new THREE.Vector3(...p.position));instance.updateMatrix();return instance;
}
/** Near-field request queue; switch an entire fixture atomically. Originals remain usable on error or at distance. */
export class ProductionLayer {
  private readonly batches:Batch[]=[];
  private readonly cache=new Map<ProductionId,Cached>();
  private readonly abort=new AbortController();
  private pending=0;
  private tick=0;
  private dead=false;
  private readonly loader:FetchModel|null;
  // Coarse-input phones use authored art at a shorter near-field distance.
  // Preserve exact geometry/appearance at close range and the verified cheap
  // original at distance; never alter support, collision, or camera controls.
  constructor(loader?:FetchModel,private readonly concurrency=3,private readonly detailRange=(typeof window!=='undefined'&&(navigator.maxTouchPoints>0||window.matchMedia('(pointer: coarse)').matches))?14:Infinity,
    private readonly cacheLimit=Number.isFinite(detailRange)?22:Infinity){
    this.loader=loader??(typeof document==='undefined'?null:fetchModel);
  }
  addBatch(parent:THREE.Object3D,key:string,placements:readonly ProductionPlacement[],options:ProductionBatchOptions={}):void{
    if(this.dead||!placements.length)return;
    const group=new THREE.Group();group.name='production-batch-'+key;group.visible=false;parent.add(group);
    const fallback=new Map((options.fallback??[]).map(o=>[o,o.visible]));
    for(const o of options.supplemental??[])o.visible=false;
    this.batches.push({parent,key,placements,options,group,fallback,near:false,mounted:false,motion:[]});
    for(const p of placements)if(!this.cache.has(p.id))this.cache.set(p.id,{state:'idle',variants:new Map(),lastUsed:0});
  }
  private load(id:ProductionId):void{
    const slot=this.cache.get(id)!;if(!this.loader||slot.state!=='idle'||this.pending>=this.concurrency)return;
    slot.state='loading';this.pending++;
    this.loader(id,this.abort.signal).then(root=>{
      if(this.dead){release(root);return;}
      slot.root=root;slot.state='ready';
    }).catch(()=>{slot.state='error';}).finally(()=>{
      this.pending--;
      if(this.dead)return;
      for(const b of this.batches)if(b.near&&b.placements.some(p=>p.id===id))b.options.onChange?.();
    });
  }
  private setVisible(batch:Batch,on:boolean):void{
    if(batch.group.visible===on)return;
    batch.group.visible=on;
    if(!on)for(const motion of batch.motion)motion();
    for(const [obj,was] of batch.fallback)obj.visible=on?false:was;
    for(const obj of batch.options.supplemental??[])obj.visible=on;
  }
  update(camera:THREE.Vector3,motion?:MotionFrame):void{
    if(this.dead||!this.loader)return;
    const origin=new THREE.Vector3(),wanted:Batch[]=[];this.tick++;
    for(const b of this.batches){
      const radius=Math.min(b.options.range??30,this.detailRange)+(b.near?(Number.isFinite(this.detailRange)?2:4):0);
      b.parent.updateWorldMatrix(true,false);
      b.near=visibleAncestors(b.parent)&&(b.options.enabled?.()??true)&&b.placements.some(p=>b.parent.localToWorld(origin.set(...p.position)).distanceToSquared(camera)<radius*radius);
      if(!b.near){this.setVisible(b,false);continue;}
      wanted.push(b);
      for(const p of b.placements)this.cache.get(p.id)!.lastUsed=this.tick;
      if(!b.mounted&&b.placements.every(p=>this.cache.get(p.id)?.state==='ready')){
        for(const p of b.placements){
          const c=this.cache.get(p.id)!,key=(p.hideNodes??[]).slice().sort().join('|');
          if(!c.variants.has(key))c.variants.set(key,productionVariant(p.id,c.root!,p.hideNodes??[]));
          const instance=fit(c.variants.get(key)!,p);b.group.add(instance);
          const animate=productionMotion(p.id,instance);if(animate)b.motion.push(animate);
        }
        b.mounted=true;
      }
      this.setVisible(b,b.mounted);
      if(b.mounted)for(const animate of b.motion)animate(motion);
    }
    for(const b of wanted)for(const p of b.placements)this.load(p.id);
    this.trim(wanted);
  }
  private free(c:Cached):void{
    for(const v of c.variants.values())v.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});
    c.variants.clear();if(c.root)release(c.root);c.root=undefined;c.state='idle';
  }
  /** On touch devices the far originals already cover evicted art. Keep only
   * a bounded inactive cache: a needed model is never removed, and every
   * dependent distant batch drops its instances before shared GPU resources. */
  private trim(wanted:readonly Batch[]):void{
    if(!Number.isFinite(this.cacheLimit))return;
    const ready=[...this.cache].filter(([,c])=>c.state==='ready');let excess=ready.length-this.cacheLimit;
    if(excess<=0)return;
    const needed=new Set(wanted.flatMap(b=>b.placements.map(p=>p.id)));
    for(const [id,c] of ready.filter(([id])=>!needed.has(id)).sort((a,b)=>a[1].lastUsed-b[1].lastUsed)){
      if(excess<=0)break;
      for(const b of this.batches)if(b.mounted&&b.placements.some(p=>p.id===id)){this.setVisible(b,false);b.group.clear();b.motion.length=0;b.mounted=false;}
      this.free(c);excess--;
    }
  }
  snapshot(){
    const models=[...this.cache].map(([id,c])=>({id,state:c.state}));
    const batches=this.batches.map(b=>({key:b.key,visible:b.group.visible&&visibleAncestors(b.parent),ids:[...new Set(b.placements.map(p=>p.id))]}));
    return {models,batches,activeIds:[...new Set(batches.filter(b=>b.visible).flatMap(b=>b.ids))],loadedIds:models.filter(m=>m.state==='ready').map(m=>m.id),failedIds:models.filter(m=>m.state==='error').map(m=>m.id)};
  }
  dispose():void{
    if(this.dead)return;this.dead=true;this.abort.abort();
    for(const b of this.batches){this.setVisible(b,false);b.group.removeFromParent();b.group.clear();b.motion.length=0;}
    for(const c of this.cache.values())this.free(c);
    this.batches.length=0;this.cache.clear();
  }
}
