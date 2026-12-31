import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MappedBridge, MappedWalk } from '../world/archipelago-mapped';
import type { BridgePlan, BridgeSafety, BridgeSection } from '../world/deokjeok-bridge';
import { PIER, pierPoint, rampY, type HeightAt, type PierSite, type XZ } from '../world/pier-plan';
import type { PromenadeTriangle } from '../world/promenade';
import { createDeokjeokBridgeVisual } from './deokjeok-bridge-scene';
import type { CoastalBatches } from './coastal-batches';

const names = {
  deck:'DJ_B01_Bridge_Deck', pillar:'DJ_B02_Bridge_Pier', approach:'DJ_B03_Bridge_Approach',
  pier:'H001_Concrete_Pier_Module', ramp:'H002_Metal_Gangway', fender:'H003_Quay_Fender_Bollard',
  rail:'Coastal_Guardrail_2400', bench:'Coastal_Rest_Bench', sign:'Coastal_Wayfinding_Post',
  rock:'shoreline_granite_cluster', grass:'seaside_grass_tuft', pine:'windswept_coastal_pine',
} as const;
export type LandAssetId=keyof typeof names;
type Part={geometry:THREE.BufferGeometry; material:THREE.Material|THREE.Material[]};
type Item={p:XZ; y:number; yaw:number; scale:number};
export type LandDecor=Partial<Record<'rail'|'bench'|'sign'|'rock'|'grass'|'pine',Item[]>>;
type GroundCheck={ground:HeightAt;waterGround:HeightAt;highWater:number;blockedGround?:(x:number,z:number)=>boolean};
const dist=(a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function distanceToPath(p:XZ,path:readonly XZ[]):number{
 let best=Infinity;
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],dx=b.x-a.x,dz=b.z-a.z,den=dx*dx+dz*dz;
  const t=den?THREE.MathUtils.clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/den,0,1):0;
  best=Math.min(best,Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz));
 }
 return best;
}
/** Search for stable game ground outside all walk corridors and pier approaches. */
export function planMappedLandDecor(walks:readonly MappedWalk[], link:MappedBridge|null, ctx:GroundCheck):LandDecor{
 const roads=walks.map(w=>w.road).filter(r=>r.length>1);
 if(link)roads.push(link.west,link.east,link.path);
 const excluded=[...roads,...walks.flatMap(w=>w.accessPath?[w.accessPath]:[])];
 const candidates:{p:XZ;y:number;yaw:number}[]=[];
 for(const road of roads)for(let i=1;i<road.length;i++){
  const a=road[i-1],b=road[i],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);
  if(L<1.5)continue;
  for(let t=.2;t<.9;t+=.25)for(const off of [2.5,-2.5,4,-4,6,-6]){
   const p={x:mix(a.x,b.x,t)-dz/L*off,z:mix(a.z,b.z,t)+dx/L*off};
   if(excluded.some(r=>distanceToPath(p,r)<1.6))continue;
   if(walks.some(w=>dist(p,w.site.root)<8||dist(p,pierPoint(w.site,w.site.len,0))<8))continue;
   const points=[[0,0],[.3,0],[-.3,0],[0,.3],[0,-.3]].map(([x,z])=>({x:p.x+x,z:p.z+z}));
   const h=points.map(q=>ctx.ground(q.x,q.z));
   if(points.some((q,j)=>ctx.blockedGround?.(q.x,q.z)||!Number.isFinite(h[j])||Math.min(h[j],ctx.waterGround(q.x,q.z))<ctx.highWater+.15)||Math.max(...h)-Math.min(...h)>.22)continue;
   candidates.push({p,y:h[0],yaw:Math.atan2(dx,dz)});
  }
 }
 const out:LandDecor={};const used:{p:XZ;r:number}[]=[];
 const kinds=['sign','bench','rail','rock','grass','pine'] as const;
 for(let k=0;k<kinds.length;k++){
  const id=kinds[k],r=id==='pine'?4:id==='rock'?2.1:1.2;
  // Spread props along the verified paths, preferring points from distinct sections.
  const ordered=candidates.slice().sort((a,b)=>{
   const target=(k+1)/(kinds.length+1);
   return Math.abs(candidates.indexOf(a)/Math.max(1,candidates.length)-target)-Math.abs(candidates.indexOf(b)/Math.max(1,candidates.length)-target);
  });
  const c=ordered.find(v=>used.every(u=>dist(v.p,u.p)>u.r+r));
  if(c){used.push({p:c.p,r});out[id]=[{...c,scale:id==='pine'?.8:1}];}
 }
 return out;
}

