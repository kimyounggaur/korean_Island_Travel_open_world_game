import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isDryPoint } from '../ijak/layout';
import type { SoijakLayout } from '../soijak/layout';
import { SoijakResidents, RESIDENT_DURATION, type ResidentPose, type ResidentPlaces } from '../soijak/residents';
import { soijakLight, type LocalWeather } from '../soijak/ambience';
import { promenadeSurface } from '../world/promenade';
import { SOIJAK_SCENE_T } from '../ui/texts';


type Point = { x:number; y:number; z:number };
type Ground = (x:number,z:number)=>number;
export interface SoijakSceneOptions {highWater?:number;blocked?:(x:number,z:number)=>boolean;groundForWater?:Ground;waterGround?:Ground;gate?:(x0:number,z0:number,x1:number,z1:number)=>string;}
interface Footprint {id:string;x:number;z:number;yaw:number;w:number;d:number;minY:number;maxY:number;}
interface Placement {footprint:Footprint;pos:Point;action:Point;}
type SceneSpots = Record<'studio'|'rack'|'mailbox'|'rest'|'harbor'|'flowers',Point> & {lookout?:Point;telescope?:Point;compare?:Point};
const C={mint:0x75b8a4,eave:0x335e5b,paper:0xfff4d7,lead:0x34444a,red:0xba493a,purple:0x928ac9,gold:0xf2b83c,pine:0x377460,stone:0xbab09c,bark:0x805e43,wood:0xb68d62,light:0xd8bc8a,plaster:0xe9dfca,glass:0x71928b,orange:0xff8645};
const V=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
const dist=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);
function segmentDist(x:number,z:number,a:Point,b:Point):number{
  const dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz,t=len>0?THREE.MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/len,0,1):0;
  return Math.hypot(x-a.x-t*dx,z-a.z-t*dz);
}
function local(f:Footprint,x:number,z:number):[number,number]{
  const dx=x-f.x,dz=z-f.z,c=Math.cos(f.yaw),s=Math.sin(f.yaw);
  return [c*dx-s*dz,s*dx+c*dz];
}
function global(f:Footprint,x:number,z:number):[number,number]{
  const c=Math.cos(f.yaw),s=Math.sin(f.yaw);
  return [f.x+c*x+s*z,f.z-s*x+c*z];
}
function inside(f:Footprint,x:number,z:number,margin=0):boolean{
  const [a,b]=local(f,x,z);return Math.abs(a)<f.w/2+margin&&Math.abs(b)<f.d/2+margin;
}
function seeded(n:number){let a=n>>>0;return ()=>((a=Math.imul(a,1664525)+1013904223>>>0)/4294967296);}
class Batch {
  private parts:THREE.BufferGeometry[]=[];
  put(g:THREE.BufferGeometry,color:number,x:number,y:number,z:number,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1):void{
    const q=g.index?g.toNonIndexed():g;if(q!==g)g.dispose();
    q.scale(sx,sy,sz);q.rotateX(rx);q.rotateY(ry);q.rotateZ(rz);q.translate(x,y,z);
    const n=q.getAttribute('position').count,c=new THREE.Color(color),arr=new Float32Array(n*3);
    for(let i=0;i<n;i++){arr[i*3]=c.r;arr[i*3+1]=c.g;arr[i*3+2]=c.b;}
    for(const k of Object.keys(q.attributes))if(k!=='position'&&k!=='normal')q.deleteAttribute(k);
    q.setAttribute('color',new THREE.BufferAttribute(arr,3));this.parts.push(q);
  }
  box(w:number,h:number,d:number,x:number,y:number,z:number,col:number,rx=0,ry=0,rz=0):void {this.put(new THREE.BoxGeometry(w,h,d),col,x,y,z,rx,ry,rz);}
  orb(sx:number,sy:number,sz:number,x:number,y:number,z:number,col:number,segments=8):void {this.put(new THREE.SphereGeometry(1,segments,5),col,x,y,z,0,0,0,sx,sy,sz);}
  cylinder(top:number,bottom:number,height:number,x:number,y:number,z:number,col:number,segments=8,rx=0,ry=0,rz=0):void {this.put(new THREE.CylinderGeometry(top,bottom,height,segments),col,x,y,z,rx,ry,rz);}
  beam(a:THREE.Vector3,b:THREE.Vector3,r:number,col:number,segments=6):void {
    const d=b.clone().sub(a);if(d.lengthSq()<1e-9)return;
    const geo=new THREE.CylinderGeometry(r,r,d.length(),segments);geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,1,0),d.normalize()));
    const m=a.clone().add(b).multiplyScalar(.5);this.put(geo,col,m.x,m.y,m.z);
  }
  finish(mat:THREE.Material,name:string):THREE.Mesh {
    const geo=this.parts.length?mergeGeometries(this.parts):new THREE.BufferGeometry();
    for(const p of this.parts)p.dispose();this.parts=[];
    const mesh=new THREE.Mesh(geo??new THREE.BufferGeometry(),mat);mesh.name=name;return mesh;
  }
}
function groupAt(p:Placement):THREE.Group {const g=new THREE.Group();g.position.set(p.pos.x,p.pos.y,p.pos.z);g.rotation.y=p.footprint.yaw;return g;}
function bench(s:Batch):void{
  for(const x of [-.60,.60]){s.box(.11,.42,.40,x,.21,0,C.lead);s.box(.075,.45,.075,x,.66,-.21,C.lead);}
  for(let i=0;i<4;i++)s.box(1.6,.065,.125,0,.417,(i-1.5)*.137,C.light);
  for(const y of [.65,.82])s.box(1.6,.13,.075,0,y,-.21,C.wood);
}
function workTable(s:Batch):void {
  for(const x of [-.64,.64])for(const z of [-.24,.24])s.box(.075,.75,.075,x,.375,z,C.bark);
  s.box(1.48,.07,.70,0,.785,0,C.wood);
  s.box(.68,.035,.39,-.40,.84,.02,C.paper,0,.12);
  s.box(.31,.013,.355,-.55,.865,.02,0xe9dab4,0,.12);
  for(let i=0;i<3;i++)s.box(.22,.009,.006,-.22,.862,.12-i*.09,C.lead);
  s.cylinder(.065,.07,.14,.52,.89,-.11,0x9c714f,9);
  for(let i=0;i<4;i++)s.cylinder(.007,.007,.19,.50+i*.014,1,-.11+i*.013,i%2?C.lead:C.gold,5,0,0,.10-i*.07);
}
function studio(s:Batch,detail:boolean,foundationDepth:number):void {
  s.box(4.2,foundationDepth,3.2,0,-foundationDepth/2,0,C.stone);
  s.box(4.2,2.38,3.2,0,1.19,0,C.plaster);s.box(4.2,.15,3.25,0,.13,0,C.stone);
  for(const x of [-2.03,2.03])for(const z of [-1.56,1.56])s.box(.14,2.30,.14,x,1.20,z,C.bark);
  const roofAngle=Math.atan2(.99,1.80);
  for(const x of [-1,1]){s.box(2.50,.15,3.58,x*1.08,2.84,0,C.mint,0,0,-x*roofAngle);s.box(.10,.20,3.68,x*2.16,2.27,0,C.eave);}
  s.box(.18,.13,3.65,0,3.4,0,C.eave);
  const gable=new THREE.Shape();gable.moveTo(-1.81,0);gable.lineTo(1.81,0);gable.lineTo(0,.99);gable.closePath();
  for(const z of [-1.60,1.55])s.put(new THREE.ExtrudeGeometry(gable,{depth:.05,bevelEnabled:false}),C.plaster,0,2.36,z);
  s.box(.92,1.92,.08,0,.99,1.63,C.eave);s.box(.78,1.78,.08,0,.98,1.69,0x639d8c);
  s.box(.48,.52,.04,0,1.47,1.745,C.glass);s.box(.51,.04,.06,0,1.47,1.78,C.paper);s.orb(.032,.032,.032,.32,.86,1.755,C.gold);
  for(const x of [-1.27,1.27]){
    s.box(.83,.83,.09,x,1.46,1.64,C.bark);s.box(.72,.71,.06,x,1.46,1.70,C.glass);
    s.box(.036,.75,.06,x,1.46,1.747,C.paper);s.box(.75,.036,.06,x,1.46,1.747,C.paper);s.box(.98,.075,.23,x,1.00,1.71,C.light);
    if(detail){s.box(.23,.79,.07,x-.50,1.46,1.67,C.mint,0,.12);s.box(.23,.79,.07,x+.50,1.46,1.67,C.mint,0,-.12);}
  }
  if(detail)for(let i=1;i<=8;i++){s.box(4.1,.012,.024,0,i*.25,-1.614,0xc2bca5);for(const x of [-2.112,2.112])s.box(.016,.014,3.12,x,i*.25,0,0xc2bca5);}
  for(let i=0;i<6;i++)s.box(.45,.055,.82,(i-2.5)*.45,2.19,1.99,i%2?C.paper:0xe6bd89,-.10);
  s.box(2.72,.15,.05,0,2.11,2.40,C.paper);
  for(const x of [-1.22,1.22])s.beam(V(x,1.92,1.66),V(x,2.15,2.36),.023,C.eave);
}
function sign(s:Batch,returning:boolean):void{
  s.box(.075,1.17,.075,0,.585,0,C.bark);s.box(.90,.30,.055,0,1.15,0,returning?0xf6d5a4:C.paper);
  s.put(new THREE.ConeGeometry(.19,.27,3),returning?C.orange:C.eave,.52,1.15,0,0,0,-Math.PI/2);
  if(returning){s.box(.29,.070,.025,-.18,1.11,.043,C.orange);s.put(new THREE.ConeGeometry(.115,.16,3),C.orange,-.16,1.205,.04,0,0,.18);}
  else{s.box(.21,.185,.02,-.18,1.15,.05,0xffffff,0,0,-.08);s.box(.13,.013,.02,-.18,1.15,.066,C.lead,0,0,-.08);}
}
function rack(s:Batch):void{
  for(const x of [-.66,.66]){s.box(.09,1.50,.09,x,.75,0,C.bark);s.box(.09,.065,.49,x,.045,0,C.wood);}
  s.box(1.48,.11,.09,0,.62,0,C.wood);s.box(1.48,.11,.09,0,1.44,0,C.wood);
  s.box(1.22,.80,.055,0,1.035,.035,0xe0ca99);s.box(1.54,.09,.27,0,1.56,0,C.mint);
}
function mailbox(s:Batch):void{
  s.cylinder(.12,.20,.54,0,.27,0,C.eave);s.box(.54,.10,.46,0,.55,0,C.wood);s.box(.50,.33,.46,0,.76,0,C.red);
  s.cylinder(.25,.25,.46,0,.87,0,C.red,16,Math.PI/2);
  s.box(.44,.022,.027,0,.90,.248,C.lead);s.box(.31,.13,.018,0,.72,.242,C.paper);s.box(.20,.014,.022,0,.72,.254,C.lead);
}
function hydrangea(s:Batch,seed:number,details:boolean):void{
  const rnd=seeded(seed),colors=[C.purple,0xb9a8d8,0x8579be,0xc5b4df];
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.29,z=(rnd()-.5)*.24,h=.27+rnd()*.15;
    s.beam(V(x,0,z),V(x,h,z),.029,C.pine);s.orb(.18,.055,.12,x-.08,.19,z,C.pine);s.orb(.18,.05,.12,x+.08,.12,z+.03,0x648a5d);s.orb(.17,.15,.16,x,h+.095,z,colors[i]);
    if(details)for(let j=0;j<5;j++){const a=j*2*Math.PI/5;s.orb(.073,.055,.070,x+.105*Math.cos(a),h+.16,z+.105*Math.sin(a),colors[(i+j)%colors.length],6);}
  }
}
function stoneWall(s:Batch):void {
  for(let row=0;row<2;row++)for(let i=0;i<5;i++)s.box(.25,.21,.30,(i-2)*.27+(row-.5)*.08,.105+row*.22,0,[0xada89a,0xbabaad,0x9c9e96][(row+i)%3],0,0,(i%3-1)*.065);
  s.box(1.47,.045,.33,0,.427,0,C.stone);
}
function umbrella(s:Batch):void {
  s.cylinder(.031,.031,2.03,0,1.015,0,C.bark);s.cylinder(.16,.22,.14,0,.07,0,C.stone);
  s.put(new THREE.ConeGeometry(1.04,.29,10),C.paper,0,2.04,0);s.put(new THREE.ConeGeometry(.91,.26,10),C.mint,0,2.075,0);
  for(let i=0;i<10;i++){const a=i*2*Math.PI/10;s.beam(V(0,2.17,0),V(1.035*Math.cos(a),1.90,1.035*Math.sin(a)),.012,C.eave,5);}
}
function easel(s:Batch):void{
  for(const x of [-.34,.34])s.beam(V(x,0,.25),V(x*.4,1.4,0),.033,C.wood,5);
  s.beam(V(0,0,-.36),V(0,1.35,0),.034,C.wood,5);s.box(.78,.06,.13,0,.88,.18,C.bark);
  s.box(.67,.47,.035,0,1.13,.145,C.paper,-.13);s.box(.59,.017,.014,0,1.11,.175,0x82999c,-.13,.03);s.box(.32,.025,.014,.11,1.045,.18,0xc4a56c,-.10);
}
function frameMapCanvas():HTMLCanvasElement|null {
  if(typeof document==='undefined')return null;
  const c=document.createElement('canvas');c.width=640;c.height=480;const g=c.getContext('2d');if(!g)return null;
  g.fillStyle='#fff4d7';g.fillRect(0,0,640,480);g.strokeStyle='#d4c09a';g.lineWidth=3;g.strokeRect(18,18,604,444);
  g.fillStyle='#d6e2d6';g.fillRect(50,59,540,188);g.fillStyle='#d0bd91';g.beginPath();g.moveTo(50,247);g.lineTo(330,190);g.lineTo(590,252);g.lineTo(590,306);g.lineTo(50,306);g.closePath();g.fill();
  g.strokeStyle='#566976';g.lineWidth=4;g.beginPath();g.moveTo(50,214);g.lineTo(590,214);g.stroke();
  g.strokeStyle='#748c93';g.lineWidth=2;for(let j=0;j<4;j++){g.beginPath();g.moveTo(100+j*17,250+j*14);g.lineTo(245+j*21,250+j*14);g.stroke();}
  g.fillStyle='#34444a';g.font='21px sans-serif';g.fillText(SOIJAK_SCENE_T.frameMapCanvas,50,360);return c;
}
interface Character {group:THREE.Group; torso:THREE.Group; head:THREE.Group; legs:THREE.Group[]; arms:THREE.Group[]; tail?:THREE.Group;}
function character(cat:boolean,mat:THREE.Material):Character{
  const group=new THREE.Group(),torso=new THREE.Group(),head=new THREE.Group(),legs:THREE.Group[]=[],arms:THREE.Group[]=[];
  group.name=cat?'soijak-inkspot':'soijak-minseo';group.add(torso,head);
  const add=(g:THREE.Group,fn:(s:Batch)=>void,n:string)=>{const s=new Batch();fn(s);g.add(s.finish(mat,n));};
  if(!cat){
    // Low-poly adult figure, proportioned to 1.62 m; articulated hands hold separate tools.
    torso.position.y=.90;
    add(torso,s=>{
      s.orb(.185,.272,.115,0,.16,0,0x488c87,10);
      s.box(.30,.34,.055,0,.08,.101,0x9fbaaf);
      s.box(.285,.16,.060,0,-.01,.136,0x739d90);
      for(const x of [-.09,.09])s.box(.016,.20,.026,x,.27,.104,0xd2c4a7,0,0,x*.6);
      for(const x of [-.067,-.033])s.cylinder(.008,.008,.17,x,.10,.175,C.lead,5,0,0,-.06);
      s.cylinder(.064,.079,.105,0,.44,0,0xe7b390,8);
    },'A37 A38 apron and pencils');
    head.position.y=1.49;
    add(head,s=>{
      s.orb(.115,.133,.108,0,0,0,0xe7b390,12);s.orb(.122,.075,.11,0,.070,-.015,0x423b32,10);
      s.orb(.098,.109,.065,0,-.004,-.066,0x423b32,8);s.orb(.058,.063,.053,0,-.069,-.115,0x423b32,8);
      s.orb(.020,.026,.02,-.112,-.012,0,0xe7b390,6);s.orb(.020,.026,.02,.112,-.012,0,0xe7b390,6);
      for(const x of [-.044,.044])s.orb(.009,.012,.009,x,.009,.10,C.lead,6);
      s.orb(.018,.019,.018,0,-.012,.105,0xd69a77,6);
    },'A37 tied hair');
    for(const n of [-1,1]){
      const g=new THREE.Group();g.position.set(n*.095,.64,0);group.add(g);legs.push(g);
      add(g,s=>{s.cylinder(.065,.054,.54,0,-.25,0,0x465559,8);s.orb(.067,.052,.117,0,-.57,.045,C.lead,8);},'A37 trousers');
      const a=new THREE.Group();a.position.set(n*.20,1.28,0);group.add(a);arms.push(a);
      add(a,s=>{s.cylinder(.064,.049,.23,0,-.105,0,0x488c87,8);s.cylinder(.042,.034,.185,0,-.30,0,0xe7b390,8);s.orb(.04,.053,.032,0,-.415,.01,0xe7b390,8);if(n===1){s.cylinder(.045,.045,.024,0,-.36,0,C.gold,8);s.cylinder(.008,.008,.16,.028,-.42,.07,C.lead,5,Math.PI/2);}},'A39 hand pencil and yellow thread');
    }
  }else{
    torso.position.y=.20;
    add(torso,s=>{s.orb(.085,.113,.21,0,0,0,0xf4e7d0,11);s.orb(.096,.114,.11,0,.017,-.13,0xf4e7d0,9);},'A41 Inkspot body .42m');
    head.position.set(0,.31,.19);
    add(head,s=>{
      s.orb(.099,.095,.082,0,0,0,0xf4e7d0,10);
      for(const n of [-1,1]){s.put(new THREE.ConeGeometry(.048,.098,3),n===-1?C.lead:0xf4e7d0,n*.062,.087,-.01,0,Math.PI/2,n*-.23);s.orb(.009,.010,.007,n*.039,.002,.074,0x789d85,6);}
      s.orb(.014,.010,.010,0,-.029,.079,0xc99788,6);s.orb(.027,.019,.019,0,-.043,.062,0xfff3df,7);
    },'A42 ink ear');
    for(const n of [-1,1])for(const z of [-.13,.13]){
      const g=new THREE.Group();g.position.set(n*.067,.19,z);group.add(g);legs.push(g);
      add(g,s=>{s.cylinder(.028,.023,.165,0,-.080,0,0xf4e7d0,7);s.orb(.035,.025,.05,0,-.16,.02,0xe5d4bc,7);},'A41 cat paws');
    }
    const tail=new THREE.Group();tail.position.set(0,.235,-.205);group.add(tail);
    add(tail,s=>{const p=[V(0,0,0),V(0,.10,-.08),V(0,.22,-.10),V(.03,.30,-.07),V(.08,.30,-.027)];for(let i=1;i<p.length;i++)s.beam(p[i-1],p[i],.023-i*.0025,i>2?C.lead:0xf4e7d0,7);},'A42 curved ink tail');
    return {group,torso,head,legs,arms,tail};
  }
  return {group,torso,head,legs,arms};
}
function poseCharacter(c:Character,p:ResidentPose,calm:boolean):void{
  c.group.position.set(p.x,p.y,p.z);c.group.rotation.set(0,p.yaw,0);
  const elapsed=calm?0:p.elapsed,t=elapsed/Math.max(.01,RESIDENT_DURATION[p.activity]??1),w=p.activity==='walk'?Math.sin(elapsed*10):0;
  c.legs.forEach((g,i)=>g.rotation.x=w*(i%2===0?1:-1)*.34);
  c.arms.forEach((g,i)=>{g.rotation.set(-w*(i===0?1:-1)*.26,0,i===0?.13:-.13);});
  c.head.rotation.set(0,0,0);c.torso.rotation.set(0,0,0);
  if(c.tail){
    c.tail.rotation.y=calm?0:Math.sin(elapsed*2)*.22;
    c.group.scale.set(1,p.activity==='sleep'?.56:1,1);
    if(p.activity==='lookback')c.head.rotation.y=Math.sin(t*Math.PI)*.7;
    if(p.activity==='groom')c.head.rotation.x=.30+Math.sin(t*Math.PI*4)*.10;
  }else if(!calm){
    if(p.activity==='sketch'||p.activity==='sharpen'||p.activity==='fold'||p.activity==='hang'){
      c.arms[0].rotation.x=-.76;c.arms[1].rotation.x=-.8+Math.sin(t*Math.PI*4)*.16;c.head.rotation.x=.16;
    }
    if(p.activity==='wave'){c.arms[1].rotation.z=-1.9+Math.sin(t*Math.PI*4)*.32;}
  }
}

