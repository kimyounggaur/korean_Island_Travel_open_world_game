import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MUNGAP_POINTS, MUNGAP_VIEW } from '../mungap/layout';
import { createPotteryModel, defaultPotteryDesign, potterySoilHeight, validatePotDesign } from '../mungap/pottery';
import { createPlantModel, PLANT_SPECIES, type PlantSpecies } from '../mungap/plants';
import { MUNGAP_SCENE_TEXT } from '../data/mungap-scene';
import { growthStage } from '../mungap/growth';
import type { MungapMemory, MungapPot, MungapPlant } from '../mungap/memory';
import type { PotTravelPattern } from '../mungap/travel-pattern';

/** Stage MG-2: a visual-only, fictional coastal village. Nothing in this module
 * authorizes a landing, changes any physics/route, or marks a gift as found. */
export type MungapSceneSlot = 'fork' | 'bench';
export type MungapPreviewState = 'live' | 'base' | 'gift' | 'reply' | 'proposal';
export type MungapGround = (x: number, z: number) => number;
export interface MungapVisualGift {
  readonly giftId?: string;
  readonly slot: string;
  readonly state: string;
  readonly snapshot?: unknown;
  readonly previousReply?: unknown;
  readonly reply?: unknown;
}
export interface MungapVisualMemory {
  readonly gifts: readonly MungapVisualGift[];
  readonly hiddenSlots?: readonly string[];
  readonly decorLevel?: string;
  readonly pots?: readonly Pick<MungapMemory['pots'][number], 'id'|'location'|'plantId'|'design'|'revision'>[];
  readonly plants?: readonly Pick<MungapMemory['plants'][number], 'id'|'species'|'color'|'seed'>[];
  readonly travelPatterns?: {
    pots: Readonly<Record<string,PotTravelPattern|null>>;
    gifts: Readonly<Record<string,PotTravelPattern|null>>;
  };
}
const SLOTS = ['fork', 'bench'] as const;
const EMPTY_MEMORY: MungapVisualMemory = { gifts: [] };
const VILLAGE_X = MUNGAP_VIEW.x;
const W = MUNGAP_POINTS.W;
export const MUNGAP_SCENE_TARGETS = { fork: MUNGAP_POINTS.F, bench: MUNGAP_POINTS.B } as const;
const C = {
  plaster: 0xeee4ca, lime: 0xf6e9d1, roof: 0x9c5645, roofLight: 0xb36d50,
  roofDark: 0x794d3f, wood: 0x8f6045, cedar: 0xb98656, straw: 0xd8ba80,
  dark: 0x53473b, window: 0x598286, stone: 0x9e9b83, stoneLight: 0xb8af96,
  pine: 0x305e46, pineLight: 0x537e56, leaf: 0x477345, leafLight: 0x80a263,
  grass: 0x6f9560, soil: 0x8e7150, clay: 0xb47948, pink: 0xe77a9b,
  rose: 0xcf537f, cream: 0xfff7df, white: 0xfffdf3, yellow: 0xe7bd5c,
  path: 0xbdaa88,
};
const seed = (initial: number) => {
  let state = initial >>> 0;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 0x1_0000_0000);
};

/** Each cluster is a single vertex-coloured batch, including all local foliage
 * and slats. No per-frame asset allocations or hundreds of tiny draw calls. */
