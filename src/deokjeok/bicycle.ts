import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { IslandBicycle, type BicycleRoute } from '../world/deokjeok-access';
import type { HeightAt, XZ } from '../world/pier-plan';
import type { PlaySession } from '../play/session';
import { deokjeokBlocked, isVillageWalk, type DeokjeokLayout } from './layout';

import { DJ_BICYCLE_T as TEXT } from '../ui/texts';
export interface BicycleTerrain {
  ground:HeightAt; waterGround:HeightAt; highWater:number;
}
/** Only an already validated core village route, with room for the cycle,
 * checked on both terrain surfaces and entirely above maximum game tide. */
export function deokjeokBicycleRoute(layout:DeokjeokLayout,t:BicycleTerrain):BicycleRoute {
  const inside=(x:number,z:number)=>{
    if(![x,z,t.highWater].every(Number.isFinite)||Math.hypot(x-layout.rampEnd.x,z-layout.rampEnd.z)<4.5)return false;
    if(!isVillageWalk(layout,x,z,.45)||deokjeokBlocked(layout,x,z,.65))return false;
    const center=t.ground(x,z),bottom=t.waterGround(x,z);
    if(!Number.isFinite(center)||!Number.isFinite(bottom)||Math.min(center,bottom)<t.highWater+.12)return false;
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,px=x+Math.cos(a)*.43,pz=z+Math.sin(a)*.43;
      const y=t.ground(px,pz),n=t.waterGround(px,pz);
      if(!Number.isFinite(y)||!Number.isFinite(n)||Math.min(y,n)<t.highWater+.12||
         Math.abs(y-center)>.16)return false;
    }
    return true;
  };
  return {reviewed:layout.routes.length>=5&&Number.isFinite(t.highWater),canMount:inside,canRide:(from,to)=>{
    const len=Math.hypot(to.x-from.x,to.z-from.z),n=Math.max(1,Math.ceil(len/.15));
    if(!Number.isFinite(len)||len>1.4)return false;
    for(let i=0;i<=n;i++)if(!inside(from.x+(to.x-from.x)*i/n,from.z+(to.z-from.z)*i/n))return false;
    return true;
  }};
}
interface BicycleOptions extends BicycleTerrain {
  layout:DeokjeokLayout; scene:THREE.Scene;
  playing:()=>boolean; blocked:()=>boolean; neutral:()=>void; notify:(message:string)=>void;
}
const mat=(color:number,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness:metalness ? .47 : .72,metalness});
/** Lightweight procedural bicycle and seated rider, generated once. */
export class BicycleVisual{
  readonly group=new THREE.Group();
  private readonly wheels:THREE.Group[]=[];
  private readonly resources=new Set<THREE.BufferGeometry>();
  private readonly materials=new Set<THREE.Material>();
  private readonly tire=mat(0x293438); private readonly spoke=mat(0xb2c1c2,.45); private readonly frame=mat(0xbb3929,.25); private readonly seat=mat(0x73553d); private readonly shirt=mat(0xee8c42); private readonly pants=mat(0x36596a); private readonly skin=mat(0xe6bd8c); private readonly helmet=mat(0xead8b2);
  constructor(){
    this.group.name='deokjeok-game-bicycle';
    for(const m of [this.tire,this.spoke,this.frame,this.seat,this.shirt,this.pants,this.skin,this.helmet])this.materials.add(m);
    for(const z of [-.6,.6]){
      const wheel=new THREE.Group();wheel.position.set(0,.34,z);this.wheels.push(wheel);this.group.add(wheel);
      const rim=this.mesh(wheel,new THREE.TorusGeometry(.31,.036,7,24),this.tire,[0,0,0]);rim.rotation.y=Math.PI/2;
      const band=this.mesh(wheel,new THREE.TorusGeometry(.275,.012,5,24),this.spoke,[0,0,0]);band.rotation.y=Math.PI/2;
      for(let i=0;i<8;i++){const a=i*Math.PI/4;this.beam(wheel,[0,0,0],[0,Math.cos(a)*.275,Math.sin(a)*.275],.009,this.spoke);}
    }
    const a:[number,number,number]=[0,.34,-.6],b:[number,number,number]=[0,.34,.6],c:[number,number,number]=[0,.82,-.27],d:[number,number,number]=[0,.83,.40],e:[number,number,number]=[0,.35,.05];
    for(const [u,v] of [[a,c],[a,e],[c,d],[c,e],[d,e],[d,b]])this.beam(this.group,u,v,.028,this.frame);
    this.beam(this.group,d,[0,1.05,.44],.026,this.spoke);
    this.beam(this.group,[-.24,1.05,.44],[.24,1.05,.44],.028,this.spoke);
    this.mesh(this.group,new THREE.BoxGeometry(.19,.072,.25),this.seat,[0,.87,-.27]);
    // Seated cyclist; arms reach the handlebar and knees reach both pedals.
    this.beam(this.group,[0,.95,-.23],[0,1.42,.02],.15,this.shirt);
    this.mesh(this.group,new THREE.SphereGeometry(.13,12,8),this.skin,[0,1.59,.095]);
    this.mesh(this.group,new THREE.SphereGeometry(.147,12,8,0,Math.PI*2,0,Math.PI/2),this.helmet,[0,1.61,.095]);
    for(const s of [-1,1]){
      this.beam(this.group,[s*.10,1.37,-.015],[s*.20,1.07,.44],.058,this.shirt);
      this.beam(this.group,[s*.08,.96,-.24],[s*.19,.64,.16],.075,this.pants);
      this.beam(this.group,[s*.19,.64,.16],[s*.19,.37,.035],.059,this.pants);
      this.mesh(this.group,new THREE.BoxGeometry(.13,.09,.22),this.tire,[s*.19,.34,.07]);
    }
    // Keep dynamic wheels separate but merge their spoke/rim materials and the
    // rider/frame into a small set of draw calls.
    for(const wheel of this.wheels)this.batch(wheel);
    this.batch(this.group);
    this.group.visible=false;
  }
  private batch(parent:THREE.Group){
    const byMaterial=new Map<THREE.Material,THREE.Mesh[]>();
    for(const child of parent.children){
      if(!(child instanceof THREE.Mesh)||Array.isArray(child.material))continue;
      const list=byMaterial.get(child.material)??[];list.push(child);byMaterial.set(child.material,list);
    }
    for(const [material,meshes] of byMaterial){
      if(meshes.length<=1)continue;
      const tmp=meshes.map(mesh=>{
        mesh.updateMatrix();
        const geometry=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();
        geometry.applyMatrix4(mesh.matrix);return geometry;
      });
      const merged=mergeGeometries(tmp,false);tmp.forEach(g=>g.dispose());
      if(!merged)continue;
      for(const mesh of meshes){parent.remove(mesh);this.resources.delete(mesh.geometry);mesh.geometry.dispose();}
      this.resources.add(merged);parent.add(new THREE.Mesh(merged,material));
    }
  }
  private mesh(parent:THREE.Object3D,geo:THREE.BufferGeometry,m:THREE.Material,p:readonly number[]){
    this.resources.add(geo);const o=new THREE.Mesh(geo,m);o.position.set(p[0],p[1],p[2]);parent.add(o);return o;
  }
  private beam(parent:THREE.Object3D,from:readonly number[],to:readonly number[],r:number,m:THREE.Material){
    const a=new THREE.Vector3(from[0],from[1],from[2]),b=new THREE.Vector3(to[0],to[1],to[2]),v=b.clone().sub(a);
    const mesh=this.mesh(parent,new THREE.CylinderGeometry(r,r,v.length(),7),m,a.clone().add(b).multiplyScalar(.5).toArray());
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());
  }
  place(p:XZ,heading:number,y:number,speed:number,dt:number){
    this.group.position.set(p.x,y,p.z);this.group.rotation.y=heading;this.group.visible=true;
    for(const wheel of this.wheels)wheel.rotation.x+=speed*dt/.34;
  }
  dispose(){this.group.removeFromParent();for(const g of this.resources)g.dispose();for(const m of this.materials)m.dispose();this.group.clear();}
}

