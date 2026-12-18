import { describe, expect, it, vi } from 'vitest';
import { DRAFT } from '../play/boat';
import { chartArt } from './chart-art';
import { resizeView, toWorld } from './chart-view';
import { UNKNOWN_CELL, classifyHeights, sampleHeights, displacedAnchor, CELL, LAND_H, MID_DEPTH, SHOAL_DEPTH, SeaMapUi, cellOf, classify, fitView, isDry, isShore, mapAspect, mapBounds, outsideLabelLayout, paintCells, scaleBar, type XZ } from './sea-map';

describe('해도 범위와 축척', () => {
  it('범위: 모든 점이 들어오고 둘레에 여유가 있다', () => {
    const pts: XZ[] = [[-200, 20], [-100, -50], [700, 0], [650, -80], [300, 150]];
    const b = mapBounds(pts, 0.1);
    // 내용: x −200~700(900), z −80~150(230)
    expect(b.x0).toBeCloseTo(-200 - 90);
    expect(b.x1).toBeCloseTo(700 + 90);
    expect(b.z0).toBeCloseTo(-80 - 23);
    expect(b.z1).toBeCloseTo(150 + 23);
  });

  it('점이 없으면 기본 범위', () => {
    const b = mapBounds([]);
    expect(b.x1 - b.x0).toBeGreaterThan(0);
    expect(b.z1 - b.z0).toBeGreaterThan(0);
  });

  it('점이 한 개여도 넓이가 있다', () => {
    const b = mapBounds([[10, 10]]);
    expect(b.x1 - b.x0).toBeGreaterThan(0);
    expect(b.z1 - b.z0).toBeGreaterThan(0);
  });

  it('가로세로 비는 0.5~1 안으로 맞춘다', () => {
    expect(mapAspect({ x0: 0, x1: 1000, z0: 0, z1: 100 })).toBe(0.5);
    expect(mapAspect({ x0: 0, x1: 1000, z0: 0, z1: 700 })).toBeCloseTo(0.7);
    expect(mapAspect({ x0: 0, x1: 100, z0: 0, z1: 900 })).toBe(1);
  });

  it('화면에 꼭 맞게: 범위의 네 모서리가 화면 안에 들어오고 가운데에 놓인다', () => {
    const b = { x0: -300, x1: 800, z0: -100, z1: 300 };
    const f = fitView(b, 360, 240);
    const px = (x: number) => f.ox + x * f.k;
    const pz = (z: number) => f.oz + z * f.k;
    expect(px(b.x0)).toBeGreaterThanOrEqual(-1e-9);
    expect(px(b.x1)).toBeLessThanOrEqual(360 + 1e-9);
    expect(pz(b.z0)).toBeGreaterThanOrEqual(-1e-9);
    expect(pz(b.z1)).toBeLessThanOrEqual(240 + 1e-9);
    // 가로가 꽉 차는 경우(1100×400 → 360×240에서는 가로 기준): 위아래가 같은 여백
    expect(px(b.x0)).toBeCloseTo(0);
    expect(px(b.x1)).toBeCloseTo(360);
    expect(pz(b.z0) - 0).toBeCloseTo(240 - pz(b.z1));
  });

  it('축척 막대는 깔끔한 게임 m이고 목표 길이 근처다', () => {
    for (const k of [0.02, 0.05, 0.1, 0.3, 1]) {
      const sb = scaleBar(k, 120);
      expect([1, 2, 2.5, 5].some((f) => Math.abs(Math.log10(sb.m / f) - Math.round(Math.log10(sb.m / f))) < 1e-9), `${sb.m}`).toBe(true);
      expect(sb.px).toBeCloseTo(sb.m * k);
      expect(sb.px).toBeGreaterThan(120 * 0.7);
      expect(sb.px).toBeLessThan(120 * 1.8);
    }
    expect(scaleBar(0.1, 100).m).toBe(1000);
  });
});

