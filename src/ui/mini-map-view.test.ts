import { describe, expect, it } from 'vitest';
import { BOAT } from '../play/boat';
import { MINI, fitLabelX, miniBase, miniFrame, miniKey, miniToPx, northMark, pickLabels, placeLabels, rectsOverlap, wedgePoints, type LabelIn, type Rect } from './mini-map-view';

describe('작은 해도: 보는 틀', () => {
  it('가운데에서 가장자리까지가 range이고, 칸 하나는 화면 2 px다', () => {
    const f = miniFrame(104, 250);
    expect(f.k).toBeCloseTo(0.208, 6);
    expect(f.cell * f.k).toBeCloseTo(MINI.cellPx, 9);
    expect(f.range).toBe(250);
  });

  it('구상 08의 계산값: 104 px, 반지름 250 m에서 배 최고 속도가 1초에 약 2.2 px', () => {
    const f = miniFrame(104);
    expect(f.range).toBe(MINI.range);
    expect(BOAT.vMax * f.k).toBeCloseTo(2.18, 2);
  });

  it('가운데는 그림 한가운데, 동쪽은 오른쪽, 남쪽은 아래쪽(북쪽이 위)', () => {
    const f = miniFrame(100, 250);
    const [cx, cy] = miniToPx(f, 40, -70, 40, -70);
    expect(cx).toBeCloseTo(50, 9);
    expect(cy).toBeCloseTo(50, 9);
    const [ex, ey] = miniToPx(f, 40, -70, 40 + 250, -70);
    expect(ex).toBeCloseTo(100, 9);
    expect(ey).toBeCloseTo(50, 9);
    const [sx, sy] = miniToPx(f, 40, -70, 40, -70 + 250);
    expect(sx).toBeCloseTo(50, 9);
    expect(sy).toBeCloseTo(100, 9);
    const [wx, ny] = miniToPx(f, 40, -70, 40 - 250, -70 - 250);
    expect(wx).toBeCloseTo(0, 9);
    expect(ny).toBeCloseTo(0, 9);
  });

  it('range를 바꾸면 같은 거리가 다른 길이로 보인다(작은 range는 확대)', () => {
    const wide = miniFrame(100, 250);
    const near = miniFrame(100, 90);
    expect(near.k).toBeGreaterThan(wide.k);
    expect(miniToPx(near, 0, 0, 90, 0)[0]).toBeCloseTo(100, 9);
  });
});

