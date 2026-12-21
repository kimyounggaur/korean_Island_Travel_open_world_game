import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import type { HeightAt, XZ } from '../world/pier-plan';
/** Visible guide strip over the validated dry game corridor (not pavement survey). */
export function createMappedRoad(paths:readonly (readonly XZ[])[],ground:HeightAt):Mesh|null{
 const vertices:number[]=[];
 for(const path of paths)for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],L=Math.hypot(b.x-a.x,b.z-a.z);
  if(L<.001)continue;
  const nx=-(b.z-a.z)/L*.42,nz=(b.x-a.x)/L*.42,n=Math.ceil(L/.4);
  const row=(t:number,sign:number)=>{
   const x=a.x+(b.x-a.x)*t+sign*nx,z=a.z+(b.z-a.z)*t+sign*nz;
   return [x,ground(x,z)+.035,z];
  };
  for(let k=0;k<n;k++){
   const l=row(k/n,-1),r=row(k/n,1),l2=row((k+1)/n,-1),r2=row((k+1)/n,1);
   vertices.push(...l,...l2,...r,...r,...l2,...r2,...r,...l2,...l,...r2,...l2,...r);
  }
 }
 if(!vertices.length)return null;
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(vertices,3));g.computeVertexNormals();
 const mesh=new Mesh(g,new MeshStandardMaterial({color:0xa49b82,roughness:1}));mesh.name='mapped-walk-guide';
 return mesh;
}
