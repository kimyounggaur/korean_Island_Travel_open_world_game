import { Vector3, type Camera } from 'three';
import { nightFade, nightOf } from '../render/harbor-lamp';
import type { LightSpec } from '../world/harbor-plan';

export interface LampContext {
  light: LightSpec | undefined;
  walk: boolean;
  ground: boolean;
  blocked: boolean;
  x: number;
  z: number;
  uLight: number;
}
// Without the matching beacon there is no valid evidence for Doyun’s ask.
export function isDoyunLamp(l:LightSpec|undefined):l is LightSpec {
  return !!l && l.of==='daeijak-bw' && l.color==='green' && l.sec===5 &&
    [l.x,l.z,l.lampY].every(Number.isFinite);
}
export function lampAvailable(c:LampContext):boolean {
  const l=c.light;
  return isDoyunLamp(l)&&c.walk&&c.ground&&!c.blocked&&
    [c.x,c.z,c.uLight].every(Number.isFinite)&&nightFade(nightOf(c.uLight))>0&&Math.hypot(c.x-l.x,c.z-l.z)<=150;
}
const target=new Vector3();
/** Includes the same foreground pull as the lamp rendering so the tower's own
 * glass does not obstruct the observation. A terrain sample rejects an actual
 * headland occlusion without changing the renderer. */
export function lampInView(camera:Camera, light:LightSpec, heightAt:(x:number,z:number)=>number):boolean {
  target.set(light.x,light.lampY,light.z);
  const local=target.clone().sub(camera.position);
  const distance=local.length();
  if(!Number.isFinite(distance)||distance<.01)return false;
  for(let n=2;n<distance-3;n+=2) {
    const t=n/distance;
    const x=camera.position.x+local.x*t, y=camera.position.y+local.y*t, z=camera.position.z+local.z*t;
    const h=heightAt(x,z);
    if(Number.isFinite(h)&&h>y+.05)return false;
  }
  target.project(camera);
  return [target.x,target.y,target.z].every(Number.isFinite)&&Math.abs(target.x)<=1&&Math.abs(target.y)<=1&&target.z>=-1&&target.z<=1;
}
export type LampResult='waiting'|'complete'|'retry'|'ignored';
export class LampCounter {
  private taps:number[]=[];
  get count(){return this.taps.length;}
  reset():void{this.taps=[];}
  tap(sec:number):LampResult{
    if(!(Number.isFinite(sec)&&this.taps.length<4) || (this.taps.length>0&&sec<=this.taps[this.taps.length-1]))return 'ignored';
    this.taps.push(sec);
    if(this.taps.length<4)return 'waiting';
    const mean=(this.taps[3]-this.taps[0])/3;
    return mean>=3.5&&mean<=6.5?'complete':'retry';
  }
}