describe('해도 칸 분류', () => {
  it('땅 높이가 물 높이 이상이면 드러난 곳, 아주 높으면 늘 마른 땅', () => {
    expect(cellOf(-1, -2)).toBe(CELL.sand); // 물이 −2, 땅 −1 → 드러남
    expect(cellOf(2, 0)).toBe(CELL.sand);
    expect(cellOf(LAND_H, 3)).toBe(CELL.land);
    expect(cellOf(80, 3.3)).toBe(CELL.land);
  });

  it('물 아래는 깊이에 따라 얕은 곳·얕은 물·깊은 물', () => {
    const lv = 0;
    expect(cellOf(-(SHOAL_DEPTH - 0.05), lv)).toBe(CELL.shoal);
    expect(cellOf(-(SHOAL_DEPTH + 0.05), lv)).toBe(CELL.mid);
    expect(cellOf(-(MID_DEPTH - 0.05), lv)).toBe(CELL.mid);
    expect(cellOf(-(MID_DEPTH + 0.05), lv)).toBe(CELL.deep);
  });

  it('배가 걸리는 깊이는 배 흘수보다 약간 깊다', () => {
    expect(SHOAL_DEPTH).toBeGreaterThan(DRAFT);
    expect(SHOAL_DEPTH).toBeLessThan(DRAFT + 1);
  });

  it('풀등(꼭대기 −2 m): 물이 높으면 깊은 물, 물이 −2 m 아래면 드러난 모래', () => {
    expect(cellOf(-2, 3.3)).toBe(CELL.deep);
    expect(cellOf(-2, 0)).toBe(CELL.mid);
    expect(cellOf(-2, -1.5)).toBe(CELL.shoal);
    expect(cellOf(-2, -2.4)).toBe(CELL.sand);
  });

  it('마른 칸 판정', () => {
    expect(isDry(CELL.sand)).toBe(true);
    expect(isDry(CELL.land)).toBe(true);
    expect(isDry(CELL.shoal)).toBe(false);
    expect(isDry(CELL.deep)).toBe(false);
  });
});

describe('해도 칸 만들기·색칠', () => {
  // 가운데 x∈[−50, 50]이 섬(높이 20 m), 나머지는 깊이 12 m 바다
  const island = (x: number) => (Math.abs(x) <= 50 ? 20 : -12);
  const view = { k: 1, ox: 100, oz: 50 }; // 게임 x −100~100이 화면 0~200
  const cw = 100;
  const ch = 50;
  const cellPx = 2;

  it('좌표 변환이 맞는다: 섬 가운데 칸은 땅, 가장자리 칸은 깊은 물', () => {
    const cls = classify((x) => island(x), 0, view, cw, ch, cellPx);
    expect(cls.length).toBe(cw * ch);
    expect(cls[25 * cw + 50]).toBe(CELL.land); // 화면 x≈101 → 게임 x≈1
    expect(cls[25 * cw + 0]).toBe(CELL.deep);
    expect(cls[25 * cw + 99]).toBe(CELL.deep);
  });

  it('섬의 너비: 게임 100 m가 칸 약 50개(2 px씩)', () => {
    const cls = classify((x) => island(x), 0, view, cw, ch, cellPx);
    let land = 0;
    for (let i = 0; i < cw; i++) if (cls[25 * cw + i] === CELL.land) land++;
    expect(land).toBeGreaterThanOrEqual(49);
    expect(land).toBeLessThanOrEqual(51);
  });

  it('해안선: 마른 칸 중 물과 맞닿은 칸만', () => {
    const cls = classify((x) => island(x), 0, view, cw, ch, cellPx);
    const row = 25;
    const dry: number[] = [];
    for (let i = 0; i < cw; i++) if (isDry(cls[row * cw + i])) dry.push(i);
    const shore = dry.filter((i) => isShore(cls, cw, ch, i, row));
    expect(shore).toEqual([dry[0], dry[dry.length - 1]]);
    // 물 칸은 해안선이 아니다
    expect(isShore(cls, cw, ch, 0, row)).toBe(false);
  });

  it('색칠: 해안선은 잉크색, 땅·깊은 물은 서로 다른 색, 불투명', () => {
    const cls = classify((x) => island(x), 0, view, cw, ch, cellPx);
    const px = paintCells(cls, cw, ch);
    expect(px.length).toBe(cw * ch * 4);
    const at = (i: number, j: number) => [...px.slice((j * cw + i) * 4, (j * cw + i) * 4 + 4)];
    const land = at(50, 25);
    const deep = at(2, 25);
    expect(land).not.toEqual(deep);
    expect(land[3]).toBe(255);
    // 섬 왼쪽 가장자리(해안선)는 어두운 잉크색
    let first = -1;
    for (let i = 0; i < cw; i++) if (isDry(cls[25 * cw + i])) {
      first = i;
      break;
    }
    const edge = at(first, 25);
    expect(edge[0] + edge[1] + edge[2]).toBeLessThan(land[0] + land[1] + land[2] - 100);
  });

  it('물이 빠지면 같은 모래가 드러난다(풀등 모양: 가운데 −1 m 언덕)', () => {
    const bar = (x: number) => (Math.abs(x) <= 40 ? -1 : -12);
    const hi = classify(bar, 3, view, cw, ch, cellPx);
    const lo = classify(bar, -1.5, view, cw, ch, cellPx);
    expect(hi[25 * cw + 50]).toBe(CELL.deep); // 깊이 4 → 깊은 물
    expect(isDry(lo[25 * cw + 50])).toBe(true);
    expect(hi.some((c) => isDry(c))).toBe(false);
    expect(lo.some((c) => isDry(c))).toBe(true);
  });
});