/** Owns only game bicycle practice. Real routes remain locked.
 * Main keeps PlaySession's ordinary warning/tide clock and all other input. */
export class DeokjeokBicycle {
  private readonly route:BicycleRoute;
  private readonly model:IslandBicycle;
  private readonly visual=new BicycleVisual();
  private readonly card=document.createElement('section');
  private readonly button=document.createElement('button');
  private readonly hint=document.createElement('p');
  private p:PlaySession|null=null;
  private stopping=false;
  private abort=new AbortController();
  constructor(private readonly opts:BicycleOptions){
    this.route=deokjeokBicycleRoute(opts.layout,opts);this.model=new IslandBicycle(this.route);
    opts.scene.add(this.visual.group);
    this.card.id='deokjeokBicycle';this.card.hidden=true;this.card.setAttribute('aria-label',TEXT.start);
    this.card.style.cssText='margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.18)';
    this.button.type='button';this.button.id='deokjeokBikeAction';this.button.className='btn wide';this.button.style.minHeight='48px';this.button.textContent=TEXT.start;
    this.button.setAttribute('aria-describedby','deokjeokBikeHint');
    this.hint.id='deokjeokBikeHint';this.hint.style.cssText='font-size:13px;line-height:1.45;margin:4px 0';this.hint.textContent=TEXT.reminder;
    this.card.append(this.button,this.hint);document.getElementById('tide')?.append(this.card);
    this.button.addEventListener('click',()=>this.toggle(),{signal:this.abort.signal});
  }
  get mounted(){return !!this.model.sample?.mounted;}
  private eligible(p:PlaySession){
    return this.opts.playing()&&!this.opts.blocked()&&!document.hidden&&
      p.mode==='walk'&&!p.transferring&&!p.warnOn&&!p.missedOpen&&p.walkSupport.kind==='ground'&&
      p.boat.anchored&&!!p.mooring&&this.route.canMount(p.pl.x,p.pl.z)&&p.walkDepthAt(p.pl.x,p.pl.z)<=0;
  }
  private toggle(){
    const p=this.p;if(!p)return;
    if(this.mounted){this.stopping=true;this.opts.neutral();return;}
    if(!this.eligible(p)||!this.model.mount(p.pl,p.plAngle)){this.opts.notify(TEXT.unavailable);return;}
    this.opts.neutral();this.opts.notify(TEXT.mounted);this.stopping=false;
    this.visual.place(p.pl,p.plAngle,this.opts.ground(p.pl.x,p.pl.z),0,0);
  }
  /** Must be invoked after p.update with zero ordinary walk command when mounted. */
  tick(p:PlaySession,dt:number,command:{x:number;y:number}){
    this.p=p;const eligible=this.eligible(p),s=this.model.sample;
    if(s?.mounted){
      // A reset, mode/support change, new obstacle, warning, or modal ends the ride.
      if(!eligible||Math.hypot(p.pl.x-s.x,p.pl.z-s.z)>1e-5){this.cancel();}
      else {
        this.model.tick(dt,this.stopping?0:Math.max(0,command.y),this.stopping?0:-command.x);
        const next=this.model.sample!;
        p.pl.x=next.x;p.pl.z=next.z;p.plAngle=next.heading;p.runMix=0;
        this.visual.place(next,next.heading,this.opts.ground(next.x,next.z),next.speed,dt);
        if(this.stopping&&next.speed<=.10){this.model.dismount();this.stopping=false;this.visual.group.visible=false;this.opts.notify(TEXT.stopped);}
      }
    }
    this.card.hidden=!eligible&&!this.mounted;
    this.button.disabled=this.stopping;
    const label=this.stopping?TEXT.braking:this.mounted?TEXT.stop:TEXT.start;
    if(this.button.textContent!==label)this.button.textContent=label;
    this.button.setAttribute('aria-pressed',String(this.mounted));
    const hint=this.mounted?TEXT.help:TEXT.reminder;if(this.hint.textContent!==hint)this.hint.textContent=hint;
  }
  cancel(){
    // Cancellation cannot relocate the player. Replace only the virtual mount state.
    const s=this.model.sample;
    if(s?.mounted){
      // Hard stop without integrating distance by using an explicit cancellation.
      this.model.cancel();
      this.opts.neutral();
    }
    this.stopping=false;this.visual.group.visible=false;this.card.hidden=true;
  }
  dispose(){this.cancel();this.abort.abort();this.card.remove();this.visual.dispose();}
}
