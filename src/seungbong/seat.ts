import type { SeungbongFixture, SeungbongLayout, SeungbongPoint } from './layout';

export const SEAT_IDS=['bench','forestBench','sunsetBench','rockingChair','swing'] as const;
export type SeatId=typeof SEAT_IDS[number];
export interface SeatAccess { id:SeatId; point:SeungbongPoint; path:SeungbongPoint[] }
export type SeatAccesses=Partial<Record<SeatId,SeatAccess>>;
type XZ={x:number;z:number};
type Ground=(x:number,z:number)=>number;
type Gate=(x0:number,z0:number,x1:number,z1:number)=>string;
export const SEAT_TOUCH=.34;
const FOOT_ANKLE=.103;
const STAND_HIP=.882;
const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v));
const dist=(a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);

/** Build only a short route to the FRONT of a seat, using existing walkable dry
 * terrain. All samples including the approach radius and path edges must pass
 * the existing collision gate in both directions. No platform is created. */
export function buildSeatAccess(layout:SeungbongLayout,ground:Ground,clear:(x:number,z:number)=>boolean,gate:Gate):SeatAccesses{
  const out:SeatAccesses={};
  const elevate=(p:XZ)=>({...p,y:ground(p.x,p.z)});
  const safe=(p:XZ)=>clear(p.x,p.z)&&gate(p.x-.015,p.z,p.x,p.z)==='ok'&&gate(p.x,p.z,p.x+.015,p.z)==='ok'&&
    !Object.values(layout.fixtures).some(f=>f&&(f.id==='canopy'
      ? [-1,1].some(sign=>Math.abs(p.x-f.x-sign*(f.width/2-.12))<=.21&&Math.abs(p.z-f.z)<=.22)
      :Math.abs(p.x-f.x)<=f.width/2+.13&&Math.abs(p.z-f.z)<=f.depth/2+.13));
  const line=(a:XZ,b:XZ)=>{
    const n=dist(a,b);if(n<1e-5)return false;
    const nx=(b.z-a.z)/n,nz=(a.x-b.x)/n,steps=Math.ceil(n/.15);
    for(const w of [-.28,0,.28]){
      let prev={x:a.x+nx*w,z:a.z+nz*w};if(!safe(prev))return false;
      for(let k=1;k<=steps;k++){
        const t=k/steps,p={x:a.x+(b.x-a.x)*t+nx*w,z:a.z+(b.z-a.z)*t+nz*w};
        if(!safe(p)||gate(prev.x,prev.z,p.x,p.z)!=='ok'||gate(p.x,p.z,prev.x,prev.z)!=='ok'||
          Math.abs(ground(p.x,p.z)-ground(prev.x,prev.z))>.17*dist(prev,p)+.001)return false;
        prev=p;
      }
    }
    return true;
  };
  const circle=(p:XZ)=>{
    if(!safe(p))return false;
    for(let i=0;i<16;i++){
      const t=i*Math.PI/8,q={x:p.x+Math.sin(t)*SEAT_TOUCH,z:p.z+Math.cos(t)*SEAT_TOUCH};
      if(!safe(q)||Math.abs(ground(p.x,p.z)-ground(q.x,q.z))>.17*SEAT_TOUCH+.001||
        gate(p.x,p.z,q.x,q.z)!=='ok'||gate(q.x,q.z,p.x,p.z)!=='ok')return false;
    }
    return true;
  };
  // Local visibility graph around existing fixture footprints; deterministic.
  for(const id of SEAT_IDS){
    const f=layout.fixtures[id],zone=f&&layout.zones[f.zone];
    if(!f||!zone)continue;
    const target={x:f.x,z:f.z+f.depth/2+.49};
    if(!circle(target)||!safe(zone))continue;
    const nodes:XZ[]=[zone,target];
    for(const o of Object.values(layout.fixtures))if(o&&dist(zone,o)<12&&o.id!=='canopy'){
      for(const sx of [-1,1])for(const sz of [-1,1]){
        const p={x:o.x+sx*(o.width/2+.50),z:o.z+sz*(o.depth/2+.50)};
        if(safe(p))nodes.push(p);
      }
    }
    const d=nodes.map(()=>Infinity),prev=nodes.map(()=>-1),used=new Set<number>();
    d[0]=0;
    for(let pass=0;pass<nodes.length;pass++){
      let k=-1;for(let i=0;i<nodes.length;i++)if(!used.has(i)&&(k<0||d[i]<d[k]))k=i;
      if(k<0||!Number.isFinite(d[k])||k===1)break;
      used.add(k);
      for(let i=0;i<nodes.length;i++)if(!used.has(i)&&d[k]+dist(nodes[k],nodes[i])<d[i]&&line(nodes[k],nodes[i])){
        d[i]=d[k]+dist(nodes[k],nodes[i]);prev[i]=k;
      }
    }
    if(!Number.isFinite(d[1]))continue;
    const path:SeungbongPoint[]=[];
    for(let k=1;k>=0;k=prev[k])path.unshift(elevate(nodes[k]));
    out[id]={id,point:elevate(target),path};
  }
  return out;
}

