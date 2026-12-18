import { describe, expect, it } from 'vitest';
import { loadChart, type ChartFile } from '../data/incheon-chart';
import { loadRegistry, type RegistryFile, type RegistryIsland } from '../data/island-registry';
import {
  DRAFT_CSS,
  GRADE_CSS,
  MAX_ZOOM,
  buildItems,
  centerOn,
  chartBounds,
  clampView,
  colorOf,
  decidedCount,
  hitTest,
  limitsOf,
  listOrder,
  panBy,
  pinchView,
  placeLabels,
  statusOf,
  toPx,
  toWorld,
  zoomAt,
  type ChartItem,
  type LabelReq,
  type View,
} from './incheon-view';
import { fitView } from './sea-map';

const isl = (id: string, o: Partial<RegistryIsland> = {}): RegistryIsland => ({
  id,
  name: `섬${id}`,
  people: '무인',
  sigungu: '옹진군',
  eupmyeon: null,
  mgmt: '미지정',
  linked: null,
  ferry: null,
  region: null,
  grade: 4,
  why: 'unassigned',
  reviewed: false,
  hasPoint: true,
  ...o,
});
const reg = (islands: RegistryIsland[]): RegistryFile => ({ format: 'iiv-island-registry', version: 1, asOf: '2026년 12월', islands });
const chart = (pts: Array<[string, number, number]>): ChartFile => ({ format: 'iiv-incheon-chart', version: 1, unit: 'game-m', islands: pts.map(([id, x, z]) => ({ id, x, z })) });

describe('확인 여부와 색', () => {
  it('사람이 확인 > 사람이 정함 > 게임에서 정함 > 확인 전(초안) 순으로 가린다', () => {
    expect(statusOf({ reviewed: true, why: 'human' })).toBe('reviewed');
    expect(statusOf({ reviewed: true, why: 'unassigned' })).toBe('reviewed');
    expect(statusOf({ reviewed: false, why: 'human' })).toBe('human');
    expect(statusOf({ reviewed: false, why: 'game' })).toBe('game');
    for (const why of ['inhabited', 'absolute', 'semi', 'usable', 'develop', 'mixed', 'unassigned', 'special'] as const) {
      expect(statusOf({ reviewed: false, why })).toBe('draft');
    }
  });

  it('확인 전은 회색이고, 그 밖은 등급 색이다. 여섯 등급의 색은 서로 다르고 회색과도 다르다', () => {
    expect(colorOf({ grade: 4, status: 'draft' })).toBe(DRAFT_CSS);
    expect(colorOf({ grade: 1, status: 'game' })).toBe(GRADE_CSS[1]);
    expect(colorOf({ grade: 5, status: 'reviewed' })).toBe(GRADE_CSS[5]);
    const all = [...Object.values(GRADE_CSS), DRAFT_CSS];
    expect(new Set(all).size).toBe(7);
  });
});

