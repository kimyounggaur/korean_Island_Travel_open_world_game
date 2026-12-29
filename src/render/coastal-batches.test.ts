import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { coastalPlan,type Placement } from '../world/coastal-plan';
import { CoastalBatches, refreshBatchBounds } from './coastal-batches';

describe('coastal preview conservative culling',()=>{
  it('keeps every vertex in the bound of rotated, scaled, sheared and translated instances',()=>{
    const g=new THREE.BoxGeometry(2,3,4),mat=new THREE.MeshBasicMaterial();
    const m=new THREE.InstancedMesh(g,mat,2);
    const matrix=new THREE.Matrix4().makeRotationY(.5).multiply(new THREE.Matrix4().set(1,0,0,0,0,1,3,0,0,0,1,0,0,0,0,1));
    m.setMatrixAt(0,matrix);m.setMatrixAt(1,new THREE.Matrix4().makeTranslation(60,4,-20));
    expect(refreshBatchBounds(m)).toBe(true);
    for(let i=0;i<m.count;i++){
      m.getMatrixAt(i,matrix);
      for(let j=0;j<g.attributes.position.count;j++){
        const p=new THREE.Vector3().fromBufferAttribute(g.attributes.position,j).applyMatrix4(matrix);
        expect(m.boundingSphere?.containsPoint(p)).toBe(true);
      }
    }
    m.count=1;m.setMatrixAt(0,new THREE.Matrix4().makeTranslation(-80,3,8));expect(refreshBatchBounds(m)).toBe(true);
    expect(m.boundingSphere?.center.x).toBeCloseTo(-80);expect(m.boundingSphere?.containsPoint(new THREE.Vector3(60,4,-20))).toBe(false);
    m.count=0;expect(refreshBatchBounds(m)).toBe(false);
    m.dispose();g.dispose();mat.dispose();
  });
  it('OFF does not compute any bounds; opt-in updates current LODs and never resurrects disabled replacements',()=>{
    const a:Placement={x:4,y:0,z:-12,yaw:0,sx:1,sy:1,sz:1,shade:1}, b:Placement={...a,x:360};
    const plan=coastalPlan([],[],null,()=>0);plan.shore_rock.push(a,b);
    const model=new THREE.Group(),mat=new THREE.MeshBasicMaterial(),g=new THREE.BoxGeometry();
    for(let i=0;i<3;i++){const lod=new THREE.Mesh(g,mat);lod.name='LOD'+i;model.add(lod);}
    const batch=new CoastalBatches(plan,{shore_rock:{scene:model} as GLTF},new THREE.Group());
    const near=batch.group.getObjectByName('shore_rock-0') as THREE.InstancedMesh;
    batch.update(new THREE.Vector3());expect(near.frustumCulled).toBe(false);expect(near.boundingSphere).toBeNull();
    const matBefore=new THREE.Matrix4();near.getMatrixAt(0,matBefore);
    batch.setFrustumCulling(true);expect(near.frustumCulled).toBe(true);expect(near.boundingSphere?.center.x).toBeCloseTo(a.x);
    const matAfter=new THREE.Matrix4();near.getMatrixAt(0,matAfter);expect(matAfter.elements).toEqual(matBefore.elements);
    batch.update(new THREE.Vector3(360,0,0),true);expect(near.count).toBe(1);expect(near.boundingSphere?.center.x).toBeCloseTo(b.x);
    batch.disable('shore_rock');batch.setFrustumCulling(false);batch.update(new THREE.Vector3(),true);
    expect(near.frustumCulled).toBe(false);expect(near.visible).toBe(false);expect(near.count).toBe(1);
    batch.dispose();g.dispose();mat.dispose();
  });
});
