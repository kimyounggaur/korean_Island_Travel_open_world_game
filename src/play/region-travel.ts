/** Travel target verification and one-use document handoff. Coordinates are game metres; never navigation advice. */
import { BOAT_LIMIT_FRAC } from './session';
import { sweptBoat, nextBerthWindow } from './berthing';
import { BRIDGE_HULLS, type BridgeSafety } from '../world/deokjeok-bridge';
import { DRAFT } from './boat';
import { toGamePlaces, type Places, isNoLanding, loadPlaces } from '../world/places';
import { loadHeightfield, type Heightfield } from '../world/heightfield';
import { buildPierSites, type Pose, type PierSite } from '../world/pier-plan';
import { makeHarbor } from '../world/harbor';
import { surfaceHeight } from '../render/coastal-grid';
import { level, type TideModel } from '../tide';
import { DJ_TRAVEL_T as T } from '../ui/deokjeok-travel-copy';

export type TravelRegion = 'ijak' | 'deokjeok';
export const TRAVEL_IDS: Record<string, TravelRegion> = { '287201008': 'deokjeok', '287201019': 'ijak' };
export const TRAVEL_NAMES = T.names;
export const ARRIVAL_POSES: Record<TravelRegion, Pose> = {
  deokjeok: { x: -1750, z: -375, h: Math.PI / 2 },
  ijak: { x: -1100, z: -1150, h: 0 },
};
export const DJ_TEST_PIER_ID = 'deokjeok-pier';
/** Explicitly hypothetical; public source place file never contains this pier. */
export function withDeokjeokTestPier(places: Places): Places {
  return {
    ...places,
    piers: [...places.piers, { id: DJ_TEST_PIER_ID, name: T.testPier, x: -4088, z: -1512, len: 280, dirDeg: 270 }],
    // Permit the verified ramp to reach the main island. Beach landings remain blocked separately in PlaySession.
    noLanding: (places.noLanding ?? []).filter(z => z.id !== 'deokjeokdo'),
  };
}
export function testWalkBounds(x: number,z: number): boolean {
  // A broad envelope containing the explicitly labelled test routes; actual terrain support and local safety gates still apply.
  return x >= -1094 && x <= -909 && z >= -435 && z <= -267;
}
export function tideEnvelope(model: TideModel): [number,number] {
  const a = model.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0);
  return [model.z0-a, model.z0+a];
}
export function departureAllowed(p: { mode:string; warnOn:boolean; missedOpen:boolean; boat:{push:unknown; grounded:boolean}; form:{dir:number;p:number} },skipping:boolean): string | null {
  if(p.mode!=='boat') return T.backToBoat;
  if (p.warnOn || p.missedOpen || skipping) return T.waitWarning;
  if (p.boat.push || p.boat.grounded) return T.safeWater;
  if (p.form.dir!==0 || (p.form.p!==0 && p.form.p!==1)) return T.waitForm;
  return null;
}
export interface ArrivalCheck { pose:Pose; berthSites:PierSite[]; window:[number,number]|null }
export function verifyArrival(target:TravelRegion, hf:Heightfield, places:Places, model:TideModel, t:number, test:boolean, bridge?:BridgeSafety|null): ArrivalCheck {
  if (hf.meta.format!=='iiv-heightfield'|| hf.meta.version!==1 || hf.meta.size !== hf.meta.realSize*hf.meta.scale ||
      hf.meta.name!==TRAVEL_NAMES[target] || !Number.isFinite(t)) throw new Error(T.badTerrain);
  const gp=toGamePlaces(target==='deokjeok'&&test?withDeokjeokTestPier(places):places,hf.meta.scale);
  const h=(x:number,z:number)=>hf.heightAt(x,z), harbor=makeHarbor(gp,h), nav=harbor.heightAt;
  const surface=(x:number,z:number)=>Math.max(surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
  const [low,high]=tideEnvelope(model);
  const limit=hf.size*BOAT_LIMIT_FRAC;
  const pose={...ARRIVAL_POSES[target]};
  if(target==='deokjeok'&&bridge?.check(pose,high,BRIDGE_HULLS.survey)==='overhead')throw new Error(T.noHullClearance);
  const pierSites=buildPierSites(gp.piers,surface,nav,{limit,highWater:high,
    blockedGround:(x,z)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z),
    harborPathBlocked:harbor.boatPathBlocked});
  const options={limit,need:DRAFT,harborPathBlocked:harbor.boatPathBlocked,
    bridgeBlocked:target==='deokjeok'&&bridge?((a:Pose,b:Pose,w:number)=>bridge.sweep(a,b,w,BRIDGE_HULLS.survey)!=='clear'):undefined};
  // 60 m radius around the arrival remains deep at the model lower bound.
  for (let dx=-60; dx<=60; dx+=10) for(let dz=-60; dz<=60; dz+=10) {
    if(Math.max(Math.abs(pose.x+dx),Math.abs(pose.z+dz))>limit || low-nav(pose.x+dx,pose.z+dz)<DRAFT+.2) throw new Error(T.shallowArrival);
  }
  if(sweptBoat(pierSites,pose,pose,low,nav,options).blocked || sweptBoat(pierSites,pose,pose,level(model,t),nav,options).blocked) throw new Error(T.noHullClearance);
  // Validate the fictional approach on both sides at the lowest possible water, without enabling the ladder at low tide.
  if(target==='deokjeok' && test){
    const site=pierSites.find(s=>s.id===DJ_TEST_PIER_ID);
    if(!site?.ramp || site.berths.some(b=>!b.enabled)) throw new Error(T.invalidTestBerth);
    for (const b of site.berths) {
      const z=b.side<0?-368.6:-387.4;
      let from=pose;
      const path:Pose[]=[];
      for(let i=1;i<=100;i++){const u=i/100;path.push({x:pose.x+550*u,z:pose.z+(z-pose.z)*(1-Math.cos(Math.PI*u))/2,h:Math.PI/2});}
      path.push({x:-1098,z,h:Math.PI/2});
      for(let i=1;i<=180;i++) {
        const a=Math.PI*i/180;
        path.push({x:-1098+3*Math.sin(a),z:z+b.side*3*(1-Math.cos(a)),h:Math.PI/2-b.side*a});
      }
      // The north/south arc headings must agree with the actual last berth heading.
      path[path.length-1]={x:-1098,z:b.boat.z,h:b.boat.h};
      path.push(b.boat);
      for(const to of path){
        if(sweptBoat(pierSites,from,to,low,nav,options).blocked)throw new Error(T.noApproach);
        from=to;
      }
    }
  }
  const window = target==='deokjeok' && test ? pierSites.flatMap(s=>s.berths).map(b=>nextBerthWindow(b,model,t)).filter((w):w is [number,number]=>!!w).sort((a,b)=>a[0]-b[0])[0]??null : null;
  return {pose,berthSites:pierSites,window};
}
export async function prepareArrival(base:string,target:TravelRegion,model:TideModel,t:number,test:boolean,bridge?:BridgeSafety|null):Promise<ArrivalCheck>{
  const hf=await loadHeightfield(base);
  const places=await loadPlaces(base,hf.meta.realSize);
  if(!places)throw new Error(T.badPlaces);
  return verifyArrival(target,hf,places,model,t,test,bridge);
}
export interface TravelState {
  schema:1;
  target:TravelRegion;
  source:TravelRegion;
  sourcePose:Pose;
  sourceTime:number;
  comp:number;
  clockOffset:number;
  pose:Pose;
  t:number;
  test:boolean;
  formWasSpeedboat:boolean;
  rollback?:boolean;
}
export const TRAVEL_STORAGE='iiv-region-handoff:v1';
const poseOk=(p:unknown):p is Pose=>{const v=p as Pose; return !!v && [v.x,v.z,v.h].every(Number.isFinite);};
export function decodeTravelState(raw:string|null, terrain:string):TravelState|null {
  if(!raw)return null;
  try {
    const d=JSON.parse(raw) as TravelState;
    if(d.schema!==1 || !['ijak','deokjeok'].includes(d.target)||!['ijak','deokjeok'].includes(d.source)||
      d.target!==terrain || d.target===d.source || !poseOk(d.pose)||!poseOk(d.sourcePose)||
      ![d.t,d.sourceTime,d.comp,d.clockOffset].every(Number.isFinite)||d.comp<=0||Math.abs(d.clockOffset)>100||
      typeof d.test!=='boolean'||typeof d.formWasSpeedboat!=='boolean'||
      (d.rollback ? d.t!==d.sourceTime : Math.abs(d.t-d.sourceTime-.5)>1e-6))return null;
    return d;
  }catch{return null;}
}

