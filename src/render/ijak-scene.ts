import { IJAK_CORE_T } from '../ui/texts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fitBench } from './ijak-bench';
import { makeGameBicycle } from './ijak-bicycle.mjs';
import type { IjakLayout, IjakPoint, IjakZone } from '../ijak/layout';
import type { ShelterSpec } from '../world/harbor-plan';
import { RESIDENTS, residentPose, type Placements, type ResidentId, type ResidentPose, type ResidentLook } from '../ijak/residents';

type Ground = (x: number, z: number) => number;
const COLORS = [0xd96756, 0xe59342, 0xeac854, 0x94b85f, 0x379b9a] as const;
const COLOR = {
  wood: 0x7c4c32, lightWood: 0xc19b68, pine: 0x507c63, navy: 0x204e55,
  teal: 0x398880, butter: 0xf5c445, cream: 0xf9ecd2, stone: 0x99958c,
  red: 0xba5248, iron: 0x36454b, paper: 0xf5ebd4,
};

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 0x100000000);
}

function colored(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (g !== geo) g.dispose();
  const col = new THREE.Color(color), n = geo.getAttribute('position').count;
  const cs = new Float32Array(n*3);
  for (let i=0;i<n;i++) { cs[i*3] = col.r; cs[i*3+1] = col.g; cs[i*3+2] = col.b; }
  for (const key of Object.keys(geo.attributes)) if (key!=='normal' && key!=='position') geo.deleteAttribute(key);
  geo.setAttribute('color', new THREE.BufferAttribute(cs,3));
  return geo;
}

/** Static props form local batches to keep harbor scene draw calls low. */
class Sculpt {
  addColored(g:THREE.BufferGeometry):void { this.parts.push(g); }
  private parts: THREE.BufferGeometry[] = [];
  vertexCount(): number {
    return this.parts.reduce((n, g) => n + g.getAttribute('position').count, 0);
  }
  put(g: THREE.BufferGeometry, color: number, x=0,y=0,z=0, rx=0,ry=0,rz=0,sx=1,sy=1,sz=1): void {
    g.scale(sx,sy,sz).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    this.parts.push(colored(g,color));
  }
  box(w:number,h:number,d:number,x:number,y:number,z:number,c:number,round=0,yaw=0): void {
    const g=round ? new RoundedBoxGeometry(w,h,d,1,Math.min(round,w*.48,h*.48,d*.48)) : new THREE.BoxGeometry(w,h,d);
    this.put(g,c,x,y,z,0,yaw);
  }
  sphere(w:number,h:number,d:number,x:number,y:number,z:number,c:number, segments=10): void {
    this.put(new THREE.SphereGeometry(1,segments,6),c,x,y,z,0,0,0,w,h,d);
  }
  tube(r:number,len:number,x:number,y:number,z:number,c:number,rx=0,ry=0,rz=0): void {
    this.put(new THREE.CylinderGeometry(r,r,len,8),c,x,y,z,rx,ry,rz);
  }
  beam(a: THREE.Vector3, b: THREE.Vector3, radius:number, c:number): void {
    const dir=b.clone().sub(a), len=dir.length();
    if (len < 1e-4) return;
    const g = new THREE.CylinderGeometry(radius,radius,len,8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()));
    const p=a.clone().add(b).multiplyScalar(.5);
    this.put(g,c,p.x,p.y,p.z);
  }
  finish(mat:THREE.Material): THREE.Mesh {
    const merged=mergeGeometries(this.parts,false);
    this.parts.forEach(g=>g.dispose());
    this.parts=[];
    const m=new THREE.Mesh(merged??new THREE.BufferGeometry(),mat);
    m.receiveShadow=true;
    m.castShadow=false;
    return m;
  }
}
function vec(x:number,y:number,z:number){ return new THREE.Vector3(x,y,z); }
function frameGroup(point:IjakPoint, yaw=0):THREE.Group{
  const g=new THREE.Group(); g.position.set(point.x,point.y,point.z); g.rotation.y=yaw; return g;
}
function bench(s:Sculpt,x:number,y:number,z:number):void {
  for (const a of [-.57,.57]) {
    s.box(.11,.39,.38,x+a,y+.20,z,COLOR.iron,.025);
    s.box(.10,.60,.10,x+a,y+.61,z-.19,COLOR.iron,.012);
  }
  for(let i=0;i<4;i++) s.box(1.55,.085,.11,x,y+.44,z+(i-1.5)*.12,COLOR.lightWood,.015);
  for (let i=0;i<2;i++) s.box(1.55,.16,.07,x,y+.67+i*.18,z-.21,COLOR.wood,.024);
}
function pot(s:Sculpt,x:number,y:number,z:number,seed:number):void {
  const rnd=seeded(seed);
  s.put(new THREE.CylinderGeometry(.22,.16,.23,9),0xbb6c50,x,y+.12,z);
  s.put(new THREE.CylinderGeometry(.24,.24,.045,9),0xd38c63,x,y+.23,z);
  for(let i=0;i<6;i++) {
    const a=rnd()*Math.PI*2,k=.09+rnd()*.11,height=.30+rnd()*.20;
    s.sphere(.12,.10,.12,x+Math.sin(a)*k,y+height,z+Math.cos(a)*k,COLOR.pine);
    s.sphere(.066,.045,.066,x+Math.sin(a)*k,y+height+.09,z+Math.cos(a)*k,i%2?0x839aca:0xebc2cf,8);
  }
}
/** 대이작의 높은 받침 바깥으로 기둥을 내리지 않고 본체 양쪽에 붙이는 차양.
 *  A002와 같은 바닥 원점. 경사 지붕 위쪽에는 별도 덮개를 만들지 않는다. */
