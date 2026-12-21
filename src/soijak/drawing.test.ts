import { describe, expect, it } from 'vitest';
import { appendPoint, clampSticker, History, nearestStroke, pointerPoint, quantize, simplifyStroke, strokePointCount, toLogical, moveSticker, STICKER_SIZE, type Point } from './drawing';
import type { Stroke, Sticker } from './memory';
describe('postcard paper coordinates and drawing',()=>{
  it('quantizes the same positions across CSS sizes, clamps outside paper',()=>{
    expect(pointerPoint(270,200,{left:30,top:20,width:480,height:360})).toEqual([2048,2048]);
    expect(pointerPoint(590,460,{left:110,top:100,width:960,height:720})).toEqual([2048,2048]);
    expect(pointerPoint(-200,900,{left:30,top:20,width:480,height:360})).toEqual([0,4095]);
  });
  it('adds logical points separated by 2px, caps and simplifies a straight stroke',()=>{
    const points:Point[]=[];
    expect(appendPoint(points,quantize(10,10),3)).toBe(true);
    appendPoint(points,quantize(11,10),3);
    expect(points).toHaveLength(1);
    appendPoint(points,quantize(30,10),3);
    appendPoint(points,quantize(60,10),3);
    expect(appendPoint(points,quantize(100,10),3)).toBe(false);
    expect(simplifyStroke(points)).toEqual([points[0],points[2]]);
    expect(strokePointCount([{color:'ink',width:3,points}])).toBe(3);
  });
  it('retains corners and picks nearest line segment or single point, not just sampled vertices',()=>{
    const points=[quantize(0,0),quantize(120,70),quantize(240,0)];
    expect(simplifyStroke(points)).toEqual(points);
    const strokes:Stroke[]=[{color:'ink',width:7,points:[quantize(0,30),quantize(200,30)]},{color:'sea',width:3,points:[quantize(100,100)]}];
    expect(nearestStroke(strokes,quantize(100,31))).toBe(0);
    expect(nearestStroke(strokes,quantize(100,105))).toBe(1);
    expect(nearestStroke(strokes,quantize(400,400))).toBe(-1);
  });
  it('clamps the corners of a rotated sticker to the inner and outer margins',()=>{
    const original:Sticker={type:'boat',x:4095,y:0,rotation:15,scale:1.25};
    const a=clampSticker(original,'A'), [x,y]=toLogical([a.x,a.y]);
    const r=STICKER_SIZE*.5*a.scale*(Math.cos(Math.PI/12)+Math.sin(Math.PI/12));
    expect(x+r).toBeLessThanOrEqual(960-48);expect(y-r).toBeGreaterThanOrEqual(36);
    const b=clampSticker({...original,x:0,y:4095},'B'),[u,v]=toLogical([b.x,b.y]);
    expect(u-r).toBeGreaterThanOrEqual(48);expect(v+r).toBeLessThanOrEqual(720-36);
    expect(moveSticker(a,'A',8,-8)).toEqual(a);
  });
  it('keeps history bounded to 30 and clears redo on newly recorded change',()=>{
    const h=new History<{n:number}>();
    for(let n=0;n<33;n++)h.record({n});
    let t={n:33};for(let i=0;i<30;i++)t=h.undo(t)!;
    expect(t).toEqual({n:3});expect(h.canUndo).toBe(false);expect(h.redo(t)).toEqual({n:4});
    h.record({n:4});expect(h.canRedo).toBe(false);
  });
});
