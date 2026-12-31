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
import {deokRoad,soyaRoad,djPierRoad,MAP_BRIDGE_CENTER,MAP_PIER_LINES,soyaHarborSouthRoad} from './archipelago-mapped-data';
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
  sourceRefs:['OSM way 511786031; 964699418; 511786025','announced bridge 650m width 8.5m','game reconstructed elevation; vessel transit closed'],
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
  // Extend along the same sourced road only while all of each widened
  // prefix remains dry with acceptable grade. Never jump unsafe sections.
  for(const q of soyaRoad.slice(b+4).map(point)){
   if(!safeRoad([...east,q],ctx))break;
   east.push(q);
  }
  const bridge=buildCandidate(ctx,line);
  if(bridge)return {bridge,path:line,west,east};
 }
 return null;
}
export interface MappedWalk {site:PierSite;road:XZ[];accessPath?:XZ[];soyaLinked?:boolean}

/** A game-only dry link between the checked Soya landing path and the east
 * side of the mapped bridge. This is not a surveyed road. Check both height
 * surfaces and the full walking width; fail closed if either has changed. */
export function verifiedSoyaLink(from:XZ,to:XZ,ctx:BridgeReviewContext):boolean {
 const L=dist(from,to),half=.85;
 if(!Number.isFinite(L)||L<1||L>45||!safeRoad([from,to],ctx,half))return false;
 const n=nrm(unit(sub(to,from))),steps=Math.ceil(L/.15),lanes=8;
 let prev:number[]=[];
 for(let i=0;i<=steps;i++){
  const row:number[]=[];
  for(let k=0;k<=lanes;k++){
   const p=plus(lerp(from,to,i/steps),n,half*(2*k/lanes-1)),y=ctx.ground(p.x,p.z),w=ctx.waterGround(p.x,p.z);
   if(![y,w].every(Number.isFinite)||Math.min(y,w)<ctx.highWater+.12||ctx.blockedGround?.(p.x,p.z))return false;
   if(i&&Math.abs(y-prev[k])>.12*L/steps+1e-6)return false;
   if(k&&Math.abs(y-row[k-1])>.08*2*half/lanes+1e-6)return false;
   row.push(y);
  }
  prev=row;
 }
 // Turning circles where the new link joins the two existing paths.
 for(const end of [from,to])for(let i=0;i<16;i++){
  const p={x:end.x+half*Math.cos(i*Math.PI/8),z:end.z+half*Math.sin(i*Math.PI/8)};
  const y=ctx.ground(p.x,p.z),w=ctx.waterGround(p.x,p.z);
  if(![y,w].every(Number.isFinite)||Math.min(y,w)<ctx.highWater+.12||ctx.blockedGround?.(p.x,p.z))return false;
 }
 return true;
}
export const MAP_SOYA_ACCESS_ID='dj-map-soya-game-access';

/** The public service road sits too low in the unchanged heightfield to
 * satisfy the ramp seam at modeled high tide. Keep the mapped pier line,
 * and separately author an elevated connection on the south/east side.
 * One intermediate control point is on the mapped Soya-ro 7beon-gil;
 * the rest is a GAME connector, not an assertion that a real boardwalk exists. */
