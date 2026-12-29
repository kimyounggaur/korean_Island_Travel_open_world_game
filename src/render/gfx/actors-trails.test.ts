import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {Actors} from '../actors';
import {Trails,TRAIL_WAVE_VERT,VERT} from '../trails';
import {sampleSeaWave,boatWavePose} from './waves';

describe('G04 / G08 / G09 visual integration',()=>{
  it('samples boat and buoy independently, without changing original XZ or fixed posts',()=>{
    const actors=new Actors();
    const input={time:7,water:2,sea:1,calm:false,cameraX:0,cameraZ:0,heightAt:()=>-8};
    const waveAt=(x:number,z:number)=>sampleSeaWave(x,z,input);
    actors.setMarkers([{id:'a',x:6,z:-7,kind:'buoy'},{id:'b',x:2,z:3,kind:'post'}],()=>4);
    const [,,buoy,post]=actors.group.children;
    const heading=.8,x=2,z=-4;
    const s=waveAt(x,z),pose=boatWavePose(s,heading,false);
    expect(actors.placeBoat(x,z,heading,2,-8,7,undefined,pose)).toBeCloseTo(2+s.h);
    expect(actors.boat.position.x).toBe(x);expect(actors.boat.position.z).toBe(z);
    const yaw=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),heading+Math.PI);
    const actual=actors.boat.quaternion.clone();
    yaw.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch,0,pose.roll,'YXZ')));
    expect(Math.abs(actual.dot(yaw))).toBeCloseTo(1,7);
    actors.floatMarkers(2,7,waveAt);
    expect(buoy.position.y).toBeCloseTo(2+waveAt(6,-7).h);
    expect(post.position.y).toBe(4);
    actors.calm=true;
    actors.placeBoat(x,z,heading,2,-8,7,undefined,pose);
    expect(new THREE.Vector3(0,1,0).applyQuaternion(actors.boat.quaternion).y).toBeCloseTo(1);
    actors.floatMarkers(2,7,waveAt);
    expect(buoy.rotation.x).toBe(0);expect(buoy.rotation.z).toBe(0);
    actors.dispose();
  });
  it('reuses shared wave uniforms and only suppresses the old boat wake and spray',()=>{
    const trails=new Trails(),wake=trails.group.getObjectByName('boat-wake') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>,
      spray=trails.group.getObjectByName('sea-spray') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
    const U={uH:{value:null},uN:{value:256},uL:{value:2500},uWater:{value:0},uCalm:{value:0},uTime:{value:1},uSea:{value:1}};
    trails.setWaveUniforms(U);
    expect(wake.material.vertexShader).toBe(TRAIL_WAVE_VERT);
    expect(wake.material.vertexShader).toContain('if(mark.w>=1.5)');
    expect(wake.material.uniforms.uSea).toBe(U.uSea);
    trails.setGroundGrid(2500);
    const visual={p:1,mix:1,v:16.8,steer:0},boat={x:0,z:-12,h:0},person={x:0,z:0};
    let time=0;
    const run=(foam:boolean,spray:boolean)=>{
      for(let i=0;i<20;i++){
        time+=.05;boat.z+=.84;
        trails.update(.05,time,0,false,boat,person,false,()=>-4,visual,false,{foam,spray});
      }
    };
    run(false,false);expect(wake.visible).toBe(true);expect(spray.geometry.drawRange.count).toBe(25*6);
    run(true,true);expect(wake.visible).toBe(false);expect(spray.geometry.drawRange.count).toBe(6); // hull shadow
    run(false,false);expect(wake.visible).toBe(true);expect(spray.geometry.drawRange.count).toBe(25*6);
    trails.setWaveUniforms(null);
    expect(wake.material.vertexShader).toBe(VERT);expect(wake.material.uniforms.uSea).toBeUndefined();
    trails.dispose();
  });
});
