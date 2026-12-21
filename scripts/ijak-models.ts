/** Rebuild original Daeijak accent meshes. No sources outside this repository. */
import { mkdir, writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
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
// 지정한 장식만 재생성할 때는 모델 ID를 인수로 넘긴다.
const target=process.argv[2];
if(target&&!IJAK_ACCENTS.some(id=>id===target))throw new Error('Unknown accent '+target);
for(const id of IJAK_ACCENTS){
  if(target&&id!==target)continue;
  const root=new THREE.Group(),mat=id==='ijak_bicycle'
    ? new THREE.MeshStandardMaterial({name:'A008_VertexColor_Matte',vertexColors:true,roughness:.78,metalness:0,side:THREE.DoubleSide})
    : new THREE.MeshStandardMaterial({vertexColors:true,roughness:.87});
  root.name=id;
  const triangles:number[]=[];
  for(let i=0;i<3;i++){
    const mesh=buildIjakAccent(id,i,mat);root.add(mesh);
    if(id==='ijak_awning'){
      // 위치·법선·정점색이 같은 꼭짓점만 공유한다. 줄무늬와 접힘선의 경계는 유지한다.
      const source=mesh.geometry;
      mesh.geometry=mergeVertices(source,1e-6);
      source.dispose();
    }
    triangles.push((mesh.geometry.index?.count??mesh.geometry.getAttribute('position').count)/3);
  }
  const bytes=await new GLTFExporter().parseAsync(root,{binary:true}) as ArrayBuffer;
  await writeFile(new URL(id+'.glb',output),new Uint8Array(bytes));
  console.log(id,bytes.byteLength,triangles);
  root.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});mat.dispose();
}
