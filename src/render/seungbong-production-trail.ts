import * as THREE from 'three';
import { clearSeungbongWalk, isSeungbongActorPoint, type SeungbongLayout } from '../seungbong/layout';
import { makeSeungbongActorAnchors } from '../seungbong/residents';
import { promenadeSurface, type PromenadePlan, type PromenadePoint } from '../world/promenade';
import type { ProductionLayer } from './seungbong-production-layer';

type Ground=(x:number,z:number)=>number;
type Placement=Parameters<ProductionLayer['addBatch']>[2][number];
type XYZ=[number,number,number];
type XZ={x:number;z:number};
const vec=(p:PromenadePoint)=>new THREE.Vector3(p.x,p.y,p.z);
const tuple=(p:THREE.Vector3):XYZ=>[p.x,p.y,p.z];
const distance=(a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);
const distLine=(p:XZ,a:XZ,b:XZ)=>{
  const dx=b.x-a.x,dz=b.z-a.z,t=THREE.MathUtils.clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
  return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
};
function rotation(right:THREE.Vector3,forward:THREE.Vector3){
  const normal=forward.clone().cross(right).normalize();
  // Surveyed left/right labels follow a route convention; the glTF basis
  // must always keep +Y upright, regardless of section order.
  if(normal.y<0)normal.negate();
  const across=normal.clone().cross(forward).normalize();
  const mat=new THREE.Matrix4().makeBasis(across,normal,forward);
  const e=new THREE.Euler().setFromRotationMatrix(mat);
  return {mat,angles:[e.x,e.y,e.z] as XYZ};
}

/** Fit factory deck assets to a *measured* local deck patch, never to the
 * unvalidated candidate line. The original triangulated surface stays intact:
 * this thin decorative inset follows it within 15 mm, and cannot change the
 * walk support, grade, or handrail clearance. */
export function fitProductionDeck(plan:PromenadePlan,id:'SB29'|'SB30'): {placement:Placement;start:number;end:number}|null{
  let best:{placement:Placement;start:number;end:number;score:number}|null=null;
  for(let i=2;i+3<plan.sections.length-2;i+=2){
    const j=i+3,a=plan.sections[i],b=plan.sections[j],ac=vec(a.center),bc=vec(b.center);
    const len=distance(a.center,b.center),rise=bc.y-ac.y;
    if(len<1.1||len>1.9)continue;
    const grade=Math.abs(rise/len);
    if(id==='SB29'?grade>.012:grade<.045)continue;
    // SB30 is authored downhill towards +Z. Reverse its frame when required.
    const start=id==='SB30'&&rise>0?b:a,end=start===b?a:b;
    const begin=vec(start.center),finish=vec(end.center),mid=begin.clone().lerp(finish,.5);
    const forward=finish.clone().sub(begin);
    const cross=vec(start.right).sub(vec(start.left)).add(vec(end.right).sub(vec(end.left)));
    if(start===b)cross.negate();
    const width=Math.min(distance(a.left,a.right),distance(b.left,b.right))-.48;
    if(width<1.8)continue;
    const sy=id==='SB30'?Math.abs(rise)/.16:.32;
    if(id==='SB30')forward.y=0;
    const {mat,angles}=rotation(cross,forward.normalize());
    const sx=width/2.193,sz=(len-.12)/(id==='SB30'?2.0071:2);
    // WalkSurface glTF sockets: SB29 .135; SB30 .185, +/- .08 at +/-1m.
    const surface=id==='SB30'?.185:.135;
    const origin=mid.clone().sub(new THREE.Vector3(0,surface*sy,0).applyMatrix4(mat));
    origin.y+=.008;
    let error=0;
    for(const x of [-1.08,0,1.08])for(const z of [-.96,0,.96]){
      const y=(surface+(id==='SB30'?-.08*z:0))*sy;
      const point=new THREE.Vector3(x*sx,y,z*sz).applyMatrix4(mat).add(origin);
      const h=promenadeSurface(plan,point.x,point.z);
      error=Math.max(error,h===null?Infinity:Math.abs(point.y-h));
    }
    if(error>.015)continue;
    // Prefer closely aligned surfaces; the first otherwise equivalent segment wins.
    if(!best||error<best.score)best={start:i,end:j,score:error,placement:{
      id,position:tuple(origin),rotation:angles,scale:[sx,sy,sz],anchor:'native',
      name:`${plan.id}-${id==='SB29'?'flat':'ramp'}-inset`
    }};
  }
  if(!best)return null;
  const {score,...result}=best;return result;
}

