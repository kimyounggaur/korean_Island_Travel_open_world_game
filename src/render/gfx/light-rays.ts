import * as THREE from 'three';

/** A conservative sun screen mask. uSun can point at the moon, so daylight is separate. */
export interface SunProjection {
  uv: THREE.Vector2;
  strength: number;
}
const ramp = (a:number,b:number,t:number) => {
  const x = THREE.MathUtils.clamp((t-a)/(b-a),0,1);
  return x*x*(3-2*x);
};

export function sunRayStrength(altitudeDegrees:number, daylight:number):number {
  return ramp(2,10,altitudeDegrees) * (1-ramp(25,40,altitudeDegrees)) * ramp(.02,.2,daylight);
}

/** Project a direction from the camera. Translation or view position does not move the source. */
export function projectSun(camera:THREE.Camera, sun:THREE.Vector3, daylight:number):SunProjection {
  camera.updateMatrixWorld();
  const eye = camera.getWorldPosition(new THREE.Vector3());
  const forward = camera.getWorldDirection(new THREE.Vector3());
  const d=sun.clone().normalize();
  const uv = new THREE.Vector2(.5,.5);
  if (d.lengthSq() === 0 || forward.dot(d)<=0) return {uv,strength:0};
  // At a distance much larger than near, but short enough to avoid precision loss.
  const point = eye.clone().addScaledVector(d,100).project(camera);
  uv.set(point.x*.5+.5,point.y*.5+.5);
  if(!Number.isFinite(uv.x)||!Number.isFinite(uv.y)) return {uv:new THREE.Vector2(.5,.5),strength:0};
  const edge=Math.max(0,-uv.x,uv.x-1,-uv.y,uv.y-1);
  const altitude=THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(d.y,-1,1)));
  return {uv,strength:sunRayStrength(altitude,daylight)*(1-ramp(0,.15,edge))};
}

export const LIGHT_RAYS_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tBright;
uniform vec2 uSunUv;
void main(){
  vec2 d=(vUv-uSunUv)/24.0*0.92;
  vec2 q=vUv;
  vec3 sum=vec3(0.0);
  float w=1.0;
  for(int i=0;i<24;i++){
    q-=d;
    vec2 inside=step(vec2(0.0),q)*step(q,vec2(1.0));
    sum+=texture2D(tBright,clamp(q,0.0,1.0)).rgb*w*inside.x*inside.y;
    w*=0.955;
  }
  gl_FragColor=vec4(sum*0.035,1.0);
}
`;
