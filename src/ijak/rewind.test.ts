import { describe, expect, it } from 'vitest';
import { GameClock } from '../play/clock';
import { level, previousExtrema, PROTOTYPE_MODEL, rate, type TideModel } from '../tide/model';
import { slideAgo, stripAgo, snapAgo, rewindWindow, rewindView, rewindBoatWater, rewindClock, rewindStatus, rewindDuration, RewindMotion, rewindContext } from './rewind';

const m=PROTOTYPE_MODEL;
describe('previous 13h tide',()=>{
  it('finds accurate most recent extrema with negative game time, excludes t0',()=>{
    for(const t of [-20,0,1.13,14,23.8,200,350]){
      const es=previousExtrema(m,t);
      expect(es.length).toBeGreaterThanOrEqual(2);
      expect(es.map(e=>e.t)).toEqual(es.map(e=>e.t).sort((a,b)=>b-a));
      for(const e of es){
        expect(e.t).toBeGreaterThanOrEqual(t-13);
        expect(e.t).toBeLessThan(t);
        expect(Math.abs(rate(m,e.t))).toBeLessThan(1e-6);
        expect(Math.sign(rate(m,e.t+.01))).toBe(e.kind==='low'?1:-1);
      }
    }
  });
  it('compares each low across the spring/neap cycle including window boundaries',()=>{
    let covered=0,uncovered=0;
    for(let t=0;t<=360;t+=.5){
      const w=rewindWindow(m,t,-2);
      expect(w.low).not.toBeNull();
      expect(w.high).not.toBeNull();
      expect(w.curve.filter(p=>!p.kind)).toHaveLength(157);
      const actual=Math.min(...w.curve.map(p=>p.water));
      expect(w.uncovered).toBe(actual< -2);
      if(w.uncovered)uncovered++;else covered++;
    }
    expect(covered).toBeGreaterThan(0);
    expect(uncovered).toBeGreaterThan(0);
  });
  it('handles no extrema in a flat model without NaN',()=>{
    const flat:TideModel={z0:1,terms:[]};
    const w=rewindWindow(flat,0,-2);
    expect(w.low).toBeNull();expect(w.high).toBeNull();
    expect(w.uncovered).toBe(false);
    expect(w.curve).toHaveLength(157);
  });
  it('maps movement continuously and clamps the two ends before snapping',()=>{
    expect(slideAgo(0,-168,336)).toBe(390);
    expect(slideAgo(390,168,336)).toBe(0);
    expect(slideAgo(779,-50,336)).toBe(780);
    expect(stripAgo(0)).toBe(780);
    expect(stripAgo(1)).toBe(0);
    const w={...rewindWindow(m,1,-2),low:360,high:700};
    expect(snapAgo(356,w)).toBe(360);
    expect(snapAgo(354,w)).toBe(354);
    expect(snapAgo(780,{...w,low:777})).toBe(780);
    expect(snapAgo(0,{...w,high:2})).toBe(0);
  });
  it('keeps actual game clock at entry and describes date rollover',()=>{
    const c=new GameClock(0.25,60,0),w=rewindWindow(m,c.t,-2);
    const v=rewindView(m,w,60);
    expect(c.t).toBe(.25);
    expect(v.t).toBe(-.75);
    expect(v.water).toBe(level(m,-.75));
    expect(rewindClock(c,w,v)).toBe('1시간 전 · 전날 23:15쯤');
    expect(rewindClock(c,w,rewindView(m,w,16))).toBe('16분 전 · 전날 24:00쯤');
    expect(rewindClock(c,w,rewindView(m,w,0))).toBe('지금 · 00:15');
    expect(rewindStatus(m,w,rewindView(m,w,0))).toContain('지금과 거의 같');
  });
  it('keeps a moored hull above dockBottom+DRAFT; no imaginary boarding elsewhere',()=>{
    expect(rewindBoatWater(-3,{dockBottom:-1})).toBeCloseTo(-.3);
    expect(rewindBoatWater(2,{dockBottom:-1})).toBe(2);
    expect(rewindBoatWater(-3,null)).toBe(-3);
    const w=rewindWindow(m,0,-2),v=rewindView(m,w,0);
    expect(rewindContext('plaza',-2,w,v,null,()=>true)).toContain('기둥');
  });
});
describe('comparison-only motion',()=>{
  it('computes durations, interrupts animation and returns present on exit',()=>{
    expect(rewindDuration(0,780)).toBe(3.5);
    expect(rewindDuration(780,0,true)).toBe(1.2);
    const motion=new RewindMotion();
    expect(motion.choose(600)).toBe(false);
    motion.advance(1);
    expect(motion.ago).toBeGreaterThan(0);
    expect(motion.ago).toBeLessThan(600);
    const held=motion.ago;
    motion.stop();motion.advance(2);
    expect(motion.ago).toBe(held);
    motion.choose(0);motion.advance(4);
    expect(motion.ago).toBe(0);
    motion.set(780);expect(motion.choose(0,false,true)).toBe(false);
    expect(motion.advance(1.2)).toBe(true);
    expect(motion.ago).toBe(0);
  });
  it('uses exactly the same values with reduced motion',()=>{
    const motion=new RewindMotion();
    motion.choose(123,true);expect(motion.ago).toBe(123);
    expect(motion.choose(0,true,true)).toBe(true);expect(motion.ago).toBe(0);
  });
});