function railDetails(plan:PromenadePlan,start:number,end:number):Placement[]{
  const a=plan.sections[start].left,b=plan.sections[end].left;
  const ca=plan.sections[start].center,cb=plan.sections[end].center;
  const va=vec(a),vb=vec(b),forward=vb.clone().sub(va);
  if(forward.lengthSq()<.001)return [];
  const cross=vec(ca).sub(va).add(vec(cb).sub(vb));cross.y=0;cross.normalize();
  // Keep the added fence to the OUTSIDE of the already surveyed/procedural
  // fence. Existing guard rails and load-bearing posts remain visible.
  const center=va.clone().lerp(vb,.5).addScaledVector(cross,-.055);
  const len=forward.length(),{angles}=rotation(cross,forward.normalize());
  return [{id:'SB31',position:tuple(center),rotation:angles,scale:[1,plan.railHeight/1.0955,len/2],
    anchor:'native',name:plan.id+'-rail-detail'}];
}
function endDetails(plan:PromenadePlan):Placement[]{
  if(!plan.closedEnd)return [];
  const end=plan.sections.at(-1)!,prev=plan.sections.at(-2)!;
  const dx=end.center.x-prev.center.x,dz=end.center.z-prev.center.z,len=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
  if(len<.001)return [];
  const placements:Placement[]=[];
  for(const side of ['left','right'] as const){
    const p=end[side],r=distance(p,end.center);
    placements.push({id:'SB32',anchor:'native',position:[p.x+(p.x-end.center.x)*.055/r,p.y,p.z+(p.z-end.center.z)*.055/r],
      rotation:[0,yaw,0],scale:[1,plan.railHeight/1.115,1],name:plan.id+'-end-post-'+side});
  }
  // Observation board on the existing capped end, facing incoming hikers;
  // not inside the 1.5m observation disk. Visual attachment to the crossbar.
  placements.push({id:'SB36',position:[end.center.x+dx/len*.055,end.center.y,end.center.z+dz/len*.055],
    rotation:[0,yaw+Math.PI,0],size:[.9,1.24,.103],name:'seungbong-observation-board'});
  return placements;
}

function circles(p:XZ,r:number):XZ[]{
  return [p,...Array.from({length:12},(_,i)=>({x:p.x+r*Math.cos(i*Math.PI/6),z:p.z+r*Math.sin(i*Math.PI/6)}))];
}
function fitGround(ground:Ground,p:XZ,r:number,min:number,maxSpread:number):number|null{
  const v=circles(p,r).map(q=>ground(q.x,q.z));
  return v.every(h=>Number.isFinite(h)&&h>=min)&&Math.max(...v)-Math.min(...v)<=maxSpread?v[0]:null;
}
function scenery(layout:SeungbongLayout,ground:Ground,origin:XZ,id:'SB25'|'SB26'|'SB27'|'SB28',radius:number,index:number):Placement|null{
  const tree=id==='SB25'||id==='SB26';
  for(const d of tree?[7.2,8.6,10,12]:[3.3,4.2,5.3,6.5,8]){
    for(let i=0;i<16;i++){
      const a=(i+index*5)*Math.PI/8,p={x:origin.x+d*Math.cos(a),z:origin.z+d*Math.sin(a)};
      if(circles(p,radius).some(q=>clearSeungbongWalk(layout,q.x,q.z)))continue;
      const y=fitGround(ground,p,tree?.55:radius,layout.dryFloor,tree?.65:.18);
      if(y===null)continue;
      const size:XYZ=id==='SB25'?[4.5,4.8,3.8]:id==='SB26'?[2.7,3,2.3]:id==='SB27'?[.32,.25,.31]:[.35,.4,.35];
      return {id,position:[p.x,y-.015,p.z],size,rotation:[0,a,0],name:`seungbong-${id}-${index}`};
    }
  }
  return null;
}

/** The shore objects follow the local terrain near the high-water wrack line.
 * They are purely scenery (no deck, collision, walkable support or tide state). */
