import type { IjakLayout, IjakPoint } from '../ijak/layout';
import { isDryPoint, routeGrade } from '../ijak/layout';
import type { SoijakLayout, SoijakRouteNode } from '../soijak/layout';
import type { ObsSpot } from '../photo/flow';
import type { BoardSpot } from '../ijak/spots';
import { pierPoint, type HeightAt, type PierSite, type XZ } from '../world/pier-plan';
import type { IslandId } from '../journal/record-box';

export interface StoryPlacement {
  layout: IjakLayout | null;
  soijak: SoijakLayout | null;
  studio?: IjakPoint;
  viewpoints: readonly ObsSpot[];
  ground: HeightAt;
  waterGround: HeightAt;
  highWater: number;
  blockedGround(x:number,z:number):boolean;
  gate(x:number,z:number,a:number,b:number):boolean;
  sites: readonly PierSite[];
  boards?: Record<IslandId, BoardSpot>;
  seungShelter?: XZ;
}
export interface StoryPoint extends IjakPoint { yaw:number }
const distance = (a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);
function dry(d:StoryPlacement,p:XZ): boolean {
  return isDryPoint(p.x,p.z,d.ground,d.highWater,d.blockedGround,d.waterGround);
}
function segment(d:StoryPlacement,a:XZ,b:XZ):boolean {
  if (distance(a,b)<.001) return dry(d,a);
  // The game's collision and water rules; 1m wide sampled lane.
  return Number.isFinite(routeGrade([a,b],1,d.ground,d.highWater,d.blockedGround,
    (x,z,a,b)=>d.gate(x,z,a,b)?'ok':'wall',d.waterGround));
}
function dryCircle(d:StoryPlacement,p:XZ,r:number):boolean {
  if(!dry(d,p))return false;
  // Match the reading and tune interaction checks, including the height
  // difference and access from inside the disk, not just its perimeter.
  const y=d.ground(p.x,p.z);
  const clear=(dx:number,dz:number)=>{
    const q={x:p.x+dx,z:p.z+dz};
    return dry(d,q)&&Math.abs(d.ground(q.x,q.z)-y)<=1.3&&
      d.gate(p.x,p.z,q.x,q.z)&&d.gate(q.x,q.z,p.x,p.z);
  };
  for(let x=-r;x<=r;x+=.5)for(let z=-r;z<=r;z+=.5)
    if(x*x+z*z<=r*r&&!clear(x,z))return false;
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8,dx=Math.sin(a)*r,dz=Math.cos(a)*r;
    if(!clear(dx,dz)||!clear(dx/2,dz/2))return false;
  }
  return true;
}
function point(d:StoryPlacement,p:XZ,anchor:XZ):StoryPoint{
  return {...p,y:d.ground(p.x,p.z),yaw:Math.atan2(anchor.x-p.x,anchor.z-p.z)};
}
const ramp = (d:StoryPlacement,id:string):XZ|undefined=>{
  const site=d.sites.find(s=>s.id===id&&s.ramp&&s.berths.some(b=>b.enabled));
  const last=site?.ramp?.inlandPath.at(-1);
  return site&&last?pierPoint(site,last.s,last.t):undefined;
};
function candidates(a:XZ,radii:number[],towards=0):XZ[]{
  return radii.flatMap(r=>Array.from({length:16},(_,i)=>{
    const t=towards+Math.PI/8*i;
    return {x:a.x+Math.sin(t)*r,z:a.z+Math.cos(t)*r};
  }));
}
function outsideBoards(d:StoryPlacement,p:XZ):boolean{
  return !Object.values(d.boards??{}).some(b=>b.valid&&distance(b,p)<=2.5);
}
function slope(d:StoryPlacement,p:XZ):boolean{
  return Math.hypot(d.ground(p.x+.5,p.z)-d.ground(p.x-.5,p.z),
    d.ground(p.x,p.z+.5)-d.ground(p.x,p.z-.5))<=.35;
}

/** Internal survey evidence. Never rendered as a map hint or course. */
export interface StoryApproach {
  at: StoryPoint;
  /** Dry lane from the end of the current pier's ramp to the reading position. */
  path: XZ[];
}
function lane(d:StoryPlacement,path:XZ[]):boolean {
  return path.slice(1).every((next,i)=>segment(d,path[i],next));
}
/** Check the connection all the way to the ramp with the *placed* studio
 * furniture. A dry point next to an isolated worktable is not a valid proof. */
