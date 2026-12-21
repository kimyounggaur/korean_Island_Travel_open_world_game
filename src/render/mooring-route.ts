// A007 standalone reference. Pure render geometry only, no imports from the game.
export type Vec3 = { x: number; y: number; z: number };
export type Side = -1 | 1;
export type Slack = 'tight' | 'generous' | null | undefined;
export type MatrixElements = ArrayLike<number>;
export interface PierFrame {
  root: {x:number;z:number}; len:number;
  forward: {x:number;z:number}; right: {x:number;z:number};
}
export const A007 = Object.freeze({
  DECK_Y: 5.1,
  HALF_WIDTH: 1.5,
  POST_T: 1.07,
  POST_BACK: 1.15,
  RING_HIGH: .300,
  RING_LOW: .254,
  RING_CENTER_RADIUS: .135,
  ROPE_RADIUS: .022,
  MAX_NECK_RADIUS: .110,
  EDGE_HEIGHT: .042,
  EDGE_OUTBOARD: .060,
  LOADED_CLEAT_X: 1.09198081,
  LOADED_CLEAT_Y: .907,
  LOADED_CLEAT_Z: -1.49,
});
type Cubic = [Vec3,Vec3,Vec3,Vec3];
interface Route {
  // Local axes: x=positive outboard, y=height above deck, z=distance along
  // relative to the seaward end. Convert every axis once via localToWorld.
  segments: Cubic[];
  anchorWorld: Vec3;
  ringWorld: Vec3;
  loopsVisible:boolean;
}
const v=(x:number,y:number,z:number):Vec3=>({x,y,z});
const add=(a:Vec3,b:Vec3,k=1)=>v(a.x+k*b.x,a.y+k*b.y,a.z+k*b.z);
const sub=(a:Vec3,b:Vec3)=>add(a,b,-1);
const lerp=(a:Vec3,b:Vec3,t:number)=>add(a,sub(b,a),t);
const finite=(a:Vec3)=>Number.isFinite(a.x)&&Number.isFinite(a.y)&&Number.isFinite(a.z);
const dot=(a:{x:number;z:number},b:{x:number;z:number})=>a.x*b.x+a.z*b.z;

export function loadedCleatLocal(side:Side):Vec3 {
  return v(-side*A007.LOADED_CLEAT_X,A007.LOADED_CLEAT_Y,A007.LOADED_CLEAT_Z);
}
/** Three.js Matrix4.elements: column-major world affine matrix. Never derive
 * the endpoint from tide height alone. Matrix belongs to the visible boat. */
export function applyAffine(matrix: MatrixElements, p: Vec3): Vec3|null {
  if(matrix.length!==16 || !Array.from(matrix).every(Number.isFinite)) return null;
  if(Math.abs(matrix[3])+Math.abs(matrix[7])+Math.abs(matrix[11])+Math.abs(matrix[15]-1)>1e-7) return null;
  const a=v(matrix[0]*p.x+matrix[4]*p.y+matrix[8]*p.z+matrix[12],
            matrix[1]*p.x+matrix[5]*p.y+matrix[9]*p.z+matrix[13],
            matrix[2]*p.x+matrix[6]*p.y+matrix[10]*p.z+matrix[14]);
  return finite(a)?a:null;
}
function pierValid(site:PierFrame):boolean {
  const {root,forward:f,right:r,len}=site;
  return [root.x,root.z,len,f.x,f.z,r.x,r.z].every(Number.isFinite)
    && len>=6 && Math.abs(dot(f,f)-1)<.00001 && Math.abs(dot(r,r)-1)<.00001
    && Math.abs(dot(f,r))<.00001;
}
export function localToWorld(site:PierFrame,side:Side,p:Vec3):Vec3 {
  const s=site.len+p.z,t=side*p.x;
  return v(site.root.x+s*site.forward.x+t*site.right.x,
    A007.DECK_Y+p.y,site.root.z+s*site.forward.z+t*site.right.z);
}
function worldToLocal(site:PierFrame,side:Side,p:Vec3):Vec3 {
  const q={x:p.x-site.root.x,z:p.z-site.root.z};
  return v(side*dot(q,site.right),p.y-A007.DECK_Y,dot(q,site.forward)-site.len);
}

/** Return null only for absent/invalid render state. Caller first hides the
 * previous rope + loops. On success update both with the current frame.
 * The two closed turns intentionally match the existing gameplay decoration.
 * A short protected crossing keeps the rope radius clear under low-tide bob. */
export function planRopeRoute(
  site:PierFrame|null|undefined,
  side:Side|null|undefined,
  boatWorld:MatrixElements|null|undefined,
  slack:Slack,
  anchorLocal?:Vec3
):Route|null {
  if(!site||!pierValid(site)||(side!==1&&side!==-1)||!boatWorld) return null;
  if(slack!=null&&slack!=='tight'&&slack!=='generous')return null;
  const anchorWorld=applyAffine(boatWorld,anchorLocal??loadedCleatLocal(side));
  if(!anchorWorld) return null;
  const e=worldToLocal(site,side,anchorWorld);
  // Guards for corrupt/mismatched frames, not a new berth or tide test.
  // Current valid mooring pose remains fixed in x/z/h. Bob/roll/pitch
  // alter local coordinates by a few centimetres. Unexpected relocation
  // must clear stale visuals; gameplay state remains untouched.
  if(e.x<1.85||e.x>3.4||e.z< -1.72||e.z>-.82||e.y< -8||e.y>2) return null;
  const loops=slack!=null, sag=slack==='tight'?.02:slack==='generous'?.14:.10;
  const a=loops?v(1.07,.30,-1.015):v(1.1652627944,.30,-1.095);
  const c1=loops?v(1.287,.30,-1.015):v(1.28650635095,.30,-1.025);
  const edge=v(1.50,A007.EDGE_HEIGHT,-1.05),lead=v(1.56,A007.EDGE_HEIGHT,-1.05);
  const mid=lerp(lead,e,.5);mid.y-=sag;
  const ax=sub(e,lead),approach=lerp(e,mid,.25);approach.y-=sag*.48;
  return {
    anchorWorld,ringWorld:localToWorld(site,side,v(1.07,.30,-1.15)),loopsVisible:loops,
    segments:[
      [a,c1,v(1.43,A007.EDGE_HEIGHT,-1.05),edge],
      [edge,lerp(edge,lead,1/3),lerp(edge,lead,2/3),lead],
      [lead,v(lead.x+.05,lead.y,lead.z),add(mid,ax,-.14),mid],
      [mid,add(mid,ax,.14),approach,e],
    ],
  };
}
export function bezier(p:Cubic,t:number):Vec3{
  const u=1-t,w0=u*u*u,w1=3*t*u*u,w2=3*t*t*u,w3=t*t*t;
  return v(p[0].x*w0+p[1].x*w1+p[2].x*w2+p[3].x*w3,
    p[0].y*w0+p[1].y*w1+p[2].y*w2+p[3].y*w3,
    p[0].z*w0+p[1].z*w1+p[2].z*w2+p[3].z*w3);
}
export function deckDistance(p:Vec3):number {
  // Conservative clearance from the entire volume x<=1.5, y<=0.
  // Extending along/down to infinity makes the proof independent of deck
  // panel lengths or bevels. Assumes any decorative protrusion is inspected
  // separately (actual GLB triangle verification also supplied).
  return Math.hypot(Math.max(0,p.x-A007.HALF_WIDTH),Math.max(0,p.y));
}
