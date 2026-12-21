import { describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Actors } from './actors';

function anchor(boat: THREE.Object3D, name: string) {
  let result: THREE.Object3D | undefined;
  const find = (o: THREE.Object3D) => {
    if (result || (o !== boat && !o.visible)) return;
    if (o.name === name) { result = o; return; }
    o.children.forEach(find);
  };
  find(boat);
  expect(result).toBeDefined();
  return result!;
}

describe('A007 선수 계류선 접점', () => {
  it('대체 선박의 양쪽 접점은 눈에 보이는 클리트에 있고 배의 자세를 따른다', () => {
    const actors = new Actors();
    for (const sign of [-1, 1]) {
      const node=anchor(actors.boat, sign < 0 ? 'A007CleatAnchorL' : 'A007CleatAnchorR');
      expect(node.position.x).toBeCloseTo(sign * .77598081, 6);
      expect(node.position.y).toBeCloseTo(.812, 6);
      const ray = new THREE.Raycaster(new THREE.Vector3(sign*.75, 2, -1.49), new THREE.Vector3(0,-1,0));
      actors.boat.updateWorldMatrix(true,true);
      const hull=actors.boat.children[0];
      const hit=ray.intersectObject(hull, false)[0];
      expect(hit).toBeDefined();
      expect(hit.point.y).toBeCloseTo(.755, 2);
      expect(actors.boat.getObjectByName(sign < 0 ? 'A007CleatVisualL':'A007CleatVisualR')).toBeDefined();
      actors.placeBoat(3,-2,.6,4,-10,1);
      actors.boat.updateWorldMatrix(true,true);
      const world=node.getWorldPosition(new THREE.Vector3());
      const local=actors.boat.worldToLocal(world);
      expect(local.distanceTo(node.position)).toBeLessThan(1e-6);
      actors.placeBoat(0,0,-Math.PI,0,-10,0);
    }
    actors.dispose();
  });

  it('실제 GLB의 LOD0/1/2 전환에서도 각 클리트와 해당 접점을 사용한다', async () => {
    vi.stubGlobal('self', globalThis);
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    try {
      const bytes=await readFile('public/models/coastal_boat.glb');
      const model=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
      const actors=new Actors();
      actors.attach('coastal_boat',model);
      for (const [distance,lod,x,y,visual] of [[0,0,1.09198081,.907,false],[60,1,1.09198081,.907,true],[150,2,.97598081,.952,true]] as const) {
        actors.animate(new THREE.Vector3(distance,0,0),.016,0,0);
        const current=model.scene.getObjectByName('LOD'+lod)!;
        expect(current.visible).toBe(true);
        for (const sign of [-1,1]) {
          const name=sign<0?'A007CleatAnchorL':'A007CleatAnchorR';
          const node=anchor(actors.boat,name);
          expect(node.parent).toBe(current);
          expect(node.position.x).toBeCloseTo(sign*x,6);
          expect(node.position.y).toBeCloseTo(y,6);
          expect(node.position.z).toBeCloseTo(-1.49,6);
          expect(!!current.getObjectByName(sign<0?'A007CleatVisualL':'A007CleatVisualR')).toBe(visual);
        }
        actors.setPhotoMode(true);
        expect(anchor(actors.boat,'A007CleatAnchorL').parent).toBe(current);
        actors.setPhotoMode(false);
      }
      actors.dispose();
    } finally { vi.unstubAllGlobals(); }
  });
});
