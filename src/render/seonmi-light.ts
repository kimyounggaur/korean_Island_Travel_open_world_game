import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SEONMI_TOWER, scopeVisible } from '../seonmi/navigation';
import { lampDiameter, lampLevel } from './harbor-lamp';
import type { HeightAt } from '../world/pier-plan';
/** Model of a ridge lighthouse, on the original game surface. No navigation geometry is altered. */
export class SeonmiLight {
  readonly group=new THREE.Group();
  readonly target:THREE.Vector3;
  private glow:THREE.Sprite;
  private lamp:THREE.Mesh;
  private texture:THREE.CanvasTexture;
  private lastVisible:boolean|null=null;
  private lastWater=Infinity;
  private towards=new THREE.Vector3();
  private lastPosition=new THREE.Vector3(Infinity,Infinity,Infinity);
  constructor(private ground:HeightAt){
    const y=ground(SEONMI_TOWER.x,SEONMI_TOWER.z);
    this.group.name='seonmi-ridge-light';this.group.position.set(SEONMI_TOWER.x,y,SEONMI_TOWER.z);
    const white=new THREE.MeshStandardMaterial({color:0xf4f0dd,roughness:.83});
    const dark=new THREE.MeshStandardMaterial({color:0x384651,roughness:.79});
    const stone=new THREE.MeshStandardMaterial({color:0x9a998b,roughness:.93});
    const glass=new THREE.MeshStandardMaterial({color:0xb9d3c6,roughness:.27,metalness:.2});
    const batches=new Map<THREE.Material,THREE.BufferGeometry[]>();
    const m4=new THREE.Matrix4(),euler=new THREE.Euler(),pos=new THREE.Vector3(),quat=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1);
    const add=(g:THREE.BufferGeometry,m:THREE.Material,px:number,py:number,pz:number,rx=0,rz=0)=>{
      const baked=g.index?g.toNonIndexed():g;if(baked!==g)g.dispose();
      euler.set(rx,0,rz);quat.setFromEuler(euler);pos.set(px,py,pz);m4.compose(pos,quat,one);baked.applyMatrix4(m4);
      let list=batches.get(m);if(!list){list=[];batches.set(m,list);}list.push(baked);
    };
    add(new THREE.CylinderGeometry(1.85,2.1,.52,20),stone,0,.12,0);
    add(new THREE.CylinderGeometry(.9,1.35,6.65,24),white,0,3.58,0);
    add(new THREE.BoxGeometry(.65,1.45,.10),dark,0,.98,1.28);
    add(new THREE.BoxGeometry(.35,.57,.12),dark,0,4.6,1.02);
    add(new THREE.CylinderGeometry(1.43,1.5,.25,24),white,0,6.95,0);
    add(new THREE.CylinderGeometry(.80,.8,1.28,16),glass,0,7.70,0);
    for(let i=0;i<12;i++){const a=i*Math.PI/6,x=Math.cos(a),z=Math.sin(a);add(new THREE.CylinderGeometry(.04,.04,.8,6),dark,x*1.36,7.44,z*1.36);if(i%2===0)add(new THREE.CylinderGeometry(.05,.05,1.32,6),dark,x*.83,7.7,z*.83);}
    add(new THREE.TorusGeometry(1.36,.055,6,28),dark,0,7.82,0,Math.PI/2,0);
    add(new THREE.ConeGeometry(1.08,.83,20),dark,0,8.73,0);
    add(new THREE.SphereGeometry(.09,8,6),dark,0,9.23,0);
    // Keep ancillary model small; it is a visual sketch, not a surveyed facility.
    const by=ground(SEONMI_TOWER.x-2.7,SEONMI_TOWER.z-.6)-y+.96;
    add(new THREE.BoxGeometry(2.8,1.85,2.3),white,-2.7,by,-.6);
    add(new THREE.BoxGeometry(3.02,.24,2.5),dark,-2.7,by+1.04,-.6,0,.02);
    for(const [mat,list] of batches){
      const merged=mergeGeometries(list,false);for(const g of list)g.dispose();
      if(merged)this.group.add(new THREE.Mesh(merged,mat));
    }
    this.target=new THREE.Vector3(SEONMI_TOWER.x,y+8,SEONMI_TOWER.z);
    this.lamp=new THREE.Mesh(new THREE.SphereGeometry(.30,12,8),new THREE.MeshBasicMaterial({color:0xffffff}));
    this.lamp.position.set(0,8,0);this.group.add(this.lamp);
    const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d')!;
    const g=ctx.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.11,'rgba(255,255,255,.7)');g.addColorStop(.36,'rgba(249,248,233,.16)');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
    this.texture=new THREE.CanvasTexture(c);this.glow=new THREE.Sprite(new THREE.SpriteMaterial({map:this.texture,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,color:0xffffff}));this.glow.position.set(0,8,0);this.group.add(this.glow);this.glow.visible=false;this.lamp.visible=false;
  }
  update(camera:THREE.PerspectiveCamera,light:number,seconds:number,calm:boolean,water:number){
    const d=camera.position.distanceTo(this.target),level=lampLevel(light,seconds,12,calm);
    this.group.visible=d<=1800;
    if(d>1400||level<=0){this.glow.visible=this.lamp.visible=false;return;}
    if(this.lastVisible===null||this.lastPosition.distanceTo(camera.position)>1||Math.abs(this.lastWater-water)>.1){this.lastVisible=scopeVisible(camera.position,this.target,this.ground,water);this.lastPosition.copy(camera.position);this.lastWater=water;}
    this.glow.visible=this.lamp.visible=!!this.lastVisible;
    const diameter=lampDiameter(d);this.towards.copy(camera.position).sub(this.target).normalize().multiplyScalar(Math.min(d*.5,1.1+diameter*.5));
    this.glow.position.copy(this.target).sub(this.group.position).add(this.towards);
    this.glow.scale.setScalar(diameter);this.glow.material.opacity=level;
    (this.lamp.material as THREE.MeshBasicMaterial).color.setScalar(level);
  }
  dispose(){this.group.removeFromParent();const mats=new Set<THREE.Material>();this.group.traverse(v=>{if(v instanceof THREE.Mesh){v.geometry.dispose();mats.add(v.material as THREE.Material);}});for(const m of mats)m.dispose();this.glow.material.dispose();this.texture.dispose();}
}
