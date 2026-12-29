import * as THREE from 'three';
import type { WaveTier } from './waves';

export const DETAIL_SIZE = 256;
export const RIPPLE_LAYERS = [
  { scale:17, rotation:[1,0,0,1], flow:[.011,.034], weight:.5 },
  { scale:5.3, rotation:[.80,.60,-.60,.80], flow:[-.018,.061], weight:.3 },
  { scale:1.9, rotation:[.48,-.88,.88,.48], flow:[.027,-.090], weight:.2 },
] as const;

const fract=(n:number)=>n-Math.floor(n);
const wrap=(n:number,p:number)=>((n%p)+p)%p;
const smooth=(n:number)=>n*n*(3-2*n);
const mix=(a:number,b:number,k:number)=>a+(b-a)*k;
const hash=(x:number,y:number,seed:number)=>{
  // Integer hash is deterministic across browser sessions.
  let h=(Math.imul(x,1597334677)^Math.imul(y,3812015801)^Math.imul(seed,1013904223))|0;
  h=Math.imul(h^(h>>>16),0x45d9f3b);h=Math.imul(h^(h>>>16),0x45d9f3b);
  return ((h^(h>>>16))>>>0)/4294967296;
};
export function periodicNoise(u:number,v:number,period:number,seed:number):number{
  const x=fract(u)*period,y=fract(v)*period;
  const ix=Math.floor(x),iy=Math.floor(y),fx=smooth(fract(x)),fy=smooth(fract(y));
  const h=(a:number,b:number)=>hash(wrap(a,period),wrap(b,period),seed);
  return mix(mix(h(ix,iy),h(ix+1,iy),fx),mix(h(ix,iy+1),h(ix+1,iy+1),fx),fy);
}
const BASE=Math.atan2(.89,-.456);
export const DETAIL_WAVES=Array.from({length:14},(_,i)=>{
  const freq=3+16*i/13, angle=BASE+((i*137.507764)%100-50)*Math.PI/180;
  const nearest = (() => {
    const valid: {x:number,z:number,k:number,score:number}[]=[];
    for(let x=-19;x<=19;x++)for(let z=-19;z<=19;z++){
      const k=Math.hypot(x,z);
      if(k<3||k>19)continue;
      const d=Math.atan2(Math.sin(Math.atan2(z,x)-BASE),Math.cos(Math.atan2(z,x)-BASE));
      if(Math.abs(d)>50*Math.PI/180)continue;
      const score=(x-freq*Math.cos(angle))**2+(z-freq*Math.sin(angle))**2;
      valid.push({x,z,k,score});
    }
    return valid.reduce((a,b)=>a.score<=b.score?a:b);
  })();
  return {...nearest,amplitude:Math.pow(nearest.k,-1.2),phase:hash(i,4,8)*Math.PI*2};
});
const heightNorm=DETAIL_WAVES.reduce((n,w)=>n+w.amplitude,0);
const slopeNorm=DETAIL_WAVES.reduce((n,w)=>n+w.amplitude*w.k,0);
export function rippleSample(u:number,v:number):[number,number,number,number]{
  let h=0,dx=0,dz=0;
  for(const w of DETAIL_WAVES){
    const p=(w.x*u+w.z*v)*Math.PI*2+w.phase;
    const c=w.amplitude*Math.cos(p);
    h+=w.amplitude*Math.sin(p);dx+=c*w.x;dz+=c*w.z;
  }
  let lace=0,weight=.53;
  for(let i=0;i<4;i++){
    lace+=weight*periodicNoise(u,v,4<<i,31+i);weight*=.5;
  }
  return [.5+.5*dx/slopeNorm,.5+.5*dz/slopeNorm,.5+.5*h/heightNorm,lace];
}
export function landSample(u:number,v:number):[number,number,number,number]{
  const h=(x:number,z:number)=>.48*periodicNoise(x,z,8,61)+.31*periodicNoise(x,z,19,67)+.21*periodicNoise(x,z,43,71);
  const step=1/DETAIL_SIZE;
  const dx=3*(h(u+step,v)-h(u-step,v)),dz=3*(h(u,v+step)-h(u,v-step));
  const strata=.5+.5*Math.sin(Math.PI*2*(9*v+3*u+periodicNoise(u,v,5,47)));
  return [.5+.5*dx,.5+.5*dz,strata,h(u,v)];
}
function texture(sample:(u:number,v:number)=>[number,number,number,number]){
  const data=new Uint8Array(DETAIL_SIZE*DETAIL_SIZE*4);
  for(let y=0;y<DETAIL_SIZE;y++)for(let x=0;x<DETAIL_SIZE;x++){
    const rgba=sample((x+.5)/DETAIL_SIZE,(y+.5)/DETAIL_SIZE),i=(x+y*DETAIL_SIZE)*4;
    for(let k=0;k<4;k++)data[i+k]=Math.round(Math.min(1,Math.max(0,rgba[k]))*255);
  }
  const t=new THREE.DataTexture(data,DETAIL_SIZE,DETAIL_SIZE,THREE.RGBAFormat,THREE.UnsignedByteType);
  t.colorSpace=THREE.NoColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
  t.needsUpdate=true;
  return t;
}
export class DetailTextures{
  readonly rip=texture(rippleSample);
  readonly land=texture(landSample);
  constructor(private readonly maxAnisotropy=1){}
  setTier(tier:WaveTier){
    const n=Math.min(this.maxAnisotropy,tier==='high'?8:tier==='mid'?4:1);
    for(const t of [this.rip,this.land])if(t.anisotropy!==n){t.anisotropy=n;t.needsUpdate=true;}
  }
  /** DataTexture retains deterministic CPU bytes and can upload to a restored context. */
  restore(){this.rip.needsUpdate=this.land.needsUpdate=true;}
  dispose(){this.rip.dispose();this.land.dispose();}
}
