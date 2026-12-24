import { describe,expect,it } from 'vitest';
import { CABIN_START,CABIN_FURNITURE,CABIN_WALK_RADIUS,CABIN_FLOOR,canStandInCabin,stepCabin,type CabinDirection } from './cabin-walk';

describe('independent cabin walking',()=>{
  it('starts safely in the original six-slot and travel room and moves in all four directions',()=>{
    for(const [travel,exhibit] of [[false,false],[true,false],[true,true]] as const){
      expect(canStandInCabin(CABIN_START,travel,exhibit)).toBe(true);
      const start={x:-.72,z:.72};
      for(const direction of ['left','right','up','down'] as const){
        const next=stepCabin(start,direction,travel,exhibit);
        expect(next).not.toEqual(start);
        expect(canStandInCabin(next,travel,exhibit)).toBe(true);
      }
    }
  });
  it('never enters furniture footprints, crosses floor edges or walks through a travel exhibit',()=>{
    const directions=['left','up','right','down'] as const;
    for(const travel of [false,true])for(const exhibit of [false,true]){
      const queue=[{...CABIN_START}],visited=new Set<string>();
      let hits=0;
      while(queue.length){
        const p=queue.shift()!,key=p.x.toFixed(3)+','+p.z.toFixed(3);
        if(visited.has(key))continue;visited.add(key);
        expect(canStandInCabin(p,travel,exhibit)).toBe(true);
        expect(p.x).toBeGreaterThanOrEqual(CABIN_FLOOR.minX+CABIN_WALK_RADIUS);
        expect(p.z).toBeLessThanOrEqual(CABIN_FLOOR.maxZ-CABIN_WALK_RADIUS);
        for(const d of directions){
          const next=stepCabin(p,d,travel,exhibit);
          if(next===p)hits++;else queue.push(next);
        }
      }
      expect(visited.size).toBeGreaterThan(20);
      expect(visited.size).toBeLessThan(200);
      expect(hits).toBeGreaterThan(20);
      for(const f of [CABIN_FURNITURE.shelfL,CABIN_FURNITURE.shelfR,CABIN_FURNITURE.desk])expect(canStandInCabin(f,travel,exhibit)).toBe(false);
    }
    expect(canStandInCabin(CABIN_FURNITURE.exhibit,false,false)).toBe(true);
    expect(canStandInCabin(CABIN_FURNITURE.exhibit,true,true)).toBe(false);
    expect(stepCabin({x:NaN,z:0},'left',true,true).x).toBeNaN();
    expect(stepCabin(CABIN_START,'bad' as CabinDirection,true,true)).toBe(CABIN_START);
  });
});
