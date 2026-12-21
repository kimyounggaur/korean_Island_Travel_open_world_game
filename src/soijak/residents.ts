import type { SoijakLayout } from './layout';

export type ResidentId = 'soijak-minseo' | 'soijak-inkspot';
export type ResidentActivity = 'idle' | 'walk' | 'sharpen' | 'sketch' | 'hang' | 'fold' | 'wave' | 'groom' | 'sun' | 'lookback' | 'sleep';
export type ResidentZone = 'harbor' | 'plaza' | 'flowers' | 'studio' | 'rest' | 'lookout';
type Point = {x:number; z:number; y:number};
export type ResidentPlaces = Record<Exclude<ResidentZone,'lookout'>,Point> & {lookout?:Point};
export interface Schedule { zone:ResidentZone; activity:ResidentActivity; visible:boolean; }
export interface ResidentPose extends Point { id:ResidentId; yaw:number; activity:ResidentActivity; visible:boolean; elapsed:number; }

export const MINSEO_SPEED = 1.1;
export const INKSPOT_SPEED = 1.4;
export const RESIDENT_DURATION: Partial<Record<ResidentActivity,number>> = {idle:4,sharpen:3,sketch:5,hang:2,wave:1.2,sun:6,lookback:1.5,sleep:2,groom:6,fold:3};
export function hourOfDay(hour:number):number {
  return Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 0;
}
export function residentSchedule(id:ResidentId,hour:number,lookout:boolean,guided=false):Schedule {
  const h=hourOfDay(hour);
  if(id==='soijak-minseo') {
    if(h>=5&&h<9)return {zone:'studio',activity:'sharpen',visible:true};
    if(h>=9&&h<14)return {zone:lookout?'lookout':'rest',activity:'sketch',visible:true};
    if(h>=14&&h<18)return {zone:'plaza',activity:'hang',visible:true};
    if(h>=18&&h<22)return {zone:'studio',activity:'fold',visible:true};
    return {zone:'studio',activity:'idle',visible:false};
  }
  if(h>=5&&h<9)return {zone:'flowers',activity:'groom',visible:true};
  if(h>=9&&h<14)return {zone:guided?'flowers':'harbor',activity:guided?'sun':'idle',visible:true};
  if(h>=14&&h<18)return {zone:'rest',activity:'sleep',visible:true};
  if(h>=18&&h<22)return {zone:'studio',activity:'sleep',visible:true};
  return {zone:'rest',activity:'sleep',visible:true};
}
const distance=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);

