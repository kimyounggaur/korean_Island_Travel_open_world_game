import { describe, expect, it, vi } from 'vitest';
import { SeamarkGuess } from '../play/seamark-guess';
import { toPx } from './chart-view';
import { seamarkMessage } from './map-sheet-seamark';
import { compareView } from './sea-map-seamark';
import { CELL, SeaMapUi } from './sea-map';

const bounds = { x0: -1500, z0: -1500, x1: 1500, z1: 1500 };
const sample = { x: 0, z: 0, regionId: 'ijak', voyageId: 'a', clock: '17:20' };

describe('이 바다의 위치 대조', () => {
  it.each([[280, 540], [600, 124], [1280, 920]])(
    '%d × %d 크기에서도 멀리 떨어진 양 끝을 함께 보여 준다', (w, h) => {
      const a = { x: -1500, z: 1500 }, b = { x: 1500, z: -1500 };
      const view = compareView(a, b, bounds, w, h, { min: .3, max: 2.4 });
      for (const p of [a, b]) {
        const [x, y] = toPx(view, p.x, p.z);
        expect(x).toBeGreaterThan(12);
        expect(x).toBeLessThan(w - 12);
        expect(y).toBeGreaterThan(12);
        expect(y).toBeLessThan(h - 12);
      }
      const overlap = compareView(a, a, bounds, w, h, { min: .3, max: 2.4 });
      expect(overlap.k).toBe(2.4);
      expect(toPx(overlap, a.x, a.z)).toEqual([w / 2, h / 2]);
    },
  );

  it('공개 시각과 거리 문구만 표시한다', () => {
    const state = new SeamarkGuess();
    state.begin(sample);
    expect(seamarkMessage(state.overlay)).not.toContain('17시');
    state.choose({ x: 36, z: 48 }, sample);
    state.compare({ ...sample, clock: '17:40' });
    expect(seamarkMessage(state.overlay)).toBe('짚기를 시작한 때 · 17시 20분\n거의 그 자리예요.');
    state.reveal({ ...sample, clock: '17:45' });
    expect(seamarkMessage(state.overlay)).toContain('17시 45분');
    state.cancel();
    expect(seamarkMessage(state.overlay)).toBe('마지막으로 확인한 때 · 17시 45분');
  });

  it('해도 전환은 이전 그림을 지우고 숨은 탭에서도 수위 판정은 갱신한다', () => {
    const clearRect = vi.fn();
    const canvas = { clientWidth: 0, getContext: () => ({ clearRect }) } as unknown as HTMLCanvasElement;
    const map = new SeaMapUi(canvas, { bounds, piers: [], spots: [], labels: [], bars: [] }, () => -2);
    const state = new SeamarkGuess();
    state.reset(sample);
    map.render({ x: 0, z: 0, lv: 3, h: 0, walking: false });
    expect(map.cellAt(0, 0)).toBe(CELL.deep);
    map.setSeamark(state.overlay);
    map.render(null, -3);
    map.render(null);
    expect(map.cellAt(0, 0)).toBe(CELL.sand);
    map.setSeamark(null);
    expect(clearRect).toHaveBeenCalledTimes(2);
  });
});
