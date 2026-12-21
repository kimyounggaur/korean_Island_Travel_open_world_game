import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeightAt } from '../world/pier-plan';
import { deokjeokBlocked, type DeokjeokBuilding, type DeokjeokLayout, type DeokjeokZoneId } from '../deokjeok/layout';
import { RESIDENTS, residentCanFollow, residentSchedule, residentSpot, type Resident, type ResidentTask } from '../deokjeok/residents';

const palette={wood:0xb67e4d,oak:0xe5c493,iron:0x234856,cream:0xfff0d0,red:0xcc653a,glass:0x84a9a8,green:0x7d8978,roof:0x416469,sand:0xc1b59b};
const V=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.75,metalness:0});
type Season='base'|'spring'|'summer'|'autumn'|'winter';
/** One mesh per building or prop cluster. Dynamic people and flags stay independent. */
class Batch{
 private geometries:THREE.BufferGeometry[]=[];
 put(g:THREE.BufferGeometry,color:number,x:number,y:number,z:number,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1){
  g.scale(sx,sy,sz).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
  const geo=g.index?g.toNonIndexed():g;if(geo!==g)g.dispose();
  const c=new THREE.Color(color),n=geo.getAttribute('position').count,cols=new Float32Array(n*3);
  for(let i=0;i<n;i++){cols[i*3]=c.r;cols[i*3+1]=c.g;cols[i*3+2]=c.b;}
  for(const k of Object.keys(geo.attributes))if(k!=='position'&&k!=='normal')geo.deleteAttribute(k);
  geo.setAttribute('color',new THREE.BufferAttribute(cols,3));this.geometries.push(geo);
 }
 box(w:number,h:number,d:number,x:number,y:number,z:number,c:number,rx=0,ry=0,rz=0){this.put(new THREE.BoxGeometry(w,h,d),c,x,y,z,rx,ry,rz);}
 ball(w:number,h:number,d:number,x:number,y:number,z:number,c:number,n=10){
  this.put(new THREE.SphereGeometry(1,n,6),c,x,y,z,0,0,0,w,h,d);
 }
 tube(radius:number,len:number,x:number,y:number,z:number,c:number,radiusBottom=radius,rx=0,ry=0,rz=0){
  this.put(new THREE.CylinderGeometry(radius,radiusBottom,len,10),c,x,y,z,rx,ry,rz);
 }
 beam(a:THREE.Vector3,b:THREE.Vector3,r:number,c:number){
  const v=b.clone().sub(a);if(v.length()<1e-5)return;
  const g=new THREE.CylinderGeometry(r,r,v.length(),8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,1,0),v.normalize()));
  const p=a.clone().add(b).multiplyScalar(.5);this.put(g,c,p.x,p.y,p.z);
 }
 ring(r:number,t:number,x:number,y:number,z:number,c:number,rx=0,ry=0,rz=0){
  this.put(new THREE.TorusGeometry(r,t,6,20),c,x,y,z,rx,ry,rz);
 }
 finish():THREE.Mesh{
  const result=mergeGeometries(this.geometries,false)??new THREE.BufferGeometry();
  this.geometries.forEach(g=>g.dispose());this.geometries=[];
  const m=new THREE.Mesh(result,mat);m.receiveShadow=true;return m;
 }
}
function bench(b:Batch,x:number,y:number,z:number,color=palette.wood){
 for(const dx of [-.55,.55]){b.box(.1,.45,.45,x+dx,y+.23,z,palette.iron);b.box(.1,.67,.08,x+dx,y+.7,z+.19,palette.iron);}
 for(let i=0;i<4;i++)b.box(1.51,.09,.10,x,y+.46,z+(i-1.5)*.11,color);
 b.box(1.51,.18,.08,x,y+.78,z+.19,color);
}
function windowFrame(b:Batch,w:number,h:number,x:number,y:number,z:number){
 b.box(w+.12,h+.12,.055,x,y,z-.04,palette.wood);
 b.box(w,h,.045,x,y,z-.079,palette.iron);
 b.box(w*.92,h*.88,.038,x,y,z-.103,palette.glass);
 b.box(.045,h,.02,x,y,z-.13,palette.cream);
 b.box(w,.04,.02,x,y,z-.13,palette.cream);
}
function roof(b:Batch,w:number,d:number,height:number,col:number,arch=false){
 if(arch){
  const k=10;
  for(let i=0;i<k;i++){
   const a=-Math.PI/2+i*Math.PI/k,beta=-Math.PI/2+(i+1)*Math.PI/k;
   const z1=d/2*Math.sin(a),z2=d/2*Math.sin(beta),y1=height+Math.cos(a)*.9,y2=height+Math.cos(beta)*.9;
   b.box(w+.23,.1,Math.hypot(z2-z1,y2-y1)+.025,0,(y1+y2)/2,(z1+z2)/2,col,-Math.atan2(y2-y1,z2-z1));
  }
 }else{
  const pitch=.23;
  for(const side of [-1,1]){
   b.box(w+.25,.16,(d+.2)/2/Math.cos(pitch),0,height+.23,side*(d+.2)/4,col,side*pitch);
   for(let x=-w/2+.3;x<w/2;x+=.52)b.box(.06,.07,(d+.2)/2/Math.cos(pitch),x,height+.34,side*(d+.2)/4,palette.iron,side*pitch);
  }
 }
}
function building(spec:DeokjeokBuilding):THREE.Group{
 const g=new THREE.Group();g.position.set(spec.x,spec.y,spec.z);g.rotation.y=spec.yaw;g.scale.z=spec.zone.z>spec.z?-1:1;g.name='deokjeok-'+spec.id;
 const b=new Batch();const w=spec.width-.4,d=spec.depth-(spec.id==='W'?1.6:.4),h=spec.id==='W'?2.22:spec.id==='D'?3.15:2.66;
 // Low footings go below the sampled base and avoid floating on small changes in height.
 b.box(w+.18,1.2,d+.18,0,-.60,0,0xa89e85);
 b.box(w,h,d,0,h/2,0,palette.wood);
 for(let x=-w/2+.18;x<w/2;x+=.27)b.box(.012,h-.16,.01,x,h/2,-d/2-.012,0x966941);
 for(const x of [-w/2+.12,w/2-.12])for(const z of [-d/2+.08,d/2-.08])b.box(.20,h,.20,x,h/2,z,0x8d633f);
 b.box(w+.04,.13,d+.04,0,.10,0,palette.cream);
 roof(b,w,d,h,spec.id==='C'?palette.green:spec.id==='W'?0x72948e:palette.roof,spec.id==='C');
 if(spec.id==='W'){
  // Two unprinted cloths, a low worktable and three recognizable carved stamps.
  b.box(w*.80,.12,.75,0,.92,-d/2-.28,palette.oak);
  for(const x of [-w*.32,w*.32])b.box(.10,.88,.10,x,.44,-d/2-.28,palette.iron);
  for(const x of [-.56,.56])b.box(.83,.023,.40,x,1,-d/2-.32,palette.cream);
  for(let i=0;i<3;i++){
   const x=-1+i*.49;b.box(.25,.07,.22,x,1.025,-d/2-.67,palette.wood);b.tube(.065,.17,x,1.13,-d/2-.67,palette.iron);
  }
  windowFrame(b,w*.8,.64,0,1.62,-d/2);
 }else if(spec.id==='D'){
  b.box(w*.52,h*.67,.065,0,h*.335,-d/2-.04,palette.iron);
  for(let i=0;i<7;i++)b.box(.018,h*.60,.026,-w*.22+i*w*.075,h*.33,-d/2-.08,palette.wood);
  windowFrame(b,.9,.85,-w*.35,1.92,-d/2);windowFrame(b,.9,.85,w*.35,1.92,-d/2);
  b.box(2.42,.56,.07,0,h-.43,-d/2-.10,palette.iron);
  // Western mast with fixed crossbar. Its free end remains outside the projected roof.
  b.tube(.055,5.5,-w/2-.12,2.75,0,palette.wood);
  b.beam(V(-w/2-.12,5.45,-1.91),V(-w/2-.12,5.45,1.91),.04,palette.iron);
  for(let i=0;i<3;i++)b.ring(.16-i*.03,.026,-w/2-.18,1.62,-.75,palette.oak,0,Math.PI/2);
 }else if(spec.id==='G'){
  windowFrame(b,w*.78,1.2,0,1.51,-d/2);
  for(let i=0;i<3;i++)b.box(w*.76,.035,.10,0,.98+i*.38,-d/2-.15,palette.oak);
  b.box(1.50,.49,.07,0,h-.36,-d/2-.12,palette.iron);
  // Open shop window signs: a compact wooden boat, mini lighthouse and bottle.
  b.ball(.42,.095,.06,0,h-.37,-d/2-.17,palette.oak);
  b.box(.035,.21,.06,0,h-.25,-d/2-.18,palette.cream);
  b.tube(.069,.21,-.7,1.14,-d/2-.19,0xe5c493,.11);b.tube(.10,.055,-.7,1.27,-d/2-.19,palette.red);
  b.ball(.085,.14,.06,.75,1.12,-d/2-.21,0x73a39c);b.tube(.045,.10,.75,1.28,-d/2-.21,palette.glass);
 }else{
  windowFrame(b,w*.69,1.3,0,1.63,-d/2);
  // Doors and interior counter imply a cozy cafe without a walk-in collision mismatch.
  b.box(.95,1.95,.06,w*.37,.98,-d/2-.035,palette.iron);
  b.box(.78,1.74,.035,w*.37,1.02,-d/2-.072,palette.cream);
  b.box(w*.72,.07,.075,-.15,1.05,-d/2-.14,palette.oak);
  for(let i=0;i<7;i++)b.box(w*.78/7,.12,.18,-w*.39+(i+.5)*w*.78/7,h-.38,-d/2-.1,i%2?0xd3d5be:palette.green);
 }
 // All facade details remain within the checked footprint pad, except the west mast
 // (high flag and thin post outside the building's decorative wall but not the route).
 g.add(b.finish());return g;
}
function pathMesh(route:DeokjeokLayout['routes'][number],ground:HeightAt):THREE.Mesh{
 const pos:number[]=[],col:number[]=[];
 const c=new THREE.Color(route.from==='F'||route.to==='F'||route.to==='K'?0xb5aa82:palette.sand);
 for(let i=1;i<route.points.length;i++){
  const a=route.points[i-1],b=route.points[i],d=Math.hypot(b.x-a.x,b.z-a.z),n=Math.max(1,Math.ceil(d/.5));
  const side=V((b.z-a.z)/d,0,(a.x-b.x)/d);
  const row=(k:number,l:number)=>{
   const x=a.x+(b.x-a.x)*k/n+side.x*route.width*(l-.5),z=a.z+(b.z-a.z)*k/n+side.z*route.width*(l-.5);
   return [x,ground(x,z)+.023,z];
  };
  // Multiple width rows keep the stones conforming to sloped terrain.
  for(let k=0;k<n;k++)for(let j=0;j<4;j++){
   const a0=row(k,j/4),a1=row(k,(j+1)/4),b0=row(k+1,j/4),b1=row(k+1,(j+1)/4);
   pos.push(...a0,...b0,...a1,...a1,...b0,...b1);
   for(let q=0;q<6;q++)col.push(c.r,c.g,c.b);
  }
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.computeVertexNormals();
 const mm=new THREE.Mesh(geo,mat);mm.material.side=THREE.DoubleSide;mm.receiveShadow=true;return mm;
}
function decorateZone(id:DeokjeokZoneId,x:number,z:number,ground:HeightAt):THREE.Object3D {
 const g=new THREE.Group();g.position.set(x,0,z);
 const s=new Batch();let gy=(a:number,b:number)=>ground(x+a,z+b);
 if(id==='I'){
  // Orange return sign on the already-checked dry land side, next to the entrance.
  const y=gy(3.7,0);
  s.tube(.035,1.10,3.7,y+.55,0,palette.iron);
  s.ring(.29,.064,3.7,y+1.1,0,palette.red,0,Math.PI/2);
  for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5])s.box(.075,.11,.12,3.7,y+1.1+Math.cos(a)*.29,Math.sin(a)*.29,palette.cream,a);
 }else if(id==='F'){
  for(let i=0;i<3;i++){
   const a=1.9+i*.25,b=-.4+i*.41,y=gy(a,b);
   s.beam(V(a,y,b),V(a-.12,y+1.2,b),.13,0x886649);
   s.beam(V(a-.12,y+1.2,b),V(a+.35,y+2.0,b-.18),.085,0x886649);
   for(let j=0;j<3;j++)s.ball(.57,.23,.41,a-.37+j*.37,y+1.84+j*.17,b-.18+j*.14,j%2?0x4a7957:0x355945);
  }
  bench(s,1.95,gy(1.95,-1.65),-1.65,palette.oak);
 }else if(id==='K'){
  for(let i=0;i<15;i++){
   const a=1.25+(i%5)*.15,b=.75+Math.floor(i/5)*.22,y=gy(a,b);
   const k=.09+(i%4)*.034;s.ball(k,k*.53,k*.82,a,y+k*.25,b,[0x969a91,0xb3b6aa,0x827c75][i%3]);
  }
  for(let i=0;i<8;i++){
   const a=-1.6-(i%4)*.12,b=.86+Math.floor(i/4)*.2,y=gy(a,b),h=.38+(i%3)*.11;
   s.beam(V(a,y,b),V(a+.27,y+h,b+.03),.021,0x79905e);s.ball(.047,.09,.04,a+.27,y+h,b+.03,0x967043);
  }
 }
 g.add(s.finish());return g;
}
interface ModelPerson {resident:Resident;root:THREE.Group;head:THREE.Group;armL:THREE.Group;armR:THREE.Group;feet:THREE.Group[];tail?:THREE.Group;task:ResidentTask;pos:THREE.Vector2;yaw:number;phase:number}
function submesh(s:Batch,g:THREE.Group){const m=s.finish();g.add(m);return m;}
function residentModel(r:Resident,p:THREE.Vector3):ModelPerson{
 const root=new THREE.Group(),head=new THREE.Group(),armL=new THREE.Group(),armR=new THREE.Group(),feet:THREE.Group[]=[],s=new Batch();
 root.position.copy(p);root.name='deokjeok-resident-'+r.id;
 if(!r.animal){
  const skin= r.id==='naru'?0xc79672:0xe5b99b;
  s.ball(.25,.29,.17,0,1.10,0,r.outfit);
  s.box(.40,.24,.31,0,.79,0,r.outfit);
  s.box(.36,.50,.05,0,.98,.16,r.accent);
  s.box(.39,.055,.06,0,1.21,.18,palette.iron);
  s.box(.17,.14,.025,0,.95,.197,palette.wood);
  s.tube(.068,.13,0,1.40,0,skin);
  submesh(s,root);
  head.position.y=1.58;const h=new Batch();h.ball(.196,.22,.175,0,0,0,skin);
  h.ball(.202,.135,.18,0,.10,-.025,r.id==='eunha'?r.accent:0x443b35);
  for(const x of [-.073,.073])h.ball(.022,.030,.014,x,.025,.165,0x342e2c,8);
  h.ball(.035,.029,.025,0,-.026,.173,skin);
  h.box(.075,.012,.02,0,-.099,.153,0x8f6357);
  if(r.id==='doyun'){h.ball(.235,.067,.205,0,.165,0,palette.iron);h.box(.22,.035,.13,0,.14,.16,r.accent);}
  if(r.id==='naru'){h.box(.02,.18,.031,.183,.017,.02,0xd9b566);}
  submesh(h,head);root.add(head);
  for(const [arm,x] of [[armL,-.24],[armR,.24]] as const){
   arm.position.set(x,1.27,.0);const q=new Batch();q.ball(.080,.21,.078,0,-.15,0,r.outfit);q.ball(.068,.074,.062,0,-.35,0,skin);submesh(q,arm);root.add(arm);
  }
  for(const x of [-.115,.115]){
   const foot=new THREE.Group();foot.position.set(x,.74,0);const q=new Batch();q.ball(.089,.29,.092,0,-.25,0,0x414c4c);q.ball(.105,.075,.17,0,-.67,.05,0x453a32);submesh(q,foot);root.add(foot);feet.push(foot);
  }
 }else{
  const cat=r.id==='danchu',sz=cat?.84:1;
  s.ball(.19*sz,.19*sz,.31*sz,0,.36*sz,-.06*sz,r.outfit);s.ball(.13*sz,.16*sz,.17*sz,0,.37*sz,.14*sz,r.accent);
  submesh(s,root);head.position.set(0,.51*sz,.24*sz);const h=new Batch();
  h.ball(.18*sz,.15*sz,.17*sz,0,0,0,r.outfit);
  h.ball(.12*sz,.07*sz,.10*sz,0,-.045*sz,.13*sz,r.accent);
  for(const x of [-.08,.08])h.ball(.021,.024,.017,x*sz,.035*sz,.145*sz,0x372d26,8);
  h.ball(.035,.022,.026,0,-.026*sz,.211*sz,0x342c28,8);
  for(const x of [-.12,.12]){
   if(cat)h.put(new THREE.ConeGeometry(.075,.19,3),r.outfit,x*sz,.14*sz,0,0,0,x<0?.21:-.21);
   else h.ball(.055,.14,.09,x*sz,.018*sz,-.045*sz,0x785036);
  }
  submesh(h,head);root.add(head);
  for(const x of [-.13,.13])for(const z of [-.22,.14]){
   const foot=new THREE.Group();foot.position.set(x*sz,.28*sz,z*sz);const q=new Batch();
   q.ball(.055*sz,.105*sz,.06*sz,0,-.09*sz,0,r.outfit);q.ball(.068*sz,.058*sz,.077*sz,0,-.22*sz,.03*sz,r.accent);submesh(q,foot);root.add(foot);feet.push(foot);
  }
  const tail=new THREE.Group();tail.position.set(0,.40*sz,-.29*sz);const q=new Batch();
  q.beam(V(0,0,0),V(0,.13*sz,-.24*sz),.049*sz,r.outfit);q.beam(V(0,.13*sz,-.24*sz),V(0,.28*sz,-.29*sz),.042*sz,r.outfit);q.ball(.043,.043,.043,0,.28*sz,-.29*sz,r.outfit);submesh(q,tail);root.add(tail);
  return {resident:r,root,head,armL,armR,feet,tail,task:'rest',pos:new THREE.Vector2(p.x,p.z),yaw:0,phase:0};
 }
 return {resident:r,root,head,armL,armR,feet,task:'rest',pos:new THREE.Vector2(p.x,p.z),yaw:0,phase:0};
}
export interface DeokjeokSceneFrame {hour:number;delta:number;playerX:number;playerZ:number;walking:boolean;reducedMotion:boolean;season?:Season;flag?:THREE.Texture|null;raised?:boolean;greeting?:boolean;dogFollowing?:boolean;interaction?:boolean}
export class DeokjeokScene{
 readonly group=new THREE.Group();
 private residents:ModelPerson[]=[];
 private flag:THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>|null=null;
 private center:THREE.Vector3|null=null;
 private raised=false;
 private occluders:THREE.Box3[]=[];
 private seasonGroup=new THREE.Group();
 private season:Season='base';
 private lights:THREE.Mesh[]=[];
 private lightMat=new THREE.MeshBasicMaterial({color:0xffe0a8});
 private elapsed=0;
 constructor(readonly layout:DeokjeokLayout,private readonly ground:HeightAt){
  this.group.name='deokjeok-fictional-village';
  for(const r of layout.routes)this.group.add(pathMesh(r,ground));
  for(const b of layout.buildings){
   const g=building(b);this.group.add(g);
   // Conservative opaque structures only, excluding the thin hoist pole.
   this.occluders.push(new THREE.Box3(V(b.x-b.width/2,b.y-1.2,b.z-b.depth/2),V(b.x+b.width/2,b.y+(b.id==='W'?2.8:b.id==='G'?3.15:3.8),b.z+b.depth/2)));
   const l=new THREE.Mesh(new THREE.SphereGeometry(.08,10,8),this.lightMat);
   l.position.set(b.x,b.y+2.13,b.z+(b.zone.z>b.z?1:-1)*(b.depth/2+.09));
   this.group.add(l);this.lights.push(l);
   if(b.id==='D'){
    this.center=V(b.x-(b.width-.4)/2-.14,b.y+4.60,b.z);
    this.flag=new THREE.Mesh(new THREE.PlaneGeometry(3.36,1.60,16,6),new THREE.MeshStandardMaterial({color:0xffffff,transparent:true,alphaTest:.25,side:THREE.DoubleSide,roughness:.85,metalness:0}));
    this.flag.rotation.y=Math.PI/2;this.flag.position.copy(this.center);this.flag.visible=false;this.flag.name='deokjeok-paired-flag';
    this.group.add(this.flag);
   }
  }
  for(const zone of Object.values(layout.zones))if(zone&&['I','F','K'].includes(zone.id))this.group.add(decorateZone(zone.id,zone.x,zone.z,ground));
  for(const r of RESIDENTS){
   const target=residentSpot(layout,r.id,residentSchedule(r.id,12));if(!target)continue;
   const person=residentModel(r,V(target.x,ground(target.x,target.z),target.z));
   person.phase=this.residents.length*1.2;this.residents.push(person);this.group.add(person.root);
  }
  this.group.add(this.seasonGroup);
 }
 /** Frustum and static-building/terrain sight line of the future hoisted flag. */
 flagVisible(camera:THREE.Camera,terrainSurface:HeightAt=this.ground):boolean{
  if(!this.center)return false;
  camera.updateMatrixWorld();this.group.updateMatrixWorld(true);
  const eye=camera.getWorldPosition(new THREE.Vector3()),ray=new THREE.Ray(),hit=new THREE.Vector3();
  let visible=0;
  for(const offset of [0,-1.45,1.45]){
   const point=this.center.clone().add(V(0,.1,offset)),ndc=point.clone().project(camera);
   if(ndc.z < -1 || ndc.z>1||Math.abs(ndc.x)>1||Math.abs(ndc.y)>1)continue;
   const dir=point.clone().sub(eye),len=dir.length();if(len<1)continue;
   ray.set(eye,dir.normalize());
   if(this.occluders.some(box=>ray.intersectBox(box,hit)!==null&&hit.distanceTo(eye)<len-.1))continue;
   let blocked=false;const n=Math.max(2,Math.ceil(len/2));
   for(let i=1;i<n;i++){
    const p=eye.clone().lerp(point,i/n);if(terrainSurface(p.x,p.z)>p.y-.03){blocked=true;break;}
   }
   if(!blocked)visible++;
  }
  return visible>=2;
 }
 /** Resident prompts are tied to the model's actual location and an unobstructed short line. */
 nearbyResident(x:number,z:number,maxDistance=2.2):Resident|null{
  let result:Resident|null=null,min=maxDistance;
  for(const p of this.residents){
   if(!p.root.visible)continue;const d=Math.hypot(p.pos.x-x,p.pos.y-z);
   if(d>min)continue;
   let clear=true;const n=Math.max(1,Math.ceil(d/.25));
   for(let i=1;i<=n;i++)if(deokjeokBlocked(this.layout,x+(p.pos.x-x)*i/n,z+(p.pos.y-z)*i/n,0)){clear=false;break;}
   if(clear){result=p.resident;min=d;}
  }
  return result;
 }
 private setSeason(season:Season){
  this.seasonGroup.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});this.seasonGroup.clear();
  this.season=season;
  if(season==='base')return;
  const c=this.layout.buildings.find(b=>b.id==='C');if(!c)return;
  const q=new Batch(),x=c.x,z=c.z+(c.zone.z>c.z?1:-1)*c.depth,y=c.y+2.1,d=c.depth/2;
  for(let i=0;i<6;i++){
   const a=x-c.width*.35+i*c.width*.14;
   if(season==='spring'){
    q.ball(.09,.09,.05,a,y,z-d-.08,0xd7a1b4);
    for(let j=0;j<5;j++)q.ball(.065,.065,.045,a+.13*Math.cos(j*2*Math.PI/5),y+.13*Math.sin(j*2*Math.PI/5),z-d-.08,0xffe5d1);
   }else if(season==='summer'){
    q.box(.27,.21,.04,a,y,z-d-.07,i%2?0x398985:0xb94e43,0,0,i%2?.15:-.15);
   }else if(season==='autumn'){
    q.box(.29,.24,.045,a,y,z-d-.07,i%2?0xb67e4d:0xc79558);
    q.box(.22,.17,.055,a,y,z-d-.085,0xf0dabc);
   }else{
    q.ball(.079,.079,.079,a,y,z-d-.08,0xffe0a8);
    for(let j=0;j<5;j++)q.beam(V(a,y,z-d-.09),V(a+.19*Math.sin(j*2*Math.PI/5),y+.19*Math.cos(j*2*Math.PI/5),z-d-.09),.024,0xfff0d0);
   }
  }
  this.seasonGroup.add(q.finish());
 }
 update(frame:DeokjeokSceneFrame){
  const dt=Math.max(0,Math.min(.08,frame.delta||0));this.elapsed+=dt;
  const season=frame.season??'base';if(season!==this.season)this.setSeason(season);
  const night=frame.hour>=18||frame.hour<6;for(const l of this.lights)l.visible=night;
  if(this.flag&&this.center){
   const tex=frame.flag??null;
   if(this.flag.material.map!==tex){this.flag.material.map=tex;this.flag.material.needsUpdate=true;}
   this.flag.visible=!!(tex&&frame.raised);
   if(!this.raised&&this.flag.visible&&!frame.reducedMotion)this.flag.position.y=this.center.y-1.1;
   this.raised=this.flag.visible;
   this.flag.position.y=frame.reducedMotion?this.center.y:Math.min(this.center.y,this.flag.position.y+dt*.75);
   const vertex=this.flag.geometry.getAttribute('position');
   for(let i=0;i<vertex.count;i++){
    const x=vertex.getX(i),a=(x+1.68)/3.36;
    vertex.setZ(i,frame.reducedMotion?0:Math.sin(x*2.5-this.elapsed*2.2)*.085*a);
   }
   vertex.needsUpdate=true;this.flag.geometry.computeVertexNormals();
  }
  for(const p of this.residents){
   const schedule=residentSchedule(p.resident.id,frame.hour);
   let target=residentSpot(this.layout,p.resident.id,schedule);
   if(p.resident.id==='bori'&&frame.dogFollowing&&frame.walking&&target){
    const dx=p.pos.x-frame.playerX,dz=p.pos.y-frame.playerZ,d=Math.hypot(dx,dz);
    if(d>1.6){
     const q={x:frame.playerX+dx/d*1.6-dz/d*.6,z:frame.playerZ+dz/d*1.6+dx/d*.6};
     if(residentCanFollow(this.layout,p.pos.x,p.pos.y,q.x,q.z))target=q;
    }else target={x:p.pos.x,z:p.pos.y};
   }
   let moving=false;
   if(target&&!frame.interaction){
    const dx=target.x-p.pos.x,dz=target.z-p.pos.y,d=Math.hypot(dx,dz);
    if(d>.025){
     const speed=Math.min(d,(p.resident.animal?.9:.6)*dt),nx=p.pos.x+dx/d*speed,nz=p.pos.y+dz/d*speed;
     if(residentCanFollow(this.layout,p.pos.x,p.pos.y,nx,nz)){p.pos.set(nx,nz);p.yaw=Math.atan2(dx,dz);moving=true;}
    }
    p.task=schedule.task;
   }
   const near=Math.hypot(frame.playerX-p.pos.x,frame.playerZ-p.pos.y);
   const viewerYaw=Math.atan2(frame.playerX-p.pos.x,frame.playerZ-p.pos.y);
   if(!moving&&frame.walking&&near<5){
    let dy=Math.atan2(Math.sin(viewerYaw-p.yaw),Math.cos(viewerYaw-p.yaw));
    if(Math.abs(dy)>.61){p.yaw+=Math.sign(dy)*Math.min(Math.abs(dy)-.61,dt*4);dy=Math.atan2(Math.sin(viewerYaw-p.yaw),Math.cos(viewerYaw-p.yaw));}
    p.head.rotation.y=THREE.MathUtils.lerp(p.head.rotation.y,THREE.MathUtils.clamp(dy,-.61,.61),Math.min(1,dt*4));
   }else p.head.rotation.y*=Math.max(0,1-dt*4);
   p.root.position.set(p.pos.x,this.ground(p.pos.x,p.pos.y),p.pos.y);p.root.rotation.y=p.yaw;
   const cycle=this.elapsed*(moving?8:2)+p.phase,amp=frame.reducedMotion?0:1;
   for(let i=0;i<p.feet.length;i++)p.feet[i].rotation.x=moving?Math.sin(cycle+i*Math.PI)*.4*amp:0;
   if(!p.resident.animal){
    const activity=(!moving&&p.task!=='rest'&&p.task!=='lamp')?.18:0;
    p.armL.rotation.x=amp*(moving?Math.sin(cycle)*.36:-.22+activity*Math.sin(cycle));
    p.armR.rotation.x=amp*(moving?-Math.sin(cycle)*.36:-.32-activity*Math.sin(cycle));
    const greet=p.resident.id==='doyun'&&frame.greeting;
    p.armR.rotation.z=greet?-1.0-.22*Math.sin(this.elapsed*9)*amp:0;p.armR.rotation.x=greet?-1.8:p.armR.rotation.x;
   }
   if(p.tail)p.tail.rotation.y=amp*Math.sin(cycle)*(near<5?.46:.13);
   p.head.rotation.x=p.task==='sleep'?.28:0;
  }
 }
 dispose(){
  this.group.traverse(o=>{
   if(o instanceof THREE.Mesh){o.geometry.dispose();if(o.material!==mat&&o.material!==this.lightMat){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}}
  });
  this.lightMat.dispose();this.group.removeFromParent();this.group.clear();this.residents=[];
  // Shared static material is deliberately retained across region scene instances.
 }
}
