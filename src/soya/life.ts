import { SOYA_T_TEXT } from '../ui/texts';
import type { CampItem, CampMemory, Season, StarMemory } from './book';
export type { Season, CampItem, CampMemory, StarMemory } from './book';

export const CAMP_CENTER = Object.freeze({ x: 711, z: 147 });
export const CAMP_LAYOUT_REV = 1;
export const CAMP_RADIUS = 4;
export const CAMP_CORRIDOR = .8;
export const CAMP_FLOOR_SIZES = {
  tent: [2.4, 1.6], chair: [.7, .7], mat: [1.4, 1.8], table: [.92, .64],
} as const;
export const CAMP_NAMES = { tent: SOYA_T_TEXT.life_001, chair: SOYA_T_TEXT.life_002, lantern: SOYA_T_TEXT.life_003, mat: SOYA_T_TEXT.life_004, table: SOYA_T_TEXT.life_005, binoculars: SOYA_T_TEXT.life_006, telescope: SOYA_T_TEXT.life_007, radio: SOYA_T_TEXT.life_008 } as const;
export type CampId = keyof typeof CAMP_NAMES;
export type CampGround = (x: number, z: number) => number;
export type CampPoint = { u:number; v:number };
export type FloorItem = Extract<CampItem, {kind:'floor'}>;
export type CampCheck = { ok:true } | {ok:false; reason:string; item?:CampId};
export const CAMP_DEFAULT: readonly CampItem[] = Object.freeze([
  { id:'tent', kind:'floor', u4:3, v4:-7, turn:0 },
  { id:'chair', kind:'floor', u4:-6, v4:7, turn:18 },
  { id:'mat', kind:'floor', u4:6, v4:8, turn:0 },
  { id:'table', kind:'floor', u4:-1, v4:9, turn:0 },
  { id:'lantern', kind:'socket', parent:'table', socket:'left' },
  { id:'radio', kind:'socket', parent:'table', socket:'right' },
  { id:'binoculars', kind:'gear', mount:'neck' },
  { id:'telescope', kind:'fixed', turn:0 },
] as const satisfies CampItem[]);
const cloneItems = (items:readonly CampItem[]):CampItem[] => items.map(i=>({...i}));
const ok = ():CampCheck => ({ok:true});
const fail = (reason:string,item?:CampId):CampCheck => ({ok:false,reason,item});
const isTurn = (n:number) => Number.isInteger(n)&& n>=0 && n<24;
const isFloor = (i:CampItem): i is FloorItem => i.kind==='floor';
const rotate = (u:number,v:number,turn:number): CampPoint => {const angle=turn*Math.PI/12,c=Math.cos(angle),s=Math.sin(angle);return {u:u*c-v*s,v:u*s+v*c};};
const centre = (i:FloorItem):CampPoint => ({u:i.u4/4,v:i.v4/4});
const at = (i:FloorItem,u:number,v:number):CampPoint => {const p=centre(i),r=rotate(u,v,i.turn);return {u:p.u+r.u,v:p.v+r.v};};
function corners(i:FloorItem,extra=0):CampPoint[] {
  const [w,d]=CAMP_FLOOR_SIZES[i.id],a=w/2+extra,b=d/2+extra;
  return [at(i,-a,-b),at(i,a,-b),at(i,a,b),at(i,-a,b)];
}
function satOverlap(a:FloorItem,b:FloorItem,extra=.075):boolean {
  const pa=corners(a,extra),pb=corners(b,extra);
  const axes=[rotate(1,0,a.turn),rotate(0,1,a.turn),rotate(1,0,b.turn),rotate(0,1,b.turn)];
  return axes.every(axis=>{
    const ap=pa.map(p=>p.u*axis.u+p.v*axis.v),bp=pb.map(p=>p.u*axis.u+p.v*axis.v);
    return Math.max(...ap)>Math.min(...bp)+1e-8 && Math.max(...bp)>Math.min(...ap)+1e-8;
  });
}
function roundedDistance(p:CampPoint,i:FloorItem):number {
  const c=centre(i),local=rotate(p.u-c.u,p.v-c.v,-i.turn),[w,d]=CAMP_FLOOR_SIZES[i.id];
  return Math.hypot(Math.max(0,Math.abs(local.u)-w/2),Math.max(0,Math.abs(local.v)-d/2));
}
export function translatedCampGround(ground:CampGround,center:{x:number;z:number}):CampGround {
  return (x,z)=>ground(center.x+x-CAMP_CENTER.x,center.z+z-CAMP_CENTER.z);
}
/** Geometry used by the scene and walking gate, in the camp's saved local coordinates. */
export function campFloorClearance(items:readonly CampItem[],u:number,v:number):number {
  let best=Infinity;
  for (const i of items.filter(isFloor)) {
    const c=centre(i),q=rotate(u-c.u,v-c.v,-i.turn),[w,d]=CAMP_FLOOR_SIZES[i.id];
    const x=Math.abs(q.u)-w/2,z=Math.abs(q.v)-d/2;
    best=Math.min(best,Math.hypot(Math.max(0,x),Math.max(0,z))+Math.min(0,Math.max(x,z)));
  }
  return best;
}
/** Footprint points incl. corners, centres and edge midpoints. Dense sample catches local terrain changes. */
function floorProbes(i:FloorItem):CampPoint[] {
  const [w,d]=CAMP_FLOOR_SIZES[i.id],nx=Math.ceil(w/.1),ny=Math.ceil(d/.1),result:CampPoint[]=[];
  for(let j=0;j<=ny;j++)for(let k=0;k<=nx;k++) result.push(at(i,w*(k/nx-.5),d*(j/ny-.5)));
  result.push(at(i,0,0));return result;
}
/** Walkable radius and continuous clearance, for each .2 m segment rather than node only. */
function passable(p:CampPoint,items:readonly FloorItem[],ground:CampGround):boolean {
  return Math.hypot(p.u,p.v)<=CAMP_RADIUS-.28+1e-8 && items.every(i=>roundedDistance(p,i)>=.28-1e-8) && Number.isFinite(ground(CAMP_CENTER.x+p.u,CAMP_CENTER.z+p.v));
}
function reachable(items:readonly FloorItem[],ground:CampGround):CampPoint[] {
  const unit=.2,extent=19, points=new Map<string,CampPoint>(), queue:CampPoint[]=[];
  for(let y=-extent;y<=extent;y++)for(let x=-extent;x<=extent;x++){
    const p={u:x*unit,v:y*unit};if(passable(p,items,ground))points.set(`${x},${y}`,p);
  }
  // The east/west corridor must allow access from either side; any corridor point is accessible.
  const seen=new Set<string>();
  for(const [key,p] of points)if(Math.abs(p.v)<1e-8){seen.add(key);queue.push(p);}
  for(let n=0;n<queue.length;n++){
    const p=queue[n];const x=Math.round(p.u/unit),y=Math.round(p.v/unit);
    for(const [dx,dy] of [[0,1],[1,0],[-1,0],[0,-1]]){
      const key=`${x+dx},${y+dy}`,next=points.get(key);if(!next||seen.has(key))continue;
      if(!passable({u:(p.u+next.u)/2,v:(p.v+next.v)/2},items,ground))continue;
      seen.add(key);queue.push(next);
    }
  }
  return queue;
}
function accessCandidates(i:FloorItem):CampPoint[] {
  const [w,d]=CAMP_FLOOR_SIZES[i.id];
  if(i.id==='tent')return [.32,.5,.7].flatMap(offset=>[-w*.25,0,w*.25].map(u=>at(i,u,d/2+offset)));
  if(i.id==='chair')return [.32,.5,.7].flatMap(offset=>[-w*.25,0,w*.25].map(u=>at(i,u,-d/2-offset)));
  return [.32,.5,.7].flatMap(offset=>[at(i,-w/2-offset,0),at(i,w/2+offset,0),at(i,0,-d/2-offset),at(i,0,d/2+offset)]);
}
/** Return position from the object, nearest valid accessible point preferred, or null. */
export function campExitPoint(id:CampId,items:readonly CampItem[],ground:CampGround):CampPoint|null {
  const floor=items.filter(isFloor),i=floor.find(f=>f.id===id);if(!i)return null;
  const network=reachable(floor,ground);
  return accessCandidates(i).find(p=>passable(p,floor,ground)&&network.some(n=>Math.hypot(n.u-p.u,n.v-p.v)<=.16&&passable({u:(n.u+p.u)/2,v:(n.v+p.v)/2},floor,ground)))??null;
}
/** Verify only sandbox camp geometry. This function does not grant island access or open the trail. */
export function validateCamp(items:readonly CampItem[],ground:CampGround):CampCheck {
  const ids=new Set<string>();if(items.length>8)return fail(SOYA_T_TEXT.life_009);
  for(const item of items){
    if(!(item.id in CAMP_NAMES)||ids.has(item.id))return fail(SOYA_T_TEXT.life_010,item.id);
    ids.add(item.id);
    if(item.kind==='floor'){
      if(!(item.id in CAMP_FLOOR_SIZES)||!Number.isInteger(item.u4)||!Number.isInteger(item.v4)||!isTurn(item.turn))return fail(SOYA_T_TEXT.life_011,item.id);
      const cs=corners(item);
      if(cs.some(p=>Math.hypot(p.u,p.v)>CAMP_RADIUS+1e-8))return fail(SOYA_T_TEXT.life_012,item.id);
      const vs=cs.map(p=>p.v);
      if(Math.min(...vs)<CAMP_CORRIDOR+1e-8&&Math.max(...vs)>-CAMP_CORRIDOR-1e-8)return fail(SOYA_T_TEXT.life_013,item.id);
      const h=floorProbes(item).map(p=>ground(CAMP_CENTER.x+p.u,CAMP_CENTER.z+p.v));
      if(h.some(y=>!Number.isFinite(y))||Math.max(...h)-Math.min(...h)>.12+1e-8)return fail(SOYA_T_TEXT.life_014,item.id);
    }else if(item.kind==='socket'){
      if(item.parent!=='table'||!items.some(i=>i.id==='table'&&i.kind==='floor')||(item.id==='lantern'&&item.socket!=='left')||(item.id==='radio'&&item.socket!=='right')||!['radio','lantern'].includes(item.id))return fail(SOYA_T_TEXT.life_015,item.id);
    }else if(item.kind==='gear'){
      if(item.id!=='binoculars'||!['neck','tent'].includes(item.mount)||(item.mount==='tent'&&!items.some(i=>i.id==='tent'&&i.kind==='floor')))return fail(SOYA_T_TEXT.life_016,item.id);
    }else if(item.kind==='fixed'){
      if(item.id!=='telescope'||!isTurn(item.turn))return fail(SOYA_T_TEXT.life_017,item.id);
    }else return fail(SOYA_T_TEXT.life_018);
  }
  const floor=items.filter(isFloor);
  for(let i=0;i<floor.length;i++)for(let j=i+1;j<floor.length;j++)if(satOverlap(floor[i],floor[j])) return fail(SOYA_T_TEXT.life_019,floor[j].id);
  for(const i of floor)if(i.id!=='table'&&!campExitPoint(i.id,items,ground))return fail(SOYA_T_TEXT.life_020,i.id);
  return ok();
}
/** Restore only still valid things, preserving invalid items in a separate inventory without writes. */
export function restoreCamp(memory:CampMemory,ground:CampGround):{placed:CampItem[];inventory:CampItem[]} {
  let placed:CampItem[]=[];const inventory:CampItem[]=[];
  const source=cloneItems(memory.items).sort((a,b)=>Number(!isFloor(a))-Number(!isFloor(b)));
  for(const item of source){if(validateCamp([...placed,item],ground).ok)placed=[...placed,item];else inventory.push(item);}
  return {placed,inventory};
}
/** Explicit-confirm editing; rejects invalid candidates, preserves saved revision and bounded undo. */
export class CampEditor {
  private base:CampMemory;private currentItems:CampItem[];private history:CampItem[][]=[];
  constructor(memory:CampMemory,private readonly ground:CampGround){this.base={...memory,items:cloneItems(memory.items)};this.currentItems=restoreCamp(memory,ground).placed;}
  get items():CampItem[]{return cloneItems(this.currentItems);}
  get saved():CampMemory{return {...this.base,items:cloneItems(this.base.items)};}
  get canUndo():boolean{return this.history.length>0;}
  private change(candidate:CampItem[]):CampCheck{
    const check=validateCamp(candidate,this.ground);if(!check.ok)return check;
    this.history.push(cloneItems(this.currentItems));if(this.history.length>10)this.history.shift();
    this.currentItems=cloneItems(candidate);return ok();
  }
  put(item:CampItem):CampCheck{return this.change([...this.currentItems.filter(i=>i.id!==item.id),item]);}
  move(id:CampId,du4:number,dv4:number):CampCheck{
    const i=this.currentItems.find(i=>i.id===id);
    if(!i||i.kind!=='floor'||!Number.isInteger(du4)||!Number.isInteger(dv4))return fail(SOYA_T_TEXT.life_021,id);
    return this.put({...i,u4:i.u4+du4,v4:i.v4+dv4});
  }
  rotate(id:CampId,delta:number):CampCheck{
    const i=this.currentItems.find(i=>i.id===id);if(!i||(i.kind!=='floor'&&i.kind!=='fixed')||!Number.isInteger(delta))return fail(SOYA_T_TEXT.life_022,id);
    return this.put({...i,turn:((i.turn+delta)%24+24)%24});
  }
  remove(id:CampId):CampCheck{
    return this.change(this.currentItems.filter(i=>i.id!==id&&!(id==='table'&&i.kind==='socket')&&!(id==='tent'&&i.kind==='gear'&&i.mount==='tent')));
  }
  defaults():CampCheck{return this.change(restoreCamp({revision:this.base.revision,layoutRev:CAMP_LAYOUT_REV,items:cloneItems(CAMP_DEFAULT)},this.ground).placed);}
  undo():boolean{const prev=this.history.pop();if(!prev)return false;this.currentItems=prev;return true;}
  cancel():void{this.currentItems=restoreCamp(this.base,this.ground).placed;this.history=[];}
  confirm():CampMemory|null{
    if(!validateCamp(this.currentItems,this.ground).ok||!Number.isSafeInteger(this.base.revision+1))return null;
    // Return a candidate only. Caller's transaction must persist it before accepting.
    return {revision:this.base.revision+1,layoutRev:CAMP_LAYOUT_REV,items:this.items};
  }
}

