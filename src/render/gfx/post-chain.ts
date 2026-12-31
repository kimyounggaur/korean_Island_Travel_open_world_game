import * as THREE from 'three';
import { LIGHT_RAYS_FRAG, projectSun } from './light-rays';

/** Neutral is a color space pass only. This table is independent of graphic quality. */
export type PostLook = 0|1|2|'aces';
export type PostQuality = 'mid'|'high';
type Strengths = {film:number;bloom:number;vignette:number;grain:number};
export const LOOK_TABLE:Readonly<Record<0|1|2,Readonly<Strengths>>> = {
  0:{film:0,bloom:0,vignette:0,grain:0},
  1:{film:.6,bloom:.5,vignette:.18,grain:.012},
  2:{film:1,bloom:.9,vignette:.30,grain:.020},
};
export interface PostOptions {
  look?: PostLook;
  grade?: boolean;
  rays?: boolean;
  high?: boolean;
  sun?: THREE.Vector3;
  camera?: THREE.Camera;
  /** Daylight independent of the sun vector (which can point to the moon). */
  daylight?: number;
  dusk?: number;
  time?: number;
  calm?: boolean;
  /** Heavy-pass scheduler asks us to defer optional work. */
  reuse?: boolean;
  photo?: boolean;
  /** For encoded photo output use a NoColorSpace RGBA8 target. */
  output?: THREE.WebGLRenderTarget|null;
}
export function lookStrengths(options:PostOptions):Strengths {
  const p={...LOOK_TABLE[options.grade && options.look !== 'aces' ? (options.look??1) : 0]};
  if(options.photo) {p.vignette=0;p.grain=0;}
  return p;
}
export const srgbChannel=(x:number) => {
  const c=Math.max(0,x);
  return c<=.0031308 ? 12.92*c:1.055*Math.pow(c,1/2.4)-.055;
};
export const linearChannel=(x:number) => x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
export const SRGB_TO_LINEAR_GLSL = /* glsl */`
vec3 gfxLinear(vec3 c) {
  c=max(c,vec3(0.));
  return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
}
`;
const VERT=/* glsl */`
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}
`;
const BRIGHT=/* glsl */`
varying vec2 vUv;
uniform sampler2D tImage;
void main(){
  vec3 c=texture2D(tImage,vUv).rgb;
  float peak=max(c.r,max(c.g,c.b));
  gl_FragColor=vec4(c*smoothstep(.80,1.25,peak),1.);
}
`;
const BLUR=/* glsl */`
varying vec2 vUv;
uniform sampler2D tImage;
uniform vec2 uDir;
void main(){
  vec3 c=texture2D(tImage,vUv).rgb*.227027;
  c+=(texture2D(tImage,vUv+1.3846*uDir).rgb+texture2D(tImage,vUv-1.3846*uDir).rgb)*.316216;
  c+=(texture2D(tImage,vUv+3.2308*uDir).rgb+texture2D(tImage,vUv-3.2308*uDir).rgb)*.070270;
  gl_FragColor=vec4(c,1.);
}
`;
const FINAL=/* glsl */`
varying vec2 vUv;
uniform sampler2D tScene,tBloom,tBloomWide,tRays;
uniform float uBloom,uWide,uRayK,uFilm,uVignette,uGrain,uTime,uDusk,uAspect,uAces;
vec3 gfxSrgb(vec3 c){
  c=max(c,vec3(0.));
  return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));
}
vec3 gfxAces(vec3 x){
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
float hash(vec3 p) {
  p=fract(p*vec3(.1031,.11369,.13787));
  p+=dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
}
void main(){
  vec3 lin=texture2D(tScene,vUv).rgb;
  if(uRayK>0.) lin+=texture2D(tRays,vUv).rgb*uRayK;
  if(uBloom>0.) lin+=texture2D(tBloom,vUv).rgb*uBloom;
  if(uWide>0.) lin+=texture2D(tBloomWide,vUv).rgb*uWide;
  vec3 a=clamp(gfxSrgb(uAces>0.?gfxAces(max(lin,vec3(0.))):lin),0.,1.);
  if(uFilm>0.){
    float l=dot(a,vec3(.2126,.7152,.0722));
    vec3 s=a*a*(3.-2.*a);
    vec3 col=mix(a,s,.35);
    col+=(vec3(-.018,0.,.030)*(1.-smoothstep(0.,.45,l))
          + vec3(.030,.010,-.026)*smoothstep(.55,1.,l))*(.35+.65*uDusk);
    col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,1.06);
    a=mix(a,col,uFilm);
  }
  // Bound the vignette on ultra-wide phone layouts; keep the designed 16:9 curve intact.
  vec2 q=vUv-.5;q.x*=min(uAspect,16./9.)*.75;
  a*=1.-uVignette*smoothstep(.35,.95,length(q));
  if(uGrain>0.) a+=(hash(vec3(floor(gl_FragCoord.xy),uTime))-.5)*uGrain;
  // Output is already encoded. Never add another colorspace_fragment.
  gl_FragColor=vec4(clamp(a,0.,1.),1.);
}
`;

