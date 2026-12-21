import {describe,it,expect} from 'vitest';
import {PROTOTYPE_MODEL,level} from '../tide/model';
import {tidalWalkSurface,tidalWalkWindow,type TidalWalkReview} from './tidal-walk';
const verified=(y:number,count=401):TidalWalkReview=>({
  reviewed:true,placesVerified:true,routeVerified:true,returnVerified:true,bothDirections:true,
  cells:Array.from({length:count},(_,i)=>({stepM:i===0?0:.5,minY:y})),
});
describe('Soya tidal walk candidate / Q46',()=>{
  it('never marks an unreviewed or incomplete path walkable',()=>{
    expect(tidalWalkSurface(undefined,0)).toBe('unknown');
    expect(tidalWalkWindow(undefined,PROTOTYPE_MODEL,0,60).safe).toBe(false);
    expect(tidalWalkWindow({...verified(10),returnVerified:false},PROTOTYPE_MODEL,0,60).reason).toBe('unreviewed');
    expect(tidalWalkWindow({...verified(10),bothDirections:false},PROTOTYPE_MODEL,0,60).safe).toBe(false);
    expect(tidalWalkWindow({...verified(10),cells:[{stepM:0,minY:10},{stepM:.6,minY:10}]},PROTOTYPE_MODEL,0,60).reason).toBe('geometry');
    expect(tidalWalkWindow(verified(10),undefined,0,60).reason).toBe('time');
  });
  it('separates exposed terrain from a safe return under accelerated water rise',()=>{
    const model=PROTOTYPE_MODEL, now=10;
    const route=verified(level(model,now)+1);
    expect(tidalWalkSurface(route,level(model,now))).toBe('connected');
    expect(tidalWalkWindow(route,model,now,120)).toMatchObject({safe:false,reason:'flooding'});
    for(const comp of [30,60,120]){
      expect(tidalWalkWindow(verified(10),model,now,comp)).toMatchObject({safe:true,reason:'ready'});
      const wet=verified(level(model,now)-.1);
      expect(tidalWalkWindow(wet,model,now,comp).safe).toBe(false);
      expect(tidalWalkSurface(wet,level(model,now))).toBe('submerged');
      expect(tidalWalkWindow({...route,cells:[...route.cells,{stepM:.5,minY:level(model,now)-.1}]},model,now,comp).safe).toBe(false);
    }
  });
});
