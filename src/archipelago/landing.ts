import { DJ_LAND_T } from '../ui/texts';
/** Additional fictional training places on the existing scaled game terrain.
 * The public place register and its access grades are unchanged. Only the
 * dedicated ladder, verified routes, and return to the same berth can open. */
import { isNoLanding, distToSegment, type Places } from '../world/places';
import { PIER, pierLocal, pierPoint, type PierSite, type HeightAt, type XZ, type HarborPathBlocked } from '../world/pier-plan';
import { sweptBoat } from '../play/berthing';
import { MUNGAP_POINTS, MUNGAP_TEST_PIER } from '../mungap/layout';
import { inspectMungapRoutes, reachableMungapRoutes, MUNGAP_ROUTES, type MungapRoute, type MungapRouteNode } from '../mungap/routes';
import { deokjeokBlocked, type DeokjeokLayout } from '../deokjeok/layout';
import type { WalkGate } from '../play/session';

export const GAME_DJ_PIER = 'deokjeok-pier';
export const GAME_SOYA_PIER = 'soya-test-pier';
export const GAME_MUNGAP_PIER = 'mungap-test-pier';
export const TRAINING_PIER_IDS = [GAME_DJ_PIER,GAME_SOYA_PIER,GAME_MUNGAP_PIER] as const;
const ONLY_TRAINING_ZONES = ['deokjeokdo','soyado','mungapdo'];
export function trainingPlaces(places:Places):Places {
  return {...places,piers:[...places.piers,
    {id:GAME_DJ_PIER,name:DJ_LAND_T.djPier,x:-1022,z:-378,len:70,dirDeg:270},
    {id:GAME_SOYA_PIER,name:DJ_LAND_T.soyaPier,x:585,z:111,len:70,dirDeg:270},
    {...MUNGAP_TEST_PIER,name:DJ_LAND_T.mungapPier,x:-499,z:1188,len:90},
  ]};
}
/** Deliberately retain Meokdo and Seonmido exclusion wherever routes are checked. The ordinary beach gate remains closed everywhere. */
export function trainingGroundBlocked(places:Places|null,x:number,z:number):boolean {
  return !Number.isFinite(x)||!Number.isFinite(z)||isNoLanding(places?.noLanding?.filter(a=>!ONLY_TRAINING_ZONES.includes(a.id)),x,z);
}
export function trainingBerthsValid(site:PierSite,sites:readonly PierSite[],nav:HeightAt,water:[number,number],limit:number,blocked?:HarborPathBlocked):boolean {
  if(!site.ramp||site.berths.length!==2||!site.berths.every(b=>b.enabled&&b.minWater<=water[1]&&b.maxWater>=water[0]))return false;
  // Exit and its straight reverse approach from open water. Every sampled
  // pose has normal-boat clearance even at the lowest model tide.
  return site.berths.every(b=>{
    const approach={...pierPoint(site,site.len+35,b.side*PIER.BERTH_OFFSET),h:site.heading};
    return !sweptBoat(sites,approach,b.boat,water[0],nav,{limit,need:PIER.MIN_DEPTH,harborPathBlocked:blocked}).blocked;
  });
}
function nearPath(x:number,z:number,points:readonly XZ[],r:number):boolean {
  return points.slice(1).some((p,i)=>distToSegment(x,z,points[i].x,points[i].z,p.x,p.z)<=r);
}
function pierRoute(site:PierSite,x:number,z:number):boolean {
  const p=pierLocal(site,x,z);
  if(p.s>=0&&p.s<=site.len&&Math.abs(p.t)<=PIER.DECK_HALF)return true;
  if(!site.ramp)return false;
  if(p.s>=-site.ramp.length&&p.s<=0&&Math.abs(p.t)<=PIER.RAMP_HALF)return true;
  return nearPath(x,z,site.ramp.inlandPath.map(q=>pierPoint(site,q.s,q.t)),.72);
}
export function guardedTrainingWalk(walk:(x:number,z:number)=>boolean,x0:number,z0:number,x1:number,z1:number):WalkGate {
  if(![x0,z0,x1,z1].every(Number.isFinite))return 'wall';
  const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/.1));
  for(let i=0;i<=n;i++)if(!walk(x0+(x1-x0)*i/n,z0+(z1-z0)*i/n))return 'wall';
  return 'ok';
}
export function deokjeokTrainingWalkable(layout:DeokjeokLayout,site:PierSite,x:number,z:number):boolean {
  return pierRoute(site,x,z)||(!deokjeokBlocked(layout,x,z)&&
    (nearPath(x,z,[layout.rampEnd,layout.zones.I],.72)||
      layout.routes.some(r=>nearPath(x,z,r.points,r.width/2-PIER.PERSON_R))||
      Object.values(layout.zones).some(p=>p&&Math.hypot(x-p.x,z-p.z)<=Math.max(.3,p.radius-PIER.PERSON_R))));
}
export interface MungapTrainingLayout {readonly nodes:ReadonlySet<MungapRouteNode>;readonly routes:readonly MungapRoute[];
  readonly reports:ReturnType<typeof inspectMungapRoutes>; readonly walkReports:ReturnType<typeof inspectMungapRoutes>;
  readonly walkSurface:HeightAt; readonly pierId:string}