describe('작은 해도: 바탕 그림 자리', () => {
  const sizes = [100, 102, 104, 158, 160];
  const centers: [number, number][] = [
    [0, 0],
    [123.456, -78.9],
    [-1000.1, 1100.7],
    [0.0001, 0.0001],
    [-0.5, 9.8],
  ];

  it('바탕은 보이는 범위(0~size)를 사방으로 한 칸 이상 넘게 덮는다', () => {
    for (const size of sizes) {
      const f = miniFrame(size);
      for (const [cx, cz] of centers) {
        const b = miniBase(f, cx, cz);
        const span = b.cells * MINI.cellPx;
        expect(b.dx, `왼쪽 ${size} ${cx}`).toBeLessThanOrEqual(-MINI.cellPx + 1e-9);
        expect(b.dy, `위 ${size} ${cz}`).toBeLessThanOrEqual(-MINI.cellPx + 1e-9);
        expect(b.dx + span, `오른쪽 ${size} ${cx}`).toBeGreaterThanOrEqual(size + MINI.cellPx - 1e-9);
        expect(b.dy + span, `아래 ${size} ${cz}`).toBeGreaterThanOrEqual(size + MINI.cellPx - 1e-9);
      }
    }
  });

  it('칸 하나 안쪽의 나머지만 밀려 있다(−2칸 초과 −1칸 이하)', () => {
    const f = miniFrame(104);
    for (const [cx, cz] of centers) {
      const b = miniBase(f, cx, cz);
      expect(b.dx).toBeGreaterThan(-2 * MINI.cellPx);
      expect(b.dx).toBeLessThanOrEqual(-MINI.cellPx + 1e-9);
      expect(b.dy).toBeGreaterThan(-2 * MINI.cellPx);
      expect(b.dy).toBeLessThanOrEqual(-MINI.cellPx + 1e-9);
    }
  });

  it('바탕의 왼쪽 위가 붙는 자리는 그 칸의 게임 좌표를 화면으로 옮긴 값과 같다', () => {
    const f = miniFrame(104);
    for (const [cx, cz] of centers) {
      const b = miniBase(f, cx, cz);
      const [px, py] = miniToPx(f, cx, cz, b.i0 * f.cell, b.j0 * f.cell);
      expect(b.dx).toBeCloseTo(px, 6);
      expect(b.dy).toBeCloseTo(py, 6);
    }
  });

  it('classify가 쓰는 보는 틀로 계산한 칸 가운데가 바탕의 게임 좌표와 맞는다', () => {
    const f = miniFrame(104);
    const b = miniBase(f, 321.5, -87.25);
    for (const [i, j] of [
      [0, 0],
      [7, 13],
      [b.cells - 1, b.cells - 1],
    ]) {
      // sea-map.ts의 classify가 칸 (i, j)의 가운데로 보는 게임 좌표 식
      const x = ((i + 0.5) * MINI.cellPx - b.view.ox) / b.view.k;
      const z = ((j + 0.5) * MINI.cellPx - b.view.oz) / b.view.k;
      expect(x).toBeCloseTo((b.i0 + i + 0.5) * f.cell, 6);
      expect(z).toBeCloseTo((b.j0 + j + 0.5) * f.cell, 6);
      // 그 칸 가운데는 그림 안에서 dx + (i+0.5)·2 px에 보인다
      const [px, py] = miniToPx(f, 321.5, -87.25, x, z);
      expect(px).toBeCloseTo(b.dx + (i + 0.5) * MINI.cellPx, 6);
      expect(py).toBeCloseTo(b.dy + (j + 0.5) * MINI.cellPx, 6);
    }
  });

  it('가운데가 칸 하나 안에서 움직이는 동안 칸 번호가 같고, 칸 하나를 넘으면 한 칸 바뀐다(다시 칠하는 때)', () => {
    const f = miniFrame(104);
    const start = 1000 * f.cell + 0.3 * f.cell;
    const a = miniBase(f, start, 0);
    const b = miniBase(f, start + 0.5 * f.cell, 0);
    expect(b.i0).toBe(a.i0);
    expect(b.dx).toBeLessThan(a.dx); // 오른쪽(동쪽)으로 가면 바탕이 왼쪽으로 밀린다
    expect(a.dx - b.dx).toBeCloseTo(0.5 * MINI.cellPx, 6);
    const c = miniBase(f, start + 1.0 * f.cell, 0);
    expect(c.i0).toBe(a.i0 + 1);
    const d = miniBase(f, start - 0.5 * f.cell, 0);
    expect(d.i0).toBe(a.i0 - 1);
  });

  it('바탕은 가운데가 연속으로 움직여도 끊김 없이 이어진다(밀림 + 칸 번호 변화가 가운데 이동과 같다)', () => {
    const f = miniFrame(104);
    let prev = miniBase(f, 50, 50);
    for (let step = 1; step <= 40; step++) {
      const cx = 50 + step * 3.7;
      const cur = miniBase(f, cx, 50);
      // 같은 칸의 화면 자리 차이 = −(가운데 이동 × k)
      const prevX = prev.dx + (cur.i0 - prev.i0) * MINI.cellPx;
      const dxMoved = (cur.dx - prevX) / MINI.cellPx;
      expect(dxMoved).toBeCloseTo(-(3.7 * f.k) / MINI.cellPx, 6);
      prev = cur;
    }
  });
});

describe('작은 해도: 바탕을 다시 칠하는 때', () => {
  it('같은 칸·같은 물높이면 같은 열쇠, 칸이 바뀌거나 물높이가 한 걸음 넘게 바뀌면 다른 열쇠', () => {
    const f = miniFrame(104);
    const c0 = 200 * f.cell + 0.2 * f.cell;
    const k0 = miniKey(f, miniBase(f, c0, 0), 1.0);
    expect(miniKey(f, miniBase(f, c0 + 0.3 * f.cell, 0), 1.0)).toBe(k0);
    expect(miniKey(f, miniBase(f, c0, 0), 1.02)).toBe(k0);
    expect(miniKey(f, miniBase(f, c0 + 1.5 * f.cell, 0), 1.0)).not.toBe(k0);
    expect(miniKey(f, miniBase(f, c0, 0), 1.06)).not.toBe(k0);
    expect(miniKey(f, miniBase(f, c0, 0), -0.4)).not.toBe(k0);
  });

  it('그림 크기나 범위가 바뀌면 다른 열쇠', () => {
    const a = miniFrame(104);
    const b = miniFrame(160);
    const c = miniFrame(104, 90);
    const k = (f: ReturnType<typeof miniFrame>) => miniKey(f, miniBase(f, 0, 0), 0);
    expect(k(a)).not.toBe(k(b));
    expect(k(a)).not.toBe(k(c));
  });

  it('그리는 간격은 1초에 20번을 넘지 않는다', () => {
    expect(1 / MINI.interval).toBeLessThanOrEqual(20);
  });
});

