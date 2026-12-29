import * as THREE from 'three';
/** Split the original indexed grid by triangle centroid, retaining every original vertex and normal. */
export function tileGeometries(original:THREE.BufferGeometry,size:number,count=6):THREE.BufferGeometry[]{
 const position=original.getAttribute('position'),normal=original.getAttribute('normal'),index=original.index;
 if(!index)throw Error('Expected indexed terrain');
 const buckets=Array.from({length:count*count},()=>[] as number[]);
 const cell=(x:number)=>Math.max(0,Math.min(count-1,Math.floor((x/size+.5)*count)));
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
  buckets[cell((position.getX(a)+position.getX(b)+position.getX(c))/3)+count*cell((position.getZ(a)+position.getZ(b)+position.getZ(c))/3)].push(a,b,c);
 }
 return buckets.filter(b=>b.length).map(b=>{
  const g=new THREE.BufferGeometry();g.setAttribute('position',position);g.setAttribute('normal',normal);g.setIndex(b);
  g.boundingBox=new THREE.Box3();const p=new THREE.Vector3();
  for(const i of b)g.boundingBox.expandByPoint(p.fromBufferAttribute(position,i));
  return g;
 });
}
export class TerrainTiles {
 readonly group=new THREE.Group();private readonly frustum=new THREE.Frustum();private readonly pv=new THREE.Matrix4();
 constructor(original:THREE.BufferGeometry,size:number,mat:THREE.Material){
  for(const g of tileGeometries(original,size)){const mesh=new THREE.Mesh(g,mat);mesh.frustumCulled=false;this.group.add(mesh);}
  this.group.name='gfx-terrain-tiles';
 }
 cull(camera:THREE.Camera){
  camera.updateMatrixWorld();this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const m of this.group.children as THREE.Mesh[])m.visible=this.frustum.intersectsBox(m.geometry.boundingBox!);
 }
 dispose(){for(const m of this.group.children as THREE.Mesh[])m.geometry.dispose();this.group.clear();this.group.removeFromParent();}
}