function soijakApproaches(d:StoryPlacement):XZ[][] {
  const layout=d.soijak,root=ramp(d,'soijak-pier');
  if(!layout || !root || distance(root,layout.rampEnd)>.01)return [];
  const paths=new Map<SoijakRouteNode,XZ[]>([['ramp',[root]]]);
  // Extend each reachable node once, following the current layout in either
  // direction. Only ground routes are eligible for these two activities.
  for(const [from,path] of paths){
    for(const route of layout.routes){
      if(route.surface==='deck'||(route.from!==from&&route.to!==from))continue;
      const forward=route.from===from,next=forward?route.to:route.from;
      if(paths.has(next))continue;
      const edge=forward?route.points:[...route.points].reverse();
      if(edge.length<2||distance(path.at(-1)!,edge[0])>.001||!lane(d,edge))continue;
      paths.set(next,[...path,...edge.slice(1)]);
    }
  }
  const approaches:XZ[][]=[];
  for(const node of ['flowers','rest','studio'] as const){
    const path=paths.get(node);
    if(path)approaches.push(path);
  }
  const studio=paths.get('studio');
  if(studio&&d.studio&&segment(d,studio.at(-1)!,d.studio))approaches.push([...studio,d.studio]);
  return approaches;
}

export function soijakPaperApproach(d:StoryPlacement):StoryApproach|null {
  const a=d.studio??d.soijak?.zones.studio;
  if(!a||!d.soijak)return null;
  const approaches=soijakApproaches(d);
  if(!approaches.length)return null;
  for(const p of candidates(a,[3,4,5])){
    if(!dryCircle(d,p,2.5)||!outsideBoards(d,p))continue;
    const path=approaches.find(route=>segment(d,route.at(-1)!,p));
    if(path)return {at:point(d,p,a),path:[...path,p]};
  }
  return null;
}
export function soijakPaper(d:StoryPlacement):StoryPoint|null {
  return soijakPaperApproach(d)?.at??null;
}
export function soijakTuneApproach(d:StoryPlacement,paper?:StoryPoint|null):StoryApproach|null{
  const a=d.studio??d.soijak?.zones.studio;
  if(!a||!d.soijak)return null;
  const approaches=soijakApproaches(d);
  if(!approaches.length)return null;
  for(const p of candidates(a,[5,6,7,8])){
    if((paper&&distance(p,paper)<4.5)||!slope(d,p)||!outsideBoards(d,p)||!dryCircle(d,p,2.1))continue;
    if(d.soijak.routes.some(route=>route.points.some(q=>distance(q,p)<1.5)))continue;
    const path=approaches.find(route=>segment(d,route.at(-1)!,p));
    if(path)return {at:point(d,p,a),path:[...path,p]};
  }
  return null;
}
export function soijakTune(d:StoryPlacement,paper?:StoryPoint|null):StoryPoint|null{
  return soijakTuneApproach(d,paper)?.at??null;
}
export function seungTuneApproach(d:StoryPlacement):StoryApproach|null{
  const root=ramp(d,'seungbong-pier'),a=d.seungShelter??d.boards?.seungbong??root;
  if(!a||!root)return null;
  const approach=d.boards?.seungbong?.valid?d.boards.seungbong:root;
  for(const p of candidates(a,[5,6,7,8])){
    if(!slope(d,p)||!outsideBoards(d,p)||!dryCircle(d,p,2.1)||distance(root,p)<3)continue;
    const path=segment(d,root,p)?[root,p]:[root,approach,p];
    if(path.length===2||lane(d,path))return {at:point(d,p,a),path};
  }
  return null;
}
export function seungTune(d:StoryPlacement):StoryPoint|null{
  return seungTuneApproach(d)?.at??null;
}
/** Search inward within the 12 m observation radius. 2.5 m reading disk is always dry. */
export function seungPaperApproach(d:StoryPlacement, vp:ObsSpot):StoryApproach|null{
  const root=ramp(d,'seungbong-pier');
  if(!root)return null;
  // Surveyed on the shipped terrain at the maximum model tide. Re-check the entire
  // 1 m lane on startup rather than searching hundreds of grid cells every time.
  // The final centre is 9.5 m inland from the viewpoint; its reading disk stays within 12 m.
  const surveyed={x:1158.755873005089,z:229.02172621857636};
  const surveyedPath=[root,
    {x:570.9660040702169,z:-193.80373813676636},
    {x:582.9660040702169,z:-181.80373813676636},
    {x:586.9660040702169,z:-161.80373813676636},
    {x:1034.966004070217,z:174.19626186323364},
    {x:1074.966004070217,z:178.19626186323364},surveyed];
  if(distance(surveyed,vp)+2.5<=12.00001&&dryCircle(d,surveyed,2.5)&&
     lane(d,surveyedPath))return {at:point(d,surveyed,root),path:surveyedPath};
  const inland=Math.atan2(root.x-vp.x,root.z-vp.z);
  const c=candidates(vp,[9,9.5,8.5,8,7.5],inland)
    .filter(p=>distance(p,vp)+2.5<=12.00001&&dryCircle(d,p,2.5))
    .sort((a,b)=>(d.ground(b.x,b.z)-d.ground(a.x,a.z))||distance(a,root)-distance(b,root));
  // Path search once only, away from frames: 4 m cells, sample path at 0.5 m
  // and do not advertise a ground route lacking a continuous dry lane.
  for(const p of c.slice(0,4)){
    const path=reachable(d,root,p);
    if(path)return {at:point(d,p,root),path};
  }
  return null;
}
export function seungPaper(d:StoryPlacement,vp:ObsSpot):StoryPoint|null{
  return seungPaperApproach(d,vp)?.at??null;
}

