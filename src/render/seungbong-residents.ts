import { SEUNGBONG_RENDER_RESIDENTS_T } from "../ui/texts";
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type SeungbongActorId, type ResidentsSnapshot, type SeungbongSeason } from '../seungbong/residents';
import type { SeungbongLayout } from '../seungbong/layout';
import { loadResidentRig,type ResidentRig } from './seungbong-resident-rig';
import { MARIMBA_SCORE } from '../seungbong/score';
import { ProductionLayer,type ProductionId } from './seungbong-production-layer';

/** Low-poly fallback models. Geometry colors are baked to keep draw calls low.
 * No collision, external asset fetches, or side effects on the game audio clock. */
type Geo = THREE.BufferGeometry;
interface Part {g:Geo;color:number;x:number;y:number;z:number;rx?:number;ry?:number;rz?:number}
const colors = {
  skin:0xd8ad86, dark:0x374146, cream:0xf2dbb8, blue:0x244554, wood:0xc89861,
  pine:0x597356, orange:0xb56f46, dog:0xbf935e, cat:0x677d88
};
function box(w:number,h:number,d:number):Geo{return new THREE.BoxGeometry(w,h,d);}
function sphere(r:number,sx=1,sy=1,sz=1):Geo{
  const g=new THREE.SphereGeometry(r,10,7);g.scale(sx,sy,sz);return g;
}
function capsule(r:number,length:number):Geo{return new THREE.CapsuleGeometry(r,length,3,8);}
function cyl(r1:number,r2:number,h:number):Geo{return new THREE.CylinderGeometry(r1,r2,h,10);}
function part(g:Geo,color:number,x:number,y:number,z:number,rx=0,ry=0,rz=0):Part{return{g,color,x,y,z,rx,ry,rz};}
function colored(parts:Part[],material:THREE.Material):THREE.Mesh {
  const gs=parts.map(p=>{
    const c=new THREE.Color(p.color),g=p.g;
    g.rotateX(p.rx??0);g.rotateY(p.ry??0);g.rotateZ(p.rz??0);g.translate(p.x,p.y,p.z);
    const arr=new Float32Array(g.attributes.position.count*3);
    for(let n=0;n<arr.length;n+=3){arr[n]=c.r;arr[n+1]=c.g;arr[n+2]=c.b;}
    g.setAttribute('color',new THREE.BufferAttribute(arr,3));
    return g;
  });
  const g=mergeGeometries(gs,false);
  for(const p of gs)p.dispose();
  if(!g)throw new Error(SEUNGBONG_RENDER_RESIDENTS_T.render_residents_001);
  return new THREE.Mesh(g,material);
}
interface Arm {upper:THREE.Mesh;fore:THREE.Mesh;mallet:THREE.Group;malletFallback:THREE.Mesh}
interface ActorModel {root:THREE.Group;head:THREE.Object3D;body:THREE.Object3D;leg?:THREE.Object3D;tail?:THREE.Object3D;arms?:Arm[];notebook?:THREE.Group;notebookFallback?:THREE.Mesh}
function limb(m:THREE.Material,color:number,r=.065){
  const g=colored([part(cyl(r*.86,r,1),color,0,0,0)],m);
  return g;
}
function matchLimb(mesh:THREE.Mesh,a:THREE.Vector3,b:THREE.Vector3){
  const d=new THREE.Vector3().subVectors(b,a);
  mesh.position.copy(a).addScaledVector(d,.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize());
  mesh.scale.set(1,d.length(),1);
}
function character(id:'baram'|'haesol'|'yeoul',m:THREE.Material):ActorModel{
  const root=new THREE.Group(),shirt=id==='baram'?colors.blue:id==='haesol'?0xd8b28b:colors.pine;
  const torso=[part(capsule(.18,.40),shirt,0,1.03,0),
    part(box(.28,.35,.29),id==='haesol'?colors.blue:shirt,0,.98,.06),
    part(cyl(.08,.09,.10),colors.skin,0,1.43,0)];
  if(id==='haesol')torso.push(part(box(.32,.31,.035),colors.wood,0,.98,.17),
    part(box(.17,.09,.035),colors.dark,0,.94,.2));
  if(id!=='baram'){
    torso.push(part(capsule(.06,.26),shirt,-.23,1.14,0,.05,0,-.12),
      part(capsule(.06,.24),shirt,.23,1.16,.08,.6,0,.10),
      part(sphere(.065,.8,1.1,.8),colors.skin,-.25,.92,.01),
      part(sphere(.065,.8,1.1,.8),colors.skin,.25,1.03,.18));
  }
  const body=colored(torso,m);root.add(body);
  let notebook:THREE.Group|undefined,notebookFallback:THREE.Mesh|undefined;
  if(id==='yeoul'){
    notebook=new THREE.Group();notebook.name='yeoul-carry-notebook';
    notebook.position.set(-.17,1.06,.22);notebook.rotation.z=.15;
    notebookFallback=colored([part(box(.20,.26,.05),colors.cream,0,0,0),
      part(box(.012,.26,.056),colors.orange,-.10,0,0)],m);
    notebook.add(notebookFallback);root.add(notebook);
  }
  const legs=colored([part(capsule(.085,.48),colors.dark,-.105,.38,0),
    part(capsule(.085,.48),colors.dark,.105,.38,0),
    part(box(.17,.10,.23),0x424c4b,-.105,.06,.04),
    part(box(.17,.10,.23),0x424c4b,.105,.06,.04)],m);root.add(legs);
  const hair=id==='baram'?0x5d615b:id==='haesol'?0x47382b:0x373f37;
  const headGroup=new THREE.Group();headGroup.position.y=1.53;
  const head=colored([part(sphere(.145,.90,1.12,.95),colors.skin,0,.035,0),
    part(sphere(.147,1.03,.58,1.04),hair,0,.13,-.025),
    part(sphere(.035,.60,1,0.8),colors.skin,-.128,.035,-.005),
    part(sphere(.035,.60,1,0.8),colors.skin,.128,.035,-.005),
    part(sphere(.013,1,.7,.65),colors.dark,-.046,.054,.129),
    part(sphere(.013,1,.7,.65),colors.dark,.046,.054,.129),
    part(sphere(.022,.65,.8,1),colors.skin,0,.015,.14),
    part(box(.041,.009,.006),0x885d4a,0,-.025,.13),
    ...(id==='baram'?[part(cyl(.145,.17,.062),colors.cream,0,.165,0),
      part(cyl(.19,.19,.018),colors.cream,0,.134,0)]:[])],m);
  headGroup.add(head);root.add(headGroup);
  const arms:Arm[]=[];
  if(id==='baram') for(const sign of [-1,1]){
    const upper=limb(m,shirt,.065),fore=limb(m,colors.skin,.049);
    // Mallet axis points toward its contact end along local +Y, wrist at -Y.
    const mallet=new THREE.Group();mallet.name=sign<0?'baram-mallet-left':'baram-mallet-right';
    const malletFallback=colored([part(cyl(.012,.016,.38),colors.wood,0,0,0),
      part(sphere(.049),colors.dark,0,.19,0)],m);
    mallet.add(malletFallback);
    root.add(upper,fore,mallet);arms.push({upper,fore,mallet,malletFallback});
    poseArm(arms[arms.length-1],sign,sign*.2,.9,.9,0);
  }
  return {root,head:headGroup,body,leg:legs,arms,notebook,notebookFallback};
}
function poseArm(arm:Arm,sign:number,barX:number,barY:number,barZ:number,lift:number){
  const shoulder=new THREE.Vector3(sign*.20,1.32,0);
  const tip=new THREE.Vector3(barX,barY+lift,barZ);
  const wrist=new THREE.Vector3(barX*.63,barY+.17+lift*.58,barZ-.32);
  const elbow=new THREE.Vector3(sign*.24+barX*.2,1.12+lift*.35,.24);
  matchLimb(arm.upper,shoulder,elbow);matchLimb(arm.fore,elbow,wrist);
  const direction=tip.clone().sub(wrist).normalize();
  arm.mallet.position.copy(tip).addScaledVector(direction,-.19);
  arm.mallet.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction);
}
function animal(id:'morae'|'gureum',m:THREE.Material):ActorModel{
  const cat=id==='gureum',coat=cat?colors.cat:colors.dog,light=cat?0xd4d9d3:0xf3ddbd,root=new THREE.Group();
  const h=cat?.24:.32;
  const body=colored([part(sphere(h*.68,.68,.78,1.35),coat,0,h*.88,-.02),
    part(sphere(h*.45,.8,1,.85),light,0,h*.85,h*.28)],m);root.add(body);
  const legs=colored([-1,1].flatMap(sign=>[-1,1].map(side=>
    part(capsule(h*.1,h*.48),coat,side*h*.35,h*.28,sign*h*.47))),m);
  root.add(legs);
  const headGroup=new THREE.Group();headGroup.position.set(0,h*1.16,h*.57);
  const ears=cat?[-1,1].map(s=>part(new THREE.ConeGeometry(h*.14,h*.34,4),coat,s*h*.23,h*.47,-.02,0,0,-s*.10)):
    [-1,1].map(s=>part(sphere(h*.18,.65,1.6,.65),0x9f714e,s*h*.34,-.015,-.015,.16,0,s*.20));
  headGroup.add(colored([part(sphere(h*.40,.95,1,1),coat,0,0,0),
    part(sphere(h*.20,1,.62,1.12),light,0,-h*.07,h*.30),
    part(sphere(h*.07,1,.6,.65),colors.dark,0,-h*.02,h*.48),
    part(sphere(h*.045),colors.dark,-h*.15,h*.04,h*.32),
    part(sphere(h*.045),colors.dark,h*.15,h*.04,h*.32),...ears],m));root.add(headGroup);
  const tail=new THREE.Group();tail.position.set(0,h*.95,-h*.72);
  tail.add(colored([part(capsule(h*.095,h*.7),coat,0,h*.18,-h*.22,-.65),
    part(sphere(h*.09),cat?light:coat,0,h*.4,-h*.42)],m));root.add(tail);
  return {root,head:headGroup,body,leg:legs,tail};
}
// A.2 strike times: visualization-only; score playback owns note emission.
// Exact timing derives from the playback score, so editing it cannot silently
// leave actor poses misaligned. Paired hits explicitly use opposite hands.
const hands=[0,1,0,1,0,0,1,0,1,0,0,1,0,1,0,1] as const;
const NOTES=MARIMBA_SCORE.map((note,i)=>[note.time,note.midi,hands[i]] as const);
const MIDI=[48,53,55,59,60,62,64,67,69];
export function seungbongMalletPose(t:number,hand:0|1):{x:number;y:number;z:number;lift:number}{
  // Visible wrist raises 120ms before strike. Paired hits are separate hands,
  // visually grouped in one gesture without asking the scheduler to emit again.
  const hits=NOTES.filter(n=>n[2]===hand);
  const hit=hits.find(n=>t>=n[0]-.12&&t<=n[0]+.11);
  let pitch=hit?.[1]??hits.filter(n=>n[0]<=t).at(-1)?.[1]??hits[0][1];
  const idx=Math.max(0,MIDI.indexOf(pitch));
  const x=-(idx-4)*.18;
  let lift=.1;
  if(hit){
    const d=t-hit[0];
    lift=d<0?.22*Math.min(1,-d/.09):.18*Math.min(1,d/.11);
  } else if(t>=6.875&&t<10)lift=.42;
  return {x,y:.86,z:.95,lift};
}
export interface ResidentRenderOptions {
  camera?: THREE.Vector3;
  elapsed?:number;
  scoreTime?:number;
  reducedMotion?:boolean;
  lowQuality?:boolean;
  season?:SeungbongSeason;
  hour?:number;
}
export class SeungbongResidentsScene {
  private group=new THREE.Group();
  private material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84,metalness:0});
  private decorations=new Map<SeungbongSeason,THREE.Mesh>();
  private seasonMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.88});
  private models=new Map<SeungbongActorId,ActorModel>();
  private disposed=false;
  private rigs=new Map<SeungbongActorId,ResidentRig>();
  private requests=new Map<SeungbongActorId,AbortController>();
  private attempts=new Set<SeungbongActorId>();
  private fallbackNodes=new Map<SeungbongActorId,THREE.Object3D[]>();
  private lastElapsed:number|undefined;
  private readonly rigNear=new Set<SeungbongActorId>();
  private readonly rigRange=typeof window!=='undefined'&&(navigator.maxTouchPoints>0||window.matchMedia('(pointer: coarse)').matches)?14:25;
  private readonly production=new ProductionLayer();
  private readonly propPoses=new Map<SeungbongActorId,boolean>();
  private readonly registeredProps=new Set<string>();
  productionState(){
    const props=this.production.snapshot();
    const ids:Record<SeungbongActorId,ProductionId>={baram:'SB41',haesol:'SB42',yeoul:'SB43',morae:'SB45',gureum:'SB46'};
    const rigs=this.rigState();
    const rigModels=Object.entries(ids).map(([name,id])=>{
      const actor=name as SeungbongActorId;
      const state=this.rigs.has(actor)?'ready':this.requests.has(actor)?'loading':this.attempts.has(actor)?'error':'idle';
      return {id,state} as const;
    });
    const rigBatches=Object.entries(ids).map(([name,id])=>({key:'resident-rig-'+name,visible:rigs[name as SeungbongActorId]?.visible??false,ids:[id]}));
    return {...props,models:[...props.models,...rigModels],batches:[...props.batches,...rigBatches],
      activeIds:[...props.activeIds,...rigBatches.filter(b=>b.visible).flatMap(b=>b.ids)],
      loadedIds:[...props.loadedIds,...rigModels.filter(m=>m.state==='ready').map(m=>m.id)],
      failedIds:[...props.failedIds,...rigModels.filter(m=>m.state==='error').map(m=>m.id)]};
  }
  /** Socket/IK props are cosmetic descendants; no strike timing or resident
   * navigation depends on these independently optional models. */
  private attachProps(id:SeungbongActorId,m:ActorModel,rig:ResidentRig|undefined):void{
    if(!this.propPoses.get(id))return;
    const enabled=()=>m.root.visible&&!!this.propPoses.get(id);
    if(id==='baram'){
      for(let i=0;i<(m.arms?.length??0);i++){
        const arm=m.arms![i],asset=i===0?'SB19':'SB20',key=`resident-exact-${asset}`;
        if(!this.registeredProps.has(key)){
          this.registeredProps.add(key);
          // Native StrikeTip is (0,.38,0). The existing exact mallet
          // transform puts its tip at local +.19; no AABB or IK recalibration.
          this.production.addBatch(arm.mallet,key,[{id:asset,position:[0,-.19,0],anchor:'native'}],
            {fallback:[arm.malletFallback],range:18,enabled:()=>enabled()&&arm.mallet.visible});
        }
        const socket=rig?.root.getObjectByName(i===0?'HandSocketL':'HandSocketR'),rigKey=`resident-rig-${asset}`;
        if(socket&&!this.registeredProps.has(rigKey)){
          this.registeredProps.add(rigKey);
          // Native GripSocket at y=.095 stays exactly on the animated hand socket.
          this.production.addBatch(socket,rigKey,[{id:asset,position:[0,-.095,0],anchor:'native'}],
            {range:18,enabled:()=>enabled()&&!!rig?.root.visible});
        }
      }
    }else if(id==='yeoul'){
      if(m.notebook&&m.notebookFallback&&!this.registeredProps.has('resident-exact-SB44')){
        this.registeredProps.add('resident-exact-SB44');
        this.production.addBatch(m.notebook,'resident-exact-SB44',[
          {id:'SB44',position:[0,0,0],rotation:[Math.PI/2,0,0],anchor:'center'}],
          {fallback:[m.notebookFallback],range:18,enabled:()=>enabled()&&!!m.notebook?.visible});
      }
      const socket=rig?.root.getObjectByName('HandSocketL');
      if(socket&&!this.registeredProps.has('resident-rig-SB44')){
        this.registeredProps.add('resident-rig-SB44');
        // Attach the actual notebook by its authored HandSocket so animation
        // carries it rather than leaving a stationary exhibit in mid-air.
        this.production.addBatch(socket,'resident-rig-SB44',[
          {id:'SB44',position:[0,0,-.037],rotation:[Math.PI/2,0,0],anchor:'native'}],
          {range:18,enabled:()=>enabled()&&!!rig?.root.visible});
      }
    }
  }
  /** The active rig/clip is exposed separately from simulation state for
   * diagnostics and visual acceptance tests. */
  rigState():Partial<Record<SeungbongActorId,{clip:string;time:number;visible:boolean}>>{
    return Object.fromEntries([...this.rigs].map(([id,r])=>[id,{clip:r.clip,time:r.time,visible:r.root.visible&&!!this.models.get(id)?.root.visible}]));
  }
  private requestRig(id:SeungbongActorId,m:ActorModel):void{
    if(this.disposed||this.attempts.has(id)||this.requests.size>=2)return;
    this.attempts.add(id);
    const abort=new AbortController();
    this.requests.set(id,abort);
    const timer=setTimeout(()=>abort.abort(),18000);
    void loadResidentRig(id,abort.signal).then(r=>{
      if(this.disposed||abort.signal.aborted){r.dispose();return;}
      r.root.visible=false;this.rigs.set(id,r);m.root.add(r.root);
    }).catch(()=>{/* Optional fallback remains visible. */}).finally(()=>{
      clearTimeout(timer);this.requests.delete(id);
    });
  }
  constructor(private parent:THREE.Object3D,layout?:SeungbongLayout){
    this.group.name=SEUNGBONG_RENDER_RESIDENTS_T.render_residents_002;
    parent.add(this.group);
    for(const id of ['baram','haesol','yeoul','morae','gureum'] as const){
      const model=id==='morae'||id==='gureum'?animal(id,this.material):character(id,this.material);
      model.root.name=id;model.root.visible=false;
      this.models.set(id,model);this.fallbackNodes.set(id,[...model.root.children]);this.group.add(model.root);
    }
    const stage=layout?.fixtures.stage;
    if(stage){
      for(const season of ['spring','summer','autumn','winter'] as const){
        const parts:Part[]=[];
        // Static garland on the rear stage edge, never a new support surface.
        const palette={spring:[0xf3cab0,0xffe3a6,0x9cba82],summer:[0x7fc9c0,0xfff0cf,0x9bcfdd],
          autumn:[0xb56f46,0xeaad59,0xde8750],winter:[0xffe6b1,0xf3d496,0xe9dfc0]}[season];
        for(let i=0;i<7;i++){
          const c=palette[i%3],z=(i-3)*.45;
          if(season==='winter')parts.push(part(new THREE.OctahedronGeometry(.07),c,0,1.6+(.08*(i%2)),z));
          else if(season==='summer')parts.push(part(new THREE.ConeGeometry(.108,.22,3),c,0,1.65,z,Math.PI,Math.PI/2));
          else if(season==='spring')parts.push(part(sphere(.09,.4,1,1),c,0,.3,z));
          else parts.push(part(sphere(.085,.35,1,1.2),c,0,.3,z,.15,0,.35));
        }
        const d=colored(parts,this.seasonMaterial);d.position.set(stage.x-stage.width/2+.15,stage.y+.16,stage.z);
        d.name='season-'+season;d.visible=false;this.group.add(d);this.decorations.set(season,d);
      }
    }
  }
  update(state:ResidentsSnapshot,options:ResidentRenderOptions={}):void{
    if(this.disposed)return;
    const time=options.elapsed??0,score=options.scoreTime;
    const dt=this.lastElapsed===undefined?0:Math.max(0,time-this.lastElapsed);this.lastElapsed=time;
    const motion=!(options.reducedMotion||options.lowQuality);
    const snapshots=new Map(state.actors.map(a=>[a.id,a]));
    for(const [id,m] of this.models){
      const a=snapshots.get(id),p=a?.point;
      const dist=p&&options.camera?Math.hypot(p.x-options.camera.x,p.z-options.camera.z):0;
      m.root.visible=!!a?.visible&&dist<=65;
      this.propPoses.set(id,!!a&&m.root.visible&&((id==='baram'&&(a.pose==='practice'||a.pose==='performance'))||
        (id==='yeoul'&&(a.pose==='notebook'||a.pose==='sketch'))));
      if(!a||!p||!m.root.visible){this.rigNear.delete(id);continue;}
      m.root.position.set(p.x,p.y,p.z);
      m.root.rotation.y=id==='baram'&&a.pose==='performance'?Math.PI/2:a.yaw;
      const near=dist<15&&motion;
      const wasNear=this.rigNear.has(id),inRange=dist<(this.rigRange+(wasNear?2:0));
      // Do not change visual representation mid-dialogue at the edge of a range.
      if(inRange||wasNear&&a.phase!=='idle')this.rigNear.add(id);else this.rigNear.delete(id);
      if(this.rigNear.has(id))this.requestRig(id,m);
      const rig=this.rigs.get(id),scoreExact=id==='baram'&&a.pose==='performance'&&score!==undefined&&Number.isFinite(score);
      const useRig=!!rig&&!scoreExact&&this.rigNear.has(id);
      for(const node of this.fallbackNodes.get(id)??[])node.visible=!useRig;
      if(rig)rig.root.visible=useRig;
      this.attachProps(id,m,rig);
      if(rig&&useRig){rig.update(a,dt,near);continue;}
      m.head.rotation.y=near&&a.phase==='notice'?.22*Math.min(1,a.phaseTime/.2):0;
      m.head.rotation.x=near&&(a.pose==='wash'||a.pose==='carve'||a.pose==='notebook')?.15:0;
      if(id==='gureum')m.head.rotation.z=near?.12*a.earPulse:0;
      const bob=near&&a.walking?Math.abs(Math.sin(time*8))*.035:0;
      m.body.position.y=bob;
      if(m.leg)m.leg.rotation.x=near&&a.walking?.10*Math.sin(time*8):0;
      if(m.tail){
        m.tail.rotation.y=near?(a.pose==='follow'?Math.sin(time*7)*.28:a.earPulse*.22):0;
        m.tail.rotation.x=a.pose==='sleep'||a.pose==='lie'?.32:0;
        // Four-foot static low-motion pose; seated/sleeping bodies lower without foot drift.
        const low=a.pose==='lie'||a.pose==='sleep'||a.pose==='doze';
        m.body.position.y=low?-.06:bob;m.head.position.y=(id==='gureum'?.24:.32)*1.16-(low?.06:0);
      }
      if(m.arms)for(let i=0;i<m.arms.length;i++){
        const active=a.pose==='performance'&&score!==undefined&&Number.isFinite(score);
        const wrist=active?seungbongMalletPose(score,i as 0|1):{x:(i===0?-.2:.2),y:1.03,z:.40,
          lift:near&&a.pose==='practice'?.06*Math.sin(time*6+i*Math.PI):0};
        poseArm(m.arms[i],i===0?-1:1,wrist.x,wrist.y,wrist.z,wrist.lift);
      }
    }
    this.production.update(options.camera??new THREE.Vector3());
    for(const[season,d]of this.decorations)d.visible=season===options.season&&state.actors.some(a=>a.visible);
  }
  dispose():void{
    if(this.disposed)return;this.disposed=true;
    for(const abort of this.requests.values())abort.abort();this.requests.clear();
    this.production.dispose();
    for(const rig of this.rigs.values())rig.dispose();this.rigs.clear();this.rigNear.clear();this.fallbackNodes.clear();
    this.group.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});
    this.material.dispose();this.seasonMaterial.dispose();this.parent.remove(this.group);
    this.models.clear();this.decorations.clear();
  }
}
