import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three';
import { Trails } from './trails';
import type { BoatVisualState } from './actors';

function sample(height: number) {
  const trails = new Trails();
  trails.setGroundGrid(2500);
  const boat = { x: 0, z: -12, h: 0 };
  const person = { x: 0, z: 0 };
  const batch = (name: string) => trails.group.getObjectByName(name) as Mesh;
  let t = 0;
  function run(frames: number, dz: number, walking: boolean, tide = 0, calm = false, dt = .05, visual?: BoatVisualState, structuralSupport = false) {
    for (let i = 0; i < frames; i++) {
      (walking ? person : boat).z += dz;
      t += dt;
      trails.update(dt, t, tide, calm, boat, person, walking, () => height, visual, structuralSupport);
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

  it('같은 5.6m를 걸으면 발자국 5개, 달리면 3개가 생긴다', () => {
    const walk = sample(.13), dash = sample(.13);
    walk.run(56, .1, true);
    expect(walk.sand.geometry.drawRange.count).toBe(6 + 5 * 6);
    dash.run(20, .28, true);
    expect(dash.sand.geometry.drawRange.count).toBe(6 + 3 * 6);
    walk.trails.dispose();
    dash.trails.dispose();
  });

  it('구조물 위 달리기는 아래 바다에 발자국과 물보라를 남기지 않는다', () => {
    const { run, sand, spray, trails } = sample(-4);
    run(20, .28, true, 0, false, .05, undefined, true);
    expect(sand.geometry.drawRange.count).toBe(0);
    expect(spray.geometry.drawRange.count).toBe(6); // 배 바닥 그림자만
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

  it.each([5, 10, 30, 60, 120])('쾌속정 16.8m/s의 물살은 %dHz에서 끊기지 않고 상한 안에 머문다', hz => {
    const { run, wake, boat, trails } = sample(-5);
    const visual = { p: 1, mix: 1, v: 16.8, steer: 0 };
    const dt = 1 / hz;
    run(hz * 5, visual.v * dt, false, 0, false, dt, visual);
    expect(wake.visible).toBe(true);
    expect(wake.geometry.drawRange.count).toBeLessThanOrEqual(84 * 6);
    const pos = wake.geometry.getAttribute('position');
    const last = wake.geometry.drawRange.count / 3;
    expect(last).toBeGreaterThan(2);
    // 이전 2.8초간 간 물살의 대부분이 남아 있다.
    expect(pos.getZ(last - 1) - pos.getZ(0)).toBeGreaterThan(25);
    boat.z += 50;
    run(1, 0, false, 0, false, dt, visual);
    expect(wake.visible).toBe(false);
    trails.dispose();
  });

  it('물보라는 기존 묶음에 최대 24개를 넣고 줄이기 설정에서는 모두 뺀다', () => {
    const { run, spray, trails } = sample(-5);
    const visual = { p: 1, mix: 1, v: 16.8, steer: 0 };
    run(20, .84, false, 0, false, .05, visual);
    expect(spray.geometry.drawRange.count / 6).toBe(25); // 배 밑 그늘 + 물방울
    expect(trails.group.children).toHaveLength(3);
    run(1, .84, false, 0, true, .05, visual);
    expect(spray.geometry.drawRange.count).toBe(6);
    run(1, .84, false, 0, false, .05, { ...visual, lowEffects: true });
    expect(spray.geometry.drawRange.count).toBe(6);
    run(1, 0, false, 0, false, .05, { ...visual, v: 0 });
    expect(spray.geometry.drawRange.count).toBe(6);
    trails.dispose();
  });
});
