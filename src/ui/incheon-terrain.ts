/**
 * '인천 전체' 해도의 지형 칠하기(구상 08, M-3):
 * 지금 바다(놀이 구역) 네모가 화면에서 80 px쯤보다 커지면, 네모 안에 '이 바다' 해도와 같은 색칠(땅·드러난 모래·얕은 곳·물)을 깐다.
 *  - 계산(네모가 화면에 보이는 부분, 칸의 크기와 수, 지형 표본을 뽑는 틀)은 순수 함수로 두어 단위 시험을 한다.
 *  - 그림은 TerrainLayer가 그린다(작은 그림에 한 번 칠하고 늘려 붙인다). 색은 화면 시험(tests/e2e/incheon-terrain.spec.ts)으로 확인한다.
 * 색칠 규칙(땅·모래·얕은 곳의 높이 기준)은 src/ui/sea-map.ts의 것을 그대로 쓴다. 두 해도의 색이 어긋나지 않게 하려는 것이다.
 * 좌표는 모두 게임 m이다. 실제 위도·경도는 쓰지 않는다(AGENT_RULES 10).
 */
import type { Bounds, View, XZ } from './chart-view';
import { cellSize, classifyHeights, paintCells, sampleHeights } from './sea-map';

/** 지금 바다 네모의 한 변이 화면에서 이 길이(CSS px)보다 길어지면 안에 지형을 칠한다 */
export const TERRAIN_MIN_PX = 80;
/** 물 높이가 이만큼(m) 넘게 달라졌을 때만 색을 다시 가른다(이보다 작은 차이는 눈에 보이지 않는다) */
export const LV_STEP = 0.01;
/** 손가락·마우스로 끌거나 벌리는 동안에는 칸을 이만큼 키워 성기게 칠한다 */
export const COARSE_FACTOR = 2;

/** '지금 바다로': 네모가 캔버스 짧은 변의 이만큼을 차지하게 보여 준다 */
export const HERE_FILL = 0.5;
/** 아주 낮은 화면(가로 폰)에서도 '지금 바다로'에서 지형이 보이도록, 네모의 한 변이 적어도 이만큼(CSS px)은 되게 한다(짧은 변의 90%까지만) */
export const HERE_MIN_PX = 100;

/** '지금 바다로'일 때 네모의 한 변(CSS px) */
export function hereSide(w: number, h: number): number {
  const s = Math.min(w, h);
  return Math.min(s * 0.9, Math.max(s * HERE_FILL, HERE_MIN_PX));
}

/** '지금 바다로'의 배율(CSS px / 게임 m). half는 네모의 반쪽(게임 m) */
export const hereZoom = (half: number, w: number, h: number): number => hereSide(w, h) / (2 * half);

/** 전체 보기의 이 배수보다 크게 확대해 둔 상태를 '확대해 둔 상태'로 본다(마우스 휠로 조금 확대한 것도 포함) */
export const ZOOMED_AT = 1.02;

/** 시트를 열 때 내 자리를 가운데로 맞출까: 확대해 둔 상태면 맞추고, 전체 보기에 가까우면 그대로 둔다(그때는 내 표시가 보인다) */
export const recenterOnOpen = (v: Pick<View, 'k'>, base: Pick<View, 'k'>): boolean => v.k > base.k * ZOOMED_AT;

/** 지금 바다 네모(한 변 2·half 게임 m)가 화면에서 차지하는 한 변(CSS px) */
export const areaSide = (v: Pick<View, 'k'>, half: number): number => 2 * half * v.k;

/** 지형을 칠할 만큼 가까이 보고 있나 */
export const showsTerrain = (v: Pick<View, 'k'>, half: number): boolean => areaSide(v, half) > TERRAIN_MIN_PX;

/** 지금 칠하려는 칸 한 변(CSS px). 끄는 중이면 성기게 */
export const terrainCell = (w: number, h: number, coarse: boolean): number => cellSize(w, h) * (coarse ? COARSE_FACTOR : 1);

/** 네모 가운데가 (center)이고 반쪽이 half인 네모의 화면 자리(CSS px): 왼쪽 x0, 위 y0, 오른쪽 x1, 아래 y1 */
export function areaRect(v: View, center: XZ, half: number): { x0: number; y0: number; x1: number; y1: number } {
  return {
    x0: v.ox + (center[0] - half) * v.k,
    y0: v.oz + (center[1] - half) * v.k,
    x1: v.ox + (center[0] + half) * v.k,
    y1: v.oz + (center[1] + half) * v.k,
  };
}

/** 칠할 자리 하나: 네모 가운데 보이는 부분과, 그것을 칸으로 나눈 것 */
export interface TerrainPatch {
  /** 캔버스 안에서 칠하는 부분(CSS px, 정수 경계). 네모가 캔버스 밖으로 나간 부분은 뺀다 */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 칸 한 변(CSS px) */
  cell: number;
  /** 칸의 수 */
  cw: number;
  ch: number;
  /**
   * 지형 표본을 뽑는 틀. 칸 (i, j)의 가운데 화면 자리 ((i + 0.5)·cell, (j + 0.5)·cell)를 이 틀로 되돌리면
   * 지형 자리(권역 가운데가 원점인 게임 m)가 된다(sea-map.ts의 sampleHeights가 쓰는 식 그대로).
   */
  view: View;
}