class Batch {
  private readonly parts: THREE.BufferGeometry[] = [];
  put(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number,
      sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0): void {
    geo.scale(sx, sy, sz).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const n = g.getAttribute('position').count;
    const tint = new THREE.Color(color), rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      rgb[i*3] = tint.r; rgb[i*3+1] = tint.g; rgb[i*3+2] = tint.b;
    }
    for (const key of Object.keys(g.attributes)) if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    this.parts.push(g);
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, yaw=0, pitch=0): void {
    this.put(new THREE.BoxGeometry(w, h, d), color, x, y, z, 1,1,1, pitch,yaw);
  }
  rock(x:number,y:number,z:number,w:number,h:number,d:number,color:number,yaw=0):void {
    this.put(new THREE.DodecahedronGeometry(1,0),color,x,y,z,w,h,d,0,yaw);
  }
  bulb(x:number,y:number,z:number,w:number,h:number,d:number,color:number):void {
    this.put(new THREE.IcosahedronGeometry(1,0),color,x,y,z,w,h,d);
  }
  column(x:number,y:number,z:number,top:number,bottom:number,h:number,color:number,segments=8, yaw=0):void {
    this.put(new THREE.CylinderGeometry(top,bottom,h,segments),color,x,y,z,1,1,1,0,yaw);
  }
  finish(material: THREE.Material, name: string): THREE.Mesh {
    const geo = mergeGeometries(this.parts, false);
    this.parts.forEach(p => p.dispose()); this.parts.length = 0;
    if (!geo) throw new Error(`empty mungap batch: ${name}`);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name; mesh.receiveShadow = true; mesh.castShadow = false;
    return mesh;
  }
}
function flowerBed(b:Batch,ground:MungapGround,x:number,z:number,width:number,depth:number,
                   tint:number,initial:number,count=8):void {
  const rng=seed(initial), gy=ground(x,z);
  if (!Number.isFinite(gy)) return;
  for(let i=0;i<count;i++) {
    const px=x+(rng()-.5)*width,pz=z+(rng()-.5)*depth,py=ground(px,pz);
    const s=.29+rng()*.15;
    b.bulb(px,py+s*.45,pz,s*.68,s*.60,s*.58,i%2?C.leaf:C.leafLight);
    // Separate blossom and center silhouette; 40 triangles per flower, with
    // a little variation in height, not glowing navigation-light dots.
    b.bulb(px,py+s*.98,pz,s*.47,s*.175,s*.45,tint);
    if (i%2===0) b.bulb(px,py+s*1.10,pz,s*.12,s*.06,s*.12,C.yellow);
  }
}
function path(b:Batch, ground:MungapGround, a:{x:number;z:number}, c:{x:number;z:number}, width:number):void {
  // Follow the visible terrain only; the route's collision is not altered.
  const dx=c.x-a.x,dz=c.z-a.z,len=Math.hypot(dx,dz),n=Math.max(2,Math.ceil(len));
  const nx=-dz/len*width/2,nz=dx/len*width/2;
  const points:number[]=[];
  const edge=(u:number,s:number)=>{
    const x=a.x+u*dx+nx*s,z=a.z+u*dz+nz*s;
    return [x,ground(x,z)+.035,z];
  };
  for(let i=0;i<n;i++) {
    const aa=edge(i/n,-1),ab=edge(i/n,1),ba=edge((i+1)/n,-1),bb=edge((i+1)/n,1);
    for(const p of [aa,ab,ba,ba,ab,bb]) points.push(...p);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.computeVertexNormals();
  b.put(g,C.path,0,0,0);
}
function tree(b:Batch,ground:MungapGround,x:number,z:number,height:number,initial:number):void {
  const y=ground(x,z),rnd=seed(initial);
  if(!Number.isFinite(y))return;
  b.column(x,y+height*.39,z,.08*height,.14*height,height*.75,C.dark,6);
  // Low, spreading Korean coastal pine silhouette. Crown is never in front
  // of the two focused targets; all tall trees are further inland.
  for(let i=0;i<5;i++){
    const ang=i*2.4,r=(i===0?.1:.24+rnd()*.15)*height;
    b.bulb(x+Math.sin(ang)*r,y+height*(.62+rnd()*.24),z+Math.cos(ang)*r,height*.32,height*.22,height*.28,i%2?C.pine:C.pineLight);
  }
}
/** Low plaster houses with gabled roof, visible wall details facing the sea. */
function house(b:Batch,ground:MungapGround,x:number,z:number,w:number,d:number,h:number,variant:number):void {
  const gy=ground(x,z);
  if(!Number.isFinite(gy))return;
  b.box(x,gy+h*.47,z,w,h,d,variant%2?C.lime:C.plaster);
  b.box(x,gy+.11,z,w+.10,.22,d+.10,C.stone);
  // roof ridge runs in x, the twin sloped planes meet with a ridge cap.
  const roofH=.35*d,overhang=.27,half=d*.5+overhang,slope=Math.atan2(roofH,half);
  const len=Math.hypot(half,roofH),top=gy+h+roofH;
  for(const sign of [-1,1]) {
    b.box(x,top-roofH*.5,z+sign*half*.5,w+.34,.14,len,sign<0?C.roofLight:C.roof,0,sign*slope);
    for(let i=0;i<Math.round(w/.7);i++){
      const xx=x-w*.5+.33+i*.7;
      b.box(xx,top-roofH*.5+.1,z+sign*half*.5,.035,.055,len*.95,C.roofDark,0,sign*slope);
    }
    const tris=new THREE.BufferGeometry();
    const xx=x+sign*w*.5;
    tris.setAttribute('position',new THREE.Float32BufferAttribute(sign<0?[xx,gy+h,z-half,xx,gy+h,z+half,xx,top,z]:[xx,gy+h,z+half,xx,gy+h,z-half,xx,top,z],3));tris.computeVertexNormals();
    b.put(tris,C.plaster,0,0,0);
  }
  b.box(x,top+.045,z,w+.42,.12,.17,C.roofDark);
  const face=z-d*.5-.035;
  const doorX=x+(variant%2?-.7:.6);
  b.box(doorX,gy+.83,face,.73,1.66,.10,C.wood);
  b.box(doorX+.22,gy+.80,face-.06,.075,.07,.06,C.straw);
  const winX=x+(variant%2?.96:-.96);
  b.box(winX,gy+1.27,face,1.06,.91,.105,C.wood);
  b.box(winX,gy+1.27,face-.07,.88,.73,.06,C.window);
  b.box(winX,gy+1.27,face-.11,.045,.73,.04,C.lime);
  b.box(winX,gy+1.27,face-.11,.88,.045,.04,C.lime);
  if(variant===1) {
    // small low awning, the imagined flower house
    b.box(winX,gy+1.89,face-.2,1.22,.09,.5,C.straw);
  } else if(variant===2) {
    for(let i=0;i<3;i++) b.box(x-1+i*.8,gy+.55,face-.2,.48,.14,.40,C.cedar);
  }
}
/** north-facing seating: backrests at +z, so both their silhouettes and empty
 * seats remain legible from the viewing ship. */
function seat(b:Batch,x:number,y:number,z:number,width:number,chair=false):void {
  const d=chair?.48:.61,half=width*.40,top=chair?.96:1.03;
  for(const sx of [-1,1]) {
    b.box(x+sx*half,y+.23,z-d*.35,.105,.46,.105,C.wood);
    b.box(x+sx*half,y+top/2,z+d*.35,.105,top,.105,C.wood);
  }
  for(let i=0;i<4;i++) b.box(x,y+.49,z+(i-1.5)*d/4,width,.10,d/4-.015,C.cedar);
  for(let i=0;i<(chair?3:2);i++) b.box(x,y+.69+i*.12,z+d*.38,width,.10,.075,C.wood);
}
function clayPlanter(b:Batch,x:number,y:number,z:number,r:number,h:number,glaze:number,form:string):void {
  if(form==='square') {
    b.box(x,y+h*.48,z,r*1.65,h*.96,r*1.65,glaze);
    b.box(x,y+h*.90,z,r*1.94,h*.18,r*1.94,glaze);
    b.box(x,y+h+0.006,z,r*1.62,.022,r*1.62,C.soil);
  } else {
    b.column(x,y+h*.51,z,r*.92,r*.74,h*.94,glaze,12);
    b.column(x,y+h*.94,z,r*1.04,r*1.04,h*.13,glaze,12);
    b.column(x,y+h+.006,z,r*.86,r*.86,.018,C.soil,12);
    // Contrast glaze band rather than text painted into the material.
    b.column(x,y+h*.57,z,r*.88,r*.865,h*.055,C.straw,12);
  }
}
function bloom(b:Batch,x:number,y:number,z:number,r:number,tint:number,initial:number):void {
  const rng=seed(initial);
  for(let i=0;i<6;i++){
    const a=i*2.39996,spread=r*(.18+rng()*.66),px=x+Math.cos(a)*spread,pz=z+Math.sin(a)*spread,height=r*(.42+rng()*.46);
    b.bulb(px,y+height*.54,pz,r*.33,r*.22,r*.24,i%2?C.leaf:C.leafLight);
    b.bulb(px,y+height,pz,r*.27,r*.12,r*.24,tint);
    b.bulb(px,y+height+.025,pz,r*.055,r*.030,r*.055,C.yellow);
  }
}
function object(v:unknown):Record<string,unknown> {return v&&typeof v==='object'?v as Record<string,unknown>:{};}
function string(v:unknown,d:string):string {return typeof v==='string'?v:d;}
function giftAppearance(snapshot:unknown) {
  const s=object(snapshot),design=object(s.design);
  return {species:string(s.species,'rugosa'),color:string(s.color,'pink'),seed:typeof s.seed==='number'&&Number.isFinite(s.seed)?s.seed:17,design};
}
function stableFingerprint(snapshot:unknown):string {
  try { const a=giftAppearance(snapshot); return JSON.stringify(a); } catch { return 'default'; }
}

/** Original exact 6°/4:3 framing. Independent from the actual boat pose or
 * physical displacement. At W±9 m the same destination camera is used. */
export function createMungapViewCamera(water:number, aspect=4/3):THREE.PerspectiveCamera {
  const camera=new THREE.PerspectiveCamera(MUNGAP_VIEW.fov,aspect,.3,3000);
  camera.position.set(W.x,water+MUNGAP_VIEW.waterOffset,W.z);
  const target=MUNGAP_VIEW.target; camera.lookAt(target.x,target.y,target.z);
  camera.updateMatrixWorld(true);camera.updateProjectionMatrix();
  return camera;
}
export function projectMungapTargets(camera:THREE.Camera,width:number,height:number) {
  const pos=(slot:MungapSceneSlot)=>{
    const p=MUNGAP_SCENE_TARGETS[slot],v=new THREE.Vector3(p.x,p.y+.70,p.z).project(camera);
    return {x:(v.x+1)*width/2,y:(1-v.y)*height/2,visible:v.z>=-1&&v.z<=1&&Math.abs(v.x)<=1&&Math.abs(v.y)<=1};
  };
  return {fork:pos('fork'),bench:pos('bench')};
}

export class MungapScene {
  readonly group = new THREE.Group();
  private readonly material = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.87});
  private memory:MungapVisualMemory=EMPTY_MEMORY;
  private preview:MungapPreviewState='live';
  private selected?:MungapSceneSlot;
  private dead=false;
  private readonly giftGroups:Record<MungapSceneSlot,THREE.Group>={fork:new THREE.Group(),bench:new THREE.Group()};
  private readonly replyGroups:Record<MungapSceneSlot,THREE.Group>={fork:new THREE.Group(),bench:new THREE.Group()};
  private readonly appearance:Partial<Record<MungapSceneSlot,string>>={};
  private readonly decor:THREE.Mesh;
  constructor(private readonly ground:MungapGround, private readonly walkable=false) {
    this.group.name='mungap-remaster';
    const stage=new Batch(),g=this.ground;
    const {I,N,P,O,F,B,G,A}=MUNGAP_POINTS;
    for(const [a,b] of [[I,F],[F,N],[N,P],[P,O],[O,B],[B,I]])path(stage,g,a,b,2.4);
    if(walkable){for(const [a,b] of [[N,G],[G,O]])path(stage,g,a,b,2.4);path(stage,g,G,A,2);}
    // Backdrop only: the fictional spaces are behind the focal features.
    const homes=[[-516,1230,5.8,4.3,2.8,0],[-511,1241,5.2,4.4,2.8,1],[-499,1250,6.3,4.8,3.1,2],[-487,1237,5.1,4.2,2.6,1],[-480,1229,4.8,4.5,2.7,0]];
    for(const [x,z,w,d,h,v] of homes)house(stage,g,x,z,w,d,h,v);
    for(const [i,[x,z,h]] of [[-529,1238,6.5],[-521,1249,6],[-514,1258,7],[-505,1261,8],[-491,1260,6.6],[-480,1253,7.3],[-473,1248,6.7],[-471,1236,6.0]].entries())tree(stage,g,x,z,h,i+30);
    // Baseline flowering route: clusters flank the route, but leave gift pads
    // visually quiet and their paths distinct. Both colours have foliage.
    const decor=new Batch();
    for(const [i,[x,z]] of [[-514,1215],[-515,1218],[-514,1221],[-482,1215],[-483,1219],[-484,1223],[-508,1233],[-490,1233]].entries()){
      flowerBed(stage,g,x,z,2.8,.95,i%2?C.cream:C.pink,100+i,5);
      flowerBed(decor,g,x,z,2.8,.95,i%2?C.cream:C.pink,110+i,5);
    }
    if(walkable){
      // Workshop on the east side of the validated route; keep centerlines clear.
      const x=-482.6,z=1223.1,y=g(x,z);
      stage.box(x,y+.77,z,2.55,.14,.95,C.wood);
      for(const dx of [-.94,.94])for(const dz of [-.31,.31])stage.box(x+dx,y+.39,z+dz,.12,.78,.12,C.wood);
      clayPlanter(stage,x-.82,y+.85,z,.24,.34,C.clay,'round');
      clayPlanter(stage,x+.03,y+.85,z,.22,.28,C.window,'square');
      clayPlanter(stage,x+.82,y+.85,z,.22,.31,C.straw,'round');
      stage.box(x,y+1.45,z+.44,2.5,.10,.30,C.wood);
      for(const dx of [-1.16,1.16])stage.box(x+dx,y+1.19,z+.45,.10,.56,.10,C.wood);
      flowerBed(stage,g,-483,1226,1,.8,C.pink,260,4);
      // Two small raised garden beds outside the G-A centerline; purely observational.
      for(const gx of [-503,-495]){
        const gz=1216,gy=g(gx,gz);
        stage.box(gx,gy+.10,gz,2.6,.22,2.15,C.wood);
        stage.box(gx,gy+.23,gz,2.4,.08,1.95,C.soil);
        flowerBed(stage,(_x,_z)=>gy+.28,gx,gz,1.9,1.5,gx<-499?C.pink:C.cream,293+Math.abs(gx),7);
      }
      for(const [i,[px,pz]] of [[-516,1224],[-481,1210],[-494,1243]].entries())flowerBed(stage,g,px,pz,2,1,C.pink,271+i,5);
    }
    this.decor=decor.finish(this.material,'mungap-village-decor');
    this.group.add(stage.finish(this.material,'mungap-village-background'),this.decor);
    this.makeFork();this.makeBench();
    for(const slot of SLOTS){
      const gift=this.giftGroups[slot],reply=this.replyGroups[slot];
      gift.name=`mungap-${slot}-gift`;reply.name=`mungap-${slot}-reply`;
      this.group.add(gift,reply);gift.visible=false;reply.visible=false;
      this.makeReply(slot);
    }
    this.apply();
  }
  /** Legacy preview coordinates stay unchanged; the walkable scene sets props
   * on the outside of the route strip, so their footprints never block traversal. */
  private target(slot:MungapSceneSlot){
    const p=MUNGAP_SCENE_TARGETS[slot];
    return this.walkable?{...p,x:p.x+(slot==='fork'?-2.7:3.6),z:p.z-1.4}:p;
  }
  private makeFork():void {
    const b=new Batch(),p=this.target('fork'),g=this.ground;
    // Local stone wall west/behind the pad, never in front of the flower.
    for(let i=0;i<9;i++){
      const x=p.x-1.6+Math.cos(Math.PI*i/8)*.83,z=p.z+1.0+Math.sin(Math.PI*i/8)*.62,y=g(x,z);
      b.rock(x,y+.18,z,.29,.24,.33,i%2?C.stone:C.stoneLight,i*.37);
      if(i%2===0)b.rock(x,y+.41,z,.26,.10,.26,C.stoneLight,i*.62);
    }
    const x=p.x-.3,z=p.z-.22,y=g(x,z);
    b.column(x,y+.08,z,.43,.51,.16,C.clay,12);
    b.column(x,y+.162,z,.34,.34,.025,C.straw,12);
    this.group.add(b.finish(this.material,'mungap-fork-base'));
  }
  private makeBench():void {
    const b=new Batch(),p=this.target('bench'),g=this.ground;
    seat(b,p.x+.5,g(p.x+.5,p.z),p.z,1.9);
    const y=g(p.x+.5,p.z);
    b.box(p.x+.73,y+.57,p.z,.70,.055,.46,C.straw);
    const x=p.x+1.68,z=p.z-.2,gy=g(x,z);
    b.column(x,gy+.07,z,.35,.40,.14,C.stone,12);
    this.group.add(b.finish(this.material,'mungap-bench-base'));
  }
  private makeGift(slot:MungapSceneSlot,snapshot:unknown,pattern?:PotTravelPattern|null):void {
    const fingerprint=JSON.stringify([stableFingerprint(snapshot),pattern]);
    if(this.appearance[slot]===fingerprint)return;
    this.appearance[slot]=fingerprint;
    const target=this.giftGroups[slot];
    this.disposeModels(target);target.clear();
    const p=this.target(slot),a=giftAppearance(snapshot);
    const x=slot==='fork'?p.x-.3:p.x+1.68,z=p.z-.22,y=this.ground(x,z)+(slot==='fork'?.18:.15);
    // Keep the source profile, marks, glaze, cultivar and seed intact. Only
    // presentation scale is enlarged for legibility on the coastal display,
    // not the saved pot dimensions. Invalid visual assets use the sample.
    const design=validatePotDesign(a.design)?a.design:defaultPotteryDesign();
    const species=PLANT_SPECIES.includes(a.species as PlantSpecies)?a.species as PlantSpecies:'rugosa';
    const copy=new THREE.Group();copy.name=`mungap-${slot}-gift-copy`;copy.position.set(x,y,z);
    try {
      const pot=createPotteryModel(design,{lod:1,soil:true,watered:true,pattern});
      pot.rotation.y=-Math.PI/2;pot.scale.setScalar(2.8);copy.add(pot);
      const flower=createPlantModel(species,{lod:1,stage:5,color:a.color,seed:a.seed,miniatureWidth:.25,watered:true});
      const size=new THREE.Box3().setFromObject(flower).getSize(new THREE.Vector3());
      flower.scale.multiplyScalar(.41/Math.max(.001,size.y));flower.position.y=potterySoilHeight(design)*2.8;
      copy.add(flower);
    }catch {
      // A broken model is an illustrative sample, never a failed save.
      this.disposeModels(copy);copy.clear();
      const b=new Batch();clayPlanter(b,0,0,0,.23,.35,C.clay,'round');bloom(b,0,.35,0,.34,C.pink,17);
      copy.add(b.finish(this.material,'mungap-gift-sample'));
    }
    target.add(copy);
  }
  private makeReply(slot:MungapSceneSlot):void {
    const b=new Batch(),p=this.target(slot),g=this.ground;
    if(slot==='fork'){
      // Left-right in physical world, not in UI: two light flowers and a
      // low handled jar step toward the next house, not another identical pot.
      for(const [x,z,r,h] of [[p.x-1.12,p.z-.18,.24,.31],[p.x-2.17,p.z+.28,.29,.39]]){
        const y=g(x,z);
        b.column(x,y+.08,z,r*1.2,r*1.25,.16,C.stoneLight,9);
        clayPlanter(b,x,y+.16,z,r,h,C.clay,'round');bloom(b,x,y+.16+h,z,.48,C.white,23);
      }
      const x=p.x-2.48,z=p.z+.35,y=g(x,z)+.30;
      b.put(new THREE.TorusGeometry(.14,.038,5,12),C.clay,x,y,z,1,1,1,0,0,Math.PI/2);
    } else {
      // A chair, not a duplicate bench, beside the first flower. Face the
      // water; move it just west of the long bench to keep the backrest visible.
      const x=p.x+(this.walkable?-.45:-1.05),z=p.z-.10;seat(b,x,g(x,z),z,.65,true);
      const fx=p.x+(this.walkable?-.9:-2),fz=p.z-.20,y=g(fx,fz);
      clayPlanter(b,fx,y,fz,.30,.34,0xccab75,'round');bloom(b,fx,y+.34,fz,.49,C.white,43);
    }
    this.replyGroups[slot].add(b.finish(this.material,`mungap-${slot}-reply-props`));
  }
  setMemory(memory:MungapVisualMemory|null|undefined):void {
    if(this.dead)return;this.memory=memory??EMPTY_MEMORY;this.apply();
  }
  setPreview(preview:MungapPreviewState='live',slot?:MungapSceneSlot):void {
    if(this.dead)return;this.preview=preview;this.selected=slot;this.apply();
  }
  private apply():void {
    this.decor.visible=this.memory.decorLevel!=='reduced';
    for(const slot of SLOTS){
      const gift=this.memory.gifts.find(g=>g.slot===slot),allowed=!this.memory.hiddenSlots?.includes(slot);
      const liveGift=!!gift&&allowed;
      const liveReply=liveGift&&!!gift&&(gift.state==='replied'||gift.state==='seen'||!!gift.previousReply);
      let showGift=liveGift,showReply=liveReply;
      if(this.preview==='base'){showGift=false;showReply=false;}
      else if(this.preview!=='live') {
        showGift=this.selected?this.selected===slot:liveGift;
        showReply=showGift&&(this.preview==='reply'||(this.preview==='proposal'&&liveReply));
      }
      if(showGift){
        const pot=this.memory.pots?.find(p=>p.location==='boatStand'),plant=this.memory.plants?.find(p=>p.id===pot?.plantId);
        const previewDraft=pot&&plant?{species:plant.species,color:plant.color,seed:plant.seed,design:pot.design}:undefined;
        const snapshot=this.preview==='proposal'?(previewDraft??gift?.snapshot):(gift?.snapshot??(this.preview!=='live'?previewDraft:undefined));
        const draft=this.preview==='proposal'||(!gift&&this.preview!=='live');
        const pat=draft&&pot?this.memory.travelPatterns?.pots[pot.id]:gift?.giftId?this.memory.travelPatterns?.gifts[gift.giftId]:null;
        this.makeGift(slot,snapshot,pat);
      }
      this.giftGroups[slot].visible=showGift;
      this.replyGroups[slot].visible=showReply;
    }
  }
  static visibleStats(root:THREE.Object3D):{calls:number;triangles:number} {
    let calls=0,triangles=0;
    root.traverseVisible(o=>{if(o instanceof THREE.Mesh){calls++;triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3;}});
    return {calls,triangles};
  }
  private disposeModels(root:THREE.Object3D):void {
    const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
    root.traverse(o=>{if(o instanceof THREE.Mesh){
      geometries.add(o.geometry);for (const mat of Array.isArray(o.material)?o.material:[o.material])if(mat!==this.material)materials.add(mat);
    }});
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
  }
  dispose():void {
    if(this.dead)return;this.dead=true;
    this.group.removeFromParent();this.disposeModels(this.group);
    this.group.clear();this.material.dispose();
  }
}

