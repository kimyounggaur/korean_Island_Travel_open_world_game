import { describe,it,expect } from 'vitest';
import { sprayRate,sprayLifetime,sprayPosition,SprayParticles,Spray,type SprayInput } from './spray';
const input:SprayInput={time:0,dt:.05,x:0,z:0,y:0,heading:0,speed:8,slope:.3,aboard:true,calm:false,lowEffects:false,fast:false,drawHeight:720};
describe('G09 bow spray',()=>{
  it('rate thresholds, slope cap and powerboat multiplier',()=>{
    expect(sprayRate(3,10,false)).toBe(0);expect(sprayRate(3.001,0,false)).toBeGreaterThan(0);
    expect(sprayRate(100,100,false)).toBe(92);expect(sprayRate(8,.4,true)).toBeCloseTo(sprayRate(8,.4,false)*1.8);
  });
  it('fixed seed, gravity and bounded ring lifetime',()=>{
    const run=()=>{const s=new SprayParticles(128);for(let i=1;i<=60;i++)s.update({...input,time:i*.05});return s;};
    const a=run(),b=run();
    expect(a.ring).toEqual(b.ring);expect(a.count(3)).toBeGreaterThan(0);expect(a.count(3)).toBeLessThanOrEqual(128);expect(a.count(5)).toBe(0);
    const p=a.ring.find(v=>v)!;
    expect(p.z).toBe(3);expect(Math.abs(p.x)).toBe(.9);expect(sprayLifetime(p.mist)).toBe(p.mist?1.6:.9);
    expect(sprayPosition(p,p.born+.5).y).toBeCloseTo(p.y+.5*p.vy-.125*(p.mist?1.2:9.8));
  });
  it('calm, walking and low-effects remove old particles instantly',()=>{
    const spray=new Spray(128);
    for(let i=1;i<=10;i++)spray.update({...input,time:i*.05});
    expect(spray.points.visible).toBe(true);
    spray.update({...input,time:.55,calm:true});expect(spray.points.visible).toBe(false);expect(spray.particles.count(.55)).toBe(0);
    spray.dispose();
  });
});
