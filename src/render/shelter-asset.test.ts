import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IjakLayout } from '../ijak/layout';
import { harborPlacements } from '../world/coastal-plan';
import { Heightfield, decodeU16, type HeightfieldMeta } from '../world/heightfield';
import { planHarbor, type ShelterSpec } from '../world/harbor-plan';
import { toGamePlaces, type Places } from '../world/places';
import { buildIjakAccent, IjakScene } from './ijak-scene';

const assets = [
  ['public/models/waiting_shelter.glb', 164036, '820a6a3b9dadf1d2afb34089836d8d181bfbb3de391e2c3f905b15daaa42784f', [1216, 388, 74]],
  ['public/models/ijak_awning.glb', 203388, 'e4962c455ea6c71ea1591368c2f232792230dee074f9c0b44b24e93f6a6bb232', [2888, 144, 64]],
] as const;
function readGlb(path: string) {
  const data = readFileSync(path);
  expect(data.toString('ascii', 0, 4)).toBe('glTF');
  expect(data.readUInt32LE(4)).toBe(2);
  expect(data.readUInt32LE(8)).toBe(data.length);
  return { data, doc: JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12))) };
}

function sites() {
  const meta: HeightfieldMeta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8'));
  const places: Places = JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8'));
  const bytes = readFileSync('public/terrain/ijak.u16');
  const hf = new Heightfield(meta, decodeU16(new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2), meta.hmin, meta.hmax));
  return planHarbor(toGamePlaces(places, meta.scale), (x, z) => hf.heightAt(x, z));
}

function makeScene(site: ShelterSpec) {
  const loc = { x: site.x + 350, z: site.z + 350, y: 10 };
  const layout: IjakLayout = {
    rampEnd: loc,
    zones: {
      plaza: { ...loc, id: 'plaza', name: 'plaza', radius: 4 },
      music: { ...loc, x: loc.x + 10, id: 'music', name: 'music', radius: 4 },
    },
    routes: [],
    bridgeWalkable: false,
  };
  const scene = new IjakScene(layout, () => 10, site, { walks: false, exhibit: false, residents: false, music: false });
  const frame = scene.group.children.find(o => o.position.x === site.x && o.position.z === site.z)!;
  expect(frame).toBeDefined();
  const root = frame.children[0];
  return { scene, frame, root, fallback: root.children[0] };
}

const awningY = (object: THREE.Object3D) => {
  const mesh = object as THREE.Mesh<THREE.BufferGeometry>;
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox!;
};
const awningMesh = () => new Response(Uint8Array.from(readFileSync(assets[1][0])).buffer);

afterEach(() => vi.unstubAllGlobals());