const postTargets = new WeakSet<THREE.WebGLRenderTarget>();
/** Only the newly introduced scene targets require legacy display-space custom points to linearize. */
export function isPostTarget(target:THREE.WebGLRenderTarget|null):boolean {
  return target!==null && postTargets.has(target);
}

type TargetMode={hdr:boolean;samples:number};
export function targetModes(hdr:boolean,maxSamples:number,wanted:number):TargetMode[]{
  const result:TargetMode[]=[];
  if(hdr){
    for(const samples of [Math.max(0,Math.min(wanted,maxSamples)),0]) {
      if(!result.some(x=>x.hdr&&x.samples===samples))result.push({hdr:true,samples});
    }
  }
  result.push({hdr:false,samples:0});
  return result;
}

export function makePhotoOutput(width:number,height:number):THREE.WebGLRenderTarget{
  return new THREE.WebGLRenderTarget(width,height,{depthBuffer:false,format:THREE.RGBAFormat,type:THREE.UnsignedByteType,colorSpace:THREE.NoColorSpace});
}

function dimensions(width:number,height:number):[number,number] {
  if(!Number.isFinite(width)||!Number.isFinite(height))throw new Error('Invalid graphic target dimensions');
  return [Math.max(1,Math.floor(width)),Math.max(1,Math.floor(height))];
}
function makeTarget(w:number,h:number,hdr:boolean,depthBuffer=false,samples=0):THREE.WebGLRenderTarget {
  const t=new THREE.WebGLRenderTarget(w,h,{
    depthBuffer,samples,resolveDepthBuffer:false,format:THREE.RGBAFormat,
    type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,
    colorSpace:hdr?THREE.LinearSRGBColorSpace:THREE.SRGBColorSpace,
    minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false,
  });
  return t;
}
function validateTarget(renderer:THREE.WebGLRenderer,target:THREE.WebGLRenderTarget):boolean {
  const before=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
  const gl=renderer.getContext();
  while(gl.getError()!==gl.NO_ERROR){}
  try {
    renderer.setRenderTarget(target);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) return false;
    // A complete target must also accept a color/depth clear. Avoid additional draw calls.
    renderer.clear(true,target.depthBuffer,false);
    return !gl.isContextLost() && gl.getError()===gl.NO_ERROR;
  } catch {return false;}
  finally{renderer.setRenderTarget(before,face,mip);}
}

type PassTarget='bright'|'blur0'|'blur1'|'wide0'|'wide1'|'rays';