function shoreDetails(layout:SeungbongLayout,ground:Ground):Placement[]{
  const beach=layout.zones.beach;if(!beach)return [];
  const dx=beach.seaDirection.x,dz=beach.seaDirection.z;
  const along=(d:number,s:number)=>({x:beach.x+dx*d-dz*s,z:beach.z+dz*d+dx*s});
  const places:Placement[]=[];
  for(const [id,side,dmin,level,radius,size] of [
    ['SB33',-2.3,4,layout.dryFloor+.7,.32,[.48,.07,.48]],
    ['SB34',1.9,6,layout.dryFloor-.08,.52,[.72,.027,.55]]
  ] as const){
    let best:{p:XZ;h:number;score:number}|null=null;
    for(let d=dmin;d<=18;d+=.25)for(const s of [side,side-1,side+1]){
      const p=along(d,s),h=fitGround(ground,p,radius,layout.dryFloor-1.4,.7);
      if(h===null||distance(beach,p)<3.5)continue;
      const score=Math.abs(h-level)+.035*d;
      if(!best||score<best.score)best={p,h,score};
    }
    if(!best)continue;
    const {p,h}=best,step=.25;
    const gx=(ground(p.x+step,p.z)-ground(p.x-step,p.z))/(2*step);
    const gz=(ground(p.x,p.z+step)-ground(p.x,p.z-step))/(2*step);
    // local X parallel to shoreline; local Z heads towards sea. Ground's
    // sampled local tangent limits height variation over the small details.
    const forward=new THREE.Vector3(dx,gx*dx+gz*dz,dz).normalize();
    const right=new THREE.Vector3(dz,gx*dz-gz*dx,-dx);
    const {angles}=rotation(right,forward);
    places.push({id,position:[p.x,h+.012,p.z],rotation:angles,size:[...size],anchor:'native',name:`seungbong-shore-${id}`});
  }
  return places;
}

const FOAM_RANGE=44;
const FOAM_ELEVATION=.018;
/** A separate, horizontal visual parent tracks the actual water plane.
 * Sample only the surveyed P-facing shore; never chase a distant or invalid
 * crossing. There is no world/physics or support-surface mutation. */
function registerShoreFoam(layer:ProductionLayer,scene:THREE.Group,layout:SeungbongLayout,ground:Ground):(water:number|undefined,cameraY:number)=>void{
  const beach=layout.zones.beach;
  if(!beach)return ()=>{};
  const dx=beach.seaDirection.x,dz=beach.seaDirection.z;
  if(!Number.isFinite(dx+dz)||Math.hypot(dx,dz)<.9)return ()=>{};
  const transects=[-.8,-1.8,.2].map(side=>Array.from({length:161},(_,i)=>{
    const distance=3.5+i*.25,x=beach.x+dx*distance-dz*side,z=beach.z+dz*distance+dx*side;
    return {x,z,h:ground(x,z)};
  }));
  const mover=new THREE.Group();
  mover.name='seungbong-foam-waterline';mover.visible=false;scene.add(mover);
  layer.addBatch(mover,'beach-foam-production',[{id:'SB35',position:[0,0,0],size:[1.4,.015,.23],anchor:'native',name:'seungbong-shore-SB35'}],{range:52});
  let previous:number|undefined=undefined,hasPosition=false;
  return (water,cameraY)=>{
    if(water===undefined||!Number.isFinite(water)||!Number.isFinite(cameraY)||cameraY<=water){
      previous=undefined;hasPosition=false;mover.visible=false;return;
    }
    if(water===previous){mover.visible=hasPosition;return;}
    previous=water;hasPosition=false;mover.visible=false;
    for(const samples of transects)for(let j=1;j<samples.length;j++){
      const a=samples[j-1],b=samples[j];
      if(!Number.isFinite(a.h+b.h)||a.h<water||b.h>=water||a.h-b.h<.00001)continue;
      const t=(a.h-water)/(a.h-b.h),x=THREE.MathUtils.lerp(a.x,b.x,t),z=THREE.MathUtils.lerp(a.z,b.z,t),step=.25;
      const gx=ground(x+step,z)-ground(x-step,z),gz=ground(x,z+step)-ground(x,z-step),len=Math.hypot(gx,gz);
      const downhill=Number.isFinite(len)&&len>.001?{x:-gx/len,z:-gz/len}:{x:dx,z:dz};
      if(downhill.x*dx+downhill.z*dz<.35)continue;
      // Shift the narrow strip entirely onto the shallow wet side. The
      // perpendicular length follows the local contour instead of tilting
      // the model through the water plane.
      for(const inset of [.13,.23,.33,.43]){
        const px=x+downhill.x*inset,pz=z+downhill.z*inset;
        if(distance(beach,{x:px,z:pz})>FOAM_RANGE)continue;
        const bed=ground(px,pz);
        if(!Number.isFinite(bed)||bed<water-.3||bed>water)continue;
        let safe=true;
        for(const side of [-.7,0,.7])for(const front of [-.115,0,.115]){
          const h=ground(px+downhill.z*side+downhill.x*front,pz-downhill.x*side+downhill.z*front);
          if(!Number.isFinite(h)||h>water+.006||h<water-.4)safe=false;
        }
        if(!safe)continue;
        mover.position.set(px,water+FOAM_ELEVATION,pz);mover.rotation.set(0,Math.atan2(downhill.x,downhill.z),0);
        mover.visible=true;hasPosition=true;return;
      }
    }
  };
}