describe('A002 shelter and A003 wall-bracket awning remaster', () => {
  it.each(assets)('%s matches the uploaded game kit and has the intended compact LODs', (file, bytes, hash, tris) => {
    const { data, doc } = readGlb(file);
    expect(data.length).toBe(bytes);
    expect(createHash('sha256').update(data).digest('hex')).toBe(hash);
    expect(doc.materials).toHaveLength(1);
    expect(doc.buffers.every((buffer: { uri?: string }) => !buffer.uri)).toBe(true);
    expect((doc.images ?? []).every((image: { uri?: string; bufferView?: number }) => !image.uri && Number.isInteger(image.bufferView))).toBe(true);
    for (let i = 0; i < 3; i++) {
      const node = doc.nodes.find((node: { name: string }) => node.name === 'LOD' + i);
      expect(node).toBeDefined();
      expect(node.translation ?? [0, 0, 0]).toEqual([0, 0, 0]);
      expect(node.scale ?? [1, 1, 1]).toEqual([1, 1, 1]);
      const mesh = doc.meshes[node.mesh];
      expect(mesh.primitives).toHaveLength(1);
      const p = mesh.primitives[0];
      expect(doc.accessors[p.indices].count / 3).toBe(tris[i]);
      const { min, max } = doc.accessors[p.attributes.POSITION];
      if (file.includes('awning')) {
        // The kit specifically removes the floating front posts from all LODs.
        expect(min[1]).toBeGreaterThan(1.7);
        expect(max[1]).toBeLessThan(2.45);
        expect(min[2]).toBeGreaterThan(1.69);
        expect(min[2]).toBeLessThan(1.77);
        expect(max[2]).toBeGreaterThan(2.79);
      } else {
        expect(min[1]).toBeCloseTo(0, 6);
        expect(max[1]).toBeCloseTo(3, 1);
        expect(max[0]).toBeCloseTo(3, 1);
        expect(min[0]).toBeCloseTo(-3, 1);
      }
    }
  });

  it('keeps all three shelter sites and the Daeijak awning at the same unscaled model origin', () => {
    const plan = sites();
    expect(plan.shelters.map(s => s.id).sort()).toEqual(['daeijak-sh', 'seungbong-sh', 'soijak-sh']);
    const placements = harborPlacements(plan).waiting_shelter;
    for (const [i, s] of plan.shelters.entries()) {
      expect(placements[i]).toMatchObject({ x: s.x, y: s.floorY, z: s.z, yaw: s.yaw, sx: 1, sy: 1, sz: 1 });
    }
    const site = plan.shelters.find(s => s.id === 'daeijak-sh')!;
    expect(site.baseY0).not.toBeNull();
    expect(site.floorY - site.baseY0!).toBeGreaterThan(3);
    const { scene, frame, root, fallback } = makeScene(site);
    try {
      root.updateWorldMatrix(true, false);
      const p = placements[plan.shelters.indexOf(site)];
      expect(root.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(p.x, p.y, p.z))).toBeLessThan(.01);
      expect(frame.rotation.y).toBe(site.yaw);
      expect(root.scale.toArray()).toEqual([1, 1, 1]);
      expect(awningY(fallback).min.y).toBeGreaterThan(1.7);
    } finally { scene.dispose(); }
  });

  it('never restores the old front posts in any generated fallback LOD', () => {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true });
    try {
      for (let i = 0; i < 3; i++) {
        const g = buildIjakAccent('ijak_awning', i, material);
        expect(awningY(g).min.y).toBeGreaterThan(1.7);
        expect(awningY(g).max.y).toBeLessThan(2.45);
        expect(g.geometry.getAttribute('position').count / 3).toBe(assets[1][3][i]);
        g.geometry.dispose();
      }
    } finally { material.dispose(); }
  });

  it('replaces fallback once after successful GLB fetch and switches exclusively between LODs', async () => {
    const site = sites().shelters.find(s => s.id === 'daeijak-sh')!;
    const fetchMock = vi.fn(async () => awningMesh());
    vi.stubGlobal('fetch', fetchMock);
    const { scene, root, fallback } = makeScene(site);
    const updateAt = (d: number) => scene.update(new THREE.Vector3(site.x + d, site.floorY, site.z), .016, 12, true);
    try {
      updateAt(13);
      await vi.waitFor(() => expect(fallback.visible).toBe(false));
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(String(fetchMock.mock.calls[0])).toContain('models/ijak_awning.glb');
      expect(root.children).toHaveLength(2); // one hidden fallback, one loaded GLB
      const loaded = root.children[1];
      for (const [d, index] of [[13, 0], [49, 1], [165, 2], [88, 1], [29, 0]]) {
        updateAt(d);
        expect([0, 1, 2].map(n => loaded.getObjectByName('LOD' + n)?.visible)).toEqual([0, 1, 2].map(n => n === index));
        expect(fallback.visible).toBe(false);
      }
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally { scene.dispose(); }
  });

  it('preserves the corrected fallback for a failed asset and allows a new scene to load it', async () => {
    const site = sites().shelters.find(s => s.id === 'daeijak-sh')!;
    const camera = new THREE.Vector3(site.x + 15, site.floorY, site.z);
    const fetchMock = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const initial = makeScene(site);
    try {
      initial.scene.update(camera, .016, 12, true);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(initial.fallback.visible).toBe(true);
      expect(initial.root.children).toHaveLength(1);
      expect(awningY(initial.fallback).min.y).toBeGreaterThan(1.7);
    } finally { initial.scene.dispose(); }
    fetchMock.mockImplementation(async () => awningMesh());
    const replacement = makeScene(site);
    try {
      replacement.scene.update(camera, .016, 12, true);
      await vi.waitFor(() => expect(replacement.fallback.visible).toBe(false));
      expect(replacement.root.children).toHaveLength(2);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally { replacement.scene.dispose(); }
  });
});
