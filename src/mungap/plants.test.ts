import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {PLANT_SPECIES,createPlantModel,type PlantStage,plantDetail, updatePlantWind,butterflyResponse} from './plants';
function triangles(root:THREE.Object3D){let n=0;root.traverse(x=>{if(x.visible&&(x as THREE.Mesh).isMesh){const g=(x as THREE.Mesh).geometry;n+=(g.index?.count??g.attributes.position.count)/3;}});return n;}

describe('MG5 plant appearance data',()=>{
  it.each(PLANT_SPECIES)('creates all six growth models of %s and exposes the correct state',species=>{
    for(let n=1;n<=6;n++){
      const p=createPlantModel(species,{stage:n as PlantStage});expect(triangles(p)).toBeGreaterThan(0);
      expect(!!p.getObjectByName('Seed')).toBe(n===1);
      expect(!!p.getObjectByName('FlowerHeart')).toBe(n>=5);
      expect(!!p.getObjectByName('OffsetBud')).toBe(n===6);
      p.traverse(o=>{if((o as THREE.Mesh).isMesh){const m=o as THREE.Mesh;m.geometry.dispose();for(const material of Array.isArray(m.material)?m.material:[m.material])material.dispose();}});
    }
  });
  it('uses dedicated stylised dormant shapes and first-leaf proportions for each cultivar',()=>{
    const shapes=PLANT_SPECIES.map(species=>{
      const seed=createPlantModel(species,{stage:1}).getObjectByName('Seed')!;
      return seed.scale.toArray().join(',');
    });
    expect(new Set(shapes).size).toBe(12);
    const tulip=createPlantModel('tulip',{stage:2}).getObjectByName('Cotyledon') as THREE.Mesh;
    const pansy=createPlantModel('pansy',{stage:2}).getObjectByName('Cotyledon') as THREE.Mesh;
    expect((tulip.geometry.index?.count??tulip.geometry.attributes.position.count)*2).toBe(pansy.geometry.index?.count??pansy.geometry.attributes.position.count);
  });
  it('keeps rugosa within near/mid/far design triangle budgets',()=>{
    const pots=[0,1,2].map(lod=>createPlantModel('rugosa',{stage:6,lod:lod as 0|1|2}));
    expect(triangles(pots[0])).toBeLessThanOrEqual(1800);expect(triangles(pots[1])).toBeLessThanOrEqual(480);expect(triangles(pots[2])).toBeLessThanOrEqual(72);
  });
  it('batches petals and leaflets into low mesh counts across detailed species',()=>{
    const countMeshes=(root:THREE.Object3D)=>{let n=0;root.traverse(x=>{if((x as THREE.Mesh).isMesh)n++;});return n;};
    expect(countMeshes(createPlantModel('rugosa',{stage:6,lod:0}))).toBeLessThanOrEqual(15);
    expect(countMeshes(createPlantModel('mum',{stage:6,lod:0}))).toBeLessThanOrEqual(12);
    expect(countMeshes(createPlantModel('hydrangea',{stage:6,lod:0}))).toBeLessThanOrEqual(12);
  });
  it('deterministic seed, width cap and root-fixed wind with reduced amplitude',()=>{
    const a=createPlantModel('rugosa',{stage:6,seed:17,miniatureWidth:.12}),b=createPlantModel('rugosa',{stage:6,seed:17,miniatureWidth:.12});
    const aa=new THREE.Box3().setFromObject(a),bb=new THREE.Box3().setFromObject(b);expect(aa).toEqual(bb);
    const s=aa.getSize(new THREE.Vector3());expect(Math.max(s.x,s.z)).toBeLessThanOrEqual(.1200001);
    const stem=a.getObjectByName('LivingStem')!,base=stem.rotation.z;
    updatePlantWind(a,2,1);const delta=Math.abs(stem.rotation.z-base);
    updatePlantWind(a,2,1,true);expect(Math.abs(stem.rotation.z-base)).toBeCloseTo(delta*.3);expect(a.position).toEqual(new THREE.Vector3());
  });
  it('15 percent LOD hysteresis and wildlife rules',()=>{
    expect(plantDetail(100,null)).toBe(0);expect(plantDetail(99,0)).toBe(0);expect(plantDetail(84,0)).toBe(1);
    expect(plantDetail(100,1)).toBe(1);expect(plantDetail(116,1)).toBe(0);expect(plantDetail(30,1)).toBe(1);expect(plantDetail(25,1)).toBe(2);expect(plantDetail(31,2)).toBe(2);expect(plantDetail(35,2)).toBe(1);
    expect(butterflyResponse(2,true,4,true)).toBe('leave');expect(butterflyResponse(2,false,1,true)).toBe('wait');expect(butterflyResponse(2,false,3,true)).toBe('attract');
  });
});
