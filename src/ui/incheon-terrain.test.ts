import { describe, expect, it } from 'vitest';
import type { Bounds, View, XZ } from './chart-view';
import { CELL, cellSize, classifyHeights, sampleHeights } from './sea-map';
import {
  COARSE_FACTOR,
  HERE_FILL,
  HERE_MIN_PX,
  LV_STEP,
  TERRAIN_MIN_PX,
  ZOOMED_AT,
  areaRect,
  areaSide,
  hereSide,
  hereZoom,
  levelChanged,
  recenterOnOpen,
  showsTerrain,
  terrainCell,
  terrainPatch,
} from './incheon-terrain';

const HALF = 1500;

describe('지금 바다 네모가 화면에서 차지하는 크기와 지형을 칠할지(구상 08, M-3)', () => {
  it('네모의 한 변은 2·half·배율(px)이다', () => {
    expect(areaSide({ k: 0.01 }, HALF)).toBeCloseTo(30, 9);
    expect(areaSide({ k: 0.05 }, HALF)).toBeCloseTo(150, 9);
  });

  it('한 변이 80 px보다 길어야 칠한다(80 px 그대로는 아직 칠하지 않는다)', () => {
    expect(TERRAIN_MIN_PX).toBe(80);
    const kAt = (side: number): number => side / (2 * HALF);
    expect(showsTerrain({ k: kAt(79.9) }, HALF)).toBe(false);
    expect(showsTerrain({ k: kAt(80) }, HALF)).toBe(false);
    expect(showsTerrain({ k: kAt(80.1) }, HALF)).toBe(true);
    expect(showsTerrain({ k: kAt(400) }, HALF)).toBe(true);
  });

  it('컴퓨터 전체 보기(약 21 px)에서는 칠하지 않고, 확대 단추를 세 번 누르면(1.8배씩) 칠한다', () => {
    const base = 21 / (2 * HALF);
    expect(showsTerrain({ k: base }, HALF)).toBe(false);
    expect(showsTerrain({ k: base * 1.8 ** 2 }, HALF)).toBe(false); // 약 68 px
    expect(showsTerrain({ k: base * 1.8 ** 3 }, HALF)).toBe(true); // 약 122 px
  });

  it('끄는 중에는 칸이 2배로 커져 성기게 칠한다', () => {
    expect(COARSE_FACTOR).toBe(2);
    for (const [w, h] of [[400, 300], [1280, 720], [1920, 1080]] as const) {
      expect(terrainCell(w, h, false)).toBe(cellSize(w, h));
      expect(terrainCell(w, h, true)).toBe(cellSize(w, h) * 2);
    }
  });
});

describe("'지금 바다로'의 배율(hereZoom): 컴퓨터·폰에서는 전과 같고, 낮은 화면에서도 지형이 보인다", () => {
  it('보통 화면은 짧은 변의 절반이다(전에 쓰던 값 그대로)', () => {
    expect(HERE_FILL).toBe(0.5);
    for (const [w, h] of [[1280, 600], [412, 420], [863, 300], [400, 300]] as const) {
      expect(hereSide(w, h)).toBeCloseTo(Math.min(w, h) * 0.5, 9);
      expect(hereZoom(HALF, w, h)).toBeCloseTo((Math.min(w, h) * 0.5) / (2 * HALF), 12);
    }
  });

  it('짧은 변이 200 px보다 낮은 화면에서는 네모를 100 px까지 키운다(짧은 변의 90%까지만)', () => {
    expect(HERE_MIN_PX).toBe(100);
    expect(hereSide(863, 190)).toBe(100); // 가로 폰의 낮은 지도
    expect(hereSide(863, 150)).toBe(100);
    expect(hereSide(300, 100)).toBeCloseTo(90, 9); // 짧은 변의 90%를 넘지 않는다
  });

  it("짧은 변이 90 px 이상인 화면이면 '지금 바다로'에서 지형을 칠한다", () => {
    for (const s of [90, 120, 150, 190, 200, 360, 700]) {
      const w = s + 400;
      expect(showsTerrain({ k: hereZoom(HALF, w, s) }, HALF), `짧은 변 ${s}`).toBe(true);
    }
  });

  it('네모는 짧은 변에 다 들어간다(넘치지 않는다)', () => {
    for (const [w, h] of [[863, 190], [412, 420], [1280, 600], [300, 100]] as const) {
      expect(hereSide(w, h)).toBeLessThanOrEqual(Math.min(w, h));
    }
  });
});