describe('작은 해도: 이름표 고르기', () => {
  const L = (name: string, x: number, z: number) => ({ name, x, z });
  const labels = [L('가', 100, 0), L('나', -50, 40), L('다', 0, -200), L('라', 400, 0), L('마', 10, 10)];

  it('보이는 범위 안에서 가까운 것부터 둘까지', () => {
    const got = pickLabels(labels, 0, 0, 250);
    expect(got.map((l) => l.name)).toEqual(['마', '나']);
  });

  it('범위 밖(가장자리 10%를 뺀 곳 밖)은 고르지 않는다', () => {
    const got = pickLabels([L('멀리', 240, 0), L('가까이', 200, 0)], 0, 0, 250, 5);
    expect(got.map((l) => l.name)).toEqual(['가까이']);
  });

  it('가운데가 움직이면 보이는 이름표가 바뀐다', () => {
    const got = pickLabels(labels, 400, 0, 250, 5);
    expect(got.map((l) => l.name)).toEqual(['라']);
  });

  it('이름표가 없거나 max가 0이면 빈 목록', () => {
    expect(pickLabels([], 0, 0, 250)).toEqual([]);
    expect(pickLabels(labels, 0, 0, 250, 0)).toEqual([]);
  });

  it('원래 목록을 바꾸지 않는다', () => {
    const copy = labels.map((l) => l.name);
    pickLabels(labels, 0, 0, 250);
    expect(labels.map((l) => l.name)).toEqual(copy);
  });
});

describe('작은 해도: 글자 자리', () => {
  it('왼쪽·오른쪽 가장자리에서 잘리지 않게 가운데 x를 안쪽으로 당긴다', () => {
    expect(fitLabelX(50, 30, 100)).toBe(50);
    expect(fitLabelX(5, 30, 100)).toBe(18);
    expect(fitLabelX(99, 30, 100)).toBe(82);
  });

  it('글자가 그림보다 넓으면 한가운데에 둔다', () => {
    expect(fitLabelX(10, 120, 100)).toBe(50);
  });
});