/**
 * Optional boat-side departure timing. Only call while fully stopped near the validated
 * deep arrival area; the conservative low-water hull check covers the whole skipped interval.
 * At least 85 real seconds of travel/turn/slowdown plus five game minutes are reserved.
 */
export function departureWait(
  pose:Pose, speed:number, formP:number, sites:readonly PierSite[], nav:(x:number,z:number)=>number,
  model:TideModel,t:number,comp:number,limit:number,
): [number,number]|null {
  if (Math.abs(speed)>.05 || formP!==0 || ![t,comp].every(Number.isFinite) || comp<=0 ||
      Math.abs(pose.x-ARRIVAL_POSES.deokjeok.x)>55 || Math.abs(pose.z-ARRIVAL_POSES.deokjeok.z)>55) return null;
  const [low] = tideEnvelope(model);
  if(sweptBoat(sites,pose,pose,low,nav,{need:DRAFT+.2,limit}).blocked)return null;
  const candidates=sites.filter(s=>s.id===DJ_TEST_PIER_ID).flatMap(s=>s.berths.filter(b=>b.enabled));
  const budget=85*comp/3600+5/60;
  let after=t;
  for(let i=0;i<64;i++){
    const windows=candidates.map(b=>nextBerthWindow(b,model,after)).filter((w):w is [number,number]=>!!w).sort((a,b)=>a[0]-b[0]);
    const w=windows[0];
    if(!w)return null;
    if(w[1]-w[0]>=budget) return w[0]>t+1e-8?w:null;
    after=w[1]+1/60;
    if(after-t>16*24)return null;
  }
  return null;
}
