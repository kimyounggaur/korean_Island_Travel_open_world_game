import { DEOKJEOK_COPY } from "../ui/deokjeok-wardrobe-copy";
/** D-6: no physics changes. Decorations have their own resources and track the actual
 * GLB parent sockets, so LOD switches, form animation, photo hiding and late model
 * replacement preserve the existing boat behavior. */
import * as THREE from 'three';
import { DEFAULT_FLAG, FLAG_COLORS, flagKey, type FlagDesign } from '../deokjeok/flag';
import { APPEARANCE_OPTIONS, defaultAppearance, normalizeBoatName, type Appearance } from '../deokjeok/wardrobe';

import { drawTravelFlag } from '../archipelago/flag-travel';
import type { PotTravelPattern } from '../mungap/travel-pattern';

type Resource={dispose():void};
type ColorArea='hull'|'roof'|'deck';
type GeometryEdit={mesh:THREE.Mesh;original:THREE.BufferGeometry;area:ColorArea;mask:Uint8Array;base:Float32Array};
const paint=(a:Appearance,key:ColorArea)=> APPEARANCE_OPTIONS[key].find(c=>c.id===a[key])?.color??null;
const iv=new THREE.Color('#F4EFE4'), light=new THREE.Color('#FDF6DF');
const isMesh=(x:THREE.Object3D):x is THREE.Mesh=>(x as THREE.Mesh).isMesh===true;
const materials=(m:THREE.Mesh)=>Array.isArray(m.material)?m.material:[m.material];
function nameUnder(o:THREE.Object3D,pattern:RegExp):boolean{
  for(let n:THREE.Object3D|null=o;n;n=n.parent)if(pattern.test(n.name))return true;
  return false;
}
function shadeRatio(r:number,g:number,b:number,c:THREE.Color):boolean {
  // Source is authored in linear vertex colors as a fixed pigment multiplied
  // by per-vertex weathering. Match that pigment instead of shared Paint.
  const u=r/Math.max(c.r,.001),v=g/Math.max(c.g,.001),w=b/Math.max(c.b,.001);
  return Math.max(u,v,w)-Math.min(u,v,w)<.006&&u>.12&&u<=1.01;
}
function editableArea(m:THREE.Mesh):ColorArea|null {
  const mats=materials(m);
  if(mats.length!==1)return null;
  const name=mats[0].name;
  if(name==='Paint'&&nameUnder(m,/^(Launch|BowTip|Hydrofoil)[012]$/))return 'hull';
  if(name==='Paint'&&nameUnder(m,/^(Roof0|CabinTop1)$/))return 'roof';
  if(name==='Enamel'&&nameUnder(m,/^Survey2$/))return 'roof';
  if(name==='Timber'&&nameUnder(m,/^Launch[01]$/))return 'deck';
  return null;
}
function getMask(m:THREE.Mesh,area:ColorArea):{mask:Uint8Array;base:Float32Array}|null {
  const pos=m.geometry.getAttribute('position'), colors=m.geometry.getAttribute('color');
  if(!pos||!colors||colors.itemSize<3||pos.count!==colors.count)return null;
  const mask=new Uint8Array(pos.count), base=new Float32Array(pos.count*3);
  let count=0;
  for(let i=0;i<pos.count;i++){
    const r=colors.getX(i),g=colors.getY(i),b=colors.getZ(i);
    base.set([r,g,b],i*3);
    const y=pos.getY(i);
    let yes=false;
    if(area==='hull')yes=shadeRatio(r,g,b,iv);
    if(area==='roof'){
      if(nameUnder(m,/^Roof0$/))yes=shadeRatio(r,g,b,light);
      else if(nameUnder(m,/^CabinTop1$/))yes=y>=.835&&shadeRatio(r,g,b,light);
      else yes=y>=2.065&&y<=2.23&&shadeRatio(r,g,b,iv);
    }
    if(area==='deck')yes=y<.61;
    if(yes){mask[i]=1;count++;}
  }
  return count?{mask,base}:null;
}
function createFlagMap(flag:FlagDesign, width=420, height=200, side=false, pattern?:PotTravelPattern|null):THREE.Texture|null {
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas'); canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  // On the foil a single-colour motif is stamped rather than hanging cloth.
  if(side){
    const design={...flag,shape:'rect',placement:'center',trim:'plain',stitchRef:null} as const;
    drawTravelFlag(ctx,design,pattern);
    const image=ctx.getImageData(0,0,width,height),p=image.data;
    const hex=FLAG_COLORS[flag.base].slice(1);
    const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
    for(let i=0;i<p.length;i+=4){
      const chroma=Math.abs(p[i]-rgb[0])+Math.abs(p[i+1]-rgb[1])+Math.abs(p[i+2]-rgb[2]);
      // Preserve stamp silhouette, remove cloth colour. Use the chosen ink contrast.
      if(chroma<36)p[i+3]=0;
    }
    ctx.putImageData(image,0,0);
  }else drawTravelFlag(ctx,flag,pattern);
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  tex.minFilter=THREE.LinearMipmapLinearFilter; tex.magFilter=THREE.LinearFilter;
  return tex;
}
export const makeDecorationFlagTexture=(flag:FlagDesign)=>createFlagMap(flag);
const clothVisible=(p:number)=>p<.15;
function plateNameTexture(name:string,appearance:Appearance):THREE.Texture|null {
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');canvas.width=304;canvas.height=128;
  const c=canvas.getContext('2d');if(!c)return null;
  const dark=appearance.nameplate==='walnut'||appearance.nameplate==='original';
  c.fillStyle=appearance.nameplate==='walnut'?'#633E2A':appearance.nameplate==='oak'?'#D1A779':'#2D6265';
  c.fillRect(0,0,304,128);
  if(appearance.nameplate!=='original'){
    c.globalAlpha=.18;
    for(let y=3;y<128;y+=7){c.strokeStyle=y%3===0?'#FFF5D0':'#50331B';c.beginPath();c.moveTo(0,y);c.bezierCurveTo(90,y+5,208,y-5,304,y+1);c.stroke();}
    c.globalAlpha=1;
  }
  c.strokeStyle=dark?'#FFE8B6':'#604125';c.lineWidth=4;c.strokeRect(7,7,290,114);
  c.fillStyle=dark?'#FFF3D2':'#2C241B';c.textAlign='center';c.textBaseline='middle';
  let size=42;c.font=`600 ${size}px sans-serif`;
  const text=normalizeBoatName(name)||DEOKJEOK_COPY.boat_decoration_01;
  while(c.measureText(text).width>270&&size>24){size--;c.font=`600 ${size}px sans-serif`;}
  c.fillText(text,152,66,270);
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}
/** Effective pose is exactly the same as BoatFormPose under reduced motion. */
export function decorationPose(p:number,calm:boolean){
  const pose=calm?Number(p>.5):THREE.MathUtils.clamp(p,0,1);
  return {pose,cloth:clothVisible(pose),fold:THREE.MathUtils.clamp((.15-pose)/.05,0,1),decal:pose>=.15};
}
export class BoatDecoration {
  private model?:THREE.Object3D;
  private key='';
  private readonly overlays:THREE.Object3D[]=[];
  private readonly resources:Resource[]=[];
  private readonly edits:GeometryEdit[]=[];
  private readonly cloths:THREE.Mesh[]=[];
  private readonly decals:THREE.Object3D[]=[];
  private readonly roofOrnaments:THREE.Group[]=[];
  private readonly flagsUV=new THREE.Vector2();
  constructor(readonly boat:THREE.Group){}
  private own<T extends Resource>(r:T):T{this.resources.push(r);return r;}
  private attach<T extends THREE.Object3D>(p:THREE.Object3D,o:T):T{
    p.add(o);this.overlays.push(o);return o;
  }
  private clearVisuals(){
    for(const mesh of this.overlays)mesh.removeFromParent();
    this.overlays.length=0;this.cloths.length=0;this.decals.length=0;this.roofOrnaments.length=0;
    for(const e of this.edits)e.mesh.geometry=e.original;
    this.edits.length=0;
    for(const r of this.resources)r.dispose();
    this.resources.length=0;
  }
  private recolor(model:THREE.Object3D,a:Appearance){
    model.traverse(n=>{
      if(!isMesh(n))return;
      const area=editableArea(n);
      if(!area)return;
      const tint=paint(a,area);if(!tint)return;
      const info=getMask(n,area);if(!info)return;
      const original=n.geometry, geometry=this.own(original.clone());
      const arr=info.base.slice(), pos=geometry.getAttribute('position');
      const color=new THREE.Color(tint);
      for(let i=0;i<info.mask.length;i++){
        if(!info.mask[i])continue;
        const o=i*3, r=arr[o],g=arr[o+1],b=arr[o+2];
        let shade=(r*.213+g*.715+b*.072);
        if(area==='hull')shade=r/iv.r;
        else if(area==='roof')shade=Math.min(1,r/(nameUnder(n,/^Survey2$/)?iv.r:light.r));
        else shade=THREE.MathUtils.clamp(shade/.35,.48,1.1);
        if(area==='roof'&&a.roof==='wood')shade*=.88+.12*Math.sin(pos.getX(i)*43+Math.sin(pos.getZ(i)*3));
        arr[o]=THREE.MathUtils.clamp(color.r*shade,0,1);
        arr[o+1]=THREE.MathUtils.clamp(color.g*shade,0,1);
        arr[o+2]=THREE.MathUtils.clamp(color.b*shade,0,1);
      }
      geometry.setAttribute('color',new THREE.BufferAttribute(arr,3));
      n.geometry=geometry;
      this.edits.push({mesh:n,original,area,...info});
    });
  }
  private addFlag(model:THREE.Object3D,flag:FlagDesign,pattern?:PotTravelPattern|null){
    const texture=createFlagMap(flag,420,200,false,pattern), decal=createFlagMap(flag,256,124,true,pattern);
    if(texture)this.own(texture);if(decal)this.own(decal);
    const material=this.own(new THREE.MeshStandardMaterial({color:texture?0xffffff:FLAG_COLORS[flag.base],map:texture,transparent:!!texture,alphaTest:.12,side:THREE.DoubleSide,roughness:.88}));
    const flagGeom=()=>{
      const g=this.own(new THREE.PlaneGeometry(.42,.2,10,4));g.translate(.21,0,0);return g;
    };
    const flagAt=(parent:THREE.Object3D,x:number,y:number,z:number)=>{
      const mesh=new THREE.Mesh(flagGeom(),material);mesh.name='DJ_Cloth';mesh.position.set(x,y,z);
      this.attach(parent,mesh);this.cloths.push(mesh);
    };
    for(const n of ['Mast0','Mast1']){
      const p=model.getObjectByName(n);
      if(p)flagAt(p,.05,.58,.02);
    }
    const far=model.getObjectByName('Survey2');
    if(far)flagAt(far,.05,2.78,.75);
    const decalMat=this.own(new THREE.MeshStandardMaterial({color:decal?0xffffff:FLAG_COLORS[flag.base],map:decal,transparent:!!decal,alphaTest:.1,side:THREE.DoubleSide,roughness:.85,polygonOffset:true,polygonOffsetFactor:-1}));
    // Fit the known outer chine quad; the panel itself owns the transformation.
    for(const [side,name] of [[-1,'SidePanelL0'],[1,'SidePanelR0']] as const){
      const p=model.getObjectByName(name);if(!p)continue;
      const geom=this.own(new THREE.BufferGeometry());
      const vertices:number[]=[],uv:number[]=[];
      for(const [z,t,u,v] of [[-.32,.73,0,0],[.32,.73,1,0],[-.32,.17,0,1],[.32,.17,1,1]]){
        const k=(z+.96)/1.84,edgeX=1.07+k*.02+.15,edgeY=.66-k*.02-.05;
        vertices.push(side*(edgeX-.045*t-1.07+.003),edgeY-.11*t-.66,z);uv.push(side===1?u:1-u,v);
      }
      geom.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geom.setIndex([0,1,2,2,1,3]);geom.computeVertexNormals();
      const mesh=new THREE.Mesh(geom,decalMat);mesh.name='DJ_FoilMark';this.attach(p,mesh);this.decals.push(mesh);
    }
    // Medium/far model intentionally has no separate chine geometry. Use the
    // existing hull surface (y=.45–.52), not an unattached plate at the absent socket.
    for(const n of ['Launch1','Launch2']){
      const p=model.getObjectByName(n);if(!p)continue;
      for(const side of [-1,1]){
        const geom=this.own(new THREE.BufferGeometry()),vertices:number[]=[],uv:number[]=[];
        for(const [z,y,u,v] of [[-.30,.41,0,0],[.30,.41,1,0],[-.30,.52,0,1],[.30,.52,1,1]]){
          const x=1.143*(.935+(y-.135)/(.715-.135)*.065);
          vertices.push(side*(x+.004),y,z);uv.push(side===1?u:1-u,v);
        }
        geom.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
        geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geom.setIndex([0,1,2,2,1,3]);geom.computeVertexNormals();
        const m=new THREE.Mesh(geom,decalMat);m.name='DJ_FoilMark';this.attach(p,m);this.decals.push(m);
      }
    }
  }
  private details(model:THREE.Object3D,a:Appearance){
    if(a.nameplate!=='original'||a.name){
      const tex=plateNameTexture(a.name,a);if(tex)this.own(tex);
      const mat=this.own(new THREE.MeshStandardMaterial({map:tex,color:tex?0xffffff:0x9a784b,roughness:.89}));
      const edge=this.own(new THREE.MeshStandardMaterial({color:a.nameplate==='walnut'?0x633e2a:a.nameplate==='oak'?0xd1a779:0x2d6265,roughness:.86}));
      for(const name of ['Launch0','Launch1']){
        const p=model.getObjectByName(name);if(!p)continue;
        const g=new THREE.Group();g.name='DJ_Nameplate';g.position.set(.171,.958,1.468);
        g.add(new THREE.Mesh(this.own(new THREE.BoxGeometry(.38,.16,.018)),edge));
        const face=new THREE.Mesh(this.own(new THREE.PlaneGeometry(.374,.154)),mat);face.position.z=.010;g.add(face);this.attach(p,g);
      }
    }
    if(a.rope!=='original'){
      const mat=this.own(new THREE.MeshStandardMaterial({color:0xc8a46f,roughness:.94}));
      const mountMat=this.own(new THREE.MeshStandardMaterial({color:0x715238,roughness:.95}));
      for(const [name,y,z]of [['Roof0',.132,.616],['CabinTop1',.974,.62]] as const){
        const p=model.getObjectByName(name);if(!p)continue;
        const g=new THREE.Group();g.name='DJ_Knot';g.position.set(-.54,y,z);
        const base=new THREE.Mesh(this.own(new THREE.BoxGeometry(.15,.006,.15)),mountMat);base.position.y=.003;g.add(base);
        const geo=this.own(new THREE.TorusGeometry(.045,.012,8,22));
        const rings=a.rope==='coil'?3:2;
        for(let i=0;i<rings;i++){
          const m=new THREE.Mesh(geo,mat);m.rotation.x=Math.PI/2;
          m.position.y=.019+i*.019;m.position.x=a.rope==='double'?(i-.5)*.045:0;g.add(m);
        }
        this.attach(p,g);this.roofOrnaments.push(g);
      }
    }
    if(a.lamp!=='off'){
      const tint=a.lamp==='amber'?0xffbe70:0xffe6b7;
      const mat=this.own(new THREE.MeshStandardMaterial({color:tint,emissive:tint,emissiveIntensity:.36,roughness:.9}));
      // Ambient strips below the windows only; never repurpose navigation lamp materials.
      for(const n of ['CabinTop0','CabinTop1']){
        const p=model.getObjectByName(n);if(!p)continue;
        for(const s of [-1,1]){
          const m=new THREE.Mesh(this.own(new THREE.BoxGeometry(.008,.055,.42)),mat);
          m.name='DJ_CabinLamp';m.position.set(s*.751,.135,.32);this.attach(p,m);
        }
      }
    }
  }
  update(appearance:Appearance=defaultAppearance(),flag:FlagDesign|null=null,p=0,calm=false,time=0,pattern?:PotTravelPattern|null){
    const model=this.boat.children.find(c=>!!c.getObjectByName('LOD0'));
    if(!model){
      if(this.model){this.clearVisuals();this.model=undefined;this.key='';}
      return;
    }
    const key=JSON.stringify(appearance)+'|'+(flag?flagKey(flag)+'|'+JSON.stringify(pattern??null):'');
    if(model!==this.model||key!==this.key){
      this.clearVisuals();this.model=model;this.key=key;
      this.recolor(model,appearance);
      if(flag)this.addFlag(model,flag,pattern);
      this.details(model,appearance);
    }
    const pose=decorationPose(p,calm);
    for(const cloth of this.cloths){
      cloth.visible=pose.cloth;
      cloth.scale.set(Math.max(.02,pose.fold),1,1);
      if(!cloth.visible)continue;
      const pos=cloth.geometry.getAttribute('position'),uv=cloth.geometry.getAttribute('uv');
      for(let i=0;i<pos.count;i++){
        this.flagsUV.set(uv.getX(i),uv.getY(i));
        const u=this.flagsUV.x;
        pos.setZ(i,calm?0:.054*u*Math.sin(time*3+u*7));
      }
      pos.needsUpdate=true;
    }
    for(const d of this.decals)d.visible=pose.decal;
    for(const d of this.roofOrnaments){
      d.visible=pose.pose<.15;
      d.scale.setScalar(Math.max(.02,pose.fold));
    }
  }
  dispose(){this.clearVisuals();this.key='';this.model=undefined;}
}
/** Reuse the exact flag map without relying on a glTF/DOM loader in pure code. */
export function defaultDecorationFlag():FlagDesign{return {...DEFAULT_FLAG};}
