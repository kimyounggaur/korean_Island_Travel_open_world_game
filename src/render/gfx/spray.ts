import * as THREE from 'three';

export type SprayCapacity=128|384;
export interface SprayInput{
  time:number;dt:number;x:number;z:number;y:number;heading:number;speed:number;slope:number;
  aboard:boolean;calm:boolean;lowEffects:boolean;fast:boolean;drawHeight:number;
}
export interface SprayLightUniforms { uLight:{value:number};uSun:{value:THREE.Vector3};uHdr:{value:number} }
export interface SprayParticle{ x:number;y:number;z:number;vx:number;vy:number;vz:number;born:number;mist:boolean;size:number }
const clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function sprayRate(speed:number,slope:number,fast:boolean){
  speed=Math.abs(speed);
  return speed<=3?0:46*clamp(speed/8)**2*clamp(.35+10*Math.max(slope,0),0,2)*(fast?1.8:1);
}
export const sprayLifetime=(mist:boolean)=>mist?1.6:.9;
export function sprayPosition(p:SprayParticle,time:number){
  const age=time-p.born;
  return {x:p.x+p.vx*age,y:p.y+p.vy*age-.5*(p.mist?1.2:9.8)*age*age,z:p.z+p.vz*age};
}
/** Fixed seed, bounded ring; GPU performs integration from birth attributes. */
export class SprayParticles{
  readonly ring:(SprayParticle|null)[];
  private head=0;private seed=0x99743287;private carry=0;
  constructor(readonly capacity:SprayCapacity){this.ring=Array(capacity).fill(null);}
  private random(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296;}
  clear(){this.ring.fill(null);this.head=0;this.carry=0;this.seed=0x99743287;}
  count(time:number){return this.ring.filter(p=>p&&time>=p.born&&time-p.born<sprayLifetime(p.mist)).length;}
  update(input:SprayInput,write?:(i:number,p:SprayParticle)=>void){
    if(!input.aboard||input.calm||input.lowEffects||input.dt>.25||input.dt<0){this.clear();return;}
    if(!input.dt)return;
    const rate=sprayRate(input.speed,input.slope,input.fast);
    const amount=rate*input.dt+this.carry,n=Math.floor(amount);this.carry=amount-n;
    for(let i=0;i<n;i++){
      const side=this.random()<.5?-1:1, mist=this.random()<.3,
        f=Math.sin(input.heading),g=Math.cos(input.heading),
        lateral=side*(1.2+1.4*this.random()), vertical=1.6+1.8*this.random(), forward=.35*Math.abs(input.speed);
      const p={x:input.x+3*f+.9*side*g,z:input.z+3*g-.9*side*f,y:input.y+.05,
        vx:forward*f+lateral*g,vy:vertical,vz:forward*g-lateral*f,born:input.time-input.dt+input.dt*(i+1)/Math.max(1,n),
        size:mist?.28:.085,mist};
      const slot=this.head;this.ring[slot]=p;write?.(slot,p);this.head=(this.head+1)%this.capacity;
    }
  }
}

export class Spray{
  readonly points:THREE.Points;
  readonly particles:SprayParticles;
  private readonly geometry=new THREE.BufferGeometry();
  private readonly origins:THREE.BufferAttribute;
  private readonly motion:THREE.BufferAttribute;
  private readonly birth:THREE.BufferAttribute;
  private readonly mat:THREE.ShaderMaterial;
  private wasActive=false;
  constructor(readonly capacity:SprayCapacity,light?:SprayLightUniforms,maxPoint=64){
    this.particles=new SprayParticles(capacity);
    this.origins=new THREE.BufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage);
    this.motion=new THREE.BufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage);
    this.birth=new THREE.BufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position',this.origins);this.geometry.setAttribute('velocity',this.motion);this.geometry.setAttribute('birth',this.birth);
    this.mat=new THREE.ShaderMaterial({
      uniforms:{uTime:{value:0},uDrawH:{value:720},uMaxPoint:{value:maxPoint},uLight:light?.uLight??{value:1},
        uSun:light?.uSun??{value:new THREE.Vector3(0,1,0)},uHdr:light?.uHdr??{value:0}},
      transparent:true,depthWrite:false,depthTest:true,
      vertexShader:`
        attribute vec3 velocity,birth;
        uniform float uTime,uDrawH,uMaxPoint;
        varying float age01,misty;varying vec3 viewDir;
        void main(){
          float age=uTime-birth.x;
          misty=birth.y; float life=mix(.9,1.6,misty);age01=age/life;
          vec3 p=position+velocity*age+vec3(0.,-.5*mix(9.8,1.2,misty)*age*age,0.);
          viewDir=normalize(cameraPosition-p);
          vec4 v=modelViewMatrix*vec4(p,1.);
          if(age<0.||age>=life||birth.z<=0.||v.z>=-.01){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
          gl_Position=projectionMatrix*v;
          float ceiling=max(1.,min(uMaxPoint,64.*uDrawH/720.));
          gl_PointSize=clamp(birth.z*(1.+misty*age)*projectionMatrix[1][1]*uDrawH/(-2.*v.z),min(2.,ceiling),ceiling);
        }
      `,
      fragmentShader:`
        precision highp float;varying float age01,misty;varying vec3 viewDir;
        uniform vec3 uSun;uniform float uLight,uHdr;
        void main(){
          float r=length(gl_PointCoord-.5)*2.;
          float alpha=mix(1.-smoothstep(.55,1.,r),1.-smoothstep(0.,1.,r),misty);
          alpha*=mix(.72,.24,misty)*(1.-age01)*(1.-age01);
          if(alpha<.002)discard;
          float back=1.+2.2*pow(max(dot(viewDir,-uSun),0.),8.);
          vec3 c=vec3(.90,.97,.96)*uLight*back;
          gl_FragColor=vec4(c,alpha);
          #include <colorspace_fragment>
        }
      `,
    });
    this.points=new THREE.Points(this.geometry,this.mat);this.points.frustumCulled=false;this.points.renderOrder=5;this.points.visible=false;
  }
  update(input:SprayInput){
    const disabled=!input.aboard||input.calm||input.lowEffects||input.dt>.25||input.dt<0;
    if(disabled){if(this.wasActive)this.clear();return;}
    this.wasActive=true;
    let changed=false;
    this.particles.update(input,(i,p)=>{
      this.origins.setXYZ(i,p.x,p.y,p.z);this.motion.setXYZ(i,p.vx,p.vy,p.vz);this.birth.setXYZ(i,p.born,p.mist?1:0,p.size);
      changed=true;
    });
    if(changed){this.origins.needsUpdate=this.motion.needsUpdate=this.birth.needsUpdate=true;}
    this.mat.uniforms.uTime.value=input.time;this.mat.uniforms.uDrawH.value=input.drawHeight;
    this.points.visible=this.particles.count(input.time)>0;
  }
  clear(){
    this.particles.clear();this.birth.array.fill(0);this.birth.needsUpdate=true;this.points.visible=false;this.wasActive=false;
  }
  dispose(){this.geometry.dispose();this.mat.dispose();this.clear();}
}
