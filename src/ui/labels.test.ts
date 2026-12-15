import { describe, expect, it } from 'vitest';
import { LABEL_FADE, labelOpacity } from './labels';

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