/** Route network uses only validated center lines (and the optional supported deck). */
export function residentPath(layout:SoijakLayout, from:Point, to:Point, cat:boolean):Point[] {
  const nodes:Point[]=[]; const edges:number[][]=[];
  const intern=(p:Point)=>{
    const i=nodes.findIndex(n=>distance(n,p)<.015);
    if(i!==-1)return i;
    nodes.push({...p}); edges.push([]); return nodes.length-1;
  };
  for(const r of layout.routes) {
    if(cat&&(r.surface==='deck'|| r.from==='ramp' || r.to==='ramp'))continue;
    const ids:number[]=[];
    for(let i=0;i<r.points.length;i++){
      const a=r.points[i]; const b=r.points[i+1];
      ids.push(intern(a));
      if(!b)continue;
      const count=Math.ceil(distance(a,b)/.5);
      for(let j=1;j<count;j++){
        const t=j/count;ids.push(intern({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,y:a.y+(b.y-a.y)*t}));
      }
    }
    for(let i=1;i<ids.length;i++){edges[ids[i-1]].push(ids[i]);edges[ids[i]].push(ids[i-1]);}
  }
  if(!nodes.length)return [];
  // Validated places lie next to the path; route via a near connection, not an island-wide chord.
  const closest=(p:Point)=>nodes.reduce((best,n,i)=>distance(n,p)<distance(nodes[best],p)?i:best,0);
  const start=closest(from), end=closest(to);
  const costs=new Float64Array(nodes.length).fill(Infinity); costs[start]=0;
  const prev=new Int32Array(nodes.length).fill(-1), queue=new Set<number>([start]);
  while(queue.size){
    let u=-1;for(const n of queue)if(u===-1||costs[n]<costs[u])u=n;
    queue.delete(u);if(u===end)break;
    for(const v of edges[u]){
      const d=costs[u]+distance(nodes[u],nodes[v]);if(d>=costs[v])continue;
      costs[v]=d;prev[v]=u;queue.add(v);
    }
  }
  if(!Number.isFinite(costs[end]))return [];
  const path:Point[]=[{...to}];
  let n=end;while(n!==-1){path.push(nodes[n]);if(n===start)break;n=prev[n];}
  return path.reverse().filter((p,i,all)=>i===0||distance(p,all[i-1])>.005);
}
interface Walker { pose:ResidentPose; target?:ResidentZone; path:Point[]; }
export class SoijakResidents {
  readonly minseo:Walker={pose:{id:'soijak-minseo',x:0,y:0,z:0,yaw:0,activity:'idle',visible:false,elapsed:0},path:[]};
  readonly cat:Walker={pose:{id:'soijak-inkspot',x:0,y:0,z:0,yaw:0,activity:'idle',visible:false,elapsed:0},path:[]};
  private guided=false;
  private lookback=0;
  constructor(private readonly layout:SoijakLayout, private readonly places:ResidentPlaces,
    private readonly ground:(x:number,z:number)=>number,
    private readonly safeStep:(x0:number,z0:number,x1:number,z1:number)=>boolean=()=>true){}
  update(dt:number,hour:number,player?:{x:number;z:number}, dialogue=false, calm=false):void{
    if(dialogue)return;
    const h=hourOfDay(hour), daylight=h>=9&&h<14;
    if(daylight&&this.cat.target==='harbor'&&!this.guided&&player&&distance(player,this.places.harbor)<=6){
      this.guided=true;this.lookback=1;
    }
    const step=(w:Walker,cat:boolean)=>{
      const s=residentSchedule(w.pose.id,h,Boolean(this.places.lookout),this.guided);
      const p=this.places[s.zone]??this.places.rest;
      const pose=w.pose;
      if(w.target===undefined){
        Object.assign(pose,p,{visible:s.visible,activity:s.activity,elapsed:0});w.target=s.zone;return;
      }
      if(dt<=0)return;
      if(w.target!==s.zone){
        // If a route becomes unavailable, keep the actor where it is, rather than crossing a forbidden edge.
        const candidate=residentPath(this.layout,pose,p,cat);
        if(candidate.length){w.path=candidate;w.target=s.zone;}
      }
      const old={x:pose.x,z:pose.z};
      let remaining=Math.max(0,Math.min(dt,.1))*(cat?INKSPOT_SPEED:MINSEO_SPEED);
      if(cat&&daylight&&this.lookback>0&&player&&distance(pose,player)>3.0&&this.guided&&w.path.length)remaining=0;
      while(remaining>1e-5&&w.path.length){
        const next=w.path[0], d=distance(pose,next);
        if(d<.005){w.path.shift();continue;}
        const step=Math.min(remaining,d),x=pose.x+(next.x-pose.x)*step/d,z=pose.z+(next.z-pose.z)*step/d;
        const y=this.ground(x,z);
        if(!Number.isFinite(y)||!this.safeStep(pose.x,pose.z,x,z)){w.path=[];return;}
        pose.yaw=Math.atan2(x-pose.x,z-pose.z);
        Object.assign(pose,{x,z,y});remaining-=step;
        if(step>=d-.005)w.path.shift();
      }
      const moving=distance(old,pose)>1e-5||w.path.length>0;
      const visible=s.visible||moving;
      let activity:ResidentActivity=moving?'walk':s.activity;
      if(cat&&this.lookback>0&&!moving&&this.guided&&daylight){
        activity='lookback';if(player)pose.yaw=Math.atan2(player.x-pose.x,player.z-pose.z);
        this.lookback+=dt;if(this.lookback>=2.5)this.lookback=0;
      }
      if(!moving&&pose.activity!==activity)pose.elapsed=0;
      pose.activity=activity;pose.visible=visible;
      pose.elapsed+=Math.max(0,Math.min(dt,.1));
      if(calm&&pose.activity!=='walk')pose.elapsed=0;
    };
    step(this.minseo,false);step(this.cat,true);
  }
}
