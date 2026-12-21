/**
 * 덕적군도 게임의 창작 연결교. 실제 덕적소야교의 위치, 크기, 항로 또는
 * 입도 허가를 재현하지 않는다. 정식 시설 레지스트리와 독립된 게임 지형
 * 검증을 모두 통과한 경우에만 렌더 · 항해 충돌 · 상판 보행이 활성화된다.
 */
import { BRIDGE_HULLS, BRIDGE_LIMITS, reviewedBridge,
  type BridgePlan, type BridgeReviewContext, type BridgeSafety, type BridgeSection } from './deokjeok-bridge';
import { maxBoatBottom, type HeightAt, type Pose, type XZ } from './pier-plan';
import { promenadeSurface } from './promenade';
import { walkSupport, type Support } from './pier-surface';
import { distToSegment } from './places';

export const TRAINING_BRIDGE_TERRAIN='dj-hf-efd4d5be';
export const TRAINING_BRIDGE_ID='dj-fictional-link';
export const TRAINING_BRIDGE_LABEL='덕적·소야 창작 연결교';
/** These are exclusively game-space coordinates, not actual facility coordinates. */
export const TRAINING_BRIDGE_ENDS=Object.freeze({
  deokjeok:{x:592,z:-136},soya:{x:601,z:83},
  lookout:{x:592,z:-143},soyaAccess:{x:601,z:86},
});
export const TRAINING_BRIDGE_PASS={x:596.85,z:-18.1,h:110*Math.PI/180,distance:16} as const;
const WIDTH=3.2, SHELL=.65, GRADE=.10, CLEAR_FLOOR=.95;
const sub=(a:XZ,b:XZ):XZ=>({x:a.x-b.x,z:a.z-b.z});
const add=(a:XZ,b:XZ):XZ=>({x:a.x+b.x,z:a.z+b.z});
const mul=(p:XZ,k:number):XZ=>({x:p.x*k,z:p.z*k});
const {deokjeok:A,soya:B,lookout:C,soyaAccess:D}=TRAINING_BRIDGE_ENDS;
const L=Math.hypot(B.x-A.x,B.z-A.z), U=mul(sub(B,A),1/L), N={x:-U.z,z:U.x};
const pointAt=(s:number,t=0)=>add(add(A,mul(U,s)),mul(N,t));
const near=(p:XZ,a:XZ,b:XZ,tolerance:number)=>distToSegment(p.x,p.z,a.x,a.z,b.x,b.z)<=tolerance+1e-6;
const f=(x:number)=>Number.isFinite(x);

function safeDryApproach(ground:HeightAt,waterGround:HeightAt,highWater:number,a:XZ,b:XZ,blocked?:(x:number,z:number)=>boolean):boolean {
 const delta=sub(b,a),len=Math.hypot(delta.x,delta.z);
 if(len<=0)return false;
 const u=mul(delta,1/len),n={x:-u.z,z:u.x},steps=Math.ceil(len/.1);
 let previous:number[]=[];
 for(let i=0;i<=steps;i++){
  const center=add(a,mul(u,i*len/steps)),row:number[]=[];
  // The gated walking corridor is narrower than this measured dry strip.
  for(let k=-6;k<=6;k++){
   const p=add(center,mul(n,k*.2)),h=ground(p.x,p.z),w=waterGround(p.x,p.z);
   if(!f(h)||!f(w)||Math.min(h,w)<highWater+.12||blocked?.(p.x,p.z))return false;
   if(row.length&&Math.abs(h-row.at(-1)!)>.08*.2+1e-6)return false;
   if(i&&Math.abs(h-previous[k+6])>.12*len/steps+1e-6)return false;
   row.push(h);
  }
  previous=row;
 }
 return true;
}

/** A bounded return corridor for shore walking. The rail and seam resolver
 * still decides elevation and rejects stepping on the deck from the side. */
export function trainingBridgeWalkPoint(bridge:BridgeSafety|null|undefined,x:number,z:number):boolean{
 if(!bridge||bridge.plan.id!==TRAINING_BRIDGE_ID||![x,z].every(f))return false;
 return promenadeSurface(bridge.deck,x,z)!==null||near({x,z},A,C,.9)||near({x,z},B,D,.9);
}
export function trainingBridgeWalkGate(bridge:BridgeSafety|null|undefined,x0:number,z0:number,x1:number,z1:number):boolean{
 if(![x0,z0,x1,z1].every(f))return false;
 const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/.1));
 if(n>1000)return false;
 for(let i=0;i<=n;i++)if(!trainingBridgeWalkPoint(bridge,x0+(x1-x0)*i/n,z0+(z1-z0)*i/n))return false;
 return true;
}

/** Reproduce a complete center-line shore walk and reverse using the real
 * support resolver, including the two terrain seams. */
export function checkTrainingBridgeWalk(bridge:BridgeSafety,ground:HeightAt):boolean{
 for(const direction of [[C,A,B,D],[D,B,A,C]]){
  let support:Support={kind:'ground',y:ground(direction[0].x,direction[0].z)};
  let usedDeck=false;
  for(let i=1;i<direction.length;i++){
   const a=direction[i-1],b=direction[i],n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.10);
   let from=a;
   for(let k=1;k<=n;k++){
    const to=add(a,mul(sub(b,a),k/n)); if(!trainingBridgeWalkGate(bridge,from.x,from.z,to.x,to.z))return false;
    const next=walkSupport([],ground,support,from,to,null,bridge);
    if(!next)return false;
    if(next.kind==='bridge')usedDeck=true;
    support=next;from=to;
   }
  }
  if(!usedDeck||support.kind!=='ground')return false;
 }
 return true;
}