/** Persisted miniatures on the wooden aft deck. Kept out of `actors.boat`
 * because its asynchronous GLB attach replaces children. The root follows the
 * finished visual hull pose, rather than modifying that actor or navigation. */
/** Shared miniature of the actual saved plant and pottery surface. */
export function createPlantedPotModel(pot:MungapPot,plant?:MungapPlant,pattern?:PotTravelPattern|null,lod:0|1|2=1):THREE.Group {
  const design=validatePotDesign(pot.design)?pot.design:defaultPotteryDesign();
  const model=createPotteryModel(design,{lod,soil:!!plant,watered:plant?.watered,pattern});
  if(plant){
    const flower=createPlantModel(plant.species,{lod,stage:growthStage(plant.growthMs),color:plant.color,seed:plant.seed,miniatureWidth:.20,watered:plant.watered});
    const h=new THREE.Box3().setFromObject(flower).getSize(new THREE.Vector3()).y;
    if(h>.28)flower.scale.multiplyScalar(.28/h);
    const bud=flower.getObjectByName('OffsetBud');if(bud)bud.visible=!!plant.availableBudId;
    flower.position.y=potterySoilHeight(design);model.add(flower);
  }
  return model;
}
export class MungapBoatStand {
  readonly group=new THREE.Group();
  private readonly stand=new THREE.Group();
  private readonly model=new THREE.Group();
  private readonly material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9});
  private fingerprint='';
  private present=false;
  private dead=false;
  constructor(){
    this.group.name='mungap-boat-stand';this.group.visible=false;
    this.stand.name='mungap-deck-tray';this.model.name='mungap-deck-work';
    // Verified deck source patch: port aft deck, away from stern ring,
    // rope pile and tackle chest. This decoration never owns collision.
    this.stand.position.set(-.68,.585,2.53);this.model.position.copy(this.stand.position);this.model.position.y+=.12;
    const b=new Batch();
    b.box(0,.045,0,.35,.09,.35,C.cedar);
    for(const sign of [-1,1]){
      b.box(sign*.161,.08,0,.027,.10,.35,C.wood);
      b.box(0,.08,sign*.161,.35,.10,.027,C.wood);
    }
    for(let i=0;i<4;i++)b.box((i-1.5)*.065,.105,0,.03,.022,.27,C.straw);
    this.stand.add(b.finish(this.material,'mungap-deck-wooden-tray'));
    this.group.add(this.stand,this.model);
  }
  private release(root:THREE.Object3D):void {
    const g=new Set<THREE.BufferGeometry>(),m=new Set<THREE.Material>();
    root.traverse(o=>{if(o instanceof THREE.Mesh){g.add(o.geometry);for(const mat of Array.isArray(o.material)?o.material:[o.material])if(mat!==this.material)m.add(mat);}});
    g.forEach(v=>v.dispose());m.forEach(v=>v.dispose());
  }
  setMemory(memory:Pick<MungapMemory,'pots'|'plants'>|null|undefined,pattern?:PotTravelPattern|null):void {
    if(this.dead)return;
    const pot=memory?.pots.find(p=>p.location==='boatStand');
    const plant=pot?.plantId?memory?.plants.find(p=>p.id===pot.plantId):undefined;
    const stage=plant?growthStage(plant.growthMs):undefined;
    const fingerprint=pot?JSON.stringify([pot.id,pot.revision,pot.design,pattern,plant?.id,plant?.species,stage,plant?.seed,plant?.color,plant?.watered,plant?.availableBudId]):'';
    if(fingerprint===this.fingerprint)return;
    this.fingerprint=fingerprint;this.present=!!pot;
    this.release(this.model);this.model.clear();
    if(!pot){this.group.visible=false;return;}
    try {
      this.model.add(createPlantedPotModel(pot,plant,pattern));
    }catch{
      this.release(this.model);this.model.clear();const b=new Batch();
      clayPlanter(b,0,0,0,.067,.14,C.clay,'round');if(plant&&stage&&stage>=4)bloom(b,0,.14,0,.078,C.pink,17);
      this.model.add(b.finish(this.material,'mungap-deck-work-sample'));
    }
  }
  follow(boat:THREE.Object3D, enabled:boolean):void {
    if(this.dead)return;
    this.group.visible=enabled&&this.present;
    if(!this.group.visible)return;
    boat.updateWorldMatrix(true,false);boat.matrixWorld.decompose(this.group.position,this.group.quaternion,this.group.scale);
  }
  dispose():void {
    if(this.dead)return;this.dead=true;this.group.removeFromParent();this.release(this.group);this.group.clear();this.material.dispose();
  }
}

