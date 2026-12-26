import * as THREE from 'three';
import type { SeatedPose } from '../seungbong/seat';

type Joint = { bone:THREE.Object3D; position:THREE.Vector3; rotation:THREE.Quaternion };
const names=['Pelvis','Ribcage','Gaze','ThighL','CalfL','FootL','ThighR','CalfR','FootR','UpperArmL','ForearmL','HandL','UpperArmR','ForearmR','HandR'] as const;
type Name=typeof names[number];
const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v));
/** A two-link analytic IK for the existing skinned traveler. The avatar faces
 * +Z, and both leg bones point down local Y in their bind pose. */
export function solveSeatLeg(y:number,z:number,upper:number,lower:number):readonly [number,number]{
  const d=clamp(Math.hypot(y,z),Math.abs(upper-lower)+.001,upper+lower-.001);
  const direction=Math.atan2(z,-y);
  const a=direction+Math.acos(clamp((upper*upper+d*d-lower*lower)/(2*upper*d),-1,1));
  const by=-d*Math.cos(direction)+upper*Math.cos(a);
  const bz=d*Math.sin(direction)-upper*Math.sin(a);
  const b=Math.atan2(bz,-by);
  return [-a,-(b-a)];
}
export class TravelerSeatRig {
  private readonly joints=new Map<Name,Joint>();
  private readonly axis=new THREE.Vector3(1,0,0);
  private readonly rollAxis=new THREE.Vector3(0,0,1);
  private readonly q=new THREE.Quaternion();
  readonly ready:boolean;
  constructor(root:THREE.Object3D){
    for(const n of names){
      const bone=root.getObjectByName(n);
      if(bone)this.joints.set(n,{bone,position:bone.position.clone(),rotation:bone.quaternion.clone()});
    }
    this.ready=this.joints.size===names.length&&
      ['CalfL','CalfR','FootL','FootR'].every(n=>Math.abs(this.joints.get(n as Name)!.position.y)>.25);
  }
  reset():void{
    for(const {bone,position,rotation} of this.joints.values()){
      bone.position.copy(position);bone.quaternion.copy(rotation);
    }
  }
  private pitch(name:Name,a:number):void{
    const j=this.joints.get(name)!;
    j.bone.quaternion.copy(j.rotation).multiply(this.q.setFromAxisAngle(this.axis,a));
  }
  apply(pose:SeatedPose):void{
    if(!this.ready)return;
    this.reset();
    this.joints.get('Pelvis')!.bone.position.set(0,0,0);
    const blend=pose.blend;
    this.pitch('Ribcage',.10*blend);
    this.pitch('Gaze',-.10*blend-pose.tilt*.45);
    for(const [i,side] of ['L','R'].entries()){
      const upper=Math.abs(this.joints.get(('Calf'+side) as Name)!.position.y);
      const lower=Math.abs(this.joints.get(('Foot'+side) as Name)!.position.y);
      const target=pose.feet[i], [t,k]=solveSeatLeg(target.y,target.z,upper,lower);
      this.pitch(('Thigh'+side) as Name,t);this.pitch(('Calf'+side) as Name,k);
      // Keep soles nearly flat for a bench and rocker; follow the swing seat.
      this.pitch(('Foot'+side) as Name,-t-k-(pose.id==='swing'?0:pose.tilt));
      this.pitch(('UpperArm'+side) as Name,-.48*blend);
      this.joints.get(('UpperArm'+side) as Name)!.bone.quaternion.multiply(this.q.setFromAxisAngle(this.rollAxis,(side==='L'?-1:1)*.16*blend));
      this.pitch(('Forearm'+side) as Name,-.42*blend);
      this.pitch(('Hand'+side) as Name,.17*blend);
    }
  }
}
