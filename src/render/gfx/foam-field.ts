import * as THREE from 'three';

export const FOAM_CAPACITY=192, FOAM_LIFETIME=7, FOAM_SPACING=.9, FOAM_WORLD_SIZE=96;
export interface FoamBoat { x:number; z:number; h:number; v:number }
export interface FoamStamp { x:number; z:number; r0:number; spread:number; strength:number; born:number }
export type VisibleFoamStamp=FoamStamp & { radius:number; alpha:number };

export class FoamStamps{
  private readonly stamps: (FoamStamp|null)[]=Array(FOAM_CAPACITY).fill(null);
  private cursor=0;
  private prev: (FoamBoat & { time:number }) | null=null;
  private carry=0;
  clear(){this.stamps.fill(null);this.cursor=0;this.breakPath();}
  breakPath(){this.prev=null;this.carry=0;}
  add(stamp: FoamStamp){this.stamps[this.cursor]=stamp;this.cursor=(this.cursor+1)%FOAM_CAPACITY;}
  /** Interpolates actual travel in world space, so emission is independent of frame rate. */
  update(now:number,dt:number,boat:FoamBoat|null){
    if(!boat||!Number.isFinite(now)){this.breakPath();return;}
    const old=this.prev;
    this.prev={...boat,time:now};
    if(!old||dt<=0||dt>.25||now<old.time||Math.abs(boat.v)<=.6){this.carry=0;return;}
    const dx=boat.x-old.x,dz=boat.z-old.z,dist=Math.hypot(dx,dz);
    if(dist>Math.max(2,dt*30)||dist>=50){this.carry=0;return;}
    if(dist===0)return;
    const dh=Math.atan2(Math.sin(boat.h-old.h),Math.cos(boat.h-old.h));
    for(let at=FOAM_SPACING-this.carry;at<=dist+1e-9;at+=FOAM_SPACING){
      const f=Math.min(1,at/dist),h=old.h+dh*f,x=old.x+f*dx,z=old.z+f*dz;
      const cx=x-3*Math.sin(h),cz=z-3*Math.cos(h);
      const power=Math.min(1,Math.abs(boat.v)/8);
      const born=old.time+(now-old.time)*f;
      for(const side of [-1,1]){
        this.add({x:cx+side*1.2*Math.cos(h),z:cz-side*1.2*Math.sin(h),r0:.55,spread:.42,strength:power,born});
      }
      this.add({x:cx,z:cz,r0:.9,spread:.15,strength:power*.6,born});
    }
    this.carry=(dist+this.carry)%FOAM_SPACING;
    if(this.carry>FOAM_SPACING-1e-8||this.carry<1e-8)this.carry=0;
  }
  active(now:number): VisibleFoamStamp[]{
    const active:VisibleFoamStamp[]=[];
    for(let i=0;i<FOAM_CAPACITY;i++){
      const s=this.stamps[i];if(!s)continue;
      const age=now-s.born;
      if(age>=FOAM_LIFETIME){this.stamps[i]=null;continue;}
      if(age<0)continue;
      active.push({...s,radius:s.r0+s.spread*age,alpha:s.strength*Math.pow(1-age/FOAM_LIFETIME,1.5)});
    }
    return active;
  }
  fill(now:number,out:Float32Array):number{
    let n=0;
    for(let i=0;i<FOAM_CAPACITY;i++){
      const s=this.stamps[i];if(!s)continue;
      const age=now-s.born;
      if(age>=FOAM_LIFETIME){this.stamps[i]=null;continue;}
      if(age<0)continue;
      const o=n*4;
      out[o]=s.x;out[o+1]=s.z;out[o+2]=s.r0+s.spread*age;out[o+3]=s.strength*Math.pow(1-age/FOAM_LIFETIME,1.5);
      n++;
    }
    return n;
  }
}
export function foamCenter(x:number,z:number,resolution:number){
  const pixel=FOAM_WORLD_SIZE/resolution;
  return {x: Math.round(x/pixel)*pixel,z: Math.round(z/pixel)*pixel};
}
export class FoamField{
  readonly stamps=new FoamStamps();
  readonly center=new THREE.Vector2();
  private readonly target: THREE.WebGLRenderTarget;
  private readonly scene=new THREE.Scene();
  private readonly camera=new THREE.Camera();
  private readonly geom=new THREE.InstancedBufferGeometry();
  private readonly stamp=new THREE.InstancedBufferAttribute(new Float32Array(FOAM_CAPACITY*4),4).setUsage(THREE.DynamicDrawUsage);
  private readonly clearColor=new THREE.Color();
  private wasEmpty=false;
  private readonly material=new THREE.ShaderMaterial({
    uniforms:{center:{value:this.center}},depthTest:false,depthWrite:false,transparent:true,
    blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendEquation:THREE.MaxEquation,
    blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor,blendEquationAlpha:THREE.MaxEquation,
    vertexShader:`
      attribute vec4 stamp;
      uniform vec2 center;
      varying vec2 localPos; varying float strength;
      void main(){
        localPos=position.xy; strength=stamp.w;
        vec2 p=stamp.xy-center+position.xy*stamp.z;
        gl_Position=vec4(p*(2./96.),0.,1.);
      }
    `,
    fragmentShader:`precision highp float; varying vec2 localPos;varying float strength;
      void main(){float a=(1.-smoothstep(.18,1.,length(localPos)))*strength;gl_FragColor=vec4(a,0.,0.,1.);}`,
  });
  constructor(readonly resolution:512|1024){
    this.target=new THREE.WebGLRenderTarget(resolution,resolution,{
      format:THREE.RedFormat,type:THREE.UnsignedByteType,
      minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,stencilBuffer:false,
      generateMipmaps:false,
    });
    this.target.texture.colorSpace=THREE.NoColorSpace;
    this.geom.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
    this.geom.setIndex([0,1,2,2,1,3]);this.geom.setAttribute('stamp',this.stamp);
    const mesh=new THREE.Mesh(this.geom,this.material);mesh.frustumCulled=false;
    this.scene.add(mesh);
  }
  get texture(){return this.target.texture;}
  render(renderer:THREE.WebGLRenderer,now:number,x:number,z:number){
    const count=this.stamps.fill(now,this.stamp.array as Float32Array);
    if(count===0&&this.wasEmpty)return;
    this.wasEmpty=count===0;
    const c=foamCenter(x,z,this.resolution);
    this.center.set(c.x,c.z);
    this.geom.instanceCount=count;this.stamp.needsUpdate=true;
    const oldTarget=renderer.getRenderTarget(),oldFace=renderer.getActiveCubeFace(),oldMip=renderer.getActiveMipmapLevel(),
      oldColor=renderer.getClearColor(this.clearColor),oldAlpha=renderer.getClearAlpha(),oldAuto=renderer.autoClear;
    try{
      renderer.setRenderTarget(this.target);
      // Target has its own full-size viewport/scissor. Avoid mutating global
      // logical-pixel viewport setters, especially on DPR > 1.
      renderer.autoClear=false;
      renderer.setClearColor(0,0);renderer.clear(true,false,false);
      if(count)renderer.render(this.scene,this.camera);
    }finally{
      renderer.autoClear=oldAuto;
      renderer.setRenderTarget(oldTarget,oldFace,oldMip);
      renderer.setClearColor(oldColor,oldAlpha);
    }
  }
  /** DEV/test readback only. R8 read support varies by WebGL implementation. */
  diagnosticRead(renderer:THREE.WebGLRenderer){
    const oldTarget=renderer.getRenderTarget(),oldFace=renderer.getActiveCubeFace(),oldMip=renderer.getActiveMipmapLevel();
    let copy:THREE.WebGLRenderTarget|undefined,material:THREE.ShaderMaterial|undefined,geometry:THREE.BufferGeometry|undefined;
    let data:Uint8Array,channels=1;
    try{
      renderer.setRenderTarget(this.target);
      const gl=renderer.getContext() as WebGL2RenderingContext,n=this.resolution;
      const supported=gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT)===gl.RED&&
        gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE)===gl.UNSIGNED_BYTE;
      if(supported){
        data=new Uint8Array(n*n);
        renderer.readRenderTargetPixels(this.target,0,0,n,n,data);
      }else{
        channels=4;data=new Uint8Array(n*n*channels);
        copy=new THREE.WebGLRenderTarget(n,n,{depthBuffer:false,stencilBuffer:false});
        copy.texture.colorSpace=THREE.NoColorSpace;
        geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
        material=new THREE.ShaderMaterial({
          uniforms:{source:{value:this.texture}},depthWrite:false,depthTest:false,
          vertexShader:`varying vec2 vUV;void main(){vUV=position.xy*.5+.5;gl_Position=vec4(position,1.);}`,
          fragmentShader:`uniform sampler2D source;varying vec2 vUV;void main(){gl_FragColor=vec4(texture2D(source,vUV).r,0.,0.,1.);}`,
        });
        const scene=new THREE.Scene(),mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;scene.add(mesh);
        renderer.setRenderTarget(copy);renderer.render(scene,this.camera);
        renderer.readRenderTargetPixels(copy,0,0,n,n,data);
      }
      let nonzero=0,max=0,centerNonzero=0;
      const r=this.resolution*.25;
      for(let i=0;i<n*n;i++){
        const value=data[i*channels];
        if(value){
          nonzero++;max=Math.max(max,value);
          if(Math.hypot(i%n-n*.5,Math.floor(i/n)-n*.5)<=r)centerNonzero++;
        }
      }
      return {nonzero,max,centerNonzero};
    }finally{
      renderer.setRenderTarget(oldTarget,oldFace,oldMip);
      copy?.dispose();geometry?.dispose();material?.dispose();
    }
  }
  dispose(){this.target.dispose();this.geom.dispose();this.material.dispose();this.stamps.clear();}
}
