import { describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { BoatFormPose, MovingModel } from './model-library';
import { Actors } from './actors';

/** 실제 모델의 마디 이름과 같은 구조로 자세 탐색을 GLB 생성과 분리하여 검사한다. */
function fixture() {
  const scene = new THREE.Group();
  const nodes = ['LOD0', 'LOD1', 'LOD2'].map(name => {
    const node = new THREE.Group(); node.name = name; scene.add(node); return node;
  });
  function named(parent: THREE.Object3D, name: string) {
    const o = new THREE.Group(); o.name = name; parent.add(o); return o;
  }
  const cabin = named(nodes[0], 'CabinTop0'), mast = named(cabin, 'Mast0'), pennant = named(mast, 'Pennant0');
  const foil = named(nodes[0], 'Foil0'), tip = named(nodes[0], 'BowTip0'), foil1 = named(nodes[1], 'Foil1');
  const survey = named(nodes[2], 'Survey2'), hydrofoil = named(nodes[2], 'Hydrofoil2');
  const v = (name: string, end: number[]) => new THREE.VectorKeyframeTrack(name + '.position', [0, 2.6], [0, 0, 0, ...end]);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const clip = new THREE.AnimationClip('Transform', 2.6, [
    v(cabin.name, [0, -.5, 0]), v(foil.name, [0, -.75, 0]), v(tip.name, [0, 0, -.6]), v(foil1.name, [0, -.75, 0]),
    new THREE.QuaternionKeyframeTrack(mast.name + '.quaternion', [0, 2.6], [0, 0, 0, 1, ...q.toArray()]),
    ...[survey, hydrofoil].map((node, i) => new THREE.VectorKeyframeTrack(node.name + '.scale',
      [0, .69 * 2.6, 2.6], i ? [0, 0, 0, 1, 1, 1, 1, 1, 1] : [1, 1, 1, 0, 0, 0, 0, 0, 0], THREE.InterpolateDiscrete)),
  ]);
  return { scene, nodes, clip, cabin, mast, pennant, foil, tip, foil1, survey, hydrofoil };
}

describe('쾌속정의 같은 클립 시각을 앞뒤로 찾기', () => {
  it('정확히 끝에 닿은 뒤에도 뒤로 감고 같은 자세에서는 연산을 생략한다', () => {
    const f = fixture();
    const pose = new BoatFormPose(f.scene, f.clip);
    const at = (p: number) => {
      pose.setProgress(p);
      return [...f.cabin.position.toArray(), ...f.mast.quaternion.toArray(), ...f.foil.position.toArray(), ...f.tip.position.toArray(), ...f.foil1.position.toArray()];
    };
    const start = at(0), half = at(.5), end = at(1);
    expect(f.foil.position.y).toBeCloseTo(-.75, 5);
    expect(f.tip.position.z).toBeCloseTo(-.6, 5);
    expect(f.foil1.position.y).toBeCloseTo(f.foil.position.y, 5);
    expect(at(.5)).toEqual(half);
    expect(at(0)).toEqual(start);
    expect(at(1)).toEqual(end);
    expect(at(.25)).not.toEqual(half);
    expect(at(1)).toEqual(end);
    for (let i = 0; i < 300; i++) expect(pose.setProgress(1)).toBe(false);
    pose.dispose();
  });

  it('LOD2 경계와 흔들림 줄이기에서 하나의 자세만 보인다', () => {
    const f = fixture();
    const pose = new BoatFormPose(f.scene, f.clip);
    const root = new THREE.Group(); root.add(f.scene);
    const model = new MovingModel(root, 34, 127);
    pose.setProgress(.689);
    model.update(new THREE.Vector3(0, 0, 145), 0, false);
    expect(f.nodes.map(n => n.visible)).toEqual([false, false, true]);
    expect([f.survey.visible, f.hydrofoil.visible]).toEqual([true, false]);
    pose.setProgress(.69);
    expect([f.survey.visible, f.hydrofoil.visible]).toEqual([false, true]);
    expect(f.hydrofoil.scale.x).toBe(1);
    pose.setProgress(.5, true);
    expect(f.foil.position.y).toBeCloseTo(0);
    pose.setProgress(.5001, true);
    expect(f.foil.position.y).toBeCloseTo(-.75);
    model.update(new THREE.Vector3(0, 0, 59), 1, true);
    expect(f.nodes.map(n => n.visible)).toEqual([false, true, false]);
    expect(f.foil1.position.y).toBeCloseTo(-.75);
    expect(f.pennant.rotation.y).toBe(0);
    pose.dispose();
  });

  it('임시 배가 접히고 늦게 도착한 GLB에 현재 자세가 적용되며 설정이 즉시 반영된다', () => {
    const actors = new Actors();
    const visual = { p: .4, mix: 0, v: 3, steer: 0 };
    const height = actors.placeBoat(0, 0, 0, 0, -10, 0, visual);
    const tempCab = actors.boat.children[1];
    expect(tempCab.scale.y).toBeLessThan(1);
    expect(height).toBe(0);
    const f = fixture();
    actors.attach('coastal_boat', { scene: f.scene, animations: [f.clip] } as GLTF);
    expect(f.foil.position.y).toBeCloseTo(-.75 * visual.p);
    const raised = actors.placeBoat(1, 2, .5, 0, -10, 0, { ...visual, p: 1, mix: 1, v: 16.8, steer: 1 });
    expect(raised).toBe(.35);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(actors.boat.quaternion);
    expect(up.y).toBeLessThan(1);
    actors.calm = true;
    actors.placeBoat(1, 2, .5, 0, -10, 0, { ...visual, p: 1, mix: 1, v: 16.8, steer: 1 });
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(actors.boat.quaternion).y).toBeCloseTo(1);
    expect(actors.boat.position.y).toBe(.35);
    actors.dispose();
  });

  it('실제 웹용 GLB의 가까운 마디와 중간 마디를 같은 진행도로 왕복한다', async () => {
    // Node에서는 픽셀 생성만 대신하고 GLTFLoader의 실제 버퍼·애니메이션 로딩을 사용한다.
    vi.stubGlobal('self', globalThis);
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    try {
      const bytes = await readFile('public/models/coastal_boat.glb');
      const asset = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
      const clip = asset.animations.find(c => c.name === 'Transform')!;
      expect(clip.duration).toBeCloseTo(2.6, 5);
      const pose = new BoatFormPose(asset.scene, clip);
      const nodes = ['CabinTop0', 'Mast0', 'Foil0', 'BowTip0', 'Foil1'].map(n => asset.scene.getObjectByName(n)!);
      const positions = () => nodes.map(n => [...n.position.toArray(), ...n.quaternion.toArray(), ...n.scale.toArray()]);
      pose.setProgress(0);
      const start = positions();
      pose.setProgress(.5);
      const half = positions();
      pose.setProgress(1);
      const end = positions();
      expect(end[0][1] - start[0][1]).toBeCloseTo(-.5, 5);
      expect(end[2][1] - start[2][1]).toBeCloseTo(-.75, 5);
      expect(end[3][2] - start[3][2]).toBeCloseTo(-.6, 5);
      expect(end[4][1] - start[4][1]).toBeCloseTo(-.75, 5);
      pose.setProgress(.5);
      expect(positions()).toEqual(half);
      pose.setProgress(0);
      expect(positions()).toEqual(start);
      pose.setProgress(1);
      expect(positions()).toEqual(end);
      pose.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
