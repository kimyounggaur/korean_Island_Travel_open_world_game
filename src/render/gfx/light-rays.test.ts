import * as THREE from 'three';
import { describe,expect,it } from 'vitest';
import { projectSun,sunRayStrength } from './light-rays';

describe('Sun ray source',()=>{
  it('ramps by the designed altitude limits, day and night',()=>{
    expect(sunRayStrength(2,1)).toBe(0);
    expect(sunRayStrength(6,1)).toBeGreaterThan(0);
    expect(sunRayStrength(10,1)).toBe(1);
    expect(sunRayStrength(25,1)).toBe(1);
    expect(sunRayStrength(35,1)).toBeLessThan(.5);
    expect(sunRayStrength(40,1)).toBe(0);
    expect(sunRayStrength(12,0)).toBe(0);
  });
  it('disables rays behind the camera or far off screen',()=>{
    const camera=new THREE.PerspectiveCamera(55,16/9,.1,1000);
    const sun=new THREE.Vector3(0,.2,-1).normalize();
    expect(projectSun(camera,sun,1).strength).toBeGreaterThan(0);
    expect(projectSun(camera,sun,0).strength).toBe(0);
    expect(projectSun(camera,new THREE.Vector3(0,.2,1),1).strength).toBe(0);
    expect(projectSun(camera,new THREE.Vector3(10,.2,-1),1).strength).toBe(0);
  });
  it('has stable sun UV under camera translations',()=>{
    const camera=new THREE.PerspectiveCamera(55,16/9,.1,1000);
    const sun=new THREE.Vector3(0,.2,-1).normalize();
    const a=projectSun(camera,sun,1);
    camera.position.set(150,70,-23);
    const b=projectSun(camera,sun,1);
    expect(b.uv.x).toBeCloseTo(a.uv.x,8);
    expect(b.uv.y).toBeCloseTo(a.uv.y,8);
    expect(b.strength).toBeCloseTo(a.strength,8);
  });
});
