import { describe, expect, it } from 'vitest';
import { PHOTO, ghostSlot, nearViewpoint, photoKind, thresholds, TEXT } from './kind';
import { fovForFrame, frameRect } from './frame';
import { AHEAD, EYE, obsPose } from './pose';

describe('물때 칸 고르기', () => {
  it('기본값: 풀등 꼭대기(−2.0) − 0.4 = −2.4 m 이하는 썰물, +1.5 m 이상은 밀물, 그 사이는 중간', () => {
    const th = thresholds({}, -2.0);
    expect(th).toEqual({ low: -2.4, high: 1.5 });
    expect(photoKind(-4, th)).toBe('low');
    expect(photoKind(-2.4, th)).toBe('low');
    expect(photoKind(-2.39, th)).toBe('mid');
    expect(photoKind(0, th)).toBe('mid');
    expect(photoKind(1.49, th)).toBe('mid');
    expect(photoKind(1.5, th)).toBe('high');
    expect(photoKind(4, th)).toBe('high');
  });

  it('지점마다 기준을 따로 둘 수 있다(places.json의 lowLevel·highLevel)', () => {
    const th = thresholds({ lowLevel: -0.9, highLevel: 2 }, -2.0);
    expect(th).toEqual({ low: -0.9, high: 2 });
    expect(photoKind(-1, th)).toBe('low');
    expect(photoKind(1.8, th)).toBe('mid');
    expect(thresholds({ lowLevel: -0.9 }, -2.0).high).toBe(PHOTO.highLevel);
  });

  it('흐리게 겹칠 사진: 썰물엔 밀물 사진, 밀물엔 썰물 사진, 중간엔 있는 쪽', () => {
    const lo = { n: 'lo' };
    const hi = { n: 'hi' };
    expect(ghostSlot('low', { low: lo, high: hi })).toBe(hi);
    expect(ghostSlot('high', { low: lo, high: hi })).toBe(lo);
    expect(ghostSlot('mid', { low: null, high: hi })).toBe(hi);
    expect(ghostSlot('mid', { low: lo, high: hi })).toBe(lo);
    expect(ghostSlot('low', { low: lo, high: null })).toBeNull();
  });

  it('중간 물때 안내에 기준 값이 들어간다(시안: 썰물 −2.4 m 이하, 밀물 +1.5 m 이상)', () => {
    expect(TEXT.mid(-2.4, 1.5)).toBe('지금은 중간 물때예요. 썰물(−2.4 m 이하)이나 밀물(+1.5 m 이상)에 찍어야 짝 사진이 됩니다.');
  });
});

describe('관측 지점 가까이', () => {
  const vps = [
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 100, z: 0 },
  ];
  it('14 m 안에서 가장 가까운 지점', () => {
    expect(nearViewpoint(vps, 5, 5)?.id).toBe('a');
    expect(nearViewpoint(vps, 96, 3)?.id).toBe('b');
    expect(nearViewpoint(vps, 14, 0)).toBeNull();
    expect(nearViewpoint(vps, 13.9, 0)?.id).toBe('a');
    expect(nearViewpoint(vps, 50, 50)).toBeNull();
    expect(nearViewpoint([], 0, 0)).toBeNull();
  });
});

describe('사진기 틀', () => {
  it('틀은 4:3이고 화면 가운데에 있다', () => {
    for (const [W, H] of [
      [1280, 720],
      [412, 915],
      [915, 412],
      [360, 640],
    ]) {
      const r = frameRect(W, H);
      expect(r.w / r.h).toBeCloseTo(4 / 3, 6);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(W + 1e-6);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.y + r.h).toBeLessThanOrEqual(H + 1e-6);
      expect(r.x + r.w / 2).toBeCloseTo(W / 2, 6);
    }
  });

  it('틀이 화면 높이와 같으면 화면 카메라 시야각이 50°, 작으면 그만큼 넓어진다', () => {
    expect(fovForFrame(700, 700)).toBeCloseTo(50, 6);
    expect(fovForFrame(700, 350)).toBeGreaterThan(50);
    // 틀 안에 보이는 높이 비(tan)가 사진 시야각과 같다
    const H = 720;
    const fh = 446.4;
    const fov = fovForFrame(H, fh);
    expect(Math.tan((fov * Math.PI) / 360) * (fh / H)).toBeCloseTo(Math.tan((50 * Math.PI) / 360), 6);
  });
});

describe('관측 사진기 자리', () => {
  const vp = { x: 0, z: 0, lookX: 0, lookZ: 100 };

  it('바라볼 쪽으로 3.5 m 앞, 물 위 2.4 m, 목표는 물 높이 + 4 m', () => {
    const p = obsPose(vp, 'buoy', -3, -10);
    expect(p.px).toBeCloseTo(0);
    expect(p.pz).toBeCloseTo(AHEAD);
    expect(p.py).toBeCloseTo(-3 + EYE);
    expect([p.lx, p.ly, p.lz]).toEqual([0, 1, 100]);
  });

  it('같은 지점이면 물때가 달라도 자리와 방향(수평)이 같고 높이만 다르다', () => {
    const lo = obsPose(vp, 'buoy', -4, -10);
    const hi = obsPose(vp, 'buoy', 4, -10);
    expect([lo.px, lo.pz, lo.lx, lo.lz]).toEqual([hi.px, hi.pz, hi.lx, hi.lz]);
    expect(hi.py - lo.py).toBeCloseTo(8);
  });

  it('땅 위 지점은 땅 높이(또는 물 높이 중 높은 쪽) 위 2.4 m이고, 물때가 달라져도 시선 각도가 같다', () => {
    const lo = obsPose(vp, 'post', -3, 8);
    const hi = obsPose(vp, 'post', 10, 8);
    expect(lo.py).toBeCloseTo(8 + EYE);
    expect(hi.py).toBeCloseTo(10 + EYE);
    expect(lo.ly).toBeCloseTo(4);
    expect(hi.ly).toBeCloseTo(6);
    expect(hi.py - hi.ly).toBeCloseTo(lo.py - lo.ly, 9);

    const beach = { id: 'seungbong-beach', x: 766.25, z: -309.25, lookX: 768.75, lookZ: -344.25 };
    const bLo = obsPose(beach, 'post', -3.5, 4.45);
    const bHi = obsPose(beach, 'post', 3.5, 4.45);
    expect(bLo.py).toBeCloseTo(bHi.py, 9);
    expect(bLo.ly).toBeCloseTo(bHi.ly, 9);

    const lookout = { id: 'soijak-lookout', x: -577.5, z: -310, lookX: -320, lookZ: 227.5 };
    const lLo = obsPose(lookout, 'post', -3.5, 8.05);
    const lHi = obsPose(lookout, 'post', 3.5, 8.05);
    expect(lLo.py).toBeCloseTo(lHi.py, 9);
    expect(lLo.ly).toBeCloseTo(lHi.ly, 9);
  });

  it('보는 쪽이 지점과 겹치면 길이 0으로 나누지 않는다', () => {
    const p = obsPose({ x: 5, z: 5, lookX: 5, lookZ: 5 }, 'buoy', 0, 0);
    expect(Number.isFinite(p.px)).toBe(true);
  });
});
