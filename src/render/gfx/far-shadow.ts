import * as THREE from 'three';
import type { Heightfield } from '../../world/heightfield';

const SHADOW_MAP_SIZE=1024, SHADOW_SPAN=.4;
type HeightSource=Pick<Heightfield,'size'|'heightAt'>;
export interface FarShadowUniforms {
  uFarMap:{value:THREE.Texture|null};
  uFarMat:{value:THREE.Matrix4};
  uFarK:{value:number};
}
/** This grid is render-only; the original height field/physics remain untouched. */
export function proxyTerrain(hf:HeightSource,n:number):THREE.BufferGeometry{
  if(!Number.isInteger(n)||n<2||n*n>65535)throw new RangeError('invalid proxy grid');
  const positions=new Float32Array(n*n*3);
  const index=new Uint16Array((n-1)*(n-1)*6);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const at=(j*n+i)*3, x=(i/(n-1)-.5)*hf.size, z=(j/(n-1)-.5)*hf.size;
    positions[at]=x; positions[at+1]=hf.heightAt(x,z);positions[at+2]=z;
  }
  let k=0;
  for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
    const a=j*n+i,b=a+1,c=a+n,d=c+1;
    index[k++]=a;index[k++]=c;index[k++]=b;index[k++]=b;index[k++]=c;index[k++]=d;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(positions,3));g.setIndex(new THREE.BufferAttribute(index,1));
  g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
  return g;
}
export const farFade=(sunElevation:number)=>THREE.MathUtils.smoothstep(sunElevation,.04,.14);
export function farShadowNeedsUpdate(previousSun:THREE.Vector3|undefined,previousFocus:THREE.Vector3|undefined,sun:THREE.Vector3,focus:THREE.Vector3):boolean{
  return !previousSun||!previousFocus||previousSun.angleTo(sun)>THREE.MathUtils.degToRad(.5)+1e-9||previousFocus.distanceTo(focus)>24;
}
const textureBias=()=>new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
/** Snap focus in light-space x/y so sub-texel camera motion doesn't move the far map. */
export function positionFarCamera(camera:THREE.OrthographicCamera,sun:THREE.Vector3,focus:THREE.Vector3,size:number,bounds:THREE.Box3):THREE.Matrix4{
  const towardSun=sun.clone().normalize();
  const up=Math.abs(towardSun.y)>.95?new THREE.Vector3(0,0,1):new THREE.Vector3(0,1,0);
  const right=new THREE.Vector3().crossVectors(up,towardSun).normalize(), lightUp=new THREE.Vector3().crossVectors(towardSun,right).normalize();
  const span=size*SHADOW_SPAN, texel=span/SHADOW_MAP_SIZE;
  const center=focus.clone();
  center.addScaledVector(right,Math.round(center.dot(right)/texel)*texel-center.dot(right));
  center.addScaledVector(lightUp,Math.round(center.dot(lightUp)/texel)*texel-center.dot(lightUp));
  camera.left=camera.bottom=-span/2;
  camera.right=camera.top=span/2;
  // Cover all actual island heights, with no unrelated GLB objects. Place light
  // beyond every corner, then use the minimum fitting depth range.
  let min=Infinity,max=-Infinity;
  for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
    const depth=new THREE.Vector3(x,y,z).sub(center).dot(towardSun);
    min=Math.min(min,depth);max=Math.max(max,depth);
  }
  const distance=Math.max(size*.5,max+10);
  camera.near=Math.max(.1,distance-max-5);camera.far=Math.max(camera.near+1,distance-min+5);
  camera.position.copy(center).addScaledVector(towardSun,distance);
  camera.up.copy(lightUp);camera.lookAt(center);
  camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  return textureBias().multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
}
export function insideFarShadow(p:THREE.Vector3):boolean {return p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1&&p.z>=0&&p.z<=1;}
/** GLSL read helper. The caller combines this with the original near-light result. */
export const FAR_SHADOW_GLSL=`
uniform sampler2D uFarMap;
uniform mat4 uFarMat;
uniform float uFarK;
float farLit(vec3 w,float strength){
  if(uFarK<=0. || uShadow<=0.) return 1.;
  vec4 proj=uFarMat*vec4(w,1.);
  vec3 p=proj.xyz/proj.w;
  if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
  float fade=1.-smoothstep(.42,.50,max(abs(p.x-.5),abs(p.y-.5)));
  float sum=0.;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 uv=p.xy+(vec2(float(i),float(j))-.5)/1024.;
    sum+=step(p.z-.0030,texture2D(uFarMap,uv).r);
  }
  return mix(1.,sum*.25,fade*strength*uFarK*uShadow);
}
`;