/** The marked approach extends across the entire deck on both bearings.
 * It tests water-depth envelope at the low side and collision at high side.
 * A path through the training bridge does not certify real maritime transit. */
export function trainingBridgePassPose(distance:number,reverse=false):Pose {
 const {x,z,h}=TRAINING_BRIDGE_PASS;
 return {x:x+Math.sin(h)*distance,z:z+Math.cos(h)*distance,h:h+(reverse?Math.PI:0)};
}
export function checkTrainingBridgePass(bridge:BridgeSafety,ground:HeightAt,lowWater:number,highWater:number,limit:number):number|null{
 if(![lowWater,highWater,limit].every(f)||lowWater>highWater)return null;
 let minDepth=Infinity;
 for(const reverse of [false,true]){
  const sign=reverse?-1:1;
  let previous=trainingBridgePassPose(-TRAINING_BRIDGE_PASS.distance*sign,reverse);
  // Dense true hull + 0.25-m step; includes every boat orientation for this
  // declared pair of reciprocal passages and the enlarged superstructure.
  for(let t=-TRAINING_BRIDGE_PASS.distance;t<=TRAINING_BRIDGE_PASS.distance+1e-8;t+=.25){
   const p=trainingBridgePassPose(t*sign,reverse);
   minDepth=Math.min(minDepth,lowWater-maxBoatBottom(p,ground,limit,true));
   if(minDepth<CLEAR_FLOOR||bridge.sweep(previous,p,highWater,BRIDGE_HULLS.allForms)!=='clear')return null;
   previous=p;
  }
 }
 return minDepth;
}

/** Dynamic game-terrain review: a changed terrain or unsafe sea/land route
 * leaves the shared bridge plan closed. No actual-place review is created. */
export function buildArchipelagoTrainingBridge(ctx:BridgeReviewContext & {lowWater?:number}):BridgeSafety|null{
 if(ctx.terrainRev!==TRAINING_BRIDGE_TERRAIN||![ctx.highWater,ctx.limit].every(f))return null;
 const lowWater=ctx.lowWater??-ctx.highWater;
 const rowY=(s:number,t:number)=>ctx.ground(pointAt(s,t).x,pointAt(s,t).z);
 const offsets=[-WIDTH/2,0,WIDTH/2];
 const start=offsets.map(t=>rowY(0,t)),end=offsets.map(t=>rowY(L,t));
 if([...start,...end].some(h=>!f(h)||h<ctx.highWater+.12))return null;
 // Flat midspan with 10cm/metre transitions. The top height is based on
 // the conservative maximum superstructure and the full tide envelope.
 const plateau=ctx.highWater+BRIDGE_HULLS.allForms.top+BRIDGE_HULLS.allForms.motion+BRIDGE_LIMITS.overhead+SHELL+.5;
 const y=(s:number,lane:number)=>Math.min(plateau,start[lane]+GRADE*s,end[lane]+GRADE*(L-s));
 const along=new Set<number>([0,L]);
 for(let s=2;s<L;s+=2)along.add(s);
 // Each lane reaches the same flat plateau with an exact authored break.
 for(let k=0;k<3;k++)for(const s of [(plateau-start[k])/GRADE,L-(plateau-end[k])/GRADE])if(s>0&&s<L)along.add(s);
 const sections:BridgeSection[]=[...along].sort((a,b)=>a-b).map(s=>{
  const [left,center,right]=offsets.map((t,k)=>({...pointAt(s,t),y:y(s,k)}));
  return {left,center,right,underside:Math.min(left.y,center.y,right.y)-SHELL};
 });
 // No obstruction at the passage center. Columns use the exact same game
 // footprint for rendering and hull collision; no decorative pillar in gap.
 const heading=Math.atan2(U.x,U.z);
 const plan:BridgePlan={id:TRAINING_BRIDGE_ID,region:'deokjeok',terrainRev:ctx.terrainRev,
  sourceRefs:['게임 높이 지형 deokjeok.u16 및 창작 연결교 시뮬레이션'],
  reviewed:true,navigationReviewed:true,walkReviewed:true,endpointsReviewed:[true,true],returnReviewed:true,width:WIDTH,sections,
  obstacles:[30,58,86,160,187].map(s=>({center:pointAt(s),heading,length:2.2,width:1.8})),
 };
 // Deck may not go through terrain. This also tests the in-between sections
 // with a small positive margin for the agreeing triangle interpolation.
 for(let s=0;s<=L;s+=.15){
  for(let k=0;k<=16;k++){
   const lane=k<=8?0:1,u=(k-lane*8)/8,t=offsets[lane]+(offsets[lane+1]-offsets[lane])*u;
   const top=y(s,lane)+(y(s,lane+1)-y(s,lane))*u,terrain=rowY(s,t);
   if(!f(terrain)||terrain>top+.027)return null;
  }
 }
 if(!safeDryApproach(ctx.ground,ctx.waterGround,ctx.highWater,A,C,ctx.blockedGround)||
    !safeDryApproach(ctx.ground,ctx.waterGround,ctx.highWater,B,D,ctx.blockedGround))return null;
 const bridge=reviewedBridge(plan,ctx);
 if(!bridge?.walkOpen||!checkTrainingBridgeWalk(bridge,ctx.ground)||
    checkTrainingBridgePass(bridge,ctx.waterGround,lowWater,ctx.highWater,ctx.limit)===null)return null;
 return bridge;
}
