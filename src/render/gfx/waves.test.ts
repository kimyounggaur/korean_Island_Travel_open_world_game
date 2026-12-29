import {describe,it,expect} from 'vitest';
import { SEA_WAVES, seaAtt, seaDisplacement, sampleSeaWave, boatWavePose, waveGrid, waveRadii, WAVE_GLSL } from './waves';
describe('G04 wave surface',()=>{
  it('uses only four geometry waves with bounded height and distant fade',()=>{
    expect(SEA_WAVES.length).toBe(6);
    expect(SEA_WAVES.slice(0,4).reduce((a,w)=>a+w.amplitude,0)).toBeCloseTo(.265);
    expect(seaAtt(0)).toBe(0);expect(seaAtt(.5)).toBe(0);expect(seaAtt(.6)).toBe(0);expect(seaAtt(4)).toBe(1);
    for(let i=0;i<1000;i++){
      expect(Math.abs(seaDisplacement(i*2,-i,i*.3,1,0).h)).toBeLessThanOrEqual(.265);
    }
    expect(seaDisplacement(127,211,10,1,296)).toEqual({h:0,sx:0,sz:0,dx:0,dz:0});
  });
  it('retains shared generated shader coefficients and CPU height to sub-mm',()=>{
    const rows=Array.from(WAVE_GLSL.matchAll(/float ph=([\d.]+)\*dot\(vec2\(([-\d.]+),([-\d.]+)\),p\)-([\d.]+)\*t\+([\d.]+);float a=([\d.]+)\*amp\*\(1\.-smoothstep\((\d+\.\d+),(\d+\.\d+),dist\)\);/g));
    expect(rows).toHaveLength(4);
    for(let i=0;i<20;i++){
      const x=i*30,z=-i*65,t=i*4,amplitude=.7,d=i*7;
      const sum=rows.reduce((v,row)=>{
        const [,k,dx,dz,w,phase,a,d0,d1]=row.map(Number);
        const q=Math.min(1,Math.max(0,(d-d0)/(d1-d0)));
        return v+a*amplitude*(1-q*q*(3-2*q))*Math.sin(k*(dx*x+dz*z)-w*t+phase);
      },0);
      expect(Math.abs(sum-seaDisplacement(x,z,t,amplitude,d).h)).toBeLessThan(.001);
    }
  });
  it('uses depth, distance and calm in visual pose only',()=>{
    const input={time:11,sea:1,calm:false,water:2,heightAt:()=>1.5,cameraX:0,cameraZ:0};
    expect(sampleSeaWave(0,0,input).h).toBe(0);
    const deep={...input,heightAt:()=>-10};
    const sample=sampleSeaWave(0,0,deep);
    expect(sample.h).not.toBe(0);
    const calm=sampleSeaWave(0,0,{...deep,calm:true});
    expect(Math.abs(calm.h)).toBeLessThanOrEqual(.265/4);
    expect(boatWavePose(calm,1,true)).toEqual({h:calm.h,pitch:0,roll:0});
    expect(boatWavePose(sample,0,false).pitch).toBeCloseTo(.8*Math.atan(sample.sz));
  });
  it.each([['low',5440],['mid',13344],['high',17792]] as const)('builds %s grid with %s triangles', (tier,count)=>{
    const g=waveGrid(tier,3000), p=g.attributes.position;
    expect(g.index!.count/3).toBe(count);
    const radii=waveRadii(tier,3000);
    expect(radii.at(-1)).toBeCloseTo(2910);
    expect(radii.every((r,i)=>!i||r>radii[i-1])).toBe(true);
    for(let i=0;i<g.index!.count;i+=3){
      const a=g.index!.getX(i),b=g.index!.getX(i+1),c=g.index!.getX(i+2);
      const y=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-(p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
      expect(y).toBeGreaterThan(0);
    }
    g.dispose();
  });
});