/**
 * 지금 바다 네모 가운데 화면(w×h)에 보이는 부분을 cell px 칸으로 나눈다. 보이는 부분이 없으면 null.
 * center는 네모 가운데의 인천 전체 지도 자리(게임 m), view는 지도의 보는 틀이다.
 */
export function terrainPatch(v: View, center: XZ, half: number, w: number, h: number, cell: number): TerrainPatch | null {
  if (!(cell > 0) || !(v.k > 0) || !(half > 0)) return null;
  const r = areaRect(v, center, half);
  const x = Math.max(0, Math.floor(r.x0));
  const y = Math.max(0, Math.floor(r.y0));
  const right = Math.min(w, Math.ceil(r.x1));
  const bottom = Math.min(h, Math.ceil(r.y1));
  if (right - x < 1 || bottom - y < 1) return null;
  const pw = right - x;
  const ph = bottom - y;
  return {
    x,
    y,
    w: pw,
    h: ph,
    cell,
    cw: Math.max(1, Math.ceil(pw / cell)),
    ch: Math.max(1, Math.ceil(ph / cell)),
    view: { k: v.k, ox: v.ox + center[0] * v.k - x, oz: v.oz + center[1] * v.k - y },
  };
}

/** 물 높이가 지난번 칠할 때와 눈에 보일 만큼 다른가(처음이면 참) */
export const levelChanged = (prev: number | null, lv: number): boolean => prev === null || !Number.isFinite(prev) || Math.abs(lv - prev) >= LV_STEP;

interface Cache {
  key: string;
  patch: TerrainPatch;
  heights: Float64Array;
  lv: number | null;
  image: HTMLCanvasElement;
}

/**
 * 지금 바다 네모 안의 지형을 캔버스에 칠한다. 표본(높이)은 보는 틀이 바뀔 때만 다시 뽑고,
 * 물 높이가 달라지면 같은 표본으로 색만 다시 가른다.
 */
export class TerrainLayer {
  private readonly bounds: Bounds;
  private cache: Cache | null = null;
  private lastCell = 0;

  /**
   * @param heightAt 지형 높이(m). 지형 좌표(권역 가운데가 원점인 게임 m)를 받는다
   * @param half 지형이 퍼진 반쪽 너비(게임 m). 지금 바다 네모의 반쪽과 같다
   */
  constructor(
    private readonly heightAt: (x: number, z: number) => number,
    private readonly half: number,
  ) {
    this.bounds = { x0: -half, x1: half, z0: -half, z1: half };
  }

  /** 지금 칠한 칸의 크기(CSS px). 칠하지 않았으면 0(시험용) */
  get cellPx(): number {
    return this.lastCell;
  }

  /**
   * 칠했으면 true. 네모가 작거나 화면 밖이면 아무것도 그리지 않고 false.
   * @param center 네모 가운데의 인천 전체 지도 자리(게임 m)
   * @param lv 지금 물 높이(m)
   * @param coarse 끌거나 벌리는 중이면 참(성기게 칠한다)
   */
  paint(ctx: CanvasRenderingContext2D, v: View, center: XZ, lv: number, w: number, h: number, coarse: boolean): boolean {
    this.lastCell = 0;
    if (!showsTerrain(v, this.half)) {
      this.cache = null; // 멀리 보면 표본을 들고 있을 까닭이 없다
      return false;
    }
    if (!Number.isFinite(lv)) return false;
    const patch = terrainPatch(v, center, this.half, w, h, terrainCell(w, h, coarse));
    if (!patch) return false;

    const key = `${patch.x},${patch.y},${patch.w},${patch.h},${patch.cell},${patch.view.k},${patch.view.ox},${patch.view.oz}`;
    if (!this.cache || this.cache.key !== key) {
      const heights = sampleHeights(this.heightAt, patch.view, patch.cw, patch.ch, patch.cell, this.bounds);
      this.cache = { key, patch, heights, lv: null, image: this.cache?.image ?? document.createElement('canvas') };
    }
    const c = this.cache;
    if (levelChanged(c.lv, lv)) {
      const { cls } = classifyHeights(c.heights, lv);
      c.image.width = patch.cw;
      c.image.height = patch.ch;
      const ictx = c.image.getContext('2d');
      if (!ictx) return false;
      const image = ictx.createImageData(patch.cw, patch.ch);
      image.data.set(paintCells(cls, patch.cw, patch.ch));
      ictx.putImageData(image, 0, 0);
      c.lv = lv;
    }

    // 칸이 네모 바깥으로 조금 삐져나가는 것은 네모 모양으로 잘라 낸다
    const r = areaRect(v, center, this.half);
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(c.image, patch.x, patch.y, patch.cw * patch.cell, patch.ch * patch.cell);
    ctx.restore();
    this.lastCell = patch.cell;
    return true;
  }
}
