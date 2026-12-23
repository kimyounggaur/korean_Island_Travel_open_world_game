import { describe, expect, it } from 'vitest';
import fixture from '../../tests/fixtures/gimpo/chart.json';
import { loadNeighbors } from '../data/neighbors';
import { loadRegistry } from '../data/island-registry';
import { loadChart } from '../data/incheon-chart';
import { buildItems, chartBounds } from './incheon-view';
import { fitView, limitsOf, mapBounds, toPx, type XZ } from './chart-view';
import {
  combinedHits, fitNeighborGroup, neighborCenter, neighborPoints, NEIGHBOR_GROUP, placeNeighborLabels,
  revealNeighbor, shouldSpread, type NeighborFrame, type NeighborPoint,
} from './neighbor-view';

const all = neighborPoints(loadNeighbors(undefined, fixture));
const registry = loadRegistry();
const local = buildItems(registry, loadChart(registry));
const points = local.flatMap(it => it.at ? [it.at] : []);
function frame(w: number, h: number): NeighborFrame {
  const bounds = chartBounds(local, 1250, [0, 0], all.map(a => a.at));
  const view = fitView(bounds, w, h);
  return { w, h, bounds, view, limits: limitsOf(view), reserved: [] };
}

describe('김포 해도 위치와 묶음', () => {
  it('16가지 승인 조합에서 인천 명부와 이야기 개수를 보존하고 승인점만 범위에 1회 더한다', () => {
    expect(local).toHaveLength(197);
    for (let mask = 0; mask < 16; mask++) {
      const islands = fixture.islands.filter((_, i) => (mask & (1 << i)) !== 0);
      const stories = loadNeighbors(undefined, { ...fixture, islands });
      expect(stories).toHaveLength(4);
      const extras = neighborPoints(stories).map(n => n.at);
      expect(extras).toHaveLength(islands.length);
      expect(chartBounds(local, 1250, null, extras)).toEqual(mapBounds([...points, ...extras], .05));
      const corners: XZ[] = [[-1250, -1250], [1250, 1250]];
      expect(chartBounds(local, 1250, [0, 0], extras)).toEqual(mapBounds([...points, ...extras, ...corners], .05));
      if (!mask) expect(chartBounds(local, 1250, [0, 0], extras)).toEqual(chartBounds(local, 1250));
    }
  });

  it('마름모는 평균점에, 각 점은 카드와 겹치지 않는 사각형에 들어온다', () => {
    expect(all).toHaveLength(4);
    expect(neighborCenter(all).at).toEqual([8325, -14050]);
    const f = frame(960, 610);
    f.reserved = [{ x: 580, y: 60, w: 360, h: 530 }, { x: 868, y: 0, w: 92, h: 92 }, { x: 0, y: 570, w: 150, h: 40 }];
    const view = fitNeighborGroup(all, f)!;
    expect(view.k).toBeGreaterThan(f.view.k);
    expect(view.k).toBeLessThanOrEqual(f.limits.max);
    for (const p of all) {
      const [x, y] = toPx(view, ...p.at);
      expect(x).toBeGreaterThanOrEqual(12);
      expect(x).toBeLessThanOrEqual(580);
      expect(y).toBeGreaterThanOrEqual(12);
      expect(y).toBeLessThanOrEqual(570);
    }
  });

  it('점이 없거나 가용 폭이 좁으면 목록을 남기고 한 점이면 개별 배율을 쓴다', () => {
    const f = frame(360, 600);
    expect(fitNeighborGroup([], f)).toBeNull();
    expect(fitNeighborGroup(all, frame(50, 50))).toBeNull();
    expect(fitNeighborGroup([all[0]], f)?.k).toBeCloseTo(360 / 4500);
    f.reserved = [{ x: 0, y: 0, w: 360, h: 600 }];
    expect(fitNeighborGroup(all, f)).toBeNull();
  });

  it('직전에 고른 배율을 지키고 보이는 점이면 이동하지 않는다', () => {
    const f = frame(900, 500);
    f.view = fitNeighborGroup(all, f)!;
    expect(revealNeighbor(all[0].at, f)).toBe(f.view);
    const [x, y] = toPx(f.view, ...all[0].at);
    f.reserved = [{ x: x - 20, y: y - 20, w: 40, h: 40 }];
    const moved = revealNeighbor(all[0].at, f);
    expect(moved.k).toBe(f.view.k);
    expect(toPx(moved, ...all[0].at)).not.toEqual([x, y]);
  });

  it('펼침 임계값 56px, 묶음 임계값 44px의 경계를 지킨다', () => {
    const pair: NeighborPoint[] = [{ id: 'a', at: [0, 0] }, { id: 'b', at: [1, 0] }];
    let spread = false;
    expect([55, 56, 50, 44, 43].map(k => spread = shouldSpread(pair, k, spread))).toEqual([false, true, true, true, false]);
    expect(shouldSpread([pair[0]], 1, false)).toBe(true);
    expect(shouldSpread([], 1, false)).toBe(false);
  });

  it('거리 동률은 ID 순이며, 김포 22px 밖에서는 기존 인천 후보만 그대로 돌려준다', () => {
    const localHits = [{ id: 'incheon', d: 18 }];
    const markers: NeighborPoint[] = [{ id: 'gp-b', at: [18, 0] }, { id: 'gp-a', at: [-18, 0] }, { id: 'gp-c', at: [0, 22] }];
    const v = { k: 1, ox: 40, oz: 50 };
    expect(combinedHits(localHits, markers, v, 40, 50).map(p => p.id)).toEqual(['gp-a', 'gp-b', 'incheon', 'gp-c']);
    expect(combinedHits(localHits, markers, v, 40, 95)).toBe(localHits);
  });

  it('이름표는 보호 영역과 4px 이상 떨어진 곳에만 둔다', () => {
    const label = { id: 'b', x: 160, y: 120, w: 72, h: 44 };
    const right = placeNeighborLabels([label], 360, 240, [])[0];
    expect(right.x).toBe(186);
    const left = placeNeighborLabels([label], 360, 240, [right])[0];
    expect(left.x + left.w).toBe(134);
    expect(placeNeighborLabels([label], 360, 240, [{ x: 0, y: 0, w: 360, h: 240 }])).toEqual([]);
  });

  it('김포 모임 이름표는 여덟 자리가 막히면 조금 떨어진 자리에 두고, 다른 이름표는 숨긴다', () => {
    const blocker = { x: 240, y: 150, w: 100, h: 110 };
    const point = { x: 355, y: 227 };
    const group = placeNeighborLabels([{ id: NEIGHBOR_GROUP, ...point, w: 73, h: 44 }], 394, 596, [blocker]);
    expect(group).toHaveLength(1);
    const g = group[0];
    const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
      a.x < b.x + b.w + 4 && b.x < a.x + a.w + 4 && a.y < b.y + b.h + 4 && b.y < a.y + a.h + 4;
    expect(overlaps(g, blocker)).toBe(false);
    expect(overlaps(g, { x: point.x - 22, y: point.y - 22, w: 44, h: 44 })).toBe(false);
    expect(g.x).toBeGreaterThanOrEqual(4);
    expect(g.x + g.w).toBeLessThanOrEqual(394 - 4);
    expect(placeNeighborLabels([{ id: 'gp-yudo', ...point, w: 73, h: 44 }], 394, 596, [blocker])).toEqual([]);
  });
});
