import * as THREE from 'three';
import { detail, levels, type ModelSet } from './model-library';
import type { Placement, PropId, Scenery } from '../world/coastal-plan';
import { placementMatrix, twistedRamp } from './pier-shapes';

const limits: Record<PropId,[number,number,number,number,number]> = {
  // 근경·중경·표시 한계(m), 근경·중경 최대 인스턴스 수. 나머지는 원경으로 보낸다.
  pine_round: [36,145,1370,7,30],
  pine_windswept: [43,182,1370,8,36],
  shore_rock: [45,185,900,18,64],
  pebble_patch: [17,37,60,7,16],
  pier_deck: [34,106,850,14,22],
  pier_pile: [36,110,600,24,32],
  mooring_bollard: [20,58,180,4,6],
  rope_rail: [29,100,450,18,26],
  // 항구 모델 네 종류(항구 상세 설계서 6-3)
  breakwater_cap: [34,106,700,14,22],
  breakwater_armor: [30,110,700,14,40],
  harbor_light: [60,220,1400,1,2],
  waiting_shelter: [40,140,600,2,3],
  pier_fender: [24,65,140,8,16],
  pier_ladder: [24,65,240,6,12],
  pier_lifebuoy: [24,65,140,4,8],
  pier_rope: [24,65,140,6,12],
  pier_sign: [45,110,240,4,8],
  pier_lamp: [45,110,240,4,8],
  pier_tide_post: [24,65,240,3,6],
  pier_ramp: [24,65,600,14,24],
};

/** 모델이 오면 감추는 단순 도형 그룹(F-2-3의 `harbor-shapes`). 몸통(`harbor-solid`)은 그대로 둔다. */
const SIMPLE_SHAPE: Partial<Record<PropId, string>> = {
  breakwater_cap: 'breakwater-caps',
  breakwater_armor: 'breakwater-armor',
  harbor_light: 'harbor-lights',
  waiting_shelter: 'shelters',
  pier_fender:'pier_fender', pier_ladder:'pier_ladder', pier_lifebuoy:'pier_lifebuoy', pier_rope:'pier_rope',
  pier_sign:'pier_sign', pier_lamp:'pier_lamp', pier_tide_post:'pier_tide_post', pier_ramp:'pier_ramp',
};

/** Bounds used by both the main and shadow cameras. Union transformed boxes
 * rather than multiplying a sphere radius by the longest matrix column:
 * planar ramps may be sheared, for which that shortcut underestimates size. */
export function refreshBatchBounds(mesh:THREE.InstancedMesh):boolean {
  if(!mesh.count)return false;
  const geometry=mesh.geometry;
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  const source=geometry.boundingBox;
  if(!source||source.isEmpty())return false;
  const bounds=new THREE.Box3(),box=new THREE.Box3(),m=new THREE.Matrix4();
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,m);
    bounds.union(box.copy(source).applyMatrix4(m));
  }
  if(![...bounds.min.toArray(),...bounds.max.toArray()].every(Number.isFinite))return false;
  const sphere=mesh.boundingSphere??new THREE.Sphere();
  bounds.getBoundingSphere(sphere);
  // Give GPU float32 transforms and the clip boundary a small outward margin.
  sphere.radius+=Math.max(.01,sphere.radius*1e-6);
  mesh.boundingSphere=sphere;
  return true;
}

