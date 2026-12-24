import * as THREE from 'three';
import type { Journal, PhotoInput, AddResult } from '../journal/journal';
import type { PhotoPlan } from '../journal/store';
import { pairMarkEligible, type PairMark, type UnderseaPhase, validPairLevel } from '../journal/undersea-record';
import { PHOTO } from './kind';
import { PHOTO_T, UNDERSEA_PAIR_T as UT } from '../ui/texts';
export type { PairMark, UnderseaPhase } from '../journal/undersea-record';
export const underseaPairEligible=pairMarkEligible;

export function canCaptureUnderseaPair(mark:PairMark,x:number,z:number,speed:number,level:number,day:boolean):boolean {
  return day && pairMarkEligible(mark) && Math.hypot(x-mark.x,z-mark.z)<=8 && Math.abs(speed)<2.2 &&
    validPairLevel({phase:'submerged',mark},level);
}
export function canCaptureExposedPair(mark:PairMark,x:number,z:number,level:number,hasSubmerged:boolean):boolean {
  return hasSubmerged && pairMarkEligible(mark) && Math.hypot(x-mark.x,z-mark.z)<=6 &&
    validPairLevel({phase:'exposed',mark},level);
}
export function underseaPairPose(mark:PairMark) {
  const fx=Math.sin(mark.heading),fz=Math.cos(mark.heading);
  return {px:mark.x-13*fx,py:Math.max(mark.bottom+10.5,4.03+4.5),pz:mark.z-13*fz,
    lx:mark.x+fx,ly:mark.bottom+2.6,lz:mark.z+fz};
}
export function underseaPairCamera(mark:PairMark):THREE.PerspectiveCamera {
  const p=underseaPairPose(mark),c=new THREE.PerspectiveCamera(PHOTO.fov,PHOTO.width/PHOTO.height,.05,35000);
  c.position.set(p.px,p.py,p.pz);c.lookAt(p.lx,p.ly,p.lz);c.updateMatrixWorld(true);return c;
}
export function underseaPhotoInput(mark:PairMark,phase:UnderseaPhase,blob:Blob,clock:string,level:number,t:number):PhotoInput {
  return {vp:'',slot:'free',undersea:{phase,mark:{...mark}},blob,clock,level,t};
}
/** Written via the journal's shared atomic photo plan, so a concurrent tab's
 * captures/clear or changed exhibition invalidate the approval, not its data. */
export async function commitUnderseaPhoto(journal:Journal,input:PhotoInput,confirm:(message:string)=>Promise<boolean>|boolean):Promise<AddResult> {
  const plan:PhotoPlan=journal.photoPlan(input);
  if(plan.mode==='blocked')return {status:plan.blockedReason==='capacity'?'full':'cancelled'};
  if(plan.pairReplace || plan.mode==='evict' || plan.dependencies.length) {
    const messages:string[]=[];
    if(plan.pairReplace)messages.push(UT.replace);
    if(plan.mode==='evict')messages.push(PHOTO_T.fullAsk);
    if(plan.dependencies.length)messages.push(UT.dependent);
    if(!await confirm(messages.join('\n')))return {status:'cancelled'};
  }
  return journal.addPhoto(input,{plan,dropOldest:plan.mode==='evict',replacePair:plan.pairReplace});
}
