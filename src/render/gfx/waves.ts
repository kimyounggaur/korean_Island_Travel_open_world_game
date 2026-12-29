import * as THREE from 'three';

export type WaveInput = {
  /** Unscaled simulation time for the next rendered frame. */
  time: number; sea: number; calm: boolean; water: number;
  heightAt: (x: number, z: number) => number; cameraX: number; cameraZ: number;
};
export type WaveSample = { h: number; sx: number; sz: number; dx: number; dz: number };
export type WavePose = { h: number; pitch: number; roll: number };

const BASE_ANGLE = Math.atan2(.89, -.456);
export const SEA_WAVES = [
  [37, .110, 0, 0],
  [23, .075, 24, 1.7],
  [13.5, .050, -31, 4.1],
  [8.2, .030, 57, 2.6],
  [4.6, .016, -12, 5.3],
  [2.9, .010, 38, .9],
].map(([lambda, amplitude, degrees, phase]) => {
  const direction = BASE_ANGLE + degrees * Math.PI / 180;
  const round = (v: number) => Math.round(v * 1e8) / 1e8;
  const k = 2 * Math.PI / lambda;
  // CPU and generated shader use the same rounded coefficients.
  return { lambda, amplitude, dx: round(Math.cos(direction)), dz: round(Math.sin(direction)), k: round(k), omega: round(Math.sqrt(9.81 * k)), phase };
});

const DISPLACEMENT_WAVES=SEA_WAVES.slice(0,4);

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
export function seaAtt(depth: number) { return smooth(.6, 4, depth); }
export function seaDisplacement(x: number, z: number, time: number, amplitude: number, distance: number): WaveSample {
  const result: WaveSample = { h: 0, sx: 0, sz: 0, dx: 0, dz: 0 };
  for (const w of DISPLACEMENT_WAVES) {
    const a = w.amplitude * amplitude * (1 - smooth(4*w.lambda, 8*w.lambda, distance));
    const phi = w.k*(w.dx*x + w.dz*z) - w.omega*time + w.phase;
    const ac = a*Math.cos(phi);
    result.h += a*Math.sin(phi);
    result.dx += 1.5*w.dx*ac;
    result.dz += 1.5*w.dz*ac;
    result.sx += w.k*w.dx*ac;
    result.sz += w.k*w.dz*ac;
  }
  return result;
}
export const seaHeight = (x: number, z: number, t: number, a: number, d: number) => seaDisplacement(x,z,t,a,d).h;
export function seaSlope(x: number, z: number, t: number, a: number, d: number) {
  const { sx, sz } = seaDisplacement(x,z,t,a,d);
  return { sx, sz };
}
/** Invert the horizontal Gerstner displacement once before sampling the visible surface. */
export function sampleSeaWave(x: number, z: number, input: WaveInput): WaveSample {
  const slow = input.calm ? .25 : 1;
  const sample = (px: number, pz: number) => seaDisplacement(px, pz, input.time * slow,
    input.sea * slow * seaAtt(input.water-input.heightAt(px,pz)), Math.hypot(px-input.cameraX,pz-input.cameraZ));
  const initial = sample(x,z);
  return sample(x-initial.dx,z-initial.dz);
}
export function boatWavePose(s: WaveSample, heading: number, calm: boolean): WavePose {
  return { h: s.h,
    pitch: calm ? 0 : .8*Math.atan(s.sx*Math.sin(heading)+s.sz*Math.cos(heading)),
    roll: calm ? 0 : .8*Math.atan(-s.sx*Math.cos(heading)+s.sz*Math.sin(heading)) };
}

const gl = (v: number) => Number.isInteger(v) ? v.toFixed(1) : String(v);
function waveTerm(w: typeof SEA_WAVES[number], slope: boolean) {
  const d = `vec2(${gl(w.dx)},${gl(w.dz)})`;
  const a = `${gl(w.amplitude)}*amp*(1.-smoothstep(${gl(w.lambda*(slope ? .25 : 4))},${gl(w.lambda*(slope ? .6 : 8))},dist))`;
  const phase = `${gl(w.k)}*dot(${d},p)-${gl(w.omega)}*t+${gl(w.phase)}`;
  return slope
    ? `  s += ${d}*${gl(w.k)}*(${a})*cos(${phase});`
    : `  {float ph=${phase};float a=${a};vec2 q=1.5*a*cos(ph)*${d};s+=vec3(q.x,a*sin(ph),q.y);}`;
}
export const WAVE_GLSL = `
vec3 seaWaveG(vec2 p,float t,float amp,float dist){
  vec3 s=vec3(0.);
${DISPLACEMENT_WAVES.map(w=>waveTerm(w,false)).join('\n')}
  return s;
}
vec2 seaSlopeG(vec2 p,float t,float amp,float dist){
  vec2 s=vec2(0.);
${SEA_WAVES.map(w=>waveTerm(w,true)).join('\n')}
  return s;
}`;
/** Common sampling path for mesh and traces; heightfield textures use texel centers. */
export const waveUniformGLSL = `
uniform sampler2D uH;
uniform float uL,uN,uWater,uTime,uCalm,uSea;
${WAVE_GLSL}
float waveAmpAt(vec2 p){
  vec2 f=clamp((p+uL*.5)/uL,0.,1.);
  float dp=max(uWater-texture2D(uH,(f*(uN-1.)+.5)/uN).r,0.);
  return uSea*(1.-.75*uCalm)*smoothstep(.6,4.,dp);
}
vec3 waveOffsetAt(vec2 p){
  return seaWaveG(p,uTime*(1.-.75*uCalm),waveAmpAt(p),length(cameraPosition.xz-p));
}
`;

export type WaveTier = 'low'|'mid'|'high';
export function waveRadii(tier: WaveTier, size: number): number[] {
  const low=tier==='low', n=low?24:40, cell=low?1.25:.75, mid=low?16:27;
  const result=Array.from({length:n},(_,i)=>(i+1)*cell);
  for(let i=1;i<=mid;i++) result.push(30*Math.pow(10,i/mid));
  const far = Math.max(301,size*.97);
  for(let i=1;i<=3;i++) result.push(300*Math.pow(far/300,i/3));
  return result;
}
/** Disk fan and rings wound upward. GPU displaces each vertex in world coordinates. */
export function waveGrid(tier: WaveTier, size: number): THREE.BufferGeometry {
  const sectors=tier==='low'?64:tier==='mid'?96:128;
  const radii=waveRadii(tier,size);
  const positions=[0,0,0], index:number[]=[];
  for(const r of radii) for(let i=0;i<sectors;i++){
    const a=i/sectors*Math.PI*2;
    positions.push(r*Math.cos(a),0,r*Math.sin(a));
  }
  for(let i=0;i<sectors;i++){
    const j=(i+1)%sectors;
    index.push(0,1+j,1+i);
    for(let k=1;k<radii.length;k++){
      const a=1+(k-1)*sectors+i,b=1+(k-1)*sectors+j,c=1+k*sectors+i,d=1+k*sectors+j;
      index.push(a,b,c,b,d,c);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
