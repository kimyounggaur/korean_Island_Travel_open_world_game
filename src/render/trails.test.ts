import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three';
import { Trails } from './trails';

function sample(height: number) {
  const trails = new Trails();
  trails.setGroundGrid(2500);
  const boat = { x: 0, z: -12, h: 0 };
  const person = { x: 0, z: 0 };
  const batch = (name: string) => trails.group.getObjectByName(name) as Mesh;
  let t = 0;
  function run(frames: number, dz: number, walking: boolean, tide = 0, calm = false) {
    for (let i = 0; i < frames; i++) {
      (walking ? person : boat).z += dz;
      t += .05;
      trails.update(.05, t, tide, calm, boat, person, walking, () => height);
    }
  }
  return { trails, run, boat, sand: batch('sand-prints'), spray: batch('sea-spray'), wake: batch('boat-wake') };
}

describe('풀등 발자국과 항적', () => {
  it('모래 위 장화 자국은 양발이 번갈아 찍히고 물이 지나간 뒤 되살아나지 않는다', () => {
    const { run, sand, trails } = sample(.13);
    run(20, .1, true);
    expect(sand.geometry.drawRange.count).toBe(18); // 그림자 + 두 발
    const pos = sand.geometry.getAttribute('position');
    const center = (i: number) => (pos.getX(i) + pos.getX(i + 3)) / 2;
    expect(center(4) * center(8)).toBeLessThan(0);
    expect(pos.getY(4)).toBeCloseTo(.143, 4);
    run(1, 0, true, .16);
    run(1, 0, true);
    expect(sand.geometry.drawRange.count).toBe(6);
    trails.dispose();
  });

  it('물걷기는 발자국 대신 파문을 내며 흔들림 줄이기는 튀는 물방울을 끈다', () => {
    const { run, sand, spray, trails } = sample(-.22);
    run(15, .05, true);
    expect(sand.geometry.drawRange.count).toBe(6);
    expect(spray.geometry.drawRange.count).toBeGreaterThan(12);
    run(1, 0, true, 0, true);
    expect(spray.geometry.drawRange.count).toBe(12); // 배 아래 그림자 + 한 번의 파문
    run(20, 0, true);
    expect(spray.geometry.drawRange.count).toBe(6);
    trails.dispose();
  });

  it('항적은 실제 이동 경로를 따르고 위치가 크게 바뀌거나 정지하면 사라진다', () => {
    const { run, wake, boat, trails } = sample(-4);
    run(70, .42, false);
    expect(wake.visible).toBe(true);
    expect(wake.geometry.drawRange.count).toBeLessThanOrEqual(84 * 6);
    const pos = wake.geometry.getAttribute('position');
    expect(pos.getX(0)).toBeLessThan(0);
    expect(pos.getX(1)).toBeGreaterThan(0);
    boat.x += 50;
    run(1, 0, false);
    expect(wake.visible).toBe(false);
    run(10, .4, false);
    expect(wake.visible).toBe(true);
    run(60, 0, false);
    expect(wake.visible).toBe(false);
    trails.clear();
    expect(trails.group.children.some(child => child.visible)).toBe(false);
    trails.dispose();
    expect(trails.group.children).toHaveLength(0);
  });
});
