import { afterEach, describe, expect, it, vi } from 'vitest';
import { MiniMapUi } from './mini-map';
import { HUD_T } from './texts';

afterEach(() => vi.unstubAllGlobals());

describe('나침반 전환', () => {
  it('북쪽 글자를 고정하고, 뱃머리의 8방위가 바뀔 때만 단추 이름을 갱신한다', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const button = { setAttribute: vi.fn(), removeAttribute: vi.fn() };
    const ctx = {
      setTransform: vi.fn(), clearRect: vi.fn(), fillText: vi.fn(),
      beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(),
      fill: vi.fn(), stroke: vi.fn(),
    };
    const canvas = { parentElement: button, width: 0, height: 0, clientWidth: 84, clientHeight: 84, getContext: () => ctx };
    const terrain = vi.fn(() => 0);
    const ui = new MiniMapUi(canvas as unknown as HTMLCanvasElement, {
      labels: [], piers: [], bars: [], spots: [],
      bounds: { x0: -300, z0: -300, x1: 300, z1: 300 },
    }, terrain, 300);
    for (const h of [0, .01, Math.PI / 2, Math.PI, -Math.PI / 2]) expect(ui.renderCompass(h)).toBe(true);
    expect(terrain).not.toHaveBeenCalled();
    expect(ui.toPx(0, 0)).toBeNull();
    expect(ctx.fillText.mock.calls.slice(0, 4).map(([label]) => label)).toEqual(['북', '동', '남', '서']);
    expect(ctx.fillText.mock.calls.slice(-4)).toEqual(ctx.fillText.mock.calls.slice(0, 4));
    expect(ctx.moveTo.mock.calls[0][1]).toBeGreaterThan(42);
    expect(ctx.moveTo.mock.calls[2][0]).toBeGreaterThan(42);
    expect(ctx.moveTo.mock.calls[3][1]).toBeLessThan(42);
    expect(ctx.moveTo.mock.calls[4][0]).toBeLessThan(42);
    expect(button.setAttribute.mock.calls.filter(([key]) => key === 'aria-label')).toHaveLength(4);
    expect(button.setAttribute).toHaveBeenLastCalledWith('aria-label', '나침반, 뱃머리 서쪽. 해도 열기');
    ui.clearCompass();
    expect(button.removeAttribute).toHaveBeenCalledWith('data-compass');
    expect(button.setAttribute).toHaveBeenLastCalledWith('aria-label', HUD_T.openMini);
  });
});
