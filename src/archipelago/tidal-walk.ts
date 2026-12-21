/** A verified candidate is required to enter the Soya tidal walk.
 * This module deliberately contains no invented trail coordinates.
 * Classification is separate from permission and checks the entire return window. */
import {level,type TideModel} from '../tide/model';

export interface TidalWalkCell {
  /** Distance from the preceding sample along the verified route. */
  stepM:number;
  /** Lowest rendered *and* navigation-support surface in this cross section. */
  minY:number;
}
export interface TidalWalkReview {
  placesVerified:boolean;routeVerified:boolean;returnVerified:boolean;bothDirections:boolean;
  reviewed:boolean;cells:readonly TidalWalkCell[];
}
export type TidalWalkSurface = 'submerged'|'partial'|'connected'|'unknown';
export function tidalWalkSurface(review:TidalWalkReview|undefined,water:number):TidalWalkSurface{
  if(!review||!Number.isFinite(water)||!review.cells.length||review.cells.some(c=>!Number.isFinite(c.minY)))return 'unknown';
  const exposed=review.cells.filter(c=>c.minY>water).length;
  return exposed===0?'submerged':exposed===review.cells.length?'connected':'partial';
}
export interface TidalWalkWindow {
  /** Every test uses real seconds for walking speed and compressed game hours for tides. */
  safe:boolean;reason:'unreviewed'|'geometry'|'time'|'flooding'|'ready';
  roundtripSeconds:number|null;
  firstFloodHours:number|null;
}
/** Uses a strict derivative bound between tide samples to avoid overlooking a rise between samples. */
export function tidalWalkWindow(review:TidalWalkReview|undefined,model:TideModel|undefined,now:number,comp:number):TidalWalkWindow{
  const fail=(reason:TidalWalkWindow['reason'],roundtripSeconds:number|null=null,firstFloodHours:number|null=null):TidalWalkWindow=>({safe:false,reason,roundtripSeconds,firstFloodHours});
  if(!review?.reviewed||!review.placesVerified||!review.routeVerified||!review.returnVerified||!review.bothDirections)
    return fail('unreviewed');
  const cells=review.cells;
  if(cells.length<2||cells[0].stepM!==0||cells.some((c,i)=>!Number.isFinite(c.minY)||!Number.isFinite(c.stepM)||
    (i>0&&(c.stepM<=0||c.stepM>.5))))return fail('geometry');
  const length=cells.reduce((l,c)=>l+c.stepM,0);
  const roundtripSeconds=2*length/1.3+60;
  if(!model||!Number.isFinite(now)||!Number.isFinite(comp)||comp<=0||!Number.isFinite(model.z0)||
    !model.terms.length||model.terms.some(t=>![t.amp,t.phase,t.speed].every(Number.isFinite)))return fail('time',roundtripSeconds);
  const gameHours=roundtripSeconds*comp/3600;
  if(!Number.isFinite(gameHours)||gameHours>36)return fail('time',roundtripSeconds);
  const ground=cells.reduce((y,c)=>Math.min(y,c.minY),Infinity);
  const bound=model.terms.reduce((r,t)=>r+Math.abs(t.amp*t.speed*Math.PI/180),0);
  if(!Number.isFinite(bound))return fail('time',roundtripSeconds);
  const steps=Math.max(1,Math.ceil(gameHours*60));
  const step=gameHours/steps;
  // Keep at least .12 m dry all across the verified route before permitting initial entry.
  const ceiling=ground-.12;
  let prev=level(model,now);
  if(!Number.isFinite(prev))return fail('time',roundtripSeconds);
  if(prev>ceiling)return fail('flooding',roundtripSeconds,0);
  for(let i=1;i<=steps;i++){
    const next=level(model,now+i*step);
    if(!Number.isFinite(next))return fail('time',roundtripSeconds);
    if(Math.max(prev,next)+bound*step/2>ceiling)
      return fail('flooding',roundtripSeconds,(i-1)*step);
    prev=next;
  }
  return {safe:true,reason:'ready',roundtripSeconds,firstFloodHours:null};
}