function shelterAwning(s:Sculpt,detail:number):void {
  const near=detail===0, far=detail===2;
  const pos:number[]=[], colors:number[]=[];
  const gold=new THREE.Color(0xf3c653),cream=new THREE.Color(0xffedc5);
  const strips=12, steps=near?6:1, n=strips*steps;
  // 왼쪽부터 오른쪽으로 천의 윗면, 물결 모양 끝단, 안쪽 면을 함께 잇는다.
  function section(i:number) {
    const x=-2.76+5.52*i/n, u=i%steps/steps;
    const hem=near?2.12+.074*(1-Math.sqrt(4*u*(1-u))):2.14;
    const ripple=near ? .007*Math.sin(u*Math.PI) : 0;
    const p=(y:number,z:number,light=1)=>({point:vec(x,y,z),light});
    const top=(t:number,h=0)=>p(2.435-.155*t-.12*t*(1-t)+h,1.755+1.045*t,h ? .78 : 1);
    if(!near)return [top(0),top(1),p(hem,2.80,.92),p(hem,2.784,.82),p(2.264,2.784,.80),top(0,-.016)];
    return [top(0),top(.25),top(.5),top(.75),top(1),
      p(2.269,2.81,1.04),p(2.254,2.812,.97),p(hem+.016,2.81+ripple,.96),
      p(hem+.011,2.811+ripple,.79),p(hem,2.81+ripple,.96),
      p(hem,2.798+ripple,.80),p(hem+.016,2.798+ripple,.81),p(2.254,2.798,.78),
      p(2.266,2.792,.79),top(.75,-.012),top(.5,-.012),top(.25,-.012),top(0,-.012)];
  }
  type V=ReturnType<typeof section>[number];
  const tri=(c:THREE.Color,a:V,b:V,d:V)=>{
    for(const v of [a,b,d]){
      pos.push(v.point.x,v.point.y,v.point.z);
      colors.push(c.r*v.light,c.g*v.light,c.b*v.light);
    }
  };
  const sections=Array.from({length:n+1},(_,i)=>section(i));
  const m=sections[0].length;
  for(let j=0;j<m;j++){
    // 소형 단계는 얇은 마감과 원거리 안감을 폭 전체에 한 번만 그린다.
    const stride=!near&&(j===2||j===5||(far&&j>=3))?n:1;
    const k=(j+1)%m;
    for(let i=0;i<n;i+=stride){
      const c=stride>1?gold:Math.floor(i/steps)%2?cream:gold;
      const a=sections[i],b=sections[i+stride];
      tri(c,a[j],a[k],b[k]);tri(c,a[j],b[k],b[j]);
    }
  }
  for(const side of [0,n]){
    const a=sections[side];
    const outline=a.map(v=>new THREE.Vector2(v.point.y,v.point.z));
    for(const [i,j,k] of THREE.ShapeUtils.triangulateShape(outline,[])){
      if(side)tri(cream,a[i],a[j],a[k]);else tri(gold,a[i],a[k],a[j]);
    }
  }
  const cloth=new THREE.BufferGeometry();
  cloth.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  cloth.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  cloth.computeVertexNormals();
  s.addColored(cloth);
  const iron=0x354147;
  if(!far){
    const angle=-Math.atan2(.41,1.06);
    for(const x of [-2.78,2.78]){
      s.put(new THREE.BoxGeometry(.046,.045,Math.hypot(.41,1.06)),iron,x,2.025,2.24,angle);
      if(near){
        s.box(.108,.56,.027,x,2.034,1.711,iron);
        s.beam(vec(x,2.244,1.71),vec(x,2.244,2.777),.019,iron);
        for(const y of [1.786,2.289])s.tube(.015,.012,x,y,1.729,0xab9270,Math.PI/2);
      }
    }
    s.box(5.60,.034,.030,0,2.247,2.766,iron);
    if(near)s.box(5.62,.047,.040,0,2.414,1.746,iron);
  }
}
export type IjakAccentId='ijak_bicycle'|'ijak_awning'|'ijak_instrument';
export const IJAK_ACCENTS:readonly IjakAccentId[]=['ijak_bicycle','ijak_awning','ijak_instrument'];

/** Author three original accent families as GLB with 3 individual detail meshes.
 * The same geometry supplies the fallback while a model is downloading.
 */
export function buildIjakAccent(id:IjakAccentId,detail:number,mat:THREE.Material):THREE.Mesh {
  const s=new Sculpt();
  if(id==='ijak_bicycle') return makeGameBicycle(detail,mat);
  if(id==='ijak_awning'){
    shelterAwning(s,detail);
  }else{
    for(const x of [-.76,.76])for(const z of [-.27,.27])s.box(.09,.75,.09,x,.375,z,COLOR.wood,detail===0?.012:0);
    s.box(1.78,.14,.70,0,.74,0,COLOR.wood,detail===0?.045:0);
    s.box(1.67,.07,.59,0,.82,0,COLOR.navy,detail===0?.015:0);
    if(detail<2)for(let i=0;i<2;i++){
      s.beam(vec(-.99,.84,-.24+i*.15),vec(-.90,.84,.20+i*.04),.022,COLOR.lightWood);
      s.sphere(.065,.065,.065,-.90,.84,.20+i*.04,0xdca85d,detail===0?10:6);
    }
  }
  const mesh=s.finish(mat);mesh.name='LOD'+detail;return mesh;
}
type VillageAccentId = IjakAccentId | 'village_bench';
interface AccentInstance {
  id: VillageAccentId;
  root: THREE.Group;
  fallback: THREE.Object3D;
  loaded?: THREE.Object3D;
  detail: number;
  fit?: (geometry: THREE.BufferGeometry) => void;
}

function accentLevel(id: VillageAccentId, distance: number): number {
  const [near, middle] = id === 'village_bench' ? [22, 65] : [35, 100];
  return distance < near ? 0 : distance < middle ? 1 : 2;
}

function rocks(s:Sculpt, ground:Ground, group:THREE.Group, seed:number):void {
  const rnd=seeded(seed);
  group.updateMatrixWorld(true);
  for(let i=0;i<5;i++) {
    const x=(i-2)*1.8, z=-3.4 - rnd()*1.1, world=group.localToWorld(vec(x,0,z));
    const y=ground(world.x,world.z)-group.position.y;
    if (Math.abs(y)>2.5) continue;
    const h=1.2+rnd()*.6;
    const geo=new THREE.DodecahedronGeometry(1,0);
    s.put(geo,[0x91877e,0xaaa092,0x89877e,0xb0a596,0x837d72][i],x,y+h*.30,z,0,rnd()*3,.2-rnd()*.4,.83+rnd()*.2,h,.70+rnd()*.5);
    s.sphere(.95,.13,.70,x,y+.03,z,0x7f8c71,9);
  }
}
function direction(layout:IjakLayout, zone:IjakZone):number {
  const route=layout.routes.find(r=>r.to===zone.id)??layout.routes.find(r=>r.from===zone.id);
  if (!route || route.points.length<2) return 0;
  const points=route.points;
  const p=route.to===zone.id ? points[Math.max(0,points.length-2)] : points[1];
  // +z faces the path from which the traveler approaches.
  return Math.atan2(p.x-zone.x, p.z-zone.z);
}
function mappedGround(group:THREE.Group,ground:Ground,x:number,z:number):number {
  group.updateMatrixWorld(true);
  const p=group.localToWorld(vec(x,0,z));
  const h=ground(p.x,p.z)-group.position.y;
  return Number.isFinite(h)?h:0;
}

