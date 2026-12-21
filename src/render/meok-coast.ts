import * as THREE from 'three';
import type { HeightfieldMeta } from '../world/heightfield';

/** Color-only treatment for the protected island. The original terrain, water
 * depth, navigation and skyline used by observation are unchanged. */
export const MEOK_COAST = Object.freeze({ x: 88, z: 744, radiusX: 100, radiusZ: 135 });
export function hasMeokCoast(meta: Pick<HeightfieldMeta,'source'|'name'|'size'>): boolean {
  return meta.source === 'assets/terrain/deokjeok.outline.json' && meta.size === 4000;
}

export function meokCoastFactor(x:number,z:number):number {
  const q=Math.hypot((x-MEOK_COAST.x)/MEOK_COAST.radiusX,(z-MEOK_COAST.z)/MEOK_COAST.radiusZ);
  const t=Math.max(0,Math.min(1,(q-.84)/.24));
  return 1-t*t*(3-2*t);
}

export const MEOK_COAST_GLSL = `
uniform float uMeokCoast;
float meokCoast(vec2 p){
  return uMeokCoast*(1.-smoothstep(.84,1.08,length((p-vec2(${MEOK_COAST.x}.,${MEOK_COAST.z}.))/vec2(${MEOK_COAST.radiusX}.,${MEOK_COAST.radiusZ}.))));
}`;

/** A distant flock, only cosmetic. No actor, reward, collision or collection.
 * One instanced mesh, bounded animation, and ownership of all GPU resources. */
export class MeokBirds {
  readonly mesh:THREE.InstancedMesh;
  private readonly pose=new THREE.Object3D();
  constructor(){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute([
      0,0,-.25, -.78,.08,.13, -.42,0,.35,
      0,0,-.25, -.42,0,.35, 0,-.04,.14,
      0,0,-.25, .42,0,.35, .78,.08,.13,
      0,0,-.25, 0,-.04,.14, .42,0,.35,
    ],3));
    geo.computeVertexNormals();
    const mat=new THREE.MeshBasicMaterial({color:0xe6e8df,side:THREE.DoubleSide});
    this.mesh=new THREE.InstancedMesh(geo,mat,5);
    this.mesh.name='meok-seabirds';
    this.mesh.frustumCulled=false;
    this.update(0,0,{x:450,z:595});
  }
  update(time:number,water:number,camera:{x:number;z:number}){
    this.mesh.visible=Math.hypot(camera.x-MEOK_COAST.x,camera.z-MEOK_COAST.z)<750;
    if(!this.mesh.visible)return;
    for(let i=0;i<5;i++){
      const a=time*.14+i*1.21;
      this.pose.position.set(MEOK_COAST.x+Math.cos(a)*(126+i*5),Math.max(water+5,11)+i*.64+Math.sin(a*2+i)*1.5,MEOK_COAST.z+Math.sin(a)*(153+i*4));
      this.pose.rotation.set(.04*Math.sin(a),-a,Math.sin(time*3+i)*.23);
      this.pose.scale.setScalar(.8+i*.08);
      this.pose.updateMatrix();
      this.mesh.setMatrixAt(i,this.pose.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate=true;
  }
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();(this.mesh.material as THREE.Material).dispose();}
}
