/** D-9. Durable transitions are earned only by actual PlaySession actions and continuous frames. */
import { activeFlag, type DeokjeokAction, type DeokjeokMemory } from './memory';
import type { FlagRecord, FlagPhase } from './flag';

export const DEOKJEOK_PIER_ID='deokjeok-pier';
export const DEOKJEOK_VISIT={
  departureDistance:180, departureSeconds:2, preloadDistance:120, recognitionDistance:95,
  recognitionSeconds:.4, visibleSeconds:.2, workshopSeconds:.4, maxSpeed:24,
  facingAngle:Math.PI/3, berthApproach:55,
} as const;
export type Point={x:number;z:number};
export type ReturnAct='land'|'board'|'push'|null;
export interface ReturnBerth {pierId:string;boat:Point}
export interface ReturnFrame extends Point {
  dt:number;
  mode:'boat'|'walk';
  moving:boolean;
  blocked:boolean;
  ground:boolean;
  inWorkshop:boolean;
  pierId:string|null;
  region:string;
  /** Boat heading follows fwd(h) = (sin h, cos h). */
  heading?:number;
  cameraHeading?:number;
  /** True only if painted flag plane is in view and is not occluded. */
  flagVisible?:boolean;
}
type PhaseAction=Extract<DeokjeokAction,{type:'phase'}>;
interface Identity {id:string;revision:number;generation:number}
interface Departure extends Identity {anchor:Point;last:Point;elapsed:number}
interface Landing extends Identity {elapsed:number}
const point=(p:Point):Point=>({x:p.x,z:p.z});
const finite=(p:Point):boolean=>Number.isFinite(p.x)&&Number.isFinite(p.z);
const distance=(a:Point,b:Point):number=>Math.hypot(a.x-b.x,a.z-b.z);
const key=(flag:FlagRecord,memory:DeokjeokMemory):Identity=>({id:flag.id,revision:flag.revision,generation:memory.generation});
const same=(a:Identity|null,b:Identity):boolean=>!!a&&a.id===b.id&&a.revision===b.revision&&a.generation===b.generation;
const goodDt=(dt:number):boolean=>Number.isFinite(dt)&&dt>0&&dt<=.25;
const testPierIds: readonly string[] = [DEOKJEOK_PIER_ID, 'dj-test-pier'];
function facing(f:ReturnFrame,tip:Point):boolean{
  const dx=tip.x-f.x,dz=tip.z-f.z,m=Math.hypot(dx,dz);
  if(m<1e-6)return false;
  return [f.heading,f.cameraHeading].some(h=>typeof h==='number'&&Number.isFinite(h)&&(Math.sin(h)*dx+Math.cos(h)*dz)/m>=Math.cos(DEOKJEOK_VISIT.facingAngle));
}
/** The controller calls settled only on the matching write completion. Pauses break
 * contiguous movement, but do not clear an already durable state; hops discard candidates. */