function soyaAccess(site:PierSite,link:MappedBridge,ctx:BridgeReviewContext):{access:BridgeSafety;path:XZ[];road:XZ[]}|null{
 const width=1.6;
 const path=[pierPoint(site,5,.5),pierPoint(site,5,6),point(soyaHarborSouthRoad[2]),{x:599.25,z:83.25}];
 const road=[path.at(-1)!,{x:600.7793,z:84.53889},{x:603.07325,z:86.47222}];
 if(!safeRoad(road,ctx))return null;
 // The first cross-section and its 1m approach are on the existing deck.
 // Only that footprint is substituted when validating the seam; the true
 // ground and navigation height remain unchanged everywhere else.
 const onPier=(x:number,z:number)=>{
  const {s,t}=pierLocal(site,x,z);return s>=0&&s<=site.len&&Math.abs(t)<=PIER.DECK_HALF;
 };
 const seam={...ctx,ground:(x:number,z:number)=>onPier(x,z)?PIER.DECK_Y:ctx.ground(x,z),
  waterGround:(x:number,z:number)=>onPier(x,z)?PIER.DECK_Y:ctx.waterGround(x,z)};
 const rows=makeRows(path),lane=[-width/2,0,width/2],end=rows.at(-1)!;
 const endYs=lane.map(t=>{const p=plus(end.p,end.n,t);return ctx.ground(p.x,p.z);});
 const slopedFrom=rows.reduce((best,row,i)=>dist(row.p,path[2])<dist(rows[best].p,path[2])?i:best,0);
 const firstSlopeS=rows[slopedFrom].s;
 const sections:BridgeSection[]=rows.map(row=>{
  const f=Math.max(0,Math.min(1,(row.s-firstSlopeS)/(end.s-firstSlopeS)));
  const [left,center,right]=lane.map((t,i)=>({...plus(row.p,row.n,t),y:PIER.DECK_Y+(endYs[i]-PIER.DECK_Y)*f}));
  return {left,center,right,underside:Math.min(left.y,center.y,right.y)-SHELL};
 });
 const plan:BridgePlan={id:MAP_SOYA_ACCESS_ID,region:'deokjeok',terrainRev:ctx.terrainRev,
  sourceRefs:['OSM service way 1192981657 and road way 511786024 (v4); game-only elevated connector, no field survey'],
  reviewed:true,navigationReviewed:true,walkReviewed:true,endpointsReviewed:[true,true],returnReviewed:true,width,sections,
  // Conservative solid clearance envelope; no navigation under the connector.
  obstacles:sections.filter((_,i)=>i>1&&i<sections.length-1&&i%3===0).map(r=>({center:r.center,heading:0,length:.7,width:.7})),
  closedToBoats:true};
 const access=reviewedBridge(plan,seam);
 if(!access?.walkOpen)return null;
 // Densely sample the interpolated width; no submerged walking surface,
 // ground penetration, protected terrain, or collision with the mapped bridge.
 for(let i=1;i<sections.length;i++){
  const a=sections[i-1],b=sections[i],steps=Math.ceil(dist(a.center,b.center)/.15);
  for(let j=0;j<=steps;j++)for(let k=0;k<=16;k++){
   const p=lerp(lerp(a.left,a.right,k/16),lerp(b.left,b.right,k/16),j/steps);
   const y=promenadeSurface(access.deck,p.x,p.z);
   const bridgeDistance=Math.min(...link.path.slice(1).map((q,l)=>distToSegment(p.x,p.z,link.path[l].x,link.path[l].z,q.x,q.z)));
   if(y===null||!Number.isFinite(ctx.ground(p.x,p.z))||ctx.ground(p.x,p.z)>y+.03||
    y<ctx.highWater+.12||ctx.blockedGround?.(p.x,p.z)||bridgeDistance<link.bridge.plan.width/2+.5)return null;
  }
 }
 return {access,path,road};
}
function pierRoute(site:PierSite,x:number,z:number):boolean{
 const p=pierLocal(site,x,z);if(p.s>=0&&p.s<=site.len&&Math.abs(p.t)<=PIER.DECK_HALF)return true;
 if(site.access?.walkOpen&&promenadeSurface(site.access.deck,x,z)!==null)return true;
 if(!site.ramp)return false;
 if(p.s>=-site.ramp.length&&p.s<=0&&Math.abs(p.t)<=PIER.RAMP_HALF)return true;
 return nearRoad({x,z},site.ramp.inlandPath.map(q=>pierPoint(site,q.s,q.t)),.72);
}
function nearRoad(p:XZ,line:readonly XZ[],radius:number):boolean{return line.slice(1).some((b,i)=>distToSegment(p.x,p.z,line[i].x,line[i].z,b.x,b.z)<=radius);}
export function mappedWalkable(walks:readonly MappedWalk[],link:MappedBridge|null,x:number,z:number):boolean{
 const p={x,z};
 return walks.some(w=>pierRoute(w.site,x,z)||nearRoad(p,w.road,.55))||!!link&&(promenadeSurface(link.bridge.deck,x,z)!==null||nearRoad(p,link.west,.55)||nearRoad(p,link.east,.55));
}
/** The end of the reviewed Soya connector is a place to open paper
 * activities, not a new landing, campsite, observatory or route. */
