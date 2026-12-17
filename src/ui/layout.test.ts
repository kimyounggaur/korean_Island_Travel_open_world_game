import { describe, expect, it } from 'vitest';
import { computeMsgsLayout } from './layout';

describe('알림·경고(#msgs) 자리 계산', () => {
  const noOverlap = (w: number, tide: { top: number; right: number; bottom: number }, tools: { left: number }) => {
    const r = computeMsgsLayout(w, tide, tools);
    if (r.top < tide.bottom) {
      const left = w / 2 - r.width / 2;
      const right = w / 2 + r.width / 2;
      expect(left).toBeGreaterThanOrEqual(tide.right);
      expect(right).toBeLessThanOrEqual(tools.left);
    } else {
      expect(r.top).toBeGreaterThanOrEqual(tide.bottom + 8);
    }
    return r;
  };

  it('롤북 추가로 도구 모음이 더 높아지면 알림을 그 밑에 둔다', () => {
    const r = computeMsgsLayout(360, { top: 10, right: 215, bottom: 140 }, { left: 255, bottom: 168 });
    expect(r.top).toBe(176);
  });

  it('컴퓨터(1280 px): 물때 카드와 오른쪽 위 단추 사이 가운데에 놓인다', () => {
    const r = noOverlap(1280, { top: 10, right: 254, bottom: 260 }, { left: 1054 });
    expect(r.top).toBe(10);
    expect(r.width).toBe(460);
  });

  it('좁은 창·태블릿(680 px)과 가로 폰(667 px)에서도 #tide·#tools와 겹치지 않는다', () => {
    const tab = noOverlap(680, { top: 10, right: 254, bottom: 260 }, { left: 460 });
    expect(tab.top).toBe(268);

    const land = noOverlap(667, { top: 10, right: 222, bottom: 185 }, { left: 447 });
    expect(land.top).toBe(193);
  });

  it('폰 세로(412 px)와 가로 폰(863 px): 각각 알맞은 자리에 겹침 없이 들어간다', () => {
    const phone = noOverlap(412, { top: 10, right: 216, bottom: 240 }, { left: 296 });
    expect(phone.top).toBe(248);
    expect(phone.width).toBe(388);

    const wideLand = noOverlap(863, { top: 10, right: 222, bottom: 185 }, { left: 643 });
    expect(wideLand.top).toBe(10);
    expect(wideLand.width).toBe(395);
  });
});
