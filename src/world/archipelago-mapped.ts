/** Public-map-derived game reconstruction, NOT a surveyed facility review.
 * Geometry: © OpenStreetMap contributors, ODbL 1.0; see docs/Deokjeok_Public_Map_Review.md.
 * Only local game metres (scale .25), no actual geographic coordinates.
 */
import { type Pier } from './places';
import { PIER, pierLocal, pierPoint, type PierSite, type XZ } from './pier-plan';
import { reviewedBridge, type BridgePlan, type BridgeReviewContext, type BridgeSafety, type BridgeSection } from './deokjeok-bridge';
import { promenadeSurface } from './promenade';
import { walkSupport, type Support } from './pier-surface';
import { distToSegment } from './places';
import { sweptBoat } from '../play/berthing';
import { guardedTrainingWalk } from '../archipelago/landing';

export const MAPPED_REV='dj-hf-efd4d5be';
export const MAP_BRIDGE_ID='dj-public-map-bridge';
type XY=readonly [number,number];
const point=([x,z]:XY):XZ=>({x,z});
const dist=(a:XZ,b:XZ)=>Math.hypot(b.x-a.x,b.z-a.z);
const lerp=(a:XZ,b:XZ,t:number)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
const sub=(a:XZ,b:XZ)=>({x:a.x-b.x,z:a.z-b.z});
const unit=(a:XZ)=>{const d=Math.hypot(a.x,a.z);return {x:a.x/d,z:a.z/d};};
const nrm=(a:XZ)=>({x:-a.z,z:a.x});
const plus=(a:XZ,b:XZ,k:number)=>({x:a.x+b.x*k,z:a.z+b.z*k});
import {deokRoad,soyaRoad,djPierRoad,MAP_BRIDGE_CENTER,MAP_PIER_LINES} from './archipelago-mapped-data';
import {DJ_MAP_T} from '../ui/texts';
export {MAP_BRIDGE_CENTER} from './archipelago-mapped-data';
function pier(id:string,name:string,a:XY,b:XY):Pier{
 const p=point(a),q=point(b),dx=q.x-p.x,dz=q.z-p.z;
 return {id,name,...p,len:dist(p,q),dirDeg:(Math.atan2(dx,-dz)*180/Math.PI+360)%360};
}
const names=[DJ_MAP_T.dowu,DJ_MAP_T.soya,DJ_MAP_T.mungap] as const;
export const MAP_PIERS:readonly Pier[]=MAP_PIER_LINES.map((p,i)=>pier(p.id,names[i],p.a,p.b));
const WIDTH=8.5*.25, SHELL=.55;
const makeRows=(line:XZ[])=>{
 const rows:{p:XZ,n:XZ,s:number}[]=[];let length=0;
 for(let i=0;i<line.length-1;i++){
  const a=line[i],b=line[i+1],u=unit(sub(b,a)),dir=nrm(u),L=dist(a,b),steps=Math.ceil(L/2);
  for(let k=0;k<steps;k++){
   const prev=i>0&&k===0?nrm(unit(sub(a,line[i-1]))):dir;
   const n=unit({x:prev.x+dir.x,z:prev.z+dir.z});
   // miter half-width so the quoted width is preserved through every turn.
   const factor=1/(n.x*dir.x+n.z*dir.z);
   rows.push({p:lerp(a,b,k/steps), n:{x:n.x*factor,z:n.z*factor},s:length+L*k/steps});
  }
  length+=L;
 }
 rows.push({p:line.at(-1)!,n:nrm(unit(sub(line.at(-1)!,line.at(-2)!))),s:length});return rows;
};
export interface MappedBridge {bridge:BridgeSafety; path:XZ[]; west:XZ[]; east:XZ[]}
function buildCandidate(ctx:BridgeReviewContext,line:XZ[]):BridgeSafety|null {
 const rows=makeRows(line);
 const lane=[-WIDTH/2,0,WIDTH/2],pAt=(i:number,k:number)=>plus(rows[i].p,rows[i].n,lane[k]);
 const raw=rows.map((_,i)=>lane.map((__,k)=>{const p=pAt(i,k);return ctx.ground(p.x,p.z);}));
 if(raw.flat().some(v=>!Number.isFinite(v)))return null;
 const a=raw[0],b=raw.at(-1)!,L=rows.at(-1)!.s,G=.095;
 if([...a,...b].some(h=>h<ctx.highWater+.12))return null;
 const maxY=Math.max(ctx.highWater+1.6,...raw.flat())+.06;
 const sections:BridgeSection[]=rows.map((r,i)=>{
  const y=(k:number)=>Math.min(maxY,a[k]+G*r.s,b[k]+G*(L-r.s));
  const [left,center,right]=lane.map((_,k)=>({...pAt(i,k),y:y(k)}));
  return {left,center,right,underside:Math.min(left.y,center.y,right.y)-SHELL};
 });
 for(let i=0;i<sections.length;i++)if(raw[i].some((v,k)=>v>[sections[i].left.y,sections[i].center.y,sections[i].right.y][k]+.025))return null;
 const plan:BridgePlan={id:MAP_BRIDGE_ID,region:'deokjeok',terrainRev:ctx.terrainRev,
  sourceRefs:['OSM way 511786031; 964699418; 511786025','옹진군 2018년 발표 교량 650m 폭 8.5m','game reconstructed elevation; vessel transit closed'],
  reviewed:true,navigationReviewed:true,walkReviewed:true,endpointsReviewed:[true,true],returnReviewed:true,width:WIDTH,sections,obstacles:MAP_BRIDGE_CENTER.slice(0,-1).map((v,i)=>{
    const a=point(v),b=point(MAP_BRIDGE_CENTER[i+1]);return {center:lerp(a,b,.5),heading:Math.atan2(b.x-a.x,b.z-a.z),length:1.6,width:1.2};
  }),
  closedToBoats:true};
 const bridge=reviewedBridge(plan,ctx);
 if(!bridge?.walkOpen)return null;
 // Ensure interpolated deck never cuts the model ground.
 for(let i=1;i<sections.length;i++){
  const m=sections[i-1],n=sections[i],steps=Math.ceil(dist(m.center,n.center)/.2);
  for(let j=0;j<=steps;j++)for(let k=0;k<=8;k++){
   const p=lerp(lerp(m.left,m.right,k/8),lerp(n.left,n.right,k/8),j/steps);
   const height=promenadeSurface(bridge.deck,p.x,p.z);
   if(height===null||ctx.ground(p.x,p.z)>height+.04)return null;
  }
 }
 // Actual support crossing both directions, with terrain at each seam.
 for(const points of [line,[...line].reverse()]){
  const dir=unit(sub(points[0],points[1])),out=unit(sub(points.at(-1)!,points.at(-2)!));
  const p=[plus(points[0],dir,1),...points,plus(points.at(-1)!,out,1)];
  let s:Support={kind:'ground',y:ctx.ground(p[0].x,p[0].z)};
  for(let i=1;i<p.length;i++){
   const next=walkSupport([],ctx.ground,s,p[i-1],p[i],null,bridge);
   if(!next)return null;s=next;
  }
  if(s.kind!=='ground')return null;
 }
 return bridge;
}

