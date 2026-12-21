import { describe, expect, it } from 'vitest';
import { SOIJAK_PHRASE_SECONDS, SOIJAK_PHRASE, soijakVisualStep, SoijakAmbience, soijakLight, type AmbienceFrame } from './ambience';

const frame = (changes: Partial<AmbienceFrame> = {}): AmbienceFrame => ({dt:.25, local:true, blocked:false, speaking:false, audible:true, ...changes});
function run(a: SoijakAmbience, seconds:number, changes: Partial<AmbienceFrame> = {}) {
  let count=0;
  for(let t=0; t<Math.round(seconds*4); t++) if(a.tick(frame(changes))) count++;
  return count;
}
describe('소이작도 네 음 (Q41~43)', () => {
  it('6실초, 1.30초와 .75초 쉼, 무음 그림 시간표, 모션 감소 완성', () => {
    expect(SOIJAK_PHRASE_SECONDS).toBe(6);
    expect(SOIJAK_PHRASE.map(n=>[n.note,n.start,n.duration])).toEqual([['C4',0,.55],['E4',.75,.95],['D5',3,.65],['G5',3.75,1.5]]);
    const [,e,d,g]=SOIJAK_PHRASE;
    expect(d.start-(e.start+e.duration)).toBeCloseTo(1.3,10);
    expect(6-(g.start+g.duration)).toBeCloseTo(.75,10);
    expect([-.001,0,.749,.75,2.999,3,3.749,3.75,6].map(t=>soijakVisualStep(t))).toEqual([0,1,1,2,2,3,3,4,4]);
    expect(soijakVisualStep(0,true)).toBe(4);
  });
  it('3초 후, 45초 간격, 한 체류 2회, 재입장 시 간격 보존', () => {
    const a=new SoijakAmbience();
    expect(run(a,2.75)).toBe(0); expect(run(a,.25)).toBe(1);
    expect(run(a,44.75)).toBe(0); expect(run(a,.25)).toBe(1);
    expect(run(a,10)).toBe(0);
    expect(run(a,1,{local:false})).toBe(0);
    expect(run(a,33.75)).toBe(0); expect(run(a,.25)).toBe(1);
  });
  it('차단 및 숨김·말하기·무음 구간의 체류 누적과 밀린 재생 금지', () => {
    const a=new SoijakAmbience();
    expect(run(a,2)).toBe(0);
    a.pause(); expect(run(a,2)).toBe(0);
    for(const state of [{blocked:true},{speaking:true},{audible:false},{dt:.251}]) {
      expect(run(a,5,state)).toBe(0); expect(run(a,2.75)).toBe(0);
    }
    expect(run(a,.25)).toBe(1);
  });
  it('새벽·낮·저녁·야간 모두 자체 창/종이 값만 계산, 바람 3cm 한계', () => {
    for(const h of [5,8,13,18,22]) for(const weather of ['clear','mist','wind'] as const) {
      const l=soijakLight(h,weather,5);
      expect(l.windowEmission).toBeGreaterThanOrEqual(0); expect(l.windowEmission).toBeLessThanOrEqual(.8);
      expect(l.paperBrightness).toBeGreaterThan(0); expect(Math.abs(l.paperEdge)).toBeLessThanOrEqual(.03);
      expect(soijakLight(h,weather,5,true).paperEdge).toBe(0);
    }
    expect(soijakLight(22,'clear',0).windowEmission).toBeGreaterThan(soijakLight(13,'clear',0).windowEmission);
  });
});
