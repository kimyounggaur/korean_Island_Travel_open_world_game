/** Stable public geometry entry points for the controller. The actual intersections are in observe.ts. */
import { soyaFixedFrame, soyaTargetPixel, sampleSoyaShoreline, type SoyaHeightFn, type SoyaPoint3 } from './observe';
export function projectPoint(point:SoyaPoint3, ground:SoyaHeightFn):[number,number]|null {
  return soyaTargetPixel(soyaFixedFrame(ground), point, ground, -1e6);
}
export function sampleWaterline(ground:SoyaHeightFn,tide:number):(number|null)[] {
  return sampleSoyaShoreline(soyaFixedFrame(ground),ground,tide).waterlineY;
}
export function tidePhase(rate:number,curvature:number,prior:'low'|'high'|'rising'|'falling'='high'):'low'|'high'|'rising'|'falling'{
  if(rate>.12)return 'rising';if(rate<-.12)return 'falling';if(Math.abs(curvature)<=1e-6)return prior;return curvature<0?'high':'low';
}
