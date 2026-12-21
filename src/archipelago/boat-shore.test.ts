import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {PerspectiveCamera, Vector3} from 'three';
import {projectSoya} from '../soya/observe';
import {Heightfield,decodeU16,type HeightfieldMeta} from '../world/heightfield';
import {surfaceHeight} from '../render/coastal-grid';
import type {MungapWorksiteInput} from '../mungap/layout';
import {BoatShoreGate,boatShoreView,captureBoatShore,compareBoatShore,comparableLandShore,waterlineMotif,type ComparableShore} from './boat-shore';
import {examplePage} from '../soya/book';

const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/deokjeok.u16');
const terrain=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const surface=(x:number,z:number)=>surfaceHeight((x,z)=>terrain.heightAt(x,z),terrain.size,terrain.size/(terrain.n-1),x,z);
const input=(water:number)=>({surface,water,gameMinute:480,phase:'low' as const,terrainRev:'dj-test-1',modelRef:'prototype-m2-s2-v1'});
function stop(overrides:Partial<MungapWorksiteInput>={}):MungapWorksiteInput{return {
  active:true,x:460,z:180,speed:.1,normalBoat:true,leverNeutral:true,directionActive:false,minHullDepth:.95,
  grounded:false,pushing:false,transforming:false,timeSkipping:false,warning:false,panelOpen:false,berthing:false,...overrides};}
