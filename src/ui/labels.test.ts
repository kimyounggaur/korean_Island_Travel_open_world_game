import { describe, expect, it } from 'vitest';
import { HARBOR } from '../world/harbor';
import { LABEL_FADE, labelOpacity, PLACE_FADE, PLACE_LIFT, shelterLabelSpecs } from './labels';

describe('섬 이름표 투명도', () => {
  it('가까이(110 m 안) 가면 사라지고, 300 m부터 모두 보인다', () => {
    expect(labelOpacity(0)).toBe(0);
    expect(labelOpacity(LABEL_FADE.nearOut)).toBe(0);
    expect(labelOpacity(LABEL_FADE.nearIn)).toBe(1);
    expect(labelOpacity(700)).toBe(1);
  });
  it('가까워질수록 점점 흐려진다(단조)', () => {
    let prev = -1;
    for (let d = 100; d <= 320; d += 10) {
      const o = labelOpacity(d);
      expect(o).toBeGreaterThanOrEqual(prev);
      prev = o;
    }
  });
  it('아주 멀리서도 흐려진다', () => {
    expect(labelOpacity(LABEL_FADE.farIn)).toBe(1);
    expect(labelOpacity(LABEL_FADE.farOut)).toBe(0);
    expect(labelOpacity(5000)).toBe(0);
  });
});

describe('장소 이름표(대합실, F-4-3)', () => {
  it('가까이서만 보인다: 4 m 안과 90 m 밖에서는 숨고, 9~60 m에서 또렷하다', () => {
    expect(labelOpacity(0, PLACE_FADE)).toBe(0);
    expect(labelOpacity(PLACE_FADE.nearOut, PLACE_FADE)).toBe(0);
    expect(labelOpacity(PLACE_FADE.nearIn, PLACE_FADE)).toBe(1);
    expect(labelOpacity(30, PLACE_FADE)).toBe(1);
    expect(labelOpacity(PLACE_FADE.farIn, PLACE_FADE)).toBe(1);
    expect(labelOpacity(PLACE_FADE.farOut, PLACE_FADE)).toBe(0);
    expect(labelOpacity(300, PLACE_FADE)).toBe(0);
    // 섬 이름표와 정반대: 섬 이름표가 또렷한 300 m 밖에서 장소 이름표는 없다
    expect(labelOpacity(300)).toBe(1);
  });
  it('사이에서는 단조롭게 변한다(가까이 올수록 흐려지고, 멀어질수록 흐려진다)', () => {
    let prev = -1;
    for (let d = PLACE_FADE.nearOut; d <= PLACE_FADE.nearIn; d += 0.5) {
      const o = labelOpacity(d, PLACE_FADE);
      expect(o).toBeGreaterThanOrEqual(prev);
      prev = o;
    }
    prev = 2;
    for (let d = PLACE_FADE.farIn; d <= PLACE_FADE.farOut; d += 3) {
      const o = labelOpacity(d, PLACE_FADE);
      expect(o).toBeLessThanOrEqual(prev);
      prev = o;
    }
  });
  it('이름표 자리는 대합실 지붕 위 0.6 m이고 글은 대합실의 이름이다', () => {
    const specs = shelterLabelSpecs([{ name: '대합실', x: 3, z: -4, floorY: 6.1 }]);
    expect(specs).toEqual([{ name: '대합실', x: 3, y: 6.1 + HARBOR.SHELTER_H + PLACE_LIFT, z: -4, kind: 'place' }]);
    expect(PLACE_LIFT).toBe(0.6);
    expect(shelterLabelSpecs([])).toEqual([]);
  });
});

describe('연습 안개와 섬·장소 이름표', () => {
  it('안개를 끄거나 인수를 전달하지 않으면 기존 투명도와 정확히 같다', () => {
    for (const d of [0, 4, 20, 75, 110, 400, 1100, 1800, 2500])
      for (const fade of [LABEL_FADE, PLACE_FADE])
        expect(labelOpacity(d, fade, { near: 7.2, far: 120, strength: 0 })).toBe(labelOpacity(d, fade));
  });

  it('멀리서 지형이 사라진 거리의 이름표는 없어지고 가까운 곳은 기존 투명도를 유지한다', () => {
    const dawn = { near: 27, far: 450, strength: 1 };
    expect(labelOpacity(20, PLACE_FADE, dawn)).toBe(labelOpacity(20, PLACE_FADE));
    expect(labelOpacity(300, LABEL_FADE, dawn)).toBeGreaterThan(0);
    expect(labelOpacity(300, LABEL_FADE, dawn)).toBeLessThan(labelOpacity(300));
    expect(labelOpacity(450, LABEL_FADE, dawn)).toBe(0);
    expect(labelOpacity(900, LABEL_FADE, dawn)).toBe(0);
    const deep = { near: 7.2, far: 120, strength: 1 };
    expect(labelOpacity(140, LABEL_FADE, deep)).toBe(0);
    expect(labelOpacity(25, PLACE_FADE, deep)).toBeGreaterThan(0);
  });

  it('안개가 조금 앉을 때 멀리 떠 있던 이름표도 튀지 않고 점차 흐려진다', () => {
    const first = labelOpacity(1800, LABEL_FADE, { near: 440, far: 1650, strength: 0.001 });
    const next = labelOpacity(1800, LABEL_FADE, { near: 420, far: 1580, strength: 0.1 });
    expect(first).toBeCloseTo(labelOpacity(1800), 4);
    expect(next).toBeLessThan(first);
  });
});