/** Render the far-map depth only, counted as one render call. */
export class FarShadow {
  readonly uniforms:FarShadowUniforms={uFarMap:{value:null},uFarMat:{value:new THREE.Matrix4()},uFarK:{value:0}};
  private readonly camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,100);
  private readonly proxyScene=new THREE.Scene();
  private readonly proxy:THREE.Mesh<THREE.BufferGeometry,THREE.MeshDepthMaterial>;
  private readonly target:THREE.WebGLRenderTarget;
  private lastSun?:THREE.Vector3;
  private lastFocus?:THREE.Vector3;
  private latestSun=new THREE.Vector3(0,-1,0);
  updates=0;
  failed=false;
  disposed=false;
  constructor(private readonly renderer:THREE.WebGLRenderer,private readonly hf:HeightSource){
    const g=proxyTerrain(hf,64);
    const material=new THREE.MeshDepthMaterial({side:THREE.DoubleSide,colorWrite:false,depthWrite:true});
    material.forceSinglePass=true;
    this.proxy=new THREE.Mesh(g,material);this.proxy.frustumCulled=false;
    this.proxyScene.add(this.proxy);
    const depthTexture=new THREE.DepthTexture(SHADOW_MAP_SIZE,SHADOW_MAP_SIZE,THREE.UnsignedIntType);
    depthTexture.minFilter=depthTexture.magFilter=THREE.NearestFilter;
    this.target=new THREE.WebGLRenderTarget(SHADOW_MAP_SIZE,SHADOW_MAP_SIZE,{depthBuffer:true,depthTexture,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  }
  setSun(sun:THREE.Vector3):void{
    this.latestSun.copy(sun);
    this.uniforms.uFarK.value=this.updates&&!this.failed&&!this.disposed?farFade(sun.y):0;
  }
  needsUpdate(sun:THREE.Vector3,focus:THREE.Vector3):boolean{
    return !this.failed&&!this.disposed&&farFade(sun.y)>0&&farShadowNeedsUpdate(this.lastSun,this.lastFocus,sun,focus);
  }
  update(sun:THREE.Vector3,focus:THREE.Vector3):boolean{
    this.setSun(sun);
    if(!this.needsUpdate(sun,focus))return false;
    const r=this.renderer,previousTarget=r.getRenderTarget(),face=r.getActiveCubeFace(),mip=r.getActiveMipmapLevel(),previousAuto=r.autoClear,
      previousShadow=r.shadowMap.enabled,previousXr=r.xr.enabled,previousClearDepth=r.autoClearDepth;
    try{
      const nextMatrix=positionFarCamera(this.camera,sun,focus,this.hf.size,this.proxy.geometry.boundingBox!);
      r.xr.enabled=false;r.shadowMap.enabled=false;
      r.setRenderTarget(this.target);r.autoClear=true;r.autoClearDepth=true;
      r.render(this.proxyScene,this.camera);
      if(r.getContext().isContextLost())throw new Error('far shadow context lost');
      this.uniforms.uFarMap.value=this.target.depthTexture;
      this.uniforms.uFarMat.value.copy(nextMatrix);
      this.lastSun=sun.clone();this.lastFocus=focus.clone();this.updates++;
      this.setSun(sun);
      return true;
    }catch{
      this.failed=true;this.uniforms.uFarK.value=0;
      return false;
    }finally{
      r.autoClear=previousAuto;r.autoClearDepth=previousClearDepth;r.xr.enabled=previousXr;r.shadowMap.enabled=previousShadow;
      r.setRenderTarget(previousTarget,face,mip);
    }
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.setSun(this.latestSun);this.uniforms.uFarMap.value=null;
    this.target.dispose();this.proxy.geometry.dispose();this.proxy.material.dispose();this.proxyScene.clear();
  }
}
