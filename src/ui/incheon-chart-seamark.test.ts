import { afterEach, describe, expect, it, vi } from 'vitest';
import { IncheonChart, type IncheonEls } from './incheon-chart';
import { INC_T, SEAMARK_MAP_T } from './texts';

afterEach(() => vi.unstubAllGlobals());

describe('인천 전체 탭의 물표 항해', () => {
  it('보이지 않는 탭도 먼저 비우고, 추적과 자동 중심을 막으면서 수위를 갱신한다', () => {
    const node = () => ({
      clientWidth: 0, clientHeight: 0, setAttribute: vi.fn(), addEventListener: vi.fn(),
      querySelectorAll: () => [], closest: () => null,
    });
    vi.stubGlobal('window', node());
    vi.stubGlobal('document', node());
    vi.stubGlobal('HTMLButtonElement', class {});
    const clearRect = vi.fn();
    const els = {
      wrap: node(), canvas: { ...node(), getContext: () => ({ clearRect }) }, info: node(), note: node(),
      summary: node(), legend: node(), listTitle: node(), listNote: node(), list: node(),
      zoomIn: node(), zoomOut: node(), fitAll: node(), fitHere: node(), fitPlayer: node(),
    } as unknown as IncheonEls;
    const ui = new IncheonChart(els, [], { areaHalf: 100, asOf: null });
    const state = ui as unknown as {
      lastLv: number; paintedTrack: string; pendingRecenter: boolean; hereXZ: () => [number, number] | null;
    };
    ui.refresh({ x: 12, z: 14, lv: 0 });
    expect(state.hereXZ()).toEqual([12, 14]);
    ui.reopen();
    expect(state.pendingRecenter).toBe(true);
    ui.setPlayerHidden(true);
    expect(state.hereXZ()).toBeNull();
    expect(clearRect).toHaveBeenCalledOnce();
    expect(els.fitPlayer?.hidden).toBe(true);
    expect(els.fitHere.hidden).toBe(false);
    expect(els.note.textContent).not.toContain(INC_T.hintMe);
    expect(els.note.textContent).toContain(SEAMARK_MAP_T.localHint);
    ui.reopen();
    expect(state.pendingRecenter).toBe(false);
    for (const level of [3, -2]) {
      ui.refresh({ x: 20 * level, z: 5, hiddenPlayer: true, lv: level,
        track: { segments: [[{ x: 1, z: 2 }, { x: 3, z: 5 }]], tail: { x: 3, z: 5 } } });
      expect(state.lastLv).toBe(level);
      expect(state.hereXZ()).toBeNull();
      expect(state.paintedTrack).toBe('');
    }
    ui.refresh({ x: 35, z: -20, walking: true });
    expect(state.hereXZ()).toEqual([35, -20]);
    expect(els.fitPlayer?.hidden).toBe(false);
    expect(els.note.textContent).toContain(INC_T.hintMe);
  });
});
