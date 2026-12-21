import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PIER } from '../world/pier-plan';
import { DECK_Y } from '../world/props-plan';

type Vec3 = [number, number, number];
type Triangle = [Vec3, Vec3, Vec3];

function inspect(path: string) {
  const data = readFileSync(path);
  expect(data.toString('ascii', 0, 4)).toBe('glTF');
  expect(data.readUInt32LE(4)).toBe(2);
  expect(data.readUInt32LE(8)).toBe(data.length);
  const jsonLength = data.readUInt32LE(12);
  const doc = JSON.parse(data.toString('utf8', 20, 20 + jsonLength));
  const bin = 28 + jsonLength;
  function accessor(n: number) {
    const a = doc.accessors[n], v = doc.bufferViews[a.bufferView];
    const offset = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (a.componentType === 5123) {
      return Array.from({length: a.count}, (_, i) => data.readUInt16LE(offset + 2*i));
    }
    expect(a.componentType).toBe(5126);
    const components = a.type === 'VEC3' ? 3 : 2;
    return Array.from({length: a.count*components}, (_, i) => data.readFloatLE(offset + 4*i));
  }
  return {data, doc, accessor};
}

function sub(a: Vec3,b: Vec3): Vec3 {return [a[0]-b[0],a[1]-b[1],a[2]-b[2]];}
function cross(a: Vec3,b: Vec3): Vec3 {
  return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
}
function dot(a: Vec3,b: Vec3): number {return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}

/** Intersect a vertical ray with projected positively wound faces. */
function upperFace(faces: Triangle[], x: number, z: number) {
  let result = -Infinity;
  for (const [a,b,c] of faces) {
    const u = sub(b,a), v = sub(c,a);
    const det = u[0]*v[2]-u[2]*v[0];
    if (det >= -1e-12) continue;
    const X = x-a[0], Z = z-a[2];
    const s = (X*v[2]-Z*v[0])/det, t = (u[0]*Z-u[2]*X)/det;
    if (s >= -1e-8 && t >= -1e-8 && s+t <= 1+1e-8) {
      result = Math.max(result,a[1]+s*u[1]+t*v[1]);
    }
  }
  return result;
}

describe('A001 3m timber pier deck', () => {
  const web = inspect('public/models/pier_deck.glb');
  const master = inspect('art/masters/pier_deck.glb');
  const rows = JSON.parse(readFileSync('art/manifest.json', 'utf8'));
  const record = rows.find((entry: {id: string}) => entry.id === 'pier_deck');

  it('ships the authored PBR mesh and exactly three independent LODs within budget', () => {
    for (const [asset, manifest] of [[web, record.web], [master, record.master]]) {
      expect(asset.data.length).toBe(manifest.bytes);
      expect(createHash('sha256').update(asset.data).digest('hex')).toBe(manifest.sha256);
      expect(asset.doc.images).toHaveLength(3);
      expect(asset.doc.images.every((im: {uri?: string; bufferView: number}) => !im.uri && Number.isInteger(im.bufferView))).toBe(true);
      expect(asset.doc.materials).toHaveLength(1);
      expect(asset.doc.materials[0].pbrMetallicRoughness.baseColorTexture).toBeDefined();
      expect(asset.doc.materials[0].pbrMetallicRoughness.metallicRoughnessTexture).toBeDefined();
      expect(asset.doc.materials[0].normalTexture).toBeDefined();
    }
    expect(web.data.length).toBeLessThanOrEqual(140*1024);
    expect(web.doc.nodes.map((n: {name: string}) => n.name)).toEqual(['LOD0','LOD1','LOD2']);
    const counts = web.doc.meshes.map((m: {primitives: {indices: number}[]}) => {
      expect(m.primitives).toHaveLength(1);
      return web.doc.accessors[m.primitives[0].indices].count/3;
    });
    expect(counts).toEqual(record.web.triangles);
    expect(counts[0]).toBeLessThanOrEqual(620);
    expect(counts[1]).toBeLessThanOrEqual(130);
    expect(counts[2]).toBeLessThanOrEqual(20);
    expect(counts[0]).toBeGreaterThan(counts[1]);
    expect(counts[1]).toBeGreaterThan(counts[2]);
    expect(counts[2]).toBeGreaterThan(0);
    const masterTri = master.doc.meshes.reduce((sum: number, m: {primitives: {indices: number}[]}) => sum + master.doc.accessors[m.primitives[0].indices].count/3, 0);
    expect(masterTri).toBeGreaterThan(counts[0]);
    expect(masterTri).toBe(record.master.triangles);
  });

  it('holds deck height, winding, supporting beams and tight seams in every LOD', () => {
    expect(DECK_Y+.2).toBeCloseTo(PIER.DECK_Y,8);
    const meshes: Triangle[][] = web.doc.meshes.map((m: {primitives: {indices: number; attributes: {POSITION: number; NORMAL: number}}[]}, lod: number) => {
      const p = m.primitives[0];
      const pos = web.accessor(p.attributes.POSITION), normals = web.accessor(p.attributes.NORMAL), ix = web.accessor(p.indices);
      const vertices: Vec3[] = [];
      for (let i=0;i<pos.length;i+=3) vertices.push([pos[i],pos[i+1],pos[i+2]]);
      for (const axis of [0,2]) {
        expect(Math.min(...vertices.map(v => v[axis]))).toBeCloseTo(-1.5,6);
        expect(Math.max(...vertices.map(v => v[axis]))).toBeCloseTo(1.5,6);
      }
      expect(Math.max(...vertices.map(v => v[1]))).toBeCloseTo(0,6);
      expect(Math.min(...vertices.map(v => v[1]))).toBeCloseTo(lod === 0 ? -.407 : -.326,6);
      const faces: Triangle[] = [];
      for (let i=0;i<ix.length;i+=3) {
        const t = [vertices[ix[i]],vertices[ix[i+1]],vertices[ix[i+2]]] as Triangle;
        const n = cross(sub(t[1],t[0]),sub(t[2],t[0]));
        const nn = normals.slice(ix[i]*3, ix[i]*3+3) as Vec3;
        expect(Math.hypot(...n)).toBeGreaterThan(1e-8);
        expect(dot(n,nn)).toBeGreaterThan(0);
        faces.push(t);
      }
      return faces;
    });
    // Exercise regular modules and the two unequal-to-3-metre end panels.
    for (const length of [18, 16.4, 17.8]) {
      const panelCount = Math.ceil(length/3);
      let cursor = 0;
      for (let i=0;i<panelCount;i++) {
        const panelLength = i < panelCount-2 ? 3 : (length-cursor)/(panelCount-i);
        const scale = panelLength/3;
        const center = cursor+panelLength/2;
        for (const faces of meshes) {
          const scaled = faces.map(face => face.map(([x,y,z]) => [x,y,center+z*scale]) as Triangle);
          for (const x of [-1.499,-1.25,0,1.25,1.499]) {
            for (let j=0;j<=28;j++) {
              // Sample every physical plank seam and the walking plane
              // between them, including the two touching module ends.
              const z = cursor+panelLength*j/28;
              const y = upperFace(scaled,x,z);
              expect(y).toBeGreaterThanOrEqual(-.00551);
              expect(y).toBeLessThanOrEqual(.000001);
            }
          }
        }
        cursor += panelLength;
      }
      expect(cursor).toBeCloseTo(length,8);
    }
  });
});
