import { describe, expect, it, vi } from 'vitest';
import { LeverNotice } from './lever-notice';

describe('레버 감속 안내', () => {
  it('표시 성공을 기준으로 8초를 재며, 다른 알림에 가려지면 다시 시도한다', () => {
    const n = new LeverNotice();
    const fast = vi.fn(() => true);
    const show = vi.fn(() => false);
    expect(n.update(0, true, 1, fast, show)).toBe(false);
    show.mockReturnValue(true);
    expect(n.update(0.25, true, 2, fast, show)).toBe(true);
    expect(n.update(8.24, true, 1, fast, show)).toBe(false);
    expect(n.update(8.25, true, 2, fast, show)).toBe(true);
    expect(show).toHaveBeenCalledTimes(3);
  });
  it('끄기, 중립, 후진, 전속에서는 탐색조차 하지 않는다', () => {
    const n = new LeverNotice();
    const fast = vi.fn(() => true);
    const show = vi.fn(() => true);
    expect(n.update(0, false, 1, fast, show)).toBe(false);
    for (const step of [-1, 0, 3] as const) expect(n.update(0, true, step, fast, show)).toBe(false);
    expect(fast).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });
  it('내릴 수 있는 곳이 없거나 속도가 느리면 표시하지 않고 새 시작에서만 초기화한다', () => {
    const n = new LeverNotice();
    const fast = vi.fn(() => false);
    const show = vi.fn(() => true);
    expect(n.update(0, true, 1, fast, show)).toBe(false);
    expect(show).not.toHaveBeenCalled();
    fast.mockReturnValue(true);
    expect(n.update(1, true, 1, fast, show)).toBe(true);
    expect(n.update(2, true, 0, fast, show)).toBe(false);
    expect(n.update(3, true, 2, fast, show)).toBe(false);
    n.reset();
    expect(n.update(3, true, 2, fast, show)).toBe(true);
  });
});
