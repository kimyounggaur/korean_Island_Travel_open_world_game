import {describe,it,expect} from 'vitest';
import { FoamStamps,foamCenter,FOAM_CAPACITY } from './foam-field';
describe('G08 wake foam',()=>{
  it('holds exactly 192 newest stamps and clears at seven seconds',()=>{
    const q=new FoamStamps();
    for(let i=0;i<200;i++)q.add({x:i,z:0,r0:.9,spread:.15,strength:.6,born:0});
    const a=q.active(1);
    expect(a).toHaveLength(FOAM_CAPACITY);expect(Math.min(...a.map(s=>s.x))).toBe(8);
    expect(a[0].radius).toBeCloseTo(1.05);
    expect(a[0].alpha).toBeCloseTo(.6*Math.pow(6/7,1.5));
    expect(q.active(7)).toHaveLength(0);
  });
  it('distance emission agrees across frame intervals and breaks discontinuities',()=>{
    const sample=(dt:number)=>{
      const q=new FoamStamps();for(let i=0;i<=Math.round(3/dt);i++)q.update(i*dt,dt,{x:0,z:i*dt*3,h:0,v:3});
      return q;
    };
    const a=sample(.1).active(3),b=sample(.2).active(3);
    expect(a).toHaveLength(30);expect(b).toHaveLength(30);
    for(let i=0;i<a.length;i++){expect(a[i].z).toBeCloseTo(b[i].z,6);expect(a[i].born).toBeCloseTo(b[i].born,6);}
    const q=sample(.1);q.update(3.1,.1,{x:1000,z:1000,h:0,v:3});expect(q.active(3.1)).toHaveLength(30);
    q.update(3.2,.1,{x:1000,z:1001,h:0,v:.6});expect(q.active(3.2)).toHaveLength(30);
    expect(q.active(11)).toHaveLength(0);
  });
  it('snaps the world center to render target texel increments',()=>{
    for(const res of [512,1024]){const c=foamCenter(3.91,-12.33,res);expect(c.x*res/96).toBeCloseTo(Math.round(c.x*res/96));expect(c.z*res/96).toBeCloseTo(Math.round(c.z*res/96));}
  });
});