/** Rest accessories near the actual residential zones, not on the seat
 * approach or the verified two-way walk lanes. Their pads are scenery. */
export function petRestPlacements(layout:SeungbongLayout,ground:Ground):Placement[]{
  const anchors=makeSeungbongActorAnchors(layout,ground);
  const placements:Placement[]=[];
  for(const [id,animal,zone] of [['SB47','gureum','shelter'],['SB48','morae','workshop']] as const){
    const q=layout.zones[zone],a=anchors[animal]?.[zone];if(!q)continue;
    const candidate:XZ[]=[];
    const center=a??q;
    for(const d of [.8,1.1,1.45,1.75])for(let i=0;i<20;i++)
      candidate.push({x:center.x+d*Math.cos(i*Math.PI/10),z:center.z+d*Math.sin(i*Math.PI/10)});
    for(const p of candidate){
      const r=id==='SB47'?.34:.37;
      if(circles(p,r).some(v=>!isSeungbongActorPoint(layout,v.x,v.z)))continue;
      if(Object.values(layout.seatAccess??{}).some(access=>access&&access.path.slice(1).some((v,i)=>distLine(p,access.path[i],v)<r+.4)))continue;
      if(Object.values(anchors).some(poses=>Object.values(poses).some(v=>distance(p,v)<.75)))continue;
      const h=fitGround(ground,p,r,layout.dryFloor,.12);if(h===null)continue;
      placements.push({id,position:[p.x,h-.008,p.z],name:`seungbong-${animal}-rest`});break;
    }
  }
  return placements;
}

export function registerTrailProduction(layer:ProductionLayer,scene:THREE.Group,layout:SeungbongLayout,ground:Ground):(water:number|undefined,cameraY:number)=>void{
  const forest=layout.zones.forest;
  if(forest){
    const plants=(['SB25','SB26','SB27','SB28'] as const).map((id,i)=>scenery(layout,ground,forest,id,[2.4,1.5,.3,.35][i],i)).filter((p):p is Placement=>!!p);
    if(plants.length)layer.addBatch(scene,'forest-production',plants,{range:60});
  }
  for(const stop of (layout.longTrail?.stops??[]).slice(0,3)){
    const plants=(['SB26','SB28'] as const).map((id,i)=>scenery(layout,ground,stop,id,[1.5,.35][i],i+4)).filter((p):p is Placement=>!!p);
    if(plants.length)layer.addBatch(scene,`trail-scenery-${stop.distance}`,plants,{range:60});
  }
  for(const d of layout.longTrail?.decks??[]){
    const flat=fitProductionDeck(d,'SB29'),ramp=fitProductionDeck(d,'SB30');
    if(flat)layer.addBatch(scene,d.id+'-production-deck-flat',[flat.placement],{range:42});
    if(ramp)layer.addBatch(scene,d.id+'-production-deck-ramp',[ramp.placement],{range:42});
    const rail=flat??ramp;
    if(rail)layer.addBatch(scene,d.id+'-production-rails',railDetails(d,rail.start,rail.end),{range:50});
    const end=endDetails(d);
    if(end.length)layer.addBatch(scene,d.id+'-production-end',end,{range:55});
  }
  const shore=shoreDetails(layout,ground);
  if(shore.length)layer.addBatch(scene,'beach-production',shore,{range:52});
  for(const p of petRestPlacements(layout,ground))layer.addBatch(scene,p.name!,[p],{range:36});
  return registerShoreFoam(layer,scene,layout,ground);
}
