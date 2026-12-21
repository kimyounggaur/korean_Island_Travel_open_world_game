/** §7 — game geometry only. No actual Deokjeok/Soya bridge dimensions are
 * embedded in this module. An unreviewed/mismatched plan produces no geometry. */
import { level, type TideModel } from '../tide';
import { boatAxes, type HeightAt, type Pose, type XZ } from './pier-plan';
import { promenadeStep, promenadeSurface, type PromenadePlan, type PromenadePoint, type PromenadeSection, type PromenadeTriangle } from './promenade';
import type { Support } from './pier-surface';

export const BRIDGE_LIMITS = { overhead: .30, horizontal: .15, minWidth: 1.60, maxGrade: .12,
  maxCross: .08, rail: 1.05, seam: .05, step: .25, turn: Math.PI / 60 } as const;
/** Enlarged envelopes cover both end forms, their in-between geometry, the
 * fallback mast (3.8 m) and the rendered boat's lift, pitch, roll and bob.
 * These are conservative game envelopes, not a real vessel height/width. */
export const BRIDGE_HULLS = {
  survey: { halfLength: 3.75, halfWidth: 1.70, top: 3.8, motion: .35 },
  allForms: { halfLength: 4.15, halfWidth: 2.05, top: 3.8, motion: 1.0 },
} as const;
export type BridgeHull = { halfLength: number; halfWidth: number; top: number; motion: number };
export type BridgeSection = PromenadeSection & { underside: number };
export interface BridgeObstacle { center: XZ; heading: number; length: number; width: number }
export interface BridgePlan {
  id: string;
  region: 'deokjeok';
  terrainRev: string;
  sourceRefs: readonly string[];
  reviewed: boolean;
  navigationReviewed: boolean;
  walkReviewed: boolean;
  endpointsReviewed: readonly [boolean, boolean];
  returnReviewed: boolean;
  width: number;
  sections: readonly BridgeSection[];
  obstacles: readonly BridgeObstacle[];
  /** Mapped horizontal geometry lacks surveyed clearance: no vessel transit. */
  closedToBoats?: boolean;
}
export interface BridgeReviewContext {
  terrainRev: string;
  ground: HeightAt;
  waterGround: HeightAt;
  highWater: number;
  limit: number;
  blockedGround?: (x:number,z:number)=>boolean;
}
export type BridgeReason = 'clear' | 'column' | 'overhead' | 'invalid';
const EPS = 1e-8;
const dot=(a:XZ,b:XZ)=>a.x*b.x+a.z*b.z;
const sub=(a:XZ,b:XZ):XZ=>({x:a.x-b.x,z:a.z-b.z});
const add=(a:XZ,b:XZ):XZ=>({x:a.x+b.x,z:a.z+b.z});
const scale=(p:XZ,t:number):XZ=>({x:p.x*t,z:p.z*t});
const len=(a:XZ)=>Math.hypot(a.x,a.z);
const dist=(a:XZ,b:XZ)=>len(sub(a,b));
const unit=(a:XZ):XZ=>scale(a,1/len(a));
const normal=(a:XZ):XZ=>({x:-a.z,z:a.x});
const finite=(p:XZ)=>Number.isFinite(p.x)&&Number.isFinite(p.z);
const finite3=(p:PromenadePoint)=>finite(p)&&Number.isFinite(p.y);
const cross=(a:XZ,b:XZ)=>a.x*b.z-a.z*b.x;
const validHull=(h:BridgeHull)=>[h.halfLength,h.halfWidth,h.top,h.motion].every(Number.isFinite)&&h.halfLength>0&&h.halfWidth>0&&h.top>0&&h.motion>=0;
function rect(center:XZ,h:number,halfL:number,halfW:number):XZ[]{
  const [f,r]=boatAxes(h);
  return [[1,1],[1,-1],[-1,-1],[-1,1]].map(([a,b])=>add(center,add(scale(f,a*halfL),scale(r,b*halfW))));
}
function convex(poly:readonly XZ[]):boolean {
  if(poly.length<3 || !poly.every(finite)) return false;
  const signs=poly.map((p,i)=>cross(sub(poly[(i+1)%poly.length],p),sub(poly[(i+2)%poly.length],poly[(i+1)%poly.length])));
  return signs.every(s=>s>EPS)||signs.every(s=>s<-EPS);
}
/** SAT on original convex geometry. The swept hull is conservatively
 * expanded by half a substep translation and angular corner travel. */
