import * as THREE from 'three';
import type { MooringSlack } from '../play/mooring-hands';
import type { Berth, PierSite } from '../world/pier-plan';
import { A007, bezier, localToWorld, planRopeRoute } from './mooring-route';

/** Short-lived gameplay indicators are separated from physical mooring
 * rope and all static assets. Nothing changes the underlying support. */
export class PierMooringVisual {
  readonly group = new THREE.Group();
  private readonly marker = new THREE.Group();
  private readonly targetRing:THREE.Mesh;
  private readonly targetArrow:THREE.Mesh;
  private readonly rope:THREE.Mesh;
  private readonly points = Array.from({length:49},()=>new THREE.Vector3());
  private turns?: THREE.Group;
  private readonly sites = new Map<string,PierSite>();

  constructor(sites:readonly PierSite[]){
    sites.forEach(s=>this.sites.set(s.id,s));
    this.group.name='pier-mooring-visual';
    const teal = new THREE.MeshBasicMaterial({color:0x48e7d5,transparent:true,opacity:.82,depthWrite:false,side:THREE.DoubleSide});
    this.targetRing=new THREE.Mesh(new THREE.RingGeometry(1.7,1.85,32).rotateX(-Math.PI/2),teal);
    // A clearly oriented arrow above the water shows the desired bow direction.
    const arrow=new THREE.Shape();
    arrow.moveTo(0,1.6);arrow.lineTo(-.67,.45);arrow.lineTo(-.23,.45);arrow.lineTo(-.23,-.85);arrow.lineTo(.23,-.85);arrow.lineTo(.23,.45);arrow.lineTo(.67,.45);arrow.closePath();
    this.targetArrow=new THREE.Mesh(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI/2).rotateY(Math.PI),teal);
    this.marker.add(this.targetRing,this.targetArrow);this.marker.name='pier-target-marker';this.marker.visible=false;
    const geometry=new THREE.BufferGeometry();
    const rings=49, sides=8;
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(rings*sides*3),3).setUsage(THREE.DynamicDrawUsage));
    const indices:number[]=[];
    for(let i=0;i<rings-1;i++)for(let j=0;j<sides;j++){
      const a=i*sides+j,b=i*sides+(j+1)%sides,c=(i+1)*sides+j,d=(i+1)*sides+(j+1)%sides;
      indices.push(a,b,c,b,d,c);
    }
    geometry.setIndex(indices);
    this.rope=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:0xd2ab74,roughness:.9}));
    this.rope.name='pier-mooring-rope';this.rope.frustumCulled=false;this.rope.visible=false;
    this.group.add(this.marker,this.rope);
  }
  private makeTurns(): THREE.Group {
    const pair = new THREE.Group();
    pair.name = 'pier-mooring-loops';
    // Both turns are separate from the bollard model and hide on release.
    const ring = new THREE.TorusGeometry(.135, .022, 6, 20).rotateX(Math.PI/2);
    const fiber = new THREE.MeshBasicMaterial({color:0xe2b77e});
    const lower = new THREE.Mesh(ring, fiber);
    lower.position.y = -.046;
    pair.add(lower, new THREE.Mesh(ring, fiber));
    this.group.add(pair);
    return pair;
  }
  update({target,mooring,boat,hidden,water,slack}:{target?:Berth|null;mooring?:Berth|null;boat?:THREE.Object3D|null;hidden:boolean;water:number;slack?:MooringSlack|null}){
    this.marker.visible=!!target?.enabled&&!hidden&&!mooring;
    if(target&&this.marker.visible){
      this.marker.position.set(target.boat.x,water+.055,target.boat.z);
      this.marker.rotation.y=target.boat.h;
    }
    this.rope.visible=false;
    if(this.turns) this.turns.visible=false;
    if(!mooring||!boat)return;
    const site=this.sites.get(mooring.pierId);if(!site)return;
    // The visible hull LOD may carry its own cleat location. The boat itself
    // can be hidden for photos while the line remains visible.
    boat.updateWorldMatrix(true,true);
    const anchorName=mooring.side===1?'A007CleatAnchorL':'A007CleatAnchorR';
    const find=(node:THREE.Object3D):THREE.Object3D|undefined=>{
      if(node!==boat&&!node.visible)return undefined;
      if(node.name===anchorName)return node;
      for(const child of node.children){const found=find(child);if(found)return found;}
      return undefined;
    };
    const anchorNode=find(boat);
    const anchor=anchorNode?boat.worldToLocal(anchorNode.getWorldPosition(new THREE.Vector3())):undefined;
    const route=planRopeRoute(site,mooring.side,boat.matrixWorld.elements,slack,anchor);
    if(!route)return;
    // Reuse a fixed-size tube: 12 segments for each of four curves.
    for(let i=0;i<49;i++){
      const part=Math.min(3,Math.floor(i/12)),t=(i-part*12)/12;
      const p=localToWorld(site,mooring.side,bezier(route.segments[part],t));
      this.points[i].set(p.x,p.y,p.z);
    }
    const position=this.rope.geometry.getAttribute('position') as THREE.BufferAttribute;
    const tangent=new THREE.Vector3(),normal=new THREE.Vector3(),binormal=new THREE.Vector3();
    for(let i=0;i<49;i++){
      tangent.subVectors(this.points[Math.min(i+1,48)],this.points[Math.max(i-1,0)]).normalize();
      normal.set(-tangent.z,0,tangent.x);
      if(normal.lengthSq()<1e-8)normal.set(1,0,0);else normal.normalize();
      binormal.crossVectors(tangent,normal).normalize();
      for(let j=0;j<8;j++){
        const a=j*Math.PI/4,c=Math.cos(a)*A007.ROPE_RADIUS,s=Math.sin(a)*A007.ROPE_RADIUS,p=this.points[i];
        position.setXYZ(i*8+j,p.x+normal.x*c+binormal.x*s,p.y+normal.y*c+binormal.y*s,p.z+normal.z*c+binormal.z*s);
      }
    }
    position.needsUpdate=true;this.rope.geometry.computeVertexNormals();this.rope.visible=true;
    if(route.loopsVisible){
      this.turns ??= this.makeTurns();
      this.turns.position.set(route.ringWorld.x,route.ringWorld.y,route.ringWorld.z);
      this.turns.visible=true;
    }
  }
  dispose(){
    this.group.removeFromParent();this.targetRing.geometry.dispose();this.targetArrow.geometry.dispose();
    (this.targetRing.material as THREE.Material).dispose();this.rope.geometry.dispose();(this.rope.material as THREE.Material).dispose();
    if(this.turns){
      const loop = this.turns.children[0] as THREE.Mesh<THREE.TorusGeometry,THREE.MeshBasicMaterial>;
      loop.geometry.dispose();loop.material.dispose();
      this.turns.removeFromParent();this.turns=undefined;
    }
  }
}
