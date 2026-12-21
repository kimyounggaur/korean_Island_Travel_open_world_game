import { describe, expect, it } from 'vitest';
import { chartFrame, compassIndex } from './seamark';

describe('물표 항해 · 보여 줄 정보', () => {
  it('배 방향으로만 북·동·남·서와 사이 방위를 고른다', () => {
    for (const turn of [-8, 0, 6]) {
      for (let i = 0; i < 8; i++) {
        const h = Math.PI * (1 - i / 4 + turn);
        expect(compassIndex(h)).toBe(i);
      }
    }
  });

  it('물높이는 그대로 두고 위치와 항적은 통째로 뺀다', () => {
    const now = { x: 100, z: 0, lv: -2, h: 1, track: { tail: true } };
    expect(chartFrame(now, true)).toEqual({ player: null, level: -2 });
    expect(chartFrame({ ...now, x: -7000, z: 3 }, true)).toEqual(chartFrame(now, true));
    expect(chartFrame(now, false).player).toBe(now);
    expect(chartFrame(null, true).player).toBeNull();
  });
});
