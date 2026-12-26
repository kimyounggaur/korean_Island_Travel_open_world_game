import { SEUNGBONG_LONG_TRAIL_T } from "../ui/texts";
/** Survey the proposed long forest route on the actual game ground. Never alter tide/boat terrain.
 * The grass sections remain ground; only steep local cross-sections get a separate walking plan.
 * Coordinates in this module are game metres. No real-world access is implied.
 */
import type { HeightAt, XZ } from '../world/pier-plan';
import { PIER } from '../world/pier-plan';
import { promenadeSurface, promenadeStep, boatOverlapRisk, type PromenadePlan, type PromenadePoint, type PromenadeSection, type PromenadeTriangle } from '../world/promenade';
import type { Support } from '../world/pier-surface';

export interface TrailStop extends XZ { y:number; name:string; distance:number }
export interface TrailGroundRun { points: PromenadePoint[]; width:number; triangles:PromenadeTriangle[] }
export interface LongTrail {
  decks: PromenadePlan[];
  groundRuns: TrailGroundRun[];
  stops: TrailStop[];
  beach: PromenadePoint|null;
  length:number;
  points: PromenadePoint[];
  /** Center and near-rail tracks used to audit complete two-way support. */
  walkLanes: XZ[][];
  maxGrade:number;
  maxCrossGrade:number;
  reason: string|null;
}
export const TRAIL = { width:2.60, clearWidth:2.04, step:.5, maxGrade:.10, maxCross:.03, railHeight:1.05, dryMargin:.10, maxDeckRise:2.4 } as const;
const LANES=8, EPS=1e-6;
const distance=(a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);
const lerp=(a:XZ,b:XZ,t:number):XZ=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
const sub=(a:XZ,b:XZ):XZ=>({x:a.x-b.x,z:a.z-b.z});
const dot=(a:XZ,b:XZ)=>a.x*b.x+a.z*b.z;
const unit=(a:XZ):XZ=>({x:a.x/Math.hypot(a.x,a.z),z:a.z/Math.hypot(a.x,a.z)});
const normal=(a:XZ):XZ=>({x:-a.z,z:a.x});
const maxAbs=(a:readonly number[])=>Math.max(...a.map(Math.abs));
interface Row { center:XZ; points:PromenadePoint[]; along:number; width:number; cross:number; dry:boolean; platform:boolean }
interface Space { ground:HeightAt; waterGround:HeightAt; high:number; blocked:(x:number,z:number)=>boolean; gate:(x0:number,z0:number,x1:number,z1:number)=>string }
function both(s:Space,a:XZ,b:XZ):boolean{return s.gate(a.x,a.z,b.x,b.z)==='ok'&&s.gate(b.x,b.z,a.x,a.z)==='ok';}
function clear(s:Space,p:XZ):boolean {
  const h=s.ground(p.x,p.z), w=s.waterGround(p.x,p.z);
  return Number.isFinite(h)&&Number.isFinite(w)&&Math.min(h,w)>=s.high+TRAIL.dryMargin&&!s.blocked(p.x,p.z);
}
function makeRows(knots:readonly XZ[],s:Space,beach:boolean):Row[] {
  const end=knots.at(-1)!;const dir=unit(sub(end,knots.at(-2)!));
  const all=beach?[...knots,{x:end.x+dir.x*1.9,z:end.z+dir.z*1.9}]:[...knots];
  const offset=(i:number):XZ=>{
    const incoming=unit(sub(all[Math.max(1,i)],all[Math.max(0,i-1)]));
    const outgoing=i===all.length-1?incoming:unit(sub(all[i+1],all[i]));
    const prev=normal(incoming),next=normal(outgoing),sum=unit({x:prev.x+next.x,z:prev.z+next.z});
    return {x:sum.x/dot(sum,prev),z:sum.z/dot(sum,prev)};
  };
  const length=knots.slice(1).reduce((sum,b,i)=>sum+distance(knots[i],b),0);
  const rows:Row[]=[];let before=0;
  const append=(center:XZ,n:XZ,along:number)=>{
    const platform=beach&&along>=length-1.9;
    // A 3.7m-wide, level last 3.8m leaves the 1.5m standing disk and collision radius inside rails.
    const width=TRAIL.width+(beach?1.1*Math.min(1,Math.max(0,(along-(length-4.9))/3)):0);
    const points=Array.from({length:LANES+1},(_,j)=>{
      const span=(j/LANES-.5)*width,x=center.x+n.x*span,z=center.z+n.z*span;
      return {x,z,y:s.ground(x,z)};
    });
    const cross=maxAbs(points.slice(1).map((p,i)=>(p.y-points[i].y)/distance(p,points[i])));
    const dry=points.every(p=>clear(s,p)&&both(s,center,p));
    rows.push({center,points,along,width,cross,platform,dry});
  };
  for(let i=1;i<all.length;i++){
    const a=all[i-1],b=all[i],dist=distance(a,b),parts=Math.max(1,Math.ceil(dist/TRAIL.step));
    const na=offset(i-1),nb=offset(i);
    if(i===1)append(a,na,0);
    for(let k=1;k<=parts;k++){const t=k/parts;append(lerp(a,b,t),lerp(na,nb,t),before+dist*t);}
    before+=dist;
  }
  return rows;
}
function rowGrade(a:readonly PromenadePoint[],b:readonly PromenadePoint[]):number {
  return maxAbs(a.map((p,i)=>(p.y-b[i].y)/distance(p,b[i])));
}
/** Mark each difficult row and span, retain ground where both directions and width pass. */
function badRows(rows:readonly Row[],s:Space):boolean[]|null {
  if(rows.some(r=>!r.dry || !Number.isFinite(r.cross))) return null;
  const bad=rows.map(r=>r.cross>TRAIL.maxCross-EPS||r.platform);
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i];
    if(a.points.some((p,k)=>!both(s,p,b.points[k])||!clear(s,lerp(p,b.points[k],.5))))return null;
    if(rowGrade(a.points,b.points)>TRAIL.maxGrade-EPS){bad[i-1]=true;bad[i]=true;}
  }
  return bad;
}
interface Run {lo:number;hi:number}
function ranges(bad:readonly boolean[],rows:readonly Row[]):Run[] {
  const out:Run[]=[];
  for(let i=0;i<bad.length;i++){
    if(!bad[i])continue;let lo=i,hi=i;while(hi+1<bad.length&&bad[hi+1])hi++;
    while(lo>0&&rows[i].along-rows[lo].along<4)lo--;
    // right padding is against the last actually bad row, not the first.
    let r=i;while(r+1<bad.length&&bad[r+1])r++;
    hi=r;while(hi+1<bad.length&&rows[hi].along-rows[r].along<4)hi++;
    if(out.length&&lo<=out.at(-1)!.hi+4){out.at(-1)!.hi=Math.max(out.at(-1)!.hi,hi);}else out.push({lo,hi});
    i=r;
  }
  return out;
}
function mergeRanges(runs:readonly Run[]):Run[]{
  const all=[...runs].sort((a,b)=>a.lo-b.lo),merged:Run[]=[];
  for(const r of all){const p=merged.at(-1);if(p&&r.lo<=p.hi+4)p.hi=Math.max(r.hi,p.hi);else merged.push({...r});}return merged;
}
function rowsOf(planRows:readonly PromenadePoint[][]):PromenadeTriangle[]{
  const tris:PromenadeTriangle[]=[];
  for(let i=1;i<planRows.length;i++){const a=planRows[i-1],b=planRows[i];for(let k=1;k<a.length;k++)tris.push([a[k-1],b[k-1],a[k]],[a[k],b[k-1],b[k]]);}
  return tris;
}
function samplePlanSafety(plan:PromenadePlan,deck:readonly PromenadePoint[][],s:Space,firstSeam:boolean,lastSeam:boolean):boolean{
  // Conservative samples include the hull's entire rotational radius. A short near-shore run uses the shared whole-hull check.
  const radius=Math.hypot(PIER.BOAT_HALF_LEN,PIER.BOAT_HALF_WIDTH)+PIER.CLEARANCE+.5;
  let dryHull=true,maxRise=0;
  const hop=4;
  for(let i=0;i<deck.length;i+=hop){const row=deck[i];for(const v of [row[0],row[LANES/2],row[LANES]]){
    for(let dx=-radius-.5;dx<=radius+.5;dx+=1)for(let dz=-radius-.5;dz<=radius+.5;dz+=1){
      if(s.waterGround(v.x+dx,v.z+dz)<s.high+.20){dryHull=false;break;}
    }
  }}
  // Check actual rendered triangles at interior samples as well as the retained walking support.
  for(const tri of plan.triangles){const [a,b,c]=tri;for(let i=0;i<=2;i++)for(let j=0;j<=2-i;j++){
    const p={x:a.x+(b.x-a.x)*i/2+(c.x-a.x)*j/2,z:a.z+(b.z-a.z)*i/2+(c.z-a.z)*j/2,y:a.y+(b.y-a.y)*i/2+(c.y-a.y)*j/2};
    const g=s.ground(p.x,p.z);maxRise=Math.max(maxRise,p.y-g);
    if(!clear(s,p)||!both(s,a,p)||g>p.y+.015||p.y<s.high+.10||maxRise>TRAIL.maxDeckRise)return false;
  }}
  if(!dryHull&&boatOverlapRisk(plan,s.waterGround,s.high))return false;
  for(const [idx,neigh,seam] of [[0,1,firstSeam],[deck.length-1,deck.length-2,lastSeam]] as const){
    if(!seam)continue;
    for(const lane of [1,LANES/2,LANES-1]){
      const p=deck[idx][lane],q=deck[neigh][lane],n=unit(sub(q,p));
      const entry={x:p.x-n.x*.08,z:p.z-n.z*.08};
      const to={x:p.x+n.x*.08,z:p.z+n.z*.08};
      if(!clear(s,entry)||!both(s,entry,to))return false;
      const prev:Support={kind:'ground',y:s.ground(entry.x,entry.z)};
      const result=promenadeStep(plan,s.ground,prev,entry,to);
      if(!result||result.kind!=='promenade')return false;
      const back=promenadeStep(plan,s.ground,result,to,entry);
      if(!back||back.kind!=='ground')return false;
    }
  }
  return true;
}
function span(rows:readonly Row[],r:Run,s:Space,id:string):PromenadePlan|null {
  const slice=rows.slice(r.lo,r.hi+1);if(slice.length<4)return null;
  const endCap=slice.at(-1)!.platform;
  if(slice[0].cross>TRAIL.maxCross-EPS||(!endCap&&slice.at(-1)!.cross>TRAIL.maxCross-EPS))return null;
  const edgeA=slice[0],edgeB=slice.at(-1)!;
  const edgeShape=(r:Row)=>r.points.map(p=>p.y-r.points[LANES/2].y);
  const leftShape=edgeShape(edgeA),rightShape=edgeShape(edgeB);
  const shape=slice.map(row=>{
    const a=Math.max(0,1-(row.along-edgeA.along)/4), b=endCap?0:Math.max(0,1-(edgeB.along-row.along)/4);
    return leftShape.map((v,k)=>v*a+rightShape[k]*b);
  });
  const profile=slice.map((r,i)=>Math.max(...r.points.map((p,k)=>p.y-shape[i][k]))+
    .028*Math.min(1,r.along-edgeA.along,endCap?1:edgeB.along-r.along));
  // Level the entire last standing disk and make a gentle approach by slope-constrained envelope.
  if(endCap){const i=slice.findIndex(r=>r.platform);const cap=Math.max(...profile.slice(i));for(let k=i;k<profile.length;k++)profile[k]=cap;}
  const maxStep=(a:Row,b:Row)=> Math.min(...a.points.map((p,k)=>distance(p,b.points[k])))*.084;
  for(let i=1;i<profile.length;i++)profile[i]=Math.max(profile[i],profile[i-1]-maxStep(slice[i-1],slice[i]));
  for(let i=profile.length-2;i>=0;i--)profile[i]=Math.max(profile[i],profile[i+1]-maxStep(slice[i],slice[i+1]));
  // Keep the transverse seam exactly on existing ground. Interpolate at next 0.5m section.
  const deck=slice.map((row,i)=> i===0||(!endCap&&i===slice.length-1)?row.points:row.points.map((p,k)=>({...p,y:profile[i]+shape[i][k]})));
  if(deck.some(row=>maxAbs(row.slice(1).map((p,i)=>(p.y-row[i].y)/distance(p,row[i])))>TRAIL.maxCross+EPS))return null;
  let maxGrade=0;for(let i=1;i<deck.length;i++){maxGrade=Math.max(maxGrade,rowGrade(deck[i-1],deck[i]));if(maxGrade>TRAIL.maxGrade+EPS)return null;}
  const sections:PromenadeSection[]=deck.map(row=>({left:row[0],center:row[LANES/2],right:row[LANES]}));
  const plan:PromenadePlan={id,width:Math.max(...slice.map(r=>r.width)),railHeight:TRAIL.railHeight,sections,triangles:rowsOf(deck),maxGrade,closedEnd:endCap};
  return samplePlanSafety(plan,deck,s,true,!endCap)?plan:null;
}
function survey(rows:readonly Row[],s:Space):{decks:PromenadePlan[];groundRuns:TrailGroundRun[];maxGrade:number;maxCrossGrade:number}|null {
  const bad=badRows(rows,s);if(!bad)return null;
  let runs=mergeRanges(ranges(bad,rows));
  if(runs.some(r=>r.lo===0&&bad[0]))return null;
  // Expand difficult local seam transitions until a safe area is found. Bounded: no automatic terrain flattening.
  for(let pass=0;pass<14;pass++){
    let changed=false;
    for(let i=0;i<runs.length;i++){
      const r=runs[i],q=span(rows,r,s,`seungbong-trail-${i+1}`);
      if(q)continue;
      const lo=r.lo,hi=r.hi;
      while(r.lo>0&&rows[lo].along-rows[r.lo].along<2)r.lo--;
      while(r.hi+1<rows.length&&rows[r.hi].along-rows[hi].along<2)r.hi++;
      changed ||= lo!==r.lo||hi!==r.hi;
    }
    if(!changed)break;runs=mergeRanges(runs);
  }
  const decks:PromenadePlan[]=[];const groundRuns:TrailGroundRun[]=[];
  let previous=0,maxGrade=0,maxCrossGrade=0;
  const addGround=(lo:number,hi:number)=>{
    if(hi<=lo)return;
    const run=rows.slice(lo,hi+1);
    const grades=run.slice(1).map((r,i)=>rowGrade(r.points,run[i].points));
    maxGrade=Math.max(maxGrade,...grades);maxCrossGrade=Math.max(maxCrossGrade,...run.map(r=>r.cross));
    groundRuns.push({points:run.map(r=>r.points[LANES/2]),width:TRAIL.width,triangles:rowsOf(run.map(r=>r.points))});
  };
  for(let i=0;i<runs.length;i++){
    const r=runs[i],plan=span(rows,r,s,`seungbong-trail-${i+1}`);if(!plan)return null;
    addGround(previous,r.lo);decks.push(plan);maxGrade=Math.max(maxGrade,plan.maxGrade);
    maxCrossGrade=Math.max(maxCrossGrade,...plan.sections.map(r=>Math.abs(r.left.y-r.right.y)/distance(r.left,r.right)));
    previous=r.hi;
  }
  addGround(previous,rows.length-1);
  if(maxGrade>TRAIL.maxGrade+EPS||maxCrossGrade>TRAIL.maxCross+EPS)return null;
  return {decks,groundRuns,maxGrade,maxCrossGrade};
}
/** Open the longest continuous prefix ending at a designed rest point. Never advertise a gap. */
export function buildLongTrail(knots:readonly XZ[],ground:HeightAt,high:number,blocked:Space['blocked'],gate:Space['gate'],waterGround=ground):LongTrail|null{
  if(knots.length!==19)return null;const s={ground,waterGround,high,blocked,gate};
  // last P, upper slope cutoff H, third/second/first rest point.
  for(const count of [19,11,10,7,2]){
    const end=knots[count-1],beach=count===19;
    const selected=knots.slice(0,count), approach=unit(sub(knots[0],knots[1])), entry={x:knots[0].x+14*approach.x,z:knots[0].z+14*approach.z},rows=makeRows([entry,...selected],s,beach);const result=survey(rows,s);if(!result)continue;
    const points=rows.map(r=>({...r.center,y:result.decks.reduce((y,d)=>promenadeSurface(d,r.center.x,r.center.z)??y,r.points[LANES/2].y)}));
    const at=(q:XZ)=>result.decks.reduce((h,d)=>promenadeSurface(d,q.x,q.z)??h,ground(q.x,q.z));
    const length=selected.slice(1).reduce((sum,b,i)=>sum+distance(selected[i],b),0);
    const stops:TrailStop[]=[];
    for(const [i,name] of [[1,SEUNGBONG_LONG_TRAIL_T.long_trail_001],[6,SEUNGBONG_LONG_TRAIL_T.long_trail_002],[9,SEUNGBONG_LONG_TRAIL_T.long_trail_003],[10,SEUNGBONG_LONG_TRAIL_T.long_trail_004]] as const){
      if(i>=count)continue;const q=knots[i];stops.push({...q,y:at(q),name,distance:rows.find(r=>distance(r.center,q)<.001)!.along-14});
    }
    const p=beach?{...end,y:at(end)}:null;
    // The entire 1.5m observation disk must use the same elevated support and fit in original photo radius.
    if(p){const deck=result.decks.at(-1);let valid=!!deck;
      for(let x=-1.5;x<=1.5;x+=.25)for(let z=-1.5;z<=1.5;z+=.25){if(Math.hypot(x,z)>1.5)continue;const y=promenadeSurface(deck,p.x+x,p.z+z);if(y===null||Math.abs(y-p.y)>.01)valid=false;}
      if(!valid)continue;
    }
    const endRow=beach?rows.findIndex(r=>distance(r.center,end)<.001):rows.length-1;
    const walkLanes=[1,LANES/2,LANES-1].map(k=>rows.slice(0,endRow+1).map(r=>({x:r.points[k].x,z:r.points[k].z})));
    return {...result,points,walkLanes,stops,beach:p,length,reason:beach?null:'remaining-steep-sections-not-qualified'};
  }
  return null;
}