describe('섬 목록 합치기', () => {
  const r = reg([isl('A', { name: '다', grade: 1, why: 'game' }), isl('B', { name: '(미부여)' }), isl('C', { name: '가', people: '유인', hasPoint: false, grade: 2, why: 'inhabited' }), isl('D', { name: '나', reviewed: true, why: 'human', grade: 5 })]);
  const items = buildItems(r, chart([['A', 100, -50], ['B', 0, 0], ['D', -7, 9], ['Z', 1, 1]]));

  it('명부의 모든 섬이 명부 순서로 나오고, 자리가 없는 섬은 at이 null이며, 명부에 없는 자리는 버린다', () => {
    expect(items.map((i) => i.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(items.map((i) => i.at)).toEqual([[100, -50], [0, 0], null, [-7, 9]]);
  });

  it('제안 자리(p: true)는 점이 있으면서 proposed로 표시되고, 공식 자리와 자리 없는 섬은 proposed가 아니다', () => {
    const c: ChartFile = { ...chart([['A', 1, 2]]), islands: [{ id: 'A', x: 1, z: 2 }, { id: 'C', p: true, x: 30, z: -40 }] };
    const its = buildItems(r, c);
    expect(its.map((i) => i.at)).toEqual([[1, 2], null, [30, -40], null]);
    expect(its.map((i) => i.proposed)).toEqual([false, false, true, false]);
    // 제안 자리도 점이 있는 섬이라 해도 범위에 들어간다
    const b = chartBounds(its, 1250);
    expect(b.x1).toBeGreaterThan(1250);
  });

  it('이름 없는 섬·유인도 표시와 확인 여부가 따라온다', () => {
    expect(items.map((i) => i.unnamed)).toEqual([false, true, false, false]);
    expect(items.map((i) => i.inhabited)).toEqual([false, false, true, false]);
    expect(items.map((i) => i.status)).toEqual(['game', 'draft', 'draft', 'reviewed']);
    expect(decidedCount(items)).toBe(2);
  });

  it('목록은 이름순이고 이름 없는 섬은 맨 뒤다', () => {
    expect(listOrder(items).map((i) => i.name)).toEqual(['가', '나', '다', '(미부여)']);
  });

  it('이름 없는 섬끼리, 같은 이름끼리는 공식 ID 순이다', () => {
    const more = buildItems(reg([isl('Y', { name: '(미부여)' }), isl('X', { name: '(미부여)' }), isl('P', { name: '신도' }), isl('O', { name: '신도' })]), chart([]));
    expect(listOrder(more).map((i) => i.id)).toEqual(['O', 'P', 'X', 'Y']);
  });

  it('범위는 지금 바다의 네모와 모든 점을 담는다', () => {
    const b = chartBounds(items, 1250);
    expect(b.x0).toBeLessThan(-1250);
    expect(b.x1).toBeGreaterThan(1250);
    expect(b.z0).toBeLessThan(-1250);
    expect(b.z1).toBeGreaterThan(1250);
    const wide = chartBounds(buildItems(reg([isl('A')]), chart([['A', -30000, 4000]])), 1250);
    expect(wide.x0).toBeLessThan(-30000);
  });

  it('바다의 한가운데 자리(center)를 주면 네모가 그 둘레로 옮겨 들어간다. 안 주면 원점이다(전과 같다)', () => {
    const none = buildItems(reg([isl('A')]), chart([]));
    // 점이 없을 때: 범위는 네모에 5% 여유를 더한 것이라 center만큼 그대로 옮겨진다
    const o = chartBounds(none, 1250);
    const m = chartBounds(none, 1250, [4000, -3000]);
    expect(m.x0 - o.x0).toBeCloseTo(4000, 6);
    expect(m.x1 - o.x1).toBeCloseTo(4000, 6);
    expect(m.z0 - o.z0).toBeCloseTo(-3000, 6);
    expect(m.z1 - o.z1).toBeCloseTo(-3000, 6);
    expect(chartBounds(none, 1250, [0, 0])).toEqual(o);
    // 네모가 멀리 있어도 범위는 점들과 네모를 모두 담는다
    const far = chartBounds(buildItems(reg([isl('A')]), chart([['A', 100, 50]])), 1250, [20000, 0]);
    expect(far.x1).toBeGreaterThan(21250);
    expect(far.x0).toBeLessThan(100);
  });
});

describe('확대·이동', () => {
  const W = 360;
  const H = 210;
  const b = { x0: -36000, x1: 8000, z0: -19000, z1: 7000 };
  const base = fitView(b, W, H);
  const lim = limitsOf(base);

  it('전체 보기는 범위를 화면 가운데에 꼭 맞게 놓고, 한계 안에서는 그대로다', () => {
    const v = clampView(base, b, W, H, lim);
    expect(v.k).toBeCloseTo(base.k, 12);
    expect(v.ox).toBeCloseTo(base.ox, 6);
    expect(v.oz).toBeCloseTo(base.oz, 6);
    expect(lim.max / lim.min).toBe(MAX_ZOOM);
  });

  it('손가락 아래의 자리는 확대해도 그 자리에 머문다', () => {
    const start = zoomAt(base, 180, 105, 6, b, W, H, lim);
    const [wx, wz] = toWorld(start, 120, 80);
    const next = zoomAt(start, 120, 80, 2, b, W, H, lim);
    const [px, py] = toPx(next, wx, wz);
    expect(next.k).toBeCloseTo(start.k * 2, 9);
    expect(px).toBeCloseTo(120, 4);
    expect(py).toBeCloseTo(80, 4);
  });

  it('더 멀리·더 가까이는 한계에서 멈춘다', () => {
    expect(zoomAt(base, 10, 10, 0.1, b, W, H, lim).k).toBeCloseTo(lim.min, 12);
    expect(zoomAt(base, 10, 10, 1e6, b, W, H, lim).k).toBeCloseTo(lim.max, 12);
  });

  it('끌어도 화면 한가운데는 범위 밖으로 나가지 않는다', () => {
    const zoomed = zoomAt(base, 180, 105, 20, b, W, H, lim);
    const far = panBy(zoomed, 1e9, -1e9, b, W, H, lim);
    const [cx, cz] = toWorld(far, W / 2, H / 2);
    expect(cx).toBeCloseTo(b.x0, 3);
    expect(cz).toBeCloseTo(b.z1, 3);
    const moved = panBy(zoomed, 30, -12, b, W, H, lim);
    expect(moved.ox).toBeCloseTo(zoomed.ox + 30, 6);
    expect(moved.oz).toBeCloseTo(zoomed.oz - 12, 6);
  });

  it('센터링은 그 자리를 화면 한가운데에 놓는다', () => {
    const v = centerOn(-12000, -5000, base.k * 10, b, W, H, lim);
    const [px, py] = toPx(v, -12000, -5000);
    expect(px).toBeCloseTo(W / 2, 6);
    expect(py).toBeCloseTo(H / 2, 6);
    expect(v.k).toBeCloseTo(base.k * 10, 12);
  });

  it('두 손가락을 두 배로 벌리면 두 배 확대되고, 가운데 아래의 자리는 따라 움직인다', () => {
    const start: View = zoomAt(base, 180, 105, 8, b, W, H, lim);
    const [wx, wz] = toWorld(start, 180, 105);
    const next = pinchView(start, [160, 105], [200, 105], [140, 105], [220, 105], b, W, H, lim);
    expect(next.k).toBeCloseTo(start.k * 2, 9);
    const [px, py] = toPx(next, wx, wz);
    expect(px).toBeCloseTo(180, 4);
    expect(py).toBeCloseTo(105, 4);
    // 같은 간격으로 오른쪽 아래로 끌면 옮기기만 한다
    const slid = pinchView(start, [160, 105], [200, 105], [170, 115], [210, 115], b, W, H, lim);
    expect(slid.k).toBeCloseTo(start.k, 9);
    expect(slid.ox).toBeCloseTo(start.ox + 10, 6);
    expect(slid.oz).toBeCloseTo(start.oz + 10, 6);
  });

  it('두 손가락이 거의 한 점이면 그대로 둔다', () => {
    expect(pinchView(base, [10, 10], [10.2, 10], [50, 50], [90, 50], b, W, H, lim)).toBe(base);
  });
});

describe('누른 자리에서 섬 찾기', () => {
  const v: View = { k: 0.01, ox: 100, oz: 50 };
  const items = [
    { id: 'a', at: [0, 0] as [number, number] },
    { id: 'b', at: [500, 0] as [number, number] },
    { id: 'c', at: [1000, 1000] as [number, number] },
    { id: 'n', at: null },
  ];

  it('반지름 안의 점만 가까운 순으로 돌려주고, 자리가 없는 섬은 건너뛴다', () => {
    // a는 (100, 50), b는 (105, 50), c는 (110, 60)
    expect(hitTest(items, v, 100, 50, 6).map((h) => h.id)).toEqual(['a', 'b']);
    expect(hitTest(items, v, 108, 55, 20).map((h) => h.id)).toEqual(['c', 'b', 'a']);
    expect(hitTest(items, v, 300, 300, 20)).toEqual([]);
  });

  it('거리가 같으면 ID 순이다', () => {
    const tie = [{ id: 'q', at: [0, 0] as [number, number] }, { id: 'p', at: [0, 0] as [number, number] }];
    expect(hitTest(tie, v, 100, 50, 5).map((h) => h.id)).toEqual(['p', 'q']);
  });
});

describe('이름표 놓기', () => {
  const req = (id: string, x: number, y: number, prio: number, w = 40, h = 14): LabelReq => ({ id, x, y, r: 4, w, h, prio });

  it('같은 자리를 놓고 다투면 우선순위가 높은 쪽이 오른쪽에 놓이고, 다른 쪽은 다른 방향으로 밀린다', () => {
    const out = placeLabels([req('b', 100, 100, 2), req('a', 100, 100, 1)], 300, 200);
    const a = out.find((o) => o.id === 'a');
    const b = out.find((o) => o.id === 'b');
    expect(a).toEqual({ id: 'a', x: 107, y: 93 });
    expect(b).toBeTruthy();
    expect(b?.x).toBeLessThan(100); // 왼쪽으로 밀렸다
  });

  it('놓인 이름표끼리는 겹치지 않고 화면 밖으로 나가지 않는다', () => {
    const many: LabelReq[] = [];
    for (let i = 0; i < 60; i++) many.push(req(`i${String(i).padStart(2, '0')}`, 20 + ((i * 37) % 260), 15 + ((i * 53) % 170), i % 4));
    const out = placeLabels(many, 300, 200);
    expect(out.length).toBeGreaterThan(5);
    const byId = new Map(many.map((m) => [m.id, m]));
    for (const p of out) {
      const m = byId.get(p.id) as LabelReq;
      expect(p.x).toBeGreaterThanOrEqual(2);
      expect(p.y).toBeGreaterThanOrEqual(2);
      expect(p.x + m.w).toBeLessThanOrEqual(298);
      expect(p.y + m.h).toBeLessThanOrEqual(198);
    }
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        const am = byId.get(a.id) as LabelReq;
        const bm = byId.get(b.id) as LabelReq;
        const overlap = a.x < b.x + bm.w && a.x + am.w > b.x && a.y < b.y + bm.h && a.y + am.h > b.y;
        expect(overlap, `${a.id}/${b.id}`).toBe(false);
      }
    }
  });

  it('오른쪽 끝의 점은 이름표가 왼쪽에 놓이고, 어디에도 못 놓으면 빠진다', () => {
    const edge = placeLabels([req('e', 290, 100, 0)], 300, 200);
    expect(edge).toHaveLength(1);
    expect(edge[0].x).toBeLessThan(290);
    expect(placeLabels([req('big', 100, 100, 0, 500, 14)], 300, 200)).toEqual([]);
  });
});