const line=(y:number|null)=>Array<number|null>(33).fill(y);
const base=(props:Partial<ComparableShore>={}):ComparableShore=>({id:'a',site:'soya-west-boat',frameRev:1,terrainRev:'test1',modelRef:'model1',gameMinute:300,waterMm:1000,waterlineY:line(300),...props});
describe('Soya boat shore / Q41–43',()=>{
  it('uses exactly the existing boat safety bounds and Y hysteresis',()=>{
    const g=new BoatShoreGate();
    expect(g.update(stop({x:495}),.2).visible).toBe(true);
    expect(g.update(stop({x:500}),.2).visible).toBe(true);
    expect(g.update(stop({x:505.001}),.2).visible).toBe(false);
    for(let i=0;i<15;i++)expect(g.update(stop({x:470}),.05).ready).toBe(false);
    expect(g.update(stop({x:470}),.05).ready).toBe(true);
    expect(g.update(stop({x:470.001}),.05).ready).toBe(false);
    for(const override of [{speed:.100001},{normalBoat:false},{minHullDepth:.949},{leverNeutral:false},
      {directionActive:true},{grounded:true},{warning:true},{timeSkipping:true},{transforming:true},
      {pushing:true},{berthing:true},{panelOpen:true},{active:false}]){
      for(let i=0;i<4;i++)g.update(stop(),.2);
      expect(g.update(stop(override),.05).ready).toBe(false);
      expect(g.update(stop(),.05).ready).toBe(false);
    }
    for(let i=0;i<4;i++)g.update(stop(),.2);
    expect(g.update(stop(),.26).ready).toBe(false);
  });
  it('reproduces the fixed 960×720, 33-column measurements at all three reference water levels',()=>{
    const records=[-4.03,0,4.03].map((w,i)=>({...captureBoatShore(input(w))!,id:String(i)}));
    for(const r of records){expect(r.waterlineY).toHaveLength(33);expect(r.waterlineY.filter(x=>x!==null)).toHaveLength(31);expect(r.site).toBe('soya-west-boat');}
    expect(records.map(r=>r.waterlineY[16])).toEqual([399,281,212]);
    expect(compareBoatShore(records[0],records[2])).toMatchObject({mode:'overlay',commonColumns:31,medianPx:187,deltaMm:8060,recommend:true,sectionFirst:false});
    const hidden=captureBoatShore({...input(0),blocked:()=>true})!;
    expect(hidden.waterlineY.every(x=>x===null)).toBe(true);
    expect(waterlineMotif(hidden.waterlineY)).toHaveLength(0);
  });
  it('keeps the original result independent of 1/2/4 zoom and view pan',()=>{
    const a=captureBoatShore(input(0));
    expect(boatShoreView(1).fov).toBe(38);
    expect(boatShoreView(2).fov).toBeCloseTo(19.54,1);
    expect(boatShoreView(4,28,-18).fov).toBeCloseTo(9.84,1);
    expect(captureBoatShore(input(0))).toEqual(a);
  });
  it('aligns fixed measurement and real camera pixels across aperture sizes and zoom',()=>{
    // Actual CSS-pixel apertures in a desktop viewport, phone landscape and
    // phone portrait. The view-offset sign must match the overlay projection.
    const point={x:550,y:-1,z:184};
    for(const [vw,vh,left,top,width,height] of [[1280,720,218,120,512,384],[844,390,75,66,224,168],[390,844,15,180,360,270]]){
      for(const zoom of [1,2,4] as const){
        const pose=boatShoreView(zoom),p=projectSoya(pose,point)!;
        const camera=new PerspectiveCamera(pose.fov,vw/vh,.1,10000);
        camera.position.set(pose.x,pose.y,pose.z);
        camera.setViewOffset(width,height,-left,-top,vw,vh);
        camera.lookAt(pose.x+Math.sin(pose.yaw)*Math.cos(pose.pitch),pose.y+Math.sin(pose.pitch),pose.z+Math.cos(pose.yaw)*Math.cos(pose.pitch));
        camera.updateMatrixWorld(true);
        const actual=new Vector3(point.x,point.y,point.z).project(camera);
        expect((actual.x+1)*vw/2).toBeCloseTo(left+p.x/960*width,8);
        expect((1-actual.y)*vh/2).toBeCloseTo(top+p.y/720*height,8);
      }
    }
  });
  it('separates deck, model, version, duplicate and practice views',()=>{
    const a=base(),b=base({id:'b',waterMm:1800});
    expect(compareBoatShore(a,a).mode).toBe('single');
    expect(compareBoatShore(a,b).mode).toBe('overlay');
    for(const patch of [{site:'soya-west-deck'},{frameRev:2},{terrainRev:'test2'},{modelRef:'model2'}]){
      expect(compareBoatShore(a,{...b,...patch})).toMatchObject({mode:'parallel',recommend:false});
    }
    const ep=examplePage(), e=comparableLandShore(ep,ep.samples[0]);
    expect(e.practice).toBe(true);expect(compareBoatShore(a,e)).toMatchObject({mode:'parallel',recommend:false,practice:true});
  });
  it('handles thresholds, missing columns, fragmented strokes, and chooses only actual geometry as motif',()=>{
    const a=base(), b=base({id:'b',waterMm:1599,waterlineY:line(323)});
    expect(compareBoatShore(a,b).recommend).toBe(false);
    expect(compareBoatShore(a,{...b,waterMm:1600}).recommend).toBe(true);
    expect(compareBoatShore(a,{...b,waterlineY:line(324)}).recommend).toBe(true);
    for(const n of [7,8]){
      const sparse=line(null); sparse.fill(324,0,n);
      expect(compareBoatShore(a,{...b,waterlineY:sparse}).commonColumns).toBe(n);
      expect(compareBoatShore(a,{...b,waterlineY:sparse}).medianPx).toBe(n===7?null:24);
    }
    const fractured=line(300);fractured[11]=null; fractured.fill(373,20);
    const segments=waterlineMotif(fractured);
    expect(segments.map(s=>s.length)).toEqual([11,8,13]);
    expect(segments[0].at(-1)![0]).toBeCloseTo(10/32);
    expect(segments[1][0][0]).toBeCloseTo(12/32);
    expect(segments[2][0][0]).toBeCloseTo(20/32);
    expect(waterlineMotif([1,2])).toEqual([]);
    expect(waterlineMotif(line(730))).toEqual([]);
    const tiny:Array<number|null>=Array(33).fill(null);tiny.fill(300,0,7);
    expect(waterlineMotif(tiny)).toEqual([]);
  });
});
