import type { FaceKey, Sticker, Stroke } from './memory';
import { SOIJAK_DRAW_T } from '../ui/texts';


export const W = 960, H = 720, Q = 4095;
export const STROKE_LIMIT = 64, POINT_LIMIT = 4096, STROKE_POINTS = 128;
export const LIMIT_MESSAGE = SOIJAK_DRAW_T.lIMIT_MESSAGE;
export const INKS: Record<Stroke['color'], string> = {
  ink: '#303c41', sea: '#245773', pine: '#326653', brick: '#ae5146', ochre: '#9b6e27', violet: '#73558f',
};
export type Point = Stroke['points'][number];
const clip = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const toLogical = ([x, y]: Point): Point => [x / Q * W, y / Q * H];
export const quantize = (x: number, y: number): Point => [Math.round(clip(x / W, 0, 1) * Q), Math.round(clip(y / H, 0, 1) * Q)];
export function pointerPoint(clientX: number, clientY: number, rect: {left:number;top:number;width:number;height:number}): Point {
  return quantize((clientX - rect.left) / Math.max(rect.width, 1) * W, (clientY - rect.top) / Math.max(rect.height, 1) * H);
}
export function pointDistance(a: Point, b: Point): number {
  const [x,y] = toLogical(a), [u,v] = toLogical(b);
  return Math.hypot(x-u,y-v);
}
function segmentDistance(p: Point, a: Point, b: Point): number {
  const [x,y] = toLogical(p), [u,v] = toLogical(a), [s,t] = toLogical(b);
  const dx=s-u, dy=t-v, d=dx*dx+dy*dy;
  const r=d ? clip(((x-u)*dx+(y-v)*dy)/d,0,1) : 0;
  return Math.hypot(x-u-r*dx,y-v-r*dy);
}
/** Ramer–Douglas–Peucker in original 960×720 paper pixels. */
export function simplifyStroke(points: Point[], tolerance = 1): Point[] {
  if (points.length < 3) return [...points];
  const a=points[0], b=points[points.length-1];
  let max=0, index=0;
  for (let i=1; i<points.length-1; i++) {
    const distance=segmentDistance(points[i],a,b);
    if(distance>max) {max=distance;index=i;}
  }
  if (max <= tolerance) return [a,b];
  const left=simplifyStroke(points.slice(0,index+1),tolerance);
  return [...left.slice(0,-1),...simplifyStroke(points.slice(index),tolerance)];
}
export function strokePointCount(strokes: readonly Stroke[]): number { return strokes.reduce((n,s)=>n+s.points.length,0); }
export function appendPoint(points: Point[], p: Point, max = STROKE_POINTS): boolean {
  if (points.length >= max) return false;
  if (!points.length || pointDistance(points[points.length-1],p)>=2) points.push(p);
  return true;
}
export function nearestStroke(strokes: readonly Stroke[], point: Point, tolerance=18): number {
  let best=tolerance, result=-1;
  strokes.forEach((s,i)=>{
    let d=s.points.length===1 ? pointDistance(point,s.points[0]):Infinity;
    for(let j=1;j<s.points.length;j++) d=Math.min(d,segmentDistance(point,s.points[j-1],s.points[j]));
    d=Math.max(0,d-s.width/2);
    if(d<=best) {best=d;result=i;}
  });
  return result;
}
export const STICKER_SIZE=96;
export function clampSticker(sticker: Sticker, face: FaceKey): Sticker {
  const a=sticker.rotation*Math.PI/180, size=STICKER_SIZE*sticker.scale/2;
  const r=size*(Math.abs(Math.cos(a))+Math.abs(Math.sin(a)));
  const minX=(face==='A'?36:48)+r, maxX=W-(face==='A'?48:36)-r;
  const [x,y]=toLogical([sticker.x,sticker.y]);
  // Ceil/floor quantized bounds ensure rounding cannot cross the safe inset.
  return {...sticker,x:clip(Math.round(x/W*Q),Math.ceil(minX/W*Q),Math.floor(maxX/W*Q)),
    y:clip(Math.round(y/H*Q),Math.ceil((36+r)/H*Q),Math.floor((H-36-r)/H*Q))};
}
export function moveSticker(sticker: Sticker, face: FaceKey, dx:number,dy:number): Sticker {
  const [x,y]=toLogical([sticker.x,sticker.y]); const [qx,qy]=quantize(x+dx,y+dy);
  return clampSticker({...sticker,x:qx,y:qy},face);
}
export function paintStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, highlighted=false): void {
  if (!stroke.points.length) return;
  ctx.save(); ctx.strokeStyle=highlighted?'#b54131':INKS[stroke.color]; ctx.fillStyle=ctx.strokeStyle;
  ctx.lineWidth=stroke.width+(highlighted?9:0); ctx.lineCap='round'; ctx.lineJoin='round';
  const [x,y]=toLogical(stroke.points[0]); ctx.beginPath();
  if(stroke.points.length===1) {ctx.arc(x,y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();}
  else {ctx.moveTo(x,y);for(const p of stroke.points.slice(1)) ctx.lineTo(...toLogical(p));ctx.stroke();}
  ctx.restore();
}
/** A complete immutable state per command; bounded to 30 undo operations. */
export class History<T> {
  private past:T[]=[]; private future:T[]=[];
  get canUndo():boolean{return this.past.length>0;}
  get canRedo():boolean{return this.future.length>0;}
  record(previous:T):void { this.past.push(structuredClone(previous)); if(this.past.length>30)this.past.shift(); this.future=[]; }
  undo(current:T):T|undefined {const v=this.past.pop(); if(v!==undefined)this.future.push(structuredClone(current));return v;}
  redo(current:T):T|undefined {const v=this.future.pop(); if(v!==undefined)this.past.push(structuredClone(current));return v;}
  clear():void {this.past=[];this.future=[];}
}
