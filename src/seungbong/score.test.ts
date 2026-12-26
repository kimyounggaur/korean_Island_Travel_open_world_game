import {describe,it,expect} from 'vitest';
import {MARIMBA_SCORE,ReplyScore,scoreForSeason,type BellBeat} from './score';
const run=(stop:number,assist=false)=>{
  const score=new ReplyScore();
  const reserved:number[]=[];const actual:BellBeat[]=[];
  for(let i=0;i<720;i++){
    const still=score.elapsed>=stop+.35;
    const state=score.advance(1/60,{valid:true,still,moving:score.elapsed<stop,assist});
    for(const n of state.notes) if(n.response) { reserved.push(n.beat); expect(n.delay).toBeLessThanOrEqual(.05000001); }
    if(state.bellBeat!==null) actual.push(state.bellBeat);
  }
  return {score,reserved,actual};
};
describe('마림바 마지막 한 박',()=>{
  it('exact 16 strikes; first beat of fourth bar remains empty with every seasonal arrangement',()=>{
    expect(MARIMBA_SCORE).toHaveLength(16);
    expect(MARIMBA_SCORE.at(-1)?.time).toBe(6.5625);
    expect(MARIMBA_SCORE[1].time).toBe(.015625);
    for(const s of ['base','spring','summer','autumn','winter'] as const){
      expect(scoreForSeason(s).map(n=>[n.time,n.midi])).toEqual(MARIMBA_SCORE.map(n=>[n.time,n.midi]));
      expect(scoreForSeason(s).some(n=>n.time>=7.5&&n.time<8.125)).toBe(false);
    }
  });
  it('Q36/37/39: 3 legitimate opportunities have one reservation and one actual answer; no sound needed',()=>{
    expect(run(0).reserved).toEqual([13]); expect(run(0).actual).toEqual([13]);
    expect(run(8.2).actual).toEqual([14]); expect(run(8.9).actual).toEqual([15]);
    expect(run(0,true).actual).toEqual([13]);
    expect(run(12).actual).toEqual([]);
  },30000);
  it('Q40: movement after reservation cancels the pending bell; warning cancels every future result',()=>{
    const score=new ReplyScore(); let scheduled=false,canceled=false; const result:number[]=[];
    for(let i=0;i<720;i++){
      const frame=score.advance(1/60,{valid:true,still:!scheduled,moving:scheduled,assist:false});
      if(frame.notes.some(n=>n.response)) scheduled=true;
      if(frame.cancelBell)canceled=true;
      if(frame.bellBeat!==null)result.push(frame.bellBeat);
    }
    expect(scheduled).toBe(true);expect(canceled).toBe(true);expect(result).toEqual([]);
    const warning=new ReplyScore();
    for(let i=0;i<480;i++)warning.advance(1/60,{valid:true,still:true,moving:false,assist:false});
    const interrupted=warning.advance(1/60,{valid:false,still:true,moving:false,assist:false});
    expect(interrupted.stopped).toBe(true);
    expect(warning.advance(.2,{valid:true,still:true,moving:false,assist:false}).notes).toEqual([]);
    expect(warning.bellBeat).toBeNull();
  },30000);
});