export function mappedSoyaPractice(walks:readonly MappedWalk[],p:{mode:string;mooring:{berth:{pierId:string}}|null;walkSupport:Support;pl:XZ;lv:number},link?:MappedBridge|null):boolean{
 if(p.mode!=='walk'||p.walkSupport.kind!=='ground'||p.walkSupport.y-p.lv<=.1)return false;
 const last=link?.east.at(-1);
 if(link?.bridge.walkOpen&&last&&p.mooring?.berth.pierId==='dj-map-dowu'&&walks.some(w=>w.site.id==='dj-map-dowu')&&Math.hypot(p.pl.x-last.x,p.pl.z-last.z)<=2&&nearRoad(p.pl,link.east,.55))return true;
 const w=walks.find(v=>v.site.id==='dj-map-soya'&&v.site.access?.walkOpen);
 const end=w?.road.at(-1);
 return !!w&&!!end&&p.mooring?.berth.pierId===w.site.id&&Math.hypot(p.pl.x-end.x,p.pl.z-end.z)<=2&&mappedWalkable([w],null,p.pl.x,p.pl.z);
}
export function mappedGate(walks:readonly MappedWalk[],link:MappedBridge|null,x0:number,z0:number,x1:number,z1:number){return guardedTrainingWalk((x,z)=>mappedWalkable(walks,link,x,z),x0,z0,x1,z1);}
export function mappedWalks(sites:readonly PierSite[],link:MappedBridge|null,ctx:BridgeReviewContext,lowWater:number):MappedWalk[]{
 const out:MappedWalk[]=[];
 if(ctx.terrainRev!==MAPPED_REV)return out;
 for(const site of sites){
  if(!MAP_PIERS.some(p=>p.id===site.id))continue;
  // Recompute every time; never retain an access plan from a different link.
  site.access=undefined;
  const connector=site.id==='dj-map-soya'&&!site.ramp&&link?soyaAccess(site,link,ctx):null;
  if(connector)site.access=connector.access;
  if(!site.ramp&&!connector)continue;
  // Choose the model tide envelope at which the computed ladder is accessible.
  // With a new verified access plan, a former 'noPath' berth can be reviewed
  // again, but all whole-hull/approach and water limits still apply.
  const good=site.berths.filter(b=>{
   const w=Math.max(lowWater,b.minWater)+.03;
   if((!b.enabled&&!(connector&&b.blockedReason==='noPath'))||!Number.isFinite(w)||w>Math.min(ctx.highWater,b.maxWater))return false;
   const approach={...pierPoint(site,site.len+16,b.side*PIER.BERTH_OFFSET),h:site.heading};
   return !sweptBoat(sites,approach,b.boat,w,ctx.waterGround,{limit:ctx.limit,need:PIER.MIN_DEPTH}).blocked&&
     (!link||link.bridge.sweep(approach,b.boat,w,{halfLength:3.75,halfWidth:1.7,top:3.8,motion:.35})==='clear');
  });
  site.berths.forEach(b=>{b.enabled=good.includes(b);if(b.enabled)b.blockedReason=null;});
  if(!good.length){site.access=undefined;continue;}
  if(connector){
   // Before exposing this pier, traverse the exact surface transitions both
   // ways, including the dry endpoint. No teleport or terrain height edits.
   const start=pierPoint(site,5,0);
   const directEnd=link?.east[1];
   const joined=!!directEnd&&verifiedSoyaLink(connector.road.at(-1)!,directEnd,ctx);
   function checkRoad(road:XZ[],soyaLinked:boolean):MappedWalk|null {
    const route=[start,...connector!.path,...road.slice(1)];
    const candidate:MappedWalk={site,road,accessPath:connector!.path,soyaLinked};
    let support:Support={kind:'deck',pierId:site.id,y:PIER.DECK_Y};
    for(const points of [route,[...route].reverse()]){
     for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      const next=walkSupport(sites,ctx.ground,support,a,b,null,link?.bridge);
      if(!next||mappedGate([candidate],link,a.x,a.z,b.x,b.z)!=='ok')return null;
      support=next;
     }
     if(support.kind!==(points===route?'ground':'deck'))return null;
    }
    return candidate;
   }
   const candidate=(joined?checkRoad([...connector.road,directEnd!],true):null)??checkRoad(connector.road,false);
   if(candidate)out.push(candidate);
   else{site.access=undefined;site.berths.forEach(b=>{b.enabled=false;b.blockedReason='noPath';});}
   continue;
  }
  const last=site.ramp!.inlandPath.at(-1)!;
  const start=pierPoint(site,last.s,last.t);
  const road=site.id==='dj-map-dowu'&&link?[start,...link.west]:site.id==='dj-map-mungap'?[start,{x:-525,z:1547},{x:-530,z:1540},{x:-535,z:1536}]:[start];
  if(road.length>1&&!safeRoad(road,ctx))continue;
  // The validated ramp inland path is itself a bounded dry walking area.
  // If there is no additional verified road, do not label this as a village.
  out.push({site,road});
 }
 return out;
}
