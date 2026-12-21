import {describe,it,expect} from 'vitest';
import {flagTravelStrokes} from './flag-travel';
describe('덕적도 여행 장식 지도',()=>{
  it('reserves independent strips and preserves original ridge, missing wave gaps and bloom',()=>{
    const ink=Array.from({length:65},(_,i)=>i*3);
    const waves=Array.from({length:33},(_,i)=>100+i) as (number|null)[];
    waves[15]=null;waves[16]=null;
    const pattern={ink,waves,flower:'rugosa'} as const;
    const strokes=flagTravelStrokes(pattern);
    expect(strokes.map(x=>x.kind)).toEqual(['ink','shore','shore','flower']);
    expect(strokes[0].points).toHaveLength(65);
    expect(strokes[1].points).toHaveLength(15);
    expect(strokes[2].points).toHaveLength(16);
    expect(ink[64]).toBe(192);expect(waves[15]).toBeNull();
    for(const s of strokes)for(const point of s.points){expect(point.x).toBeGreaterThan(0);expect(point.x).toBeLessThan(420);expect(point.y).toBeGreaterThan(0);expect(point.y).toBeLessThan(200);}
  });
  it('rejects invalid or missing layers without painting fake mountains',()=>{
    expect(flagTravelStrokes(null)).toEqual([]);
    expect(flagTravelStrokes({ink:[1,2,3],waves:Array.from({length:33},()=>null)})).toEqual([]);
  });
});