function sketch(tide:'high'|'low'):THREE.CanvasTexture {
  const c=document.createElement('canvas'); c.width=512; c.height=384;
  const g=c.getContext('2d')!;
  const rnd=seeded(tide==='high'?42:90);
  g.fillStyle='#f3e9ce'; g.fillRect(0,0,c.width,c.height);
  const line=(points:number[][],color:string,width:number)=>{
    g.strokeStyle=color;g.lineWidth=width;g.lineCap='round';g.beginPath();
    points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();
  };
  g.fillStyle='#cbd6d0'; g.fillRect(30,70,452,190);
  g.fillStyle='#b0bbb8';g.beginPath();g.moveTo(30,159);g.lineTo(112,112);g.lineTo(163,133);g.lineTo(211,122);g.lineTo(286,154);g.lineTo(344,148);g.lineTo(408,114);g.lineTo(482,145);g.lineTo(482,178);g.lineTo(30,178);g.fill();
  g.fillStyle='#9bbfc2';g.fillRect(30,175,452,134);
  if(tide==='low'){
    g.fillStyle='#e2c391';g.beginPath();g.moveTo(37,309);g.quadraticCurveTo(95,251,202,237);g.quadraticCurveTo(315,218,413,241);g.lineTo(347,273);g.quadraticCurveTo(232,260,143,309);g.closePath();g.fill();
    for(let i=0;i<42;i++) {
      const x=58+rnd()*278,y=261+rnd()*47;
      line([[x,y],[x+6+rnd()*15,y-2]],'#b18e60',1);
    }
  }
  for(let i=0;i<130;i++){
    const x=31+rnd()*440,y=185+rnd()*121;
    if(tide==='low'&&y>243&&x<350) continue;
    line([[x,y],[Math.min(481,x+6+rnd()*30),y]],i%2?'rgba(235,242,234,.42)':'rgba(62,92,100,.22)',1.2);
  }
  line([[30,175],[481,175]],'#627d82',1);
  if(tide==='high'){g.fillStyle='#cd7149';g.fillRect(264,214,9,10);line([[268,212],[268,196]],'#73645c',2);}
  g.fillStyle='#645e52';g.font='22px sans-serif';g.textAlign='center';g.fillText(tide==='high'?IJAK_CORE_T.highSketch:IJAK_CORE_T.lowSketch,256,342);
  g.strokeStyle='#c2ae87';g.lineWidth=1.5;g.strokeRect(23,47,466,272);
  for(let i=0;i<2500;i++){g.fillStyle=i%2?'rgba(80,61,38,.025)':'rgba(255,255,255,.1)';g.fillRect(rnd()*512,rnd()*384,1.6,1.6);}
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;return tex;
}
interface ExhibitSlot { material: THREE.MeshStandardMaterial; fallback:THREE.Texture; photo:THREE.Texture|null; source:string|null; token:number; tide: 'high'|'low' }
interface ResidentModel {
  look: ResidentLook; root:THREE.Group; arms:THREE.Group[]; legs:THREE.Group[]; tail?:THREE.Group;
  binoculars?: (raised: boolean) => void;
}
/** Move the last two merged tubes as one translation. Their normals never change. */
function binocularPose(body: THREE.Mesh, start: number): (raised: boolean) => void {
  const pos = body.geometry.getAttribute('position') as THREE.BufferAttribute;
  const origin = pos.array.slice(start * 3);
  let raised = false;
  return next => {
    if (raised === next) return;
    raised = next;
    for (let i = 0; i < origin.length; i += 3) {
      pos.setXYZ(start + i / 3, origin[i], origin[i + 1] + (raised ? .407 : 0), origin[i + 2] + (raised ? .103 : 0));
    }
    pos.needsUpdate = true;
  };
}
function residentModel(look:ResidentLook,mat:THREE.Material):ResidentModel {
  const root=new THREE.Group(), s=new Sculpt();
  root.scale.setScalar(look.size);
  const arms:THREE.Group[]=[], legs:THREE.Group[]=[];
  if(look.id==='sol'){
    s.sphere(.24,.22,.43,0,.27,0,look.coat,12);
    s.sphere(.23,.22,.22,0,.38,.30,look.coat,12);
    for(const sign of [-1,1]){
      s.put(new THREE.ConeGeometry(.10,.20,3),look.trim,sign*.14,.57,.29,0,0,sign*.17);
      s.sphere(.029,.035,.016,sign*.085,.407,.50,0x334d38,8);
      s.sphere(.042,.031,.036,sign*.053,.32,.49,look.skin,8);
      for(const z of [-.27,.20]) s.sphere(.085,.10,.10,sign*.14,.095,z,look.coat,8);
    }
    s.sphere(.022,.018,.021,0,.35,.526,0x705b59,8);
    for(let i=0;i<5;i++) s.box(.32,.024,.036,0,.464,-.24+i*.09,look.trim,.01);
    root.add(s.finish(mat));
    const tail=new THREE.Group();tail.position.set(0,.28,-.34);
    const t=new Sculpt(); t.beam(vec(0,0,0),vec(.07,.17,-.19),.053,look.trim);t.beam(vec(.07,.17,-.19),vec(.09,.39,-.21),.047,look.coat);tail.add(t.finish(mat));root.add(tail);
    return {look,root,arms,legs,tail};
  }
  s.sphere(.23,.30,.14,0,.91,0,look.coat,12);
  s.box(.31,.18,.18,0,.68,0,look.trim,.06);
  s.sphere(.202,.225,.195,0,1.42,.015,look.skin,14);
  s.sphere(.08,.11,.08,0,1.19,0,look.skin,10);
  const hair=look.id==='yeonok'?0xc5bab2:look.id==='doyun'?0x4e433c:0x503e37;
  s.sphere(.210,.135,.197,0,1.552,-.02,hair,12);
  for(const sign of [-1,1]){
    s.sphere(.04,.06,.035,sign*.193,1.43,0,look.skin,8);
    s.sphere(.014,.023,.010,sign*.073,1.439,.197,0x4b4441,8);
    s.sphere(.027,.016,.012,sign*.127,1.395,.179,0xe8a89b,8);
  }
  s.sphere(.022,.025,.025,0,1.403,.207,look.skin,8);
  s.box(.056,.012,.012,0,1.357,.192,0xb67d6f,.004);
  let binocularStart: number | undefined;
  if(look.id==='yeonok') {
    s.put(new THREE.CylinderGeometry(.31,.31,.045,20),0xc99c59,0,1.637,0);
    s.put(new THREE.CylinderGeometry(.16,.19,.12,16),0xe4c483,0,1.70,0);
    s.put(new THREE.CylinderGeometry(.198,.198,.035,16),0x526c8c,0,1.655,0);
    s.box(.32,.34,.04,0,.91,.145,0x4785ae,.025); s.box(.21,.10,.02,0,.87,.175,0x84b2c5,.012);
  }else if(look.id==='doyun'){
    s.sphere(.216,.095,.204,0,1.61,0,0x687c81);
    s.box(.27,.035,.24,0,1.573,.14,0x425660,.016);
    s.box(.14,.12,.03,-.07,.94,.145,0xc3ab86,.01);
  }else if(look.id==='haneul'){
    s.box(.26,.29,.15,0,.96,-.18,look.trim,.035);
    binocularStart=s.vertexCount();
    for(const sign of [-1,1])s.tube(.065,.11,sign*.067,1.03,.17,COLOR.iron,Math.PI/2);
  }else{
    s.sphere(.22,.10,.22,0,1.60,0,look.trim);
    s.box(.24,.045,.20,0,1.59,.12,look.trim,.022);
    s.box(.22,.28,.14,0,.90,-.18,0xe8cc71,.05);
  }
  const body=s.finish(mat);
  root.add(body);
  for(const sign of [-1,1]){
    const arm=new THREE.Group();arm.position.set(sign*.205,1.08,0);arm.rotation.z=sign*.18;
    const a=new Sculpt();a.sphere(.07,.13,.07,0,-.10,0,look.coat);a.sphere(.053,.15,.053,0,-.285,.015,look.skin);a.sphere(.059,.063,.055,0,-.419,.015,look.skin);arm.add(a.finish(mat));root.add(arm);arms.push(arm);
    const leg=new THREE.Group();leg.position.set(sign*.10,.67,0);const l=new Sculpt();
    l.box(.145,.49,.15,0,-.245,0,look.trim,.035);l.box(.16,.13,.27,0,-.58,.05,COLOR.wood,.045);
    leg.add(l.finish(mat));root.add(leg);legs.push(leg);
  }
  return {look,root,arms,legs,binoculars:binocularStart===undefined?undefined:binocularPose(body,binocularStart)};
}