describe('저장소의 실제 자료로 합치기', () => {
  const r = loadRegistry();
  const items = buildItems(r, loadChart(r));

  it('197곳이 모두 있고, 공식 대표점이 있는 165곳과 제안 자리 3곳(덕적도·소야도·문갑도)에 자리가 있다', () => {
    expect(items).toHaveLength(r.islands.length);
    const official = r.islands.filter((s) => s.hasPoint).length;
    const proposed = items.filter((i) => i.proposed);
    expect(items.filter((i) => i.at && !i.proposed).length).toBe(official);
    expect(proposed.map((i) => i.name).sort()).toEqual(['덕적도', '문갑도', '소야도']);
    expect(items.filter((i) => i.at).length).toBe(official + proposed.length);
    expect(items.filter((i) => !i.at).length).toBe(r.islands.length - official - proposed.length);
  });

  it('전체 보기 틀에서 모든 점이 화면 안에 들어오고, 각 점을 눌러 보면 그 점이 첫째로 나온다', () => {
    const half = 1250;
    const b = chartBounds(items, half);
    const v = fitView(b, 360, 210);
    for (const it of items) {
      if (!it.at) continue;
      const [x, y] = toPx(v, it.at[0], it.at[1]);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(360);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(210);
      const hits = hitTest(items, v, x, y, 0.5);
      expect(hits.some((h) => h.id === it.id)).toBe(true);
    }
  });

  it('최대로 확대하면 가장 붙어 있는 두 섬도 나뉘어 보인다(8 px 이상)', () => {
    const half = 1250;
    const b = chartBounds(items, half);
    const base = fitView(b, 360, 210);
    const k = base.k * MAX_ZOOM;
    const pts = items.filter((i): i is ChartItem & { at: [number, number] } => i.at !== null);
    let min = Infinity;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].at[0] - pts[j].at[0], pts[i].at[1] - pts[j].at[1]) * k;
        if (d < min) min = d;
      }
    }
    expect(min).toBeGreaterThan(8);
  });
});
