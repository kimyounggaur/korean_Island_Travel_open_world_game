import * as THREE from 'three';
import type { Heightfield } from '../../world/heightfield';
import type { SeaUniforms } from '../sea-scene';
import { proxyTerrain } from './far-shadow';

export const MIRROR_LAYER=2;
export const MIRROR_MAX_CALLS=20;
export const MIRROR_MAX_TRIANGLES=26000;
const MIRROR_DISTANCE=300;
const _eye=new THREE.Vector3(),_rot=new THREE.Matrix4(),_fwd=new THREE.Vector3(),_up=new THREE.Vector3(),_reflected=new THREE.Vector3(),_plane=new THREE.Plane(),_normal=new THREE.Vector3(0,1,0),_coplanar=new THREE.Vector3(),_clip=new THREE.Vector4(),_q=new THREE.Vector4(),_instMat=new THREE.Matrix4(),_box=new THREE.Box3(),_worldPoint=new THREE.Vector3();
export interface MirrorUniforms {
  uMirror:{value:THREE.Texture|null};
  uMirrorMat:{value:THREE.Matrix4};
  uMirrorK:{value:number};
}
type HeightSource=Pick<Heightfield,'size'|'heightAt'>;
/** World-space reflection about the still-water plane. Never move a gameplay mesh. */
export function reflectWater(p:THREE.Vector3,water:number):THREE.Vector3{
  return new THREE.Vector3(p.x,2*water-p.y,p.z);
}
export function mirrorSize(w:number,h:number,touch:boolean):[number,number]{
  const scale=touch?.35:.5;
  return [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))];
}
/** Reflected view and oblique near plane follow Three r180 Reflector.js.
 * projected UV is built using the unmodified camera projection as in Reflector. */
