import { describe, it, expect } from 'vitest';
import { Vector3 } from 'three';
import { visibleAcross, sightScore } from './sailing-sight';

describe('X03 · sight line independent of a chart or heading',()=>{
  const eye=new Vector3(0,4,0),lamp=new Vector3(0,9,-120);
  it('never names a tower hidden by terrain, a breakwater or unknown ground',()=>{
    expect(visibleAcross(eye,lamp,()=>-1,1)).toBe(true);
    for (const ridge of [7,12,Infinity,NaN]) {
      expect(visibleAcross(eye,lamp,(_,z)=>z===-60?ridge:0,1)).toBe(false);
    }
    expect(visibleAcross(eye,new Vector3(0,1,-40),()=>0,2)).toBe(false);
  });
  it('keeps an equally small central field in landscape and portrait',()=>{
    for(const [w,h] of [[390,844],[844,390],[1280,800]]) {
      expect(sightScore(new Vector3(0,0,.9),w,h)).toBe(0);
      expect(sightScore(new Vector3(0,.05,.999),w,h)).toBeLessThan(Infinity);
      for(const [x,y,z] of [[0,0,1.01],[0,0,-2],[.65,0,0],[0,-.65,0]])
        expect(sightScore(new Vector3(x,y,z),w,h)).toBe(Infinity);
    }
  });
});