describe("시트를 열 때 내 자리를 가운데로 맞출지(recenterOnOpen)", () => {
  const base: View = { k: 0.007, ox: 10, oz: 20 };
  it('전체 보기(또는 그에 가까운 배율)이면 그대로 둔다', () => {
    expect(recenterOnOpen({ ...base }, base)).toBe(false);
    expect(recenterOnOpen({ ...base, k: base.k * 1.01 }, base)).toBe(false);
    expect(recenterOnOpen({ ...base, k: base.k * ZOOMED_AT }, base)).toBe(false);
  });

  it('확대해 둔 상태이면 맞춘다(확대 단추 한 번 1.8배, 마우스 휠 조금도)', () => {
    expect(recenterOnOpen({ ...base, k: base.k * 1.8 }, base)).toBe(true);
    expect(recenterOnOpen({ ...base, k: base.k * 1.03 }, base)).toBe(true);
    expect(recenterOnOpen({ ...base, k: base.k * 80 }, base)).toBe(true);
  });
});

describe('네모의 화면 자리(areaRect)', () => {
  it('가운데가 원점이면 화면 좌표 = (ox + x·k, oz + z·k)로 네 모서리가 나온다', () => {
    const v: View = { k: 0.1, ox: 200, oz: 150 };
    const r = areaRect(v, [0, 0], HALF);
    expect(r.x0).toBeCloseTo(50, 9);
    expect(r.x1).toBeCloseTo(350, 9);
    expect(r.y0).toBeCloseTo(0, 9);
    expect(r.y1).toBeCloseTo(300, 9);
  });

  it('가운데가 인천 전체 지도의 다른 자리에 있으면 그만큼 옮겨 간다', () => {
    const v: View = { k: 0.1, ox: 200, oz: 150 };
    const a = areaRect(v, [0, 0], HALF);
    const b = areaRect(v, [1000, -500], HALF);
    expect(b.x0 - a.x0).toBeCloseTo(100, 9);
    expect(b.x1 - a.x1).toBeCloseTo(100, 9);
    expect(b.y0 - a.y0).toBeCloseTo(-50, 9);
    expect(b.y1 - a.y1).toBeCloseTo(-50, 9);
    expect(b.x1 - b.x0).toBeCloseTo(a.x1 - a.x0, 9); // 크기는 그대로
  });
});

