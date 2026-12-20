import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SIZE_LIMIT_BYTES } from '../../scripts/lib/audit';
import { detail, MODEL_NAMES, WalkerAnimation } from './model-library';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

interface Model {
  asset: { version: string };
  buffers: { byteLength: number; uri?: string }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
  images: { uri?: string; bufferView: number; mimeType: string }[];
  nodes: { name?: string; mesh?: number; children?: number[]; skin?: number }[];
  meshes: { primitives: { indices?: number; attributes: { POSITION: number } }[] }[];
  accessors: { count: number; type?: string; componentType?: number; bufferView?: number; min?: number[]; max?: number[] }[];
  skins: { joints: number[] }[];
  animations: { name: string; channels: { sampler: number; target: { node: number; path: string } }[]; samplers: { input: number; output: number; interpolation?: string }[] }[];
}

// GLB 2.0은 헤더, JSON 청크, 바이너리 청크 순서다. 외부 파일을 참조하면 오프라인에서 깨진다.
function readModel(path: string): Model {
  const b = readFileSync(path);
  expect(b.toString('ascii', 0, 4)).toBe('glTF');
  expect(b.readUInt32LE(4)).toBe(2);
  expect(b.readUInt32LE(8)).toBe(b.length);
  expect(b.toString('ascii', 16, 20)).toBe('JSON');
  const bin = 20 + b.readUInt32LE(12);
  const model: Model = JSON.parse(b.toString('utf8', 20, bin));
  expect(model.asset.version).toBe('2.0');
  expect(b.toString('ascii', bin + 4, bin + 8)).toBe('BIN\0');
  const bytes = b.readUInt32LE(bin);
  expect(bin + 8 + bytes).toBe(b.length);
  expect(model.buffers).toHaveLength(1);
  expect(model.buffers[0].uri).toBeUndefined();
  const length = model.buffers[0].byteLength;
  expect(bytes - length).toBeOneOf([0, 1, 2, 3]);
  expect(model.bufferViews.every(v => v.buffer === 0 && v.byteLength > 0 &&
    (v.byteOffset ?? 0) >= 0 && (v.byteOffset ?? 0) + v.byteLength <= length)).toBe(true);
  expect(model.images.length).toBeGreaterThan(0);
  for (const image of model.images) {
    expect(image.uri).toBeUndefined();
    const start = bin + 8 + (model.bufferViews[image.bufferView].byteOffset ?? 0);
    expect(b.readUInt16BE(start)).toBe(image.mimeType === 'image/png' ? 0x8950 : 0xffd8);
  }
  return model;
}

