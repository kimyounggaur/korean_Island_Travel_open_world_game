import * as THREE from 'three';
import type { MooringSlack } from '../play/mooring-hands';
import { PIER, pierPoint, type Berth, type PierSite } from '../world/pier-plan';

/** Short-lived gameplay indicators are separated from physical mooring
 * rope and all static assets. Nothing changes the underlying support. */
export class PierMooringVisual {
  readonly group = new THREE.Group();
  private readonly marker = new THREE.Group();
  private readonly targetRing:THREE.Mesh;
  private readonly targetArrow:THREE.Mesh;
  private readonly rope:THREE.Line;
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
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(9),3).setUsage(THREE.DynamicDrawUsage));
    this.rope=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:0xbda174}));
    this.rope.name='pier-mooring-rope';this.rope.frustumCulled=false;this.rope.visible=false;
    this.group.add(this.marker,this.rope);
  }
  private makeTurns(): THREE.Group {
    const pair = new THREE.Group();
    pair.name = 'pier-mooring-loops';
    // The bollard neck is 0.106 m wide from its axis. Stay under the cap.
    const ring = new THREE.TorusGeometry(.135, .022, 6, 20).rotateX(Math.PI/2);
    const fiber = new THREE.MeshBasicMaterial({color:0xe2b77e});
    const lower = new THREE.Mesh(ring, fiber);
    lower.position.y = -.046;
    pair.add(lower, new THREE.Mesh(ring, fiber));
    this.group.add(pair);
    return pair;
  }
  update({target,mooring,boatY,hidden,water,slack}:{target?:Berth|null;mooring?:Berth|null;boatY:number;hidden:boolean;water:number;slack?:MooringSlack|null}){
    this.marker.visible=!!target?.enabled&&!hidden&&!mooring;
    if(target&&this.marker.visible){
      this.marker.position.set(target.boat.x,water+.055,target.boat.z);
      this.marker.rotation.y=target.boat.h;
    }
    this.rope.visible=false;
    if(this.turns) this.turns.visible=false;
    if(!mooring)return;
    const site=this.sites.get(mooring.pierId);if(!site)return;
    // Move the rope connection towards the bow and out of the ladder entrance.
    const a=pierPoint(site,site.len-1.15,mooring.side*1.07);
    const b=pierPoint(site,site.len-1.15,mooring.side*(PIER.BERTH_OFFSET-1.22));
    const y0=PIER.DECK_Y+.30,y1=boatY+PIER.DECK_ABOVE_WATER+.22;
    const sag = slack === 'tight' ? .02 : slack === 'generous' ? .14 : .10;
    const centerY=(y0+y1)/2-sag;
    if(!Number.isFinite(y1)||centerY < Math.min(y0,y1)-.15) return;
    const vertices=this.rope.geometry.attributes.position;
    vertices.setXYZ(0,a.x,y0,a.z);
    vertices.setXYZ(1,(a.x+b.x)/2,centerY,(a.z+b.z)/2);
    vertices.setXYZ(2,b.x,y1,b.z);vertices.needsUpdate=true;this.rope.visible=true;
    if(slack){
      this.turns ??= this.makeTurns();
      this.turns.position.set(a.x,y0,a.z);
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
