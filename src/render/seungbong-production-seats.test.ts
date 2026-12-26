import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {registerSeatProduction} from './seungbong-production-seats';
import type {ProductionLayer,ProductionPlacement,ProductionBatchOptions} from './seungbong-production-layer';
import type {SeungbongFixture} from '../seungbong/layout';
import {seatSurface,SEAT_MAX_ANGLE} from '../seungbong/seat';

const fixture=(id:SeungbongFixture['id']):SeungbongFixture=>({id,zone:'sunset',x:549,y:5.7,z:-161,yaw:0,width:id==='swing'?2.75:id==='rockingChair'?.96:1.55,depth:id==='swing'?2.35:id==='rockingChair'?1.45:.58});
function setup(f:SeungbongFixture){
  const root=new THREE.Group(),pivot=new THREE.Group(),staticMesh=new THREE.Object3D(),oldMoving=new THREE.Object3D();
  root.add(staticMesh,pivot);pivot.add(oldMoving);
  pivot.position.y=seatSurface(f).pivotY;
  const batches:{parent:THREE.Object3D;item:ProductionPlacement;options:ProductionBatchOptions}[]=[];
  const layer={addBatch(parent:THREE.Object3D,_key:string,items:readonly ProductionPlacement[],options:ProductionBatchOptions){batches.push(...items.map(item=>({parent,item,options})));}} as ProductionLayer;
  registerSeatProduction(layer,root,f,staticMesh,pivot,()=>5.7);
  return {root,pivot,staticMesh,oldMoving,batches};
}
function transformSocket(p:ProductionPlacement,y:number){
  return new THREE.Vector3(0,y,0).multiply(new THREE.Vector3(...p.scale!)).add(new THREE.Vector3(...p.position));
}
describe('Production seats keep existing native sockets and motion pivots',()=>{
  it('SB37 aligns the neutral ChairPivot and SeatSurface to the moving seat',()=>{
    const f=fixture('rockingChair'),s=setup(f),{parent,item,options}=s.batches[0];
    expect(item.id).toBe('SB37');expect(parent).toBe(s.pivot);expect(options.fallback).toEqual([s.oldMoving]);
    expect(transformSocket(item,.045).y).toBeCloseTo(0,8);
    expect(transformSocket(item,.45).y).toBeCloseTo(seatSurface(f).seatY,7);
    s.pivot.rotation.x=SEAT_MAX_ANGLE.rockingChair;
    s.root.updateMatrixWorld(true);
    const socket=transformSocket(item,.45).applyMatrix4(s.pivot.matrixWorld);
    expect(socket.z).toBeCloseTo(seatSurface(f).seatY*Math.sin(SEAT_MAX_ANGLE.rockingChair),7);
  });
  it('SB38 aligns the seat and hanger to SB39 support and keeps swing rotation',()=>{
    const f=fixture('swing'),s=setup(f),[moving,support]=s.batches;
    expect(moving.item.id).toBe('SB38');expect(support.item.id).toBe('SB39');
    expect(moving.parent).toBe(s.pivot);expect(support.parent).toBe(s.root);
    expect(transformSocket(moving.item,2.25).y).toBeCloseTo(0,8);
    expect(transformSocket(moving.item,.45).y).toBeCloseTo(seatSurface(f).seatY,7);
    expect(transformSocket(support.item,2.25).y).toBeCloseTo(seatSurface(f).pivotY,7);
    s.pivot.rotation.x=SEAT_MAX_ANGLE.swing;s.root.updateMatrixWorld(true);
    const seat=transformSocket(moving.item,.45).applyMatrix4(s.pivot.matrixWorld);
    expect(seat.z).toBeCloseTo(seatSurface(f).seatY*Math.sin(SEAT_MAX_ANGLE.swing),7);
    expect(support.options.fallback).toEqual([s.staticMesh]);
    expect(moving.options.fallback).toEqual([s.oldMoving]);
  });
  it('SB40 uses approved rest bench footprint and seated avatar height',()=>{
    const f=fixture('forestBench'),s=setup(f),{item,options}=s.batches[0];
    expect(item.id).toBe('SB40');expect(options.fallback).toEqual([s.staticMesh]);
    expect(item.scale![0]*1.82).toBeLessThanOrEqual(f.width+1e-8);
    expect(item.scale![2]*.4982).toBeLessThanOrEqual(f.depth+1e-8);
    expect(transformSocket(item,.444).y).toBeCloseTo(seatSurface(f).seatY,7);
  });
});
