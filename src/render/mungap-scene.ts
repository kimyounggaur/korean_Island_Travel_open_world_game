import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MUNGAP_POINTS, MUNGAP_VIEW } from '../mungap/layout';
import { createPotteryModel, defaultPotteryDesign, potterySoilHeight, validatePotDesign } from '../mungap/pottery';
import { createPlantModel, PLANT_SPECIES, type PlantSpecies } from '../mungap/plants';
import { MUNGAP_SCENE_TEXT } from '../data/mungap-scene';
import { MUNGAP_VILLAGE_LIFE_T } from '../data/mungap-layout';
import { growthStage } from '../mungap/growth';
import { GIFT_SLOTS, isBudSlot, type GiftSlot } from '../mungap/gifts';
import { ANIMAL_IDS, RESIDENT_IDS, MungapVillageLife, mungapPathDistance, type MungapLifeId, type MungapLifeTraveler, type MungapResidentPrompt } from '../mungap/village-life';
import { activeGardenItems, gardenFootprint, gardenMountPose, type GardenPlacement } from '../mungap/garden';
import type { MungapMemory, MungapPot, MungapPlant } from '../mungap/memory';
import type { PotTravelPattern } from '../mungap/travel-pattern';

/** Stage MG-2: a visual-only, fictional coastal village. Nothing in this module
 * authorizes a landing, changes any physics/route, or marks a gift as found. */
export type MungapSceneSlot = GiftSlot;
export type MungapPreviewState = 'live' | 'base' | 'gift' | 'reply' | 'proposal';
export type MungapGround = (x: number, z: number) => number;
export interface MungapProposalSource {pot?:MungapPot;plant?:MungapPlant;id:string;revision:number;design?:unknown}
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
  readonly season?: MungapMemory['season'];
  readonly discoveredSlots?: readonly GiftSlot[];
  readonly placements?: readonly unknown[];
  readonly pots?: readonly Pick<MungapMemory['pots'][number], 'id'|'location'|'plantId'|'design'|'revision'>[];
  readonly plants?: readonly Pick<MungapMemory['plants'][number], 'id'|'species'|'color'|'seed'>[];
  readonly travelPatterns?: {
    pots: Readonly<Record<string,PotTravelPattern|null>>;
    gifts: Readonly<Record<string,PotTravelPattern|null>>;
  };
}
const SLOTS=GIFT_SLOTS;
const EMPTY_MEMORY: MungapVisualMemory = { gifts: [] };
const VILLAGE_X = MUNGAP_VIEW.x;
const W = MUNGAP_POINTS.W;
/** F/B are the camera targets. Other four slots are fictional decoration alcoves
 * reached through the world panel, not independent verified real places. */
