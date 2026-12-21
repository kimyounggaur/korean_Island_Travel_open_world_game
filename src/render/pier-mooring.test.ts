import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { Berth, PierSite } from '../world/pier-plan';
import { PierMooringVisual } from './pier-visual';
import { loadedCleatLocal } from './mooring-route';

it.each([-1,1] as const)('계류선이 %s쪽에서 배의 회전과 수위를 따라가고 해제된다', side => {
  const berth:Berth={pierId:'test',side,boat:{x:-side*3.4,z:21,h:0},foot:{x:0,z:0},enabled:true,
    dockBottom:0,maxBottom:0,ladder:true,minWater:2,maxWater:4,exit:[],blockedReason:null};
  const site:PierSite={id:'test',name:'test',root:{x:0,z:0},len:24,heading:0,forward:{x:0,z:1},right:{x:-1,z:0},cardId:null,ramp:null,berths:[berth]};
  const boat=new THREE.Group();boat.position.set(-side*3.4,3.8,21);boat.rotation.set(.01,Math.PI,.02);
  const v=new PierMooringVisual([site]),rope=v.group.getObjectByName('pier-mooring-rope') as THREE.Mesh;
  const frame={mooring:berth,boat,hidden:false,water:3.8};
  const center=(i:number)=>{
    const p=rope.geometry.getAttribute('position');const x=new THREE.Vector3();
    for(let j=0;j<8;j++)x.add(new THREE.Vector3().fromBufferAttribute(p,i*8+j));
    return x.multiplyScalar(1/8);
  };
  v.update(frame);expect(rope.visible).toBe(true);
  expect(v.group.getObjectByName('pier-mooring-loops')).toBeUndefined();
  const point=loadedCleatLocal(side),expected=new THREE.Vector3(point.x,point.y,point.z);
  boat.updateWorldMatrix(true,false);expected.applyMatrix4(boat.matrixWorld);
  expect(center(48).distanceTo(expected)).toBeLessThan(.0001);
  // The full rope radius remains above the infinite deck half-space.
  const a=rope.geometry.getAttribute('position');
  for(let i=0;i<a.count;i++)if(-side*a.getX(i)<1.5)expect(a.getY(i)).toBeGreaterThan(5.1-1e-5);
  const before=center(48).clone();boat.position.y-=1.2;boat.rotation.z=-.03;
  v.update({...frame,slack:'tight'});expect(center(48).distanceTo(before)).toBeGreaterThan(1);
  const pair=v.group.getObjectByName('pier-mooring-loops')!;expect(pair.visible).toBe(true);
  expect(pair.children).toHaveLength(2);expect(pair.position.x).toBeCloseTo(-side*1.07);
  v.update({...frame,slack:'generous'});expect(pair.visible).toBe(true);
  v.update({...frame,slack:null});expect(pair.visible).toBe(false);expect(rope.visible).toBe(true);
  v.update({...frame,mooring:null});expect(pair.visible).toBe(false);expect(rope.visible).toBe(false);
  boat.position.y=NaN;v.update({...frame,slack:'tight'});expect(rope.visible).toBe(false);expect(pair.visible).toBe(false);
  const release=vi.spyOn(rope.geometry,'dispose');v.dispose();expect(release).toHaveBeenCalledTimes(1);
});

it('보이는 선체 LOD의 클리트를 따르고 사진 모드에서도 계류선을 유지한다',()=>{
 const berth:Berth={pierId:'test',side:1,boat:{x:-3.4,z:21,h:0},foot:{x:0,z:0},enabled:true,dockBottom:0,maxBottom:0,ladder:true,minWater:2,maxWater:4,exit:[],blockedReason:null};
 const site:PierSite={id:'test',name:'test',root:{x:0,z:0},len:24,heading:0,forward:{x:0,z:1},right:{x:-1,z:0},cardId:null,ramp:null,berths:[berth]};
 const boat=new THREE.Group();boat.position.set(-3.4,3.8,21);boat.rotation.y=Math.PI;
 const [near,far]=[new THREE.Group(),new THREE.Group()];boat.add(near,far);
 const node=(parent:THREE.Group,x:number)=>{const n=new THREE.Object3D();n.name='A007CleatAnchorL';n.position.set(x,.907,-1.49);parent.add(n);return n};
 const a=node(near,-1.05),b=node(far,-.96);far.visible=false;
 const v=new PierMooringVisual([site]);const rope=v.group.getObjectByName('pier-mooring-rope') as THREE.Mesh;
 const center=()=>{const p=rope.geometry.getAttribute('position'),out=new THREE.Vector3();for(let j=0;j<8;j++)out.add(new THREE.Vector3().fromBufferAttribute(p,48*8+j));return out.multiplyScalar(1/8)};
 v.update({mooring:berth,boat,hidden:false,water:3.8});expect(center().distanceTo(a.getWorldPosition(new THREE.Vector3()))).toBeLessThan(.0001);
 near.visible=false;far.visible=true;boat.visible=false;
 v.update({mooring:berth,boat,hidden:true,water:3.8});expect(rope.visible).toBe(true);expect(center().distanceTo(b.getWorldPosition(new THREE.Vector3()))).toBeLessThan(.0001);
 v.dispose();
});