/** Design-anchor fallback for previews without a loaded world. These are
 * fictional illustration heights, not a physical terrain/landing surface. */
export function illustrativeMungapGround(x:number,z:number):number {
  const t=z-1210;
  if(z<1160)return -9;
  if(z<1188)return -9+(z-1160)*11.49/28;
  if(z<1204)return 2.49+(z-1188)*2.363/16;
  return 5.5995+(x+499)*.0190625+t*.078+Math.max(0,t-35)*.09;
}
function previewTerrain(ground:MungapGround):THREE.Mesh {
  const g=new THREE.PlaneGeometry(160,300,80,150);
  g.rotateX(-Math.PI/2).translate(VILLAGE_X,0,1160);
  const pos=g.getAttribute('position'),cols:number[]=[];
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),y=ground(x,z);
    pos.setY(i,y);const col=new THREE.Color(y<0?0x95897a:y<4.7?0xb6aa82:0x7d925c);
    col.multiplyScalar(.96+.04*Math.sin(x*.84+z*.51));cols.push(col.r,col.g,col.b);
  }
  pos.needsUpdate=true;g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));g.computeVertexNormals();
  return new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
}
export interface MungapPreviewOptions {ground?:MungapGround;water?:number;walkable?:boolean;}
/** Optional picture-frame view for the UI. Draw only on actual changes / resize;
 * no private game loop, no state mutations. If WebGL is unavailable the caller
 * can show its normal accessible fallback instead. */
