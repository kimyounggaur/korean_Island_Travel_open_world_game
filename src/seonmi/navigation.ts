import type { HeightAt, Pose } from '../world/pier-plan';
export const SEONMI_START:Readonly<Pose>={x:-1450,z:-1300,h:Math.PI/2};
export const SEONMI_SITE={x:-1250,z:-1300};
export const SEONMI_TOWER={x:-1225,z:-1657.5};
export const SEONMI_FOV=[18,12,8] as const;
export const SEONMI_TERRAIN='dj-hf-efd4d5be';
export const seonmiDistance=(p:{x:number;z:number})=>Math.hypot(p.x-SEONMI_SITE.x,p.z-SEONMI_SITE.z);
export const wrapAngle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
export interface ScopePose {x:number;y:number;z:number}
export interface ScopeAim {yaw:number;pitch:number}
export function scopeAim(eye:ScopePose,target:ScopePose):ScopeAim{
  return {yaw:Math.atan2(target.x-eye.x,target.z-eye.z),pitch:Math.atan2(target.y-eye.y,Math.hypot(target.x-eye.x,target.z-eye.z))};
}
export function scopeVisible(eye:ScopePose,target:ScopePose,ground:HeightAt,water:number):boolean{
  const d=Math.hypot(target.x-eye.x,target.z-eye.z);
  if(!Number.isFinite(d)||d<=0||d>1400)return false;
  const count=Math.ceil(d/.25);
  for(let i=1;i<count;i++){
    const f=i/count,x=eye.x+(target.x-eye.x)*f,z=eye.z+(target.z-eye.z)*f;
    const y=eye.y+(target.y-eye.y)*f,g=ground(x,z);
    if(!Number.isFinite(g)||y<=Math.max(g,water)+.015)return false;
  }
  return true;
}
export function scopeAligned(aim:ScopeAim,target:ScopeAim,fov:number):boolean{
  const limit=1.5*Math.PI/180;
  const dot=Math.sin(aim.pitch)*Math.sin(target.pitch)+Math.cos(aim.pitch)*Math.cos(target.pitch)*Math.cos(wrapAngle(aim.yaw-target.yaw));
  return Math.acos(Math.max(-1,Math.min(1,dot)))<=limit+1e-9&&Math.abs(aim.pitch-target.pitch)<=fov*Math.PI/360;
}
/** Invalid frames never accrue stopped time or a discovery. */
export class SeonmiStopGate {
  private elapsed=0;private shown=false;
  update(distance:number,eligible:boolean,dt:number){
    this.shown=Number.isFinite(distance)&&distance<=(this.shown?45:35);
    this.elapsed=eligible&&distance<=10&&Number.isFinite(dt)&&dt>=0&&dt<=.25?Math.min(.8,this.elapsed+dt):0;
    return {near:this.shown,ready:this.elapsed>=.8-1e-9};
  }
  reset(){this.elapsed=0;this.shown=false;}
}
