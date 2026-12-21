import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fenderContact, fenderMaterial } from './fender-material';
import { tideMaterial } from './model-library';
import { makePierShapes } from './pier-shapes';
import { coastalPlan } from '../world/coastal-plan';
import { makeUniformsForTest } from './harbor-shapes-test-helpers';
import { level, maxOver, nextCrossing, PROTOTYPE_MODEL } from '../tide/model';

describe('A006 fender contact material', () => {
  const P = PROTOTYPE_MODEL;

  it('leaves the 3.90m toe entirely dry on a rising +3.80m tide', () => {
    const t = nextCrossing(P, 6, 3.8, true)!;
    const water = level(P, t);
    expect(water).toBeCloseTo(3.8, 6);
    expect(fenderContact(3.90, water, maxOver(P, t))).toEqual({ wet: 0, submerged: 0 });
    expect(fenderContact(5.10, water, maxOver(P, t))).toEqual({ wet: 0, submerged: 0 });
    // If the tide is just millimetres below the foot there is no wet rubber
    // yet. This also guards against the old material's 6cm wet band minimum.
    expect(fenderContact(3.90, 3.897, 3.897)).toEqual({ wet: 0, submerged: 0 });
  });

  it('keeps the 13cm history band when the same +3.80m tide falls', () => {
    const t = nextCrossing(P, 0, 3.8, false)!;
    const water = level(P, t);
    const top = maxOver(P, t);
    expect(water).toBeCloseTo(3.8, 6);
    expect(top).toBeCloseTo(4.03, 2);
    expect(fenderContact(3.9, water, top)).toEqual({ wet: 1, submerged: 0 });
    expect(fenderContact(3.97, water, top)).toEqual({ wet: 1, submerged: 0 });
    const feather = fenderContact(4.014, water, top);
    expect(feather.wet).toBeGreaterThan(0);
    expect(feather.wet).toBeLessThan(1);
    expect(feather.submerged).toBe(0);
    expect(fenderContact(4.03, water, top)).toEqual({ wet: 0, submerged: 0 });
  });

  it('has the same submerged and wet band during high tide, then dries', () => {
    expect(fenderContact(3.90, 4.03, 4.03)).toEqual({ wet: 1, submerged: 1 });
    expect(fenderContact(4.05, 4.03, 4.03)).toEqual({ wet: 0, submerged: 0 });
    expect(fenderContact(3.90, 2.00, 3.87)).toEqual({ wet: 0, submerged: 0 });
    expect(fenderContact(3.90, 4.02, 3.80)).toEqual({ wet: 1, submerged: 1 });
  });

  it('keeps the same contact behavior if the model cannot be loaded', () => {
    const sea = makeUniformsForTest();
    const plan = coastalPlan([], [], null, () => 5);
    const pose = {x:0, y:5.1, z:0, yaw:0, sx:1, sy:1, sz:1, shade:1};
    plan.pier_fender = [pose];
    plan.pier_ladder = [pose];
    const root = makePierShapes(plan, sea);
    const rubber = root.getObjectByName('pier_fender') as THREE.InstancedMesh;
    const ladder = root.getObjectByName('pier_ladder') as THREE.InstancedMesh;
    expect((rubber.material as THREE.Material).customProgramCacheKey()).toBe('iiv-fender-a006-pbr-v1');
    expect((ladder.material as THREE.Material).customProgramCacheKey()).toBe('iiv-tidal-pbr-v1');
    expect(rubber.count).toBe(1);
    root.traverse(o => {
      if (o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
        o.dispose();
      }
    });
  });

  it('uses live sea uniforms and world position for individual and instanced LODs', () => {
    const sea = makeUniformsForTest();
    const m = new THREE.MeshStandardMaterial();
    const plain = new THREE.MeshStandardMaterial();
    fenderMaterial(m, sea);
    tideMaterial(plain, sea);
    expect(m.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as Parameters<THREE.Material['onBeforeCompile']>[0];
    m.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.iivFenderWater).toBe(sea.uWater);
    expect(shader.uniforms.iivFenderWetTop).toBe(sea.uWet);
    sea.uWater.value = 3.8;
    sea.uWet.value = 4.03;
    expect(shader.uniforms.iivFenderWater.value).toBe(3.8);
    expect(shader.uniforms.iivFenderWetTop.value).toBe(4.03);
    expect(shader.vertexShader).toContain('#ifdef USE_INSTANCING');
    expect(shader.vertexShader).toContain('instanceMatrix * fenderPosition');
    expect(shader.vertexShader).toContain('(modelMatrix * fenderPosition).y');
    expect(shader.fragmentShader).toContain('max(iivFenderWater, iivFenderWetTop)');
    expect(shader.fragmentShader).toContain('smoothstep(contactTop-fenderEdge, contactTop, iivFenderY)');
    expect(shader.fragmentShader).toContain('smoothstep(.12,.70,metalnessFactor)');
    expect(shader.fragmentShader).toContain('roughnessFactor = mix(roughnessFactor');
    expect(shader.fragmentShader.indexOf('float fenderSteel')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <metalnessmap_fragment>'));
    expect(shader.fragmentShader.indexOf('float fenderSteel')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <roughnessmap_fragment>'));
  });
});