async function loadModel(id:LandAssetId,loader:GLTFLoader):Promise<GLTF>{
 const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),18000);
 try{
  const r=await fetch(import.meta.env.BASE_URL+'models/dj-map/'+names[id]+'.glb',{signal:controller.signal});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const gltf=await loader.parseAsync(await r.arrayBuffer(),'');
  if(!gltf.scene.children.length)throw new Error('Empty model');
  return gltf;
 }finally{window.clearTimeout(timer);}
}
function disposeObjectResources(root:THREE.Object3D,withMaterials:boolean):void{
 const geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>(),tex=new Set<THREE.Texture>();
 root.traverse(o=>{
  const m=o as THREE.Mesh;
  if(m.isMesh){
   if(m.geometry)geos.add(m.geometry);
   if(withMaterials)for(const mat of Array.isArray(m.material)?m.material:[m.material])if(mat)mats.add(mat);
   if((m as THREE.InstancedMesh).isInstancedMesh)(m as THREE.InstancedMesh).dispose();
  }
 });
 for(const mat of mats){for(const v of Object.values(mat))if(v instanceof THREE.Texture)tex.add(v);mat.dispose();}
 for(const t of tex){t.dispose();if(typeof ImageBitmap!=='undefined'&&t.image instanceof ImageBitmap)t.image.close();}
 for(const g of geos)g.dispose();
}
function parts(model:GLTF):Part[]{
 model.scene.updateMatrixWorld(true);
 const out:Part[]=[];
 model.scene.traverse(o=>{
  const m=o as THREE.Mesh;
  if(!m.isMesh||!m.geometry?.getAttribute('position'))return;
  const g=m.geometry.clone();g.applyMatrix4(m.matrixWorld);
  out.push({geometry:g,material:m.material});
 });
 return out;
}
function instancesFromParts(list:readonly Part[], matrices:THREE.Matrix4[], name:string):THREE.Group{
 const group=new THREE.Group();group.name='dj-asset-'+name;
 for(const p of list){
  const m=new THREE.InstancedMesh(p.geometry,p.material,matrices.length);
  m.name='dj-asset-'+name;matrices.forEach((matrix,i)=>m.setMatrixAt(i,matrix));
  m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();m.receiveShadow=true;group.add(m);
 }
 return group;
}
function instances(model:GLTF, matrices:THREE.Matrix4[], name:string):THREE.Group{
 return instancesFromParts(parts(model),matrices,name);
}
function positionMatrix(x:number,y:number,z:number,yaw:number,sx=1,sy=1,sz=1):THREE.Matrix4{
 return new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw),new THREE.Vector3(sx,sy,sz));
}
function hide(root:THREE.Object3D|undefined,names:readonly string[]){
 if(!root)return;
 root.traverse(o=>{if(names.includes(o.name))o.visible=false;});
}
function pierDeckMatrices(sites:readonly PierSite[]):THREE.Matrix4[]{
 const out:THREE.Matrix4[]=[];
 for(const site of sites){
  const n=Math.ceil(site.len/3),length=site.len/n;
  for(let i=0;i<n;i++){
   const p=pierPoint(site,(i+.5)*length,0);
   out.push(positionMatrix(p.x,PIER.DECK_Y,p.z,site.heading,1,1,length/3));
  }
 }
 return out;
}
/** Follow rampY exactly; GLB source rises 0.4m across 4m. */
function rampGroup(model:GLTF,sites:readonly PierSite[]):THREE.Group{
 const root=new THREE.Group();root.name='dj-asset-ramp';
 for(const site of sites){
  if(!site.ramp)continue;
  for(const p of parts(model)){
   const attr=p.geometry.getAttribute('position') as THREE.BufferAttribute;
   for(let i=0;i<attr.count;i++){
    const x=attr.getX(i),y=attr.getY(i),z=attr.getZ(i);
    const s=-site.ramp.length*z/4,w=pierPoint(site,s,x);
    attr.setXYZ(i,w.x,rampY(site,s,x)+y-z*.1,w.z);
   }
   attr.needsUpdate=true;p.geometry.computeVertexNormals();p.geometry.computeBoundingSphere();
   const mesh=new THREE.Mesh(p.geometry,p.material);mesh.receiveShadow=true;root.add(mesh);
  }
 }
 return root;
}
function fenderMatrices(sites:readonly PierSite[]):THREE.Matrix4[]{
 const out:THREE.Matrix4[]=[];
 for(const site of sites)for(const berth of site.berths.filter(b=>b.enabled)){
  const p=pierPoint(site,Math.max(1,site.len-6.5),berth.side*PIER.DECK_HALF);
  const yaw=Math.atan2(site.right.x*berth.side,site.right.z*berth.side);
  out.push(positionMatrix(p.x,PIER.DECK_Y,p.z,yaw));
 }
 return out;
}
function splitSections(sections:readonly BridgeSection[]):BridgeSection[][]{
 const chunks:BridgeSection[][]=[];let from=0,run=0;
 for(let i=1;i<sections.length;i++){
  run+=dist(sections[i-1].center,sections[i].center);
  if(run>=11||i===sections.length-1){chunks.push(sections.slice(from,i+1) as BridgeSection[]);from=i;run=0;}
 }
 return chunks;
}
function chunkBridge(original:BridgeSafety, rows:BridgeSection[], obstacles:BridgePlan['obstacles']):Pick<BridgeSafety,'plan'|'deck'>{
 const triangles:PromenadeTriangle[]=[];
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i];
  triangles.push([a.left,b.left,a.center],[a.center,b.left,b.center],[a.center,b.center,a.right],[a.right,b.center,b.right]);
 }
 return {plan:{...original.plan,sections:rows,obstacles},deck:{...original.deck,sections:rows,triangles}};
}
function localRows(rows:BridgeSection[]):number[]{
 const out=[0];for(let i=1;i<rows.length;i++)out.push(out[i-1]+dist(rows[i-1].center,rows[i].center));return out;
}
function sampleSection(rows:BridgeSection[],lengths:number[],s:number,t:number):THREE.Vector3{
 s=THREE.MathUtils.clamp(s,0,lengths[lengths.length-1]);
 let i=1;while(i<lengths.length-1&&lengths[i]<s)i++;
 const a=rows[i-1],b=rows[i],v=(s-lengths[i-1])/(lengths[i]-lengths[i-1]||1);
 const ac=t<0?a.left:a.center,ad=t<0?a.center:a.right,bc=t<0?b.left:b.center,bd=t<0?b.center:b.right;
 const u=t<0?t+1:t;
 const p=(c:typeof ac,d:typeof ac)=>new THREE.Vector3(mix(c.x,d.x,u),mix(c.y,d.y,u),mix(c.z,d.z,u));
 return p(ac,ad).lerp(p(bc,bd),v);
}
/** Resample along each reviewed cross-section: seam, camber and slope follow the existing collision deck. */
function detailedBridgeChunk(rows:BridgeSection[],model:GLTF):THREE.Group{
 const group=new THREE.Group();group.name='dj-asset-bridge-detail';
 const lengths=localRows(rows),total=lengths[lengths.length-1],count=Math.max(1,Math.ceil(total/4)),step=total/count;
 for(const part of parts(model)){
  const batch:THREE.BufferGeometry[]=[];
  for(let n=0;n<count;n++){
   const g=part.geometry.clone(),a=g.getAttribute('position') as THREE.BufferAttribute;
   for(let j=0;j<a.count;j++){
    const x=a.getX(j),y=a.getY(j),z=a.getZ(j);
    const v=sampleSection(rows,lengths,(n+(x+2)/4)*step,z/1.0625);
    a.setXYZ(j,v.x,v.y+y,v.z);
   }
   a.needsUpdate=true;g.computeVertexNormals();batch.push(g);
  }
  const merged=mergeGeometries(batch,false);batch.forEach(g=>g.dispose());part.geometry.dispose();
  if(merged){merged.computeBoundingSphere();const m=new THREE.Mesh(merged,part.material);m.receiveShadow=true;group.add(m);}
 }
 return group;
}
interface Chunk{fallback:THREE.Group;detail:THREE.Group;center:THREE.Vector3}
function bridgeChunks(bridge:BridgeSafety,deck:GLTF,approach:GLTF,pillar:GLTF,ground:HeightAt):Chunk[]{
 const groups=splitSections(bridge.plan.sections),out:Chunk[]=[];
 const obstacleRows=groups.map(()=>[] as BridgePlan['obstacles'][number][]);
 for(const ob of bridge.plan.obstacles){
  let best=0,score=Infinity;
  groups.forEach((rows,i)=>{const d=Math.min(...rows.map(r=>dist(r.center,ob.center)));if(d<score){score=d;best=i;}});
  obstacleRows[best].push(ob);
 }
 groups.forEach((rows,i)=>{
  const fallback=createDeokjeokBridgeVisual(chunkBridge(bridge,rows,obstacleRows[i]),-40);
  if(!fallback)throw new Error('Bridge fallback chunk invalid');
  const detail=detailedBridgeChunk(rows,i===0||i===groups.length-1?approach:deck);
  const columns:THREE.Matrix4[]=[];
  for(const ob of obstacleRows[i]){
   const nearest=rows.reduce((a,b)=>dist(a.center,ob.center)<dist(b.center,ob.center)?a:b);
   const top=nearest.underside,bottom=Math.min(top-.2,ground(ob.center.x,ob.center.z));
   if(!Number.isFinite(bottom))continue;
   columns.push(positionMatrix(ob.center.x,bottom,ob.center.z,ob.heading,ob.width/1.6,(top-bottom)/2.5,ob.length/1.2));
  }
  if(columns.length)detail.add(instances(pillar,columns,'pillar'));
  const mid=rows[Math.floor(rows.length/2)].center;
  out.push({fallback:fallback.group,detail,center:new THREE.Vector3(mid.x,mid.y,mid.z)});
 });
 return out;
}
export interface MappedLandArt {
 group:THREE.Group;
 loaded:LandAssetId[];
 missing:LandAssetId[];
 decor:LandDecor;
 update(camera:THREE.Vector3):void;
 dispose():void;
}
/** Keep collision and traversal authoritative. Failed downloads leave the original renderer visible. */
export async function createMappedLandArt(opts:{
 walks:MappedWalk[];link:MappedBridge|null;ground:HeightAt;decor:LandDecor;
 bridgeFallback:THREE.Group|undefined;fallback:THREE.Group;coast:CoastalBatches|undefined;
}):Promise<MappedLandArt>{
 const sites=opts.walks.map(w=>w.site);
 const needSet=new Set<LandAssetId>();
 if(opts.link&&opts.bridgeFallback){needSet.add('deck');needSet.add('approach');needSet.add('pillar');}
 if(sites.length){needSet.add('pier');needSet.add('fender');}
 if(sites.some(s=>s.ramp))needSet.add('ramp');
 for(const id of ['rail','bench','sign','rock','grass','pine'] as const)if(opts.decor[id]?.length)needSet.add(id);
 const ids=(Object.keys(names) as LandAssetId[]).filter(id=>needSet.has(id));
 const loader=new GLTFLoader();
 const results=await Promise.allSettled(ids.map(id=>loadModel(id,loader)));
 const models:Partial<Record<LandAssetId,GLTF>>={};
 const usedModels=new Set<LandAssetId>();
 ids.forEach((id,i)=>{const r=results[i];if(r.status==='fulfilled')models[id]=r.value;else console.warn('[IIV] Mapped land asset fallback:',id,r.reason);});
 const group=new THREE.Group();group.name='mapped-land-assets';
 const chunks:Chunk[]=[];
 const commit:(()=>void)[]=[];
 if(opts.link&&opts.bridgeFallback&&models.deck&&models.approach&&models.pillar){
  try{
   chunks.push(...bridgeChunks(opts.link.bridge,models.deck,models.approach,models.pillar,opts.ground));
   for(const c of chunks)group.add(c.fallback,c.detail);
   usedModels.add('deck');usedModels.add('approach');usedModels.add('pillar');
   commit.push(()=>{if(opts.bridgeFallback)opts.bridgeFallback.visible=false;});
  }catch(e){console.warn('[IIV] Bridge artwork fallback:',e);for(const c of chunks){disposeObjectResources(c.fallback,true);disposeObjectResources(c.detail,true);c.fallback.removeFromParent();c.detail.removeFromParent();}chunks.length=0;}
 }
 if(sites.length&&models.pier){
  // An InstancedMesh has a single bounding volume. Group by port rather
  // than across the entire archipelago so distant off-screen piers can be
  // culled instead of drawing all their high-detail modules each frame.
  const pierParts=parts(models.pier);let added=false;
  for(const site of sites){
   const matrices=pierDeckMatrices([site]);
   if(matrices.length){group.add(instancesFromParts(pierParts,matrices,'pier'));added=true;}
  }
  if(added)usedModels.add('pier');else pierParts.forEach(p=>p.geometry.dispose());
  commit.push(()=>{hide(opts.fallback,['pier-decks']);opts.coast?.disable('pier_deck');});
 }
 if(sites.some(s=>s.ramp)&&models.ramp){
  group.add(rampGroup(models.ramp,sites));usedModels.add('ramp');
  commit.push(()=>{hide(opts.fallback,['pier_ramp','pier-ramp-fixed']);opts.coast?.disable('pier_ramp');});
 }
 if(sites.length&&models.fender){
  const fenderParts=parts(models.fender);let added=false;
  for(const site of sites){const matrices=fenderMatrices([site]);if(matrices.length){group.add(instancesFromParts(fenderParts,matrices,'fender'));added=true;}}
  if(added)usedModels.add('fender');else fenderParts.forEach(p=>p.geometry.dispose());
 }
 for(const id of ['rail','bench','sign','rock','grass','pine'] as const){
  const items=opts.decor[id]??[],model=models[id];
  if(model&&items.length){group.add(instances(model,items.map(v=>positionMatrix(v.p.x,v.y,v.p.z,v.yaw,v.scale,v.scale,v.scale)),id));usedModels.add(id);}
 }
 for(const id of ids){
  const model=models[id];
  if(model)disposeObjectResources(model.scene,!usedModels.has(id));
 }
 commit.forEach(apply=>apply());
 return {group,loaded:ids.filter(id=>!!models[id]),missing:ids.filter(id=>!models[id]),decor:opts.decor,
  update(camera){
   for(const c of chunks){const near=c.center.distanceToSquared(camera)<22*22;c.detail.visible=near;c.fallback.visible=!near;}
  },
  dispose(){
   group.removeFromParent();
   disposeObjectResources(group,true);
   chunks.length=0;
  }};
}
