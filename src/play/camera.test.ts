import { describe, expect, it } from 'vitest';
import { CAM, CameraRig, boatFov, camFloor, clampPitch, followPose, widen } from './camera';

const flat = () => 0;

describe('따라가는 카메라', () => {
  it('배 가까이 보기: 뒤 13 m, 위 5.2 m(+바라보는 높이 1.2)에서 앞 4 m를 본다', () => {
    const p = followPose({ x: 10, z: 20, y: 0, yaw: 0 }, false, false, 0, flat, 0);
    expect(p.px).toBeCloseTo(10);
    expect(p.pz).toBeCloseTo(7);
    expect(p.py).toBeCloseTo(6.4);
    expect(p.lx).toBeCloseTo(10);
    expect(p.lz).toBeCloseTo(24);
    expect(p.ly).toBeCloseTo(1.2);
  });

  it('바라보는 방향(yaw)을 돌리면 카메라는 그 반대쪽 뒤에 선다', () => {
    const p = followPose({ x: 0, z: 0, y: 0, yaw: Math.PI / 2 }, false, false, 0, flat, 0);
    expect(p.px).toBeCloseTo(-13);
    expect(p.pz).toBeCloseTo(0);
    expect(p.lx).toBeCloseTo(4);
  });

  it('높이 보기: 뒤 40 m, 위 44 m, 앞 10 m', () => {
    const p = followPose({ x: 0, z: 0, y: 0, yaw: 0 }, false, true, 0, flat, 0);
    expect(p.pz).toBeCloseTo(-40);
    expect(p.py).toBeCloseTo(45.2);
    expect(p.lz).toBeCloseTo(10);
  });

  it('쾌속정 가까이 보기의 거리·높이·앞쪽 주시는 성능 섞임으로 이어진다', () => {
    const t = { x: 0, z: 0, y: 0, yaw: 0 };
    const pose = (mix: number) => followPose(t, false, false, 0, flat, 0, 16 / 9, mix);
    expect(pose(0)).toEqual(followPose(t, false, false, 0, flat, 0));
    expect(pose(.5).pz).toBeCloseTo(-14.9);
    expect(pose(.5).py).toBeCloseTo(6.7);
    expect(pose(.5).lz).toBeCloseTo(5);
    expect(pose(1).pz).toBeCloseTo(-16.8);
    expect(pose(1).py).toBeCloseTo(7);
    expect(pose(1).lz).toBeCloseTo(6);
    expect(followPose(t, false, true, 0, flat, 0, 1, 1)).toEqual(followPose(t, false, true, 0, flat, 0, 1));
    expect(followPose(t, true, false, 0, flat, 0, 1, 1)).toEqual(followPose(t, true, false, 0, flat, 0, 1));
  });

  it('가까이 보기의 쾌속정 시야각은 속력과 성능에 따라 최대 60°까지 바뀐다', () => {
    expect(boatFov(1, 16.8, false, false)).toBe(60);
    expect(boatFov(.5, 8.4, false, false)).toBeCloseTo(56.25);
    expect(boatFov(1, 0, false, false)).toBe(55);
    expect(boatFov(1, -4, false, false)).toBe(55);
    expect(boatFov(1, 16.8, true, false)).toBe(55);
    expect(boatFov(1, 16.8, false, true)).toBe(55);
  });

  it('걸을 때는 더 가깝고 낮다(6.4 m 뒤, 2.6 m 위, 눈높이 1.3 m)', () => {
    const p = followPose({ x: 0, z: 0, y: 2, yaw: 0 }, true, false, 0, flat, 0);
    expect(p.pz).toBeCloseTo(-6.4);
    expect(p.py).toBeCloseTo(2 + 1.3 + 2.6);
    expect(p.ly).toBeCloseTo(3.3);
  });

  it('위아래로 둘러보면(pitch) 카메라가 그만큼 높아진다', () => {
    const lo = followPose({ x: 0, z: 0, y: 0, yaw: 0 }, false, false, 0, flat, -20);
    const hi = followPose({ x: 0, z: 0, y: 0, yaw: 0 }, false, false, 0.5, flat, -20);
    expect(hi.py - lo.py).toBeCloseTo(0.5 * 13 * 0.9, 6);
  });

  it('땅 속이나 물속으로 들어가지 않는다(땅 위 1.6 m, 물 위 0.8 m)', () => {
    const hill = followPose({ x: 0, z: 0, y: 0, yaw: 0 }, false, false, 0, () => 30, 0);
    expect(hill.py).toBeGreaterThanOrEqual(31.6);
    const tide = followPose({ x: 0, z: 0, y: -10, yaw: 0 }, true, false, -0.5, () => -50, 4);
    expect(tide.py).toBeGreaterThanOrEqual(4.8);
  });

  it('세로로 긴 화면에서는 더 물러난다(가로가 길면 그대로)', () => {
    expect(widen(16 / 9)).toBe(1);
    expect(widen(1)).toBe(1);
    expect(widen(0.46)).toBeCloseTo(1 + 0.54 * 0.55, 6);
    const wide = followPose({ x: 0, z: 0, y: 0, yaw: 0 }, false, false, 0, flat, 0, 16 / 9);
    const tall = followPose({ x: 0, z: 0, y: 0, yaw: 0 }, false, false, 0, flat, 0, 0.46);
    expect(-tall.pz).toBeGreaterThan(-wide.pz);
    expect(tall.py).toBeGreaterThan(wide.py);
  });

  it('위아래 각도는 −0.5 ~ 0.6으로 제한한다', () => {
    expect(clampPitch(-3)).toBe(CAM.pitchMin);
    expect(clampPitch(3)).toBe(CAM.pitchMax);
    expect(clampPitch(0.2)).toBe(0.2);
  });
});

describe('카메라 따라붙기', () => {
  const pose = { px: 10, py: 20, pz: 30, lx: 0, ly: 0, lz: 0 };

  it('처음 한 번은 바로 그 자리로 간다', () => {
    const rig = new CameraRig();
    const r = rig.update(0.016, pose);
    expect([r.px, r.py, r.pz]).toEqual([10, 20, 30]);
  });

  it('그 뒤에는 1 − exp(−5·dt) 만큼씩 다가간다', () => {
    const rig = new CameraRig();
    rig.update(0.016, pose);
    const next = { ...pose, px: 20 };
    const r = rig.update(0.1, next);
    const k = 1 - Math.exp(-0.5);
    expect(r.px).toBeCloseTo(10 + 10 * k, 6);
  });

  it('snap()을 부르면 다음에는 다시 바로 간다', () => {
    const rig = new CameraRig();
    rig.update(0.016, pose);
    rig.snap();
    const r = rig.update(0.016, { ...pose, px: 99 });
    expect(r.px).toBe(99);
  });

  it('따라붙는 도중에도 땅·물속으로 들어가지 않는다(floor)', () => {
    const rig = new CameraRig();
    const floor = camFloor(() => -50, 4); // 물 높이 +4 m: 카메라는 4.8 m 아래로 내려가지 않는다
    rig.update(0.016, { ...pose, py: 10 }, floor);
    // 목표는 낮은 곳(py 5)이지만 물이 빠르게 차올라 4.8 m 아래로 끌려 내려가면 안 된다
    const r = rig.update(10, { ...pose, py: 0 }, floor);
    expect(r.py).toBeGreaterThanOrEqual(4.8);
    const hill = camFloor((x) => (x > 5 ? 30 : 0), 0);
    expect(hill(10, 0)).toBeCloseTo(31.6);
    expect(hill(0, 0)).toBeCloseTo(1.6);
  });
});