describe('작은 해도: 이름표가 북쪽 표시를 피한다', () => {
  const box = (x: number, y: number, w: number): Rect => ({ l: x - w / 2 - 2, r: x + w / 2 + 2, t: y - 7, b: y + 7 });

  it('두 네모가 겹치는지: 모서리만 닿으면 겹치지 않는다', () => {
    const a: Rect = { l: 0, t: 0, r: 10, b: 10 };
    expect(rectsOverlap(a, { l: 5, t: 5, r: 15, b: 15 })).toBe(true);
    expect(rectsOverlap(a, { l: 10, t: 0, r: 20, b: 10 })).toBe(false);
    expect(rectsOverlap(a, { l: 0, t: 10, r: 10, b: 20 })).toBe(false);
    expect(rectsOverlap(a, { l: 20, t: 20, r: 30, b: 30 })).toBe(false);
    expect(rectsOverlap(a, a)).toBe(true);
  });

  it('북쪽 표시는 세 크기(98·102·158)에서 모두 그림 오른쪽 위 안쪽에 있다', () => {
    for (const size of [98, 102, 158]) {
      const n = northMark(size);
      expect(n.x).toBe(size - 13);
      expect(n.y).toBe(6);
      expect(n.box.l).toBeGreaterThan(0);
      expect(n.box.r).toBeLessThan(size);
      expect(n.box.t).toBeGreaterThanOrEqual(0);
      expect(n.box.b).toBeLessThan(size / 2);
      // 화살표 끝(x, y)과 '북' 글자(x, y+21)가 네모 안에 들어 있다
      expect(n.x).toBeGreaterThan(n.box.l);
      expect(n.x).toBeLessThan(n.box.r);
      expect(n.y).toBeGreaterThan(n.box.t);
      expect(n.y + 21 + 6).toBeLessThanOrEqual(n.box.b);
    }
  });

  it('북쪽 표시와 겹치지 않는 이름표는 자리를 그대로 두고, 가장자리에서만 안쪽으로 당긴다', () => {
    const avoid = northMark(100).box;
    const out = placeLabels([{ name: '가', x: 40, y: 60, w: 24 }, { name: '나', x: 3, y: 90, w: 24 }], 100, avoid);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ name: '가', x: 40, y: 60 });
    expect(out[1].x).toBe(15);
    expect(out[1].y).toBe(90);
  });

  it('북쪽 표시 위로 올라간 이름표는 그 왼쪽으로 비켜 놓는다(폰 세로 98 px의 대이작도 같은 경우)', () => {
    const size = 98;
    const avoid = northMark(size).box;
    const out = placeLabels([{ name: '대이작도', x: 80, y: 8, w: 44 }], size, avoid);
    expect(out).toHaveLength(1);
    const b = box(out[0].x, out[0].y, 44);
    expect(rectsOverlap(b, avoid)).toBe(false);
    expect(b.r).toBeLessThanOrEqual(avoid.l);
    expect(b.l).toBeGreaterThanOrEqual(3);
  });

  it('비켜 갈 자리가 없을 만큼 넓은 이름표는 그리지 않는다', () => {
    const size = 98;
    const avoid = northMark(size).box;
    const out = placeLabels([{ name: '아주긴이름표', x: 49, y: 8, w: 90 }], size, avoid);
    expect(out).toEqual([]);
  });

  it('이름표끼리 겹치면 가까운 것(앞에 온 것)만 남기고, max개를 넘기지 않는다', () => {
    const avoid = northMark(160).box;
    const items: LabelIn[] = [
      { name: '가', x: 60, y: 80, w: 30 },
      { name: '나', x: 70, y: 84, w: 30 },
      { name: '다', x: 30, y: 140, w: 30 },
      { name: '라', x: 120, y: 140, w: 30 },
    ];
    const out = placeLabels(items, 160, avoid);
    expect(out.map((o) => o.name)).toEqual(['가', '다']);
    expect(placeLabels(items, 160, avoid, 3).map((o) => o.name)).toEqual(['가', '다', '라']);
    expect(placeLabels(items, 160, avoid, 0)).toEqual([]);
  });

  it('어떤 자리·크기에서도 고른 이름표는 북쪽 표시·서로·그림 가장자리와 겹치지 않는다', () => {
    let seed = 20261217;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (const size of [98, 102, 158]) {
      const avoid = northMark(size).box;
      for (let n = 0; n < 400; n++) {
        const items: LabelIn[] = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, i) => ({
          name: `이름${i}`,
          x: rnd() * size,
          y: rnd() * size,
          w: 22 + Math.floor(rnd() * 40),
        }));
        const max = 1 + Math.floor(rnd() * 3);
        const out = placeLabels(items, size, avoid, max);
        expect(out.length).toBeLessThanOrEqual(max);
        const boxes = out.map((o) => box(o.x, o.y, items.find((it) => it.name === o.name)!.w));
        for (let i = 0; i < boxes.length; i++) {
          expect(rectsOverlap(boxes[i], avoid)).toBe(false);
          expect(boxes[i].t).toBeGreaterThanOrEqual(0);
          expect(boxes[i].b).toBeLessThanOrEqual(size);
          // 글자(양쪽 2 px 여백 안쪽)가 그림 밖으로 나가지 않는다
          expect(boxes[i].l + 2).toBeGreaterThanOrEqual(3 - 1e-9);
          expect(boxes[i].r - 2).toBeLessThanOrEqual(size - 3 + 1e-9);
          for (let j = i + 1; j < boxes.length; j++) expect(rectsOverlap(boxes[i], boxes[j])).toBe(false);
        }
      }
    }
  });
});

describe('작은 해도: 배 쐐기', () => {
  const tip = (h: number) => wedgePoints(h)[0];
  it('뾰족한 끝이 진행 방향 (sin h, cos h)를 가리킨다(h=0은 남쪽=아래)', () => {
    const cases: [number, [number, number]][] = [
      [0, [0, 11]],
      [Math.PI / 2, [11, 0]],
      [Math.PI, [0, -11]],
      [-Math.PI / 2, [-11, 0]],
    ];
    for (const [h, want] of cases) {
      const t = tip(h);
      expect(t[0]).toBeCloseTo(want[0], 6);
      expect(t[1]).toBeCloseTo(want[1], 6);
    }
  });

  it('임의의 방향에서도 끝이 (sin h, cos h)의 방향이고 길이가 같다', () => {
    for (let a = -3; a <= 3; a += 0.37) {
      const t = tip(a);
      expect(Math.hypot(t[0], t[1])).toBeCloseTo(11, 6);
      expect(t[0] / 11).toBeCloseTo(Math.sin(a), 6);
      expect(t[1] / 11).toBeCloseTo(Math.cos(a), 6);
    }
  });

  it('꼭짓점이 넷이고 scale로 커진다', () => {
    expect(wedgePoints(0.5)).toHaveLength(4);
    const a = wedgePoints(0.5, 1)[1];
    const b = wedgePoints(0.5, 2)[1];
    expect(b[0]).toBeCloseTo(a[0] * 2, 9);
    expect(b[1]).toBeCloseTo(a[1] * 2, 9);
  });
});
