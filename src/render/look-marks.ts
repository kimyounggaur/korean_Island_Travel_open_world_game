import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Points, Scene, ShaderMaterial } from 'three';
import { isPostTarget, SRGB_TO_LINEAR_GLSL } from './gfx/post-chain';
type P={x:number;y:number;z:number};
type Mark={at:P;read:boolean;soft:boolean};
const vert=`
attribute float read; attribute float soft;
varying float vRead; varying float vSoft;
void main(){vRead=read;vSoft=soft;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_PointSize=read>0.5?11.0:24.0;}
`;
const frag=`
varying float vRead; varying float vSoft;
uniform float night,uPostLinear;
${SRGB_TO_LINEAR_GLSL}
void main(){float r=length(gl_PointCoord-.5);
float a=vRead>0.5?1.0-smoothstep(.27,.39,r):smoothstep(.28,.33,r)*(1.0-smoothstep(.41,.47,r));
if(a<.01)discard;
vec3 col=vec3(.98,.90,.71);if(uPostLinear>0.5)col=gfxLinear(col);
gl_FragColor=vec4(col,a*(vSoft>0.5?.38:.93)*(1.0-night*.42));}
`;
/** One point draw instead of separate geometries/materials per marker. */
export class LookMarks {
  private readonly geo=new BufferGeometry();
  private readonly mat=new ShaderMaterial({vertexShader:vert,fragmentShader:frag,uniforms:{night:{value:0},uPostLinear:{value:0}},transparent:true,depthTest:false,depthWrite:false});
  private readonly points=new Points(this.geo,this.mat);
  private readonly feet?:Mesh;
  private readonly positions=new Float32Array(6*3);
  private readonly reads=new Float32Array(6);
  private readonly soft=new Float32Array(6);
  constructor(private readonly scene:Scene,foot?:P){
    this.geo.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    this.geo.setAttribute('read',new Float32BufferAttribute(this.reads,1));
    this.geo.setAttribute('soft',new Float32BufferAttribute(this.soft,1));
    this.geo.setDrawRange(0,0);this.points.frustumCulled=false;this.points.renderOrder=8;this.points.name='village-look-marks';
    this.points.onBeforeRender=(renderer)=>{this.mat.uniforms.uPostLinear.value=Number(isPostTarget(renderer.getRenderTarget()));};
    scene.add(this.points);
    if(foot){
      const v:number[]=[];
      // 8 alternating sets of three toe triangles, placed within a small
      // flat/dry validated disk around the centre marker.
      for(let i=0;i<8;i++){
        const x=foot.x+(i%2?-.16:.16),z=foot.z-.6+i*.16,y=foot.y+.026;
        for(const angle of [-.58,0,.58]){
          const a=x+Math.sin(angle)*.08,b=z+Math.cos(angle)*.08;
          v.push(x-.018,y,z,x+.018,y,z,a,y,b);
        }
      }
      const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(v,3));
      this.feet=new Mesh(geo,new MeshBasicMaterial({color:0x917858,transparent:true,opacity:.7,depthWrite:false,side:2,forceSinglePass:true}));
      this.feet.name='village-look-footprints';scene.add(this.feet);
    }
    this.hide();
  }
  show(marks:readonly Mark[],night:boolean,_calm:boolean,feet:boolean){
    marks.slice(0,6).forEach((m,i)=>{
      this.positions.set([m.at.x,m.at.y,m.at.z],i*3);this.reads[i]=m.read?1:0;this.soft[i]=m.soft?1:0;
    });
    // Float32BufferAttribute may copy the array; explicitly update its view.
    (this.geo.getAttribute('position').array as Float32Array).set(this.positions);
    (this.geo.getAttribute('read').array as Float32Array).set(this.reads);
    (this.geo.getAttribute('soft').array as Float32Array).set(this.soft);
    for(const key of ['position','read','soft'])this.geo.getAttribute(key).needsUpdate=true;
    this.geo.setDrawRange(0,Math.min(6,marks.length));this.mat.uniforms.night.value=night?1:0;
    this.points.visible=marks.length>0;
    if(this.feet)this.feet.visible=feet;
  }
  hide(){this.points.visible=false;if(this.feet)this.feet.visible=false;}
  dispose(){this.scene.remove(this.points);this.geo.dispose();this.mat.dispose();if(this.feet){this.scene.remove(this.feet);this.feet.geometry.dispose();(this.feet.material as MeshBasicMaterial).dispose();}}
}
