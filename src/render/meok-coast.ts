import * as THREE from 'three';
import type { Heightfield, HeightfieldMeta } from '../world/heightfield';

/** Surface-only treatment for the protected island. The original terrain, water
 * depth, navigation and skyline used by observation are unchanged. */
export const MEOK_COAST = Object.freeze({ x: 88, z: 744, radiusX: 100, radiusZ: 135 });
export function hasMeokCoast(meta: Pick<HeightfieldMeta,'source'|'name'|'size'>): boolean {
  return meta.source === 'assets/terrain/deokjeok.outline.json' && meta.size === 4000;
}

export function meokCoastFactor(x:number,z:number):number {
  const q=Math.hypot((x-MEOK_COAST.x)/MEOK_COAST.radiusX,(z-MEOK_COAST.z)/MEOK_COAST.radiusZ);
  const t=Math.max(0,Math.min(1,(q-.84)/.24));
  return 1-t*t*(3-2*t);
}

export interface MeokRelief {
  x:number;z:number;y:number;
  /** Unit tangent along the existing shoreline (no geometry displacement). */
  tx:number;tz:number;
}

/** Pick an east-facing low coastal slope from the original game heightfield.
 * View-dependent game art, never a survey of an actual cave or landing site.
 * No heightfield writes and no candidate for any other terrain. */
export function planMeokRelief(hf:Heightfield):MeokRelief|null {
  if(!hasMeokCoast(hf.meta))return null;
  const grid=hf.size/(hf.n-1), half=hf.size/2;
  const minX=Math.max(1,Math.ceil((MEOK_COAST.x-MEOK_COAST.radiusX+half)/grid));
  const maxX=Math.min(hf.n-2,Math.floor((MEOK_COAST.x+MEOK_COAST.radiusX+half)/grid));
  const minZ=Math.max(1,Math.ceil((MEOK_COAST.z-MEOK_COAST.radiusZ+half)/grid));
  const maxZ=Math.min(hf.n-2,Math.floor((MEOK_COAST.z+MEOK_COAST.radiusZ+half)/grid));
  let best:MeokRelief|null=null,score=0;
  for(let j=minZ;j<=maxZ;j++)for(let i=minX;i<=maxX;i++){
    const x=i*grid-half,z=j*grid-half;
    if(meokCoastFactor(x,z)<.9)continue;
    const k=j*hf.n+i,y=hf.data[k];
    if(y<3||y>8)continue;
    const dx=(hf.data[k+1]-hf.data[k-1])/(2*grid);
    const dz=(hf.data[k+hf.n]-hf.data[k-hf.n])/(2*grid);
    const slope=Math.hypot(dx,dz);
    // The designated sea observation corridor is to the east.
    if(slope<.35||dx>=-.20)continue;
    const candidate=slope*(.45-.55*dx/slope);
    if(candidate<=score)continue;
    score=candidate;best={x,z,y,tx:-dz/slope,tz:dx/slope};
  }
  return best;
}

export const MEOK_COAST_GLSL = `
uniform float uMeokCoast;
float meokCoast(vec2 p){
  return uMeokCoast*(1.-smoothstep(.84,1.08,length((p-vec2(${MEOK_COAST.x}.,${MEOK_COAST.z}.))/vec2(${MEOK_COAST.radiusX}.,${MEOK_COAST.radiusZ}.))));
}`;

/** Material-only relief: three distinct rock surfaces and an arch-like
 * shadow on a slope. The arch is paint on the existing terrain mesh;
 * there is no hole, passage, trigger, collision object or changed silhouette. */
