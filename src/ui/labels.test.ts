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
