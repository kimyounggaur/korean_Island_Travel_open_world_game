/** Access records never infer an actual port location from a map label or the
 * drawing of a test pier. A verified place, current terrain, approach & same
 * berth return are independent conditions. No public piers exist in this rev. */
import type { Pier } from './places';
import type { PierSite, XZ } from './pier-plan';
import { PIER } from './pier-plan';
import type { BridgePlan } from './deokjeok-bridge';

export type LandingIsland = 'deokjeok' | 'soya' | 'mungap'; // protected Meokdo intentionally excluded
export interface PierReview {
  island: LandingIsland;
  region: 'deokjeok';
  terrainRev: string;
  pier: Readonly<Pier>; // game-space, already scaled once
  sourceRefs: readonly string[];
  grade: 1;
  reviewed: boolean;
  geometryVerified: boolean;
  approachVerified: boolean;
  returnVerified: boolean;
  routeVerified: boolean;
  supportVerified: boolean;
  returnPoint: XZ;
}
export const REVIEWED_DEOKJEOK_PIERS: readonly PierReview[] = [];
export const REVIEWED_DEOKJEOK_BRIDGE: BridgePlan | null = null;
const finite=(x:number)=>Number.isFinite(x);
const point=(p:XZ)=>p&&finite(p.x)&&finite(p.z);
const isTrial=(s:string)=>/(?:^|[-_])(test|trial|practice)(?:$|[-_])/.test(s)||s==='deokjeok-pier';
export function reviewedPierPlaces(records:readonly PierReview[],terrainRev:string):Pier[]{
  const count=new Map<string,number>();
  for(const r of records)count.set(r.pier.id,(count.get(r.pier.id)??0)+1);
  return records.filter(r=>r.region==='deokjeok'&&r.terrainRev===terrainRev&&!!terrainRev&&
    ['deokjeok','soya','mungap'].includes(r.island)&&r.grade===1&&r.reviewed===true&&
    r.geometryVerified===true&&r.approachVerified===true&&r.returnVerified===true&&r.routeVerified===true&&r.supportVerified===true&&
    point(r.pier)&&finite(r.pier.len)&&r.pier.len>=6&&finite(r.pier.dirDeg)&&r.pier.dirDeg>=0&&r.pier.dirDeg<360&&
    !!r.pier.id&&!!r.pier.name&&count.get(r.pier.id)===1&&!isTrial(r.pier.id)&&r.sourceRefs.length>0&&r.sourceRefs.every(s=>!!s.trim())&&point(r.returnPoint)
  ).map(r=>({...r.pier}));
}
/** Call after buildPierSites; even reviewed declarations cannot activate a
 * pier with a failed ramp or exit computation. Never touch the trial lists. */
export function activeDeokjeokPierIds(records:readonly PierReview[],terrainRev:string,computed:readonly PierSite[]):ReadonlySet<string>{
  const valid=reviewedPierPlaces(records,terrainRev),active=new Set<string>();
  for(const p of valid){
    const sites=computed.filter(s=>s.id===p.id);
    if(sites.length!==1)continue;
    const s=sites[0],r=records.find(v=>v.pier.id===p.id)!;
    if(!s.ramp||s.ramp.inlandPath.length<2||Math.hypot(s.root.x-p.x,s.root.z-p.z)>1e-6||Math.abs(s.len-p.len)>1e-6||
      Math.abs(Math.sin(p.dirDeg*Math.PI/180)-s.forward.x)>1e-6||Math.abs(-Math.cos(p.dirDeg*Math.PI/180)-s.forward.z)>1e-6)continue;
    const checkedReturn=s.ramp.inlandPath.some(q=>Math.hypot(s.root.x+s.forward.x*q.s+s.right.x*q.t-r.returnPoint.x,
      s.root.z+s.forward.z*q.s+s.right.z*q.t-r.returnPoint.z)<=PIER.BOARD_R);
    if(!checkedReturn)continue;
    if(s.berths.some(b=>b.enabled&&b.pierId===p.id&&b.exit.length>=2&&b.exit.every(q=>point(q)&&finite(q.h))&&
      [b.dockBottom,b.maxBottom,b.minWater,b.maxWater].every(finite)&&b.minWater<=b.maxWater))active.add(p.id);
  }
  return active;
}

export interface BicycleSample { x:number; z:number; heading:number; speed:number; mounted:boolean; safeFoot:XZ }
export interface BicycleRoute {
  readonly reviewed: boolean;
  readonly canMount: (x:number,z:number)=>boolean;
  /** Must check route boundaries, dry surface, and all segment obstacles. */
  readonly canRide: (from:XZ,to:XZ)=>boolean;
}
export const BICYCLE_LIMITS={ speed:5, turnRadius:2.5, acceleration:2, braking:4, checkStep:.25 } as const;
/** Optional land-route feature gate. Unreviewed routes cannot mount a bike.
 * A rejected move brakes while the last validated coordinates are retained. */
export class IslandBicycle {
  private state:BicycleSample|null=null;
  constructor(private readonly route:BicycleRoute){}
  get sample():BicycleSample|null{return this.state?structuredClone(this.state):null;}
  mount(p:XZ,heading:number):boolean{
    if(this.state?.mounted||!this.route.reviewed||!point(p)||!finite(heading)||!this.route.canMount(p.x,p.z))return false;
    this.state={...p,heading,speed:0,mounted:true,safeFoot:{...p}};return true;
  }
  tick(rawDt:number,throttle:number,steer:number):boolean{
    const b=this.state;
    if(!b?.mounted||![rawDt,throttle,steer].every(finite)||rawDt<=0||rawDt>.25)return false;
    if(!this.route.reviewed){b.speed=0;return false;}
    const gas=Math.max(0,Math.min(1,throttle)),turn=Math.max(-1,Math.min(1,steer));
    const n=Math.max(1,Math.ceil(rawDt*BICYCLE_LIMITS.speed/BICYCLE_LIMITS.checkStep)),dt=rawDt/n;
    for(let k=0;k<n;k++){
      const target=gas*BICYCLE_LIMITS.speed,maxStep=(target<b.speed?BICYCLE_LIMITS.braking:BICYCLE_LIMITS.acceleration)*dt;
      b.speed+=Math.max(-maxStep,Math.min(maxStep,target-b.speed));
      const dh=turn*b.speed/(BICYCLE_LIMITS.turnRadius+b.speed*.15)*dt;
      const h=b.heading+dh;
      const next={x:b.x+Math.sin(b.heading+dh/2)*b.speed*dt,z:b.z+Math.cos(b.heading+dh/2)*b.speed*dt};
      if(!this.route.canRide(b,next)){b.speed=0;return false;}
      b.x=next.x;b.z=next.z;b.heading=h;
    }
    return true;
  }
  dismount():XZ|null{
    const b=this.state;
    if(!b?.mounted||b.speed>.10||!this.route.canMount(b.x,b.z))return null;
    b.mounted=false;b.safeFoot={x:b.x,z:b.z};return {...b.safeFoot};
  }
  cancel():void{if(this.state){this.state.speed=0;this.state.mounted=false;}}
  safeSavePoint():XZ|null{return this.state?{...this.state.safeFoot}:null;}
}
