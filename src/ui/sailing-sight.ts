import { Vector3, type Camera } from 'three';
import type { HarborPlan } from '../world/harbor-plan';
import { LAMP } from '../render/harbor-lamp';
import { SAILING_T } from './texts';

type Height = (x:number,z:number) => number;
type Kind = keyof typeof SAILING_T.names;
interface Target {
  kind: Kind;
  pos: Vector3;
  last: Vector3;
  seen: boolean;
  until: number;
  lastY: number;
}
export interface ClearSpace { x:number; y:number; caption:boolean }

/** Test the actual line of sight, including raised harbor surfaces. Never infer a
 * visible light just from the direction to the destination. */
export function visibleAcross(a:Vector3, b:Vector3, at:Height, water:number): boolean {
  const n = Math.max(2, Math.ceil(Math.hypot(b.x-a.x, b.z-a.z)));
  if (!Number.isFinite(n) || n>2200 || b.y <= water || a.y <= water) return false;
  for (let i=1; i<n; i++) {
    const f=i/n;
    const y=at(a.x+(b.x-a.x)*f, a.z+(b.z-a.z)*f);
    if (!Number.isFinite(y) || y >= a.y+(b.y-a.y)*f) return false;
  }
  return true;
}

/** Only in view and near the centre. The caption gives no bearing or distance. */
export function sightScore(v:Vector3, w:number, h:number): number {
  const r=Math.min(w,h)*.22;
  const d=Math.hypot(v.x*w/2,v.y*h/2);
  return v.z>=-1 && v.z<=1 && d<=r ? d : Infinity;
}

export class SailingSight {
  private caption=document.createElement('div');
  private targets:Target[]=[];
  private v=new Vector3();
  private clearUntil=0;
  private box={right:0,bottom:0};
  private measureAt=0;

  constructor(plan:HarborPlan, buoy:{x:number;z:number}|undefined, private ground:Height,
    root:HTMLElement, private tide:HTMLElement) {
    this.caption.id='sailingCaption';
    this.caption.hidden=true;
    root.append(this.caption);
    const add=(kind:Kind,x:number,y:number,z:number)=>{
      this.targets.push({kind,pos:new Vector3(x,y,z),last:new Vector3(),seen:false,until:0,lastY:y});
    };
    if (buoy) add('buoy',buoy.x,0,buoy.z);
    for (const l of plan.lights) add('lamp',l.x,l.lampY,l.z);
    const groups=new Set(plan.caps.map(c=>c.of));
    for(const g of groups){
      const group=plan.caps.filter(c=>c.of===g);
      const c=group[Math.floor(group.length/2)];
      add('wall',c.cx,c.y+.12,c.cz);
    }
  }
  update(camera:Camera,w:number,h:number,water:number,active:boolean,knows:boolean,lit:boolean): ClearSpace[]|undefined {
    if(!active) {
      if(!this.caption.hidden) this.caption.hidden=true;
      this.tide.classList.remove('sight-clear');
      this.clearUntil=this.measureAt=0;
      return;
    }
    const now=performance.now();
    const spaces:ClearSpace[]=[];
    let score=Infinity, name='', cx=0, cy=0;
    for(const t of this.targets){
      const lamp=t.kind==='lamp';
      if(!knows && !(lamp && lit)) continue;
      if(t.kind==='buoy') t.pos.y=water+.75;
      const dist=camera.position.distanceTo(t.pos);
      if (dist>(lamp?LAMP.farOut:t.kind==='buoy'?360:750) || dist<1) continue;
      const v=this.v.copy(t.pos).project(camera);
      if(Math.abs(v.x)>1 || Math.abs(v.y)>1 || Math.abs(v.z)>1) continue;
      const d=sightScore(v,w,h);
      if(!(lamp && lit) && d>=score) continue;
      if(now>=t.until || camera.position.distanceToSquared(t.last)>.6 || Math.abs(t.lastY-t.pos.y)>.1) {
        t.seen=visibleAcross(camera.position,t.pos,this.ground,water);
        t.last.copy(camera.position);
        t.lastY=t.pos.y;
        t.until=now+150;
      }
      if(!t.seen || t.pos.y<=water) continue;
      const x=(v.x+1)*w/2, y=(1-v.y)*h/2;
      if(lamp && lit) {
        spaces.push({x,y,caption:false});
        if(now>=this.measureAt && !this.tide.classList.contains('sight-clear')){
          const rect=this.tide.getBoundingClientRect();
          this.box={right:rect.right+12,bottom:rect.bottom+12};
          this.measureAt=now+500;
        }
        if(x<this.box.right && y<this.box.bottom) this.clearUntil=now+300;
      }
      if(knows && d<score) { score=d; name=SAILING_T.names[t.kind]; cx=x; cy=y; }
    }
    this.tide.classList.toggle('sight-clear',now<this.clearUntil);
    if(name) {
      const above=cy-18;
      if(above<48 || (cx<this.box.right+65 && above-30<this.box.bottom) ||
         spaces.some(p=>Math.abs(p.x-cx)<84 && p.y<above+10 && p.y>above-40)) name='';
    }
    if (name) {
      if(this.caption.textContent!==name) this.caption.textContent=name;
      this.caption.style.left=Math.round(cx)+'px';
      this.caption.style.top=Math.round(cy-18)+'px';
      spaces.push({x:cx,y:cy-34,caption:true});
    }
    this.caption.hidden=!name;
    return spaces;
  }
}
