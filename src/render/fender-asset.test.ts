import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { coastalPlan, PIER_PROP_IDS } from '../world/coastal-plan';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { makeHarbor } from '../world/harbor';
import { buildPierSites, PIER, pierBoatCollision, pierLocal } from '../world/pier-plan';
import { isNoLanding, toGamePlaces, type Places } from '../world/places';
import { PROTOTYPE_MODEL } from '../tide';
import { CoastalBatches } from './coastal-batches';
import { surfaceHeight } from './coastal-grid';
import { makePierShapes, placementMatrix } from './pier-shapes';

interface Accessor {
  bufferView: number; byteOffset?: number; componentType: number; count: number;
  type: string; min?: number[]; max?: number[];
}
interface Primitive { attributes: Record<string, number>; material: number; indices: number }
interface Glb {
  asset: { version: string; generator?: string };
  nodes: { name: string; mesh?: number; children?: number[] }[];
  scenes: { nodes: number[] }[];
  meshes: { primitives: Primitive[] }[];
  materials: {
    name: string; normalTexture?: { index: number };
    pbrMetallicRoughness: { baseColorTexture?: { index: number }; metallicRoughnessTexture?: {index: number} };
  }[];
  textures: { source: number }[];
  images: { mimeType: string; bufferView: number; uri?: string }[];
  buffers: { byteLength: number; uri?: string }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors: Accessor[];
}
function readGlb(path: string) {
  const bytes = readFileSync(path);
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
  expect(bytes.readUInt32LE(4)).toBe(2);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const length = bytes.readUInt32LE(12);
  expect(bytes.toString('ascii',16,20)).toBe('JSON');
  const doc = JSON.parse(bytes.toString('utf8',20,20+length)) as Glb;
  const offset = 28+length;
  expect(bytes.toString('ascii',offset-4,offset)).toBe('BIN\0');
  const view = (index: number) => {
    const v = doc.bufferViews[index], start = offset+(v.byteOffset??0);
    expect(start+v.byteLength).toBeLessThanOrEqual(bytes.length);
    return bytes.subarray(start, start+v.byteLength);
  };
  const values = (index: number) => {
    const a=doc.accessors[index];
    const n=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4} as Record<string,number>)[a.type];
    const b=view(a.bufferView), stride=({5121:1,5123:2,5125:4,5126:4} as Record<number,number>)[a.componentType];
    const at=a.byteOffset??0, row=doc.bufferViews[a.bufferView].byteStride??n*stride;
    return Array.from({length:a.count*n},(_,i)=>{
      const off=at+Math.floor(i/n)*row+i%n*stride;
      return a.componentType===5126?b.readFloatLE(off):
        a.componentType===5125?b.readUInt32LE(off):a.componentType===5123?b.readUInt16LE(off):b.readUInt8(off);
    });
  };
  return {bytes,doc,view,values};
}
function jpegSize(b:Buffer) {
  expect(b.readUInt16BE(0)).toBe(0xffd8);
  for(let off=2;off+8<b.length;){
    const marker=b.readUInt16BE(off),len=b.readUInt16BE(off+2);
    if(marker>=0xffc0&&marker<=0xffcf&&![0xffc4,0xffc8,0xffcc].includes(marker))
      return [b.readUInt16BE(off+7),b.readUInt16BE(off+5)];
    off+=2+len;
  }
  throw new Error('Missing JPEG frame header');
}
const web=()=>readGlb('public/models/pier_fender.glb');
function primitiveGeometry(g:ReturnType<typeof readGlb>,p:Primitive){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(g.values(p.attributes.POSITION),3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(g.values(p.attributes.NORMAL),3));
  geo.setIndex(g.values(p.indices));
  return geo;
}
function expectEnvelope(points:THREE.Vector3[]){
  const b=new THREE.Box3().setFromPoints(points);
  b.min.toArray().forEach((v,i)=>expect(v).toBeCloseTo([-.21,-1.20,0][i],6));
  b.max.toArray().forEach((v,i)=>expect(v).toBeCloseTo([.21,0,.20][i],6));
}
function points(g:THREE.BufferGeometry){
  return Array.from({length:g.attributes.position.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(g.attributes.position,i));
}

function realPierSites(){
  const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
  const raw=readFileSync('public/terrain/ijak.u16');
  const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
  const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
  const ground=(x:number,z:number)=>hf.heightAt(x,z);
  const harbor=makeHarbor(gp,ground);
  const surface=(x:number,z:number)=>Math.max(surfaceHeight(ground,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
  const blockedGround=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
  const highWater=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((sum,term)=>sum+Math.abs(term.amp),0);
  const sites=buildPierSites(gp.piers,surface,harbor.heightAt,{limit:hf.size*.47,blockedGround,harborPathBlocked:harbor.boatPathBlocked,highWater});
  return {sites,plan:coastalPlan([],[],null,surface,undefined,sites,blockedGround)};
}

describe('A006 잔교 고무 방현재 원본 및 게임 모델',()=>{
  it('승인된 바이트·PBR 맵 세 장과 매니페스트를 사용하고 8종 용량 예산을 지킨다',()=>{
    const w=web(),m=readGlb('art/masters/pier_fender.glb');
    const rows=JSON.parse(readFileSync('art/manifest.json','utf8')) as {id:string;web:Record<string,unknown>;master:Record<string,unknown>}[];
    const manifest=rows.find(r=>r.id==='pier_fender')!;
    for(const [g,row,tris] of [[w,manifest.web,[96,38,12]],[m,manifest.master,139040]] as const){
      expect(row.bytes).toBe(g.bytes.length);
      expect(row.sha256).toBe(createHash('sha256').update(g.bytes).digest('hex'));
      expect(row.triangles).toEqual(tris);
      expect(row.images).toBe(g.doc.images.length);
      expect(g.doc.buffers).toHaveLength(1);
      expect(g.doc.buffers[0].uri).toBeUndefined();
      expect(g.doc.images.every(im=>im.uri===undefined&&im.mimeType==='image/jpeg')).toBe(true);
    }
    expect(w.doc.nodes.map(n=>n.name)).toEqual(['LOD0','LOD1','LOD2']);
    expect(w.doc.scenes[0].nodes).toEqual([0,1,2]);
    expect(w.doc.materials).toHaveLength(1);
    expect(w.doc.meshes.map(g=>g.primitives.length)).toEqual([1,1,1]);
    expect(w.doc.meshes.every(g=>g.primitives[0].material===0)).toBe(true);
    const mat=w.doc.materials[0];
    const imageIndex=(texture:number)=>w.doc.textures[texture].source;
    const channels=[mat.pbrMetallicRoughness.baseColorTexture!.index,mat.normalTexture!.index,mat.pbrMetallicRoughness.metallicRoughnessTexture!.index];
    expect(new Set(channels).size).toBe(3);
    expect(channels.map(i=>jpegSize(w.view(w.doc.images[imageIndex(i)].bufferView)))).toEqual([[384,576],[288,432],[240,360]]);
    expect(w.bytes.length).toBe(33964);
    expect(PIER_PROP_IDS.reduce((n,id)=>n+statSync('public/models/'+id+'.glb').size,0)).toBeLessThanOrEqual(144*1024);
    expect(m.doc.meshes).toHaveLength(10);
    expect(m.doc.materials).toHaveLength(3);
    expect(m.doc.images).toHaveLength(9);
    expect(m.doc.meshes.reduce((n,mesh)=>n+mesh.primitives.reduce((x,p)=>x+m.doc.accessors[p.indices].count/3,0),0)).toBe(139040);
    // The stud and mounting band must never protrude outside the rubber envelope.
    expect(m.doc.accessors[m.doc.meshes[0].primitives[0].attributes.POSITION].max?.[2]).toBeCloseTo(.20,6);
    for(const mesh of m.doc.meshes.slice(1)) for(const p of mesh.primitives)
      expect(m.doc.accessors[p.attributes.POSITION].max?.[2]).toBeLessThanOrEqual(.194801);
  });
  it('각 LOD가 원점·크기·닫힌 메시·면 방향을 유지한다',()=>{
    const w=web();
    for(const [i,mesh] of w.doc.meshes.entries()){
      const geo=primitiveGeometry(w,mesh.primitives[0]),p=points(geo),n=geo.attributes.normal,ix=geo.index!;
      expect(ix.count/3).toBe([96,38,12][i]);expectEnvelope(p);
      expect(p.every(v=>v.toArray().every(Number.isFinite))).toBe(true);
      const welded=p.map(v=>v.toArray().map(x=>Math.round(x*1e7)).join(','));
      const edges=new Map<string,number>();
      let volume=0;
      for(let j=0;j<ix.count;j+=3){
        const ids=[ix.getX(j),ix.getX(j+1),ix.getX(j+2)];
        expect(ids.every(k=>k>=0&&k<p.length)).toBe(true);
        const [a,b,c]=ids.map(k=>p[k]), cross=b.clone().sub(a).cross(c.clone().sub(a));
        expect(cross.lengthSq()).toBeGreaterThan(1e-14);
        volume+=a.dot(b.clone().cross(c))/6;
        for(let k=0;k<3;k++){
          const ka=ids[k],kb=ids[(k+1)%3],v=new THREE.Vector3().fromBufferAttribute(n,ka);
          expect(v.length()).toBeCloseTo(1,5);
          const edge=welded[ka]+'|'+welded[kb];
          edges.set(edge,(edges.get(edge)??0)+1);
        }
      }
      expect(volume).toBeGreaterThan(0);
      for(const [e,count] of edges){
        const [a,b]=e.split('|');
        expect(count).toBe(1);expect(edges.get(b+'|'+a)).toBe(1);
      }
      geo.dispose();
    }
  });
  it('세 섬의 양쪽 12개 고정점에서 실제 게임 GLB 세 단계가 사다리·접안 여백을 지킨다',()=>{
    const {sites,plan}=realPierSites(),w=web(),lad=readGlb('public/models/pier_ladder.glb');
    expect(sites.map(s=>s.id)).toEqual(['ijak-pier','soijak-pier','seungbong-pier']);
    expect(plan.pier_fender).toHaveLength(12);
    expect(plan.pier_ladder).toHaveLength(6);
    const geos=w.doc.meshes.map(m=>primitiveGeometry(w,m.primitives[0]));
    const ladderGeo=primitiveGeometry(lad,lad.doc.meshes[0].primitives[0]);
    let placements=0;
    for(const site of sites)for(const berth of site.berths){
      expect(berth.enabled).toBe(true);
      expect(pierBoatCollision(sites,berth.boat)).toBe(false);
      const belongs=(p:{pierId?:string;x:number;z:number})=>p.pierId===site.id&&Math.sign(pierLocal(site,p.x,p.z).t)===berth.side;
      const fenders=plan.pier_fender.filter(belongs).sort((a,b)=>pierLocal(site,a.x,a.z).s-pierLocal(site,b.x,b.z).s);
      expect(fenders).toHaveLength(2);
      const ladder=plan.pier_ladder.find(belongs)!;
      const local=(p:THREE.Vector3)=>pierLocal(site,p.x,p.z);
      const ladderS=points(ladderGeo).map(v=>local(v.applyMatrix4(placementMatrix(ladder))).s);
      for(const g of geos){
        const ends=fenders.map(p=>{
          const placed=points(g).map(v=>v.applyMatrix4(placementMatrix(p)));
          const s=placed.map(v=>local(v).s),t=placed.map(v=>local(v).t*berth.side),ys=placed.map(v=>v.y);
          expect(Math.min(...ys)).toBeCloseTo(3.90,5);expect(Math.max(...ys)).toBeCloseTo(5.10,5);
          expect(Math.min(...t)).toBeCloseTo(1.50,5);expect(Math.max(...t)).toBeCloseTo(1.70,5);
          const boatGap=berth.side*pierLocal(site,berth.boat.x,berth.boat.z).t-PIER.BOAT_HALF_WIDTH-Math.max(...t);
          expect(boatGap).toBeCloseTo(.35,5);
          placements++;
          return [Math.min(...s),Math.max(...s)];
        });
        expect(Math.min(...ladderS)-ends[0][1]).toBeCloseTo(.552,5);
        expect(ends[1][0]-Math.max(...ladderS)).toBeCloseTo(.602,5);
        expect(ends[1][0]-ends[0][1]).toBeCloseTo(1.83,5);
      }
    }
    expect(placements).toBe(36);
    // Feed the exact game geometry to its real instanced-mesh runtime, one
    // berth at a time to avoid global distance/instance caps obscuring boundaries.
    const mat=new THREE.MeshStandardMaterial(),scene=new THREE.Group();
    geos.forEach((g,i)=>{const mesh=new THREE.Mesh(g,mat);mesh.name='LOD'+i;scene.add(mesh);});
    const entry=plan.pier_fender[0],one={...plan,pier_fender:[entry]};
    const fallback=makePierShapes(one);
    const batch=new CoastalBatches(one,{pier_fender:{scene} as GLTF},fallback);
    expect(fallback.getObjectByName('pier_fender')?.visible).toBe(false);
    expect(fallback.getObjectByName('pier_ladder')?.visible).toBe(true);
    for(const [d,expected] of [[0,0],[24,0],[26,1],[23,1],[22,0],[70,2],[66,2],[58,1],[142,-1]]){
      batch.update(new THREE.Vector3(entry.x+d,entry.y,entry.z),true);
      for(let i=0;i<3;i++){
        const inst=batch.group.getObjectByName('pier_fender-'+i) as THREE.InstancedMesh;
        expect(inst.visible).toBe(expected===i);
        expect(inst.count).toBe(Number(expected===i));
        if(expected===i){
          const matrix=new THREE.Matrix4();inst.getMatrixAt(0,matrix);
          matrix.toArray().forEach((v,k)=>expect(v).toBeCloseTo(placementMatrix(entry).toArray()[k],4));
        }
      }
    }
    batch.dispose();mat.dispose();ladderGeo.dispose();geos.forEach(g=>g.dispose());
    fallback.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();(o.material as THREE.Material).dispose();}});
  });
});
