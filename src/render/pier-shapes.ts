import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER_PROP_IDS, type PierPropId, type Placement, type Scenery } from '../world/coastal-plan';
import { tideMaterial } from './model-library';
import { fenderMaterial } from './fender-material';
import type { SeaUniforms } from './sea-scene';

const C={rubber:0x323b3c,steel:0x71858a,cream:0xf4e5c8,teal:0x2e8287,orange:0xe86835,hemp:0xc29b6a,wood:0xb18760,dark:0x6f5039};
type Geo = THREE.BufferGeometry;
export const twistedRamp = (p: Placement) => !!p.ramp &&
  (p.ramp.fixed || Math.abs(p.ramp.nearLeft-p.ramp.nearRight)>1e-6 || Math.abs(p.ramp.farLeft-p.ramp.farRight)>1e-6);

/** GLB origin/scales plus shear in local ramp direction. A planar ramp has
 * identical support and rendered height at both ends without a raised seam. */
export function placementMatrix(p: Placement): THREE.Matrix4 {
  const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),p.yaw);
  const m=new THREE.Matrix4().compose(new THREE.Vector3(p.x,p.y,p.z),rot,new THREE.Vector3(p.sx,p.sy,p.sz));
  if(p.ramp) {
    const r=p.ramp,dy=(r.farLeft+r.farRight-r.nearLeft-r.nearRight)/2;
    m.multiply(new THREE.Matrix4().set(1,0,0,0,0,1,dy/p.sy,0,0,0,1,0,0,0,0,1));
  }
  return m;
}
function paint(g:Geo,color:number):Geo {
  const c=new THREE.Color(color),a=new Float32Array(g.attributes.position.count*3);
  for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}
  g.setAttribute('color',new THREE.BufferAttribute(a,3));return g;
}
function box(x:number,y:number,z:number,w:number,h:number,l:number,col:number):Geo {
  return paint(new THREE.BoxGeometry(w,h,l).translate(x,y,z),col);
}
function merge(parts:Geo[]):Geo {
  const out=mergeGeometries(parts)!;parts.forEach(g=>g.dispose());return out;
}
function simpleGeometry(id:PierPropId):Geo{
  const q:Geo[]=[];
  switch(id){
    case 'pier_fender':return box(0,-.6,.1,.42,1.2,.20,C.rubber);
    case 'pier_ladder':
      for(const x of [-.30,.30])q.push(box(x,-1.1,.08,.075,3.2,.10,C.steel));
      for(let i=0;i<10;i++)q.push(box(0,-2.55+i*.267,.08,.60,.055,.07,C.steel));
      break;
    case 'pier_lifebuoy':return paint(new THREE.TorusGeometry(.295,.08,6,16),C.orange);
    case 'pier_rope':return paint(new THREE.TorusGeometry(.245,.05,4,16).rotateX(-Math.PI/2).scale(1,1,.84).translate(0,.06,0),C.hemp);
    case 'pier_sign':
      for(const x of [-.57,.57])q.push(box(x,.59,0,.12,1.18,.12,C.dark));
      q.push(box(0,1.34,0,1.4,1.02,.16,C.teal),box(0,1.34,.081,1.22,.84,.02,C.cream));break;
    case 'pier_lamp':
      q.push(paint(new THREE.CylinderGeometry(.064,.064,2.96,6).translate(0,1.48,0),C.steel));
      q.push(box(0,3.12,0,.27,.31,.27,C.cream),box(0,3.32,0,.48,.16,.48,C.teal));break;
    case 'pier_tide_post':
      q.push(box(0,0,0,.20,10,.20,C.cream));
      for(let y=-4.75;y<5;y+=1)q.push(box(0,y,0,.202,.46,.202,y<0?C.dark:C.teal));
      break;
    case 'pier_ramp':
      for(let i=0;i<10;i++)q.push(box(-.9+.2*i,-.08,.5,.20,.16,1,i%2?C.wood:0xbc946d));
      break;
  }
  return merge(q);
}

/** Exact last metre. Its diagonal runs from near-right to far-left, matching
 * rampY. These support triangles are retained on model failure and success. */
export function twistedGeometry(p:Placement):Geo {
  const r=p.ramp!;
  const f={x:Math.sin(p.yaw),z:Math.cos(p.yaw)},right={x:Math.cos(p.yaw),z:-Math.sin(p.yaw)};
  const corners=[[-1,0,r.nearLeft],[0,0,r.nearCenter],[1,0,r.nearRight],[-1,p.sz,r.farLeft],[0,p.sz,r.farCenter],[1,p.sz,r.farRight]];
  const points=corners.map(([x,z,y])=>[p.x+x*right.x+z*f.x,y,p.z+x*right.z+z*f.z]);
  points.push(...points.map(([x,y,z])=>[x,y-.16,z]));
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));
  g.setIndex([0,3,1,1,3,4,1,4,2,2,4,5, 6,7,9,7,10,9,7,8,10,8,11,10, 0,1,6,1,7,6,1,2,7,2,8,7,3,9,4,4,9,10,4,10,5,5,10,11,0,6,3,3,6,9,2,5,8,5,11,8]);
  g.computeVertexNormals();return paint(g,C.wood);
}

/** Model-specific fallback meshes. Only the same named group is replaced
 * when its model arrives; the authoritative deformed ramp end stays put. */
