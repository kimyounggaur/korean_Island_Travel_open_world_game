import { describe, it, expect } from 'vitest';
import { returnEvents,returnVisual,RETURN_DURATION_MS,RETURN_ISLANDS,RETURN_BPM } from './music';
describe('귀항곡 네 섬 네 마디',()=>{
  for(let mask=0;mask<16;mask++)it('Q65 조합 '+mask,()=>{
    const events=returnEvents(mask);
    for(const [i,island] of RETURN_ISLANDS.entries()){
      const bar=events.filter(e=>e.island===island);
      expect(bar[0].startMs).toBe(i*3000);
      expect(bar.every(e=>e.startMs+e.durationMs<=(i+1)*3000)).toBe(true);
      expect(bar[0].timbre==='wave').toBe(!(mask&(1<<i)));
      expect(returnVisual(mask,i*3000)).toMatchObject({bar:i,island,wave:!(mask&(1<<i)),beat:0});
    }
    expect(Math.max(...events.map(e=>e.startMs+e.durationMs))).toBeLessThanOrEqual(RETURN_DURATION_MS-150);
    expect(returnVisual(mask,11999)?.bar).toBe(3);
    expect(returnVisual(mask,12000)).toBe(null);
  });
  it('Q66 exact pitches timing and lengths',()=>{
    expect(RETURN_BPM).toBe(80);
    const events=returnEvents(15);
    expect(events.map(e=>e.startMs)).toEqual([0,750,1500,3000,3750,4500,5250,6000,7500,9000,9750,10500]);
    expect(events.map(e=>e.durationMs)).toEqual([420,420,800,580,580,580,540,1340,1340,540,540,1350]);
    expect(events[3].freq).toBe(440);
    expect(events[7].freq).toBe(110);
  });
  it('rejects malformed masks and elapsed values',()=>{
    for(const mask of [-1,16,1.5,NaN,Infinity])expect(returnEvents(mask)).toEqual([]);
    expect(returnVisual(0,Infinity)).toBeNull();
    expect(returnVisual(0,-1)).toBeNull();
  });
});