describe('섬항해록 3D 모델', () => {
  it.each(MODEL_NAMES)('%s 원본과 웹 파일은 독립적으로 읽히며 먼 모델일수록 가볍다', id => {
    const master = readModel(`art/masters/${id}.glb`);
    const web = readModel(`public/models/${id}.glb`);
    function triangles(n: number): number {
      const node = web.nodes[n];
      const parts = node.mesh === undefined ? [] : web.meshes[node.mesh].primitives;
      const own = parts.reduce((sum, p) => sum + web.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
      return own + (node.children ?? []).reduce((sum, child) => sum + triangles(child), 0);
    }
    const [near, mid, far] = [0, 1, 2].map(level => {
      const n = web.nodes.findIndex(node => node.name === 'LOD' + level);
      expect(n).toBeGreaterThanOrEqual(0);
      if (id !== 'coastal_boat' && id !== 'traveler') expect(web.meshes[web.nodes[n].mesh!].primitives).toHaveLength(1);
      if (id === 'traveler') expect(web.nodes[n].skin).toBe(0);
      return triangles(n);
    });
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    if (id === 'coastal_boat') expect(web.nodes.some(n => n.name?.startsWith('Pennant'))).toBe(true);
    if (id === 'traveler') for (const model of [master, web]) {
      expect(model.skins[0].joints.length).toBeGreaterThan(0);
      expect(model.animations.map(a => a.name).sort()).toEqual(['Camera', 'Idle', 'Run', 'Wade', 'Walk']);
      for (const clip of model.animations) {
        expect(clip.channels.length).toBeGreaterThan(0);
        expect(clip.samplers.some(s => model.accessors[s.input].count > 1)).toBe(true);
      }
    }
  });

  it.each(['art/masters/traveler.glb', 'public/models/traveler.glb'])('%s의 Run은 17관절과 29개의 연속된 키로 0.68초 동안 제자리 동작을 만든다', path => {
    const model = readModel(path);
    const blob = readFileSync(path);
    const binaryOffset = 20 + blob.readUInt32LE(12) + 8;
    const names = model.nodes.map(node => node.name);
    expect(model.skins).toHaveLength(1);
    expect(model.skins[0].joints).toHaveLength(17);
    expect(model.images).toHaveLength(2);
    expect(model.nodes.filter(n => n.mesh !== undefined).every(n => n.skin === 0)).toBe(true);
    expect(model.animations.map(a => a.name)).toEqual(['Idle', 'Walk', 'Wade', 'Camera', 'Run']);
    const run = model.animations.at(-1)!;
    const tracks = new Set<string>();
    function floats(index: number, stride: number): number[] {
      const a = model.accessors[index], v = model.bufferViews[a.bufferView!];
      expect(a.componentType).toBe(5126);
      expect(a.count).toBe(29);
      expect(v.byteLength).toBe(a.count * stride * 4);
      return Array.from({ length: a.count * stride }, (_, i) => blob.readFloatLE(binaryOffset + (v.byteOffset ?? 0) + i * 4));
    }
    for (const { target, sampler } of run.channels) {
      const track = names[target.node] + '.' + target.path;
      expect(tracks.has(track)).toBe(false);
      tracks.add(track);
      const sample = run.samplers[sampler];
      expect(sample.interpolation).toBe('LINEAR');
      const stride = target.path === 'rotation' ? 4 : 3;
      expect(target.path).toBeOneOf(['rotation', 'translation']);
      const times = floats(sample.input, 1), values = floats(sample.output, stride);
      expect(times[0]).toBe(0);
      expect(times.at(-1)).toBeCloseTo(.68, 6);
      expect(times.slice(1).every((t, i) => t > times[i])).toBe(true);
      expect(values.every(Number.isFinite)).toBe(true);
      for (let j = 0; j < stride; j++) expect(values.at(-stride + j)).toBeCloseTo(values[j], 6);
      if (target.path === 'rotation') for (let i = 0; i < values.length; i += 4) {
        expect(Math.hypot(...values.slice(i, i + 4))).toBeCloseTo(1, 5);
        if (i > 0) expect(values.slice(i, i + 4).reduce((sum, v, j) => sum + v * values[i - 4 + j], 0)).toBeGreaterThanOrEqual(0);
      }
      if (track === 'Pelvis.translation') for (let i = 2; i < values.length; i += 3) expect(values[i]).toBeCloseTo(0, 6);
    }
    for (const track of ['Pelvis.translation', 'Ribcage.rotation', 'ThighR.rotation', 'ThighL.rotation', 'CalfR.rotation', 'CalfL.rotation', 'ForearmR.rotation', 'ForearmL.rotation', 'FootR.rotation', 'FootL.rotation']) expect(tracks.has(track)).toBe(true);
  });

  it.each(['art/masters/coastal_boat.glb', 'public/models/coastal_boat.glb'])('%s는 유일한 마디 이름과 정상적인 2.6초 Transform 클립을 포함한다', path => {
    const model=readModel(path), bytes=readFileSync(path);
    const binaryOffset=20+bytes.readUInt32LE(12)+8;
    const names=model.nodes.map(n=>n.name);
    expect(new Set(names).size).toBe(names.length);
    for (const part of ['BowRail','Fender','FenderCover','Mast','CabinTop','Windshield','Roof',
      'SidePanelL','SidePanelR','Foil','Transom','Thruster','SternRail','BowTip','Pennant']) expect(names).toContain(part+'0');
    const children=(part:string)=>model.nodes[names.indexOf(part+'0')].children?.map(i=>names[i]);
    expect(children('CabinTop')).toEqual(expect.arrayContaining(['Roof0','Windshield0']));
    expect(children('Roof')).toContain('Mast0');
    expect(children('Mast')).toContain('Pennant0');
    expect(model.animations.map(a=>a.name)).toEqual(['Transform']);
    const clip=model.animations[0];
    const accessed=new Set<string>();
    function floats(index:number):number[]{
      const a=model.accessors[index], view=model.bufferViews[a.bufferView!];
      expect(a.componentType).toBe(5126);
      const stride=a.type==='VEC4'?4:a.type==='VEC3'?3:1;
      expect(view.byteLength).toBe(a.count*stride*4);
      return Array.from({length:a.count*stride},(_,i)=>bytes.readFloatLE(binaryOffset+(view.byteOffset??0)+4*i));
    }
    for (const {target,sampler} of clip.channels){
      const name=names[target.node];
      expect(name).toBeDefined();
      expect(name?.startsWith('Pennant')).toBe(false);
      const key=name+'.'+target.path;
      expect(accessed.has(key)).toBe(false);accessed.add(key);
      const sample=clip.samplers[sampler], times=floats(sample.input), values=floats(sample.output);
      const input=model.accessors[sample.input], output=model.accessors[sample.output];
      expect(Array.isArray(input.min) && Array.isArray(input.max)).toBe(true);
      expect(times[0]).toBe(0);
      expect(times.at(-1)).toBeCloseTo(2.6,5);
      expect(times.slice(1).every((t,i)=>t>times[i])).toBe(true);
      expect(output.count).toBe(times.length);
      expect(values.every(Number.isFinite)).toBe(true);
      if (target.path==='rotation') for(let i=0;i<values.length;i+=4)
        expect(Math.hypot(...values.slice(i,i+4))).toBeCloseTo(1,5);
      if (target.path==='scale') expect(values.every(v=>v>=0)).toBe(true);
    }
    for (const key of ['Foil0.translation','BowTip0.translation','CabinTop0.translation','Mast0.rotation','Roof0.translation'])
      expect(accessed.has(key)).toBe(true);
    if (path.startsWith('public')){
      for(const part of ['CabinTop1','Mast1','Foil1','Thruster1','BowTip1','SternRail1']) expect(names).toContain(part);
      for(const part of ['Survey2','Hydrofoil2']){
        const c=clip.channels.find(c=>names[c.target.node]===part && c.target.path==='scale')!;
        const sampler=clip.samplers[c.sampler];
        expect(sampler.interpolation).toBe('STEP');
        expect(floats(sampler.input)[1]).toBeCloseTo(.69*2.6,5);
      }
    }
  });

  it('변신 배 모델은 용량과 추가 삼각형 예산을 지키며 생성 명세와 일치한다', () => {
    const rows=JSON.parse(readFileSync('art/manifest.json','utf8')) as {
      id:string; master:{ path:string; bytes:number; sha256:string; triangles:number };
      web:{ path:string; bytes:number; sha256:string; triangles:number[] }
    }[];
    const boat=rows.find(r=>r.id==='coastal_boat')!;
    expect(boat.web.bytes).toBeLessThan(800000);
    expect(boat.web.bytes-632720).toBeLessThanOrEqual(170000);
    expect(boat.web.triangles[0]-15602).toBeLessThanOrEqual(3000);
    for(const record of [boat.master,boat.web]){
      const bytes=readFileSync(record.path);
      expect(record.bytes).toBe(bytes.length);
      expect(record.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
      const model=readModel(record.path);
      function tris(i:number):number {
        const n=model.nodes[i];
        return (n.mesh===undefined?0:model.meshes[n.mesh].primitives.reduce((sum,p)=>sum+model.accessors[p.indices??p.attributes.POSITION].count/3,0))+
          (n.children??[]).reduce((sum,i)=>sum+tris(i),0);
      }
      if(Array.isArray(record.triangles)) expect([0,1,2].map(i=>tris(model.nodes.findIndex(n=>n.name==='LOD'+i)))).toEqual(record.triangles);
      else expect(tris(model.nodes.findIndex(n=>n.name==='Master'))).toBe(record.triangles);
    }
  });

  it('웹용 24종은 전체 배포 용량 목표 안에 들어간다', () => {
    expect(new Set(MODEL_NAMES).size).toBe(24);
    expect(MODEL_NAMES.reduce((sum, id) => sum + statSync(`public/models/${id}.glb`).size, 0)).toBeLessThan(SIZE_LIMIT_BYTES);
  });

  it('두 경계에서 7% 안쪽의 흔들림을 무시하며 큰 이동은 한 번에 반영한다', () => {
    const lod = (distance: number, previous?: number) => detail(distance, 10, 100, previous);
    expect([lod(9), lod(10), lod(100)]).toEqual([0, 1, 2]);
    expect([lod(10.6, 0), lod(10.8, 0), lod(9.4, 1), lod(9.2, 1)]).toEqual([0, 1, 1, 0]);
    expect([lod(106, 1), lod(108, 1), lod(94, 2), lod(92, 2)]).toEqual([1, 2, 2, 1]);
    expect([lod(150, 0), lod(1, 2)]).toEqual([2, 0]);
  });
});


describe('여행자 동작 고르기(달리기 구상 S-7)', () => {
  function walker(hasRun = true) {
    const clip = (name: string, duration: number) => new THREE.AnimationClip(name, duration, []);
    const scene = new THREE.Group();
    const animations = [clip('Idle', 4), clip('Walk', .8), clip('Wade', 1.2), clip('Camera', 1.1)];
    if (hasRun) animations.push(clip('Run', .68));
    const w = new WalkerAnimation({ scene, animations } as GLTF);
    const p = new THREE.Vector3();
    w.update(1 / 60, p, true, -1, false);
    const advance = (speed: number, n: number, dt = 1 / 60, depth = -1, calm = false) => {
      for (let i = 0; i < n; i++) {
        p.x += speed * dt;
        w.update(dt, p, true, depth, calm);
      }
      return w.clip;
    };
    return { w, p, advance };
  }

  it('2.8m/s는 Walk, 5.6m/s는 Run, 수심 0.15m 초과에서는 Wade', () => {
    const { w, advance } = walker();
    expect(advance(2.8, 10)).toBe('Walk');
    expect(advance(5.6, 10)).toBe('Run');
    expect(advance(5.6, 5, 1 / 60, .15)).toBe('Run');
    expect(advance(5.6, 5, 1 / 60, .2)).toBe('Wade');
    w.dispose();
  });

  it('0.2초에 한 번 그려도 달리기를 정상 이동으로 판단한다', () => {
    const { w, advance } = walker();
    expect(advance(5.6, 5, .2)).toBe('Run');
    w.dispose();
  });

  it('4.2m/s 둘레 ±0.2m/s에서 동작을 유지하고 경계를 넘으면 바꾼다', () => {
    const { w, advance } = walker();
    expect(advance(4.3, 5)).toBe('Walk');
    expect(advance(4.5, 5)).toBe('Run');
    expect(advance(4.1, 5)).toBe('Run');
    expect(advance(3.9, 5)).toBe('Walk');
    w.dispose();
  });

  it('순간 이동과 다시 보이는 첫 프레임은 정지로 판단한다', () => {
    const { w, p, advance } = walker();
    expect(advance(5.6, 10)).toBe('Run');
    p.x += 30;
    w.update(1 / 60, p, true, -1, false);
    expect(w.clip).toBe('Idle');
    w.update(1 / 60, p, false, -1, false);
    p.x += .1;
    w.update(1 / 60, p, true, -1, false);
    expect(w.clip).toBe('Idle');
    w.dispose();
  });

  it('구형 모델은 Run 없이도 Walk로 재생하고 정지 중 촬영은 Camera를 유지한다', () => {
    const { w, advance } = walker(false);
    expect(advance(5.6, 10)).toBe('Walk');
    expect(advance(0, 1, 1 / 60, -1, true)).toBe('Idle');
    w.raiseCamera();
    expect(advance(0, 10)).toBe('Camera');
    expect(advance(2.8, 1)).toBe('Walk');
    w.dispose();
  });
});
