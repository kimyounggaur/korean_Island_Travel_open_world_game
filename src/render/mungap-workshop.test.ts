import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createWorkshopEquipment } from './mungap-workshop';

function checkFinite(root:THREE.Object3D){
  const box=new THREE.Box3().setFromObject(root);
  expect([...box.min.toArray(),...box.max.toArray()].every(Number.isFinite)).toBe(true);
  return box;
}
describe('Workshop 3D props',()=>{
  it('has a clay bat whose rotation is independent from the machine',()=>{
    const wheel=createWorkshopEquipment('wheel');
    expect(wheel.root.getObjectByName('SplashTray')).toBeTruthy();
    expect(wheel.root.getObjectByName('WheelPedal')).toBeTruthy();
    const bat=wheel.turntable!;expect(bat).toBeDefined();
    const disk=bat.getObjectByName('ClayBat')!;const tray=wheel.root.getObjectByName('SplashTray')!;
    const initial=tray.getWorldPosition(new THREE.Vector3());
    expect(new THREE.Box3().setFromObject(disk).max.y).toBeCloseTo(0,6);
    bat.rotation.y=Math.PI/3;
    expect(tray.getWorldPosition(new THREE.Vector3())).toEqual(initial);
    expect(checkFinite(wheel.root).max.y).toBeLessThan(.01);
  });
  it('has a flat slab prop and no turntable for slab shaped craft',()=>{
    const slab=createWorkshopEquipment('slab');
    expect(slab.turntable).toBeUndefined();
    const board=slab.root.getObjectByName('SlabBoard')!;expect(board).toBeTruthy();
    expect(checkFinite(board).max.y).toBeCloseTo(0,6);
  });
  it('is a visible kiln with a bounded and reversible lighting illustration',()=>{
    const kiln=createWorkshopEquipment('kiln');
    expect(kiln.root.getObjectByName('OpenKilnDoor')).toBeTruthy();
    const interior=kiln.root.getObjectByName('KilnInterior') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
    expect(interior.material.emissiveIntensity).toBe(0);
    kiln.setFiringProgress!(.5);expect(interior.material.emissiveIntensity).toBeCloseTo(.35);
    kiln.setFiringProgress!(2);expect(interior.material.emissiveIntensity).toBeCloseTo(.7);
    kiln.setFiringProgress!(NaN);expect(interior.material.emissiveIntensity).toBe(0);
    expect(checkFinite(kiln.root).max.y).toBeGreaterThan(.45);
  });
});