/** A small bounded, bidirectional-edge grid search. Each candidate edge is sampled using the same dry/gate checks. */
function reachable(d:StoryPlacement,start:XZ,end:XZ):XZ[]|null{
  if(segment(d,start,end))return [start,end];
  const step=4, margin=120;
  const minX=Math.min(start.x,end.x)-margin,maxX=Math.max(start.x,end.x)+margin;
  const minZ=Math.min(start.z,end.z)-margin,maxZ=Math.max(start.z,end.z)+margin;
  const key=(x:number,z:number)=>x+','+z;
  const ix=Math.round((start.x-minX)/step),iz=Math.round((start.z-minZ)/step);
  type Node={x:number;z:number;score:number;cost:number;parent?:Node};
  const open:Node[]=[];
  const best=new Map<string,number>();
  const add=(x:number,z:number,cost:number,parent?:Node)=>{
    const q={x:minX+x*step,z:minZ+z*step},k=key(x,z);
    if(q.x<minX||q.x>maxX||q.z<minZ||q.z>maxZ||!dry(d,q)||cost>=(best.get(k)??Infinity))return;
    best.set(k,cost);open.push({x,z,cost,score:cost+distance(q,end),parent});
  };
  // Connect the exact ramp end to lattice cells without assuming it is on-grid.
  for(let x=ix-2;x<=ix+2;x++)for(let z=iz-2;z<=iz+2;z++){
    const q={x:minX+x*step,z:minZ+z*step};
    if(segment(d,start,q))add(x,z,distance(start,q));
  }
  let visits=0;
  while(open.length&&visits++<20000){
    let index=0;
    for(let i=1;i<open.length;i++)if(open[i].score<open[index].score)index=i;
    const n=open[index];open[index]=open[open.length-1];open.pop();
    if(n.cost!==best.get(key(n.x,n.z)))continue;
    const p={x:minX+n.x*step,z:minZ+n.z*step};
    if(distance(p,end)<=10&&segment(d,p,end)){
      const path:XZ[]=[end];
      for(let node:Node|undefined=n;node;node=node.parent)path.push({x:minX+node.x*step,z:minZ+node.z*step});
      return [...path,start].reverse();
    }
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
      const x=n.x+dx,z=n.z+dz,q={x:p.x+dx*step,z:p.z+dz*step};
      const cost=n.cost+Math.hypot(dx,dz)*step;
      if(cost<(best.get(key(x,z))??Infinity)&&dry(d,q)&&segment(d,p,q))add(x,z,cost,n);
    }
  }
  return null;
}