export function reflectCamera(main:THREE.PerspectiveCamera,mirror:THREE.PerspectiveCamera,water:number):THREE.Matrix4|null{
  main.updateMatrixWorld(true);
  const eye=main.getWorldPosition(_eye);
  if(eye.y<=water+1e-4)return null;
  _rot.extractRotation(main.matrixWorld);
  _fwd.set(0,0,-1).applyMatrix4(_rot);
  _up.set(0,1,0).applyMatrix4(_rot);_up.y=-_up.y;
  mirror.position.set(eye.x,2*water-eye.y,eye.z);mirror.up.copy(_up);
  _reflected.set(eye.x+_fwd.x,2*water-(eye.y+_fwd.y),eye.z+_fwd.z);
  mirror.lookAt(_reflected);
  mirror.near=main.near;mirror.far=main.far;
  mirror.updateMatrixWorld(true);mirror.projectionMatrix.copy(main.projectionMatrix);
  const texMatrix=new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1)
    .multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
  _coplanar.set(0,water,0);
  _plane.setFromNormalAndCoplanarPoint(_normal,_coplanar).applyMatrix4(mirror.matrixWorldInverse);
  _clip.set(_plane.normal.x,_plane.normal.y,_plane.normal.z,_plane.constant);
  const e=mirror.projectionMatrix.elements;
  _q.set((Math.sign(_clip.x)+e[8])/e[0],(Math.sign(_clip.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
  const denom=_clip.dot(_q);
  if(Math.abs(denom)<1e-8)return null;
  _clip.multiplyScalar(2/denom);
  e[2]=_clip.x;e[6]=_clip.y;e[10]=_clip.z+1-.003;e[14]=_clip.w;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  return texMatrix;
}
/** Only major port structures. The whitelist excludes trees, foam, posts, ropes,
 * small details and decoration. LOD names match CoastalBatches and mapped art. */
export function isMirrorFacility(name:string):boolean{
  return /^(?:pier[-_]decks?(?:-|$)|breakwater[-_](?:cap|caps|armor)(?:-|$)|harbor[-_](?:solid|lights?)(?:-|$)|dj-asset-(?:pier|(?:pier[-_])?deck)(?:-|$)|dj-asset-(?:harbor[-_])?light(?:-|$)|dj-asset-breakwater(?:-|$))/i.test(name);
}
function matrixForInstance(mesh:THREE.InstancedMesh,i:number):THREE.Matrix4{
  mesh.getMatrixAt(i,_instMat);
  return new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld,_instMat);
}
interface Cost { calls:number; triangles:number }
function meshCost(m:THREE.Mesh):Cost{
  const g=m.geometry;
  const mats=Array.isArray(m.material)?m.material:[m.material];
  // Transmission causes an implicit extra scene pass, outside the mirror budget.
  if(mats.some(mat=>((mat as THREE.MeshPhysicalMaterial).transmission??0)>0))return {calls:0,triangles:0};
  const range=g.drawRange;
  const max=g.index?.count??g.attributes.position?.count??0;
  const count=Math.max(0,Math.min(range.count,max-range.start));
  if(!count)return {calls:0,triangles:0};
  let calls=0,triangles=0;
  function add(material:THREE.Material|undefined,n:number){
    if(!material?.visible||n<=0)return;
    const repeats=material.transparent&&material.side===THREE.DoubleSide&&!material.forceSinglePass?2:1;
    calls+=repeats;triangles+=Math.floor(n/3)*repeats;
  }
  if(Array.isArray(m.material)){
    for(const group of g.groups){
      const start=Math.max(group.start,range.start),end=Math.min(group.start+group.count,range.start+count);
      add(mats[group.materialIndex??0],end-start);
    }
  }else add(mats[0],count);
  return {calls,triangles};
}
interface Selection {mesh:THREE.Mesh; instance?:number; matrix?:THREE.Matrix4; distance:number; cost:Cost}
function squareDistance(g:THREE.BufferGeometry,mat:THREE.Matrix4,point:THREE.Vector3):number{
  if(!g.boundingBox)g.computeBoundingBox();
  if(!g.boundingBox)return Infinity;
  const d=_box.copy(g.boundingBox).applyMatrix4(mat).distanceToPoint(point);
  return d*d;
}
/** A conservative bound: reserve a draw for terrain and choose nearest eligible geometry
 * within the remaining calls/triangles. Instanced groups are split into nearby instances. */
export function mirrorSelection(scene:THREE.Scene,point:THREE.Vector3,boat?:THREE.Object3D,candidates?:readonly THREE.Object3D[]):{selected:Selection[];boatProxy:boolean;boatLod?:THREE.Object3D;cost:Cost}{
  const facilities:Selection[]=[],boatMeshes:Selection[]=[];
  const boatSet=new Set<THREE.Object3D>();boat?.traverse(o=>boatSet.add(o));
  const boatLod=boat?.getObjectByName('LOD2');
  const roots=candidates?new Set(candidates):undefined;
  const addMesh=(mesh:THREE.Mesh,dest:Selection[],ownBoat=false)=>{
    if(!mesh.isMesh||mesh.layers.mask===(1<<MIRROR_LAYER)||!mesh.geometry?.attributes.position||
      (mesh as THREE.SkinnedMesh).isSkinnedMesh)return;
    const cost=meshCost(mesh);
    if(cost.calls===0)return;
    const inst=mesh as THREE.InstancedMesh;
    if(inst.isInstancedMesh){
      for(let i=0;i<inst.count;i++){
        const mat=matrixForInstance(inst,i),d=squareDistance(mesh.geometry,mat,point);
        if(ownBoat||d<=MIRROR_DISTANCE**2)dest.push({mesh,instance:i,matrix:mat,distance:d,cost});
      }
    }else{
      const d=squareDistance(mesh.geometry,mesh.matrixWorld,point);
      if(ownBoat||d<=MIRROR_DISTANCE**2)dest.push({mesh,distance:d,cost});
    }
  };
  scene.traverseVisible(o=>{
    if(boatSet.has(o))return;
    for(let p:THREE.Object3D|null=o;p&&p!==scene;p=p.parent){
      if((roots?.has(p))||isMirrorFacility(p.name)){addMesh(o as THREE.Mesh,facilities);break;}
    }
  });
  if(boat?.visible){
    // The shipped boat's animated LOD2 costs at most eight draws / 230 triangles.
    // Keep current near/medium geometry out of the mirror while retaining its
    // actual survey/hydrofoil form (child visibility/animation are preserved).
    if(boatLod){
      const collect=(o:THREE.Object3D,root=false)=>{
        if(!root&&!o.visible)return;
        addMesh(o as THREE.Mesh,boatMeshes,true);
        for(const child of o.children)collect(child);
      };
      // Runtime mooring fittings add four meshes directly to LOD2. Keep the
      // shipped low-detail form (including its animated flag), rather than
      // exceeding the mirror budget and replacing the whole ship with a box.
      const formParts=boatLod.children.filter(c=>/^(Launch2|Survey2|Hydrofoil2)$/.test(c.name));
      if(formParts.length)for(const part of formParts)collect(part);
      else collect(boatLod,true);
    }else boat.traverseVisible(o=>addMesh(o as THREE.Mesh,boatMeshes,true));
  }
  const selected:Selection[]=[],cost:Cost={calls:1,triangles:2*95*95};
  const boatCost=boatMeshes.reduce((c,x)=>({calls:c.calls+x.cost.calls,triangles:c.triangles+x.cost.triangles}),{calls:0,triangles:0});
  // Unexpected/custom models still get a low triangle silhouette with exact world transform.
  const boatProxy=!!boat&&boat.visible&&(boatCost.calls>8||boatCost.triangles>3500||boatCost.calls===0);
  if(boatProxy){cost.calls+=2;cost.triangles+=64;}
  else for(const item of boatMeshes){selected.push(item);cost.calls+=item.cost.calls;cost.triangles+=item.cost.triangles;}
  for(const item of facilities.sort((a,b)=>a.distance-b.distance)){
    if(cost.calls+item.cost.calls>MIRROR_MAX_CALLS||cost.triangles+item.cost.triangles>MIRROR_MAX_TRIANGLES)continue;
    selected.push(item);cost.calls+=item.cost.calls;cost.triangles+=item.cost.triangles;
  }
  return {selected,boatProxy,boatLod:boat?.visible&&!boatProxy?boatLod:undefined,cost};
}

function makeTarget(w:number,h:number):THREE.WebGLRenderTarget{
  const rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.UnsignedByteType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:true});
  rt.texture.colorSpace=THREE.SRGBColorSpace;return rt;
}

