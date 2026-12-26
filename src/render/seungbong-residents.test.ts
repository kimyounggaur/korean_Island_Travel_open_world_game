import * as THREE from 'three';
import { describe,it,expect } from 'vitest';
import { SeungbongResidentsScene,seungbongMalletPose } from './seungbong-residents';
import {SeungbongResidents} from '../seungbong/residents';
describe('Seungbong fallback actor scene',()=>{
  it('hits matched bar y at score onset with both hands and holds raised pose in the rest',()=>{
    expect(seungbongMalletPose(0,0)).toMatchObject({x:.72,y:.86,z:.95,lift:0});
    expect(seungbongMalletPose(.015625,1).lift).toBe(0);
    expect(seungbongMalletPose(7.5,0).lift).toBe(.42);
  });
  it('scene supports low-motion actor poses, far LOD and disposal',()=>{
    const parent=new THREE.Group(),scene=new SeungbongResidentsScene(parent);
    const residents=new SeungbongResidents();
    const state=residents.update({
      anchors:{baram:{stage:{x:1,y:5.4,z:0}},morae:{workshop:{x:2,y:5.4,z:0}}},
      player:{x:0,y:5.4,z:0},active:true,onLand:true,dt:.1,hour:12,performing:true
    });
    scene.update(state,{camera:new THREE.Vector3(0,5,0),scoreTime:7.5,reducedMotion:true});
    expect(parent.getObjectByName('baram')?.visible).toBe(true);
    expect(parent.getObjectByName('morae')?.visible).toBe(true);
    scene.update(state,{camera:new THREE.Vector3(500,5,0)});
    expect(parent.getObjectByName('baram')?.visible).toBe(false);
    scene.dispose();scene.dispose();expect(parent.children).toHaveLength(0);
  });
});
