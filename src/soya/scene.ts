import { SOYA_T_TEXT, SOYA_LAND_T as T } from '../ui/texts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SoyaLayout, SoyaPoint } from './layout';
import { restoreCamp, translatedCampGround, STAR_CARDS, STAR_IDS, starLighting } from './life';
import type { CampMemory, CampItem } from './book';
import { type SoyaGround, type SoyaEcology, type Bird, type Track, type Subject, type Creature } from './ecology';

const C={wood:0x98765b,beam:0x634832,cream:0xfff5da,sky:0x81c9d8,ink:0x183e44,green:0x547565,teal:0x57928b,gray:0x8c958b,sand:0xd8bd8a};
const MAX_TRACKS=32;
type Group=THREE.Group;
type V=[number,number,number];
const UP=new THREE.Vector3(0,1,0);
const IDENTITY=new THREE.Matrix4();
interface BirdRig { root:Group; body:Group; head:Group; wings:[Group,Group]; feet:[Group,Group]; legs:[THREE.Mesh,THREE.Mesh]; }
interface ResidentRig {root:Group;head:Group;arms:[Group,Group];id:string;position:SoyaPoint;target:SoyaPoint;path:SoyaPoint[];index:number;}
interface LifeRig {root:Group; parts:Group[]; subject:Subject; bird?:BirdRig;}

/** Vertex-colored static geometry batcher (matches SoijakScene/IjakScene). */
class SoyaBatch {
  private parts:THREE.BufferGeometry[]=[];
  put(g:THREE.BufferGeometry,color:number,frame:THREE.Matrix4=IDENTITY,x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1):void{
    const q=g.index?g.toNonIndexed():g;if(q!==g)g.dispose();
    q.scale(sx,sy,sz);q.rotateX(rx);q.rotateY(ry);q.rotateZ(rz);q.translate(x,y,z);
    if(frame!==IDENTITY)q.applyMatrix4(frame);
    const n=q.getAttribute('position').count,c=new THREE.Color(color),arr=new Float32Array(n*3);
    for(let i=0;i<n;i++){arr[i*3]=c.r;arr[i*3+1]=c.g;arr[i*3+2]=c.b;}
    for(const k of Object.keys(q.attributes))if(k!=='position'&&k!=='normal')q.deleteAttribute(k);
    q.setAttribute('color',new THREE.BufferAttribute(arr,3));
    this.parts.push(q);
  }
  box(w:number,h:number,d:number,x:number,y:number,z:number,col:number,frame:THREE.Matrix4=IDENTITY,rx=0,ry=0,rz=0):void{
    this.put(new THREE.BoxGeometry(w,h,d),col,frame,x,y,z,rx,ry,rz);
  }
  sphere(w:number,h:number,d:number,x:number,y:number,z:number,col:number,segments=12,frame:THREE.Matrix4=IDENTITY):void{
    this.put(new THREE.SphereGeometry(1,segments,Math.max(4,Math.round(segments/2))),col,frame,x,y,z,0,0,0,w,h,d);
  }
  cone(r1:number,r2:number,h:number,x:number,y:number,z:number,col:number,n=8,frame:THREE.Matrix4=IDENTITY,rx=0,ry=0,rz=0):void{
    this.put(new THREE.CylinderGeometry(r1,r2,h,n),col,frame,x,y,z,rx,ry,rz);
  }
  beam(a:V,b:V,radius:number,col:number,frame:THREE.Matrix4=IDENTITY):void{
    const aa=new THREE.Vector3(...a),bb=new THREE.Vector3(...b),d=bb.clone().sub(aa);
    const len=Math.max(.001,d.length());
    const g=new THREE.CylinderGeometry(radius,radius,len,6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP,d.normalize()));
    const m=aa.add(bb).multiplyScalar(.5);
    this.put(g,col,frame,m.x,m.y,m.z);
  }
  finish(mat:THREE.Material,name:string,receiveShadow=true):THREE.Mesh{
    const geo=this.parts.length?mergeGeometries(this.parts,false):new THREE.BufferGeometry();
    for(const p of this.parts)p.dispose();
    this.parts=[];
    const mesh=new THREE.Mesh(geo??new THREE.BufferGeometry(),mat);
    mesh.name=name;mesh.receiveShadow=receiveShadow;
    return mesh;
  }
  dispose():void{for(const p of this.parts)p.dispose();this.parts=[];}
}

function makeFrame(x:number,y:number,z:number,yaw=0,parent:THREE.Matrix4=IDENTITY):THREE.Matrix4{
  const local=new THREE.Matrix4().makeRotationY(yaw);
  local.setPosition(x,y,z);
  return parent===IDENTITY?local:new THREE.Matrix4().multiplyMatrices(parent,local);
}

function buildTrackGeometry():THREE.BufferGeometry{
  const parts:THREE.BufferGeometry[]=[];
  for(const s of [-1,0,1]){
    const g=new THREE.BoxGeometry(.009,.0025,.061);
    const q=g.index?g.toNonIndexed():g;if(q!==g)g.dispose();
    q.rotateY(s*.48);q.translate(s*.012,0,.018);
    for(const k of Object.keys(q.attributes))if(k!=='position'&&k!=='normal')q.deleteAttribute(k);
    parts.push(q);
  }
  const merged=mergeGeometries(parts,false)??new THREE.BufferGeometry();
  for(const p of parts)p.dispose();
  return merged;
}

