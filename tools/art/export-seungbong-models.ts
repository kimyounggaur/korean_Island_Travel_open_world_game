/** Export stand-alone, local-metre model references of the exact in-game
 * procedural fallback meshes. These are NOT final rigged masters or surveyed
 * physical structures. Runtime keeps its current verified collision geometry.
 * Run from the project root: node --import tsx tools/art/export-seungbong-models.ts
 */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { surfaceHeight } from '../../src/render/coastal-grid';
import { buildPierSites } from '../../src/world/pier-plan';
import { decodeU16,Heightfield,type HeightfieldMeta } from '../../src/world/heightfield';
import { isNoLanding,toGamePlaces,type Places } from '../../src/world/places';
import { makeHarbor } from '../../src/world/harbor';
import { PROTOTYPE_MODEL } from '../../src/tide';
import { buildSeungbongLayout } from '../../src/seungbong/layout';
import { SeungbongScene } from '../../src/render/seungbong-scene';
import { SeungbongResidentsScene } from '../../src/render/seungbong-residents';

// GLTFExporter uses the browser FileReader for combining binary buffers. Node
// has Blob; adapt only the one supported method, preserving async callbacks.
class NodeFileReader {
  result:ArrayBuffer|null=null; onloadend:((e?:unknown)=>void)|null=null;
  readAsArrayBuffer(blob:Blob){void blob.arrayBuffer().then(data=>{this.result=data;this.onloadend?.();});}
}
Object.defineProperty(globalThis,'FileReader',{value:NodeFileReader,configurable:true});
const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/ijak.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
const hAt=(x:number,z:number)=>hf.heightAt(x,z),harbor=makeHarbor(gp,hAt);
const surface=(x:number,z:number)=>Math.max(surfaceHeight(hAt,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((s,c)=>s+Math.abs(c.amp),0);
const blocked=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
const sites=buildPierSites(gp.piers,surface,harbor.heightAt,{limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked});
const site=sites.find(s=>s.id==='seungbong-pier');if(!site)throw Error('No verified game pier');
const layout=buildSeungbongLayout(site,surface,high,blocked,harbor.walkGate,harbor.heightAt);
if(!layout)throw Error('No verified game layout');
const fixtures=new SeungbongScene(layout,surface),parent=new T.Group(),residents=new SeungbongResidentsScene(parent,layout);
const root='art/seungbong';mkdirSync(root,{recursive:true});
const exporter=new GLTFExporter();
const manifest:{id:string;file:string;triangles:number;dimensionsM:number[];status:string}[]=[];
async function save(id:string,src:T.Object3D){
  const clone=src.clone(true);clone.name=id;clone.visible=true;clone.position.set(0,0,0);clone.rotation.set(0,0,0);clone.updateMatrixWorld(true);
  // Hide scene-dependent indicator meshes (invisible by default) and export
  // only the actual visible reference model, not location/terrain coordinates.
  let triangles=0;clone.traverseVisible(o=>{if(o instanceof T.Mesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
  if(!triangles)return;
  const bounds=new T.Box3().setFromObject(clone),size=bounds.getSize(new T.Vector3());
  const result=await exporter.parseAsync(clone,{binary:true,onlyVisible:true});
  if(!(result instanceof ArrayBuffer))throw Error('GLB exporter returned JSON');
  const file=`sb_${id}.glb`;writeFileSync(`${root}/${file}`,Buffer.from(result));
  manifest.push({id,file,triangles,dimensionsM:[size.x,size.y,size.z].map(v=>+v.toFixed(3)),status:'runtime-fallback-static-reference'});
}
for(const f of Object.values(layout.fixtures)){
  if(!f)continue;const src=fixtures.group.getObjectByName('seungbong-'+f.id);if(src)await save(f.id,src);
}
for(const id of ['baram','haesol','yeoul','morae','gureum'] as const){const model=parent.getObjectByName(id);if(model)await save(id,model);}
writeFileSync(`${root}/manifest.json`,JSON.stringify({units:'metres',up:'+Y',source:'verified current procedural reference meshes',models:manifest},null,2)+'\n');
fixtures.dispose();residents.dispose();console.log(`Exported ${manifest.length} static fallback reference GLBs`);
