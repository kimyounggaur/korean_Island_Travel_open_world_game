import * as THREE from 'three';
import {describe,it,expect,vi} from 'vitest';
import {SeungbongScene} from './seungbong-scene';
import type {SeungbongLayout,SeungbongZone} from '../seungbong/layout';
const zone=(id:'shelter'|'stage',x:number):SeungbongZone=>({id,name:id,x,y:5,z:0,radius:2.5,clearRadius:3,seaDirection:{x:-1,z:0}});
function sample():SeungbongLayout{
  const shelter=zone('shelter',0),stage=zone('stage',10);
  return {rampEnd:{x:-5,y:5,z:0},zones:{shelter,stage},routes:[{id:'shelter-stage',from:'shelter',to:'stage',points:[shelter,stage],width:2,length:10,maxGrade:0}],
    longTrailCandidate:[],longTrailOpen:false,dryFloor:4.13,fixtures:{
      canopy:{id:'canopy',zone:'shelter',x:0,z:-3,y:5,width:4.4,depth:3.2,yaw:0},
      stage:{id:'stage',zone:'stage',x:10,z:-3,y:5,width:3.8,depth:5.2,yaw:0},
    }};
}
describe('승봉도 장식 렌더링',()=>{
  it('승인된 장식만 만들고, 거리/계절 전환과 해제를 안전하게 처리한다',()=>{
    const scene=new SeungbongScene(sample(),()=>5);
    expect(scene.group.name).toBe('seungbong-remaster');
    expect(scene.group.getObjectByName('seungbong-canopy')).toBeTruthy();
    expect(scene.group.getObjectByName('seungbong-workshop')).toBeUndefined();
    scene.update(new THREE.Vector3(500,5,500),{elapsed:1,season:'winter',calm:true,seaPct:100,replied:true,note:60});
    expect(scene.group.getObjectByName('seungbong-canopy')?.visible).toBe(false);
    expect(scene.group.getObjectByName('seungbong-season-winter')?.visible).toBe(true);
    expect(scene.group.getObjectByName('seungbong-season-summer')?.visible).toBe(false);
    scene.update(new THREE.Vector3(0,5,0),{elapsed:2,season:'spring',seaPct:0,replied:false,note:null});
    expect(scene.group.getObjectByName('seungbong-canopy')?.visible).toBe(true);
    expect(scene.group.getObjectByName('seungbong-season-spring')?.visible).toBe(true);
    const geometries:THREE.BufferGeometry[]=[];
    scene.group.traverse(o=>{if(o instanceof THREE.Mesh)geometries.push(o.geometry);});
    expect(geometries.length).toBeGreaterThan(0);
    const p=vi.spyOn(geometries[0],'dispose');
    scene.dispose();scene.dispose();
    expect(p).toHaveBeenCalledTimes(1);expect(scene.group.children.length).toBe(0);
  },30000);
  it('공방은 동쪽 경사의 실제 기초에 지지되며 정면 4.8m·깊이 3.6m 외곽을 유지한다',()=>{
    const layout=sample(),x=20,z=-5;
    layout.fixtures.workshop={id:'workshop',zone:'workshop',x,z,y:5.02,width:3.6,depth:4.8,yaw:0};
    const ground=(xx:number)=>5-(xx-(x-1.8))*.15;
    const scene=new SeungbongScene(layout,ground);
    const booth=scene.group.getObjectByName('seungbong-workshop')!;
    expect(booth.position.toArray()).toEqual([x,5.02,z]);
    const bounds=new THREE.Box3().setFromObject(booth),size=bounds.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(3.6,4);expect(size.z).toBeCloseTo(4.8,4);
    // The downslope footing reaches existing terrain; the roof remains above the entry.
    expect(bounds.min.y).toBeLessThan(ground(x+1.6));
    expect(bounds.max.y).toBeGreaterThan(5.02+2.4);
    scene.dispose();
  });
});