export type StarId=StarMemory['id'];
export type StarSource=StarMemory['sources'][number];
export type StarEdge=readonly [number,number];
type StarCard={name:string;hint:string;result:string;points:readonly (readonly [number,number])[];edges:readonly StarEdge[]};
export const STAR_CARDS:Readonly<Record<StarId,StarCard>>={
  toes:{name:SOYA_T_TEXT.life_023,hint:SOYA_T_TEXT.life_024,result:SOYA_T_TEXT.life_025,points:[[.2,.34],[.5,.60],[.5,.21],[.8,.34]],edges:[[0,1],[1,2],[1,3]]},
  boat:{name:SOYA_T_TEXT.life_026,hint:SOYA_T_TEXT.life_027,result:SOYA_T_TEXT.life_028,points:[[.15,.51],[.33,.73],[.72,.73],[.87,.51]],edges:[[0,1],[1,2],[2,3],[3,0]]},
  pine:{name:SOYA_T_TEXT.life_029,hint:SOYA_T_TEXT.life_030,result:SOYA_T_TEXT.life_031,points:[[.21,.77],[.43,.56],[.65,.34],[.76,.17],[.27,.29]],edges:[[0,1],[1,2],[2,3],[1,4]]},
};
const edgeKey=(a:number,b:number)=>`${Math.min(a,b)}-${Math.max(a,b)}`;
export type StarStep='selected'|'added'|'duplicate'|'wrong'|'cancelled'|'complete';
export const STAR_IDS = Object.keys(STAR_CARDS) as StarId[];
/** Day/night values continuous across midnight; sky eligibility only 20:00–05:00. */
export function starLighting(hour:number):{brightness:number;lantern:number;skyAllowed:boolean;phase:'day'|'dusk'|'night'|'dawn'}{
  const h=((hour%24)+24)%24;
  if(!Number.isFinite(h))return{brightness:0,lantern:0,skyAllowed:false,phase:'day'};
  if(h>=6&&h<17)return {brightness:0,lantern:0,skyAllowed:false,phase:'day'};
  if(h>=17&&h<20){const f=(h-17)/3;return {brightness:f,lantern:f,skyAllowed:false,phase:'dusk'};}
  if(h>=5&&h<6){const f=6-h;return {brightness:f,lantern:f,skyAllowed:false,phase:'dawn'};}
  return {brightness:1,lantern:1,skyAllowed:true,phase:'night'};
}
/** Undirected line puzzle; invalid gestures cannot delete earned lines. */
export class StarDrawing {
  private lines:StarEdge[]=[];private point:number|null=null;private method:StarSource;
  constructor(readonly id:StarId,source:StarSource='paper'){this.method=source;}
  get source():StarSource{return this.method;}
  get selected():number|null{return this.point;}
  get edges():StarEdge[]{return this.lines.map(e=>[...e] as StarEdge);}
  get complete():boolean{return this.lines.length===STAR_CARDS[this.id].edges.length;}
  selectPoint(index:number):StarStep{
    if(!Number.isInteger(index)||index<0||index>=STAR_CARDS[this.id].points.length)return 'wrong';
    if(this.point===null){this.point=index;return 'selected';}
    const a=this.point;this.point=null;
    if(a===index)return 'cancelled';const key=edgeKey(a,index);
    if(!STAR_CARDS[this.id].edges.some(([x,y])=>edgeKey(x,y)===key))return 'wrong';
    if(this.lines.some(([x,y])=>edgeKey(x,y)===key))return 'duplicate';
    this.lines.push([a,index]);return this.complete?'complete':'added';
  }
  undo():boolean{this.point=null;return !!this.lines.pop();}
  cancelPoint():void{this.point=null;}
  hint():StarEdge|null{return STAR_CARDS[this.id].edges.find(([a,b])=>!this.lines.some(([x,y])=>edgeKey(a,b)===edgeKey(x,y)))??null;}
  trace():StarStep{const next=this.hint();if(!next)return 'complete';this.point=null;this.selectPoint(next[0]);return this.selectPoint(next[1]);}
  fallbackToPaper():void{this.method='paper';}
  finish(existing:readonly StarMemory[]):StarMemory[]{
    const result:StarMemory[]=existing.map(s=>({id:s.id,sources:[...s.sources]}));
    if(!this.complete)return result;
    const found=result.find(s=>s.id===this.id);
    if(found){if(!found.sources.includes(this.method))found.sources.push(this.method);}else result.push({id:this.id,sources:[this.method]});
    return result;
  }
}