export function makePierShapes(scenery:Scenery, sea?:SeaUniforms):THREE.Group {
  const root=new THREE.Group();root.name='pier-remaster-fallback';
  for(const id of PIER_PROP_IDS){
    const entries=scenery[id].filter(p=>!twistedRamp(p));
    if(!entries.length)continue;
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82});
    if(sea && id==='pier_fender')fenderMaterial(mat,sea);
    else if(sea && ['pier_ladder','pier_tide_post'].includes(id))tideMaterial(mat,sea);
    const mesh=new THREE.InstancedMesh(simpleGeometry(id),mat,entries.length);
    mesh.name=id;mesh.castShadow=mesh.receiveShadow=true;
    entries.forEach((p,i)=>mesh.setMatrixAt(i,placementMatrix(p)));
    mesh.instanceMatrix.needsUpdate=true;root.add(mesh);
  }
  const fixed:Geo[]=[];
  const supports:Geo[]=[];
  for(const p of scenery.pier_ramp){
    if(twistedRamp(p))fixed.push(twistedGeometry(p));
    // Leave the final terrain-following plate attached; supports are outside
    // the traversal surface and remain even when the web model loads.
    const r=p.ramp;if(!r)continue;
    const top=(r.nearLeft+r.nearRight+r.farLeft+r.farRight)/4-.16;
    if(top-r.bottom>.32){
      const x=p.x+Math.sin(p.yaw)*p.sz/2,z=p.z+Math.cos(p.yaw)*p.sz/2;
      const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),p.yaw);
      for(const t of [-.78,.78]){
        const g=box(0,(top-r.bottom)/2,0,.16,top-r.bottom,.18,C.dark);
        g.translate(t,0,0).applyQuaternion(q).translate(x,r.bottom,z);
        // BoxGeometry attributes agree with other support boxes. Keep twisted
        // triangles separate because they intentionally have no UVs.
        supports.push(g);
      }
    }
  }
  if(supports.length){
    const supportsMesh=new THREE.Mesh(merge(supports),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86}));
    supportsMesh.name='pier-ramp-support';supportsMesh.receiveShadow=true;root.add(supportsMesh);
  }
  if(fixed.length){
    const mesh=new THREE.Mesh(merge(fixed),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82,side:THREE.DoubleSide}));
    mesh.name='pier-ramp-fixed';mesh.receiveShadow=true;root.add(mesh);
  }
  return root;
}

/** A low-cost batch of physical wake rings and warm lamp glow. These are
 * scenery, not navigation indicators, and are also visible in photos. */
export class PierWaterLights {
  readonly group=new THREE.Group();
  private readonly foam:THREE.InstancedMesh;
  private readonly lamps:THREE.InstancedMesh;
  private readonly dummy=new THREE.Object3D();
  constructor(private readonly scenery:Scenery, private readonly uniforms:SeaUniforms){
    this.group.name='pier-water-lights';
    this.foam=new THREE.InstancedMesh(new THREE.RingGeometry(.19,.26,12).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({color:0xe9f4ef,transparent:true,opacity:.32,depthWrite:false,side:THREE.DoubleSide}),Math.max(1,scenery.pier_pile.length+scenery.pier_tide_post.length));
    this.foam.name='pier-foam';this.foam.frustumCulled=false;
    this.foam.renderOrder=3;this.foam.count=0;
    this.lamps=new THREE.InstancedMesh(new THREE.SphereGeometry(.16,8,5),
      new THREE.MeshBasicMaterial({color:0xffd489,transparent:true,opacity:.9,depthWrite:false}),Math.max(1,scenery.pier_lamp.length));
    this.lamps.name='pier-lamp-glow';this.lamps.frustumCulled=false;this.lamps.count=0;
    if(scenery.pier_ladder.length || scenery.pier_tide_post.length)this.group.add(this.foam);
    if(scenery.pier_lamp.length)this.group.add(this.lamps);
  }
  update(camera:THREE.Vector3){
    const y=this.uniforms.uWater.value;
    let n=0;
    for(const p of this.scenery.pier_pile){
      if(y>=p.y+p.sy||y<=p.y+.03||Math.hypot(camera.x-p.x,camera.z-p.z)>28||
        !this.scenery.pier_ladder.some(l=>Math.hypot(l.x-p.x,l.z-p.z)<4))continue;
      this.dummy.position.set(p.x,y+.025,p.z);this.dummy.updateMatrix();
      this.foam.setMatrixAt(n++,this.dummy.matrix);
    }
    for(const p of this.scenery.pier_tide_post){
      if(y>5||y<Math.max(-5,p.groundY??-5)+.03||Math.hypot(camera.x-p.x,camera.z-p.z)>28)continue;
      this.dummy.position.set(p.x,y+.025,p.z);this.dummy.updateMatrix();
      this.foam.setMatrixAt(n++,this.dummy.matrix);
    }
    this.foam.count=n;this.foam.instanceMatrix.needsUpdate=true;
    n=0;
    if(this.uniforms.uLight.value<.65)for(const p of this.scenery.pier_lamp){
      if(Math.hypot(camera.x-p.x,camera.z-p.z)>95)continue;
      this.dummy.position.set(p.x,p.y+3.12,p.z);this.dummy.updateMatrix();this.lamps.setMatrixAt(n++,this.dummy.matrix);
    }
    this.lamps.count=n;this.lamps.instanceMatrix.needsUpdate=true;
  }
  dispose(){for(const m of [this.foam,this.lamps]){m.geometry.dispose();(m.material as THREE.Material).dispose();m.dispose();}this.group.removeFromParent();}
}
