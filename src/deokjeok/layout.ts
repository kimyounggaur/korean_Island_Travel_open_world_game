import { DEOKJEOK_COPY } from "../ui/deokjeok-scene-copy";
/** Fictional west-coast village for the Deokjeok training region, never real navigation. */
import type { GateResult } from '../world/harbor';
import { pierPoint, type PierSite, type XZ, type HeightAt, PIER } from '../world/pier-plan';
import { distToSegment } from '../world/places';
import { isDryPoint, routeGrade, segmentLength } from '../ijak/layout';

export type DeokjeokZoneId = 'I'|'W'|'D'|'G'|'C'|'F'|'K'|'H';
export type DeokjeokPoint = XZ & {y:number};
export interface DeokjeokZone extends DeokjeokPoint { id:DeokjeokZoneId; name:string; radius:number }
export interface DeokjeokRoute { id:string; from:DeokjeokZoneId; to:DeokjeokZoneId; points:DeokjeokPoint[]; width:number; length:number; maxGrade:number; maxCross:number }
export interface DeokjeokBuilding extends DeokjeokPoint { id:'W'|'D'|'G'|'C'; width:number; depth:number; yaw:number; zone:DeokjeokZone }
export interface DeokjeokLayout {
  zones: Partial<Record<DeokjeokZoneId,DeokjeokZone>> & Record<'I'|'W'|'D'|'G'|'C',DeokjeokZone>;
  routes: DeokjeokRoute[];
  buildings: DeokjeokBuilding[];
  /** H remains closed until an actual accessible platform, its support, and cross-slope are verified. */
  closed: Partial<Record<DeokjeokZoneId,string>>;
  rampEnd:DeokjeokPoint;
}
type Blocked = (x:number,z:number)=>boolean;
type WalkGate = (x0:number,z0:number,x1:number,z1:number)=>GateResult;
const coords:Record<DeokjeokZoneId,{x:number;z:number;radius:number;name:string}>={
  I:{x:-1006,z:-378,radius:.75,name:DEOKJEOK_COPY.layout_01},
  W:{x:-1000,z:-386,radius:2.5,name:DEOKJEOK_COPY.layout_02},
  D:{x:-986,z:-390,radius:3,name:DEOKJEOK_COPY.layout_03},
  G:{x:-972,z:-378,radius:3,name:DEOKJEOK_COPY.layout_04},
  C:{x:-986,z:-366,radius:3,name:DEOKJEOK_COPY.layout_05},
  F:{x:-923,z:-347,radius:3,name:DEOKJEOK_COPY.layout_06},
  K:{x:-955,z:-277,radius:3,name:DEOKJEOK_COPY.layout_07},
  H:{x:-927,z:-413,radius:3,name:DEOKJEOK_COPY.layout_08},
};
const coreEdges = [['I','W'],['W','D'],['D','G'],['G','C'],['C','I']] as const;
/** Training trail limits use the document's sample values for F/K only, not real named trails. */
const extraEdges = [
  {from:'G',to:'F',bends:[[-932,-371]],grade:.10,cross:.10},
  {from:'F',to:'K',bends:[[-940,-297]],grade:.10,cross:.03},
] as const;
export const DEOKJEOK_ROUTE_WIDTH=2.4;

export function crossGrade(points:readonly XZ[],width:number,ground:HeightAt):number {
  let max=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],len=segmentLength(a,b);
    if(len<1e-8)continue;
    const nx=(b.z-a.z)/len,nz=(a.x-b.x)/len,n=Math.ceil(len/.25);
    const w=Math.ceil(width/.1);
    for(let j=0;j<=n;j++){
      const x=a.x+(b.x-a.x)*j/n,z=a.z+(b.z-a.z)*j/n;
      const left=ground(x-nx*width/2,z-nz*width/2),right=ground(x+nx*width/2,z+nz*width/2);
      if(!Number.isFinite(left)||!Number.isFinite(right))return Infinity;
      max=Math.max(max,Math.abs(left-right)/width);
      for(let k=1;k<=w;k++){
        const off=width*(k/w-.5),y=ground(x+nx*off,z+nz*off);
        if(!Number.isFinite(y))return Infinity;
      }
    }
  }
  return max;
}

