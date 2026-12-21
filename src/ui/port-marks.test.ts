import { describe, expect, it, vi } from 'vitest';
import { ANCHOR_SVG, badgeSpot, drawPort, drawPortGroup, groupPorts, layoutGlobalPortMarks, layoutLocalPortMarks, placePortMark, PORT_PX, portAt, portBox, portGroupAt, projectPortMark, spaced, type PortMark, type PortProject } from './port-marks';
import type { PortSpec } from '../play/port-travel';

describe('항구 닻 표: 자리와 누르기(docs/11 4-1)', () => {
  it('표는 꽂힌 자리에서 선착장 방향(뿌리 → 끝)으로 22 px 나간 곳이다. 방향을 모르면 위쪽', () => {
    expect(badgeSpot(100, 100, 100, 140)).toEqual([100, 100 - PORT_PX.lead]);
    const [x, y] = badgeSpot(100, 100, 70, 100);
    expect(x).toBeCloseTo(100 + PORT_PX.lead, 9);
    expect(y).toBeCloseTo(100, 9);
    expect(badgeSpot(5, 5, 5, 5)).toEqual([5, 5 - PORT_PX.lead]);
  });

  it('전체 지도에서 30 px를 넘게 떨어진 닻만 표시한다', () => {
    expect(spaced([{ x: 0, y: 0 }, { x: 30.01, y: 0 }, { x: 0, y: 40 }])).toBe(true);
    expect(spaced([{ x: 0, y: 0 }, { x: 30, y: 0 }])).toBe(false);
    expect(spaced([{ x: 0, y: 0 }, { x: 29.99, y: 0 }])).toBe(false);
    expect(spaced([{ x: 0, y: 0 }, { x: 18, y: 24 }])).toBe(false);
    expect(spaced([])).toBe(true);
  });

  it('표 가운데에서 20 px 안을 누르면 그 닻, 겹치면 더 가까운 닻, 멀면 null', () => {
    const marks = [
      { id: 'a', x: 50, y: 50, ax: 50, ay: 70 },
      { id: 'b', x: 80, y: 50, ax: 80, ay: 70 },
    ];
    expect(portAt(marks, 52, 47)).toBe('a');
    expect(portAt(marks, 70, 50)).toBe('b');
    expect(portAt(marks, 65, 50)).toBe('b'); // 동률이면 나중에 그린 표
    expect(portAt([marks[0]], 50, 69.99)).toBe('a');
    expect(portAt([marks[0]], 50, 70)).toBe('a');
    expect(portAt([marks[0]], 50, 70.01)).toBeNull();
    expect(portAt(marks, 50, 72)).toBeNull(); // 선착장 끝의 작은 점은 누르는 자리가 아니다
    expect(portAt([], 0, 0)).toBeNull();
  });

  it('겹치는 표(가운데 사이 26 px 미만)는 첫 표 자리로 묶고, 떨어진 표는 따로 둔다', () => {
    const groups = groupPorts([
      { id: 'a', x: 100, y: 40, ax: 100, ay: 60 },
      { id: 'b', x: 108, y: 43, ax: 90, ay: 58 },
      { id: 'c', x: 170, y: 60, ax: 190, ay: 68 },
    ]);
    expect(groups.map((g) => g.map((m) => m.id))).toEqual([['a', 'b'], ['c']]);
    // 묶인 표는 같은 자리(누르면 둘 다 맞아 '가까운 장소'에서 고른다), 꽂힌 자리는 저마다 그대로
    expect(groups[0].map((m) => [m.x, m.y])).toEqual([[100, 40], [100, 40]]);
    expect(groups[0][1].ax).toBe(90);
    expect(portGroupAt(groups, 110, 40)).toEqual(['a', 'b']);
    expect(portGroupAt(groups, 170, 60)).toEqual(['c']);
    expect(portGroupAt(groups, 130, 40)).toEqual([]);
    expect(groupPorts([])).toEqual([]);
  });

  it('지역 닻의 지름 26 px에서 원이 접하면 묶지 않고, 가까우면 묶는다', () => {
    const a: PortMark = { id: 'a', x: 40, y: 40, ax: 40, ay: 62 };
    const b = (d: number): PortMark => ({ ...a, id: 'b', x: a.x + d, ax: a.ax + d });
    expect(groupPorts([a, b(25.99)]).map((g) => g.length)).toEqual([2]);
    expect(groupPorts([a, b(26)]).map((g) => g.length)).toEqual([1, 1]);
    expect(groupPorts([a, b(26.01)]).map((g) => g.length)).toEqual([1, 1]);
    const before = [a, b(10)];
    const grouped = groupPorts(before);
    expect(before[1].x).toBe(50);
    expect(portGroupAt(grouped, 40, 60)).toEqual(['a', 'b']);
    // 확대해 다시 배치한 표에는 이전 묶음/인출선의 hit가 남지 않는다.
    const after = groupPorts([a, b(60)]);
    expect(portGroupAt(after, 40, 40)).toEqual(['a']);
    expect(portGroupAt(after, 100, 40)).toEqual(['b']);
    expect(portGroupAt(after, 70, 40)).toEqual([]);
    expect(portGroupAt([], 40, 40)).toEqual([]);
  });

  it('기본 자리와 다른 표식 사이의 거리를 살피고 인출선의 끝은 그대로 둔다', () => {
    const base: PortMark = { id: 'pier', x: 60, y: 40, ax: 60, ay: 62 };
    expect(placePortMark(base, 200, 120)).toEqual(base);
    const obstacle = { x: 60, y: 40, r: 13 };
    const alternate = placePortMark(base, 200, 120, [obstacle]);
    expect(alternate).not.toBeNull();
    expect(alternate?.id).toBe('pier');
    expect(alternate?.ax).toBe(60);
    expect(alternate?.ay).toBe(62);
    if (alternate) {
      expect(Math.hypot(alternate.x - obstacle.x, alternate.y - obstacle.y)).toBeGreaterThanOrEqual(PORT_PX.hit + obstacle.r);
      expect(placePortMark(base, 200, 120, [obstacle])).toEqual(alternate);
    }
    expect(base).toEqual({ id: 'pier', x: 60, y: 40, ax: 60, ay: 62 });
  });

  it('폰 가로·세로의 모서리에 배치해 선택 고리와 묶음 수까지 화면 안에 담는다', () => {
    for (const [w, h] of [[390, 280], [844, 260]]) {
      for (const [ax, ay] of [[0, 0], [w, 0], [0, h], [w, h]]) {
        const [x, y] = badgeSpot(ax, ay, w / 2, h / 2);
        const m = placePortMark({ id: 'edge', x, y, ax, ay }, w, h);
        expect(m).not.toBeNull();
        if (m) {
          const b = portBox(m.x, m.y);
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.y).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w).toBeLessThanOrEqual(w);
          expect(b.y + b.h).toBeLessThanOrEqual(h);
          expect([m.ax, m.ay]).toEqual([ax, ay]);
        }
      }
    }
    const a: PortMark = { id: 'a', x: 20, y: 20, ax: 20, ay: 28 };
    expect(placePortMark(a, 39, 100)).toBeNull();
    expect(placePortMark({ ...a, ax: -1 }, 100, 100)).toBeNull();
  });

  it('다른 닻은 비킬 자리가 있으면 따로 놓고, 매우 좁으면 묶음으로 보낸다', () => {
    const a: PortMark = { id: 'a', x: 60, y: 40, ax: 60, ay: 62 };
    const b = { ...a, id: 'b', ax: 61 };
    const placed = placePortMark(b, 200, 140, [], [a]);
    expect(placed).not.toBeNull();
    if (placed) expect(groupPorts([a, placed])).toHaveLength(2);
    const first = placePortMark(a, 40, 70);
    expect(first).toBeNull(); // 실제 끝점 화면 밖
    const p = { id: 'a', x: 20, y: 20, ax: 10, ay: 30 };
    const q = placePortMark({ ...p, id: 'b', ax: 30 }, 40, 40, [], [p]);
    expect(q).not.toBeNull();
    if (q) expect(portGroupAt(groupPorts([p, q]), 20, 20)).toEqual(['a', 'b']);
    expect(placePortMark(p, 40, 40, [{ x: 20, y: 20, r: 13 }])).toBeNull();
  });

  it('이름표가 비켜 갈 상자는 표를 덮는다', () => {
    const b = portBox(40, 60);
    expect(b.x).toBeLessThanOrEqual(40 - PORT_PX.r);
    expect(b.y).toBeLessThanOrEqual(60 - PORT_PX.r);
    expect(b.x + b.w).toBeGreaterThanOrEqual(40 + PORT_PX.r);
    expect(b.y + b.h).toBeGreaterThanOrEqual(60 + PORT_PX.r);
    expect(b).toEqual({ x: 20, y: 40, w: 40, h: 40 });
  });

  it('카드 제목의 닻 SVG는 화면 읽기에서 건너뛴다', () => {
    expect(ANCHOR_SVG).toContain('aria-hidden="true"');
    expect(ANCHOR_SVG).toContain('currentColor');
    expect(ANCHOR_SVG).toContain('focusable="false"');
  });

  it('캔버스에서 묶음 구성원 모두의 인출선과 점, 선택 고리, 수량을 그린다', () => {
    const methods = {
      save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
      arc: vi.fn(), bezierCurveTo: vi.fn(), fill: vi.fn(), stroke: vi.fn(), fillText: vi.fn(),
    };
    const ctx = methods as unknown as CanvasRenderingContext2D;
    const a: PortMark = { id: 'a', x: 60, y: 60, ax: 80, ay: 80 };
    const b: PortMark = { id: 'b', x: 61, y: 61, ax: 40, ay: 82 };
    drawPortGroup(ctx, groupPorts([a, b])[0], true);
    expect(methods.moveTo).toHaveBeenCalledWith(a.ax, a.ay);
    expect(methods.moveTo).toHaveBeenCalledWith(b.ax, b.ay);
    expect(methods.arc).toHaveBeenCalledWith(a.ax, a.ay, 2.6, 0, Math.PI * 2);
    expect(methods.arc).toHaveBeenCalledWith(b.ax, b.ay, 2.6, 0, Math.PI * 2);
    expect(methods.arc).toHaveBeenCalledWith(a.x, a.y, PORT_PX.r + 4.5, 0, Math.PI * 2);
    expect(methods.fillText).toHaveBeenCalledWith('2', expect.any(Number), expect.any(Number));
    expect(methods.save.mock.calls.length).toBe(methods.restore.mock.calls.length);
    methods.fillText.mockClear();
    drawPort(ctx, a);
    expect(methods.fillText).not.toHaveBeenCalled();
  });
});