class Batch {
  private readonly meshes: THREE.InstancedMesh[];
  private readonly entries;
  private readonly sizes=[0,0,0];
  private readonly limits;
  constructor(id:PropId, model:THREE.Object3D, items:Placement[], parent:THREE.Group,private cull=false) {
    this.limits=limits[id];
    this.meshes=levels(model).map((l,i)=>{
      const m=l as THREE.Mesh;
      const inst=new THREE.InstancedMesh(m.geometry,m.material,items.length);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.name=id+'-'+i;
      inst.castShadow=inst.receiveShadow=i===0;
      inst.count=0;
      inst.frustumCulled=false;
      parent.add(inst);
      return inst;
    });
    this.entries=items.map(p=>({
      matrix:placementMatrix(p), shade:new THREE.Color().setScalar(p.shade),
      pos:new THREE.Vector3(p.x,p.y,p.z), d:Infinity, lod:-1
    }));
  }
  update(camera:THREE.Vector3) {
    const [near,far,end,nearCap,midCap]=this.limits;
    this.sizes.fill(0);
    for(const item of this.entries) item.d=item.pos.distanceTo(camera);
    this.entries.sort((a,b)=>a.d-b.d);
    for (const item of this.entries) {
      if(item.d>end) break;
      let i=detail(item.d,near,far,item.lod);
      if(!i && this.sizes[0]>=nearCap) i=1;
      if(i===1 && this.sizes[1]>=midCap) i=2;
      const m=this.meshes[i];
      const k=this.sizes[i]++;
      m.setMatrixAt(k,item.matrix);
      m.setColorAt(k,item.shade);
      item.lod=i;
    }
    this.meshes.forEach((m,i)=>{
      m.count=this.sizes[i];
      m.visible=m.count>0;
      m.frustumCulled=this.cull&&refreshBatchBounds(m);
      if(!m.visible) return;
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor) m.instanceColor.needsUpdate=true;
    });
  }
  setFrustumCulling(on:boolean){
    if(on===this.cull)return;
    this.cull=on;
    for(const m of this.meshes)m.frustumCulled=on&&refreshBatchBounds(m);
  }
  dispose(){ for (const m of this.meshes) m.dispose(); }
}

/** 같은 모양과 거리를 한 번에 그린다. 원래 간이 모형을 종류별로 대체한다. */
export class CoastalBatches {
  readonly group=new THREE.Group();
  private readonly batches:Batch[]=[];
  private readonly last=new THREE.Vector3(Infinity,Infinity,Infinity);
  private readonly disabled=new Set<PropId>();

  constructor(plan:Scenery, models:ModelSet, fallback:THREE.Group,cull=false) {
    const replace=(name:string)=>{
      const old=fallback.getObjectByName(name);
      if(old) old.visible=false;
    };
    const hasForest=!!(models.pine_windswept && models.pine_round);
    if(hasForest) replace('trees');
    if(models.pier_deck) replace('pier-decks');
    if(models.pier_pile) replace('pier-posts');
    for(const id of Object.keys(plan) as PropId[]){
      const model=models[id];
      if (!model || !plan[id].length || (id.startsWith('pine_') && !hasForest)) continue;
      if(!models.pier_deck && (id==='mooring_bollard' || id==='rope_rail')) continue;
      const entries = plan[id].filter(p=>!twistedRamp(p));
      if(!entries.length) continue;
      this.batches.push(new Batch(id,model.scene,entries,this.group,cull));
      // 항구 모델은 자기 단순 도형만 감춘다. 모델 파일이 오지 않았으면 단순 도형이 그대로 보인다.
      const simple=SIMPLE_SHAPE[id];
      if(simple) replace(simple);
    }
  }

  update(cam:THREE.Vector3, force=false) {
    if(!force && this.last.distanceToSquared(cam)<1) return;
    this.last.copy(cam);
    this.batches.forEach(b=>b.update(cam));
    this.group.children.forEach(o=>{
      if([...this.disabled].some(id=>o.name.startsWith(id+'-')))o.visible=false;
    });
  }
  /** Opt-in only: use current bounds without changing LODs, transforms, counts or visibility. */
  setFrustumCulling(on:boolean){this.batches.forEach(b=>b.setFrustumCulling(on));}
  /** Art replacements must stay hidden even when the camera refreshes LODs. */
  disable(id:PropId){
    this.disabled.add(id);
    this.group.children.forEach(o=>{if(o.name.startsWith(id+'-'))o.visible=false;});
  }
  dispose(){
    this.batches.forEach(b=>b.dispose());
    this.group.removeFromParent();
    this.group.clear();
  }
}