export const MUNGAP_SCENE_TARGETS = { fork: MUNGAP_POINTS.F, bench: MUNGAP_POINTS.B } as const;
const OTHER_GIFT_POINTS={
  cafe:{x:-484,z:1209,yOffset:.74},
  seat:{x:-497,z:1230,yOffset:0},
  light:{x:-501,z:1230,yOffset:0},
  birdhouse:{x:-490,z:1233.5,yOffset:0},
} as const;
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
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, yaw=0, pitch=0, roll=0): void {
    this.put(new THREE.BoxGeometry(w, h, d), color, x, y, z, 1,1,1, pitch,yaw,roll);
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
function path(b:Batch, ground:MungapGround, a:{x:number;z:number}, c:{x:number;z:number}, width:number, base:MungapGround=ground):void {
  // Sample corrected and physical shared path surface densely, including cross
  // strips. This is a dry game boardwalk, never a changed sea depth.
  const dx=c.x-a.x,dz=c.z-a.z,len=Math.hypot(dx,dz),n=Math.max(2,Math.ceil(len/.25)),lanes=Math.max(2,Math.ceil(width/.25));
  const nx=-dz/len*width/2,nz=dx/len*width/2;
  const points:number[]=[],skirts:number[]=[];
  const edge=(u:number,s:number)=>{
    const x=a.x+u*dx+nx*s,z=a.z+u*dz+nz*s;
    return [x,ground(x,z)+.018,z];
  };
  const skirt=(p:number[],q:number[])=>{
    const pb=[p[0],Math.min(p[1]-.018,base(p[0],p[2])-.012),p[2]];
    const qb=[q[0],Math.min(q[1]-.018,base(q[0],q[2])-.012),q[2]];
    for(const v of [p,q,pb,pb,q,qb,p,pb,q,pb,qb,q])skirts.push(...v);
  };
  for(let i=0;i<n;i++) {
    for(let j=0;j<lanes;j++){
      const l=-1+2*j/lanes,r=-1+2*(j+1)/lanes;
      const aa=edge(i/n,l),ab=edge(i/n,r),ba=edge((i+1)/n,l),bb=edge((i+1)/n,r);
      for(const p of [aa,ab,ba,ba,ab,bb])points.push(...p);
    }
    if(base!==ground)for(const side of [-1,1])skirt(edge(i/n,side),edge((i+1)/n,side));
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.computeVertexNormals();
  b.put(g,C.path,0,0,0);
  if(skirts.length){const q=new THREE.BufferGeometry();q.setAttribute('position',new THREE.Float32BufferAttribute(skirts,3));q.computeVertexNormals();b.put(q,C.wood,0,0,0);}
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
  if(variant===0) {
    for(let i=0;i<5;i++){const xx=x-w*.42+i*.34;b.box(xx,gy+.14,face-.61,.29,.25,.54,C.wood);b.bulb(xx,gy+.34,face-.61,.18,.21,.20,C.leafLight);b.bulb(xx,gy+.47,face-.61,.11,.07,.13,C.pink);}
    b.box(x,gy+1.95,face-.24,w*.9,.09,.65,C.straw);
  } else if(variant===1) {
    // small low awning, the imagined flower house
    b.box(winX,gy+1.89,face-.2,1.22,.09,.5,C.straw);
  } else if(variant===2) {
    for(let i=0;i<3;i++) b.box(x-1+i*.8,gy+.55,face-.2,.48,.14,.40,C.cedar);
    b.box(x,gy+1.9,face-.24,w*.7,.07,.06,C.dark);
    for(let i=0;i<5;i++)b.box(x-1.25+i*.62,gy+1.65+(i%2)*.1,face-.24,.29,.35,.025,i%2?C.cream:C.straw);
  } else if(variant===3){
    b.put(new THREE.CylinderGeometry(.46,.46,.11,20),C.wood,winX,gy+1.27,face-.12,1,1,1,Math.PI/2);
    b.put(new THREE.CylinderGeometry(.37,.37,.12,20),C.window,winX,gy+1.27,face-.18,1,1,1,Math.PI/2);
    b.column(x,gy+.55,face-.76,.66,.66,.10,C.cedar,12);b.column(x,gy+.27,face-.76,.08,.13,.54,C.wood);
  } else if(variant===4){
    for(let i=0;i<5;i++)b.column(x-w*.32+(i%3)*.24,gy+.16+Math.floor(i/3)*.23,face-.58,.11,.11,.58,C.wood,8);
    b.box(x+w*.35,gy+1.37,face-.16,.45,.56,.27,C.cedar);
    b.bulb(x+w*.35,gy+1.46,face-.31,.09,.10,.025,C.dark);
  }

}
/** north-facing seating: backrests at +z, so both their silhouettes and empty
 * seats remain legible from the viewing ship. */
function seat(b:Batch,x:number,y:number,z:number,width:number,chair=false,paint=C.cedar):void {
  const d=chair?.48:.61,half=width*.40,top=chair?.96:1.03;
  for(const sx of [-1,1]) {
    b.box(x+sx*half,y+.23,z-d*.35,.105,.46,.105,C.wood);
    b.box(x+sx*half,y+top/2,z+d*.35,.105,top,.105,C.wood);
  }
  for(let i=0;i<4;i++) b.box(x,y+.49,z+(i-1.5)*d/4,width,.10,d/4-.015,paint);
  for(let i=0;i<(chair?3:2);i++) b.box(x,y+.69+i*.12,z+d*.38,width,.10,.075,paint);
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
const variantTint=(variant:string):number=>{
  const known:Record<string,number>={wood:C.cedar,white:C.cream,stone:C.stone,earth:C.clay,honey:C.straw,teal:C.window,milk:C.lime,grass:C.grass,gravel:C.path,pink:C.pink,mixed:C.cream};
  if(known[variant]!==undefined)return known[variant];
  let hash=0;for(const c of variant)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
  return [C.straw,C.cedar,C.lime,C.window,C.clay][hash%5];
};
function makeLantern(b:Batch,x:number,y:number,z:number,h:number,tint:number):void {
  b.column(x,y+.04,z,.14,.17,.08,C.dark,8);b.column(x,y+h*.43,z,.026,.040,h*.75,C.wood,6);
  b.box(x,y+h*.84,z,.17,.24,.17,0xf6d491);
  for(const dx of [-.098,.098])for(const dz of [-.098,.098])b.box(x+dx,y+h*.84,z+dz,.028,.27,.028,tint);
  b.put(new THREE.ConeGeometry(.17,.12,4),C.dark,x,y+h*.84+.16,z,1,1,1,0,Math.PI/4);
}
function makeBirdhouse(b:Batch,x:number,y:number,z:number,tint:number):void {
  b.column(x,y+.44,z,.05,.095,.88,C.wood);
  b.box(x,y+1.08,z,.28,.37,.28,tint);
  b.box(x-.09,y+1.29,z,.23,.055,.36,C.roof,0,0,.45);
  b.box(x+.09,y+1.29,z,.23,.055,.36,C.roof,0,0,-.45);
  b.put(new THREE.CylinderGeometry(.068,.068,.025,10),C.dark,x,y+1.1,z-.151,1,1,1,Math.PI/2);
  b.box(x,y+.99,z-.20,.11,.025,.10,C.wood);
}
function renderGardenItem(b:Batch,item:GardenPlacement,w:number,d:number):void {
  const c=item.color&&/^#[0-9a-f]{6}$/i.test(item.color)?parseInt(item.color.slice(1),16):variantTint(String(object(item).variant??item.kind));
  const r=Math.max(.055,Math.min(w,d)*.32),height=.35;
  switch(item.kind){
    case 'bench': case 'rocker': seat(b,0,0,0,w,item.kind==='rocker',c);break;
    case 'table':
      b.box(0,.71,0,w,.10,d,c);for(const x of [-w*.38,w*.38])for(const z of [-d*.36,d*.36])b.box(x,.33,z,.085,.66,.085,C.wood);break;
    case 'hammock':
      for(const x of [-w*.38,w*.38])b.box(x,.48,0,.09,.96,.09,C.wood);
      for(let i=0;i<7;i++){const x=(i-3)*w*.105;b.box(x,.34+.23*((i-3)/3)**2,0,w*.11,.06,d*.63,c,0,0,(i-3)*.1);}break;
    case 'lantern': makeLantern(b,0,0,0,.76,c);break;
    case 'birdhouse':makeBirdhouse(b,0,0,0,c);break;
    case 'stringlight':
      for(const x of [-w*.42,w*.42])b.box(x,.83,0,.04,1.66,.04,C.wood);
      for(let i=0;i<5;i++){const x=(-.4+i*.2)*w,y=1.62-.24*Math.sin(i*Math.PI/4);b.bulb(x,y,0,.047,.062,.045,C.yellow);}
      break;
    case 'fence':
      for(const x of [-w*.4,0,w*.4])b.box(x,.31,0,.07,.62,d*.36,C.wood);
      for(const y of [.19,.45])b.box(0,y,0,w,.075,d*.25,c);break;
    case 'garden-wall':
      for(const x of [-w*.43,w*.43])b.box(x,.67,0,.085,1.34,d*.42,C.wood);
      for(let i=0;i<5;i++)b.box(0,.35+i*.195,0,w*.9,.18,.085,c);
      b.box(0,1.29,0,w,.085,d*.63,C.wood);break;
    case 'garden-eave':
      for(const x of [-w*.4,w*.4])for(const z of [-d*.38,d*.38])b.box(x,.78,z,.065,1.56,.065,C.wood);
      b.box(0,1.51,0,w*.94,.075,d*.10,c);
      for(const side of [-1,1])b.box(0,1.65,side*d*.23,w,.07,d*.56,c,0,side*.22);
      b.box(0,1.42,0,.03,.13,.035,C.dark);break;
    case 'wall-plate':
      b.put(new THREE.CylinderGeometry(.124,.11,.032,24),c,0,0,0,1,1,1,Math.PI/2);
      b.put(new THREE.TorusGeometry(.095,.009,6,24),C.cream,0,0,-.021);
      b.rock(0,0,-.021,.041,.041,.008,C.cream);break;
    case 'hanging-chime':
      b.box(0,-.04,0,.012,.08,.012,C.wood);
      b.column(0,-.13,0,.034,.086,.115,c,12);
      b.column(0,-.197,0,.012,.035,.025,C.dark,8);
      b.box(0,-.251,0,.009,.11,.009,C.wood);
      b.box(0,-.31,0,.057,.078,.012,C.cream);break;
    case 'floor':b.box(0,.026,0,w,.052,d,c);break;
    case 'flowerbed':
      b.box(0,.10,0,w,.20,d,C.wood);b.box(0,.21,0,w*.91,.035,d*.85,C.soil);
      flowerBed(b,()=>.23,0,0,w*.72,d*.68,c,301,5);break;
    case 'pond':
      b.put(new THREE.CylinderGeometry(.5,.5,.065,20),0x77a9b2,0,.04,0,w,1,d);
      for(let i=0;i<6;i++){const a=i*2.398,bx=Math.cos(a)*w*.39,bz=Math.sin(a)*d*.39;b.rock(bx,.08,bz,.08,.08,.09,C.stone);}
      break;
    case 'flower-tree':tree(b,()=>0,0,0,1.35,109);b.bulb(.06,1.20,.03,.21,.17,.20,C.pink);break;
    case 'shrub':b.bulb(0,.22,0,w*.43,.29,d*.42,C.leaf);break;
    case 'rock':b.rock(0,.22,0,w*.39,.25,d*.38,C.stone);break;
    case 'windmill':
      b.column(0,.42,0,.055,.11,.84,C.wood,8);b.bulb(0,.86,0,.086,.086,.086,C.stone);
      for(let i=0;i<4;i++){const a=i*Math.PI/2;b.box(Math.sin(a)*.155,.86+Math.cos(a)*.155,-.03,.08,.26,.045,c,0,0,-a);}
      break;
    case 'mailbox':
      b.column(0,.34,0,.04,.065,.68,C.wood);b.box(0,.77,0,w*.75,.27,d*.76,c);b.box(0,.81,-d*.4,w*.5,.047,.02,C.dark);break;
    case 'cart':case 'wheelbarrow':
      b.box(0,.34,0,w*.7,.28,d*.58,c);b.box(0,.50,0,w*.62,.035,d*.50,C.soil);
      for(const x of [-w*.29,w*.29])b.put(new THREE.CylinderGeometry(.13,.13,.055,12),C.dark,x,.15,d*.19,1,1,1,0,0,Math.PI/2);break;
    case 'shovel':case 'rake':
      b.box(0,.30,0,.026,.60,.035,C.wood,0,0,-.21);b.box(.06,.05,0,.14,.12,.035,C.stone);break;
    case 'wateringcan':
      b.column(0,.14,0,r*.7,r,.25,c,8);b.box(r*.65,.19,0,r*.85,.055,.065,C.wood,0,0,.46);
      b.put(new THREE.TorusGeometry(.12,.018,6,12),c,-r*.60,.18,0);break;
    case 'chime':
      b.box(0,.16,0,.024,.32,.025,C.wood);b.column(0,.09,0,r,.016,height*.6,c,12);break;
    case 'plate':b.column(0,.035,0,r*1.25,r,.05,c,14);break;
    case 'vase':case 'onggi':clayPlanter(b,0,0,0,r,height,c,'round');break;
    default:clayPlanter(b,0,0,0,r,.27,c,'round');bloom(b,0,.27,0,r*.75,C.pink,23);break;
  }
}
const CLOTH:Record<typeof RESIDENT_IDS[number],[number,number,number]>={
  kkotnim:[0x465c78,C.lime,0xe1d5bb],dodam:[0xb68d70,C.straw,0x493b2e],
  bomi:[0xe3bc58,0xe9d9a7,0xd6ad4a],yeoul:[0x6f9fa9,C.cream,0x5b483a],chorok:[0x63845f,C.straw,0x6fa078],
};
function makeCharacter(id:MungapLifeId,material:THREE.Material):THREE.Group {
  const group=new THREE.Group();group.name='mungap-life-'+id;
  if(id==='duri'||id==='moka'){
    const isDog=id==='duri',fur=isDog?0xdcc49c:0xe1a66e,body=new Batch();
    body.bulb(0,.24,0,.15,.17,.27,fur);body.bulb(0,.38,.20,.13,.13,.13,fur);
    body.bulb(0,.33,.30,.096,.065,.078,C.cream);body.bulb(0,.37,.36,.033,.027,.025,C.dark);
    for(const side of [-1,1]){
      body.bulb(side*.085,.405,.25,.018,.020,.020,C.dark);
      body.bulb(side*.10,.49,.17,.049,.085,.052,isDog?C.wood:fur);
      for(const z of [-.16,.15])body.bulb(side*.09,.075,z,.042,.09,.045,z<0&&!isDog?C.cream:fur);
    }
    if(isDog){body.put(new THREE.TorusGeometry(.12,.017,5,12),0x4fa3a1,0,.34,.16,1,1,1,Math.PI/2);}
    group.add(body.finish(material,id+'-body'));
    const action=new THREE.Group(),tail=new Batch();
    action.position.set(0,.29,-.21);tail.bulb(0,.07,-.10,.03,.12,.04,fur);
    action.add(tail.finish(material,id+'-tail'));action.name='mungap-life-action';group.add(action);
    return group;
  }
  const [top,apron,hair]=CLOTH[id],older=id==='kkotnim',skin=0xe5b795,b=new Batch();
  const height=older?1.36:1.55,scale=height/1.55;
  b.column(0,.79*scale,0,.20,.24,.62*scale,top,9);
  b.box(0,.82*scale,.17,.32,.42*scale,.075,apron);
  for(const side of [-1,1]){
    b.column(side*.095,.28*scale,0,.079,.072,.52*scale,0x54544e,7);
    b.bulb(side*.095,.06,.045,.085,.063,.146,C.dark);
    if(side<0){b.bulb(side*.235,.92*scale,0,.087,.22*scale,.083,top);b.bulb(side*.246,.70*scale,.04,.06,.076,.055,skin);}
  }
  b.column(0,1.16*scale,0,.092,.10,.13*scale,skin,8);
  b.bulb(0,1.36*scale,0,.165,.20*scale,.155,skin);
  b.bulb(0,1.43*scale,-.045,.173,.17*scale,.145,hair);
  for(const side of [-1,1])b.bulb(side*.06,1.39*scale,.137,.016,.021,.012,C.dark);
  if(id==='bomi'){b.box(0,1.48*scale,.025,.31,.10,.28,0xe6bf3c);b.bulb(-.15,1.43*scale,-.07,.08,.058,.11,0xe6bf3c);}
  if(id==='chorok'){b.column(0,1.54*scale,0,.17,.25,.05,top,12);b.column(0,1.58*scale,0,.14,.17,.10,top,12);}
  if(id==='kkotnim')b.box(.10,.88*scale,.218,.11,.18,.024,C.straw);
  group.add(b.finish(material,id+'-body'));
  const arm=new THREE.Group();arm.name='mungap-life-action';arm.position.set(.214,1.0*scale,0);
  const a=new Batch();a.bulb(.04,-.13*scale,0,.085,.18*scale,.078,top);
  a.bulb(.05,-.30*scale,.04,.057,.076,.055,skin);
  if(id==='yeoul')a.column(.10,-.36*scale,.12,.15,.16,.044,C.cedar,10);
  if(id==='bomi')a.box(.11,-.37*scale,.09,.22,.14,.17,C.straw);
  if(id==='dodam')clayPlanter(a,.09,-.36*scale,.1,.11,.14,C.clay,'round');
  if(id==='chorok')a.box(.075,-.31*scale,.13,.042,.23,.041,C.wood,0,0,.34);
  arm.add(a.finish(material,id+'-arm'));group.add(arm);
  return group;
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
  const pos=(slot:'fork'|'bench')=>{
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
  private proposalSource?:MungapProposalSource;
  private dead=false;
  private readonly giftGroups=Object.fromEntries(SLOTS.map(s=>[s,new THREE.Group()])) as Record<MungapSceneSlot,THREE.Group>;
  private readonly replyGroups=Object.fromEntries(SLOTS.map(s=>[s,new THREE.Group()])) as Record<MungapSceneSlot,THREE.Group>;
  private readonly appearance:Partial<Record<MungapSceneSlot,string>>={};
  private readonly decor:THREE.Mesh;
  private readonly life=new MungapVillageLife();
  private readonly lifeObjects=new Map<MungapLifeId,THREE.Group>();
  private readonly seasonGroups=new Map<NonNullable<MungapVisualMemory['season']>,THREE.Group>();
  private readonly community=new THREE.Group();
  private readonly celebration=new THREE.Group();
  private readonly garden=new THREE.Group();
  private readonly wildlife=new THREE.Group();
  private butterfly?:THREE.Group;
  private bird?:THREE.Group;
  private lifeTime=0;
  private flowerAnchor=0;
  private avoidingTime=0;
  private gardenFingerprint='';
  constructor(private readonly ground:MungapGround, private readonly walkable=false, private readonly routeGround:MungapGround=ground) {
    this.group.name='mungap-remaster';
    const stage=new Batch(),g=this.ground;
    const {I,N,P,O,F,B,G,A}=MUNGAP_POINTS;
    for(const [a,b] of [[I,F],[F,N],[N,P],[P,O],[O,B],[B,I]])path(stage,walkable?this.routeGround:g,a,b,2.4,g);
    if(walkable){for(const [a,b] of [[N,G],[G,O]])path(stage,this.routeGround,a,b,2.4,g);path(stage,this.routeGround,G,A,2,g);path(stage,this.routeGround,{x:I.x,z:I.z-2},I,1.4,g);}
    // Backdrop only: the fictional spaces are behind the focal features.
    const homes=[[-516,1230,5.8,4.3,2.6,0],[-511,1241,5.2,4.4,3.0,1],[-499,1250,6.3,4.8,3.1,2],[-487,1237,5.1,4.2,2.6,3],[-480,1229,4.8,4.5,2.7,4]];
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
      for(const gx of [-504.7,-493.3]){
        const gz=1216,gy=g(gx,gz);
        stage.box(gx,gy+.10,gz,2.6,.22,2.15,C.wood);
        stage.box(gx,gy+.23,gz,2.4,.08,1.95,C.soil);
        flowerBed(stage,(_x,_z)=>gy+.28,gx,gz,1.9,1.5,gx<-499?C.pink:C.cream,293+Math.abs(gx),7);
      }
      for(const [i,[px,pz]] of [[-516,1220.8],[-481,1210],[-494,1243]].entries())flowerBed(stage,g,px,pz,2,1,C.pink,271+i,5);
      this.makeLifeObjects();
      this.makeWildlife();
      this.garden.name='mungap-personal-garden-saved';
      this.group.add(this.garden);

    }
    this.makeLifeSpaces(stage);this.makeSeasonGroups();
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
  private target(slot:'fork'|'bench'){
    const p=MUNGAP_SCENE_TARGETS[slot];
    return this.walkable?{...p,x:p.x+(slot==='fork'?-2.7:3.0),z:p.z-1.4}:p;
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
    if(!isBudSlot(slot)){this.makeDesignGift(slot,snapshot,pattern);return;}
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
    if(!isBudSlot(slot)){this.makeDesignReply(slot);return;}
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
  /** New life-space silhouettes are placed off the travel strip. Outer
   * forest/pond/lookout are scenic miniature displays at the plaza, not
   * shortcuts to unreviewed locations. */
  private makeLifeSpaces(b:Batch):void {
    const g=this.ground;
    const board=(x:number,z:number,w:number,d:number,h:number=1.1)=>{
      const y=g(x,z);b.box(x,y+h*.88,z,w,.10,d,C.cedar);
      for(const dx of [-w*.39,w*.39])for(const dz of [-d*.32,d*.32])b.box(x+dx,y+h*.44,z+dz,.10,h*.88,.10,C.wood);
      return y+h*.88+.05;
    };
    const safe=(x:number,z:number,r:number)=>mungapPathDistance(x,z)>1.2+r;
    // Flower seed stall, with individual seed trays and a lowered awning.
    if(safe(-516,1223,2.1)){
      const x=-516,z=1223,y=board(x,z,3.6,1.10);
      for(const dx of [-1.55,1.55])for(const dz of [-.44,.44])b.box(x+dx,y+.52,z+dz,.10,1.05,.10,C.wood);
      b.box(x,y+1.07,z,3.6,.10,1.40,C.straw,0,-.10);
      for(let i=0;i<6;i++){
        const a=x-1.42+i*.56;b.box(a,y+.08,z,.48,.16,.48,C.wood);
        for(let j=0;j<3;j++){const q=a-.13+j*.13;b.bulb(q,y+.25,z,.08,.10,.075,C.leaf);b.bulb(q,y+.34,z,.065,.04,.065,[C.pink,C.yellow,C.white][i%3]);}
      }
    }
    // Companion exterior pottery structure, shelf and a non-operating kiln
    // silhouette. The actual craft interaction is supplied by the panel.
    if(safe(-478.7,1223.5,2.7)){
      house(b,g,-478.7,1223.5,4.5,3.2,2.5,1);
      const gy=g(-481.5,1221.1);b.column(-481.5,gy+.55,1221.1,.46,.69,1.10,C.clay,12);
      b.bulb(-481.5,gy+1.07,1221.1,.46,.31,.46,C.clay);
      b.box(-481.5,gy+.45,1220.47,.48,.52,.075,C.dark);
    }
    // Plaza board and its paper forest / pond / outlook exhibits.
    if(safe(-499,1242,1.2)){
      const x=-499,z=1242,y=g(x,z);
      b.box(x-.86,y+.75,z,.13,1.5,.13,C.wood);b.box(x+.86,y+.75,z,.13,1.5,.13,C.wood);
      b.box(x,y+1.1,z,1.95,1.15,.12,C.cedar);
      for(let i=0;i<4;i++){b.box(x-.67+i*.45,y+1.1,z-.075,.35,.58,.025,i%2?C.cream:C.straw);for(let row=0;row<3;row++)b.box(x-.67+i*.45,y+.90+row*.15,z-.095,.23,.025,.018,C.wood);}
      b.box(x,y+1.73,z,2.18,.12,.37,C.roof);
    }
    if(safe(-496,1242,1.1)){
      const x=-496,z=1242,y=board(x,z,1.70,1.05,.84);
      // Table-sized model of the unverified sites, not an actual site marker.
      b.box(x,y+.05,z,1.58,.08,.90,C.path);
      b.put(new THREE.CylinderGeometry(.30,.30,.045,18),0x6ea8b7,x+.3,y+.11,z,1,1,.78);
      for(let i=0;i<3;i++)tree(b,()=>y+.11,x-.53+i*.24,z+.10,.30,471+i);
      b.box(x+.48,y+.23,z-.28,.36,.05,.30,C.cedar);
      for(const dx of [-.13,.13])for(const dz of [-.10,.10])b.box(x+.48+dx,y+.16,z-.28+dz,.035,.16,.035,C.wood);
    }
    // Shared garden keeps an empty planter first, seasonal flowers appear on
    // the separate stage only after three real reply discoveries.
    const sx=-508,sz=1239,sy=g(sx,sz);
    b.box(sx,sy+.12,sz,3.4,.24,1.8,C.wood);b.box(sx,sy+.25,sz,3.22,.06,1.61,C.soil);
    seat(b,-506,g(-506,1240.8),1240.8,1.65);
    const cb=new Batch();flowerBed(cb,()=>sy+.29,sx,sz,2.9,1.25,C.white,501,16);
    flowerBed(cb,()=>sy+.29,sx,sz,2.9,1.25,C.pink,502,12);
    this.community.add(cb.finish(this.material,'mungap-shared-garden-flowers'));
    this.community.name='mungap-shared-garden-complete';this.group.add(this.community);
    // A sheltered miniature café at B. Its table is the true saved vase slot.
    const cx=OTHER_GIFT_POINTS.cafe.x,cz=OTHER_GIFT_POINTS.cafe.z,cy=g(cx,cz);
    b.column(cx,cy+.36,cz,.08,.13,.72,C.wood);
    b.column(cx,cy+.69,cz,.69,.69,.12,C.cedar,16);
    b.column(cx+.95,cy+1.17,cz,.055,.055,2.34,C.wood);
    b.put(new THREE.ConeGeometry(1.22,.37,10),0x9d6b67,cx+.95,cy+2.20,cz);
    for(const dx of [-.44,.42])clayPlanter(b,cx+dx,cy+.75,cz,.092,.13,C.cream,'round');
    seat(b,cx-.81,cy,cz+.75,.56,true);seat(b,cx+.78,cy,cz+.75,.56,true);
    // Basic sign / birdhouse bases stay outside the path; gifts add only the
    // owned item, and distinct replies never provide physical support.
    const bx=OTHER_GIFT_POINTS.birdhouse.x,bz=OTHER_GIFT_POINTS.birdhouse.z,by=g(bx,bz);
    b.column(bx,by+.42,bz,.09,.13,.84,C.wood);
    b.box(bx,by+.85,bz,.32,.075,.32,C.straw);
    const fest=new Batch();
    for(let i=0;i<5;i++){
      const x=-501.3+i*.65,z=1242.4,y=g(x,z);fest.box(x,y+1.98+Math.sin(Math.PI*i/4)*-.25,z,.28,.31,.03,i%2?C.pink:C.cream,0,0,(i-2)*.06);
    }
    this.celebration.add(fest.finish(this.material,'mungap-neighbor-garland'));this.celebration.name='mungap-village-celebration';this.group.add(this.celebration);
  }
  private makeSeasonGroups():void {
    const colors={spring:C.yellow,summer:C.pink,autumn:0xd1a26a,winter:0xdddbcf} as const;
    for(const season of Object.keys(colors) as (keyof typeof colors)[]){
      const b=new Batch();
      if(season==='winter'){
        for(const [x,z] of [[-516,1216],[-482,1217],[-501,1242]])makeLantern(b,x,this.ground(x,z),z,.8,C.straw);
      }else {
        for(const [i,[x,z]] of [[-516,1216],[-482,1217],[-501,1242]].entries())
          flowerBed(b,this.ground,x,z,1.9,.80,colors[season],700+i,7);
      }
      const group=new THREE.Group();group.name='mungap-season-'+season;group.add(b.finish(this.material,group.name+'-props'));
      group.visible=false;this.seasonGroups.set(season,group);this.group.add(group);
    }
  }
  private makeDesignGift(slot:Exclude<MungapSceneSlot,'fork'|'bench'>,snapshot:unknown,pattern?:PotTravelPattern|null):void {
    const p=OTHER_GIFT_POINTS[slot],x=p.x,z=p.z,y=this.ground(x,z)+p.yOffset;
    // Scene construction must never mutate stored design; it uses a clone in
    // the pot model and a deterministic variant color for furniture.
    const target=this.giftGroups[slot],copy=new THREE.Group();copy.name='mungap-'+slot+'-gift-copy';
    copy.position.set(x,y,z);
    const design=object(snapshot).design;
    if(slot==='cafe'){
      const d=validatePotDesign(design)?design:defaultPotteryDesign('vase');
      const pot=createPotteryModel(d,{lod:1,pattern});pot.scale.setScalar(1.65);copy.add(pot);
    }else {
      const b=new Batch(),variant=string(object(design).variant,'default'),color=variantTint(variant);
      if(slot==='seat')seat(b,0,0,0,1.45,false,color);
      else if(slot==='light')makeLantern(b,0,0,0,.85,color);
      else makeBirdhouse(b,0,0,0,color);
      copy.add(b.finish(this.material,copy.name+'-model'));
    }
    target.add(copy);
  }
  private makeDesignReply(slot:Exclude<MungapSceneSlot,'fork'|'bench'>):void {
    const p=OTHER_GIFT_POINTS[slot],x=p.x,z=p.z,y=this.ground(x,z)+p.yOffset,b=new Batch();
    if(slot==='cafe'){
      // Flowers added above, never replacing the captured source vase.
      const gy=y+.38;
      for(let i=0;i<5;i++){
        const a=i*2.4,dx=Math.cos(a)*.065,dz=Math.sin(a)*.065;
        b.column(x+dx*.55,gy+.115,z+dz*.55,.009,.011,.22,C.leaf,5);
        b.bulb(x+dx,gy+.25+(i%2)*.045,z+dz,.057,.04,.052,i%2?C.white:C.pink);
      }
    }else if(slot==='seat'){
      const qx=x+.33,qz=z-.05,gy=this.ground(x,z);b.box(qx,gy+.56,qz,.44,.07,.34,C.straw);
      const rx=x-1.20,rz=z+.05,ry=this.ground(rx,rz);clayPlanter(b,rx,ry,rz,.18,.26,C.clay,'round');bloom(b,rx,ry+.26,rz,.27,C.white,47);
    }else if(slot==='light'){
      for(const [dx,dz] of [[-.60,.80],[.60,.85],[0,1.45]]){const xx=x+dx,zz=z+dz;makeLantern(b,xx,this.ground(xx,zz),zz,.46,C.straw);}
    }else{
      const xx=x+.60,zz=z+.45,gy=this.ground(xx,zz);
      b.column(xx,gy+.055,zz,.24,.21,.11,C.clay,12);b.column(xx,gy+.115,zz,.19,.19,.012,0x85b5bc,12);
    }
    this.replyGroups[slot].add(b.finish(this.material,'mungap-'+slot+'-reply-props'));
  }
  private updateGarden():void {
    const items=activeGardenItems({placements:this.memory.placements??[]});
    const fingerprint=JSON.stringify(items);
    if(fingerprint===this.gardenFingerprint)return;
    this.gardenFingerprint=fingerprint;
    this.disposeModels(this.garden);this.garden.clear();
    const boxes=new Map(items.map(item=>[item.id,gardenFootprint(item)]));
    for(const item of items){
      const box=boxes.get(item.id);if(!box)continue;
      const parent=item.parentId?boxes.get(item.parentId):null;
      const parentItem=items.find(p=>p.id===item.parentId);
      const mount=parentItem?gardenMountPose(item,parentItem):null;
      const x=mount?.x??box.center.x,z=mount?.z??box.center.z;
      const y=parent?this.ground(parent.center.x,parent.center.z)+(mount?.yOffset??.72):this.ground(x,z);
      const b=new Batch(),angle=item.rotation*Math.PI/180;
      const w=item.mode==='grid'&&item.rotation%180===90?box.depth:box.width,d=item.mode==='grid'&&item.rotation%180===90?box.width:box.depth;
      renderGardenItem(b,item,w,d);
      const mesh=b.finish(this.material,'mungap-garden-'+item.id);
      mesh.position.set(x,y,z);mesh.rotation.y=-angle;this.garden.add(mesh);
    }
  }
  private makeLifeObjects():void {
    for(const id of [...RESIDENT_IDS,...ANIMAL_IDS]){
      const group=makeCharacter(id,this.material);this.lifeObjects.set(id,group);this.group.add(group);
      group.visible=false;
    }
  }
  private makeWildlife():void {
    this.wildlife.name='mungap-wildlife';
    const butterfly=new THREE.Group(),body=new Batch();
    body.bulb(0,0,0,.016,.018,.060,C.dark);butterfly.add(body.finish(this.material,'butterfly-body'));
    for(const side of [-1,1]){
      const b=new Batch();b.bulb(side*.058,0,0,.060,.009,.040,0xecc17f);b.bulb(side*.038,0,-.039,.038,.008,.033,C.pink);
      const wing=b.finish(this.material,'butterfly-wing');wing.userData.side=side;butterfly.add(wing);
    }
    this.butterfly=butterfly;this.wildlife.add(butterfly);
    const bird=new THREE.Group(),b=new Batch();b.bulb(0,.05,0,.08,.071,.13,C.stone);b.bulb(0,.12,.083,.051,.052,.05,C.cream);
    b.rock(0,.12,.141,.017,.015,.04,C.yellow);b.bulb(0,.05,-.12,.032,.027,.078,C.dark);
    bird.add(b.finish(this.material,'garden-bird'));bird.visible=false;this.bird=bird;this.wildlife.add(bird);
    this.group.add(this.wildlife);
  }
  get nearbyResident():MungapResidentPrompt|null {
    const p=this.life.nearby;if(!p)return null;
    const slots:Partial<Record<MungapLifeId,readonly GiftSlot[]>>={bomi:['fork'],yeoul:['bench','cafe'],chorok:['light','birdhouse'],kkotnim:['seat']};
    if(this.memory.gifts.some(g=>g.state==='replied'&&slots[p.id]?.includes(g.slot as GiftSlot)))
      return {...p,message:MUNGAP_VILLAGE_LIFE_T.reply};
    if(this.memory.pots?.length===0&&p.id==='kkotnim')
      return {...p,message:MUNGAP_VILLAGE_LIFE_T.firstWork};
    return p;
  }
  tickLife(hour:number,dt:number,player:MungapLifeTraveler|null,paused:boolean):void {
    if(!this.walkable||this.dead)return;
    this.life.update(hour,dt,player,paused);
    if(!paused&&Number.isFinite(dt)&&dt>=0&&dt<=.25)this.lifeTime+=dt;
    const wave=Math.sin(this.lifeTime*4);
    for(const state of this.life.characters){
      const group=this.lifeObjects.get(state.id);if(!group)continue;
      group.visible=state.active;group.position.set(state.x,(mungapPathDistance(state.x,state.z)<.8?this.routeGround:this.ground)(state.x,state.z),state.z);
      if(state.moving)group.rotation.y=state.heading;
      else if(this.life.nearby?.id===state.id&&player)group.rotation.y=Math.atan2(player.x-state.x,player.z-state.z);
      else group.rotation.y=state.heading;
      const action=group.getObjectByName('mungap-life-action');
      if(action)action.rotation.z=paused?0:wave*(state.id==='duri'||state.id==='moka'?.20:.09);
    }
    if(paused||!Number.isFinite(dt)||dt<0||dt>.25)return;
    const anchors=[{x:-514,z:1215},{x:-482,z:1215},{x:-508,z:1233}];
    const butterfly=this.butterfly!,bird=this.bird!,q=anchors[this.flowerAnchor];
    this.avoidingTime=Math.max(0,this.avoidingTime-dt);
    if((player?.running??player?.moving)&&player&&this.avoidingTime===0&&Math.hypot(player.x-butterfly.position.x,player.z-butterfly.position.z)<2.5){
      this.flowerAnchor=(this.flowerAnchor+1)%anchors.length;this.avoidingTime=3;
    }
    const x=q.x+Math.sin(this.lifeTime*.72)*.34,z=q.z+Math.cos(this.lifeTime*.64)*.32;
    const wanted=new THREE.Vector3(x,this.ground(x,z)+.42+Math.abs(Math.sin(this.lifeTime*1.5))*.16,z);
    if(butterfly.position.lengthSq()===0)butterfly.position.copy(wanted);else butterfly.position.lerp(wanted,Math.min(1,dt*4));
    for(const child of butterfly.children){if(child.userData.side)child.rotation.z=child.userData.side*Math.sin(this.lifeTime*14)*.72;}
    const bp=OTHER_GIFT_POINTS.birdhouse,reply=this.replyGroups.birdhouse.visible;
    bird.visible=reply&&(!player||Math.hypot(player.x-bp.x,player.z-bp.z)>2.5);
    bird.position.set(bp.x+.59,this.ground(bp.x+.59,bp.z+.45)+.13,bp.z+.45);
    bird.rotation.y=Math.sin(this.lifeTime*.5)*.7;
    this.wildlife.visible=this.memory.decorLevel!=='reduced';
  }
  setMemory(memory:MungapVisualMemory|null|undefined):void {
    if(this.dead)return;this.memory=memory??EMPTY_MEMORY;this.apply();
  }
  setPreview(preview:MungapPreviewState='live',slot?:MungapSceneSlot,source?:MungapProposalSource):void {
    if(this.dead)return;this.preview=preview;this.selected=slot;this.proposalSource=source;this.apply();
  }
  private apply():void {
    const full=this.memory.decorLevel!=='reduced';
    this.decor.visible=full;
    for(const [season,g] of this.seasonGroups)g.visible=full&&(this.memory.season??'summer')===season;
    const discovered=this.memory.discoveredSlots?.length??this.memory.gifts.filter(g=>g.state==='replied'||g.state==='seen').length;
    this.community.visible=discovered>=3&&this.preview!=='base';
    this.celebration.visible=full&&discovered>=5&&this.preview!=='base';
    if(this.walkable)this.updateGarden();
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
        const pot=this.proposalSource?.pot??this.memory.pots?.find(p=>p.location==='boatStand'),plant=this.proposalSource?.plant??this.memory.plants?.find(p=>p.id===pot?.plantId);
        const previewDraft=isBudSlot(slot)&&pot&&plant?{species:plant.species,color:plant.color,seed:plant.seed,design:pot.design}:slot==='cafe'?{design:pot?.design.form==='vase'?pot.design:this.memory.pots?.find(p=>p.design.form==='vase')?.design??defaultPotteryDesign('vase')}:this.proposalSource?.design?{design:this.proposalSource.design}:undefined;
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
export interface MungapPreviewOptions {ground?:MungapGround;water?:number;walkable?:boolean;renderer?:THREE.WebGLRenderer;}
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
  private selected?:MungapSceneSlot;
  private readonly onContextLost=(e:Event):void=>{e.preventDefault();this.lost=true;};
  private readonly onContextRestored=():void=>{this.lost=false;this.draw();};
  constructor(private readonly container:HTMLElement, private readonly options:MungapPreviewOptions={}) {
    this.water=options.water??0;
    this.canvas=options.renderer?.domElement??document.createElement('canvas');
    this.canvas.setAttribute('aria-label',MUNGAP_SCENE_TEXT.previewLabel);this.canvas.setAttribute('role','img');
    Object.assign(this.canvas.style,{display:'block',width:'100%',height:'100%',objectFit:'contain',aspectRatio:'4 / 3'});
    // Construct renderer before allocating buffers or adding canvas, in case
    // the browser does not provide a second WebGL context.
    this.renderer=options.renderer??new THREE.WebGLRenderer({canvas:this.canvas,antialias:true,powerPreference:'low-power',alpha:false});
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
      // Preserve the design's six-degree framing for both versions.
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
  update(memory:MungapVisualMemory|null|undefined,preview:MungapPreviewState='live',slot?:MungapSceneSlot,source?:MungapProposalSource):void {
    if(this.dead)return;
    this.selected=slot;this.village.setMemory(memory);this.village.setPreview(preview,slot,source);this.positionCamera();this.draw();
  }
  setWater(water:number):void {
    if(this.dead||!Number.isFinite(water))return;
    this.water=water;if(this.waterPlane)this.waterPlane.position.y=water;
    this.positionCamera();this.draw();
  }
  private positionCamera():void{
    if(this.selected&&!isBudSlot(this.selected)){
      const p=OTHER_GIFT_POINTS[this.selected],g=this.options.ground??illustrativeMungapGround,y=g(p.x,p.z)+p.yOffset;
      this.camera.fov=36;this.camera.position.set(p.x+3.5,y+2.8,p.z-5.1);this.camera.lookAt(p.x,y+.6,p.z);
    }else{
      this.camera.fov=MUNGAP_VIEW.fov;this.camera.position.set(W.x,this.water+MUNGAP_VIEW.waterOffset,W.z);const t=MUNGAP_VIEW.target;this.camera.lookAt(t.x,t.y,t.z);
    }
    this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld(true);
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
    this.scene.clear();this.renderer.renderLists.dispose();
    if(!this.options.renderer){this.renderer.dispose();this.renderer.forceContextLoss();}
    this.canvas.remove();
  }
}