describe('해도 그리기 보정', () => {
  it('(범위 밖) 이름표는 남쪽 끝에서 위로, 좌우 끝에서 안쪽으로 맞춘다', () => {
    expect(outsideLabelLayout(150, 14, 300, 200)).toEqual({ x: 150, y: 34, align: 'center' });
    expect(outsideLabelLayout(150, 186, 300, 200)).toEqual({ x: 150, y: 168, align: 'center' });
    expect(outsideLabelLayout(14, 100, 300, 200)).toEqual({ x: 6, y: 120, align: 'left' });
    expect(outsideLabelLayout(286, 186, 300, 200)).toEqual({ x: 294, y: 168, align: 'right' });
  });

  it('관측 지점 번호를 그리기 전에 가운데 정렬(center/middle)을 먼저 맞춘다', () => {
    const events: string[] = [];
    const ctx = {
      textAlign: 'start',
      textBaseline: 'alphabetic',
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      setLineDash: () => undefined,
      beginPath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      closePath: () => undefined,
      arc: () => undefined,
      stroke: () => undefined,
      fill: () => undefined,
      strokeRect: () => undefined,
      save: () => undefined,
      restore: () => undefined,
      translate: () => undefined,
      rotate: () => undefined,
      strokeText: () => undefined,
      fillText(txt: string) {
        if (txt === '1') events.push(`${this.textAlign}:${this.textBaseline}`);
      },
    };
    const ui = new SeaMapUi(
      {} as HTMLCanvasElement,
      { bounds: { x0: -100, x1: 100, z0: -100, z1: 100 }, labels: [], piers: [], spots: [{ id: 's1', name: 'A', x: 0, z: 0 }], bars: [] },
      () => -5,
    );
    const marker = vi.spyOn(chartArt, 'marker').mockImplementation(() => undefined);
    const ornaments = vi.spyOn(chartArt, 'ornaments').mockImplementation(() => undefined);
    const renderer = ui as unknown as { v: ReturnType<typeof fitView>; drawOverlay: (c: typeof ctx, w: number, h: number, n: null) => void };
    renderer.v = fitView({ x0: -100, x1: 100, z0: -100, z1: 100 }, 200, 200);
    try {
      renderer.drawOverlay(ctx, 200, 200, null);
      expect(events).toEqual(['center:middle']);
    } finally { marker.mockRestore(); ornaments.mockRestore(); }
  });
});