export class DeokjeokReturnMachine{
  private departure:Departure|null=null;
  private landing:Landing|null=null;
  private approach:Identity|null=null;
  private lastBoat:Point|null=null;
  private recognition=0;
  private visible=0;
  private pending:PhaseAction|null=null;
  private pendingGeneration=-1;
  constructor(private readonly tip:Point={x:-1092,z:-378}, private readonly pierIds:readonly string[]=testPierIds){}
  private knownPier(id:string|null|undefined):boolean{return typeof id==='string'&&this.pierIds.includes(id);}
  reset():void{
    this.departure=null;this.landing=null;this.approach=null;this.lastBoat=null;
    this.recognition=0;this.visible=0;this.pending=null;this.pendingGeneration=-1;
  }
  pause():void{
    if(this.departure)this.departure.elapsed=0;
    if(this.landing)this.landing.elapsed=0;
    this.recognition=0;this.visible=0;
  }
  act(kind:ReturnAct,beforeBerth:ReturnBerth|null,afterPierId:string|null,memory:DeokjeokMemory):void{
    if(kind!=='board'&&kind!=='land')return;
    this.reset();
    const flag=activeFlag(memory);
    if(!flag)return;
    const identity=key(flag,memory);
    if(kind==='board'&&this.knownPier(beforeBerth?.pierId)&&beforeBerth&&finite(beforeBerth.boat)&&flag.phase==='paired'){
      this.departure={...identity,anchor:point(beforeBerth.boat),last:point(beforeBerth.boat),elapsed:0};
    }else if(kind==='land'&&this.knownPier(afterPierId)&&(flag.phase==='away'||flag.phase==='raised')){
      this.landing={...identity,elapsed:0};
    }
  }
  /** Must be called after asynchronous update. Failure leaves eligible progress retryable. */
  settled(action:PhaseAction,ok:boolean):void{
    if(this.pending!==action)return;
    this.pending=null;
    if(ok&&action.to==='away')this.departure=null;
    if(ok&&action.to==='greeted')this.landing=null;
    if(!ok)this.pause();
  }
  private request(flag:FlagRecord,to:NonNullable<FlagPhase>,generation:number):PhaseAction{
    this.pendingGeneration=generation;
    return this.pending={type:'phase',id:flag.id,revision:flag.revision,from:flag.phase,to};
  }
  tick(f:ReturnFrame,memory:DeokjeokMemory):PhaseAction|null{
    if(f.region!=='deokjeok'||!finite(f)){this.reset();return null;}
    const flag=activeFlag(memory);
    if(!flag){this.reset();return null;}
    const identity=key(flag,memory);
    // A committed phase is observed even if caller doesn't relay settled.
    if(this.pending){
      if(this.pendingGeneration!==memory.generation||this.pending.id!==flag.id||this.pending.revision!==flag.revision){this.pending=null;}
      else if(flag.phase===this.pending.to){this.settled(this.pending,true);}
      else if(this.pending.from===flag.phase)return null;
      else this.pending=null;
    }
    if(this.departure){
      const d=this.departure;
      if(!same(d,identity)||flag.phase!=='paired'||f.mode!=='boat')this.departure=null;
      else{
        const previous=d.last,delta=distance(previous,f);
        if(delta>DEOKJEOK_VISIT.maxSpeed*(goodDt(f.dt)?f.dt:.25)+.5){this.departure=null;}
        else{
          d.last=point(f);
          if(!goodDt(f.dt)||f.blocked||!f.moving||delta<=1e-5||distance(f,d.anchor)<=DEOKJEOK_VISIT.departureDistance||
            distance(previous,d.anchor)<=DEOKJEOK_VISIT.departureDistance)d.elapsed=0;
          else d.elapsed+=f.dt;
          if(d.elapsed+1e-9>=DEOKJEOK_VISIT.departureSeconds)return this.request(flag,'away',memory.generation);
        }
      }
    }
    if(flag.phase==='away'&&f.mode==='boat'){
      if(!same(this.approach,identity)){this.approach=identity;this.lastBoat=null;this.recognition=0;this.visible=0;}
      const previous=this.lastBoat;this.lastBoat=point(f);
      const d=distance(f,this.tip);
      const delta=previous?distance(f,previous):0;
      const continuous=goodDt(f.dt)&&!!previous&&delta<=24*(goodDt(f.dt)?f.dt:.25)+.5;
      if(d>DEOKJEOK_VISIT.preloadDistance||!continuous||f.blocked||!f.moving||!previous||delta<=1e-5){
        this.recognition=0;this.visible=0;
      }else{
        if(d<=DEOKJEOK_VISIT.recognitionDistance&&d+1e-5<distance(previous,this.tip)&&facing(f,this.tip))this.recognition+=f.dt;
        else this.recognition=0;
        if(d<=DEOKJEOK_VISIT.recognitionDistance&&f.flagVisible)this.visible+=f.dt;else this.visible=0;
        if(this.recognition+1e-9>=DEOKJEOK_VISIT.recognitionSeconds&&this.visible+1e-9>=DEOKJEOK_VISIT.visibleSeconds)return this.request(flag,'raised',memory.generation);
      }
    }else{this.approach=null;this.lastBoat=null;this.recognition=0;this.visible=0;}
    const l=this.landing;
    if(l){
      if(!same(l,identity)||f.mode!=='walk'||!this.knownPier(f.pierId)||(flag.phase!=='away'&&flag.phase!=='raised'))this.landing=null;
      else if(!goodDt(f.dt)||f.blocked||!f.ground||!f.inWorkshop)l.elapsed=0;
      else{
        l.elapsed+=f.dt;
        if(l.elapsed+1e-9>=DEOKJEOK_VISIT.workshopSeconds){
          l.elapsed=0;return this.request(flag,flag.phase==='away'?'raised':'greeted',memory.generation);
        }
      }
    }
    return null;
  }
}
