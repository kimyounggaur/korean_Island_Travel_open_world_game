import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coastalPlan, PIER_PROP_IDS, pierModelsSkipped, type PierPropId } from '../world/coastal-plan';
import { pierLocal, rampY, type PierSite } from '../world/pier-plan';
import { makePierShapes, placementMatrix, twistedGeometry, twistedRamp } from './pier-shapes';
import { CoastalBatches } from './coastal-batches';
import { PierMooringVisual } from './pier-visual';
import type { ModelSet } from './model-library';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

const limits:Record<PierPropId,number[]>={
  pier_fender:[96,40,12],pier_ladder:[160,72,20],pier_lifebuoy:[180,72,24],pier_rope:[156,64,16],
  pier_sign:[100,44,12],pier_lamp:[160,64,16],pier_tide_post:[96,36,12],pier_ramp:[192,76,20]
};
const manifest=JSON.parse(readFileSync('art/manifest.json','utf8')) as Array<{id:string;web:{triangles:number[];bytes:number;sha256:string};master:{sha256:string;bytes:number}}>;
describe('선착장 신규 8종의 배포 모델',()=>{
  it.each(PIER_PROP_IDS)('%s 크기, 해시, 삼각형 수가 명세와 예산에 맞는다',id=>{
    const m=manifest.find(e=>e.id===id)!;
    for(const [key,dir] of [['master','art/masters'],['web','public/models']] as const){
      const p=dir+'/'+id+'.glb',b=readFileSync(p);
      expect(statSync(p).size).toBe(m[key].bytes);
      expect(createHash('sha256').update(b).digest('hex')).toBe(m[key].sha256);
      if(key==='master')continue;
      expect(m.web.triangles.every((n,i)=>n<=limits[id][i])).toBe(true);
      const size=b.readUInt32LE(12);const gltf=JSON.parse(b.toString('utf8',20,20+size));
      const offset=28+size;
      for(const node of gltf.nodes){
        const primitive=gltf.meshes[node.mesh].primitives[0];
        const access=gltf.accessors[primitive.attributes.POSITION];
        const view=gltf.bufferViews[access.bufferView];
        const values=b.subarray(offset+view.byteOffset,offset+view.byteOffset+view.byteLength);
        const floats=new Float32Array(values.buffer,values.byteOffset,access.count*3);
        expect(Array.from(floats).every(Number.isFinite)).toBe(true);
        const ix=gltf.accessors[primitive.indices],iv=gltf.bufferViews[ix.bufferView];
        const data=b.subarray(offset+iv.byteOffset,offset+iv.byteOffset+iv.byteLength);
        const indices=new Uint16Array(data.buffer,data.byteOffset,ix.count);
        expect(ix.count/3).toBe(m.web.triangles[Number(node.name.slice(-1))]);
        for(let j=0;j<indices.length;j+=3){
          const p=(i:number)=>new THREE.Vector3(...Array.from(floats.subarray(i*3,i*3+3)) as [number,number,number]);
          const a=p(indices[j]),v=p(indices[j+1]).sub(a),w=p(indices[j+2]).sub(a);
          expect(v.cross(w).lengthSq()).toBeGreaterThan(1e-16);
        }
      }
    }
  });
  it('8종 웹 파일 크기 합계가 144 KiB 이하',()=>{
    expect(PIER_PROP_IDS.reduce((n,id)=>n+statSync('public/models/'+id+'.glb').size,0)).toBeLessThanOrEqual(144*1024);
  });
});

const site:PierSite={id:'test',name:'시험',root:{x:0,z:0},forward:{x:0,z:1},right:{x:-1,z:0},heading:0,len:24,cardId:null,
  ramp:{length:3,farLeftY:4.98,farRightY:5.06,farCenterY:5.02,inlandPath:[]},
  tidePost:{s:1,t:2},
  berths:[{pierId:'test',side:1,boat:{x:-3.4,z:21,h:0},foot:{x:-.6,z:21},ladder:true,exit:[],dockBottom:0,maxBottom:0,minWater:2.08,maxWater:4.67,enabled:true,blockedReason:null}]};
const plan=coastalPlan([],[],null,()=>5,undefined,[site]);
describe('선착장 부속물 배치와 대체 도형',()=>{
  it('검사 통과 측면과 공용 지지면에만 신규 부속물을 배치한다',()=>{
    expect(plan.pier_ladder).toHaveLength(1);expect(plan.pier_fender).toHaveLength(2);
    expect(plan.pier_ramp).toHaveLength(3);
    for(const p of plan.pier_ladder)expect(pierLocal(site,p.x,p.z)).toEqual({s:21,t:1.5});
    expect(pierModelsSkipped(coastalPlan([],[],null,()=>5))).toEqual([...PIER_PROP_IDS]);
  });
  it('평평한 모듈과 뒤틀린 종단판의 상면은 보행 지지면과 일치한다',()=>{
    for(const p of plan.pier_ramp){
      if(twistedRamp(p)){
        const g=twistedGeometry(p);const a=g.attributes.position;
        for(let i=0;i<6;i++){
          const local=pierLocal(site,a.getX(i),a.getZ(i));
          expect(a.getY(i)).toBeCloseTo(rampY(site,local.s,local.t),5);
        }
        expect(Array.from(g.index!.array.slice(0,12))).toEqual([0,3,1,1,3,4,1,4,2,2,4,5]);
      }else{
        const m=placementMatrix(p);
        for(const [x,z] of [[-1,0],[1,0],[-1,1],[1,1]]){
          const v=new THREE.Vector3(x,0,z).applyMatrix4(m),l=pierLocal(site,v.x,v.z);
          expect(v.y).toBeCloseTo(rampY(site,l.s,l.t),7);
        }
      }
    }
  });
  it('한 모델만 도착하면 그 모델의 대체 도형만 숨긴다. 끝판은 유지한다',()=>{
    const fallback=makePierShapes(plan);
    const gltf=():GLTF=>{
      const scene=new THREE.Group();
      for(let i=0;i<3;i++){
        const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
        mesh.name='LOD'+i;scene.add(mesh);
      }
      return {scene} as GLTF;
    };
    const set:ModelSet={pier_ladder:gltf(),pier_ramp:gltf()};
    const batch=new CoastalBatches(plan,set,fallback);
    batch.update(new THREE.Vector3(0,6,0));
    expect(fallback.getObjectByName('pier_ladder')!.visible).toBe(false);
    expect(fallback.getObjectByName('pier_fender')!.visible).toBe(true);
    expect(fallback.getObjectByName('pier-ramp-fixed')!.visible).toBe(true);
    expect(fallback.getObjectByName('pier_ramp')!.visible).toBe(false);
    batch.dispose();
  });
  it('사진에서는 목표 표식만 감추고 계류 밧줄은 그대로 둔다',()=>{
    const v=new PierMooringVisual([site]),b=site.berths[0];
    const boat=new THREE.Group();boat.position.set(b.boat.x,4,b.boat.z);boat.rotation.y=b.boat.h+Math.PI;
    v.update({target:b,mooring:null,boat,hidden:false,water:4});
    expect(v.group.getObjectByName('pier-target-marker')!.visible).toBe(true);
    v.update({target:b,mooring:b,boat,hidden:true,water:4});
    expect(v.group.getObjectByName('pier-target-marker')!.visible).toBe(false);
    expect(v.group.getObjectByName('pier-mooring-rope')!.visible).toBe(true);
    v.dispose();
  });
});
