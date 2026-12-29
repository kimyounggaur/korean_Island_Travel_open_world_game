import * as THREE from 'three';
import type { SeaUniforms } from '../sea-scene';
import { SKY_VERT, SKY_FRAG } from '../shaders';

export type EnvironmentSize = 64 | 128;
interface SkyUpdate { hour:number; fog:number; nowMs:number; size:EnvironmentSize }
const normalizeHour=(h:number)=>((h%24)+24)%24;
export function hourDistance(from:number,to:number):number{
  const d=Math.abs(normalizeHour(to)-normalizeHour(from));
  return Math.min(d,24-d);
}
/** Use time of last successful render, including circular hours and real-time throttle. */
export function skyNeedsUpdate(previous:SkyUpdate | undefined,hour:number,fog:number,nowMs:number,size:EnvironmentSize):boolean{
  if(!Number.isFinite(hour)||hour<0||hour>=24||!Number.isFinite(fog)||!Number.isFinite(nowMs)) return false;
  if(!previous) return true;
  if(size!==previous.size) return true;
  if(nowMs-previous.nowMs<500) return false;
  return hourDistance(previous.hour,hour)>=.1-1e-9||Math.abs(fog-previous.fog)>.1+1e-9;
}

/** Environment generated from the existing animated sky shader. No new asset.
 * Construction is opt-in, update is performed at most once at the chosen frame. */
export class SkyLight {
  private readonly generator:THREE.PMREMGenerator;
  private readonly skyScene=new THREE.Scene();
  private readonly mesh:THREE.Mesh<THREE.SphereGeometry,THREE.ShaderMaterial>;
  private target:THREE.WebGLRenderTarget|null=null;
  private last:SkyUpdate|undefined;
  private readonly formerEnv:THREE.Texture|null;
  private readonly formerIntensity:number;
  private baseHemi:number;
  updates=0;
  failed=false;
  disposed=false;
  constructor(private readonly renderer:THREE.WebGLRenderer,private readonly scene:THREE.Scene,private readonly U:SeaUniforms,private readonly hemi:THREE.HemisphereLight){
    this.formerEnv=scene.environment;
    this.formerIntensity=scene.environmentIntensity;
    this.baseHemi=hemi.intensity;
    this.generator=new THREE.PMREMGenerator(renderer);
    // Disable synthetic far-island silhouettes in environment sky; no objects are included.
    this.mesh=new THREE.Mesh(new THREE.SphereGeometry(1,24,12),new THREE.ShaderMaterial({
      uniforms:{...U,uRidge:{value:0}},side:THREE.BackSide,depthWrite:false,fog:false,vertexShader:SKY_VERT,fragmentShader:SKY_FRAG,
    }));
    this.skyScene.add(this.mesh);
  }
  needsUpdate(hour:number,fog:number,nowMs:number,size:EnvironmentSize):boolean{
    return !this.disposed&&!this.failed&&skyNeedsUpdate(this.last,hour,fog,nowMs,size);
  }
  /** Apply the unmodified original hemi value every frame; never multiply a reduced value again. */
  apply(baseIntensity:number):void{
    this.baseHemi=baseIntensity;
    this.hemi.intensity=this.target&&!this.failed?baseIntensity*.75:baseIntensity;
  }
  update(hour:number,fog:number,nowMs:number,size:EnvironmentSize):boolean{
    if(!this.needsUpdate(hour,fog,nowMs,size))return false;
    const r=this.renderer;
    const previousTarget=r.getRenderTarget(), face=r.getActiveCubeFace(), mip=r.getActiveMipmapLevel();
    const previousLin=this.U.uLin.value, previousAutoClear=r.autoClear, previousToneMapping=r.toneMapping, previousXr=r.xr.enabled;
    const oldShadow=r.shadowMap.enabled, oldUpdate=r.shadowMap.autoUpdate;
    let next:THREE.WebGLRenderTarget|null=null;
    try{
      // PMREM generated from scene uses a half-float framebuffer.
      if(!r.extensions.has('EXT_color_buffer_float')&&!r.extensions.has('EXT_color_buffer_half_float'))throw new Error('16F PMREM unavailable');
      this.U.uLin.value=1;
      r.shadowMap.enabled=false;r.shadowMap.autoUpdate=false;
      next=this.generator.fromScene(this.skyScene,0,.1,10,{size});
      if(r.getContext().isContextLost())throw new Error('WebGL context lost generating sky light');
      this.scene.environment=next.texture;
      this.scene.environmentIntensity=.35;
      const previous=this.target;
      this.target=next;next=null;previous?.dispose();
      this.last={hour,fog,nowMs,size};
      this.hemi.intensity=this.baseHemi*.75;
      this.updates++;
      return true;
    }catch{
      next?.dispose();
      // Avoid a failing render on every frame. The owner may recreate on restoration.
      this.failed=true;
      this.clearEnvironment();
      return false;
    }finally{
      this.U.uLin.value=previousLin;
      r.autoClear=previousAutoClear;r.toneMapping=previousToneMapping;r.xr.enabled=previousXr;
      r.shadowMap.enabled=oldShadow;r.shadowMap.autoUpdate=oldUpdate;
      r.setRenderTarget(previousTarget,face,mip);
    }
  }
  private clearEnvironment():void{
    if(this.scene.environment===this.target?.texture){
      this.scene.environment=this.formerEnv;
      this.scene.environmentIntensity=this.formerIntensity;
    }
    this.target?.dispose();this.target=null;
    this.hemi.intensity=this.baseHemi;
    this.last=undefined;
  }
  dispose():void{
    if(this.disposed)return;
    this.disposed=true;
    this.clearEnvironment();
    this.generator.dispose();
    this.mesh.geometry.dispose();this.mesh.material.dispose();
    this.skyScene.clear();
  }
}