describe('해도에 닻 배치: 현재 권역의 세 항구, 확대·이동·원점·겹침', () => {
  // 실제 id와 비슷한 상대 위치로 만든 합성 권역. 입력 단위는 이미 변환된 게임 m.
  const ports: PortSpec[] = [
    { id: 'ijak-pier', name: '대이작', root: [0, 10], end: [0, 0] },
    { id: 'soijak-pier', name: '소이작', root: [20, 10], end: [20, 0] },
    { id: 'seungbong-pier', name: '승봉도', root: [70, 10], end: [70, 0] },
  ];
  const ids = ports.map((p) => p.id);
  const project = (k: number, ox = 50, oy = 80): PortProject => (x, z) => [ox + x * k, oy + z * k];

  it('실제 두 끝점에 주입된 변환을 각각 한 번만 적용하고 닻은 CSS px만큼 이동한다', () => {
    const toPx = vi.fn(project(2, 70, 100));
    expect(projectPortMark(ports[1], toPx)).toEqual({ id: ids[1], ax: 110, ay: 100, x: 110, y: 78 });
    expect(toPx.mock.calls).toEqual([[20, 10], [20, 0]]);
    expect(projectPortMark({ ...ports[0], end: [NaN, 0] }, toPx)).toBeNull();
    expect(projectPortMark({ ...ports[0], end: ports[0].root }, toPx)).toBeNull();
  });

  it('지역 해도의 축소 묶음에서 모두 선택할 수 있고 확대하면 같은 세 id가 따로 보인다', () => {
    const compact = layoutLocalPortMarks(ports, project(0.2, 10, 20), 40, 40);
    expect(compact.map((g) => g.map((m) => m.id))).toEqual([ids]);
    expect(portGroupAt(compact, 20, 20)).toEqual(ids);
    expect(compact[0].map((m) => [m.ax, m.ay])).toEqual([[10, 20], [14, 20], [24, 20]]);
    const expanded = layoutLocalPortMarks(ports, project(2), 250, 150);
    expect(expanded.map((g) => g.map((m) => m.id))).toEqual(ids.map((id) => [id]));
    expect(portGroupAt(expanded, 90, 58)).toEqual([ids[1]]);
    expect(portGroupAt(expanded, 20, 20)).toEqual([]);
    expect(layoutLocalPortMarks(ports, project(2), 130, 150).flat().map((m) => m.id)).toEqual(ids.slice(0, 2));
    expect(layoutLocalPortMarks(ports, project(2, 300, 300), 130, 150)).toEqual([]);
    expect(portGroupAt(layoutLocalPortMarks([], project(2), 250, 150), 90, 58)).toEqual([]);
  });

  it('지역 지도에서 기존 표식 주변을 비키고 중복 id 및 유효하지 않은 표를 내보내지 않는다', () => {
    const block = { x: 50, y: 58, r: 13 };
    const local = layoutLocalPortMarks(ports, project(2), 250, 150, [block]);
    expect(local.flat().map((m) => m.id)).toEqual(ids);
    expect(local.flat().every((m) => Math.hypot(m.x - block.x, m.y - block.y) >= block.r + PORT_PX.hit)).toBe(true);
    const invalid = { ...ports[2], end: [Infinity, 0] as [number, number] };
    expect(layoutLocalPortMarks([ports[0], ports[0], ports[1], invalid], project(2), 250, 150).flat().map((m) => m.id)).toEqual([ids[1]]);
  });

  it('가로 화면의 좁은 해도에서 기존 핀들이 몰려도 세 항구를 누를 수 있게 배치한다', () => {
    // 실제 폰 가로 전체 보기에서 얻은 CSS 좌표를 축약한 회귀 사례다.
    const crowded: PortSpec[] = [
      { id: ids[0], name: '대이작', root: [320, 63], end: [319.676, 60.318] },
      { id: ids[1], name: '소이작', root: [294, 60], end: [295.815, 57.850] },
      { id: ids[2], name: '승봉도', root: [410, 69], end: [406.991, 67.754] },
    ];
    const reserved = [
      [329.72, 84.99], [319.676, 40.318], [275.815, 57.850], [406.991, 67.754],
      [323.893, 71.689], [276.897, 20.392], [468.899, 96.423],
    ].map(([x, y]) => ({ x, y, r: 16 }));
    const groups = layoutLocalPortMarks(crowded, (x, z) => [x, z], 713, 221, reserved);
    const marks = groups.flat();
    expect(marks.map(m => m.id)).toEqual(ids);
    for (const m of marks) {
      expect([m.ax, m.ay]).toEqual(crowded.find(p => p.id === m.id)!.end);
      expect(reserved.every(o => Math.hypot(m.x - o.x, m.y - o.y) >= PORT_PX.hit + o.r)).toBe(true);
      expect(portGroupAt(groups, m.x, m.y)).toContain(m.id);
      expect(m.x).toBeGreaterThanOrEqual(PORT_PX.pad);
      expect(m.x).toBeLessThanOrEqual(713 - PORT_PX.pad);
      expect(m.y).toBeGreaterThanOrEqual(PORT_PX.pad);
      expect(m.y).toBeLessThanOrEqual(221 - PORT_PX.pad);
    }
  });

  it('전체 해도에서는 확대 전에 30 px 초과의 원래 간격을 검사한다', () => {
    expect(layoutGlobalPortMarks(ports, project(29.99 / 20), 250, 170)).toEqual([]);
    expect(layoutGlobalPortMarks(ports, project(30 / 20), 250, 170)).toEqual([]);
    expect(layoutGlobalPortMarks(ports, project(30.01 / 20), 250, 170).map((m) => m.id)).toEqual(ids);
    const expanded = layoutGlobalPortMarks(ports, project(2), 250, 170);
    expect(expanded.map((m) => m.id)).toEqual(ids);
    expect(spaced(expanded)).toBe(true);
    expect(portAt(expanded, 90, 58)).toBe(ids[1]);
    expect(portAt(layoutGlobalPortMarks(ports, project(1), 250, 170), 90, 58)).toBeNull();
    // 가운데 항구와 가까운 첫 항구가 화면 밖에 있어도 축소 배율의 간격을 잘못 통과하면 안 된다.
    expect(layoutGlobalPortMarks(ports, project(1, -10), 250, 170)).toEqual([]);
  });

  it('전체 해도에서는 실제 배치 간격도 검사하고 화면 밖·원점 없음·유효하지 않은 항구의 누름은 남기지 않는다', () => {
    // 끝점 사이는 40 px이나 화면 안쪽 고리를 고려하면 표 사이 30 px를 확보할 수 없는 너비/높이.
    expect(layoutGlobalPortMarks(ports.slice(0, 2), project(2, 0, 35), 40, 60)).toEqual([]);
    expect(layoutGlobalPortMarks(ports, project(2), 250, 170, [{ x: 50, y: 58, r: 200 }])).toEqual([]);
    const partial = layoutGlobalPortMarks(ports, project(2), 130, 170);
    expect(partial.map((m) => m.id)).toEqual(ids.slice(0, 2));
    expect(portAt(partial, 190, 58)).toBeNull();
    expect(layoutGlobalPortMarks(ports, null, 250, 170)).toEqual([]);
    expect(layoutGlobalPortMarks([], project(2), 250, 170)).toEqual([]);
    expect(layoutGlobalPortMarks(ports, () => [NaN, 0], 250, 170)).toEqual([]);
    expect(layoutGlobalPortMarks([...ports, ports[0]], project(2), 250, 170)).toEqual([]);
  });
});