describe('리마스터 공통 좌표·정확한 물때 캐시', () => {
  it('높이는 캐시하고 0.05m 미만의 물때 변화도 실제 마스크에 반영한다', () => {
    const heights = Float64Array.from([-2, -0.5, 50, NaN]);
    const low = classifyHeights(heights, -2.001);
    const high = classifyHeights(heights, -1.999, low.cls);
    expect(low.cls[0]).toBe(CELL.sand);
    expect(high.cls[0]).toBe(CELL.shoal);
    expect(high.changed).toBe(true);
    expect(high.cls[3]).toBe(UNKNOWN_CELL);
    expect(classifyHeights(heights, -1.998, high.cls).changed).toBe(false);
    expect(classifyHeights(heights, -.5).cls[1]).toBe(CELL.sand);
    expect(classifyHeights(heights, -.499).cls[1]).toBe(CELL.shoal);
  });

  it('Heightfield 범위 밖 표본을 만들지 않으며 가짜 해안선도 만들지 않는다', () => {
    const fn = vi.fn(() => 20);
    const heights = sampleHeights(fn, { k: 1, ox: 0, oz: 0 }, 3, 1, 2, { x0: 0, x1: 3, z0: 0, z1: 2 });
    expect(fn).toHaveBeenCalledTimes(2);
    const cls = classifyHeights(heights, 0).cls;
    expect([...cls]).toEqual([CELL.land, CELL.land, UNKNOWN_CELL]);
    expect(isShore(cls, 3, 1, 1, 0)).toBe(false);
    expect(paintCells(cls, 3, 1).length).toBe(12);
  });

  it('리사이즈 전후 동일 게임 좌표 중심과 상대 배율', () => {
    const bounds = { x0: -100, x1: 100, z0: -80, z1: 80 };
    const old = { k: 3, ox: 220, oz: 190 };
    const resized = resizeView(old, bounds, 320, 240, 640, 450, 8);
    expect(toWorld(resized, 320, 225)[0]).toBeCloseTo(toWorld(old, 160, 120)[0]);
    expect(toWorld(resized, 320, 225)[1]).toBeCloseTo(toWorld(old, 160, 120)[1]);
    expect(resized.k / fitView(bounds, 640, 450).k).toBeCloseTo(old.k / fitView(bounds, 320, 240).k);
  });

  it('플레이어와 겹치면 관측 핀을 36px 이내 옮긴다', () => {
    const body = displacedAnchor(100, 100, 300, 200, [[100, 100]]);
    expect(Math.hypot(body[0] - 100, body[1] - 100)).toBeGreaterThan(30);
    expect(Math.hypot(body[0] - 100, body[1] - 100)).toBeLessThanOrEqual(36);
    expect(displacedAnchor(120, 100, 300, 200, [])).toEqual([120, 100]);
  });
});