/** All scene geometry is authored here. No network request is needed, so this is also the complete asset-load fallback. */
export class SoijakScene {
  readonly group=new THREE.Group();
  readonly spots:SceneSpots;
  readonly placementReport:Record<string,Placement|null>={};
  readonly fallbackStudio:boolean;
  private readonly footprints:Footprint[]=[];
  private readonly mat=new THREE.MeshLambertMaterial({vertexColors:true});
  private readonly tiers=[new THREE.Group(),new THREE.Group(),new THREE.Group()];
  private readonly paperMat=new THREE.MeshLambertMaterial({color:C.paper,side:THREE.DoubleSide});
  private readonly windowMat=new THREE.MeshLambertMaterial({color:C.glass,emissive:0xffbe63,emissiveIntensity:0});
  private readonly shadowMat=new THREE.MeshBasicMaterial({color:0x243b38,transparent:true,opacity:.15,depthWrite:false});
  private readonly shadow=new THREE.Mesh(new THREE.CircleGeometry(.24,12),this.shadowMat);
  private readonly residents:SoijakResidents;
  private readonly minseo:Character;
  private readonly cat:Character;
  private flag?:THREE.Group;
  private paper?:THREE.Mesh;
  private exhibitTexture?:THREE.CanvasTexture;
  private clip?:THREE.Group;
  private unread=0;
  private elapsed=0;
  private disposed=false;
  private lastCanvas:HTMLCanvasElement|null|undefined;
  constructor(readonly layout:SoijakLayout,private readonly ground:Ground,private readonly options:SoijakSceneOptions={}){
    this.group.name='soijak-v1';
    this.group.add(...this.tiers);
    const {harbor,plaza,flowers,studio:work,rest,turn,lookout}=layout.zones;
    this.spots={harbor,flowers,studio:work,rack:plaza,mailbox:plaza,rest};
    const nearestYaw=(p:Point,q:Point)=>Math.atan2(q.x-p.x,q.z-p.z);
    const build=(p:Placement|null,name:string,fn:(s:Batch)=>void,tier:number)=>{
      if(!p)return undefined;
      const g=groupAt(p),b=new Batch();fn(b);g.add(b.finish(this.mat,name));this.tiers[tier].add(g);return g;
    };
    const place=(id:string,zone:Point,w:number,d:number,range:number,preferred?:{x:number;z:number;yaw:number},grade=.34,block=true,minOffset=1.7)=>{
      const p=this.findPlacement(id,zone,w,d,range,preferred,grade,block,minOffset);this.placementReport[id]=p;return p;
    };
    const house=place('studio',work,4.2,3.2,4.8,{x:work.x+2.5,z:work.z+3.25,yaw:Math.PI},.25);
    this.fallbackStudio=!house;
    const houseGroup=build(house,'A05-A08 mint-roof studio',s=>studio(s,true,(house?.footprint.maxY??0)-(house?.footprint.minY??0)+.065),0);
    if(houseGroup){
      for(const x of [-1.27,1.27]){
        const window=new THREE.Mesh(new THREE.PlaneGeometry(.67,.67),this.windowMat);window.position.set(x,1.46,1.737);houseGroup.add(window);
        // Window mullions are already in the static batch; emissive pane sits behind their front faces.
      }
    }
    if(house)this.spots.studio=house.action;
    const table=place('table',work,1.50,.72,3.8,undefined,.32);
    if(table){build(table,'A10-A12 exterior postcard worktable',workTable,1);this.spots.studio=table.action;}
    const eas=place('easel',work,.85,.72,3.2,undefined,.32);
    build(eas,'A09 public horizon easel',easel,1);
    const rackP=place('rack',plaza,1.54,.52,3.5,undefined,.26);
    const rackGroup=build(rackP,'A13 postcard rack',rack,0);
    if(rackP)this.spots.rack=rackP.action;
    if(rackGroup){
      this.paper=new THREE.Mesh(new THREE.PlaneGeometry(1.04,.78),this.paperMat);this.paper.position.set(0,1.036,.097);this.paper.name='A15 postcard 4:3';rackGroup.add(this.paper);
      this.clip=new THREE.Group();const s=new Batch();s.box(.085,.145,.045,0,0,0,C.wood,0,0,.10);this.clip.add(s.finish(this.mat,'A14 paper clip'));this.clip.position.set(-.43,1.39,.107);rackGroup.add(this.clip);
      this.setExhibit(null);
    }
    // Prioritize the other side of the plaza for the mailbox; menu can merge actions when needed.
    const opposite=rackP?{x:plaza.x+(plaza.x-rackP.pos.x),z:plaza.z+(plaza.z-rackP.pos.z),yaw:nearestYaw({x:plaza.x+(plaza.x-rackP.pos.x),z:plaza.z+(plaza.z-rackP.pos.z),y:0},plaza)}:undefined;
    const mail=place('mailbox',plaza,.56,.54,3.8,opposite,.28);
    const mailGroup=build(mail,'A17-A20 mailbox',mailbox,1);if(mail)this.spots.mailbox=mail.action;
    if(mailGroup){this.flag=new THREE.Group();this.flag.position.set(.29,.72,.03);const s=new Batch();s.box(.031,.36,.045,0,.18,0,C.red);s.box(.037,.13,.20,0,.30,.072,C.orange);this.flag.add(s.finish(this.mat,'A19 unread flag'));mailGroup.add(this.flag);this.setMailbox(0);}
    const ben=place('bench',rest,1.6,.55,2.5,undefined,.26);build(ben,'A26 shoreline bench',bench,1);if(ben)this.spots.rest=ben.action;
    const umb=place('parasol',rest,.5,.50,3.0,undefined,.30);build(umb,'A27 parasol',umbrella,1);
    for(let i=0;i<3;i++){
      const p=place('flowers'+i,flowers,1.15,.46,3.25,undefined,.35,false,1.5+i*.4);
      if(p)build(p,'A21-A22 hydrangea',s=>hydrangea(s,i+39,true),1);
    }
    const wall=place('flowerwall',flowers,1.47,.33,2.8,undefined,.30);build(wall,'A23-A24 low stone wall',stoneWall,1);
    const signs=[{id:'harbor-sign',at:harbor,dir:plaza,returning:false},{id:'return-sign',at:turn,dir:harbor,returning:true}];
    for(const item of signs){
      const p=place(item.id,item.at,.90,.16,2.8,undefined,.32);
      if(p){
        // The arrow points laterally along the actual route.
        const g=build(p,item.id+' A01-A04',s=>sign(s,item.returning),0);
        // Rotate the arrow graphic, leaving the validated collision footprint intact.
        if(g)g.rotation.y=nearestYaw(p.pos,item.dir)-Math.PI/2;
      }
    }
    this.buildRoutes();
    if(lookout){
      const p=place('telescope',lookout,.36,.40,5,undefined,.35,true,3.6);
      if(p){build(p,'A35 telescope',s=>{s.cylinder(.06,.08,.85,0,.425,0,C.eave);s.cylinder(.10,.08,.56,0,1.03,0,C.wood,10,Math.PI/2-.35);},1);this.spots.telescope=p.action;}
      const board=place('comparison',lookout,.85,.48,5,undefined,.35,true,3.6);
      if(board){build(board,'A36 comparison board',easel,1);this.spots.compare=board.action;}
      this.spots.lookout=lookout;
    }
    const safeResident=(base:Point,offsetX:number,offsetZ:number)=>{
      const x=base.x+offsetX,z=base.z+offsetZ;return this.dry(x,z)&&this.walkGate(base.x,base.z,x,z)==='ok'&&(this.options.gate?.(base.x,base.z,x,z)??'ok')==='ok'?{x,z,y:ground(x,z)}:base;
    };
    const residentPlaces:ResidentPlaces={harbor:safeResident(harbor,.75,-.55),plaza:safeResident(this.spots.rack,.70,.4),flowers:safeResident(flowers,-.65,.4),studio:safeResident(this.spots.studio,.4,-.9),rest:safeResident(this.spots.rest,.5,.5),lookout};
    this.residents=new SoijakResidents(layout,residentPlaces,(x,z)=>layout.promenade?(promenadeSurface(layout.promenade,x,z)??ground(x,z)):ground(x,z),
      (x0,z0,x1,z1)=>(this.dry(x1,z1)||(layout.promenade?promenadeSurface(layout.promenade,x1,z1)!==null:false))&&this.walkGate(x0,z0,x1,z1)==='ok'&&(this.options.gate?.(x0,z0,x1,z1)??'ok')==='ok');
    this.minseo=character(false,this.mat);this.cat=character(true,this.mat);this.shadow.rotation.x=-Math.PI/2;this.shadow.scale.set(.68,1.28,1);this.shadow.name='A43 Inkspot contact shadow';this.shadow.visible=false;this.group.add(this.minseo.group,this.cat.group,this.shadow);
    this.minseo.group.visible=false;this.cat.group.visible=false;
    // Bake authored static meshes into one vertex-colored draw per detail tier; dynamic paper, windows and flag stay independent.
    for(let i=0;i<this.tiers.length;i++){
      const tier=this.tiers[i];tier.updateMatrixWorld(true);
      const meshes:THREE.Mesh[]=[];tier.traverse(o=>{if(o instanceof THREE.Mesh&&o.material===this.mat&&o.parent!==this.flag&&o.parent!==this.clip)meshes.push(o);});
      const gs=meshes.map(m=>m.geometry.clone().applyMatrix4(m.matrixWorld));
      if(gs.length){
        const all=mergeGeometries(gs);for(const g of gs)g.dispose();
        if(all){for(const m of meshes){m.removeFromParent();m.geometry.dispose();}const batch=new THREE.Mesh(all,this.mat);batch.name='soijak-static-tier-'+i;tier.add(batch);}
      }
    }
  }
  get minseoPosition():ResidentPose{return this.residents.minseo.pose;}
  get catPosition():ResidentPose{return this.residents.cat.pose;}
  private dry(x:number,z:number):boolean{return isDryPoint(x,z,this.ground,this.options.highWater??4.03,this.options.blocked??(()=>false),this.options.waterGround??this.options.groundForWater??this.ground);}
  private findPlacement(id:string,zone:Point,w:number,d:number,range:number,preferred:{x:number;z:number;yaw:number}|undefined,grade:number,block:boolean,minOffset:number):Placement|null{
    const candidates:{x:number;z:number;yaw:number}[]=[];
    if(preferred)candidates.push(preferred);
    for(let r=minOffset;r<=range+.01;r+=.25){
      for(let i=0;i<24;i++){const a=i*Math.PI/12;const x=zone.x+r*Math.cos(a),z=zone.z+r*Math.sin(a);candidates.push({x,z,yaw:Math.atan2(zone.x-x,zone.z-z)});}
    }
    for(const p of candidates){
      const f:Footprint={id,...p,w,d,minY:Infinity,maxY:-Infinity};
      let valid=true;
      const nx=Math.ceil(w/.25),nz=Math.ceil(d/.25);
      for(let i=0;i<=nx&&valid;i++)for(let j=0;j<=nz;j++){
        const [x,z]=global(f,w*(i/nx-.5),d*(j/nz-.5));
        if(!this.dry(x,z)||this.footprints.some(q=>inside(q,x,z,.22))||Object.values(this.placementReport).some(q=>q&&dist({x,z},q.action)<.55)){valid=false;break;}
        if(this.layout.routes.some(r=>r.points.slice(1).some((b,k)=>segmentDist(x,z,r.points[k],b)<r.width/2+.28))){valid=false;break;}
        const y=this.ground(x,z);f.minY=Math.min(f.minY,y);f.maxY=Math.max(f.maxY,y);
      }
      if(!valid||f.maxY-f.minY>grade)continue;
      // The stand point is in front of the furniture, with clearance for a .28m traveler.
      const [ax,az]=global(f,0,d/2+.78);
      const action={x:ax,z:az,y:this.ground(ax,az)};
      if(!this.dry(ax,az)||this.footprints.some(q=>inside(q,ax,az,.32)))continue;
      if((this.options.gate?.(zone.x,zone.z,ax,az)??'ok')!=='ok')continue;
      if(this.walkGate(zone.x,zone.z,ax,az)!=='ok')continue;
      if(block)this.footprints.push(f);
      // Nonblocking flower placement is still reserved against other flower clumps.
      else this.footprints.push({...f,id:'decor:'+id});
      return {footprint:f,pos:{x:p.x,y:f.maxY+.015,z:p.z},action};
    }
    return null;
  }
  walkGate(x0:number,z0:number,x1:number,z1:number):'ok'|'wall'{
    const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/.10));
    for(const f of this.footprints){
      if(f.id.startsWith('decor:'))continue;
      const startedInside=inside(f,x0,z0,.28);
      // Escape from an overlap is allowed; moving deeper into it or re-entering is not.
      const depth=(x:number,z:number)=>{const [u,v]=local(f,x,z);return Math.min(f.w/2+.28-Math.abs(u),f.d/2+.28-Math.abs(v));};
      let previous=depth(x0,z0);
      for(let k=1;k<=n;k++){const t=k/n,x=x0+(x1-x0)*t,z=z0+(z1-z0)*t;if(!inside(f,x,z,.28)){previous=depth(x,z);continue;}
        const d=depth(x,z);if(!startedInside||d>previous+1e-5)return 'wall';previous=d;}
    }
    return 'ok';
  }
  private buildRoutes():void{
    const s=new Batch();
    for(const route of this.layout.routes){
      if(route.surface==='deck')continue;
      for(let i=1;i<route.points.length;i++){
        const a=route.points[i-1],b=route.points[i],len=dist(a,b),n=Math.max(1,Math.ceil(len/.45)),nx=(b.z-a.z)/len,nz=-(b.x-a.x)/len;
        const verts:number[]=[];
        const edge=(t:number,side:number)=>{const x=a.x+(b.x-a.x)*t+side*nx*route.width*.44,z=a.z+(b.z-a.z)*t+side*nz*route.width*.44;return [x,this.ground(x,z)+.027,z];};
        for(let j=0;j<n;j++){const p=edge(j/n,-1),q=edge(j/n,1),r=edge((j+1)/n,-1),t=edge((j+1)/n,1);verts.push(...p,...r,...q,...r,...t,...q);}
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.computeVertexNormals();s.put(g,0xc3bca5,0,0,0);
      }
    }
    const plan=this.layout.promenade;
    if(plan){
      for(const tri of plan.triangles){
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(tri.flatMap(p=>[p.x,p.y+.004,p.z]),3));g.computeVertexNormals();s.put(g,C.light,0,0,0);
      }
      for(let i=1;i<plan.sections.length;i++){
        for(const side of ['left','right'] as const){
          const a=plan.sections[i-1][side],b=plan.sections[i][side];
          s.beam(V(a.x,a.y+plan.railHeight,a.z),V(b.x,b.y+plan.railHeight,b.z),.042,C.paper);
          s.beam(V(a.x,a.y+.44,a.z),V(b.x,b.y+.44,b.z),.025,C.wood);
          s.box(.08,plan.railHeight,.08,a.x,a.y+plan.railHeight/2,a.z,C.wood);
        }
      }
    }
    this.tiers[0].add(s.finish(this.mat,'A29-A34 verified routes and deck'));
  }
  setExhibit(canvas:HTMLCanvasElement|null,options?:{bookmark?:'boat'|'pine'|null;clip?:'left'|'right';answered?:boolean}):void{
    if(this.disposed)return;
    if(this.clip)this.clip.position.x=options?.clip==='right'?.43:-.43;
    if(this.lastCanvas===canvas)return;
    this.lastCanvas=canvas;
    this.exhibitTexture?.dispose();this.exhibitTexture=undefined;
    const source=canvas??frameMapCanvas();
    if(source&&this.paper){this.exhibitTexture=new THREE.CanvasTexture(source);this.exhibitTexture.colorSpace=THREE.SRGBColorSpace;this.paperMat.map=this.exhibitTexture;this.paperMat.color.set(0xffffff);}
    else{this.paperMat.map=null;this.paperMat.color.set(C.paper);}
    this.paperMat.needsUpdate=true;
  }
  setMailbox(unread:number):void{this.unread=Math.max(0,Math.floor(unread));if(this.flag)this.flag.rotation.z=this.unread>0?0:Math.PI/2;}
  update(camera:THREE.Camera|THREE.Vector3,dt:number,hour:number,calm:boolean,_light:number,player?:{x:number;z:number},dialogue=false,weather:LocalWeather='clear'):void{
    if(this.disposed)return;
    const cp=camera instanceof THREE.Vector3?camera:camera.position;const d=dist(cp,this.layout.zones.harbor);
    this.tiers[0].visible=d<(this.tiers[0].visible?163:157)||Boolean(this.layout.promenade);
    this.tiers[1].visible=d<(this.tiers[1].visible?83:77);this.tiers[2].visible=d<(this.tiers[2].visible?28:22);
    this.residents.update(dt,hour,player,dialogue,calm);
    for(const [c,p] of [[this.minseo,this.minseoPosition],[this.cat,this.catPosition]] as const){
      c.group.visible=p.visible&&dist(cp,p)<(c.group.visible?28:22);poseCharacter(c,p,calm);
    }
    this.elapsed+=Math.max(0,Math.min(.1,dt));
    const localLight=soijakLight(hour,weather,this.elapsed,calm);
    // Only the blank illustration receives the local paper tint. The user's texture stays unmodified.
    if(this.paper){
      this.paper.rotation.y=localLight.paperEdge/.52;
      this.paperMat.color.set(this.exhibitTexture?0xffffff:C.paper);
      if(!this.lastCanvas)this.paperMat.color.multiplyScalar(localLight.paperBrightness);
    }
    this.windowMat.emissiveIntensity=localLight.windowEmission;
    const p=this.catPosition;this.shadow.visible=this.cat.group.visible;this.shadow.position.set(p.x,p.y+.025,p.z);
    if(this.shadow.visible){const a=this.ground(p.x-.1,p.z),b=this.ground(p.x+.1,p.z),c=this.ground(p.x,p.z-.1),d0=this.ground(p.x,p.z+.1);
      const normal=V(a-b,.2,c-d0).normalize();this.shadow.quaternion.setFromUnitVectors(V(0,0,1),normal);}
  }
  dispose():void{
    if(this.disposed)return;this.disposed=true;this.exhibitTexture?.dispose();
    this.group.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});this.mat.dispose();this.paperMat.dispose();this.windowMat.dispose();this.shadowMat.dispose();this.group.removeFromParent();this.group.clear();
  }
}