function penetration(a:readonly XZ[],b:readonly XZ[]):number{
  let min=Infinity;
  for(const poly of [a,b])for(let i=0;i<poly.length;i++){
    const axis=unit(normal(sub(poly[(i+1)%poly.length],poly[i])));
    const ap=a.map(p=>dot(axis,p)),bp=b.map(p=>dot(axis,p));
    min=Math.min(min,Math.max(...ap)-Math.min(...bp),Math.max(...bp)-Math.min(...ap));
  }
  return min;
}
const overlaps=(a:readonly XZ[],b:readonly XZ[])=>penetration(a,b)>=-EPS;
function strip(a:BridgeSection,b:BridgeSection):XZ[]{return [a.left,a.right,b.right,b.left];}
function triangles(sections:readonly BridgeSection[]):PromenadeTriangle[]{
  const result:PromenadeTriangle[]=[];
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i];
    result.push([a.left,b.left,a.center],[a.center,b.left,b.center],[a.center,b.center,a.right],[a.right,b.center,b.right]);
  }
  return result;
}
/** Conservative upper/lower water bounds including between-sample peaks.
 * No direct real-world tide prediction is exposed. */
export function bridgeTideRange(model:TideModel,from:number,to:number):[number,number]|null{
  if(![from,to,model.z0].every(Number.isFinite)||to<from||model.terms.some(c=>![c.amp,c.phase,c.speed].every(Number.isFinite)))return null;
  const total=model.terms.reduce((v,c)=>v+Math.abs(c.amp),0);
  if(to-from>24)return [model.z0-total,model.z0+total];
  const steps=Math.max(1,Math.ceil((to-from)*120));
  const dt=(to-from)/steps;
  const curve=model.terms.reduce((v,c)=>v+Math.abs(c.amp)*(c.speed*Math.PI/180)**2,0);
  const pad=curve*dt**2/8;
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<=steps;i++){
    const w=level(model,from+i*dt);lo=Math.min(lo,w);hi=Math.max(hi,w);
  }
  return [Math.max(model.z0-total,lo-pad),Math.min(model.z0+total,hi+pad)];
}

interface Span { polygon: XZ[]; underside:number; minX:number; maxX:number; minZ:number; maxZ:number }
function bounds(polygon:XZ[],underside:number):Span{
  return {polygon,underside,minX:Math.min(...polygon.map(p=>p.x)),maxX:Math.max(...polygon.map(p=>p.x)),
    minZ:Math.min(...polygon.map(p=>p.z)),maxZ:Math.max(...polygon.map(p=>p.z))};
}

/** Plan and physical review are required before either rendering or collision
 * is activated. No review does not create an invisible obstacle in the sea. */
export function reviewedBridge(input:BridgePlan|null|undefined,ctx:BridgeReviewContext):BridgeSafety|null{
  if(!input||input.region!=='deokjeok'||input.terrainRev!==ctx.terrainRev||!input.reviewed||!input.navigationReviewed||
    !input.id||!input.sourceRefs.length||input.sourceRefs.some(s=>!s.trim())||!Number.isFinite(ctx.limit)||ctx.limit<=0||
    !Number.isFinite(ctx.highWater)||!Number.isFinite(input.width)||input.width<=0||input.sections.length<2||input.sections.length>512||input.obstacles.length>256)return null;
  const {sections}=input;
  if(sections.some(s=>[s.left,s.center,s.right].some(p=>!finite3(p)||Math.max(Math.abs(p.x),Math.abs(p.z))>ctx.limit)||
    !Number.isFinite(s.underside)||s.underside>=Math.min(s.left.y,s.center.y,s.right.y)||
    dist(s.left,s.right)<input.width-EPS||dist(s.left,s.center)<=EPS||dist(s.center,s.right)<=EPS||
    Math.abs(dist(s.left,s.center)+dist(s.center,s.right)-dist(s.left,s.right))>EPS))return null;
  if(input.obstacles.some(o=>!finite(o.center)||![o.heading,o.length,o.width].every(Number.isFinite)||o.length<=0||o.width<=0||
    Math.max(Math.abs(o.center.x),Math.abs(o.center.z))+Math.hypot(o.length,o.width)/2>ctx.limit))return null;
  let maxGrade=0,maxCross=0;
  for(let i=0;i<sections.length;i++){
    const s=sections[i];
    maxCross=Math.max(maxCross,...[[s.left,s.center],[s.center,s.right]].map(([p,q])=>Math.abs(p.y-q.y)/dist(p,q)));
    if(i===0)continue;
    const prev=sections[i-1];
    if(!convex(strip(prev,s)))return null;
    maxGrade=Math.max(maxGrade,...[[prev.left,s.left],[prev.center,s.center],[prev.right,s.right]].map(([p,q])=>Math.abs(p.y-q.y)/Math.max(EPS,dist(p,q))));
  }
  // Each cross section has three authored physical top points and exactly
  // one underside elevation. A min of neighboring underside elevations is
  // conservative for collision, including slope and end joints.
  const deck:PromenadePlan={id:input.id,width:input.width,railHeight:BRIDGE_LIMITS.rail,sections:sections.map(s=>({left:s.left,center:s.center,right:s.right})),triangles:triangles(sections),maxGrade};
  let walkOpen=input.walkReviewed&&input.endpointsReviewed.every(v=>v===true)&&input.returnReviewed&&
    input.width>=BRIDGE_LIMITS.minWidth&&maxGrade<=BRIDGE_LIMITS.maxGrade+EPS&&maxCross<=BRIDGE_LIMITS.maxCross+EPS&&
    sections.every(s=>Math.min(s.left.y,s.center.y,s.right.y)>=ctx.highWater+.12);
  // A full-width dry seam and adjacent land on both endpoints are required.
  if(walkOpen)for(const end of [0,sections.length-1]){
    const row=sections[end],inside=sections[end===0?1:end-1], outward=unit(sub(row.center,inside.center));
    for(let u=0;u<=1+EPS;u+=.125){
      const a=u<=.5?row.left:row.center,b=u<=.5?row.center:row.right,t=(u<=.5?u:u-.5)*2;
      const p=add(a,scale(sub(b,a),t)),y=a.y+(b.y-a.y)*t;
      for(const d of [0,.25,.5,1]){
        const q=add(p,scale(outward,d)),h=ctx.ground(q.x,q.z),w=ctx.waterGround(q.x,q.z);
        if(!Number.isFinite(h)||!Number.isFinite(w)||Math.min(h,w)<ctx.highWater+.12||ctx.blockedGround?.(q.x,q.z)||
          (d===0?Math.abs(h-y)>BRIDGE_LIMITS.seam+EPS:Math.abs(h-y)>BRIDGE_LIMITS.seam+d*BRIDGE_LIMITS.maxGrade))walkOpen=false;
      }
    }
  }
  return new BridgeSafety(structuredClone(input),structuredClone(deck),walkOpen);
}