export class SoyaScene {
  readonly root=new THREE.Group();
  private readonly staticThings=new THREE.Group();
  private readonly opaqueMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:0,flatShading:true});
  private readonly pathMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:0,flatShading:true,side:THREE.DoubleSide});
  private readonly seasonMats=new Map<number,THREE.MeshStandardMaterial>();
  private readonly mat=new Map<number,THREE.MeshStandardMaterial>();
  private readonly geos=new Set<THREE.BufferGeometry>();
  private readonly textures=new Set<THREE.Texture>();
  private readonly bird:BirdRig;
  private readonly life=new Map<string,LifeRig>();
  private readonly trackMesh:THREE.InstancedMesh;
  private readonly trackAlpha:THREE.InstancedBufferAttribute;
  private readonly trackMat:THREE.ShaderMaterial;
  private readonly scratchA=new THREE.Vector3();
  private readonly scratchB=new THREE.Vector3();
  private readonly scratchD=new THREE.Vector3();
  private readonly scratchM=new THREE.Vector3();
  private readonly scratchN=new THREE.Vector3();
  private readonly scratchQ=new THREE.Quaternion();
  private readonly scratchQ2=new THREE.Quaternion();
  private readonly scratchS=new THREE.Vector3(1,1,1);
  private readonly scratchMat=new THREE.Matrix4();
  private readonly aliveIds=new Set<string>();
  private residents:ResidentRig[]=[];
  private time=0;
  private lastSeason:string|undefined;
  private pineNeedleMesh:THREE.Mesh|null=null;
  private boardSheets:THREE.Mesh[]=[];
  private boardMat:THREE.MeshStandardMaterial|null=null;
  private boardTexture:THREE.Texture|null=null;
  private sky:THREE.Points|null=null;
  private campMesh:THREE.Mesh|null=null;
  private campKey='';
  private readonly staticBatch=new SoyaBatch();
  private readonly pathBatch=new SoyaBatch();
  private readonly pineBatch=new SoyaBatch();
  private readonly legGeo:THREE.CylinderGeometry;
  constructor(private readonly ground:SoyaGround, private readonly layout:SoyaLayout){
    this.root.name='sy-remaster';this.root.add(this.staticThings);
    this.legGeo=new THREE.CylinderGeometry(.006,.006,.1,6);this.geos.add(this.legGeo);
    this.buildPaths();
    this.buildFacilities();
    this.bird=this.makeBird('shorebird');this.root.add(this.bird.root);
    this.buildResidents();
    this.buildNightSky();
    // Flush static facility/path/pine/flag batches into minimal draw calls.
    const staticMesh=this.staticBatch.finish(this.opaqueMat,'sy-static');
    this.geos.add(staticMesh.geometry);this.staticThings.add(staticMesh);
    const pathMesh=this.pathBatch.finish(this.pathMat,'sy-paths');
    this.geos.add(pathMesh.geometry);this.staticThings.add(pathMesh);
    const pineGeo=this.pineBatch.finish(this.material(C.green),'sy-pine-needles');
    if(pineGeo.geometry.getAttribute('position')?.count){
      this.geos.add(pineGeo.geometry);this.pineNeedleMesh=pineGeo;this.staticThings.add(pineGeo);
    }else pineGeo.geometry.dispose();
    // Single InstancedMesh for all bird tracks (replaces up to 72 individual Box meshes).
    const trackGeo=buildTrackGeometry();
    const alphaArr=new Float32Array(MAX_TRACKS);
    this.trackAlpha=new THREE.InstancedBufferAttribute(alphaArr,1);
    trackGeo.setAttribute('aAlpha',this.trackAlpha);
    this.geos.add(trackGeo);
    this.trackMat=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
      uniforms:{uColor:{value:new THREE.Color(0x816c59)}},
      vertexShader:`attribute float aAlpha;varying float vAlpha;void main(){vAlpha=aAlpha;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}`,
      fragmentShader:`uniform vec3 uColor;varying float vAlpha;void main(){gl_FragColor=vec4(uColor,vAlpha);
#include <colorspace_fragment>
}`,
    });
    this.trackMesh=new THREE.InstancedMesh(trackGeo,this.trackMat,MAX_TRACKS);
    this.trackMesh.name='sy-tracks';this.trackMesh.count=0;this.trackMesh.visible=false;this.trackMesh.frustumCulled=false;
    this.root.add(this.trackMesh);
  }
  /** Original fictional patterns visible above the game lookout after dark.
   * They are deliberately not identified as astronomical constellations. */
  private buildNightSky():void{
    const c=this.layout.gameOnlyExtensions?this.layout.points.S:undefined;if(!c)return;
    const xyz:number[]=[];
    STAR_IDS.forEach((id,i)=>STAR_CARDS[id].points.forEach(([x,y])=>{
      xyz.push(c.x+(i-1)*17+(x-.5)*13,c.y+9+(1-y)*12,c.z+29);
    }));
    const g=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    const m=new THREE.PointsMaterial({color:0xffecca,size:.22,sizeAttenuation:true,depthWrite:false,transparent:true,opacity:0});
    this.geos.add(g);this.sky=new THREE.Points(g,m);this.sky.name='sy-fictional-night-sky';this.sky.visible=false;this.root.add(this.sky);
  }
  private material(color:number):THREE.MeshStandardMaterial{
    let m=this.mat.get(color);
    if(!m){m=new THREE.MeshStandardMaterial({color,roughness:.86,metalness:0,flatShading:true});this.mat.set(color,m);}return m;
  }
  private seasonMaterial(color:number):THREE.MeshStandardMaterial{
    let m=this.seasonMats.get(color);
    if(!m){m=new THREE.MeshStandardMaterial({color,roughness:.86,metalness:0,flatShading:true});this.seasonMats.set(color,m);}return m;
  }
  private mesh(parent:THREE.Object3D,g:THREE.BufferGeometry,m:THREE.Material,position:V=[0,0,0]):THREE.Mesh{
    this.geos.add(g);const mesh=new THREE.Mesh(g,m);mesh.position.set(...position);mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  private group(parent:THREE.Object3D,x=0,y=0,z=0):Group{
    const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g;
  }
  private placeFrame(x:number,z:number,margin=.1):THREE.Matrix4|null{
    const y=this.ground(x,z);
    if(!Number.isFinite(y)||y<4.03+margin)return null;
    return makeFrame(x,y,z,0);
  }
  /** Terrain-conforming surfaces merged into one DoubleSide vertex-colored mesh. */
  private buildPaths():void{
    const pos:number[]=[],col:number[]=[];
    for(const route of [...this.layout.routes,...(this.layout.tidalSpur?[{...this.layout.tidalSpur,surface:"sand" as const}]:[])]){
      const colorHex=route.surface==='wood'?0xb69a72:route.surface==='trail'?0xa8a387:route.surface==='sand'?0xd8c5a0:0xb4b8aa;
      const c=new THREE.Color(colorHex);
      for(let k=1;k<route.points.length;k++){
        const a=route.points[k-1],b=route.points[k],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
        if(!len)continue;
        const n=Math.ceil(len/.45),w=Math.min(route.width,2.4)/2;
        const nx=-dz/len*w,nz=dx/len*w;
        const pts:V[]=[];
        for(let i=0;i<=n;i++){
          const t=i/n;
          for(const s of [-1,1]){
            const x=a.x+dx*t+nx*s,z=a.z+dz*t+nz*s;
            pts.push([x,this.ground(x,z)+.025,z]);
          }
          if(i>0){
            const i0=(i-1)*2;
            for(const p of [pts[i0],pts[i0+1],pts[i0+2],pts[i0+1],pts[i0+3],pts[i0+2]]){
              pos.push(p[0],p[1],p[2]);col.push(c.r,c.g,c.b);
            }
          }
        }
      }
    }
    if(pos.length){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      g.computeVertexNormals();
      this.geos.add(g);
      const m=new THREE.Mesh(g,this.pathMat);m.receiveShadow=true;m.name='sy-route-strips';
      this.staticThings.add(m);
    }
  }
  private sign(frame:THREE.Matrix4,label:string,x=0,z=0,yaw=0):void{
    const sf=makeFrame(x,0,z,yaw,frame);
    this.staticBatch.box(.12,1.35,.12,0,.675,0,C.beam,sf);
    if(typeof document!=='undefined'){
      const c=document.createElement('canvas');c.width=512;c.height=180;const ctx=c.getContext('2d');
      if(ctx){
        ctx.fillStyle='#fff5da';ctx.fillRect(0,0,512,180);ctx.strokeStyle='#98765b';ctx.lineWidth=8;ctx.strokeRect(10,10,492,160);
        ctx.font='bold 44px sans-serif';ctx.fillStyle='#183e44';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,256,90,455);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;this.textures.add(t);
        const pm=new THREE.MeshStandardMaterial({map:t,roughness:.9});
        const p=this.mesh(this.staticThings,new THREE.BoxGeometry(1.20,.42,.09),pm);
        const plaqueFrame=makeFrame(0,1.16,0,0,sf);
        plaqueFrame.decompose(p.position,p.quaternion,p.scale);
        return;
      }
    }
    this.staticBatch.box(1.20,.42,.09,0,1.16,0,C.cream,sf);
  }
  private bench(frame:THREE.Matrix4,x=0,z=0):void{
    const pf=makeFrame(x,0,z,0,frame);
    for(const a of [-.58,.58]){this.staticBatch.box(.12,.48,.36,a,.24,0,C.beam,pf);this.staticBatch.box(.1,.55,.1,a,.64,-.19,C.beam,pf);}
    for(let i=0;i<4;i++)this.staticBatch.box(1.6,.075,.102,0,.47,(i-1.5)*.11,C.wood,pf);
    for(let i=0;i<2;i++)this.staticBatch.box(1.6,.14,.08,0,.76+i*.18,-.2,C.wood,pf);
  }
  private board(frame:THREE.Matrix4,x:number,z:number):void{
    const pf=makeFrame(x,0,z,0,frame);
    for(const a of [-.64,.64])this.staticBatch.box(.12,1.7,.13,a,.85,0,C.beam,pf);
    this.staticBatch.box(1.45,.95,.12,0,1.15,0,C.wood,pf);
    this.staticBatch.box(1.28,.76,.055,0,1.15,.085,C.cream,pf);
    const paperMat=this.material(0xf6edd4);
    for(const a of [-.42,0,.42]){
      const m=this.mesh(this.staticThings,new THREE.BoxGeometry(.34,.47,.025),paperMat);
      makeFrame(a,1.15,.13,0,pf).decompose(m.position,m.quaternion,m.scale);
      this.boardSheets.push(m);
      for(let i=0;i<3;i++)this.staticBatch.beam([a,.99,.151],[a+(i-1)*.075,1.10,.151],.009,C.ink,pf);
    }
  }
  private awning(frame:THREE.Matrix4):void{
    for(const x of [-1.46,1.46]) for(const z of [-.9,.9])this.staticBatch.box(.11,2.25,.11,x,1.125,z,C.wood,frame);
    for(let i=0;i<8;i++){
      const x=(i-3.5)*.4;
      const col=i%2?0xabdce3:C.sky;
      this.staticBatch.box(.42,.065,2.23,x,2.25,0,col,frame,-.11,0,0);
      this.staticBatch.box(.405,.22,.045,x,2.20,1.1,col,frame);
    }
    this.bench(frame,0,-.48);
    this.staticBatch.beam([1.45,2.30,-.90],[1.45,3.14,-.90],.024,C.beam,frame);
    const flag=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([1.45,3.14,-.90,2.1,2.98,-.90,1.45,2.82,-.90],3));
    flag.computeVertexNormals();
    this.pathBatch.put(flag,C.cream,frame);
  }
  private research(frame:THREE.Matrix4):void{
    this.staticBatch.box(2.95,2.45,.24,0,1.225,0,C.wood,frame);
    this.staticBatch.box(2.75,1.85,.25,0,1.22,.12,C.cream,frame);
    this.staticBatch.box(1.82,1.10,.075,0,1.57,.272,0x82b5b9,frame);
    for(const a of [-.94,0,.94])this.staticBatch.box(.055,1.18,.065,a,1.55,.33,C.wood,frame);
    this.staticBatch.box(2.25,.14,.58,0,.97,.34,C.beam,frame);
    this.staticBatch.box(3.25,.13,1.22,0,2.48,.04,C.green,frame);
    for(let i=0;i<3;i++)this.staticBatch.box(.23,.04,.33,-.68+i*.3,1.065,.40,C.cream,frame);
    this.sign(frame,SOYA_T_TEXT.controller_049,0,.38,Math.PI);
    this.board(frame,2.2,.25);
  }
  private pine(frame:THREE.Matrix4,h:number):void{
    this.staticBatch.cone(.10,.21,h*.84,0,h*.42,0,C.beam,7,frame);
    for(let i=0;i<3;i++){
      this.pineBatch.put(new THREE.ConeGeometry(.8-i*.16,h*.43,8),C.green,frame,0,h*(.56+i*.16),0,0,0,0,1,1,1.2);
    }
  }
  private buildFacilities():void{
    const p=this.layout.points;
    const awning=this.placeFrame(p.T.x-3.4,p.T.z+.2);if(awning){this.awning(awning);this.sign(awning,SOYA_T_TEXT.scene_001,0,-1.3);}
    const junction=this.placeFrame(p.V.x,p.V.z-3.2);if(junction){this.sign(junction,SOYA_T_TEXT.scene_002);this.sign(junction,SOYA_T_TEXT.scene_003,1.65,0,.2);}
    const shop=this.placeFrame(p.V.x+1,p.V.z+4);if(shop){this.staticBatch.box(2.4,1.02,1.25,0,.51,0,C.wood,shop);this.staticBatch.box(2.54,.10,1.39,0,1.05,0,C.cream,shop);this.sign(shop,SOYA_T_TEXT.scene_004,0,-.65);for(let i=0;i<3;i++)this.staticBatch.box(.24,.23,.27,-.6+i*.6,1.22,0,[C.sky,C.green,C.cream][i],shop);}
    const lab=this.placeFrame(p.L.x+1.0,p.L.z-4.0);if(lab)this.research(lab);
    const deck=this.placeFrame(p.D.x+2.3,p.D.z-1.0);if(deck){this.sign(deck,SOYA_T_TEXT.scene_005,.6,-.6);this.board(deck,1.15,.28);this.bench(deck,.4,-1.45);}
    const telescope=this.placeFrame(p.D.x+1.8,p.D.z+1.1);
    if(telescope){this.staticBatch.cone(.12,.16,1.05,0,.525,0,C.ink,8,telescope);for(const z of [-.23,.23])this.staticBatch.box(.18,.13,.68,0,1.12,z,C.sky,telescope);this.staticBatch.cone(.13,.13,.49,0,1.13,0,C.ink,8,telescope,Math.PI/2,0,0);}
    const marker=this.placeFrame(p.P.x-2.4,p.P.z+.4);if(marker){this.sign(marker,SOYA_T_TEXT.scene_006);this.staticBatch.box(.14,.90,.19,.79,.45,0,C.wood,marker);for(let j=0;j<6;j++)this.staticBatch.box(.3,.025,.03,.88,.12+j*.13,.1,C.cream,marker);}
    if(p.A){const a=this.placeFrame(p.A.x+1.7,p.A.z);if(a){this.sign(a,SOYA_T_TEXT.scene_007);for(let j=0;j<3;j++)this.staticBatch.sphere(.08,.02,.08,-.5+j*.32,0,-.4,0x988064,8,a);}}
    if(p.W){const w=this.placeFrame(p.W.x+2.4,p.W.z);if(w){this.sign(w,SOYA_T_TEXT.scene_008);for(let i=0;i<3;i++){const tree=this.placeFrame(p.W.x+3.5+i*1.9,p.W.z+1.8+i*.8);if(tree)this.pine(tree,2.9+i*.25);}}}
    if(p.K){const k=this.placeFrame(p.K.x+2.4,p.K.z);if(k){this.sign(k,SOYA_T_TEXT.scene_009);this.bench(k,0,-1.1);}}
    if(p.C){const c=this.placeFrame(p.C.x+3.2,p.C.z+(this.layout.gameOnlyExtensions?3.2:0));if(c)this.sign(c,SOYA_T_TEXT.scene_010);}
    if(this.layout.tidalSpur){
      const a=this.layout.points.D,b=this.layout.tidalSpur.points.at(-1)!;
      const sign=this.placeFrame(a.x-2,a.z+2);
      if(sign)this.sign(sign,T.tidalSign);
      const f=makeFrame(b.x,b.y,b.z);
      this.staticBatch.box(.10,.85,.10,0,.425,0,C.beam,f);
      this.staticBatch.box(.42,.20,.055,0,.72,0,0xe3b45b,f);
    }
    if(p.S){const s=this.placeFrame(p.S.x+2.2,p.S.z);if(s){this.sign(s,SOYA_T_TEXT.scene_011);this.staticBatch.beam([-.5,0,.3],[0,.9,0],.028,C.ink,s);this.staticBatch.beam([.5,0,.3],[0,.9,0],.028,C.ink,s);this.staticBatch.beam([0,0,-.4],[0,.9,0],.028,C.ink,s);}}
  }
  private makeBird(subject:'shorebird'|'gull'|'heron'):BirdRig{
    const root=new THREE.Group(),body=this.group(root), head=this.group(body,0,.23,.072);
    const shore=subject==='shorebird',heron=subject==='heron';
    const feather=shore?0xe6e2d5:heron?0x9caeb1:0xf1f0e7,back=shore?0x847969:heron?0x738b92:0xa4aeb3;
    const bb=new SoyaBatch();
    bb.sphere(.079,.091,.142,0,.159,-.018,feather,12);
    bb.sphere(.075,.048,.12,0,.203,-.03,back,12);
    bb.put(new THREE.ConeGeometry(.045,.13,5),back,IDENTITY,0,.162,-.14,-Math.PI/2);
    const bodyMesh=bb.finish(this.opaqueMat,'sy-bird-body');this.geos.add(bodyMesh.geometry);body.add(bodyMesh);
    const hb=new SoyaBatch();
    hb.sphere(.057,.052,.055,0,.018,.018,feather,12);
    hb.sphere(.055,.033,.052,0,.038,.013,back,12);
    for(const s of [-1,1]){
      hb.sphere(.012,.014,.014,s*.045,.025,.036,0xfff5da,10);
      hb.sphere(.009,.010,.010,s*.052,.025,.037,0x182b2b,8);
    }
    hb.put(new THREE.ConeGeometry(.016,heron?.12:.064,5),shore?0x433c30:0xd5a24b,IDENTITY,0,.006,.093,Math.PI/2);
    const headMesh=hb.finish(this.opaqueMat,'sy-bird-head');this.geos.add(headMesh.geometry);head.add(headMesh);
    const wings=([-1,1] as const).map(s=>{
      const w=this.group(body,s*.065,.18,.01),wb=new SoyaBatch();
      wb.sphere(.045,.035,.128,s*.022,.005,-.028,back,12);
      wb.sphere(.06,.022,.089,s*.037,-.008,-.04,back,12);
      wb.sphere(.025,.02,.054,s*.068,-.006,-.087,0x4e6469,12);
      const wm=wb.finish(this.opaqueMat,'sy-bird-wing');this.geos.add(wm.geometry);w.add(wm);
      return w;
    }) as [Group,Group];
    const feet=([-1,1] as const).map(s=>{
      const f=this.group(root,s*.04,.008,0),fb=new SoyaBatch();
      for(const n of [-1,0,1])fb.beam([0,0,0],[n*.022,0,.045],.004,0x856c43);
      fb.beam([0,0,0],[0,0,-.018],.0035,0x856c43);
      const fm=fb.finish(this.opaqueMat,'sy-bird-foot');this.geos.add(fm.geometry);f.add(fm);
      return f;
    }) as [Group,Group];
    const legMat=this.material(0x88734b);
    const legs=([-1,1] as const).map(()=>this.mesh(root,this.legGeo,legMat)) as [THREE.Mesh,THREE.Mesh];
    const scale=shore?1:heron?2.65:1.65;root.scale.setScalar(scale);return {root,body,head,wings,feet,legs};
  }
  private setLeg(m:THREE.Mesh,a:THREE.Vector3,b:THREE.Vector3):void{
    const d=this.scratchD.subVectors(b,a);
    const len=d.length();
    m.position.addVectors(a,b).multiplyScalar(.5);
    if(len>1e-5){d.multiplyScalar(1/len);m.quaternion.setFromUnitVectors(UP,d);}
    m.scale.y=Math.max(.001,len/.1);
  }
  private poseBird(r:BirdRig,b:Readonly<Bird>|Creature,tracks:readonly Track[],reduced:boolean):void{
    r.root.visible=b.visible;
    if(!b.visible)return;
    r.root.position.set(b.x,b.y,b.z);r.root.rotation.y=b.yaw;
    const phase=b.phase,fly=['glide','fly','spread'].includes(b.action);
    r.body.position.y=fly?.045:reduced?0:Math.sin(phase*8)*.006;
    r.head.rotation.x=b.action==='peck'?.56:b.action==='preen'?.65:b.action==='look'?-.19:0;
    r.head.rotation.y=b.action==='preen'?.85:b.action==='look'?Math.sin(phase*1.8)*.25:0;
    const cosY=Math.cos(b.yaw),sinY=Math.sin(b.yaw);
    const walk=['step3','retreat'].includes(b.action);
    for(let i=0;i<2;i++){
      const s=i===0?-1:1;
      r.wings[i].rotation.z=fly?s*(.85+(reduced?0:Math.sin(phase*10)*.45)):s*.08;
      const foot=r.feet[i];
      let contact:Track|undefined;
      if(walk){
        for(let t=tracks.length-1;t>=0;t--){
          const tr=tracks[t];
          if(!tr.flooded&&tr.side===s&&Math.hypot(tr.x-b.x,tr.z-b.z)<.33){contact=tr;break;}
        }
      }
      let fx=s*.04,fz=0,fy=.008;
      if(contact){
        const dx=contact.x-b.x,dz=contact.z-b.z;
        fx=cosY*dx-sinY*dz;fz=sinY*dx+cosY*dz;fy=contact.y-b.y+.005;
      }
      if(walk&&!reduced&&'support' in b&&b.support!==s){fz+=Math.sin(phase*10)*.034;fy+=.028*Math.abs(Math.sin(phase*10));}
      if((b.action==='lift'&&s===1)||fly){fy+=.048;fz-=.025;}
      foot.position.set(fx,fy,fz);
      this.scratchA.set(s*.042,.111,0);
      this.setLeg(r.legs[i],this.scratchA,foot.position);
    }
  }
  private makeLife(c:Creature):LifeRig{
    if(c.subject==='gull'||c.subject==='heron'){const bird=this.makeBird(c.subject);return {root:bird.root,bird,subject:c.subject,parts:[]};}
    const root=new THREE.Group(),parts:Group[]=[],subject=c.subject;
    if(subject==='crab'||subject==='hermit'){
      const crab=subject==='crab';
      const body=new SoyaBatch();
      body.sphere(.115,.041,.084,0,.067,0,crab?0xbb664b:0xb3855f);
      for(const s of [-1,1])body.sphere(.04,.023,.035,s*.135,.056,.073,0xd17e50,8);
      const bm=body.finish(this.opaqueMat,'sy-crab-body');this.geos.add(bm.geometry);root.add(bm);
      for(const s of [-1,1])for(let i=0;i<4;i++){
        const leg=this.group(root,s*.08,.05,-.07+i*.045),lb=new SoyaBatch();
        lb.beam([0,0,0],[s*.095,-.025,.033],.009,0x8f6246);
        const lm=lb.finish(this.opaqueMat,'sy-crab-leg');this.geos.add(lm.geometry);leg.add(lm);parts.push(leg);
      }
      if(!crab){
        const shell=this.group(root,0,.10,-.035),sb=new SoyaBatch();
        sb.sphere(.10,.09,.098,0,0,0,0xe9c99b);
        for(let i=0;i<4;i++)sb.sphere(.10-i*.021,.076-i*.014,.08-i*.014,0,.015+i*.014,-.017-i*.006,0xc89f75,10);
        const sm=sb.finish(this.opaqueMat,'sy-hermit-shell');this.geos.add(sm.geometry);shell.add(sm);parts.push(shell);
      }
    }else if(subject==='starfish'){
      const sb=new SoyaBatch();sb.sphere(.075,.024,.075,0,.025,0,0xcb875c);
      const sm=sb.finish(this.opaqueMat,'sy-starfish-body');this.geos.add(sm.geometry);root.add(sm);
      const armGeo=new THREE.ConeGeometry(.041,.14,5);this.geos.add(armGeo);const armMat=this.material(0xcc835b);
      for(let i=0;i<5;i++){
        const arm=this.group(root,0,.025,0);arm.rotation.y=i*Math.PI*2/5;
        const a=new THREE.Mesh(armGeo,armMat);a.position.set(0,0,.105);a.rotation.x=Math.PI/2;a.receiveShadow=true;arm.add(a);parts.push(arm);
      }
    }else if(subject==='shoal'){
      const bodyGeo=new THREE.SphereGeometry(1,12,6);bodyGeo.scale(.033,.039,.105);this.geos.add(bodyGeo);
      const tailGeo=new THREE.ConeGeometry(.035,.085,4);tailGeo.rotateX(Math.PI/2);tailGeo.translate(0,0,-.03);this.geos.add(tailGeo);
      const bodyMat=this.material(0x8faeb3),tailMat=this.material(0x6d9196);
      for(let i=0;i<5;i++){
        const f=this.group(root,(i%3-1)*.13,0,Math.floor(i/3)*.15-.075);
        const fm=new THREE.Mesh(bodyGeo,bodyMat);fm.receiveShadow=true;f.add(fm);
        const tail=this.group(f,0,0,-.10);
        const tm=new THREE.Mesh(tailGeo,tailMat);tm.receiveShadow=true;tail.add(tm);
        parts.push(f);
      }
    }else if(subject==='butterfly'||subject==='dragonfly'){
      const bb=new SoyaBatch();bb.sphere(.015,.018,subject==='butterfly'?.06:.12,0,0,0,C.ink,8);
      const bm=bb.finish(this.opaqueMat,'sy-insect-body');this.geos.add(bm.geometry);root.add(bm);
      for(const s of [-1,1]){
        const w=this.group(root,s*.014,0,0),wb=new SoyaBatch();
        wb.sphere(.075,.006,.056,s*.056,0,-.005,subject==='butterfly'?0xd8a85b:0xc4e3df,8);
        if(subject==='dragonfly')wb.sphere(.080,.005,.026,s*.068,0,-.060,0xbad4d3,8);
        const wm=wb.finish(this.opaqueMat,'sy-insect-wing');this.geos.add(wm.geometry);w.add(wm);parts.push(w);
      }
    }else if(subject==='wildflower'){
      const stem=this.group(root),wb=new SoyaBatch();
      wb.beam([0,0,0],[0,.29,0],.009,0x637f51);
      for(let i=0;i<3;i++)wb.put(new THREE.SphereGeometry(1,8,4),0x789f62,IDENTITY,(i%2?1:-1)*.045,.10+i*.04,0,0,0,(i%2?1:-1)*.25,.076,.01,.035);
      for(let i=0;i<5;i++){const angle=i*2*Math.PI/5;wb.sphere(.026,.011,.027,Math.cos(angle)*.037,.30,Math.sin(angle)*.037,0xd7b7dd,8);}
      wb.sphere(.024,.018,.024,0,.303,0,0xe6ba64,8);
      const wm=wb.finish(this.opaqueMat,'sy-wildflower');this.geos.add(wm.geometry);stem.add(wm);parts.push(stem);
    }
    return {root,parts,subject};
  }
  private poseLife(r:LifeRig,c:Creature,reduced:boolean):void{
    if(r.bird){this.poseBird(r.bird,c,[],reduced);return;}
    r.root.visible=c.visible;r.root.position.set(c.x,c.y,c.z);r.root.rotation.y=c.yaw;
    if(!c.visible)return;
    const p=c.phase;
    if(r.subject==='butterfly'||r.subject==='dragonfly'){
      const f=r.subject==='butterfly'?14:34;r.parts.forEach((w,i)=>w.rotation.z=(i===0?-1:1)*(reduced?.16:Math.sin(p*f)*.85));
    }else if(r.subject==='wildflower')r.parts[0].rotation.z=reduced?0:Math.sin(p*1.7)*.09;
    else if(r.subject==='starfish')r.parts.forEach((a,i)=>a.rotation.x=reduced?0:Math.sin(p*.8+i)*.06);
    else if(r.subject==='shoal'){
      r.root.updateMatrixWorld(true);
      r.parts.forEach((a,i)=>{
        a.rotation.y=reduced?0:Math.sin(p*2+i*.4)*.35;
        this.scratchB.copy(a.position);
        const pt=r.root.localToWorld(this.scratchB);a.visible=c.y-this.ground(pt.x,pt.z)>.1;
        const tail=a.children[1];if(tail)tail.rotation.y=reduced?0:Math.sin(p*10+i)*.35;
      });
    }else{
      const shell=r.subject==='hermit';
      r.parts.forEach((a,i)=>{
        if(shell&&i===8){a.rotation.z=reduced?0:Math.sin(p*1.3)*.08;return;}
        a.rotation.y=c.action==='shell'?(.6*(i<4?1:-1)):reduced?0:Math.sin(p*8+i*Math.PI)*.22;
      });
    }
  }
  private buildResidents():void{
    const p=this.layout.points;
    const specs:[string,SoyaPoint|undefined,number][]=[['haneul',p.L,0x579b93],['iseul',p.W,0x769456],['sandeul',p.C,0x89a8ac],['byeolha',p.S,0x355a70]];
    for(const [id,point,color] of specs){
      if(!point)continue;
      const pos=this.validNear(point,id==='sandeul'&&this.layout.gameOnlyExtensions?4.5:1.9);if(!pos)continue;
      const root=new THREE.Group(),head=this.group(root,0,1.38,0);
      const bodyBatch=new SoyaBatch();
      bodyBatch.sphere(.24,.34,.14,0,.96,0,color);
      for(const s of [-1,1]){bodyBatch.box(.125,.62,.14,s*.11,.40,0,0x586770);bodyBatch.box(.145,.12,.24,s*.11,.06,.043,C.beam);}
      bodyBatch.box(.18,.13,.035,0,.98,.148,C.cream);
      if(id==='sandeul')bodyBatch.box(.38,.42,.045,0,.82,.145,0xd6c8b3);
      const bm=bodyBatch.finish(this.opaqueMat,'sy-resident-body');this.geos.add(bm.geometry);root.add(bm);
      const headBatch=new SoyaBatch();
      headBatch.sphere(.16,.20,.16,0,0,0,0xe2b790);
      headBatch.sphere(.175,.11,.169,0,.11,-.018,0x4c4139);
      for(const s of [-1,1])headBatch.sphere(.017,.022,.013,s*.062,.022,.14,0x263a38,8);
      if(id==='iseul'){headBatch.sphere(.25,.033,.25,0,.12,0,0x77945b);headBatch.sphere(.17,.115,.17,0,.17,0,0x77945b);}
      const hm=headBatch.finish(this.opaqueMat,'sy-resident-head');this.geos.add(hm.geometry);head.add(hm);
      const arms=([-1,1] as const).map(s=>{
        const arm=this.group(root,s*.24,1.13,0),ab=new SoyaBatch();
        ab.beam([0,0,0],[s*.05,-.32,.018],.075,color);
        ab.sphere(.064,.067,.063,s*.05,-.33,.018,0xe2b790);
        const am=ab.finish(this.opaqueMat,'sy-resident-arm');this.geos.add(am.geometry);arm.add(am);
        return arm;
      }) as [Group,Group];
      root.position.set(pos.x,pos.y,pos.z);this.root.add(root);
      this.residents.push({root,head,arms,id,position:pos,target:pos,path:[],index:0});
    }
    const cat=this.placeFrame(p.L.x+1.7,p.L.z-2.85);
    if(cat){cat.elements[13]+=.04;this.pet(cat,true);}
    if(p.C){const dog=this.placeFrame(p.C.x+2.1,p.C.z+(this.layout.gameOnlyExtensions?5:.9));if(dog)this.pet(dog,false);}
  }
  private pet(frame:THREE.Matrix4,cat:boolean):void{
    const b=this.staticBatch;
    b.sphere(.13,.15,.25,0,.18,0,cat?0xf1e6d1:0xc89963,12,frame);
    b.sphere(.13,.12,.13,0,.27,.20,cat?0xeab97d:0xc89963,12,frame);
    for(const s of [-1,1]){
      b.put(new THREE.ConeGeometry(.05,.12,3),cat?0x51463f:0x9e744a,frame,s*.09,.37,.2);
      b.sphere(.015,.017,.014,s*.05,.29,.31,C.ink,8,frame);
      for(const z of [-.13,.13])b.sphere(.045,.080,.055,s*.085,.08,z,0xfff5da,8,frame);
    }
    b.beam([0,.19,-.19],[.11,.30,-.40],.031,cat?0x4d4842:0xc99b63,frame);
    if(cat)b.sphere(.086,.056,.11,.088,.24,-.015,0x504a43,12,frame);
    else b.box(.16,.055,.025,0,.22,.30,C.sky,frame);
  }
  private validNear(p:SoyaPoint,offset:number):SoyaPoint|null{
    for(const [dx,dz] of [[offset,0],[-offset,0],[0,-offset],[0,offset]]){
      const x=p.x+dx,z=p.z+dz,y=this.ground(x,z);
      if(y>4.15&&Number.isFinite(y))return {x,y,z};
    }
    return null;
  }
  private updateResidents(hour:number,dt:number,reduced:boolean):void{
    for(const r of this.residents){
      if(r.id==='haneul'){
        const want=hour>=10&&hour<17?'D':'L';
        const route=this.layout.routes.find(a=>a.from==='L'&&a.to==='D'||a.from==='D'&&a.to==='L');
        const dest=this.validNear(this.layout.points[want],2.0);
        if(dest&&Math.hypot(dest.x-r.target.x,dest.z-r.target.z)>.5&&route){
          const path=route.from===want?[...route.points].reverse():[...route.points];
          r.target=dest;r.path=[...path,dest].filter(p=>this.ground(p.x,p.z)>4.1);r.index=0;
        }
      }
      const dest=r.path[r.index];
      let walking=false;
      if(dest){
        const dx=dest.x-r.position.x,dz=dest.z-r.position.z,d=Math.hypot(dx,dz);
        if(d<=.06)r.index++;
        else{
          const step=Math.min(d,dt*.8);const x=r.position.x+dx/d*step,z=r.position.z+dz/d*step,y=this.ground(x,z);
          if(Number.isFinite(y)&&y>4.1){r.position={x,z,y};r.root.rotation.y=Math.atan2(dx,dz);walking=true;}
        }
      }
      r.root.position.set(r.position.x,r.position.y,r.position.z);
      const swing=reduced?0:walking?Math.sin(this.time*7)*.18:Math.sin(this.time*.9)*.035;
      r.arms[0].rotation.x=swing;r.arms[1].rotation.x=-swing;r.head.rotation.y=reduced?0:Math.sin(this.time*.8)*.04;
    }
  }
  /** Update only confirmed saved camp placement. The ground transform is the
   * same one used when validating the editor's footprint. */
  setCamp(memory:CampMemory):void{
    const center=this.layout.gameOnlyExtensions?this.layout.points.C:undefined;
    if(!center||!this.layout.radii.C)return;
    const key=JSON.stringify(memory.items);if(this.campKey===key)return;this.campKey=key;
    if(this.campMesh){this.campMesh.removeFromParent();this.campMesh.geometry.dispose();this.campMesh=null;}
    const {placed}=restoreCamp(memory,translatedCampGround(this.ground,center));
    if(!placed.length)return;
    const batch=new SoyaBatch(),floor=placed.filter((i):i is Extract<CampItem,{kind:'floor'}>=>i.kind==='floor');
    const frames=new Map<string,THREE.Matrix4>();
    for(const item of floor){
      const x=center.x+item.u4/4,z=center.z+item.v4/4,y=this.ground(x,z);
      const f=makeFrame(x,y,z,-item.turn*Math.PI/12);frames.set(item.id,f);
      if(item.id==='tent'){
        batch.box(2.37,.095,1.55,0,.047,0,0x746b58,f);
        const roof=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([
          -1.18,.10,-.75, 0,1.36,-.75, -1.18,.10,.75,
          -1.18,.10,.75, 0,1.36,-.75, 0,1.36,.75,
          0,1.36,-.75, 1.18,.10,-.75, 0,1.36,.75,
          0,1.36,.75, 1.18,.10,-.75, 1.18,.10,.75,
          -1.18,.10,-.75, 1.18,.10,-.75,0,1.36,-.75,
        ],3));roof.computeVertexNormals();
        batch.put(roof,0x91a981,f);batch.beam([-1.17,.1,.74],[0,1.36,.74],.024,C.beam,f);
        batch.beam([1.17,.1,.74],[0,1.36,.74],.024,C.beam,f);
        batch.box(.72,.05,.54,0,.125,.43,0xd6bd94,f);
      }else if(item.id==='chair'){
        for(const x of [-.28,.28])for(const z of [-.27,.27])batch.beam([x,0,z],[x,.42,z*.7],.023,C.beam,f);
        batch.box(.59,.055,.56,0,.44,0,C.sky,f);
        batch.box(.56,.46,.055,0,.70,-.27,0x81b9b7,f,-.10);
      }else if(item.id==='mat'){
        batch.box(1.39,.035,1.79,0,.032,0,0xd9ad73,f);
        for(let i=-2;i<=2;i++)batch.box(.055,.012,1.76,i*.24,.052,0,C.cream,f);
      }else{
        for(const x of [-.39,.39])for(const z of [-.25,.25])batch.box(.065,.55,.065,x,.275,z,C.beam,f);
        batch.box(.91,.08,.63,0,.58,0,C.wood,f);
      }
    }
    const table=frames.get('table');
    if(table){
      if(placed.some(i=>i.id==='lantern')){batch.cone(.12,.14,.08,-.25,.67,0,C.beam,8,table);batch.cone(.095,.095,.23,-.25,.825,0,0xffd787,8,table);batch.cone(.04,.13,.09,-.25,.98,0,C.beam,8,table);}
      if(placed.some(i=>i.id==='radio')){batch.box(.29,.19,.19,.25,.715,0,0x536a6d,table);batch.box(.18,.10,.02,.22,.72,.104,C.cream,table);batch.beam([.37,.8,0],[.43,1.05,0],.009,C.ink,table);}
    }
    const tent=frames.get('tent');
    if(tent&&placed.some(i=>i.id==='binoculars'&&i.mount==='tent')){
      for(const x of [-.045,.045])batch.cone(.035,.045,.12,x,.18,.58,C.ink,8,tent,Math.PI/2);
    }
    if(this.layout.points.S){
      const star=this.layout.points.S,t=placed.find(i=>i.id==='telescope'&&i.kind==='fixed');
      if(t&&t.kind==='fixed'){
        const f=makeFrame(star.x,star.y,star.z+1.8,-t.turn*Math.PI/12);
        for(const x of [-.30,.30])batch.beam([x,.04,0],[0,1.02,0],.028,C.beam,f);
        batch.beam([0,.04,.38],[0,1.02,0],.028,C.beam,f);batch.cone(.105,.12,.76,0,1.18,0,C.sky,12,f,Math.PI/3);
      }
    }
    // The tent's two-sided cloth and all equipment use one vertex-coloured draw.
    this.campMesh=batch.finish(this.pathMat,'sy-confirmed-camp');this.root.add(this.campMesh);
  }
  /** Same displayed artifact on both physical boards using one shared material. */
  setBoard(texture:THREE.Texture|null):void{
    this.boardTexture=texture;
    const prev=this.boardMat;
    this.boardMat=texture?new THREE.MeshStandardMaterial({map:texture,roughness:.9}):null;
    const mat=this.boardMat??this.material(0xf6edd4);
    for(const sheet of this.boardSheets)sheet.material=mat;
    prev?.dispose();
  }
  private updateTracks(tracks:readonly Track[]):void{
    const n=Math.min(MAX_TRACKS,tracks.length);
    this.trackMesh.count=n;
    this.trackMesh.visible=n>0;
    if(n===0)return;
    const arr=this.trackAlpha.array as Float32Array;
    for(let i=0;i<n;i++){
      const p=tracks[i];
      this.scratchN.set(this.ground(p.x-.035,p.z)-this.ground(p.x+.035,p.z),.07,this.ground(p.x,p.z-.035)-this.ground(p.x,p.z+.035)).normalize();
      this.scratchQ.setFromUnitVectors(UP,this.scratchN);
      this.scratchQ2.setFromAxisAngle(UP,p.yaw);
      this.scratchQ.multiply(this.scratchQ2);
      this.scratchM.set(p.x,p.y,p.z);
      this.scratchMat.compose(this.scratchM,this.scratchQ,this.scratchS);
      this.trackMesh.setMatrixAt(i,this.scratchMat);
      arr[i]=p.opacity;
    }
    this.trackMesh.instanceMatrix.needsUpdate=true;
    this.trackAlpha.needsUpdate=true;
  }
  get exhibitionTexture():THREE.Texture|null{return this.boardTexture;}
  update(ecology:SoyaEcology,hour:number,reducedMotion=false,dt=0,season='summer'):void{
    this.time+=Math.min(.25,Math.max(0,dt));
    if(this.sky){const light=starLighting(hour);this.sky.visible=light.brightness>.001;(this.sky.material as THREE.PointsMaterial).opacity=light.brightness;}
    this.poseBird(this.bird,ecology.bird,ecology.tracks,reducedMotion);
    this.aliveIds.clear();
    for(const c of ecology.life){
      this.aliveIds.add(c.id);
      let r=this.life.get(c.id);if(!r){r=this.makeLife(c);this.root.add(r.root);this.life.set(c.id,r);}
      this.poseLife(r,c,reducedMotion);
    }
    for(const [id,r] of this.life)if(!this.aliveIds.has(id))r.root.visible=false;
    this.updateTracks(ecology.tracks);
    this.updateResidents(hour,Math.min(.25,dt),reducedMotion);
    if(season!==this.lastSeason){
      const colors:Record<string,number>={spring:0x71916e,summer:C.green,autumn:0xa79963,winter:0x678279};
      if(this.pineNeedleMesh)this.pineNeedleMesh.material=this.seasonMaterial(colors[season]??C.green);
      this.lastSeason=season;
    }
  }
  dispose():void{
    this.root.removeFromParent();
    this.campMesh?.geometry.dispose();this.campMesh=null;
    if(this.sky){(this.sky.material as THREE.Material).dispose();this.sky=null;}
    this.staticBatch.dispose();this.pathBatch.dispose();this.pineBatch.dispose();
    const all=new Set<THREE.Material>([this.opaqueMat,this.pathMat,this.trackMat]);
    if(this.boardMat)all.add(this.boardMat);
    this.root.traverse(o=>{
      if(o instanceof THREE.Mesh){
        for(const m of Array.isArray(o.material)?o.material:[o.material])all.add(m);
      }
    });
    for(const m of this.mat.values())all.add(m);
    for(const m of this.seasonMats.values())all.add(m);
    for(const g of this.geos)g.dispose();
    for(const m of all)m.dispose();
    for(const t of this.textures)t.dispose();
    this.trackMesh.dispose();
    this.root.clear();this.mat.clear();this.seasonMats.clear();this.geos.clear();this.textures.clear();this.life.clear();this.residents=[];
    this.boardMat=null;this.boardTexture=null;this.pineNeedleMesh=null;this.boardSheets=[];
  }
}
