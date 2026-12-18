import { describe, expect, it } from 'vitest';
import { BOAT } from '../play/boat';
import { ARROW, MINI, RangeEase, easeRange, edgeArrow, fitLabelX, labelBox, miniBase, miniFrame, miniKey, miniToPx, northMark, pickLabels, placeLabels, rangeFor, rectsOverlap, wedgePoints, type LabelIn, type Rect } from './mini-map-view';
import { WALK } from '../play/walk';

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

  it('덮으면 안 되는 자리(reserved)가 없으면 예전과 똑같이 놓는다', () => {
    const avoid = northMark(160).box;
    const items: LabelIn[] = [
      { name: '가', x: 60, y: 80, w: 30 },
      { name: '나', x: 70, y: 84, w: 30 },
      { name: '다', x: 30, y: 140, w: 30 },
    ];
    expect(placeLabels(items, 160, avoid, MINI.maxLabels, 3, [])).toEqual(placeLabels(items, 160, avoid));
  });

  it('걷는 사람 점(가운데) 위에 놓일 이름표는 점 위나 아래로 비켜서, 점을 덮지 않고 이름표 자리는 그대로 남는다', () => {
    const size = 158;
    const avoid = northMark(size).box;
    const dot: Rect = { l: size / 2 - 8, r: size / 2 + 8, t: size / 2 - 8, b: size / 2 + 8 };
    const out = placeLabels([{ name: '풀등', x: size / 2, y: size / 2, w: 24 }], size, avoid, MINI.maxLabels, 3, [dot]);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('풀등');
    expect(out[0].x).toBe(size / 2);
    const b = labelBox(out[0].x, out[0].y, 24);
    expect(rectsOverlap(b, dot)).toBe(false);
    // 점에서 멀리 달아나지 않는다(이름표 한 줄 높이 안쪽)
    expect(Math.abs(out[0].y - size / 2)).toBeLessThanOrEqual(8 + 7 + 1 + 1e-9);
    // 점과 겹치지 않는 이름표는 건드리지 않는다
    const far = placeLabels([{ name: '가', x: 30, y: 120, w: 24 }], size, avoid, MINI.maxLabels, 3, [dot]);
    expect(far).toEqual([{ name: '가', x: 30, y: 120 }]);
  });

  it('위아래로 비켜 갈 자리가 그림 안에 없으면 그 이름표는 그리지 않는다', () => {
    const size = 60;
    const avoid = northMark(size).box;
    const wall: Rect = { l: 0, r: size, t: 0, b: size };
    expect(placeLabels([{ name: '가', x: 30, y: 30, w: 20 }], size, avoid, MINI.maxLabels, 3, [wall])).toEqual([]);
  });

  it('여러 덮으면 안 되는 자리(점과 세워 둔 배)가 있어도 어떤 자리에서든 겹치지 않는다', () => {
    let seed = 18122026;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (const size of [98, 102, 158]) {
      const avoid = northMark(size).box;
      for (let n = 0; n < 400; n++) {
        const cx = size / 2;
        const bx = 12 + rnd() * (size - 24);
        const by = 12 + rnd() * (size - 24);
        const reserved: Rect[] = [
          { l: cx - 8, r: cx + 8, t: cx - 8, b: cx + 8 },
          { l: bx - ARROW.half, r: bx + ARROW.half, t: by - ARROW.half, b: by + ARROW.half },
        ];
        const items: LabelIn[] = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, i) => ({
          name: `이름${i}`,
          // 일부러 가운데와 세워 둔 배 가까이에 많이 놓는다
          x: rnd() < 0.5 ? cx + (rnd() - 0.5) * 20 : bx + (rnd() - 0.5) * 20,
          y: rnd() < 0.5 ? cx + (rnd() - 0.5) * 20 : by + (rnd() - 0.5) * 20,
          w: 22 + Math.floor(rnd() * 30),
        }));
        const out = placeLabels(items, size, avoid, 5, 3, reserved);
        const boxes = out.map((o) => labelBox(o.x, o.y, items.find((it) => it.name === o.name)!.w));
        for (let i = 0; i < boxes.length; i++) {
          expect(rectsOverlap(boxes[i], avoid)).toBe(false);
          for (const r of reserved) expect(rectsOverlap(boxes[i], r)).toBe(false);
          expect(boxes[i].t).toBeGreaterThanOrEqual(0);
          expect(boxes[i].b).toBeLessThanOrEqual(size);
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

describe('작은 해도: 걸을 때의 범위(M-2)', () => {
  it('배는 250 m, 걸을 때는 90 m다', () => {
    expect(rangeFor(false)).toBe(250);
    expect(rangeFor(true)).toBe(90);
    expect(MINI.rangeWalk).toBeLessThan(MINI.range);
  });

  it('걸을 때 같은 그림 크기에서 1 m가 더 길게 보인다(104 px에서 약 0.58 px/m, 사람 걸음 2.8 m/s는 1초에 약 1.6 px)', () => {
    const f = miniFrame(104, rangeFor(true));
    expect(f.k).toBeCloseTo(0.5778, 3);
    expect(WALK.speed * f.k).toBeCloseTo(1.62, 2);
    expect(f.k).toBeGreaterThan(miniFrame(104, rangeFor(false)).k);
  });

  it('범위가 달라지면 바탕을 다시 칠하는 열쇠도 달라진다(전환 중에는 매번 칠한다)', () => {
    const a = miniFrame(104, 250);
    const b = miniFrame(104, 90);
    expect(miniKey(a, miniBase(a, 0, 0), 0)).not.toBe(miniKey(b, miniBase(b, 0, 0), 0));
  });
});

describe('작은 해도: 범위가 부드럽게 바뀐다(M-2)', () => {
  it('시작은 from, 끝은 to이고, 0.4초 이상 지나면 to다', () => {
    expect(easeRange(250, 90, 0)).toBe(250);
    expect(easeRange(250, 90, MINI.zoomSec)).toBe(90);
    expect(easeRange(250, 90, 5)).toBe(90);
    expect(easeRange(90, 250, 0)).toBe(90);
    expect(easeRange(90, 250, 9)).toBe(250);
  });

  it('도중 값은 두 값 사이에 있고, 가까이 갈 때는 계속 줄고 멀리 갈 때는 계속 는다', () => {
    let prev = 250;
    for (let t = 0.02; t < MINI.zoomSec; t += 0.02) {
      const r = easeRange(250, 90, t);
      expect(r).toBeLessThan(prev);
      expect(r).toBeGreaterThan(90);
      prev = r;
    }
    prev = 90;
    for (let t = 0.02; t < MINI.zoomSec; t += 0.02) {
      const r = easeRange(90, 250, t);
      expect(r).toBeGreaterThan(prev);
      expect(r).toBeLessThan(250);
      prev = r;
    }
  });

  it('로그 눈금에서 섞으므로 한가운데(0.2초)는 두 값의 곱의 제곱근이다', () => {
    expect(easeRange(250, 90, MINI.zoomSec / 2)).toBeCloseTo(Math.sqrt(250 * 90), 6);
    expect(easeRange(90, 250, MINI.zoomSec / 2)).toBeCloseTo(Math.sqrt(250 * 90), 6);
  });

  it('처음과 끝에서는 느리고 가운데에서 가장 빠르다(처음 0.1초에 줄어든 양이 가운데 0.1초보다 작다)', () => {
    const a = easeRange(250, 90, 0) - easeRange(250, 90, 0.1);
    const mid = easeRange(250, 90, 0.15) - easeRange(250, 90, 0.25);
    const end = easeRange(250, 90, 0.3) - easeRange(250, 90, 0.4);
    expect(a).toBeLessThan(mid);
    expect(end).toBeLessThan(mid);
  });

  it('걸린 시간이 0 이하이거나 시작 시각 앞이면 안전하게 돌려준다', () => {
    expect(easeRange(250, 90, 0.1, 0)).toBe(90);
    expect(easeRange(250, 90, 0.1, -1)).toBe(90);
    expect(easeRange(250, 90, -3)).toBe(250);
    expect(easeRange(250, 250, 0.1)).toBe(250);
  });

  it('RangeEase: 처음에는 배 범위이고 목표가 같으면 가만히 있다', () => {
    const e = new RangeEase();
    expect(e.update(100, 250)).toBe(250);
    expect(e.moving).toBe(false);
    expect(e.value).toBe(250);
  });

  it('RangeEase: 목표가 바뀌면 0.4초 동안 부드럽게 바뀌고 끝나면 멈춘다', () => {
    const e = new RangeEase();
    e.update(10, 250);
    expect(e.update(10, 90)).toBe(250); // 바뀐 바로 그 순간은 아직 그대로
    expect(e.moving).toBe(true);
    const mid = e.update(10.2, 90);
    expect(mid).toBeLessThan(250);
    expect(mid).toBeGreaterThan(90);
    expect(e.moving).toBe(true);
    expect(e.update(10.4, 90)).toBe(90);
    expect(e.moving).toBe(false);
    expect(e.update(99, 90)).toBe(90);
  });

  it('RangeEase: 바뀌는 도중에 목표가 또 바뀌어도 값이 튀지 않고 지금 값에서 다시 출발한다', () => {
    const e = new RangeEase();
    e.update(0, 250);
    e.update(1, 90);
    const before = e.update(1.2, 90);
    const after = e.update(1.2, 250); // 배에 다시 올랐다
    expect(after).toBeCloseTo(before, 6);
    expect(e.update(1.3, 250)).toBeGreaterThan(before);
    expect(e.update(1.6, 250)).toBe(250);
  });

  it('RangeEase: 흔들림 줄이기(immediate)면 바로 목표이고, 진행 중이던 전환도 끝낸다', () => {
    const e = new RangeEase();
    e.update(0, 90, true);
    expect(e.value).toBe(90);
    expect(e.moving).toBe(false);
    e.update(5, 250);
    expect(e.update(5.1, 250)).toBeLessThan(250);
    expect(e.update(5.1, 250, true)).toBe(250);
    expect(e.moving).toBe(false);
    expect(e.update(5.2, 90, true)).toBe(90);
  });

  it('RangeEase: 시계가 거꾸로 가도 값은 출발 값에서 벗어나지 않는다', () => {
    const e = new RangeEase();
    e.update(10, 250);
    e.update(10, 90);
    expect(e.update(9, 90)).toBe(250);
  });
});

describe('작은 해도: 돌아갈 배를 가리키는 가장자리 화살표(M-2)', () => {
  const f = miniFrame(104, rangeFor(true)); // 폰 세로·컴퓨터가 아닌 중간 크기, 걸을 때 범위
  const half = f.size / 2 - ARROW.pad;
  const reach = half / f.k; // 이 거리(m)보다 멀면 화살표(가장 가까운 변 기준)

  it('안쪽에 들어오는 자리와 제자리는 화살표가 없다(배를 직접 그린다)', () => {
    expect(edgeArrow(f, 0, 0)).toBeNull();
    expect(edgeArrow(f, reach * 0.9, 0)).toBeNull();
    expect(edgeArrow(f, 0, -reach * 0.9)).toBeNull();
    expect(edgeArrow(f, reach * 0.7, reach * 0.7)).toBeNull();
    expect(edgeArrow(f, reach, 0)).toBeNull(); // 딱 안쪽 줄 위
  });

  it('바깥이면 방향(bearing)이 동·남·서·북과 대각선을 정확히 가리킨다(0=동, π/2=남, −π/2=북)', () => {
    const d = reach * 3;
    const cases: [number, number, number][] = [
      [d, 0, 0],
      [0, d, Math.PI / 2],
      [-d, 0, Math.PI],
      [0, -d, -Math.PI / 2],
      [d, d, Math.PI / 4],
      [-d, d, (3 * Math.PI) / 4],
      [-d, -d, (-3 * Math.PI) / 4],
      [d, -d, -Math.PI / 4],
    ];
    for (const [dx, dz, want] of cases) {
      const a = edgeArrow(f, dx, dz);
      expect(a, `${dx},${dz}`).not.toBeNull();
      expect(a!.angle).toBeCloseTo(want, 9);
    }
  });

  it('화살표는 가운데에서 배 쪽으로 쏜 선이 안쪽 네모와 만나는 자리에 놓인다', () => {
    const east = edgeArrow(f, reach * 4, 0)!;
    expect(east.x).toBeCloseTo(f.size - ARROW.pad, 9);
    expect(east.y).toBeCloseTo(f.size / 2, 9);
    const south = edgeArrow(f, 0, reach * 2)!;
    expect(south.x).toBeCloseTo(f.size / 2, 9);
    expect(south.y).toBeCloseTo(f.size - ARROW.pad, 9);
    const west = edgeArrow(f, -reach * 5, 0)!;
    expect(west.x).toBeCloseTo(ARROW.pad, 9);
    const north = edgeArrow(f, 0, -reach * 5)!;
    expect(north.y).toBeCloseTo(ARROW.pad, 9);
    // 비스듬한 쪽: 가운데에서 같은 방향에 있다
    const dx = reach * 3;
    const dz = reach * 1.5;
    const a = edgeArrow(f, dx, dz)!;
    expect((a.y - f.size / 2) / (a.x - f.size / 2)).toBeCloseTo(dz / dx, 9);
    expect(a.x).toBeCloseTo(f.size - ARROW.pad, 9);
  });

  it('어떤 방향에서도 화살표가 그림 안쪽 줄 안에 있다', () => {
    for (let deg = 0; deg < 360; deg += 7) {
      const r = (deg * Math.PI) / 180;
      const a = edgeArrow(f, Math.cos(r) * 400, Math.sin(r) * 400)!;
      expect(a.x).toBeGreaterThanOrEqual(ARROW.pad - 1e-9);
      expect(a.x).toBeLessThanOrEqual(f.size - ARROW.pad + 1e-9);
      expect(a.y).toBeGreaterThanOrEqual(ARROW.pad - 1e-9);
      expect(a.y).toBeLessThanOrEqual(f.size - ARROW.pad + 1e-9);
    }
  });

  it('거리가 멀어져도 자리와 방향은 같다(거리 숫자도, 거리에 따른 변화도 없다)', () => {
    const a = edgeArrow(f, 300, 100)!;
    const b = edgeArrow(f, 3000, 1000)!;
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.y).toBeCloseTo(a.y, 9);
    expect(b.angle).toBeCloseTo(a.angle, 9);
    expect(Object.keys(a).sort()).toEqual(['angle', 'x', 'y']);
  });

  it('숫자가 아닌 값은 화살표를 만들지 않는다', () => {
    expect(edgeArrow(f, Number.NaN, 5)).toBeNull();
    expect(edgeArrow(f, 5, Number.NaN)).toBeNull();
  });

  it('북쪽 표시와 겹치는 자리(오른쪽 위)의 화살표는 방향은 그대로 두고 자리만 비킨다', () => {
    const north = northMark(f.size).box;
    // 정북동쪽으로 먼 배: 안쪽 네모의 오른쪽 위 모서리에 놓이려 해서 북쪽 표시와 겹친다
    const raw = edgeArrow(f, 1000, -1000)!;
    expect(rectsOverlap({ l: raw.x - ARROW.half, r: raw.x + ARROW.half, t: raw.y - ARROW.half, b: raw.y + ARROW.half }, north)).toBe(true);
    const a = edgeArrow(f, 1000, -1000, north)!;
    expect(rectsOverlap({ l: a.x - ARROW.half, r: a.x + ARROW.half, t: a.y - ARROW.half, b: a.y + ARROW.half }, north)).toBe(false);
    expect(a.angle).toBeCloseTo(raw.angle, 9);
    expect(a.x).toBeGreaterThanOrEqual(ARROW.pad - 1e-9);
    expect(a.y).toBeGreaterThanOrEqual(ARROW.pad - 1e-9);
    // 오른쪽 줄 위쪽(동쪽에서 약간 북쪽)도 아래로 비킨다
    const r2 = edgeArrow(f, 1000, -300, north)!;
    expect(rectsOverlap({ l: r2.x - ARROW.half, r: r2.x + ARROW.half, t: r2.y - ARROW.half, b: r2.y + ARROW.half }, north)).toBe(false);
    expect(r2.y).toBeLessThanOrEqual(f.size - ARROW.pad + 1e-9);
  });

  it('북쪽 표시와 겹치지 않는 방향은 비키는 값을 주어도 자리가 같다', () => {
    const north = northMark(f.size).box;
    for (const [dx, dz] of [[400, 0], [0, 400], [-400, 0], [-300, -300], [300, 300]] as const) {
      expect(edgeArrow(f, dx, dz, north)).toEqual(edgeArrow(f, dx, dz));
    }
  });

  it('세 크기(98·102·158 px)에서 북쪽 표시를 피한 화살표가 어떤 방향에서도 북쪽 표시와 겹치지 않는다', () => {
    for (const size of [98, 102, 158]) {
      const g = miniFrame(size, rangeFor(true));
      const north = northMark(size).box;
      for (let deg = 0; deg < 360; deg += 3) {
        const r = (deg * Math.PI) / 180;
        const a = edgeArrow(g, Math.cos(r) * 500, Math.sin(r) * 500, north)!;
        const box = { l: a.x - ARROW.half, r: a.x + ARROW.half, t: a.y - ARROW.half, b: a.y + ARROW.half };
        expect(rectsOverlap(box, north), `${size}px ${deg}°`).toBe(false);
      }
    }
  });

  it('배를 세워 둘 수 있는 가장 먼 곳(내리기 때 배 앞의 탈 수 있는 거리 110 m)에서는 화살표가 나오고, 가까운 곳에서는 배를 직접 그린다', () => {
    const g = miniFrame(104, rangeFor(true));
    expect(edgeArrow(g, WALK.boardRange, 0)).not.toBeNull();
    expect(edgeArrow(g, 40, 0)).toBeNull();
  });
});
