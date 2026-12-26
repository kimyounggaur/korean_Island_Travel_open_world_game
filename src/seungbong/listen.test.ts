import { describe,it,expect } from 'vitest';
import { availableFocus, FocusChoice, ListenMix, makeRecipe, mixGains, Stillness, tideClass } from './listen';
import { renderRecipe, renderNote, renderAmbience } from './sound';
describe('승봉도 소리 담기',()=>{
  it('Q20: sea direction 0,60,90,120,180 degrees settles to exact shown percentages',()=>{
    for (const [deg,pct] of [[0,100],[60,75],[90,50],[120,25],[180,0]]) {
      const listen=new ListenMix();
      const rad=deg*Math.PI/180;
      for(let i=0;i<90;i++) listen.update(1/60,{x:Math.cos(rad),z:Math.sin(rad)},{x:1,z:0});
      expect(Math.abs(listen.seaPct-pct)).toBeLessThanOrEqual(1);
      const {seaGain,airGain}=mixGains(listen.seaPct);
      expect(seaGain**2+airGain**2).toBeCloseTo(1,12);
    }
  });
  it('Q21/22: vertical starts neutral and retains last view; manual stays until view return',()=>{
    const m=new ListenMix();
    expect(m.update(1,{x:0,z:0},{x:1,z:0})).toBe(50);
    m.update(1.5,{x:1,z:0},{x:1,z:0});
    expect(m.update(1.5,{x:0,z:0},{x:1,z:0})).toBe(100);
    expect(m.setManual(63)).toBe(65);
    expect(m.update(1.5,{x:-1,z:0},{x:1,z:0})).toBe(65);
    m.useView();
    expect(m.update(1.5,{x:-1,z:0},{x:1,z:0})).toBe(0);
  });
  it('Q24/26: exactly .35s of controllable stillness, wall input resets it',()=>{
    const still=new Stillness();
    expect(still.update(.17,.05,false,true)).toBeLessThan(.35);
    expect(still.update(.17,.05,false,true)).toBeLessThan(.35);
    expect(still.update(.01,.05,false,true)).toBeGreaterThanOrEqual(.35);
    expect(still.update(.1,0,true,true)).toBeLessThan(.001);
    still.update(.2,0,false,true);
    expect(still.update(.2,0,false,false)).toBeLessThan(.001);
  });
  it('eligibility, recommendation debounce and tide rounding',()=>{
    expect(availableFocus('N','clear',0,'mid')).toEqual(['sea','pine','pebble']);
    expect(availableFocus('W','clear',0,'mid')).toEqual([]);
    expect(availableFocus('W','wind',0,'mid')).toEqual(['chime']);
    expect(availableFocus('S','mist',18*60,'mid')).toEqual(['cricket']);
    expect(availableFocus('S','mist',22*60,'mid')).toEqual([]);
    expect(availableFocus('P','clear',0,'low',false)).toEqual([]);
    expect(availableFocus('P','clear',0,'low',true)[0]).toBe('wetStep');
    expect(tideClass(-.90)).toBe('low'); expect(tideClass(1.5)).toBe('high');
    expect(makeRecipe({site:'N',focus:'sea',seaPct:63,level:1.4999,minuteOfDay:1005,seed:3713,weather:'clear'})).toMatchObject({levelMm:1500,tide:'mid'});
    const c=new FocusChoice(), a=availableFocus('N','clear',0,'mid');
    expect(c.update(.1,'N',50,a)).toBe('sea');
    expect(c.update(.2,'N',70,a)).toBe('sea');
    expect(c.update(.2,'N',70,a)).toBe('pebble');
    c.choose('pine',a);
    expect(c.update(.2,'N',100,a)).toBe('pine');
  });
  it('Q27/28/29: deterministic 10s seed, focus and snapshot remain stable',()=>{
    const recipe=makeRecipe({site:'N',focus:'pebble',seaPct:63,level:2.67,minuteOfDay:1005,seed:3713,weather:'clear'})!;
    const x=renderRecipe(recipe,8000), y=renderRecipe({...recipe},8000);
    expect(x.length).toBe(80000);
    expect(x.every((v,i)=>Object.is(v,y[i]))).toBe(true);
    expect(x[0]).toBe(0); expect(x[x.length-1]).toBe(0);
    expect(x.reduce((p,v)=>Math.max(p,Math.abs(v)),0)).toBeLessThanOrEqual(.90);
    const changed=renderRecipe({...recipe,seaPct:10},8000);
    expect(changed.some((v,i)=>v!==x[i])).toBe(true);
    expect(renderRecipe(recipe,44100).length).toBe(441000);
    expect(renderRecipe(recipe,48000).length).toBe(480000);
    const ambience=renderAmbience(8000);
    expect(ambience.sea[0]).toBe(ambience.sea[79999]);
    expect(ambience.air[0]).toBe(ambience.air[79999]);
    expect(renderNote(72,'handbell',8000).length).toBe(16000);
  },30000);
});