export type SeasonLook={name:string;plants:string;paper:string;cloth:string;wind:number;note:string;suggestion:string;detail:string};
export const SEASONS:Readonly<Record<Season,SeasonLook>>={
  spring:{name:SOYA_T_TEXT.controller_030,plants:'#91B76A',paper:'#FFF8DF',cloth:'#B1D89B',wind:.55,note:SOYA_T_TEXT.life_032,suggestion:SOYA_T_TEXT.life_033,detail:SOYA_T_TEXT.life_034},
  summer:{name:SOYA_T_TEXT.controller_031,plants:'#346E54',paper:'#FFF5DA',cloth:'#81C9D8',wind:.7,note:SOYA_T_TEXT.life_035,suggestion:SOYA_T_TEXT.life_036,detail:SOYA_T_TEXT.life_037},
  autumn:{name:SOYA_T_TEXT.controller_032,plants:'#B39765',paper:'#F8E5C0',cloth:'#566E85',wind:.85,note:SOYA_T_TEXT.life_038,suggestion:SOYA_T_TEXT.life_039,detail:SOYA_T_TEXT.life_040},
  winter:{name:SOYA_T_TEXT.controller_033,plants:'#9DA7A1',paper:'#F5EFDF',cloth:'#A4B7C0',wind:.45,note:SOYA_T_TEXT.life_041,suggestion:SOYA_T_TEXT.life_042,detail:SOYA_T_TEXT.life_043},
};
export const SEASON_IDS=Object.keys(SEASONS) as Season[];
export const SEASON_TRANSITION_SECONDS=.6;
export class SeasonSelection {
  private committed:Season;private candidate:Season;private pending=false;
  constructor(initial:Season='summer'){this.committed=initial;this.candidate=initial;}
  get current():Season{return this.committed;}
  get previewSeason():Season{return this.candidate;}
  get isPending():boolean{return this.pending;}
  preview(season:Season):void{if(!this.pending&&SEASON_IDS.includes(season))this.candidate=season;}
  apply(canApply=true):boolean{if(!canApply||this.pending)return false;this.committed=this.candidate;return true;}
  async applyAsync(save:(season:Season)=>Promise<boolean|void>|boolean|void,canApply=true):Promise<boolean>{
    if(!canApply||this.pending)return false;
    this.pending=true;const candidate=this.candidate;
    try{if(await save(candidate)===false)return false;this.committed=candidate;return true;}
    catch{return false;}
    finally{this.pending=false;}
  }
  cancel():void{if(!this.pending)this.candidate=this.committed;}
}