export class PostChain {
  private sceneTarget:THREE.WebGLRenderTarget;
  private mode:TargetMode;
  private readonly screen=new THREE.Scene();
  private readonly camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  private readonly plane = new THREE.PlaneGeometry(2,2);
  private readonly quad:THREE.Mesh;
  private readonly materials:Record<'bright'|'blur'|'rays'|'final',THREE.ShaderMaterial>;
  private readonly buffers=new Map<PassTarget,THREE.WebGLRenderTarget>();
  // A neutral sampler for absent passes. No uninitialized sampler or feedback.
  private readonly black:THREE.DataTexture;
  private validBloom=false;
  private validWide=false;
  private validRays=false;
  private disposed=false;
  /** Last actually used post path and passes, including optional effect reuse. */
  readonly last={bright:0,blur:0,rays:0,final:0,raysStrength:0};
  constructor(private readonly renderer:THREE.WebGLRenderer,readonly quality:PostQuality){
    const has16=renderer.extensions.has('EXT_color_buffer_half_float')||renderer.extensions.has('EXT_color_buffer_float');
    const modes=targetModes(has16,renderer.capabilities.maxSamples,quality==='high'?4:2);
    const alloc=this.allocate(1,1,modes);
    this.sceneTarget=alloc.target;
    this.mode=alloc.mode;
    this.black=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);
    this.black.needsUpdate=true;
    const mat=(fragmentShader:string,uniforms:Record<string,THREE.IUniform>)=>new THREE.ShaderMaterial({
      vertexShader:VERT,fragmentShader,uniforms,depthTest:false,depthWrite:false,blending:THREE.NoBlending,toneMapped:false,
    });
    this.materials={
      bright:mat(BRIGHT,{tImage:{value:this.sceneTarget.texture}}),
      blur:mat(BLUR,{tImage:{value:this.black},uDir:{value:new THREE.Vector2()}}),
      rays:mat(LIGHT_RAYS_FRAG,{tBright:{value:this.black},uSunUv:{value:new THREE.Vector2()}}),
      final:mat(FINAL,{
        tScene:{value:this.sceneTarget.texture},tBloom:{value:this.black},tBloomWide:{value:this.black},tRays:{value:this.black},
        uBloom:{value:0},uWide:{value:0},uRayK:{value:0},uFilm:{value:0},uVignette:{value:0},uGrain:{value:0},uTime:{value:0},uDusk:{value:0},uAspect:{value:1},uAces:{value:0},
      }),
    };
    this.quad=new THREE.Mesh(this.plane,this.materials.final);
    this.quad.frustumCulled=false;
    this.screen.add(this.quad);
  }
  get target():THREE.WebGLRenderTarget {return this.sceneTarget;}
  get hdr():boolean {return this.mode.hdr;}
  get samples():number {return this.mode.samples;}
  private allocate(w:number,h:number,modes:TargetMode[]):{target:THREE.WebGLRenderTarget;mode:TargetMode} {
    for(const mode of modes){
      const target=makeTarget(w,h,mode.hdr,true,mode.samples);
      if(validateTarget(this.renderer,target)) {
        postTargets.add(target);
        return {target,mode};
      }
      target.dispose();
    }
    throw new Error('No complete graphic scene framebuffer');
  }
  setSize(width:number,height:number):void {
    if(this.disposed)throw new Error('Disposed graphic chain');
    const [w,h]=dimensions(width,height);
    if(w===this.sceneTarget.width&&h===this.sceneTarget.height) return;
    // Try the current mode first and downshift only when the larger target fails.
    const mode=this.mode;
    const modes=targetModes(mode.hdr,mode.samples,mode.samples);
    // Release previous allocations before changing resolution to limit peak mobile memory.
    postTargets.delete(this.sceneTarget);
    this.sceneTarget.dispose();
    this.releaseEffects();
    const allocated=this.allocate(w,h,modes);
    this.sceneTarget=allocated.target;
    this.mode=allocated.mode;
  }
  private releaseEffects():void {
    for(const target of this.buffers.values()) target.dispose();
    this.buffers.clear();
    this.validBloom=this.validWide=this.validRays=false;
  }
  private buffer(id:PassTarget,divisor:number):THREE.WebGLRenderTarget {
    let b=this.buffers.get(id);
    if(!b){
      b=makeTarget(Math.max(1,Math.floor(this.target.width/divisor)), Math.max(1,Math.floor(this.target.height/divisor)),this.hdr);
      if(!validateTarget(this.renderer,b)){b.dispose();throw new Error('Incomplete graphic effect framebuffer: '+id);}
      this.buffers.set(id,b);
    }
    return b;
  }
  private pass(material:THREE.ShaderMaterial,output:THREE.WebGLRenderTarget|null):void {
    this.quad.material=material;
    this.renderer.setRenderTarget(output);
    this.renderer.render(this.screen,this.camera);
  }
  private blur(input:THREE.WebGLRenderTarget,x:THREE.WebGLRenderTarget,y:THREE.WebGLRenderTarget):void{
    const {blur}=this.materials;
    blur.uniforms.tImage.value=input.texture;
    blur.uniforms.uDir.value.set(1/input.width,0);
    this.pass(blur,x);
    blur.uniforms.tImage.value=x.texture;
    blur.uniforms.uDir.value.set(0,1/x.height);
    this.pass(blur,y);
    this.last.blur+=2;
  }
  finish(options:PostOptions={}):void {
    if(this.disposed)throw new Error('Disposed graphic chain');
    const renderer=this.renderer;
    const before=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    const hi=this.quality==='high' && options.high!==false;
    const look=lookStrengths(options);
    const rays=hi&&options.rays&&options.look!==0&&options.camera&&options.sun?projectSun(options.camera,options.sun,options.daylight??0):null;
    const rayK=rays?.strength??0;
    let bloomMap:THREE.Texture=this.black,wideMap:THREE.Texture=this.black,rayMap:THREE.Texture=this.black;
    Object.assign(this.last,{bright:0,blur:0,rays:0,final:0,raysStrength:0});
    try{
      if(!options.reuse&&(look.bloom>0||rayK>0)){
        const bright=this.buffer('bright',4);
        this.materials.bright.uniforms.tImage.value=this.target.texture;
        this.pass(this.materials.bright,bright);
        this.last.bright=1;
        if(look.bloom>0){
          const b0=this.buffer('blur0',4),b1=this.buffer('blur1',4);
          this.blur(bright,b0,b1);
          this.validBloom=true;
          if(hi){
            const w0=this.buffer('wide0',8),w1=this.buffer('wide1',8);
            this.blur(b1,w0,w1);
            this.validWide=true;
          }
        }
        if(rays&&rayK>0){
          const rt=this.buffer('rays',4);
          this.materials.rays.uniforms.tBright.value=bright.texture;
          this.materials.rays.uniforms.uSunUv.value.copy(rays.uv);
          this.pass(this.materials.rays,rt);
          this.validRays=true;
          this.last.rays=1;
        }
      }
      if(look.bloom<=0)this.validBloom=this.validWide=false;
      if(rayK<=0)this.validRays=false;
      if(this.validBloom) bloomMap=this.buffers.get('blur1')?.texture??this.black;
      if(this.validWide&&hi) wideMap=this.buffers.get('wide1')?.texture??this.black;
      if(this.validRays)rayMap=this.buffers.get('rays')?.texture??this.black;
      const u=this.materials.final.uniforms;
      u.tScene.value=this.target.texture;u.tBloom.value=bloomMap;u.tBloomWide.value=wideMap;u.tRays.value=rayMap;
      u.uBloom.value=this.validBloom?look.bloom*(hi?.65:1):0;
      u.uWide.value=this.validWide&&hi?look.bloom*.35:0;
      u.uRayK.value=this.validRays?rayK:0;
      this.last.raysStrength=u.uRayK.value;
      u.uFilm.value=look.film;u.uVignette.value=look.vignette;u.uGrain.value=look.grain;
      u.uDusk.value=THREE.MathUtils.clamp(options.dusk??0,0,1);
      u.uAspect.value=this.target.width/this.target.height;
      u.uTime.value=options.calm||options.photo?0:Math.floor((options.time??0)*30);
      u.uAces.value=options.grade&&options.look==='aces'?1:0;
      this.pass(this.materials.final,options.output??null);
      this.last.final=1;
    }finally {
      renderer.setRenderTarget(before,face,mip);
    }
  }
  dispose():void {
    if(this.disposed)return;
    this.disposed=true;
    postTargets.delete(this.sceneTarget);
    this.sceneTarget.dispose();
    this.releaseEffects();
    this.black.dispose();
    this.plane.dispose();
    for(const m of Object.values(this.materials))m.dispose();
  }
}