export class BridgeSafety {
  private readonly spans:Span[];
  private readonly columns:Span[];
  private open:boolean;
  constructor(readonly plan:BridgePlan,readonly deck:PromenadePlan,walkOpen:boolean){
    this.spans=plan.sections.slice(1).map((b,i)=>bounds(strip(plan.sections[i],b),Math.min(plan.sections[i].underside,b.underside)));
    this.columns=plan.obstacles.map(o=>bounds(rect(o.center,o.heading,o.length/2,o.width/2),-Infinity));
    this.open=walkOpen;
  }
  get walkOpen():boolean{return this.open;}
  /** Close entry, keep already-standing players able to walk toward their
   * original dry side. The mooring belongs to PlaySession and never moves. */
  closeWalk():void{this.open=false;}
  private touch(pose:Pose,hull:BridgeHull,pad=0):{column:boolean;underside:number;overlap:number}{
    const r=Math.hypot(hull.halfLength,hull.halfWidth)+pad+BRIDGE_LIMITS.horizontal;
    const hits=(s:Span)=>pose.x+r>=s.minX&&pose.x-r<=s.maxX&&pose.z+r>=s.minZ&&pose.z-r<=s.maxZ;
    const candidates=this.spans.filter(hits),structures=this.columns.filter(hits);
    if(!candidates.length&&!structures.length)return {column:false,underside:Infinity,overlap:0};
    const hp=rect(pose,pose.h,hull.halfLength+pad+BRIDGE_LIMITS.horizontal,hull.halfWidth+pad+BRIDGE_LIMITS.horizontal);
    const contact=candidates.map(s=>({s,d:penetration(hp,s.polygon)})).filter(v=>v.d>=-EPS);
    return {column:structures.some(s=>overlaps(hp,s.polygon)),underside:Math.min(Infinity,...contact.map(v=>v.s.underside)),
      overlap:Math.max(0,...contact.map(v=>v.d))};
  }
  beneath(pose:Pose,hull:BridgeHull=BRIDGE_HULLS.allForms):boolean{return this.touch(pose,hull).underside!==Infinity;}
  check(pose:Pose,water:number,hull:BridgeHull,pad=0):BridgeReason{
    if(!finite(pose)||!Number.isFinite(pose.h)||!Number.isFinite(water)||!validHull(hull)||!Number.isFinite(pad)||pad<0)return 'invalid';
    const t=this.touch(pose,hull,pad);
    if(t.column)return 'column';
    if(this.plan.closedToBoats&&t.underside!==Infinity)return 'overhead';
    return t.underside-water-hull.top-hull.motion < BRIDGE_LIMITS.overhead-EPS?'overhead':'clear';
  }
  sweep(from:Pose,to:Pose,water:number,hull:BridgeHull=BRIDGE_HULLS.allForms):BridgeReason{
    if(!finite(from)||!finite(to)||![from.h,to.h,water].every(Number.isFinite)||!validHull(hull))return 'invalid';
    const d=dist(from,to),turn=Math.atan2(Math.sin(to.h-from.h),Math.cos(to.h-from.h)),
      steps=Math.max(1,Math.ceil(d/BRIDGE_LIMITS.step),Math.ceil(Math.abs(turn)/BRIDGE_LIMITS.turn));
    // Reject unreasonable untrusted jumps; legal boat and approach movement
    // are always much shorter than this.
    if(steps>32000)return 'invalid';
    const pad=d/steps/2+Math.hypot(hull.halfLength,hull.halfWidth)*Math.abs(turn)/steps/2;
    for(let k=0;k<steps;k++){
      const u=(k+.5)/steps,pose={x:from.x+(to.x-from.x)*u,z:from.z+(to.z-from.z)*u,h:from.h+turn*u};
      const reason=this.check(pose,water,hull,pad);if(reason!=='clear')return reason;
    }
    return 'clear';
  }
  /** Entry forecasts the worst water over the supplied traversal buffer.
   * A vessel already beneath the deck may retreat if the current sweep is
   * clear. The caller must not allow a new form or time skip underneath. */
  permits(from:Pose,to:Pose,water:number,hull:BridgeHull,futureHigh?:number):boolean{
    if(this.sweep(from,to,water,hull)!=='clear')return false;
    if(futureHigh===undefined)return true;
    if(!Number.isFinite(futureHigh))return false;
    if(this.sweep(from,to,Math.max(water,futureHigh),hull)==='clear')return true;
    const a=this.touch(from,hull),b=this.touch(to,hull);
    // When the predicted high water would close the crossing, never
    // deepen overlap with the underside. Reverse/exit at current safe water
    // rather than making both directions fail.
    return a.underside!==Infinity&&b.overlap<=a.overlap+EPS;
  }
  private progress(p:XZ):number {
    let total=0,best=Infinity,result=0;
    for(let i=1;i<this.deck.sections.length;i++){
      const a=this.deck.sections[i-1].center,b=this.deck.sections[i].center,d=sub(b,a),L=len(d);
      if(L<=EPS)continue;
      const k=Math.max(0,Math.min(1,dot(sub(p,a),d)/(L*L))),distance=dist(p,add(a,scale(d,k)));
      if(distance<best){best=distance;result=total+L*k;}
      total+=L;
    }
    return result;
  }
  private crossesEnd(from:XZ,to:XZ,entry:0|1):boolean{
    const n=this.deck.sections.length,end=this.deck.sections[entry===0?0:n-1].center,
      inward=unit(sub(this.deck.sections[entry===0?1:n-2].center,end));
    return dot(sub(from,end),inward)>=-EPS&&dot(sub(to,end),inward)<-EPS;
  }
  /** Distinct top support. No direct ground→deck lift except the verified
   * seams, and no lateral exit beyond a rail. */
  walkStep(ground:HeightAt,previous:Support,from:XZ,to:XZ):Support|null|undefined{
    if(previous.kind==='bridge'&&previous.bridgeId!==this.plan.id)return null;
    const first=this.deck.sections[0].center,last=this.deck.sections.at(-1)!.center;
    const onDeck=previous.kind==='bridge';
    if(!onDeck&&!this.open){return promenadeSurface(this.deck,to.x,to.z)===null?undefined:null;}
    if(onDeck&&!this.open){
      const change=this.progress(to)-this.progress(from);
      if(previous.entry===0?change>EPS:change<-EPS)return null;
      if(promenadeSurface(this.deck,to.x,to.z)===null&&!this.crossesEnd(from,to,previous.entry))return null;
    }
    const surrogate:Support=onDeck?{kind:'promenade',y:previous.y,pathId:this.deck.id}:previous;
    const step=promenadeStep(this.deck,ground,surrogate,from,to);
    if(step?.kind==='promenade')return {kind:'bridge',bridgeId:this.plan.id,y:step.y,entry:onDeck?previous.entry:dist(from,first)<=dist(from,last)?0:1};
    return step;
  }
}

/** Reproducible narrow-channel calculation from §7.2. Not a structure plan. */
export const DEOKJEOK_CHANNEL_SECTION = { a:{x:502.50,z:-62.70},b:{x:540,z:38} } as const;
export function wetSectionWidth(height:HeightAt,a:XZ,b:XZ,water:number,depth:number,samples=10000):number{
  if(!finite(a)||!finite(b)||![water,depth,samples].every(Number.isFinite)||depth<0||samples<1||samples>100000||!Number.isInteger(samples))return 0;
  let wet=0;const length=dist(a,b);
  for(let k=0;k<samples;k++){
    const u=(k+.5)/samples,h=height(a.x+(b.x-a.x)*u,a.z+(b.z-a.z)*u);
    if(Number.isFinite(h)&&water-h>=depth)wet++;
  }
  return length*wet/samples;
}