export const MEOK_RELIEF_GLSL = `
uniform vec4 uMeokCave;
uniform vec2 uMeokTangent;
float meokArch(vec3 w,float cliff,float bank){
  vec2 d=w.xz-uMeokCave.xy;
  float across=dot(d,uMeokTangent);
  float inward=dot(d,vec2(-uMeokTangent.y,uMeokTangent.x));
  float y=w.y-uMeokCave.z;
  float ax=across/8.4;
  float ay=(y+2.)/4.4;
  // A rounded crown over narrowing low jambs; noisy rim prevents a perfect stamp.
  float arch=max(length(vec2(ax,max(ay,0.)))-1.,-ay-.72);
  arch+=(bank-.5)*.16;
  float nearFace=1.-smoothstep(9.,15.,abs(inward));
  return uMeokCave.w*nearFace*smoothstep(.01,.09,cliff)*(1.-smoothstep(-.14,.23,arch));
}
vec3 meokRelief(vec3 w,vec2 p,float px,float bank,float cliff,float mottle){
  float detail=1.-smoothstep(.55,2.3,px);
  // Fractured plates, thin tilted strata, and water-rounded rock surfaces.
  float plate=nz(vec2(p.x*.29,w.y*.54)+bank*1.8);
  float seams=smoothstep(.73,.98,abs(sin(p.x*.52+p.y*.24+w.y*.68+plate*2.)));
  float stratum=w.y*.62+p.y*.055+p.x*.03+bank*.44;
  float strata=.5+.5*sin(w.y*2.2+p.y*.20+bank*4.);
  float fissure=pow(1.-abs(sin(p.x*.23+p.y*.16+w.y*.08+bank*1.8)),14.)*detail;
  strata=mix(strata,.5+.5*sin(stratum*3.1),.35*detail);
  float pebbles=nz(vec2(p.x*.47,p.y*.62)+w.y*.3);
  vec3 slate=mix(vec3(.095,.125,.14),vec3(.28,.31,.30),plate);
  vec3 bands=mix(vec3(.13,.16,.18),vec3(.39,.39,.33),strata*.72+mottle*.28);
  vec3 roundRock=mix(vec3(.15,.19,.20),vec3(.33,.35,.32),pebbles);
  float types=nz(p*.055);
  vec3 rock=mix(mix(slate,bands,smoothstep(.25,.47,types)),roundRock,smoothstep(.59,.76,types));
  rock*=1.-.31*seams*detail-.18*fissure;
  float cave=meokArch(w,cliff,bank);
  float bounceLight=.27+.13*strata; // reflected dim daylight inside the painted arch
  return mix(rock,mix(vec3(.025,.040,.044),rock*bounceLight,.4),cave*.96);
}`;

/** A distant flock, only cosmetic. No actor, reward, collision or collection.
 * One instanced mesh, bounded animation, and ownership of all GPU resources. */
export class MeokBirds {
  readonly mesh:THREE.InstancedMesh;
  private readonly pose=new THREE.Object3D();
  constructor(){
    const geo=new THREE.BufferGeometry();
    const positions:number[]=[],colors:number[]=[];
    const tri=(a:number[],b:number[],c:number[],tone:number)=>{
      positions.push(...a,...b,...c);
      const color=new THREE.Color(tone);
      for(let i=0;i<3;i++)colors.push(color.r,color.g,color.b);
    };
    // A small gliding silhouette (body, tail and tapered feather tips).
    const bodyFront=[0,.015,-.43],bodyMid=[0,.10,-.02],bodyTail=[0,.015,.36];
    const pale=0xeeeee5,tip=0x465354,beak=0xbb9865,wing=0xbec7c4;
    for(const side of [-1,1]){
      const root=[side*.11,0,.12],elbow=[side*.44,.04,-.01],wrist=[side*.70,.08,.07],end=[side*1.02,.06,.30],sweep=[side*.48,.02,.26];
      tri(bodyFront,root,bodyMid,pale);tri(bodyMid,root,bodyTail,pale);
      tri(root,elbow,sweep,pale);tri(elbow,wrist,sweep,wing);tri(wrist,end,sweep,tip);
      tri(bodyTail,[side*.14,0,.46],[0,0,.38],pale);
      tri(bodyFront,[side*.04,-.005,-.36],[0,0,-.51],beak);
    }
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    const mat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
    this.mesh=new THREE.InstancedMesh(geo,mat,5);
    this.mesh.name='meok-seabirds';
    this.mesh.frustumCulled=false;
    this.update(0,0,{x:450,z:595});
  }
  update(time:number,water:number,camera:{x:number;z:number}){
    this.mesh.visible=Math.hypot(camera.x-MEOK_COAST.x,camera.z-MEOK_COAST.z)<750;
    if(!this.mesh.visible)return;
    for(let i=0;i<5;i++){
      const a=time*.14+i*1.21;
      this.pose.position.set(MEOK_COAST.x+Math.cos(a)*(126+i*5),Math.max(water+5,11)+i*.64+Math.sin(a*2+i)*1.5,MEOK_COAST.z+Math.sin(a)*(153+i*4));
      this.pose.rotation.set(.04*Math.sin(a),-a,Math.sin(time*3+i)*.23);
      this.pose.scale.setScalar(.8+i*.08);
      this.pose.updateMatrix();
      this.mesh.setMatrixAt(i,this.pose.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate=true;
  }
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();(this.mesh.material as THREE.Material).dispose();this.mesh.dispose();}
}
