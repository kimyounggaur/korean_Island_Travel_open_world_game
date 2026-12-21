/** A008 production web-game geometry. Local metres, Y up, front +X, drive +Z.
 * Draw calls are one vertex-colored primitive per LOD. The frame is always
 * parked at -15° relative to the ground plane, with exact two-wheel and prop
 * contact. Runtime must align that plane to the terrain, without a second roll.
 */
import * as T from 'three';
import {mergeGeometries, mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';

export const LIMITS=[2000,560,320];
const color = {
 red:0xb8483e, darkRed:0x952c22, cream:0xffdfa1, silver:0xc0c9c5,
 iron:0x404747, tire:0x24292a, tread:0x202525, black:0x181d1f,
 brass:0xbb8750, brassEdge:0xe1b064, hide:0x854229, darkHide:0x4f271b,
 amber:0xffaa32, scarlet:0xf3351b, spoke:0x868f8d
};
const rad = Math.PI/180, tau = 2*Math.PI;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const pAdd=(p,x=0,y=0,z=0)=>p.clone().add(V(x,y,z));
const pMix=(a,b,s)=>a.clone().lerp(b,s);
const radial=(p,r,t,z=0)=>pAdd(p,r*Math.cos(t),r*Math.sin(t),z);
const up=V(0,1,0);

export const makeGameBicycle = (detail=0,material=new T.MeshStandardMaterial({
 vertexColors:true, roughness:.78, metalness:0, side:T.DoubleSide
}))=>{
 if(![0,1,2].includes(detail)) throw new Error('Invalid LOD');
 let parts=[],wheels=[],counts={},part='wheels';
 const n=(g)=>g.index?g.index.count/3:g.getAttribute('position').count/3;
 function add(g,c,wheel=false){
   if(g.index){const src=g;g=src.toNonIndexed();src.dispose();}
   if(!g.hasAttribute('normal'))g.computeVertexNormals();
   for(const a of Object.keys(g.attributes))if(a!=='position'&&a!=='normal')g.deleteAttribute(a);
   const cn=new T.Color(c),l=g.getAttribute('position').count,arr=new Float32Array(3*l);
   for(let i=0;i<l;i++){arr[i*3]=cn.r;arr[i*3+1]=cn.g;arr[i*3+2]=cn.b;}
   g.setAttribute('color',new T.BufferAttribute(arr,3));g.clearGroups();parts.push(g);
   if(wheel)wheels.push(g);
   counts[part]=(counts[part]??0)+n(g);
 }
 function rod(a,b,r,c,s=4,rB=r,cap=false){
   const d=b.clone().sub(a);
   if(d.length()<1e-6)return;
   const g=new T.CylinderGeometry(rB,r,d.length(),s,1,!cap);
   g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d.normalize()));
   const p=pMix(a,b,.5);g.translate(p.x,p.y,p.z);add(g,c);
 }
 function path(points,r,c,s=4){for(let i=1;i<points.length;i++)rod(points[i-1],points[i],r,c,s);}
 function box(p,w,h,d,c){add(new T.BoxGeometry(w,h,d).translate(p.x,p.y,p.z),c);}
 function quad(a,b,c,d,col){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...d],3));
   g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();add(g,col);
 }
 function ribbon(a,b,width,widthAxis,c){
   const v=widthAxis.clone().normalize().multiplyScalar(width/2);
   quad(a.clone().sub(v),b.clone().sub(v),b.clone().add(v),a.clone().add(v),c);
 }
 function ringSide(h,p0,p1,c,segments,t0=-Math.PI/2,wheel=false){
   const positions=[],idx=[];
   for(let i=0;i<segments;i++){
     const t=t0+i*tau/segments;
     positions.push(...radial(h,p0[0],t,p0[1]),...radial(h,p1[0],t,p1[1]));
   }
   for(let i=0;i<segments;i++){
     const a=i*2,b=(i+1)%segments*2;idx.push(a,b,a+1,a+1,b,b+1);
   }
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(idx);
   g.computeVertexNormals();add(g,c,wheel);
 }
 function flatRing(h,r,inner,z,n,c){ringSide(h,[inner,z],[r,z],c,n);}
 function wheelsGeom(h){
   // Ground contact occurs at theta = -90° for every tessellation.
   const near=detail===0, mid=detail===1, N=near?28:mid?16:12;
   const prof=near?[[.285,-.010],[.306,-.019],[.345,-.010],[.345,.010],[.306,.019],[.285,.010]]:
     mid?[[.286,-.012],[.345,-.019],[.345,.019],[.286,.012]]:[[.286,0],[.345,-.019],[.345,.019]];
   const cols=near?[color.silver,color.tire,color.tread,color.tire,color.silver,color.silver]:
     mid?[color.tire,color.tread,color.tire,color.silver]:[color.tire,color.tread,color.tire];
   for(let i=0;i<prof.length;i++)ringSide(h,prof[i],prof[(i+1)%prof.length],cols[i],N,-Math.PI/2,true);
 }
 const rear=V(-.54,.345,0),front=V(.54,.345,0);
 const bottom=V(-.060,.304,0),seat=V(-.207,.766,0),head=V(.286,.831,0),crown=V(.325,.705,0);
 const D=pMix(crown,head,.18),TT=pMix(head,crown,.14),S=pMix(bottom,seat,.928);
 const near=detail===0,mid=detail===1;
 for(const h of [rear,front])wheelsGeom(h);
 part='spokes and hubs';
 if(detail<2){
   for(const h of [rear,front]){
     const spokes=near?16:4;
     for(let j=0;j<spokes;j++){
       const th=tau*j/spokes,z=j%2?.009:-.009;
       const a=radial(h,.020,th+.27,z),b=radial(h,.291,th,z);
       ribbon(a,b,near?.0045:.007,V(-Math.sin(th),Math.cos(th),0),color.spoke);
     }
     rod(pAdd(h,0,0,-.040),pAdd(h,0,0,.040),near?.023:.022,color.silver,near?8:4,near?.023:.022,near);
   }
 } else {
   // Two structural crossing spokes per wheel, visibly anchor the far fork.
   // These are much simpler than the fine 16-spoke LOD0.
   for(const h of [rear,front]){
     for(const t of [Math.PI/4,Math.PI*3/4]){
       ribbon(radial(h,.295,t),radial(h,.295,t+Math.PI),.010,V(-Math.sin(t),Math.cos(t),0),color.spoke);
     }
     rod(pAdd(h,0,0,-.03),pAdd(h,0,0,.03),.024,color.iron,3,.024,true);
   }
 }
 part='frame and fork';
 const mult=near?1:mid?1.14:1.3, main=near?8:mid?5:4, secondary=near?6:mid?4:3;
 rod(bottom,seat,.0188*mult,color.red,main);
 rod(bottom,D,.0198*mult,color.red,main);
 rod(S,TT,.015*mult,color.red,main);
 rod(crown,head,.024*mult,color.red,main);
 if(near){
   rod(pMix(crown,head,.02),pMix(crown,head,.12),.0255,color.darkRed,8);
   rod(pMix(crown,head,.88),pMix(crown,head,.99),.0255,color.darkRed,8);
   rod(pAdd(bottom,0,0,-.047),pAdd(bottom,0,0,.047),.032,color.darkRed,8);
   // The warm coachline sits over each painted tube face, just like the master.
   for(const [a,b,r] of [[bottom,seat,.0188],[bottom,D,.0198],[S,TT,.015]]){
     const d=b.clone().sub(a).normalize();
     for(const s of [-1,1]){
       const aa=pAdd(pMix(a,b,.12),0,0,s*(r+.00055)),bb=pAdd(pMix(a,b,.88),0,0,s*(r+.00055));
       ribbon(aa,bb,.0022,V(-d.y,d.x,0),color.cream);
     }
   }
 }
 for(const s of [-1,1]){
   const axle=pAdd(rear,0,0,s*.049),fr=pAdd(front,0,0,s*.048);
   if(near){
     path([pAdd(seat,0,-.025,s*.013),V(-.328,.596,.048*s),axle],.0108,color.red,secondary);
     path([pAdd(bottom,0,0,s*.024),V(-.274,.314,.046*s),axle],.0102,color.red,secondary);
     path([pAdd(crown,0,-.014,s*.042),V(.384,.545,.047*s),V(.468,.383,.049*s),fr],.0128,color.red,secondary);
   } else {
     rod(pAdd(seat,0,-.025,s*.013),axle,.0135*mult,color.red,secondary);
     rod(pAdd(bottom,0,0,s*.024),axle,.014*mult,color.red,secondary);
     rod(pAdd(crown,0,0,s*.039),fr,.017*mult,color.red,secondary);
   }
 }
 rod(pAdd(crown,0,0,-.047),pAdd(crown,0,0,.047),.016,color.red,secondary);
 part='mudguards';
 if(detail<2){
   const sections=near?14:4;
   for(const h of [rear,front]){
     const t0=h===rear?.64:.72,t1=h===rear?3.4:3.35;
     const g=new T.BufferGeometry(),ps=[],indices=[];
     // Slight convex crown. Thin shell, visible back face via double-sided game material.
     for(let k=0;k<=sections;k++){
       const a=t0+(t1-t0)*k/sections;
       for(const [r,z] of [[.353,-.031],[.366,0],[.353,.031]])ps.push(...radial(h,r,a,z));
     }
     for(let k=0;k<sections;k++)for(let j=0;j<2;j++){
       const a=k*3+j,b=a+3;indices.push(a,b,a+1,a+1,b,b+1);
     }
     g.setAttribute('position',new T.Float32BufferAttribute(ps,3));g.setIndex(indices);g.computeVertexNormals();add(g,color.red);
   }
   if(near){
     for(const h of [rear,front]){
       for(const s of [-1,1]){
         const t=h===rear?2.93:3.06;
         const a=radial(h,.02,t,s*.053),b=radial(h,.354,t,s*.029);
         rod(a,b,.0035,color.silver,3);
       }
     }
   }
 }
 part='saddle and post';
 const saddlePoints=near?[[-.374,.018,.884,.861],[-.347,.083,.900,.850],[-.294,.086,.89,.847],[-.20,.043,.88,.842],[-.109,.020,.879,.851]]:
   mid?[[-.374,.046,.891,.854],[-.315,.088,.900,.850],[-.108,.028,.879,.846]]:
     [[-.370,.079,.899,.854],[-.110,.035,.879,.846]];
 {
  const ps=[],idx=[],sides=near?6:4;
  for(const [x,w,t,b] of saddlePoints){
    for(let j=0;j<sides;j++){
      const a=tau*j/sides;
      ps.push(x,(t+b)/2+(t-b)/2*Math.sin(a),w*Math.cos(a));
    }
  }
  for(let k=0;k<saddlePoints.length-1;k++)for(let j=0;j<sides;j++){
    const a=k*sides+j,b=k*sides+(j+1)%sides;
    idx.push(a,a+sides,b,b,a+sides,b+sides);
  }
  for(let j=1;j<sides-1;j++){
    const l=(saddlePoints.length-1)*sides;
    idx.push(0,j,j+1,l,l+j+1,l+j);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(ps,3));g.setIndex(idx);g.computeVertexNormals();add(g,color.hide);
 }
 rod(seat,pMix(bottom,seat,1.185),near?.013:.017,color.iron,near?6:3);
 if(near){
   for(const s of [-1,1]){
     rod(V(-.324,.812,s*.044),V(-.324,.852,s*.044),.018,color.iron,6);
     rod(V(-.247,.831,s*.031),V(-.324,.813,s*.044),.0048,color.silver,4);
   }
 }
 part='handlebars';
 const hp=V(.306,.973,0),stem=V(.254,.952,0);
 rod(head,stem,.015*mult,near?color.silver:color.spoke,main);
 if(near){
   rod(stem,hp,.014,color.silver,6);
   for(const s of [-1,1]){
     path([hp,V(.305,.975,s*.092),V(.29,.988,s*.16),V(.246,1.005,s*.196)],.011,color.silver,5);
     rod(V(.246,1.005,s*.196),V(.130,1.003,s*.224),.017,color.hide,6,.017,true);
   }
   // Bell with an identifiable flattened dome.
   const bell=V(.287,1.018,.131);
   add(new T.SphereGeometry(1,8,3).scale(.032,.024,.032).translate(...bell),color.brassEdge);
   // Small dark cable loops make the steering assembly read as a bicycle.
   path([V(.244,.998,.20),V(.346,.968,.19),V(.38,.838,.12),V(.369,.702,.046)],.0035,color.black,3);
   path([V(.244,.998,-.20),V(.35,.956,-.15),V(.295,.86,-.064),V(.04,.78,-.02),V(-.32,.66,-.035)],.0035,color.black,3);
 }else{
   const hub=V(.273,.98,0);
   rod(stem,hub,.017,color.spoke,3);
   rod(V(.27,.991,-.20),V(.27,.991,.20),.0135*mult,color.spoke,4);
   if(mid){
     for(const s of [-1,1])rod(V(.27,.991,s*.17),V(.151,1.006,s*.225),.019,color.hide,3);
   }
 }
 part='basket and mounts';
 if(detail<2){
  const bottomCorners=[V(.431,.75,-.118),V(.655,.75,-.118),V(.655,.75,.118),V(.431,.75,.118)];
  const topCorners=[V(.400,.946,-.152),V(.686,.946,-.152),V(.686,.946,.152),V(.400,.946,.152)];
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    for(const h of near?[0,.34,.67,1]:[0,1]){
      const a=pMix(bottomCorners[i],topCorners[i],h),b=pMix(bottomCorners[j],topCorners[j],h);
      // True apertures, no alpha map or solid basket wall.
      ribbon(a,b,near?(h===0||h===1?.010:.0045):.013,V(0,1,0),h===1?color.brassEdge:color.brass);
      if(near&&h===1)ribbon(a,b,.009,V(i%2===0?0:1,0,i%2===0?1:0),color.brassEdge);
    }
    for(let k=0;k<(near?6:3);k++){
      const t=k/(near?6:3);
      const width=i%2===0?V(1,0,0):V(0,0,1);
      ribbon(pMix(bottomCorners[i],bottomCorners[j],t),pMix(topCorners[i],topCorners[j],t),
        near?(k===0?.009:.0045):.009,width,color.brass);
      if(k===0)ribbon(bottomCorners[i],topCorners[i],near?.008:.010,i%2===0?V(0,0,1):V(1,0,0),color.brass);
    }
  }
  for(let k=1;k<(near?6:2);k++){
    const s=k/(near?6:2);
    ribbon(pMix(bottomCorners[0],bottomCorners[1],s),pMix(bottomCorners[3],bottomCorners[2],s),near?.006:.014,V(1,0,0),color.brass);
    ribbon(pMix(bottomCorners[0],bottomCorners[3],s),pMix(bottomCorners[1],bottomCorners[2],s),near?.006:.014,V(0,0,1),color.brass);
  }
  for(const s of [-1,1]){
    rod(pAdd(front,0,.008,s*.059),V(.53,.741,s*.077),near?.005:.008,color.spoke,near?4:3);
    if(near)rod(V(.302,.831,s*.04),V(.432,.844,s*.08),.006,color.spoke,4);
  }
 }
 part='drivetrain';
 if(near){
  const drive=.069,small=.042,large=.098;
  flatRing(rear,small,small-.008,drive,10,color.iron);flatRing(bottom,large,large-.013,drive,18,color.silver);
  for(let i=0;i<5;i++){
    const t=tau*i/5;
    ribbon(radial(bottom,.012,t,drive),radial(bottom,large-.005,t+.14,drive),.014,V(-Math.sin(t),Math.cos(t),0),color.silver);
  }
  const theta=Math.atan2(bottom.y-rear.y,bottom.x-rear.x),tangent=Math.acos((small-large)/rear.distanceTo(bottom));
  for(const t of [theta+tangent,theta-tangent])ribbon(radial(rear,small,t,drive+.0004),radial(bottom,large,t,drive+.0004),.009,V(Math.cos(t),Math.sin(t),0),color.iron);
  for(const s of [-1,1]){
   const a=pAdd(bottom,0,0,s*.092),b=radial(a,.162,-1.015+(s===1?0:Math.PI));
   rod(bottom,a,.013,color.iron,5);
   rod(a,b,.012,color.silver,5);
   rod(b,pAdd(b,0,0,s*.066),.0075,color.silver,4);
   box(pAdd(b,0,0,s*.06),.078,.028,.091,color.black);
  }
 }
 part='reflector';
 if(near){
   const p=radial(rear,.373,2.54),q=radial(rear,.403,2.54);
   rod(p,q,.023,color.scarlet,8,.018,true);
 }
 // Apply one common park roll, recenter each mesh by the lowest tread sample.
 // The root's Y=0 is the tangent plane, independent of heightfield placement.
 const roll=new T.Matrix4().makeRotationX(-15*rad),lowest=V(0,Infinity,0),v=V(),tirePoints=[];
 for(const g of wheels){
   const pos=g.getAttribute('position');
   for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).applyMatrix4(roll);
      if(v.y<lowest.y)lowest.copy(v);
   }
 }
 roll.setPosition(0,-lowest.y,-lowest.z);
 for(const g of parts)g.applyMatrix4(roll);
 // Extend stand toward the leaning side. Fix hinge and shoe length to match HQ.
 const h=V(-.155,.307,-.040),f=V(-.051,.009,-.180);
 const len=h.distanceTo(f);
 h.applyMatrix4(roll);
 f.z=h.z-Math.sqrt(Math.max(0,len*len-(h.x-f.x)**2-(h.y-f.y)**2));
 part='kickstand';
 rod(h,f,near?.009:.010,color.iron,near?6:3,near?.0077:.010);
 box(f,.048,.018,.032,color.black);
 // Optional small braces only as budget permits. No pose or contact drift.
 const merged=mergeGeometries(parts,false);
 for(const g of parts)g.dispose();
 const indexed=mergeVertices(merged,1e-6);
 merged.dispose();indexed.computeBoundingBox();indexed.computeBoundingSphere();
 const triangles=n(indexed);
 if(triangles>LIMITS[detail])throw new Error('LOD'+detail+' '+triangles+' > '+LIMITS[detail]+' '+JSON.stringify(counts));
 const mesh=new T.Mesh(indexed,material);
 mesh.name='LOD'+detail;mesh.receiveShadow=true;mesh.castShadow=false;
 mesh.userData={assetId:'ijak_bicycle',triangleCount:triangles,rollDegrees:-15,
  contactFrame:'tangent plane Y=0, Z=0 wheel track',counts,
  propShoe:[f.x,0,f.z],wheelContacts:[[-.54,0,0],[.54,0,0]]};
 return mesh;
};