describe('해도의 방파제·등대·대합실 그리기', () => {
  const B = { x0: -100, x1: 100, z0: -100, z1: 100 };
  type Call = { op: string; style?: string; width?: number; dash?: number[]; args?: number[] };
  /** 그리기 명령을 기록하는 가짜 캔버스. 선을 그릴 때의 색·굵기·점선 상태를 함께 남긴다. */
  function recorder(): { ctx: Record<string, unknown>; calls: Call[] } {
    const calls: Call[] = [];
    let dash: number[] = [];
    const ctx: Record<string, unknown> = {
      strokeStyle: '', fillStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
      save: () => undefined, restore: () => undefined,
      setLineDash: (d: number[]) => { dash = d; },
      beginPath: () => calls.push({ op: 'begin' }),
      moveTo: (x: number, y: number) => calls.push({ op: 'move', args: [x, y] }),
      lineTo: (x: number, y: number) => calls.push({ op: 'line', args: [x, y] }),
      arc: (x: number, y: number, r: number) => calls.push({ op: 'arc', args: [x, y, r] }),
      stroke() { calls.push({ op: 'stroke', style: String(ctx.strokeStyle), width: Number(ctx.lineWidth), dash: [...dash] }); },
      fill() { calls.push({ op: 'fill', style: String(ctx.fillStyle) }); },
      fillRect: (x: number, y: number, w: number, h: number) => calls.push({ op: 'fillRect', args: [x, y, w, h] }),
      strokeRect(x: number, y: number, w: number, h: number) { calls.push({ op: 'strokeRect', args: [x, y, w, h], style: String(ctx.strokeStyle), dash: [...dash] }); },
    };
    return { ctx, calls };
  }
  function draw(harbor: NonNullable<ConstructorParameters<typeof SeaMapUi>[1]['harbor']> | undefined, zoomIn = 1, size = 200) {
    const spec = { bounds: B, labels: [], piers: [], spots: [], bars: [], ...(harbor ? { harbor } : {}) };
    const ui = new SeaMapUi({} as HTMLCanvasElement, spec, () => -5);
    const r = ui as unknown as { v: ReturnType<typeof fitView>; drawHarbor: (c: unknown, w: number, h: number) => void };
    const fit = fitView(B, size, size);
    r.v = { k: fit.k * zoomIn, ox: fit.ox, oz: fit.oz };
    const rec = recorder();
    r.drawHarbor(rec.ctx, size, size);
    return rec.calls;
  }

  it('시설이 없으면 아무것도 그리지 않는다', () => {
    expect(draw(undefined)).toEqual([]);
    expect(draw({ breakwaters: [], shelters: [] })).toEqual([]);
  });

  it('방파제는 종이색 바탕선 위에 굵은 회갈색 선, 굵기는 3 게임 m와 4 px 중 큰 쪽', () => {
    const calls = draw({ breakwaters: [{ pts: [[-50, 0], [0, 0], [40, 30]], light: false, p: false }], shelters: [] });
    const strokes = calls.filter((c) => c.op === 'stroke');
    expect(strokes).toHaveLength(2);
    expect(strokes[0].style).toBe('#f9ebcb');
    expect(strokes[1].style).toBe('#6f6a5f');
    expect(strokes[0].width!).toBeCloseTo(strokes[1].width! + 2.5);
    // 200 px에 게임 200 m: 1 px/m → 3 m = 3 px → 최소 4 px
    expect(strokes[1].width).toBe(4);
    expect(strokes[1].dash).toEqual([]);
    // 가까이 보면(4배) 3 m가 12 px
    const near = draw({ breakwaters: [{ pts: [[-50, 0], [0, 0]], light: false, p: false }], shelters: [] }, 4).filter((c) => c.op === 'stroke');
    expect(near[1].width).toBeCloseTo(12);
    // 세 점이면 꺾은선: 이동 1번, 선 2번(바탕선 + 위 선이 같은 길을 두 번 따라가므로 2배)
    expect(calls.filter((c) => c.op === 'move')).toHaveLength(2);
    expect(calls.filter((c) => c.op === 'line')).toHaveLength(4);
  });

  it('자리를 확인하기 전인 방파제는 점선', () => {
    const strokes = draw({ breakwaters: [{ pts: [[-50, 0], [0, 0]], light: false, p: true }], shelters: [] }).filter((c) => c.op === 'stroke');
    expect(strokes[0].dash).toEqual([]);
    expect(strokes[1].dash!.length).toBeGreaterThan(0);
  });

  it('등대는 머리(마지막 점)에 반지름 3.2 px 초록 점, 가까이 볼 때만 빛살 네 줄', () => {
    const bw = { pts: [[-50, 0], [0, 0]] as [number, number][], light: true, p: false };
    const far = draw({ breakwaters: [bw], shelters: [] });
    const dot = far.filter((c) => c.op === 'arc');
    expect(dot).toHaveLength(1);
    expect(dot[0].args![2]).toBeCloseTo(3.2);
    expect(dot[0].args![0]).toBeCloseTo(100); // x=0 → 화면 가운데
    expect(far.filter((c) => c.op === 'fill')[0].style).toBe('#2f7d3b');
    const ray = (calls: Call[]) => calls.filter((c) => c.op === 'stroke' && c.width === 1.6 && c.style === '#2f7d3b').length;
    expect(ray(far)).toBe(0);
    expect(ray(draw({ breakwaters: [bw], shelters: [] }, 4))).toBe(4);
    // 등대가 없는 방파제에는 점이 없다
    expect(draw({ breakwaters: [{ ...bw, light: false }], shelters: [] }).filter((c) => c.op === 'arc')).toHaveLength(0);
  });

  it('대합실은 2배보다 가까이 볼 때만 6 px 네모, 점선 시설은 점선 테두리', () => {
    const h = { breakwaters: [], shelters: [{ x: 0, z: 0, p: false }, { x: 20, z: 20, p: true }] };
    expect(draw(h, 1.5).filter((c) => c.op === 'strokeRect')).toHaveLength(0);
    const near = draw(h, 3).filter((c) => c.op === 'strokeRect');
    expect(near).toHaveLength(2);
    expect(near[0].args![2]).toBe(6);
    expect(near[0].dash).toEqual([]);
    expect(near[1].dash!.length).toBeGreaterThan(0);
  });
});