function routeDistance(routes:readonly DeokjeokRoute[],x:number,z:number):number {
  let d=Infinity;
  for(const route of routes)for(let i=1;i<route.points.length;i++){
    const a=route.points[i-1],b=route.points[i];
    d=Math.min(d,distToSegment(x,z,a.x,a.z,b.x,b.z));
  }
  return d;
}

/** Buildings are blocked boxes separate from the walk points, not placed in the circle of interaction. */
export function deokjeokBlocked(layout:DeokjeokLayout,x:number,z:number,pad:number=PIER.PERSON_R):boolean{
  return layout.buildings.some(b=>{
    const dx=x-b.x,dz=z-b.z,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
    return Math.abs(c*dx-s*dz)<=b.width/2+pad && Math.abs(s*dx+c*dz)<=b.depth/2+pad;
  });
}
export function deokjeokWalkGate(layout:DeokjeokLayout,x0:number,z0:number,x1:number,z1:number):GateResult {
  const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/.15));
  // Existing players found inside a footprint (e.g. newly installed scene) may walk out.
  let inside=deokjeokBlocked(layout,x0,z0);
  for(let i=1;i<=n;i++){
    const at=deokjeokBlocked(layout,x0+(x1-x0)*i/n,z0+(z1-z0)*i/n);
    if(at&&!inside)return 'wall';
    if(!at)inside=false;
  }
  return 'ok';
}
/** Also clear existing coastal vegetation near planned buildings and stopping areas. */
export function deokjeokClearScenery(layout:DeokjeokLayout,x:number,z:number):boolean {
  return routeDistance(layout.routes,x,z)<DEOKJEOK_ROUTE_WIDTH/2+1.2 ||
    Object.values(layout.zones).some(a=>a && Math.hypot(x-a.x,z-a.z)<a.radius+1) ||
    deokjeokBlocked(layout,x,z,1.8);
}
export function zoneAt(layout:DeokjeokLayout,x:number,z:number,maxDistance=2.2):DeokjeokZone|null{
  let near:DeokjeokZone|null=null,closest=maxDistance;
  for(const zone of Object.values(layout.zones)){
    if(!zone)continue;
    const d=Math.hypot(x-zone.x,z-zone.z);
    if(d<=closest){near=zone;closest=d;}
  }
  return near;
}
export function isVillageWalk(layout:DeokjeokLayout,x:number,z:number,margin=.0):boolean{
  return !deokjeokBlocked(layout,x,z) && (
    layout.routes.some(r=>coreEdges.some(([a,b])=>a===r.from&&b===r.to)&&routeDistance([r],x,z)<=r.width/2-margin) ||
    ['I','W','D','G','C'].some(id=>{const p=layout.zones[id as DeokjeokZoneId]!;return Math.hypot(x-p.x,z-p.z)<=p.radius-margin;}));
}