export function safeRoad(points:readonly XZ[],ctx:Pick<BridgeReviewContext,'ground'|'waterGround'|'highWater'|'blockedGround'>,half=.85):boolean{
 for(let i=1;i<points.length;i++){
  const p=points[i-1],q=points[i],L=dist(p,q);
  if(L<.001)continue;
  const normal=nrm(unit(sub(q,p))),n=Math.ceil(L/.25);
  let last:number[]=[];
  for(let k=0;k<=n;k++){
   const row=[-half,0,half].map(t=>plus(lerp(p,q,k/n),normal,t));
   const h=row.map(p=>ctx.ground(p.x,p.z));
   if(row.some((p,j)=>!Number.isFinite(h[j])||Math.min(h[j],ctx.waterGround(p.x,p.z))<ctx.highWater+.12||ctx.blockedGround?.(p.x,p.z)))return false;
   if(k&&h.some((v,j)=>Math.abs(v-last[j])>L/n*.23+.015))return false;
   last=h;
  }
 }
 return true;
}
export function mappedBridge(ctx:BridgeReviewContext):MappedBridge|null{
 if(ctx.terrainRev!==MAPPED_REV)return null;
 // Only mapped public road continuation is eligible for the in-game seam.
 for(let a=deokRoad.length-2;a>=2;a--)for(let b=4;b<soyaRoad.length-3;b++){
  const line=[...deokRoad.slice(a),...MAP_BRIDGE_CENTER,...soyaRoad.slice(0,b+1)].map(point);
  const west=[...djPierRoad,...deokRoad.slice(1,a+1)].map(point);
  const east=soyaRoad.slice(b,b+4).map(point);
  if(!safeRoad(west,ctx)||!safeRoad(east,ctx))continue;
  const bridge=buildCandidate(ctx,line);
  if(bridge)return {bridge,path:line,west,east};
 }
 return null;
}
export interface MappedWalk {site:PierSite;road:XZ[]}
function pierRoute(site:PierSite,x:number,z:number):boolean{
 const p=pierLocal(site,x,z);if(p.s>=0&&p.s<=site.len&&Math.abs(p.t)<=PIER.DECK_HALF)return true;
 if(!site.ramp)return false;
 if(p.s>=-site.ramp.length&&p.s<=0&&Math.abs(p.t)<=PIER.RAMP_HALF)return true;
 return nearRoad({x,z},site.ramp.inlandPath.map(q=>pierPoint(site,q.s,q.t)),.72);
}
function nearRoad(p:XZ,line:readonly XZ[],radius:number):boolean{return line.slice(1).some((b,i)=>distToSegment(p.x,p.z,line[i].x,line[i].z,b.x,b.z)<=radius);}
export function mappedWalkable(walks:readonly MappedWalk[],link:MappedBridge|null,x:number,z:number):boolean{
 const p={x,z};
 return walks.some(w=>pierRoute(w.site,x,z)||nearRoad(p,w.road,.55))||!!link&&(promenadeSurface(link.bridge.deck,x,z)!==null||nearRoad(p,link.west,.55)||nearRoad(p,link.east,.55));
}
export function mappedGate(walks:readonly MappedWalk[],link:MappedBridge|null,x0:number,z0:number,x1:number,z1:number){return guardedTrainingWalk((x,z)=>mappedWalkable(walks,link,x,z),x0,z0,x1,z1);}
export function mappedWalks(sites:readonly PierSite[],link:MappedBridge|null,ctx:BridgeReviewContext,lowWater:number):MappedWalk[]{
 const out:MappedWalk[]=[];
 if(ctx.terrainRev!==MAPPED_REV)return out;
 for(const site of sites){
  if(!MAP_PIERS.some(p=>p.id===site.id)||!site.ramp)continue;
  // Choose the model tide envelope at which the computed ladder is accessible.
  const good=site.berths.filter(b=>{
   const w=Math.max(lowWater,b.minWater)+.03;
   if(!b.enabled||w>Math.min(ctx.highWater,b.maxWater))return false;
   const approach={...pierPoint(site,site.len+16,b.side*PIER.BERTH_OFFSET),h:site.heading};
   return !sweptBoat(sites,approach,b.boat,w,ctx.waterGround,{limit:ctx.limit,need:PIER.MIN_DEPTH}).blocked&&
     (!link||link.bridge.sweep(approach,b.boat,w,{halfLength:3.75,halfWidth:1.7,top:3.8,motion:.35})==='clear');
  });
  site.berths.forEach(b=>{if(!good.includes(b))b.enabled=false;});
  if(!good.length)continue;
  const last=site.ramp.inlandPath.at(-1)!;
  const start=pierPoint(site,last.s,last.t);
  const road=site.id==='dj-map-dowu'&&link?[start,...link.west]:site.id==='dj-map-mungap'?[start,{x:-525,z:1547},{x:-530,z:1540},{x:-535,z:1536}]:[start];
  if(road.length>1&&!safeRoad(road,ctx))continue;
  // The validated ramp inland path is itself a bounded dry walking area.
  // If there is no additional verified road, do not label this as a village.
  out.push({site,road});
 }
 return out;
}