describe('칠할 자리(terrainPatch): 네모 가운데 화면에 보이는 부분', () => {
  const W = 400;
  const H = 300;
  const CELL_PX = 2;

  it('쓸 수 없는 값(칸·배율·반쪽이 0 이하)이면 null', () => {
    const v: View = { k: 0.1, ox: 100, oz: 50 };
    expect(terrainPatch(v, [0, 0], HALF, W, H, 0)).toBeNull();
    expect(terrainPatch(v, [0, 0], HALF, W, H, -1)).toBeNull();
    expect(terrainPatch({ ...v, k: 0 }, [0, 0], HALF, W, H, CELL_PX)).toBeNull();
    expect(terrainPatch(v, [0, 0], 0, W, H, CELL_PX)).toBeNull();
    expect(terrainPatch(v, [0, 0], Number.NaN, W, H, CELL_PX)).toBeNull();
  });

  it('네모가 화면 밖에 있으면 null(왼쪽·오른쪽·위·아래 모두)', () => {
    const k = 0.1; // 네모 한 변 300 px
    expect(terrainPatch({ k, ox: -200, oz: 150 }, [0, 0], HALF, W, H, CELL_PX), '왼쪽 밖').toBeNull();
    expect(terrainPatch({ k, ox: W + 200, oz: 150 }, [0, 0], HALF, W, H, CELL_PX), '오른쪽 밖').toBeNull();
    expect(terrainPatch({ k, ox: 200, oz: -200 }, [0, 0], HALF, W, H, CELL_PX), '위쪽 밖').toBeNull();
    expect(terrainPatch({ k, ox: 200, oz: H + 200 }, [0, 0], HALF, W, H, CELL_PX), '아래쪽 밖').toBeNull();
  });

  it('네모가 화면 안에 다 들어오면 네모 전체를 칠한다(정수 경계로 바깥쪽 맞춤)', () => {
    const v: View = { k: 0.05, ox: 200.4, oz: 150.6 }; // 한 변 150 px, 가운데 (200.4, 150.6)
    const p = terrainPatch(v, [0, 0], HALF, W, H, CELL_PX);
    expect(p).not.toBeNull();
    const r = areaRect(v, [0, 0], HALF);
    expect(p?.x).toBe(Math.floor(r.x0));
    expect(p?.y).toBe(Math.floor(r.y0));
    expect((p?.x ?? 0) + (p?.w ?? 0)).toBe(Math.ceil(r.x1));
    expect((p?.y ?? 0) + (p?.h ?? 0)).toBe(Math.ceil(r.y1));
    expect(p?.cw).toBe(Math.ceil((p?.w ?? 0) / CELL_PX));
    expect(p?.ch).toBe(Math.ceil((p?.h ?? 0) / CELL_PX));
    expect(p?.cell).toBe(CELL_PX);
  });

  it('네모가 화면 밖으로 삐져나가면 보이는 부분만 칠한다(화면 크기를 넘지 않는다)', () => {
    const v: View = { k: 0.2, ox: 100, oz: 80 }; // 한 변 600 px, 화면보다 큼
    const p = terrainPatch(v, [0, 0], HALF, W, H, CELL_PX);
    expect(p).not.toBeNull();
    expect(p?.x).toBe(0);
    expect(p?.y).toBe(0);
    expect(p?.w).toBe(W);
    expect(p?.h).toBe(H);
    // 일부만 걸친 경우: 오른쪽 아래 모서리 근처
    const q = terrainPatch({ k: 0.1, ox: 350, oz: 250 }, [0, 0], HALF, W, H, CELL_PX);
    expect(q).not.toBeNull();
    expect(q?.x).toBe(200);
    expect(q?.y).toBe(100);
    expect(q?.w).toBe(200); // 오른쪽은 화면 끝(400)에서 잘림
    expect(q?.h).toBe(200);
  });

  it('칸의 가운데를 되돌리면 지형 자리가 된다: 가운데가 원점인 권역', () => {
    const v: View = { k: 0.07, ox: 123.4, oz: 98.7 };
    const p = terrainPatch(v, [0, 0], HALF, W, H, 2.5);
    expect(p).not.toBeNull();
    if (!p) return;
    for (const [i, j] of [[0, 0], [3, 5], [p.cw - 1, p.ch - 1], [Math.floor(p.cw / 2), Math.floor(p.ch / 2)]]) {
      const sx = p.x + (i + 0.5) * p.cell; // 캔버스 안의 화면 자리
      const sy = p.y + (j + 0.5) * p.cell;
      const localX = ((i + 0.5) * p.cell - p.view.ox) / p.view.k; // sampleHeights가 쓰는 식
      const localZ = ((j + 0.5) * p.cell - p.view.oz) / p.view.k;
      expect(localX).toBeCloseTo((sx - v.ox) / v.k, 6);
      expect(localZ).toBeCloseTo((sy - v.oz) / v.k, 6);
    }
  });

  it('칸의 가운데를 되돌리면 지형 자리가 된다: 가운데가 다른 자리(1000, -500)에 있는 권역', () => {
    const center: XZ = [1000, -500];
    const v: View = { k: 0.07, ox: -40.25, oz: 160.5 };
    const p = terrainPatch(v, center, HALF, W, H, 2);
    expect(p).not.toBeNull();
    if (!p) return;
    for (const [i, j] of [[0, 0], [7, 2], [p.cw - 1, p.ch - 1]]) {
      const sx = p.x + (i + 0.5) * p.cell;
      const sy = p.y + (j + 0.5) * p.cell;
      const localX = ((i + 0.5) * p.cell - p.view.ox) / p.view.k;
      const localZ = ((j + 0.5) * p.cell - p.view.oz) / p.view.k;
      // 화면 → 인천 전체 지도 자리 → 권역 안의 자리(지도 자리에서 권역 가운데를 뺀다)
      expect(localX).toBeCloseTo((sx - v.ox) / v.k - center[0], 6);
      expect(localZ).toBeCloseTo((sy - v.oz) / v.k - center[1], 6);
    }
    // 권역 안의 자리 0은 네모 가운데이고, 네모 가운데는 화면에서 areaRect의 가운데다
    const r = areaRect(v, center, HALF);
    const centerSx = (r.x0 + r.x1) / 2;
    const localAtCenter = ((centerSx - p.x) - p.view.ox) / p.view.k;
    expect(localAtCenter).toBeCloseTo(0, 6);
  });

  it('표본을 이 틀로 뽑으면 땅·물의 경계가 화면에서 맞는 자리에 온다(권역 가운데가 (500, 0)인 경우)', () => {
    // 권역 안 x ≥ 100인 곳은 땅(높이 10 m), 그 밖은 바다(높이 -10 m)인 가짜 지형
    const heightAt = (x: number): number => (x >= 100 ? 10 : -10);
    const center: XZ = [500, 0];
    const v: View = { k: 0.05, ox: 120, oz: 60 };
    const bounds: Bounds = { x0: -HALF, x1: HALF, z0: -HALF, z1: HALF };
    const p = terrainPatch(v, center, HALF, W, H, 2);
    expect(p).not.toBeNull();
    if (!p) return;
    const heights = sampleHeights((x) => heightAt(x), p.view, p.cw, p.ch, p.cell, bounds);
    const { cls } = classifyHeights(heights, 0);
    // 땅 경계(권역 x = 100)가 화면에서 놓이는 가로 자리: 인천 전체 지도 x = 600 → 화면 ox + 600·k
    const edgeScreenX = v.ox + (center[0] + 100) * v.k;
    const edgeCell = Math.floor((edgeScreenX - p.x) / p.cell);
    const row = Math.floor(p.ch / 2);
    // 경계의 안쪽(왼쪽 2칸)은 물, 바깥쪽(오른쪽 2칸)은 땅
    expect(cls[row * p.cw + edgeCell - 2]).not.toBe(CELL.land);
    expect(cls[row * p.cw + edgeCell + 2]).toBe(CELL.land);
    // 같은 줄에서 물 → 땅으로 한 번만 바뀐다
    let flips = 0;
    for (let i = 1; i < p.cw; i++) {
      const a = cls[row * p.cw + i - 1] === CELL.land;
      const b = cls[row * p.cw + i] === CELL.land;
      if (a !== b) flips++;
    }
    expect(flips).toBe(1);
  });
});

describe('물 높이가 달라졌는지(levelChanged)', () => {
  it('처음(null)이거나 숫자가 아니면 칠해야 한다', () => {
    expect(levelChanged(null, 1)).toBe(true);
    expect(levelChanged(Number.NaN, 1)).toBe(true);
  });

  it(`${LV_STEP} m 안쪽 차이는 같은 것으로 보고, 그 이상은 다시 칠한다`, () => {
    expect(levelChanged(0.5, 0.505)).toBe(false);
    expect(levelChanged(0.5, 0.495)).toBe(false);
    expect(levelChanged(0.5, 0.52)).toBe(true);
    expect(levelChanged(0.5, 0.48)).toBe(true);
    expect(levelChanged(3.3, 3.3)).toBe(false);
  });
});