export function buildDeokjeokLayout(site:PierSite,ground:HeightAt,highWater:number,blocked:Blocked,
  gate:WalkGate, waterGround:HeightAt=ground):DeokjeokLayout|null{
  if(!['dj-test-pier','deokjeok-pier'].includes(site.id)||!site.ramp||!site.berths.some(b=>b.enabled))return null;
  if(Math.hypot(site.root.x+1022,site.root.z+378)>.1 || Math.abs(site.len-70)>.1)return null;
  const local=site.ramp.inlandPath.at(-1);
  if(!local||local.s>=-site.ramp.length)return null;
  const end=pierPoint(site,local.s,local.t),rampEnd={...end,y:ground(end.x,end.z)};
  // Fixed synthetic layout must be connected to the pier's actual inland endpoint.
  if(Math.hypot(end.x-coords.I.x,end.z-coords.I.z)>2.5)return null;
  const zones:Partial<Record<DeokjeokZoneId,DeokjeokZone>>={};
  for(const id of Object.keys(coords) as DeokjeokZoneId[]){
    const c=coords[id];
    if(id==='H')continue;
    let ok=true;
    for(let x=-c.radius;x<=c.radius+1e-8&&ok;x+=.25)for(let z=-c.radius;z<=c.radius+1e-8;z+=.25){
      if(x*x+z*z>c.radius*c.radius)continue;
      if(!isDryPoint(c.x+x,c.z+z,ground,highWater,blocked,waterGround)||
        gate(c.x,c.z,c.x+x,c.z+z)!=='ok'||gate(c.x+x,c.z+z,c.x,c.z)!=='ok'){ok=false;break;}
    }
    if(ok)zones[id]={id,...c,y:ground(c.x,c.z)};
  }
  if(!zones.I||!zones.W||!zones.D||!zones.G||!zones.C)return null;
  if(segmentLength(rampEnd,zones.I)>.01 && routeGrade([rampEnd,zones.I],1.0,ground,highWater,blocked,gate,waterGround)>.18)return null;
  const routes:DeokjeokRoute[]=[];
  const add=(from:DeokjeokZoneId,to:DeokjeokZoneId,bends:readonly (readonly number[])[],maxG:number,maxC:number)=>{
    const a=zones[from],b=zones[to];if(!a||!b)return false;
    const points=[a,...bends.map(([x,z])=>({x,z,y:ground(x,z)})),b];
    const maxGrade=routeGrade(points,DEOKJEOK_ROUTE_WIDTH,ground,highWater,blocked,gate,waterGround),maxCross=crossGrade(points,DEOKJEOK_ROUTE_WIDTH,ground);
    if(maxGrade>maxG+1e-6||!Number.isFinite(maxCross)||maxCross>maxC+1e-6)return false;
    routes.push({id:from+'-'+to,from,to,points,width:DEOKJEOK_ROUTE_WIDTH,length:points.slice(1).reduce((a,p,i)=>a+segmentLength(points[i],p),0),maxGrade,maxCross});
    return true;
  };
  // Core is mandatory; every loop segment must work in both directions.
  for(const [a,b] of coreEdges)if(!add(a,b,[],.12,.10))return null;
  const closed:DeokjeokLayout['closed']={H:DEOKJEOK_COPY.layout_09};
  for(const c of extraEdges){
    if(!add(c.from,c.to,c.bends,c.grade,c.cross)){
      delete zones[c.to];closed[c.to]=DEOKJEOK_COPY.layout_10;
    }
  }
  // Building footprints are chosen outside the full walked path plus 0.25m.
  const specs=[
    {id:'W' as const,w:4,d:3,positions:[[-1000,-392],[-1004,-394],[-997,-394]]},
    {id:'D' as const,w:7.2,d:4.8,positions:[[-986,-397],[-986,-400],[-983,-398]]},
    {id:'G' as const,w:5.4,d:4,positions:[[-965,-384],[-963,-386],[-967,-388]]},
    {id:'C' as const,w:6,d:4.2,positions:[[-986,-373],[-986,-358],[-983,-357]]},
  ];
  const buildings:DeokjeokBuilding[]=[];
  for(const spec of specs){
    const zone=zones[spec.id]!;
    for(const [x,z] of spec.positions){
      const yaw=0;let valid=true,low=Infinity,high=-Infinity;
      const footprintWidth=spec.w+.4,footprintDepth=spec.d+(spec.id==='W'?1.6:.4);
      for(let i=-footprintWidth/2;i<=footprintWidth/2+1e-6&&valid;i+=.25)for(let j=-footprintDepth/2;j<=footprintDepth/2+1e-6;j+=.25){
        const px=x+i,pz=z+j,y=ground(px,pz);low=Math.min(low,y);high=Math.max(high,y);
        if(!isDryPoint(px,pz,ground,highWater,blocked,waterGround)||routeDistance(routes,px,pz)<1.45||
           Object.values(zones).some(q=>q&&Math.hypot(px-q.x,pz-q.z)<q.radius+.25)||
           buildings.some(b=>Math.abs(px-b.x)<b.width/2+.25&&Math.abs(pz-b.z)<b.depth/2+.25)){
          valid=false;break;
        }
      }
      if(valid&&high-low<=1.2){
        buildings.push({id:spec.id,x,z,y:high,width:footprintWidth,depth:footprintDepth,yaw,zone});
        break;
      }
    }
  }
  // Invalid geometry is removed while retaining safe walk and the zone's UI functions.
  return {zones:zones as DeokjeokLayout['zones'],routes,buildings,closed,rampEnd};
}