export class MungapPreview {
  readonly canvas:HTMLCanvasElement;
  readonly scene=new THREE.Scene();
  readonly village!:MungapScene;
  readonly camera!:THREE.PerspectiveCamera;
  private readonly renderer:THREE.WebGLRenderer;
  private readonly terrain?:THREE.Mesh;
  private readonly waterPlane?:THREE.Mesh;
  private readonly observer?:ResizeObserver;
  private dead=false;
  private lost=false;
  private water:number;
  private readonly onContextLost=(e:Event):void=>{e.preventDefault();this.lost=true;};
  private readonly onContextRestored=():void=>{this.lost=false;this.draw();};
  constructor(private readonly container:HTMLElement, options:MungapPreviewOptions={}) {
    this.water=options.water??0;
    this.canvas=document.createElement('canvas');
    this.canvas.setAttribute('aria-label',MUNGAP_SCENE_TEXT.previewLabel);this.canvas.setAttribute('role','img');
    Object.assign(this.canvas.style,{display:'block',width:'100%',height:'100%',objectFit:'contain',aspectRatio:'4 / 3'});
    // Construct renderer before allocating buffers or adding canvas, in case
    // the browser does not provide a second WebGL context.
    this.renderer=new THREE.WebGLRenderer({canvas:this.canvas,antialias:true,powerPreference:'low-power',alpha:false});
    try{
      this.canvas.addEventListener('webglcontextlost',this.onContextLost);
      this.canvas.addEventListener('webglcontextrestored',this.onContextRestored);
      this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio||1,1.5));
      this.scene.background=new THREE.Color(0xd7e6e4);
      this.scene.fog=new THREE.Fog(0xcadfdd,350,680);
      this.scene.add(new THREE.HemisphereLight(0xeaf4ec,0xb6a17e,2));
      const sun=new THREE.DirectionalLight(0xffe8b4,2.4);sun.position.set(-530,120,1050);this.scene.add(sun);
      const ground=options.ground??illustrativeMungapGround;
      this.village=new MungapScene(ground,!!options.walkable);this.scene.add(this.village.group);
      this.terrain=previewTerrain(ground);this.scene.add(this.terrain);
      this.waterPlane=new THREE.Mesh(new THREE.PlaneGeometry(800,560),new THREE.MeshStandardMaterial({color:0x7caab0,roughness:.53,metalness:.1}));
      this.waterPlane.rotateX(-Math.PI/2);this.waterPlane.position.set(VILLAGE_X,this.water,1045);this.scene.add(this.waterPlane);
      this.camera=createMungapViewCamera(this.water);
      if(options.walkable){this.camera.fov=8.5;this.camera.updateProjectionMatrix();}
      this.container.appendChild(this.canvas);
      if(typeof ResizeObserver!=='undefined'){
        this.observer=new ResizeObserver(()=>this.draw());this.observer.observe(container);
      }
      this.draw();
    }catch(err){
      this.dispose();
      throw err;
    }
  }
  update(memory:MungapVisualMemory|null|undefined,preview:MungapPreviewState='live',slot?:MungapSceneSlot):void {
    if(this.dead)return;
    this.village.setMemory(memory);this.village.setPreview(preview,slot);this.draw();
  }
  setWater(water:number):void {
    if(this.dead||!Number.isFinite(water))return;
    this.water=water;if(this.waterPlane)this.waterPlane.position.y=water;
    this.camera.position.set(W.x,water+MUNGAP_VIEW.waterOffset,W.z);
    const target=MUNGAP_VIEW.target;this.camera.lookAt(target.x,target.y,target.z);this.camera.updateMatrixWorld(true);this.draw();
  }
  private draw():void {
    if(this.dead||this.lost)return;
    const cw=this.container.clientWidth||640,ch=this.container.clientHeight||cw*.75;
    const width=Math.max(1,Math.round(Math.min(cw,ch*4/3))),height=Math.max(1,Math.round(width*3/4));
    this.renderer.setSize(width,height,false);this.renderer.render(this.scene,this.camera);
  }
  dispose():void {
    if(this.dead)return;this.dead=true;this.observer?.disconnect();
    this.canvas.removeEventListener('webglcontextlost',this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored',this.onContextRestored);
    this.village?.dispose();
    this.terrain?.geometry.dispose();(this.terrain?.material as THREE.Material|undefined)?.dispose();
    this.waterPlane?.geometry.dispose();(this.waterPlane?.material as THREE.Material|undefined)?.dispose();
    this.scene.clear();this.renderer.dispose();this.renderer.forceContextLoss();this.canvas.remove();
  }
}