/** Restricted reflection pass. Original layer masks and all renderer state are restored
 * in finally, and the texture/matrix pair is valid only once it has been drawn. */
export class SeaMirror{
  readonly uniforms:MirrorUniforms={uMirror:{value:null},uMirrorMat:{value:new THREE.Matrix4()},uMirrorK:{value:0}};
  readonly camera=new THREE.PerspectiveCamera();
  private readonly terrain:THREE.Mesh;
  private target=makeTarget(1,1);
  private readonly proxyRoot=new THREE.Group();
  private readonly proxyMeshes:THREE.Mesh[]=[];
  private readonly boatProxy=new THREE.Group();
  private readonly boatGeometry=new THREE.BoxGeometry(1,1,1);
  private readonly hullGeometry=new THREE.BoxGeometry(2.3,.8,6.2,1,1,4);
  private readonly hullMaterial=new THREE.MeshLambertMaterial({color:0xf4efe4});
  private readonly cabMaterial=new THREE.MeshLambertMaterial({color:0x2a6f7d});
  private readonly clearScratch=new THREE.Color();
  private readonly masks=new Map<THREE.Object3D,number>();
  private busy=false;
  disposed=false;
  failed=false;
  updates=0;
  cost:Cost={calls:0,triangles:0};
  selectedNames:string[]=[];
  constructor(private readonly renderer:THREE.WebGLRenderer,private readonly scene:THREE.Scene,hf:HeightSource,terrainMaterial:THREE.Material,private readonly U:SeaUniforms){
    this.camera.layers.set(MIRROR_LAYER);
    this.terrain=new THREE.Mesh(proxyTerrain(hf,96),terrainMaterial);this.terrain.layers.set(MIRROR_LAYER);this.terrain.frustumCulled=false;
    this.terrain.name='gfx-mirror-terrain';
    const hp=this.hullGeometry.attributes.position;
    for(let i=0;i<hp.count;i++){
      const x=hp.getX(i),y=hp.getY(i),z=hp.getZ(i);
      const bow=THREE.MathUtils.smoothstep(-z,.4,3.1);
      hp.setXYZ(i,x*(1-.86*bow)*(y<0?.72:1),y+bow*(y>0?.28:.08),z);
    }
    this.hullGeometry.computeVertexNormals();
    const hull=new THREE.Mesh(this.hullGeometry,this.hullMaterial);hull.position.y=.18;
    const cab=new THREE.Mesh(this.boatGeometry,this.cabMaterial);cab.scale.set(1.6,1.1,1.8);cab.position.set(0,1.05,1);
    this.boatProxy.add(hull,cab);
    this.boatProxy.traverse(o=>o.layers.set(MIRROR_LAYER));
    this.boatProxy.matrixAutoUpdate=false;this.boatProxy.visible=false;
    this.proxyRoot.add(this.boatProxy);this.proxyRoot.layers.set(MIRROR_LAYER);
    this.scene.add(this.terrain,this.proxyRoot);
  }
  resize(w:number,h:number,touch:boolean){
    const [width,height]=mirrorSize(w,h,touch);
    if(this.target.width===width&&this.target.height===height)return;
    this.target.setSize(width,height);this.uniforms.uMirrorK.value=0;this.uniforms.uMirror.value=null;
  }
  private setProxy(item:Selection,index:number){
    let mesh=this.proxyMeshes[index];
    if(!mesh){
      mesh=new THREE.Mesh(item.mesh.geometry,item.mesh.material);
      mesh.layers.set(MIRROR_LAYER);mesh.matrixAutoUpdate=false;
      this.proxyMeshes[index]=mesh;this.proxyRoot.add(mesh);
    }
    mesh.geometry=item.mesh.geometry;mesh.material=item.mesh.material;
    mesh.matrix.copy(item.matrix!);mesh.matrixWorldNeedsUpdate=true;mesh.visible=true;
  }
  update(main:THREE.PerspectiveCamera,water:number,boat?:THREE.Object3D,candidates?:readonly THREE.Object3D[]):boolean{
    if(this.busy||this.disposed||this.failed)return false;
    const matrix=reflectCamera(main,this.camera,water);
    if(!matrix){this.uniforms.uMirrorK.value=0;return false;}
    const r=this.renderer,scene=this.scene;
    const previousTarget=r.getRenderTarget(),face=r.getActiveCubeFace(),mip=r.getActiveMipmapLevel(),previousBg=scene.background,
      clear=r.getClearColor(this.clearScratch),alpha=r.getClearAlpha(),previousLin=this.U.uLin.value,shadow=r.shadowMap.autoUpdate,
      shadowNeeds=r.shadowMap.needsUpdate,previousXr=r.xr.enabled,previousAuto=r.autoClear,previousClearColor=r.autoClearColor,previousClearDepth=r.autoClearDepth;
    const masks=this.masks;masks.clear();
    const add=(o:THREE.Object3D)=>{if(!masks.has(o))masks.set(o,o.layers.mask);o.layers.enable(MIRROR_LAYER);};
    const remove=(o:THREE.Object3D)=>{if(!masks.has(o))masks.set(o,o.layers.mask);o.layers.disable(MIRROR_LAYER);};
    let boatLod:THREE.Object3D|undefined,formerBoatLodVisible=false;
    this.busy=true;
    try{
      scene.updateMatrixWorld(true);
      const selection=mirrorSelection(scene,main.getWorldPosition(_worldPoint),boat,candidates);
      boatLod=selection.boatLod;
      if(boatLod){formerBoatLodVisible=boatLod.visible;boatLod.visible=true;}
      this.cost=selection.cost;
      this.selectedNames=selection.selected.map(x=>x.mesh.name||x.mesh.parent?.name||'boat');
      if(selection.boatProxy)this.selectedNames.unshift('own-boat-proxy');
      // If another system uses layer 2, exclude it during this pass only.
      scene.traverse(o=>{if(o===this.terrain||o===this.proxyRoot||o.parent===this.proxyRoot||o.parent===this.boatProxy)return;if(o.layers.isEnabled(MIRROR_LAYER))remove(o);if((o as THREE.Light).isLight)add(o);});
      this.proxyMeshes.forEach(mesh=>mesh.visible=false);
      let index=0;
      for(const item of selection.selected){
        if(item.instance!==undefined)this.setProxy(item,index++);
        else add(item.mesh);
      }
      this.boatProxy.visible=selection.boatProxy;
      if(boat&&selection.boatProxy){this.boatProxy.matrix.copy(boat.matrixWorld);this.boatProxy.matrixWorldNeedsUpdate=true;}
      this.U.uLin.value=1;
      scene.background=null;r.setClearColor(0,0);
      r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=false;
      r.xr.enabled=false;r.autoClear=true;r.autoClearColor=true;r.autoClearDepth=true;r.setRenderTarget(this.target);
      r.render(scene,this.camera);
      if(r.getContext().isContextLost())throw new Error('mirror context lost');
      this.uniforms.uMirror.value=this.target.texture;this.uniforms.uMirrorMat.value.copy(matrix);this.uniforms.uMirrorK.value=1;
      this.updates++;
      return true;
    }catch{
      this.failed=true;this.uniforms.uMirrorK.value=0;
      return false;
    }finally{
      if(boatLod)boatLod.visible=formerBoatLodVisible;
      for(const [o,mask]of masks)o.layers.mask=mask;
      this.proxyMeshes.forEach(mesh=>mesh.visible=false);this.boatProxy.visible=false;
      scene.background=previousBg;this.U.uLin.value=previousLin;r.setClearColor(clear,alpha);r.shadowMap.autoUpdate=shadow;
      r.shadowMap.needsUpdate=shadowNeeds;r.xr.enabled=previousXr;r.autoClear=previousAuto;r.autoClearColor=previousClearColor;r.autoClearDepth=previousClearDepth;
      r.setRenderTarget(previousTarget,face,mip);this.busy=false;
    }
  }
  /** Render a separate photo target and restore the last display texture and matrix.
   * The callback reads the photo reflection while its matching matrix is active. */
  withPhoto<T>(camera:THREE.PerspectiveCamera,water:number,w:number,h:number,touch:boolean,render:()=>T,boat?:THREE.Object3D,candidates?:readonly THREE.Object3D[]):T{
    const previous=this.target,u=this.uniforms,texture=u.uMirror.value,matrix=u.uMirrorMat.value.clone(),strength=u.uMirrorK.value,updates=this.updates,failed=this.failed,cost=this.cost,names=this.selectedNames;
    const [width,height]=mirrorSize(w,h,touch);
    this.target=makeTarget(width,height);
    u.uMirrorK.value=0;
    try{
      this.update(camera,water,boat,candidates);
      return render();
    }finally{
      this.target.dispose();this.target=previous;u.uMirror.value=texture;u.uMirrorMat.value.copy(matrix);u.uMirrorK.value=strength;
      this.updates=updates;this.failed=failed;this.cost=cost;this.selectedNames=names;
    }
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.uniforms.uMirrorK.value=0;this.uniforms.uMirror.value=null;
    this.target.dispose();this.terrain.geometry.dispose();this.terrain.removeFromParent();
    this.proxyRoot.removeFromParent();this.proxyRoot.clear();this.proxyMeshes.length=0;
    this.boatGeometry.dispose();this.hullGeometry.dispose();this.hullMaterial.dispose();this.cabMaterial.dispose();
  }
}
