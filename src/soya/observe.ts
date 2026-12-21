/** SY-6 / SY-8: measurement in the fixed 4:3 scene, not a screenshot or world-time control. */
export const SOYA_FRAME = Object.freeze({
  site: 'soya-west-deck', frameRev: 1, terrainRev: 'dj-test-1',
  x: 601, z: 86, eye: 1.60, yaw: -Math.PI / 2 + .09, pitch: -11 * Math.PI / 180,
  fov: 38, width: 960, height: 720, columns: 33,
});
export type SoyaHeightFn = (x: number, z: number) => number;
export interface SoyaPoint3 { x: number; y: number; z: number }
export interface SoyaFrame extends SoyaPoint3 {
  yaw: number;
  pitch: number;
  fov: number;
}
export interface ProjectedPoint { x: number; y: number; depth: number }
export function soyaFixedFrame(surface: SoyaHeightFn): SoyaFrame {
  const { x,z,eye,yaw,pitch,fov } = SOYA_FRAME;
  return { x, y: surface(x,z) + eye, z, yaw, pitch, fov };
}
export function soyaZoomFov(zoom: 1|2|4): number {
  return 2 * Math.atan(Math.tan(SOYA_FRAME.fov * Math.PI / 360) / zoom) * 180 / Math.PI;
}
export function soyaObservationFrame(base: SoyaFrame, zoom:1|2|4, horizontalDeg:number, verticalDeg:number): SoyaFrame {
  const clamp = (n:number,a:number,b:number) => Math.min(b,Math.max(a,Number.isFinite(n)?n:0));
  return { ...base, fov: soyaZoomFov(zoom),
    yaw: base.yaw + clamp(horizontalDeg,-28,28)*Math.PI/180,
    pitch: base.pitch + clamp(verticalDeg,-18,12)*Math.PI/180 };
}
const focal = (f:SoyaFrame) => SOYA_FRAME.height / (2 * Math.tan(f.fov * Math.PI / 360));
const basis = (f:SoyaFrame) => ({ fx:Math.sin(f.yaw), fz:Math.cos(f.yaw), rx:-Math.cos(f.yaw), rz:Math.sin(f.yaw), c:Math.cos(f.pitch), s:Math.sin(f.pitch) });
export function projectSoya(frame: SoyaFrame, point:SoyaPoint3): ProjectedPoint | null {
  const b = basis(frame);
  const dx=point.x-frame.x, dy=point.y-frame.y,dz=point.z-frame.z;
  const ahead=dx*b.fx+dz*b.fz, right=dx*b.rx+dz*b.rz, up=-ahead*b.s+dy*b.c, depth=ahead*b.c+dy*b.s;
  if (!Number.isFinite(depth) || depth<=0) return null;
  const q=focal(frame);
  const x=SOYA_FRAME.width/2+right*q/depth, y=SOYA_FRAME.height/2-up*q/depth;
  if (!Number.isFinite(x)||!Number.isFinite(y)) return null;
  return {x,y,depth};
}
const inFrame = (p: ProjectedPoint) => p.x>=0 && p.x<=SOYA_FRAME.width && p.y>=0 && p.y<SOYA_FRAME.height;
/** Ray occlusion on the visible terrain. The optional predicate detects authored fixed objects, e.g. railings.
 * Excluding moving leaves/waves preserves repeatability of the saved drawing. */
export function visibleSoya(frame: SoyaFrame, point:SoyaPoint3, surface:SoyaHeightFn,
  blocked?: (from:SoyaPoint3,to:SoyaPoint3)=>boolean): boolean {
  const p=projectSoya(frame,point);
  if (!p||!inFrame(p)||blocked?.(frame,point)) return false;
  const dx=point.x-frame.x,dz=point.z-frame.z,dy=point.y-frame.y;
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.025));
  // The candidate endpoint itself is permitted to lie on the ground. A
  // non-finite surface is unknown and cannot be represented as visible.
  for(let i=1;i<n;i++) {
    const k=i/n, ground=surface(frame.x+dx*k,frame.z+dz*k);
    if(!Number.isFinite(ground)||ground>frame.y+dy*k+1e-5) return false;
  }
  return true;
}
export function soyaTargetPixel(frame:SoyaFrame, point:SoyaPoint3, surface:SoyaHeightFn, water:number,
  blocked?:(from:SoyaPoint3,to:SoyaPoint3)=>boolean): [number,number]|null {
  if (!Number.isFinite(water)||point.y<=water||!visibleSoya(frame,point,surface,blocked)) return null;
  const p=projectSoya(frame,point)!;
  return [Math.max(0,Math.min(SOYA_FRAME.width-1,Math.round(p.x))),Math.max(0,Math.min(SOYA_FRAME.height-1,Math.round(p.y)))];
}

export interface ShorelineResult { waterlineY:(number|null)[]; depthM:(number|null)[] }
export function sampleSoyaShoreline(frame:SoyaFrame, surface:SoyaHeightFn, water:number,
  blocked?:(from:SoyaPoint3,to:SoyaPoint3)=>boolean): ShorelineResult {
  const waterlineY:(number|null)[]=Array(SOYA_FRAME.columns).fill(null);
  const depthM:(number|null)[]=Array(SOYA_FRAME.columns).fill(null);
  if(!Number.isFinite(water)) return {waterlineY,depthM};
  const b=basis(frame), q=focal(frame), dy=water-frame.y;
  for(let column=0;column<SOYA_FRAME.columns;column++) {
    const pixel=column*SOYA_FRAME.width/(SOYA_FRAME.columns-1), slope=(pixel-SOYA_FRAME.width/2)/q;
    // Every point at y=water within one projected pixel column lies along a
    // horizontal line: lateral=slope*(ahead*cos(pitch)+dy*sin(pitch)).
    const point=(ahead:number):SoyaPoint3=>{
      const side=slope*(ahead*b.c+dy*b.s);
      return {x:frame.x+b.fx*ahead+b.rx*side,y:water,z:frame.z+b.fz*ahead+b.rz*side};
    };
    const heightDiff=(h:number) => { const p=point(h); return surface(p.x,p.z)-water; };
    let prevH=.5, prev=heightDiff(prevH);
    for(let ahead=.75;ahead<=160;ahead+=.25) {
      const next=heightDiff(ahead);
      if(Number.isFinite(prev)&&Number.isFinite(next)&&((prev>0)!==(next>0))) {
        let lo=prevH, hi=ahead, loAbove=prev>0;
        while(hi-lo>.0125) {
          const mid=(hi+lo)/2, d=heightDiff(mid);
          if(!Number.isFinite(d)) {lo=hi;break;}
          if((d>0)===loAbove) lo=mid; else hi=mid;
        }
        const distance=(hi+lo)/2;
        const p=point(distance);
        const target=projectSoya(frame,p);
        // Lift the point a tiny epsilon for the line-of-sight test; bisection
        // rounding may land on either side of the visible terrain endpoint.
        if(target && target.y>=0 && target.y<SOYA_FRAME.height &&
          visibleSoya(frame,{...p,y:p.y+.015},surface,blocked)) {
          waterlineY[column]=Math.min(SOYA_FRAME.height-1,Math.round(target.y));
          depthM[column]=distance;
          break;
        }
      }
      prev=next; prevH=ahead;
    }
  }
  return {waterlineY,depthM};
}
