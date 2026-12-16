import * as THREE from 'three';
import { detail, levels, type ModelSet } from './model-library';
import type { Placement, PropId, Scenery } from '../world/coastal-plan';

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
};

class Batch {
  private readonly meshes: THREE.InstancedMesh[];
  private readonly entries;
  private readonly sizes=[0,0,0];
  private readonly limits;
  constructor(id:PropId, model:THREE.Object3D, items:Placement[], parent:THREE.Group) {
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
    const dummy=new THREE.Object3D();
    this.entries=items.map(p=>{
      dummy.position.set(p.x,p.y,p.z);
      dummy.scale.set(p.sx,p.sy,p.sz);
      dummy.rotation.y=p.yaw;
      dummy.updateMatrix();
      return {matrix:dummy.matrix.clone(), shade:new THREE.Color().setScalar(p.shade), pos:dummy.position.clone(), d:Infinity, lod:-1};
    });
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
      if(!m.visible) return;
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor) m.instanceColor.needsUpdate=true;
    });
  }
  dispose(){ for (const m of this.meshes) m.dispose(); }
}

/** 같은 모양과 거리를 한 번에 그린다. 원래 간이 모형을 종류별로 대체한다. */
export class CoastalBatches {
  readonly group=new THREE.Group();
  private readonly batches:Batch[]=[];
  private readonly last=new THREE.Vector3(Infinity,Infinity,Infinity);

  constructor(plan:Scenery, models:ModelSet, fallback:THREE.Group) {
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
      this.batches.push(new Batch(id,model.scene,plan[id],this.group));
    }
  }

  update(cam:THREE.Vector3, force=false) {
    if(!force && this.last.distanceToSquared(cam)<1) return;
    this.last.copy(cam);
    this.batches.forEach(b=>b.update(cam));
  }
  dispose(){
    this.batches.forEach(b=>b.dispose());
    this.group.removeFromParent();
    this.group.clear();
  }
}