interface Chunk {group:THREE.Object3D; near:THREE.Vector3; range:number;}
export class IjakScene {
  readonly group = new THREE.Group();
  private readonly base = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.87});
  private readonly bicycleMaterial = new THREE.MeshStandardMaterial({name:'A008_VertexColor_Matte',vertexColors:true,roughness:.78,metalness:0,side:THREE.DoubleSide});
  private readonly chunks:Chunk[]=[];
  private readonly accents:AccentInstance[]=[];
  private readonly requests=new Map<VillageAccentId,Promise<THREE.Object3D|null>>();
  private readonly accentCamera = new THREE.Vector3();
  private readonly abort=new AbortController();
  private readonly exhibit:ExhibitSlot[]=[];
  private readonly residents:ResidentModel[]=[];
  private tideResidents: Placements | null = null;
  private currentResidents: Partial<Record<ResidentId, ResidentPose>> = {};
  private placedResidents: Partial<Record<ResidentId, ResidentPose>> = {};
  private talkingResident: ResidentId|null = null;
  holdResident(id:ResidentId|null):void { this.talkingResident=id; }
  private villageDecor: Partial<Record<'haneul'|'yeonok'|'doyun',THREE.Mesh>> = {};
  private villageDecorKeys = '';
  private villagePicture(x:number,y:number,z:number,yaw=0):void {
    const draw=new Sculpt();
    draw.box(1.18,.66,.08,0,0,0,COLOR.wood);
    draw.box(1.10,.58,.015,0,0,.049,COLOR.paper);
    for(const dx of [-.27,.27]){
      draw.box(.50,.42,.012,dx,-.025,.06,0x75a5a4);
      draw.box(.50,.13,.014,dx,.15,.061,0xadc2bb);
      draw.box(.38,.03,.016,dx,.015,.073,0xe9e4cd);
    }
    draw.put(new THREE.CircleGeometry(.15,10),0xe3cc99,.27,-.06,.072,0,0,0,1.5,.44,1);
    const merged=draw.finish(this.base);
    // Transform the local, vertex-coloured drawing onto the wall.
    merged.geometry.rotateY(yaw).translate(x,y,z);
    merged.name='village-change-haneul';merged.visible=false;
    this.villageDecor.haneul=merged;
  }
  setVillageChanges(ids:readonly ('haneul'|'yeonok'|'doyun')[]):void {
    const key=ids.join('|');
    if(key===this.villageDecorKeys)return;
    this.villageDecorKeys=key;
    for(const id of ['haneul','yeonok','doyun'] as const){
      if(this.villageDecor[id])this.villageDecor[id]!.visible=ids.includes(id);
    }
  }
  visibleResidents(): Readonly<Partial<Record<ResidentId, ResidentPose>>> {return this.currentResidents;}
  residentPlacements(): Readonly<Partial<Record<ResidentId, ResidentPose>>> {return this.placedResidents;}

  private readonly highlights:THREE.MeshStandardMaterial[]=[];
  private readonly replyPads:THREE.MeshStandardMaterial[]=[];
  private readonly anchors:Partial<Record<'plaza'|'music',IjakPoint>>={};
  private readonly disposables=new Set<{dispose():void}>();
  private readonly sketches:Partial<Record<'high'|'low',THREE.Texture>>={};
  private readonly warm=new THREE.MeshStandardMaterial({color:0xfad9a4, emissive:0xe9a861, emissiveIntensity:.05,roughness:.92});
  private readonly greetingAccordion=new THREE.Group();
  private greeting=false;
  private dead=false;
  private elapsed=0;

  constructor(private readonly layout:IjakLayout, private readonly ground:Ground, shelter?:ShelterSpec, private readonly features:{walks?:boolean;music?:boolean;residents?:boolean;exhibit?:boolean;ambience?:boolean;villageAsks?:boolean}={}) {
    this.group.name='daeijak-remaster';
    this.disposables.add(this.base);this.disposables.add(this.bicycleMaterial);this.disposables.add(this.warm);
    if(features.walks!==false) for(const route of layout.routes) this.makePath(route);
    for(const zone of Object.values(layout.zones)) if(zone && (features.walks!==false || zone.id==='plaza' || zone.id==='music')) this.makeZone(zone);
    if(shelter) {
      const group=frameGroup({x:shelter.x,y:shelter.floorY,z:shelter.z},shelter.yaw);
      this.addAccent(group,'ijak_awning',0,0,0);
      this.addChunk(group,270);
    }
    if(features.residents!==false) for(const look of RESIDENTS) {
      const model=residentModel(look,this.base);model.root.name='resident-'+look.id;
      this.residents.push(model);this.group.add(model.root);model.root.visible=false;
      if(look.id==='yeonok') {
        const acc=new Sculpt();
        acc.box(.17,.25,.12,-.16,0,0,COLOR.navy,.04);
        acc.box(.17,.25,.12,.16,0,0,COLOR.navy,.04);
        for(let i=0;i<7;i++)acc.box(.019,.21,.115,-.09+i*.03,0,0,i%2?0x8c4637:0xcf9870,.004);
        for(let i=0;i<8;i++)acc.box(.026,.021,.019,-.167,-.09+i*.024,.07,COLOR.cream,.003);
        this.greetingAccordion.add(acc.finish(this.base));this.greetingAccordion.position.set(0,.99,.26);model.root.add(this.greetingAccordion);this.greetingAccordion.visible=false;
      }
    }
    // Keep reveal/return deterministic while no DOM image is ready.
    this.setNote(null);
  }

  private addChunk(group:THREE.Group,range=140) {
    this.group.add(group);
    this.chunks.push({group,near:group.position.clone(),range});
  }

  private addAccent(group:THREE.Group,id:IjakAccentId,x:number,y:number,z:number):void {
    const root=new THREE.Group();root.position.set(x,y,z);group.add(root);
    root.name='accent-'+id;
    if(id==='ijak_bicycle'){
      // The model already leans towards its prop. Align its ground plane to the
      // local surface once for both the fallback and the downloaded LODs.
      const gx=(mappedGround(group,this.ground,x+.54,z)-mappedGround(group,this.ground,x-.54,z))/1.08;
      const gz=(mappedGround(group,this.ground,x,z+.18)-mappedGround(group,this.ground,x,z-.18))/.36;
      const X=vec(1,gx,0).normalize(),Y=vec(-gx,1,-gz).normalize();
      const Z=new THREE.Vector3().crossVectors(X,Y).normalize();
      root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X,Y,Z));
    }
    const fallback=buildIjakAccent(id,0,id==='ijak_bicycle'?this.bicycleMaterial:this.base);root.add(fallback);
    this.accents.push({id,root,fallback,detail:-1});
  }
  private addPlazaBench(group: THREE.Group, x: number, y: number, z: number): void {
    const root = new THREE.Group();
    root.name = 'accent-village_bench';
    root.position.set(x, y, z);
    group.add(root);
    root.updateWorldMatrix(true, false);
    const sample = vec(0, 0, 0);
    const groundY = root.getWorldPosition(vec(0, 0, 0)).y;
    const height = (dx: number, dz: number) => {
      sample.set(dx, 0, dz).applyMatrix4(root.matrixWorld);
      const offset = this.ground(sample.x, sample.z) - groundY;
      return Number.isFinite(offset) ? THREE.MathUtils.clamp(offset, -.13, .13) : 0;
    };
    const fit = (geometry: THREE.BufferGeometry) => fitBench(geometry, height);
    const sculpt = new Sculpt();
    bench(sculpt, 0, -.005, 0);
    const fallback = sculpt.finish(this.base);
    fallback.name = 'village-bench-fallback';
    fit(fallback.geometry);
    root.add(fallback);
    this.accents.push({id: 'village_bench', root, fallback, detail: -1, fit});
  }

  private requestAccent(id:VillageAccentId):Promise<THREE.Object3D|null> {
    const previous=this.requests.get(id);if(previous)return previous;
    const load=async()=>{
      try {
        const reply=await fetch(import.meta.env.BASE_URL+'models/'+id+'.glb',{signal:this.abort.signal});
        if(!reply.ok)throw new Error('model unavailable');
        const model=(await new GLTFLoader().parseAsync(await reply.arrayBuffer(),'')).scene;
        const levels=[0,1,2].map(i=>model.getObjectByName('LOD'+i));
        const resources=new Set<{dispose():void}>();
        model.traverse(o=>{if(o instanceof THREE.Mesh){resources.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])resources.add(m);o.castShadow=false;o.receiveShadow=true;}});
        const invalidBench = id === 'village_bench' && levels.some(level =>
          !(level instanceof THREE.Mesh) || !level.geometry.hasAttribute('position') ||
          !level.geometry.hasAttribute('normal') || !level.geometry.hasAttribute('color'));
        if(this.dead||levels.some(l=>!l)||invalidBench){for(const r of resources)r.dispose();return null;}
        for(const r of resources)this.disposables.add(r);
        return model;
      }catch{return null;}
    };
    const p=load();
    this.requests.set(id,p);
    return p;
  }
  private updateAccents(camera:THREE.Vector3):void {
    this.accentCamera.copy(camera);
    for(const accent of this.accents){
      const distance=accent.root.getWorldPosition(vec(0,0,0)).distanceTo(camera);
      if (accent.id === 'village_bench') {
        accent.root.visible = distance < 140;
        if (!accent.root.visible) continue;
      }
      if(!accent.loaded&&distance<100&&!this.requests.has(accent.id)){
        void this.requestAccent(accent.id).then(model=>{
          if(!model||this.dead)return;
          for(const a of this.accents)if(a.id===accent.id){
            const loaded = model.clone(true);
            const fit = a.fit;
            if (fit) loaded.traverse(node => {
              if (!(node instanceof THREE.Mesh)) return;
              node.geometry = node.geometry.clone();
              fit(node.geometry);
            });
            a.loaded = loaded;
            a.root.add(loaded);
            a.fallback.visible = false;
            const d=a.root.getWorldPosition(vec(0,0,0)).distanceTo(this.accentCamera);
            a.detail=accentLevel(a.id,d);
            for(let i=0;i<3;i++){const node=a.loaded.getObjectByName('LOD'+i);if(node)node.visible=i===a.detail;}
          }
        });
      }
      if(accent.loaded){
        const desired=accentLevel(accent.id,distance);
        if(desired!==accent.detail){
          accent.detail=desired;for(let i=0;i<3;i++){const node=accent.loaded.getObjectByName('LOD'+i);if(node)node.visible=i===desired;}
        }
      }
    }
  }
  private makePath(route:IjakLayout['routes'][number]):void {
    // Subdivide every strip to the same terrain sample used by walking.
    // Merge all segments of a route into a single mesh (with 0.48 m slats on the music trail).
    const pts=route.points;
    let traveled=0;
    const markers=new Sculpt();
    let mark=0;
    const routeLength=pts.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-pts[i].x,p.z-pts[i].z),0);
    const pos:number[]=[],col:number[]=[];
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity;
    const wood=route.surface==='wood';
    const swatch=wood?[0xb79770,0xad8968,0xcaad81]:route.surface==='stone'?[0xbcb5a3,0xc7bfae,0xc8bda5]:route.surface==='sand'?[0xd9c5a0,0xd2be96,0xe3cba5]:[0x9c8d72,0xac9b7f,0xb2a188];
    const across=Math.max(1,Math.ceil(route.width/.5));
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i]; const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      if(len<.05) continue;
      const nx=-dz/len,nz=dx/len,w=route.width/2;
      const segs=Math.max(1,Math.ceil(len/(wood?.48:1)));
      for(let j=0;j<segs;j++){
        const start=j/segs,end=(j+1)/segs;
        const edge=(p:number, side:number)=>{
          const x=a.x+dx*p+nx*w*side,z=a.z+dz*p+nz*w*side;
          const y=this.ground(x,z)+.026;
          if(x<minX)minX=x;if(x>maxX)maxX=x;
          if(y<minY)minY=y;if(y>maxY)maxY=y;
          if(z<minZ)minZ=z;if(z>maxZ)maxZ=z;
          return [x,y,z];
        };
        const tint=new THREE.Color(swatch[(i+j)%3]);
        for(let lane=0;lane<across;lane++){
          const left=2*lane/across-1,right=2*(lane+1)/across-1;
          const aa=edge(start,left),ab=edge(start,right),ba=edge(end,left),bb=edge(end,right);
          for(const p of [aa,ab,ba,ba,ab,bb]){pos.push(...p);col.push(tint.r,tint.g,tint.b);}
        }
      }
      if(route.to==='music'){
        while(mark<5){
          const target=(mark+1)*routeLength/6;
          if(target>traveled+len)break;
          const fraction=(target-traveled)/len;
          const x=a.x+dx*fraction+nx*w*.84,z=a.z+dz*fraction+nz*w*.84,y=this.ground(x,z);
          markers.sphere(.22,.075,.19,x,y+.045,z,0x8f897a,10);
          markers.sphere(.16,.047,.14,x,y+.104,z,COLORS[mark],10);
          for(let k=0;k<=mark;k++)markers.box(.016,.014,.10,x+(k-mark/2)*.027,y+.148,z,COLOR.iron,.001);
          mark++;
        }
      }
      traveled+=len;
    }
    if(pos.length){
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      geo.computeVertexNormals();
      const mesh=new THREE.Mesh(geo,this.base);mesh.receiveShadow=true;mesh.name='route-'+route.id;
      const radius=Math.hypot(maxX-minX,maxY-minY,maxZ-minZ)/2;
      this.group.add(mesh); this.chunks.push({group:mesh,near:vec((minX+maxX)/2,(minY+maxY)/2,(minZ+maxZ)/2),range:100+radius});
    }
    if(mark){const m=markers.finish(this.base);this.group.add(m);}
  }

  private makeZone(zone:IjakZone):void {
    const group=frameGroup(zone,direction(this.layout,zone));group.name='zone-'+zone.id;
    const s=new Sculpt(),height=(x:number,z:number)=>mappedGround(group,this.ground,x,z);
    switch(zone.id){
      case 'plaza': {
        const side=Math.min(3.5,zone.radius*.80);
        // Keep the center clear while seating and exhibition occupy the outer edge.
        const frameZ=-side;
        const fx=[-.80,.80];
        for (let i=0;i<2;i++){
          const x=fx[i],y=height(x,frameZ);
          if(this.features.exhibit!==false)this.makeFrame(group,s,x,y,frameZ,i);
        }
        if(this.features.villageAsks && this.features.exhibit!==false){
          const vase=new Sculpt(),z=frameZ+.18,x=-1.25,y=height(x,z);
          vase.put(new THREE.CylinderGeometry(.12,.18,.29,8),0xd8ddd5,x,y+.155,z);
          vase.put(new THREE.CylinderGeometry(.07,.09,.12,8),0x427d71,x,y+.355,z);
          for(const [dx,dy] of [[-.08,.47],[.08,.51],[0,.57]]){
            vase.box(.022,.17,.022,x+dx*.5,y+dy-.09,z,COLOR.pine);
            vase.put(new THREE.CircleGeometry(.064,6),0xdc9365,x+dx,y+dy,z+.016);
          }
          const mesh=vase.finish(this.base);mesh.name='village-change-yeonok';mesh.visible=false;group.add(mesh);this.villageDecor.yeonok=mesh;
        }
        if(this.features.villageAsks){
        const plaque=new Sculpt(),px=side+.30,pz=.50,py=height(px,pz);
        plaque.box(.09,.65,.09,px,py+.325,pz,COLOR.wood);
        plaque.box(.60,.39,.06,px,py+.68,pz,COLOR.lightWood);
        plaque.put(new THREE.CircleGeometry(.067,10),0x307958,px-.16,py+.68,pz+.035);
        // Engraved '5' from five small segments.
        const digitX=px+.10,digitY=py+.68;
        for(const [w,h,dx,dy] of [[.10,.02,0,.075],[.02,.065,-.04,.04],[.10,.02,0,0],[.02,.065,.04,-.04],[.10,.02,0,-.075]])
          plaque.box(w,h,.007,digitX+dx,digitY+dy,pz+.035,COLOR.wood);
        const plaqueMesh=plaque.finish(this.base);plaqueMesh.name='village-change-doyun';plaqueMesh.visible=false;group.add(plaqueMesh);this.villageDecor.doyun=plaqueMesh;
        if(!this.layout.zones.village){
          this.villagePicture(0,height(0,frameZ)+2.00,frameZ+.27);
          if(this.villageDecor.haneul)group.add(this.villageDecor.haneul);
        }
        }
        const lampZ=-side*.5, lampX=side*.7,lampY=height(lampX,lampZ);
        s.box(.09,1.90,.09,lampX,lampY+.95,lampZ,COLOR.wood,.015);
        const lamp=new THREE.Mesh(new RoundedBoxGeometry(.28,.32,.28,1,.05),this.warm);lamp.position.set(lampX,lampY+1.96,lampZ);group.add(lamp);
        s.box(.36,.07,.36,lampX,lampY+2.14,lampZ,COLOR.navy,.018);
        pot(s,-side,height(-side,-.7),-.7,52);
        this.addAccent(group,'ijak_bicycle',-side,height(-side,1.65),1.65);
        this.addPlazaBench(group,side,height(side,-.3),-.3);
        const signY=height(0,frameZ);
        // A modest fabric canopy over the exhibition, open on all sides.
        for(const x of [-1.56,1.56]){
          const y=height(x,frameZ-.26);
          s.box(.09,2.19+signY-y,.095,x,(y+signY+2.19)/2,frameZ-.26,COLOR.wood,.015);
        }
        for(let i=0;i<7;i++)s.box(.465,.07,1.1,(i-3)*.46,signY+2.19,frameZ+.18,i%2?0xf8dc77:COLOR.butter,.018);
        s.box(3.27,.16,.06,0,signY+2.09,frameZ+.74,COLOR.butter,.015);
        for(let i=0;i<5;i++) {
          const m=new THREE.MeshStandardMaterial({color:COLORS[i],roughness:.78,emissive:COLORS[i],emissiveIntensity:0});
          this.replyPads.push(m);this.disposables.add(m);
          const pad=new THREE.Mesh(new RoundedBoxGeometry(.22,.095,.19,1,.02),m);pad.position.set((i-2)*.245,signY+.62,frameZ+.22);group.add(pad);
          for(let k=0;k<=i;k++)s.box(.016,.012,.09,(i-2)*.245+(k-i/2)*.035,signY+.675,frameZ+.22,COLOR.iron);
        }
        this.anchors.plaza=zone;
        break;
      }
      case 'music': {
        const z=-Math.min(1.6,zone.radius*.38),y=height(0,z);
        if(this.features.music!==false)this.makeMusic(group,s,y,z);
        rocks(s,this.ground,group,49);
        bench(s,Math.min(2.4,zone.radius*.55),height(2.4,.4),.4);
        const p=group.localToWorld(vec(0,y,z));this.anchors.music={x:p.x,y:p.y,z:p.z};
        break;
      }
      case 'village':{
        for(const sign of [-1,1]){
          const edge=sign*Math.min(zone.radius*.72,3.1),y=height(edge,-1);
          for(let i=0;i<4;i++){s.box(.43,.47,.70,edge,y+.23,-1+i*.73,0x9f998e,.045);s.box(.49,.07,.72,edge,y+.49,-1+i*.73,0xbbb4a5,.015);}
          pot(s,edge,height(edge,2.3),2.3,91+sign);
          // Closed display walls and miniature roof silhouettes frame the public path.
          const bx=edge+sign*.17,bz=-1.7,by=height(bx,bz);
          s.box(.6,1.96,1.85,bx,by+.98,bz,COLOR.cream,.035);
          s.box(.92,.22,2.07,bx,by+2.02,bz,sign>0?0xc16f4a:COLOR.teal,.035);
          s.box(.64,.10,1.96,bx,by+2.20,bz,sign>0?0xb75e3e:COLOR.navy,.025);
          s.box(.033,.55,.62,bx-sign*.315,by+1.30,bz,0x5b8584,.012);
        }
        if(this.features.villageAsks){
        const wallX=Math.min(zone.radius*.72,3.1)+.17;
        const wallY=height(wallX,-1.7);
        this.villagePicture(wallX-.324,wallY+.79,-1.7,-Math.PI/2);
        if(this.villageDecor.haneul)group.add(this.villageDecor.haneul);
        }
        break;
      }
      case 'forest':{
        bench(s,Math.min(2.1,zone.radius*.5),height(2.1,-1),-1);
        this.marker(s,-Math.min(2.3,zone.radius*.5),height(-2.3,.5),.5);
        break;
      }
      case 'bridge': {
        // A scenic arched miniature beside the path, with no elevated walking face.
        const edge=-Math.min(zone.radius*.67,2.15);
        const baseY=height(0,edge);
        const archPoint=(u:number,side:number)=>vec(u,baseY+.25+.83*(1-(u/1.9)**2),edge+side*.34);
        for(const side of [-1,1]){
          for(let i=0;i<10;i++){
            const left=-1.9+i*.38,right=left+.38;
            const a=archPoint(left,side),b=archPoint(right,side);
            s.beam(a,b,.075,COLOR.red);
            s.beam(a.clone().add(vec(0,.65,0)),b.clone().add(vec(0,.65,0)),.045,COLOR.red);
            s.beam(a,a.clone().add(vec(0,.65,0)),.045,COLOR.red);
          }
          s.beam(archPoint(-1.9,side),vec(-1.9,height(-1.9,edge+side*.34),edge+side*.34),.075,COLOR.wood);
          s.beam(archPoint(1.9,side),vec(1.9,height(1.9,edge+side*.34),edge+side*.34),.075,COLOR.wood);
        }
        // Slender red outline remains a visual cue, not a platform crossing.
        this.marker(s,Math.min(1.4,zone.radius*.5),height(Math.min(1.4,zone.radius*.5),.8),.8);break;
      }
      case 'lookout': {
        const z=-Math.min(2,zone.radius*.55),y=height(0,z);
        for(const x of [-1.35,1.35])for(const t of [-.85,.85])s.box(.13,2.08,.13,x,y+1.04,z+t,COLOR.wood,.02);
        s.box(2.97,.19,2.12,0,y+2.10,z,COLOR.teal,.04);
        s.box(2.7,.085,1.92,0,y+2.23,z,COLOR.navy,.03);
        s.put(new THREE.CylinderGeometry(.06,.08,.24,8),COLOR.navy,0,y+2.38,z);
        bench(s,0,y,z);break;
      }
      case 'smallBeach':
      case 'largeBeach':{
        const z=-Math.min(zone.radius*.55,2.15),y=height(0,z);
        for(const x of [-1.17,1.17])s.box(.095,1.95,.095,x,y+.98,z,COLOR.lightWood,.018);
        s.box(2.68,.09,1.52,0,y+1.98,z,COLOR.butter,.02);
        bench(s,0,y,z);
        this.marker(s,Math.min(2,zone.radius*.5),height(2,0),0);break;
      }
    }
    group.add(s.finish(this.base));this.addChunk(group,zone.id==='music'?125:170);
  }

  private marker(s:Sculpt,x:number,y:number,z:number):void {
    s.box(.095,1.1,.095,x,y+.55,z,COLOR.wood,.014);
    s.box(.62,.43,.10,x,y+1.04,z,COLOR.cream,.04);
    s.box(.47,.11,.025,x,y+1.11,z+.061,COLOR.butter,.01);
    s.box(.28,.17,.024,x,y+.97,z+.061,COLOR.teal,.01);
  }
  private makeFrame(group:THREE.Group,s:Sculpt,x:number,y:number,z:number,index:number){
    s.box(.085,1.50,.085,x-.55,y+.75,z,COLOR.wood,.014);
    s.box(.085,1.50,.085,x+.55,y+.75,z,COLOR.wood,.014);
    s.box(1.31,1.04,.14,x,y+1.30,z,COLOR.wood,.032);
    s.box(1.20,.93,.04,x,y+1.30,z+.07,COLOR.lightWood,.01);
    const tide=index===0?'high':'low',fallback=this.getSketch(tide);
    const mat=new THREE.MeshStandardMaterial({map:fallback,roughness:.93,emissive:0xffdcad,emissiveIntensity:.03});
    const frame=new THREE.Mesh(new THREE.PlaneGeometry(1.09,.82),mat);frame.position.set(x,y+1.30,z+.109);frame.name='exhibit-'+index;
    group.add(frame);this.exhibit.push({material:mat,fallback,photo:null,source:null,token:0,tide});
    this.disposables.add(mat);
    s.box(.12,.065,.07,x,y+1.89,z+.12,COLOR.lightWood,.01);
  }
  private makeMusic(group:THREE.Group,s:Sculpt,y:number,z:number){
    this.addAccent(group,'ijak_instrument',0,y,z);
    for(let i=0;i<5;i++){
      const x=(i-2)*.33,length=.64*(1-i*.07);
      const mat=new THREE.MeshStandardMaterial({color:COLORS[i],roughness:.74,emissive:COLORS[i],emissiveIntensity:0});
      const bar=new THREE.Mesh(new RoundedBoxGeometry(.286,.09,length,1,.028),mat);bar.position.set(x,y+.89,z);bar.name='xylophone-'+(i+1);
      group.add(bar);this.highlights.push(mat);this.disposables.add(mat);
      for(let k=0;k<=i;k++)s.box(.018,.009,.10,x+(k-i/2)*.038,y+.942,z,COLOR.iron,.002);
    }
  }

  anchor(id:'plaza'|'music'):IjakPoint|undefined { return this.anchors[id]; }

  /** A note is 1..5, null clears both sets. */
  setNote(note:number|null):void {
    this.highlights.forEach((m,i)=>m.emissiveIntensity=note===i+1?.9:0);
    this.replyPads.forEach((m,i)=>m.emissiveIntensity=note===i+1?1:0);
  }
  setGreeting(active:boolean):void {this.greeting=active;this.greetingAccordion.visible=active;}
  setTideResidents(placed: Placements | null): void { this.tideResidents = placed; }
  private getSketch(tide:'high'|'low'):THREE.Texture {
    const previous=this.sketches[tide];if(previous)return previous;
    const tex=sketch(tide);this.sketches[tide]=tex;this.disposables.add(tex);return tex;
  }
  setExhibit(sources:readonly (string|null)[], tides:readonly ('high'|'low')[]=[]):void {
    if(this.dead) return;
    this.exhibit.forEach((slot,i)=>{
      const source=sources[i]??null,tide=tides[i]??(i===0?'high':'low');
      if(source===slot.source && tide===slot.tide)return;
      slot.source=source;slot.tide=tide;slot.fallback=this.getSketch(tide);const token=++slot.token;
      slot.photo?.dispose();slot.photo=null;slot.material.map=slot.fallback;slot.material.needsUpdate=true;
      if(!source)return;
      // The journal owns the source URL. This renderer owns only its bounded texture.
      const image=new Image();
      image.onload=()=>{
        if(this.dead||slot.token!==token)return;
        const max=512,scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));const c=document.createElement('canvas');
        c.width=Math.max(1,Math.round(image.naturalWidth*scale));c.height=Math.max(1,Math.round(image.naturalHeight*scale));const ctx=c.getContext('2d');
        if(!ctx)return;ctx.drawImage(image,0,0,c.width,c.height);
        const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
        slot.photo=tex;slot.material.map=tex;slot.material.needsUpdate=true;
      };
      image.src=source;
    });
  }
  update(camera:THREE.Vector3,dt:number,hour:number,calm:boolean,light=1):void {
    if(this.dead)return;
    this.elapsed+=Math.max(0,Math.min(.1,dt));
    this.updateAccents(camera);
    for(const chunk of this.chunks){const visible=chunk.group.visible;const d=chunk.near.distanceToSquared(camera);const radius=chunk.range*(visible?1.12:1);chunk.group.visible=d<=radius*radius;}
    const dawn = this.tideResidents && hour >= 4 && hour < 7;
    this.warm.emissiveIntensity=this.features.ambience===false?.03:Math.max(.03,(1-light)*.42)+(dawn?.42:0);
    for(const slot of this.exhibit)slot.material.emissiveIntensity=Math.max(.03,(1-light)*.25);
    const previousResidents=this.currentResidents;
    this.currentResidents={};
    this.placedResidents={};
    for(const model of this.residents){
      let p=this.tideResidents ? this.tideResidents[model.look.id]
        : residentPose(this.layout,model.look.id,hour,this.elapsed,calm,this.ground,this.greeting);
      if(!p){model.root.visible=false;continue;}
      const held=previousResidents[model.look.id];
      if(p.visible&&model.look.id===this.talkingResident&&held)p=held;
      this.placedResidents[model.look.id]={...p};
      const dist=Math.hypot(camera.x-p.x,camera.z-p.z);
      model.root.visible=p.visible&&dist<45;if(!model.root.visible)continue;
      const activity = this.greeting && model.look.id === 'yeonok' ? 'greet' : p.activity;
      this.currentResidents[model.look.id]={...p,activity,visible:true};
      const k=calm?0:Math.sin(this.elapsed*(activity==='walk'?5:2.2));
      model.root.position.set(p.x,p.y,p.z);
      model.root.rotation.set(activity==='rope'?.16+.03*k:0,p.yaw,0,'YXZ');
      model.root.scale.y=model.look.size*(activity==='crouch'?.73:1);
      model.binoculars?.(activity==='binoculars');
      for(let i=0;i<model.arms.length;i++){
        const sign=i?1:-1;
        let x=0, z=sign*.18;
        switch(activity){
          case 'greet': x=-.88+.085*k; break;
          case 'work': x=-.43+.16*k; break;
          case 'walk': x=-sign*.35*k; break;
          case 'rope': x=-1.05+sign*.25*k; z=-sign*.31; break;
          case 'binoculars': x=-2.43; z=-sign*.20; break;
          case 'point': if(i) { x=-1.77+.045*k; z=.10; } break;
        }
        model.arms[i].rotation.set(x,0,z);
      }
      for(let i=0;i<model.legs.length;i++)model.legs[i].rotation.x=activity==='walk'?k*(i?.24:-.24):0;
      if(model.tail)model.tail.rotation.set(activity==='crouch'?-1:0,activity==='crouch'?.55:.22*k,0);
    }
    if(this.greetingAccordion.visible)this.greetingAccordion.scale.x=calm?1:1+.13*Math.sin(this.elapsed*3);
  }

  dispose():void {
    if(this.dead)return;this.dead=true;this.abort.abort();this.group.removeFromParent();
    for(const slot of this.exhibit){slot.token++;slot.photo?.dispose();}
    const owned=new Set<THREE.BufferGeometry>();
    this.group.traverse(o=>{if(o instanceof THREE.Mesh)owned.add(o.geometry);});
    for(const geo of owned)if(!this.disposables.has(geo))geo.dispose();
    for(const d of this.disposables)d.dispose();
    this.group.clear();
  }
}
