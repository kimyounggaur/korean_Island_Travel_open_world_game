import { describe,it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeU16,Heightfield,type HeightfieldMeta } from '../world/heightfield';
import { surfaceHeight } from '../render/coastal-grid';
import { PROTOTYPE_MODEL,level } from '../tide';
import { projectSoya, sampleSoyaShoreline, soyaFixedFrame, soyaObservationFrame, soyaTargetPixel, soyaZoomFov } from './observe';

const meta = JSON.parse(readFileSync('public/terrain/deokjeok.json','utf-8')) as HeightfieldMeta;
const bytes=readFileSync('public/terrain/deokjeok.u16');
const u16=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
const hf=new Heightfield(meta,decodeU16(u16,meta.hmin,meta.hmax));
const h=(x:number,z:number)=>hf.heightAt(x,z);
const surface=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
const frame=soyaFixedFrame(surface);

describe('Soya fixed camera',()=>{
  it('projects the actual F/B terrain with the fixed 960×720 framing',()=>{
    const f={x:590,y:surface(590,86)+.05,z:86}, b={x:580,y:surface(580,90)+.05,z:90};
    const p=projectSoya(frame,f)!,q=projectSoya(frame,b)!;
    expect(Math.abs(p.x-572)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.y-412)).toBeLessThanOrEqual(2);
    expect(Math.abs(q.x-379)).toBeLessThanOrEqual(2);
    expect(Math.abs(q.y-386)).toBeLessThanOrEqual(2);
    expect(soyaTargetPixel(frame,b,surface,4.03)).toBeNull();
    expect(soyaTargetPixel(frame,f,surface,4.03)).not.toBeNull();
    expect(soyaTargetPixel(frame,b,surface,2.077)).not.toBeNull();
    expect(soyaTargetPixel(frame,f,surface,0,()=>true)).toBeNull();
  });
  it('clamps zoom and viewing direction and keeps the original fixed frame',()=>{
    const zoom=soyaObservationFrame(frame,4,90,-90);
    expect(zoom.fov).toBeCloseTo(9.84,1);
    expect(soyaZoomFov(2)).toBeCloseTo(19.54,1);
    expect(zoom.yaw-frame.yaw).toBeCloseTo(28*Math.PI/180);
    expect(zoom.pitch-frame.pitch).toBeCloseTo(-18*Math.PI/180);
    expect(frame.fov).toBe(38);
  });
  it('samples 33 columns from the real terrain and preserves obscured portions',()=>{
    const a=sampleSoyaShoreline(frame,surface,level(PROTOTYPE_MODEL,2.13));
    const b=sampleSoyaShoreline(frame,surface,level(PROTOTYPE_MODEL,11.13));
    const c=sampleSoyaShoreline(frame,surface,level(PROTOTYPE_MODEL,6.13));
    expect(a.waterlineY).toHaveLength(33);
    expect(b.waterlineY).toHaveLength(33);
    expect(c.waterlineY).toHaveLength(33);
    expect(a.waterlineY[16]).toBeCloseTo(307,-1);
    expect(b.waterlineY[16]).toBeCloseTo(401,-1);
    const common=a.waterlineY.flatMap((y,i)=>y!==null&&b.waterlineY[i]!==null?[Math.abs(y-b.waterlineY[i]!)]:[]).sort((x,y)=>x-y);
    expect(common.length).toBeGreaterThanOrEqual(8);
    expect(common[Math.floor(common.length/2)]).toBeGreaterThan(24);
    expect(c.waterlineY.filter(y=>y===null).length).toBeGreaterThan(0);
    const hidden=sampleSoyaShoreline(frame,surface,2,()=>true);
    expect(hidden.waterlineY.every(y=>y===null)).toBe(true);
  });
});