/** A raised game-only route. Grade is calculated on the same height function
 * as the visible boards. Raw terrain and boat navigation remain untouched.
 * Node rises are local model values, not a real accessibility survey.
 * Near junctions 2.4m blending keeps adjacent centre lines continuous. */
export function mungapComfortSurface(ground:HeightAt):HeightAt {
  const uplift:Record<MungapRouteNode,number>={I:.30,F:.51,B:.22,N:.71,P:.33,O:.66,G:.53,A:.48};
  const nodeY=(k:MungapRouteNode)=>ground(MUNGAP_POINTS[k].x,MUNGAP_POINTS[k].z)+uplift[k];
  const segments=MUNGAP_ROUTES.map(r=>({a:MUNGAP_POINTS[r.from],b:MUNGAP_POINTS[r.to],ya:nodeY(r.from),yb:nodeY(r.to),half:r.width/2}));
  return (x,z)=>{
    const base=ground(x,z);
    if(!Number.isFinite(base)||x < -515 || x > -483 || z < 1202 || z > 1241)return base;
    const candidates=segments.map(s=>{
      const dx=s.b.x-s.a.x,dz=s.b.z-s.a.z,t=Math.max(0,Math.min(1,((x-s.a.x)*dx+(z-s.a.z)*dz)/(dx*dx+dz*dz)));
      return {d:Math.hypot(x-s.a.x-t*dx,z-s.a.z-t*dz),y:s.ya+(s.yb-s.ya)*t,half:s.half};
    });
    const nearest=Math.min(...candidates.map(c=>c.d));
    const edge=Math.max(...candidates.map(c=>Math.max(0,Math.min(1,(c.half+.25-c.d)/.25))));
    // Preserve the original ramp seam, only an authored in-game transition
    // on the last inland path; the ladder and nav height are not changed.
    const approach=z<=1204&&Math.abs(x-MUNGAP_POINTS.I.x)<=.72?1:0;
    const taper=Math.min(1,(z-1202)/.95);
    if(!(Math.max(edge,approach)>0))return base;
    let sum=0,weight=0;
    for(const c of candidates){const w=Math.max(0,1-(c.d-nearest)/2.4)**2;sum+=w*c.y;weight+=w;}
    return Math.max(base,base+(sum/weight-base)*Math.max(edge,approach)*taper);
  };
}
/** Publish only edges which pass the strict design limits after applying the
 * authored surface. Do not silently reinterpret an uncorrected 22.5% cross
 * grade as accessible; raw and corrected measurements are kept separately. */
export function buildMungapTrainingLayout(site:PierSite,ground:HeightAt,waterGround:HeightAt,highWater:number,
  blocked:(x:number,z:number)=>boolean,gate:(x0:number,z0:number,x1:number,z1:number)=>WalkGate):MungapTrainingLayout|null{
  if(site.id!==GAME_MUNGAP_PIER||!site.ramp||site.berths.length!==2||site.berths.some(b=>!b.enabled))return null;
  const end=site.ramp.inlandPath.at(-1);
  if(!end)return null;
  const p=pierPoint(site,end.s,end.t),entry=MUNGAP_POINTS.I;
  if(Math.hypot(p.x-entry.x,p.z-entry.z)>.1)return null;
  const reports=inspectMungapRoutes({ground,waterGround,highWater,blocked,walkGate:gate});
  const walkSurface=mungapComfortSurface(ground);
  const walkReports=inspectMungapRoutes({ground:walkSurface,waterGround,highWater,blocked,walkGate:gate});
  const {nodes,routes}=reachableMungapRoutes(walkReports,true);
  // A workshop, the two flower destinations, and a return path are mandatory.
  if(!(['F','B','O'] as const).every(k=>nodes.has(k)))return null;
  return {nodes,routes,reports,walkReports,walkSurface,pierId:site.id};
}
export function mungapTrainingWalkable(layout:MungapTrainingLayout,site:PierSite,x:number,z:number):boolean {
  return pierRoute(site,x,z)||layout.routes.some(r=>nearPath(x,z,[MUNGAP_POINTS[r.from],MUNGAP_POINTS[r.to]],r.width/2-PIER.PERSON_R));
}
export function mungapTrainingNode(layout:MungapTrainingLayout,x:number,z:number):MungapRouteNode|null {
  let best:MungapRouteNode|null=null,distance=2;
  for(const k of layout.nodes){const p=MUNGAP_POINTS[k],d=Math.hypot(x-p.x,z-p.z);if(d<=distance){best=k;distance=d;}}
  return best;
}
