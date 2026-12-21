import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SoyaScene } from './scene';
import type { SoyaLayout, SoyaPoint } from './layout';
import { CAMP_DEFAULT } from './life';
import type { SoyaEcology, Track } from './ecology';

const pt = (x: number, z: number): SoyaPoint => ({ x, y: 6, z });

function makeLayout(): SoyaLayout {
  const points = {
    T: pt(0, 0),
    V: pt(10, 0),
    L: pt(20, 0),
    D: pt(30, 0),
    P: pt(40, 0),
    A: pt(50, 0),
    W: pt(60, 0),
    K: pt(70, 0),
    C: pt(80, 0),
    S: pt(90, 0),
  };
  return {
    points,
    routes: [
      { id: 'r-wood', from: 'T', to: 'V', surface: 'wood', width: 2, points: [points.T, points.V] },
      { id: 'r-trail', from: 'V', to: 'L', surface: 'trail', width: 2, points: [points.V, points.L] },
      { id: 'r-sand', from: 'L', to: 'D', surface: 'sand', width: 2, points: [points.L, points.D] },
    ],
  } as unknown as SoyaLayout;
}

describe('SoyaScene batching and material safety', () => {
  it('renders far below draw-call budget even with 24 tracks and keeps opaque materials FrontSide', () => {
    const scene = new SoyaScene(() => 6, makeLayout());
    const tracks: Track[] = Array.from({ length: 24 }, (_, i) => ({
      id: `t-${i}`,
      x: i * 0.4,
      y: 6,
      z: 0,
      yaw: 0,
      side: i % 2 ? 1 : -1,
      opacity: 0.7,
      flooded: false,
    }));
    const ecology = {
      bird: { visible: true, x: 2, y: 6, z: 0, yaw: 0, phase: 0, action: 'look', support: 1 },
      life: [],
      tracks,
    } as unknown as SoyaEcology;
    scene.update(ecology, 12, false, 0.1, 'summer');

    let meshes = 0;
    let instanced = 0;
    scene.root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        instanced++;
        expect(o.count).toBe(24);
        expect((o.material as THREE.ShaderMaterial).fragmentShader).toMatch(/\n#include <colorspace_fragment>\n/);
      } else if (o instanceof THREE.Mesh) {
        meshes++;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        if (o.name !== 'sy-paths' && o.name !== 'sy-route-strips') {
          for (const m of mats) expect(m.side).toBe(THREE.FrontSide);
        }
      }
    });
    expect(instanced).toBe(1);
    expect(meshes).toBeLessThan(70);

    const routeStrips = scene.root.getObjectByName('sy-route-strips') as THREE.Mesh;
    expect(routeStrips).toBeDefined();
    expect((routeStrips.material as THREE.Material).side).toBe(THREE.DoubleSide);
    const colors = routeStrips.geometry.getAttribute('color') as THREE.BufferAttribute;
    const woodExpected = new THREE.Color(0xb69a72);
    expect(colors.getX(0)).toBeCloseTo(woodExpected.r, 4);
    expect(colors.getY(0)).toBeCloseTo(woodExpected.g, 4);
    expect(colors.getZ(0)).toBeCloseTo(woodExpected.b, 4);

    scene.dispose();
    expect(scene.root.children).toHaveLength(0);
  });
  it('renders only confirmed camp props and releases replaced geometry',()=>{
    const layout={...makeLayout(),radii:{C:4},gameOnlyExtensions:true};
    const scene=new SoyaScene(()=>6,layout);
    const memory={revision:1,layoutRev:1,items:structuredClone([...CAMP_DEFAULT])};
    scene.setCamp(memory);
    const mesh=scene.root.getObjectByName('sy-confirmed-camp') as THREE.Mesh;
    expect(mesh.geometry.getAttribute('position').count).toBeGreaterThan(500);
    let disposed=false;mesh.geometry.addEventListener('dispose',()=>{disposed=true;});
    scene.setCamp({...memory,revision:2,items:[]});
    expect(disposed).toBe(true);expect(scene.root.getObjectByName('sy-confirmed-camp')).toBeUndefined();
    expect(scene.root.getObjectByName('sy-fictional-night-sky')).toBeDefined();
    scene.dispose();
  });
});
