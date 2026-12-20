/** Rebuild original Daeijak accent meshes. No sources outside this repository. */
import { mkdir, writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { IJAK_ACCENTS, buildIjakAccent } from '../src/render/ijak-scene';

// GLTFExporter accepts blobs. Supply the small browser reader it needs in Node.
class ExportReader {
  result: ArrayBuffer | string | null = null;
  onloadend: (()=>void)|null = null;
  readAsArrayBuffer(blob:Blob){void blob.arrayBuffer().then(data=>{this.result=data;this.onloadend?.();});}
  readAsDataURL(blob:Blob){void blob.arrayBuffer().then(data=>{this.result='data:'+blob.type+';base64,'+Buffer.from(data).toString('base64');this.onloadend?.();});}
}
Object.assign(globalThis,{FileReader:ExportReader});
const output=new URL('../public/models/',import.meta.url);
await mkdir(output,{recursive:true});
for(const id of IJAK_ACCENTS){
  const root=new THREE.Group(),mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.87});
  root.name=id;
  const triangles:number[]=[];
  for(let i=0;i<3;i++){
    const mesh=buildIjakAccent(id,i,mat);root.add(mesh);
    triangles.push(mesh.geometry.getAttribute('position').count/3);
  }
  const bytes=await new GLTFExporter().parseAsync(root,{binary:true}) as ArrayBuffer;
  await writeFile(new URL(id+'.glb',output),new Uint8Array(bytes));
  console.log(id,bytes.byteLength,triangles);
  root.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});mat.dispose();
}
