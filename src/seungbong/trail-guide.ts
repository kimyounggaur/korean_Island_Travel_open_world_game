import type { LongTrail } from './long-trail';
import type { XZ } from '../world/pier-plan';
import { SEUNGBONG_TRAIL_GUIDE_T as T } from '../ui/texts';

export interface TrailProgress { readonly distance:number; readonly remaining:number; readonly returnDistance:number; readonly offPath:number }
export interface TrailProjection { readonly trail:LongTrail; readonly cumulative:readonly number[]; readonly approach:number }
export function trailProjection(trail:LongTrail):TrailProjection {
  const cumulative=[0]; for(let i=1;i<trail.points.length;i++)cumulative.push(cumulative[i-1]+Math.hypot(trail.points[i].x-trail.points[i-1].x,trail.points[i].z-trail.points[i-1].z));
  // Entry approach precedes F; the capped platform extends beyond P.
  const p=trail.beach;
  const endpoint=p?trail.points.reduce((best,q,i)=>Math.hypot(q.x-p.x,q.z-p.z)<Math.hypot(trail.points[best].x-p.x,trail.points[best].z-p.z)?i:best,0):trail.points.length-1;
  return {trail,cumulative,approach:Math.max(0,cumulative[endpoint]-trail.length)};
}
export function projectTrail(model:TrailProjection,at:XZ,maxOff=5):TrailProgress|null {
  const {trail,cumulative,approach}=model;let best=Infinity,along=0;
  for(let i=1;i<trail.points.length;i++){
    const a=trail.points[i-1],b=trail.points[i],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz;if(l2<1e-8)continue;
    const t=Math.max(0,Math.min(1,((at.x-a.x)*dx+(at.z-a.z)*dz)/l2)),x=a.x+t*dx,z=a.z+t*dz;
    const d=Math.hypot(at.x-x,at.z-z);if(d<best){best=d;along=cumulative[i-1]+t*Math.sqrt(l2);}
  }
  if(best>maxOff)return null;
  const distance=Math.max(0,Math.min(trail.length,along-approach));
  return {distance,remaining:Math.max(0,trail.length-distance),returnDistance:distance,offPath:best};
}
export interface TrailGuideFrame { x:number;z:number; walking:boolean; blocked:boolean; skipping:boolean; warn:boolean; dt:number; t:number; comp:number; clockOffset:number; level(t:number):number }
/** Non-modal route status. It cannot change navigation, photography or water. */
export class SeungbongTrailGuide {
  private readonly root=document.createElement('aside');
  private readonly primary=document.createElement('strong');
  private readonly secondary=document.createElement('span');
  private readonly progress=document.createElement('progress');
  private readonly eta=document.createElement('span');
  private readonly model:TrailProjection;
  private elapsed=1;
  constructor(trail:LongTrail,parent:HTMLElement){
    this.model=trailProjection(trail);this.root.id='seungbong-trail-guide';this.root.className='sb-trail-guide';this.root.hidden=true;this.root.setAttribute('aria-label',T.label);this.root.setAttribute('aria-live','off');
    this.progress.max=Math.max(1,trail.length);this.progress.setAttribute('aria-label',T.progress);
    this.root.append(this.primary,this.progress,this.secondary,this.eta);parent.append(this.root);
  }
  hide():void{this.root.hidden=true;this.elapsed=1;}
  update(f:TrailGuideFrame):void{
    if(!f.walking||f.blocked||f.warn||f.skipping){this.hide();return;}
    this.elapsed+=f.dt;if(this.elapsed<.3)return;this.elapsed=0;
    const p=projectTrail(this.model,f);if(!p){this.root.hidden=true;return;}
    this.root.hidden=false;this.progress.value=p.distance;
    const m=Math.ceil(p.remaining),back=Math.ceil(p.returnDistance),sec=Math.ceil(p.remaining/2.8);
    const arrival=f.t + sec*f.comp/3600;
    const local=((arrival+f.clockOffset)%24+24)%24,h=Math.floor(local),min=Math.floor((local-h)*60);
    const time=String(h).padStart(2,'0')+':'+String(min).padStart(2,'0');
    const water=f.level(arrival);
    this.primary.textContent=m<=2?T.arrived:T.forward(m,Math.ceil(sec/60));
    this.secondary.textContent=p.distance<2?T.start:T.return(back);
    this.eta.textContent=p.remaining<=2?T.arrivalNote:T.eta(time,`${water>=0?'+':'−'}${Math.abs(water).toFixed(1)}`);
  }
  dispose():void{this.root.remove();}
}