export interface SeatedPose {
  id:SeatId; pelvis:SeungbongPoint; yaw:number; tilt:number; cameraY:number;
  blend:number; feet:readonly [Readonly<{y:number;z:number}>,Readonly<{y:number;z:number}>];
}
export const SEAT_MAX_ANGLE={rockingChair:.07,swing:.10} as const;
const smooth=(t:number)=>t*t*(3-2*t);
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
export function seatSurface(f:SeungbongFixture):{pivotY:number;seatY:number;seatZ:number}{
  if(f.id==='swing')return {pivotY:2.22,seatY:-1.8+.0375,seatZ:0};
  if(f.id==='rockingChair')return {pivotY:.10,seatY:.325+.0375,seatZ:0};
  return {pivotY:0,seatY:.44+.0375,seatZ:0};
}
/** Shared physical-to-visual pose. The player collision anchor never moves
 * inside the furniture footprint. Translation to the seat is render-only. */
export function makeSeatedPose(f:SeungbongFixture,entry:SeungbongPoint,ground:Ground,t:number,angle:number):SeatedPose{
  const blend=smooth(clamp(t,0,1)),surface=seatSurface(f),yaw=f.yaw;
  const cx=Math.cos(yaw),sx=Math.sin(yaw),ca=Math.cos(angle),sa=Math.sin(angle);
  // Hip joint 10 cm above cushion: body geometry contacts the cushion.
  const hy=surface.seatY+.10,hz=surface.seatZ-.075;
  const sy=f.y+surface.pivotY+hy*ca-hz*sa,sz=hy*sa+hz*ca;
  const hip={x:mix(entry.x,f.x+sx*sz,blend),y:mix(entry.y+STAND_HIP,sy,blend),z:mix(entry.z,f.z+cx*sz,blend)};
  const tilt=angle*blend,ct=Math.cos(tilt),st=Math.sin(tilt);
  const feet=([-1,1] as const).map(sign=>{
    const fx=f.x+sx*.46+cx*sign*.095,fz=f.z+cx*.46-sx*sign*.095;
    const wx=mix(entry.x+cx*sign*.095,fx,blend),wz=mix(entry.z-sx*sign*.095,fz,blend);
    // Swing rider is suspended: ankle follows the moving pivot (and does
    // not scrape terrain). Rocker and bench remain planted on verified ground.
    let wy=ground(wx,wz)+FOOT_ANKLE,forward=(wx-hip.x)*sx+(wz-hip.z)*cx;
    if(f.id==='swing'){
      const localY=-.31,localZ=.48;
      const movingY=sy+localY*ca-localZ*sa,movingZ=sz+localY*sa+localZ*ca;
      wy=Math.max(wy+.055*blend,mix(wy,movingY,blend));
      forward=mix((entry.x-hip.x)*sx+(entry.z-hip.z)*cx,(f.x-hip.x)*sx+(f.z-hip.z)*cx+movingZ,blend);
    }
    const dy=wy-hip.y;
    return {y:dy*ct+forward*st,z:-dy*st+forward*ct};
  }) as unknown as SeatedPose['feet'];
  return {id:f.id as SeatId,pelvis:hip,yaw,tilt,blend,cameraY:hip.y-STAND_HIP,feet};
}
type Active={id:SeatId;fixture:SeungbongFixture;entry:SeungbongPoint;progress:number;rising:boolean;time:number};
export class SeatMotion {
  private active:Active|null=null;
  readonly angles:Partial<Record<SeatId,number>>={rockingChair:0,swing:0};
  constructor(private layout:SeungbongLayout,private ground:Ground){}
  get id():SeatId|null{return this.active?.id??null;}
  get entry():SeungbongPoint|null{return this.active?.entry??null;}
  get rising():boolean{return this.active?.rising??false;}
  get pose():SeatedPose|null{
    const a=this.active;return a?makeSeatedPose(a.fixture,a.entry,this.ground,a.progress,this.angles[a.id]??0):null;
  }
  start(id:SeatId,entry:SeungbongPoint,reduced:boolean):boolean{
    const f=this.layout.fixtures[id];
    if(this.active||!f||!this.layout.seatAccess?.[id])return false;
    this.active={id,fixture:f,entry,progress:reduced?1:0,rising:false,time:0};
    return true;
  }
  leave(reduced:boolean):void{
    if(!this.active)return;
    if(reduced)this.cancel();else this.active.rising=true;
  }
  cancel():void{this.active=null;}
  update(dt:number,reduced:boolean):void{
    dt=clamp(dt,0,.1);
    const a=this.active;
    if(a){
      a.time+=dt;
      a.progress=reduced?(a.rising?0:1):clamp(a.progress+(a.rising?-dt/.52:dt/.58),0,1);
      if(a.rising&&a.progress<=0)this.active=null;
    }
    for(const id of ['rockingChair','swing'] as const){
      const target=!reduced&&a?.id===id&&!a.rising&&a.progress>=1?Math.sin(a.time*(id==='swing'?1.75:2.3))*SEAT_MAX_ANGLE[id]:0;
      const angle=reduced?0:mix(this.angles[id]??0,target,1-Math.exp(-dt*6));
      this.angles[id]=Math.abs(angle)<.00005?0:angle;
    }
  }
}
