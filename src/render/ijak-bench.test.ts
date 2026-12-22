import { readFileSync } from 'node:fs';
import { Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { fitBench } from './ijak-bench';

describe('A009 bench', () => {
  it('keeps the geometry within the game budget and fits all four feet at each distance', async () => {
    const bytes = readFileSync('public/models/village_bench.glb');
    expect(bytes.byteLength).toBeLessThanOrEqual(64 * 1024);
    const scene = (await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')).scene;
    // Combination of forward and side slopes seen at the Daeijak plaza.
    const ground = (x: number, z: number) => .08157 * x - .12927 * z;
    for (const [level, budget] of [1100, 300, 64].entries()) {
      const mesh = scene.getObjectByName('LOD' + level) as Mesh;
      expect(mesh).toBeInstanceOf(Mesh);
      expect(mesh.material).not.toBeInstanceOf(Array);
      expect((mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3).toBeLessThanOrEqual(budget);
      const original = mesh.geometry.getAttribute('position');
      mesh.geometry.computeBoundingBox();
      expect(mesh.geometry.boundingBox!.min.y).toBeCloseTo(0, 5);
      const geometry = mesh.geometry.clone();
      fitBench(geometry, ground);
      const adjusted = geometry.getAttribute('position');
      const normals = geometry.getAttribute('normal');
      const feet = new Set<string>();
      for (let i = 0; i < original.count; i++) {
        const {x, y, z} = new Vector3().fromBufferAttribute(original, i);
        if (y >= .28) expect(adjusted.getY(i)).toBe(y);
        if (y < .00001) {
          feet.add(String(Math.sign(x)) + ',' + String(Math.sign(z)));
          expect(adjusted.getY(i) - ground(x, z)).toBeCloseTo(-.002, 5);
        }
        expect(Math.abs(new Vector3().fromBufferAttribute(normals, i).length() - 1)).toBeLessThan(.009);
      }
      expect(feet.size).toBe(4);
      geometry.dispose();
    }
  });
});
