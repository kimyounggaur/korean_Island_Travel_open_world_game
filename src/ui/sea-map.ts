import { chartChoices, drawChartAnnotations, type ChartHit as HitRegion } from './chart-annotations';
import type { MapPin } from './chart-pins';
import type { DepthMark } from './chart-depths';
import type { PortSpec } from '../play/port-travel';
import { layoutLocalPortMarks, drawPortGroup, portBox, PORT_PX, type PortMark } from './port-marks';
/**
 * 해도(바다 지도): 직접 그린 느낌의 단순한 지도. 지형 높이에서 지금 물높이로 '드러난 곳'과 '얕은 곳'을 칠하므로
 * 물때에 따라 풀등과 목섬 바닷길이 나타났다 사라진다. 배(또는 사람) 위치, 관측 지점, 이름, 방위, 축척 막대를 그린다.
 * 좌표는 모두 게임 m다. 실제 위도·경도와 실제 해도 그림은 쓰지 않는다(AGENT_RULES 10). 축척 막대도 '게임 m'다.
 * 계산(범위 맞추기, 칸 분류, 축척 막대)은 순수 함수로 두어 시험하고, 그리기(SeaMapUi)는 화면에서 확인한다.
 */
import { DRAFT } from '../play/boat';
import { MAP_T } from './texts';
import { chartArt, CHART_FONT } from './chart-art';
import { strokeTrack } from './track-draw';
import type { TrackView } from '../play/track';
import type { SeamarkOverlay } from '../play/seamark-guess';
import { compareView, drawSeamark } from './sea-map-seamark';

import { centerOn, fitView, limitsOf, panBy, pinchView, placeLabels, resizeView, scaleBar, toPx, toWorld, zoomAt, type Bounds, type LabelReq, type View, type XZ } from './chart-view';
export { mapBounds, mapAspect, fitView, scaleBar, type Bounds, type XZ } from './chart-view';
export interface MapLabel {
  /** 권역에 정의된 안정적인 ID (없으면 이름을 보기 ID로 쓴다) */
  id?: string;
  name: string;
  x: number;
  z: number;
  kind: 'island' | 'bar';
}

export interface MapSpot {
  id: string;
  name: string;
  x: number;
  z: number;
}

/** 모래톱 자리(물에 잠겨 있을 때도 점선 고리로 자리를 알려 준다) */
export interface MapBar {
  id: string;
  name: string;
  x: number;
  z: number;
}

export interface MapPierSide {
  side: -1 | 1;
  x: number;
  z: number;
  /** 정박 지점과 출항 경로의 최고 바닥, 게임 물높이 한계 */
  dockBottom: number;
  maxBottom: number;
  minWater: number;
  maxWater: number;
  enabled: boolean;
  blockedReason: 'blocked' | 'noPath' | null;
}

export interface MapPier {
  id: string;
  name: string;
  cardId: string | null;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  sides: MapPierSide[];
}

export interface MapHint {
  id: string;
  x: number;
  z: number;
  name: string;
  clue: string;
  visited: boolean;
  cardId: string;
  spot: boolean;
  notes: readonly { author: string; body: string }[];
}
export interface MapSpec {
  /** 읽은 쪽지와 필터를 통과한 핀. 큰 해도에서만 그린다. */
  hints?: readonly MapHint[];
  pins?: readonly MapPin[];
  depths?: readonly DepthMark[];
  bounds: Bounds;
  /** 높이 자료가 유효한 범위. 밖은 깊은 물로 가정하지 않는다. */
  terrainBounds?: Bounds;
  labels: MapLabel[];
  piers: MapPier[];
  spots: MapSpot[];
  bars: MapBar[];
  /** 방파제·대합실(게임 좌표). 시설이 없는 바다에서는 이 항목 자체가 없다. p는 자리를 확인하기 전인 시설. */
  harbor?: MapHarbor;
  ports?: PortSpec[];
}

export interface MapHarbor {
  breakwaters: { pts: XZ[]; light: boolean; p: boolean }[];
  shelters: { x: number; z: number; p: boolean }[];
}

export interface MapNow {
  x: number;
  z: number;
  /** 배 방향(라디안, 앞이 (sin h, cos h)) */
  h: number;
  /** 물 높이(m) */
  lv: number;
  walking: boolean;
  /** 걷는 중에 세워 둔 배의 자리·방향(M-2). 배를 타고 있으면 없다 */
  boat?: { x: number; z: number; h: number } | null;
  /** 현장 안내에서 사용: 계류한 선착장과 같은 사다리의 발 위치 */
  pierMooring?: {pierId:string; side:-1|1; foot:{x:number;z:number}} | null;
  /** 지나온 길(M-2, 점선). 없으면 그리지 않는다 */
  track?: TrackView | null;
}

/** 칸의 종류: 깊은 물, 얕은 물, 배가 걸리는 얕은 곳, 드러난 모래, 늘 마른 땅 */
export const CELL = { deep: 0, mid: 1, shoal: 2, sand: 3, land: 4 } as const;
export type Cell = (typeof CELL)[keyof typeof CELL];
/** 자료 없는 자리 — 수심/안전성을 알 수 없음. 다섯 지형 종류 밖의 마스크다. */
export const UNKNOWN_CELL = 255;

/** 이 높이(m) 이상은 가장 높은 물때에도 잠기지 않는 땅 */
export const LAND_H = 4;
/** 배가 걸리는 깊이: 배 흘수에 조금 더한 값(m). 이보다 얕으면 '배가 걸리는 얕은 곳' */
export const SHOAL_DEPTH = DRAFT + 0.3;
/** 이보다 얕으면(그리고 위보다 깊으면) '얕은 물'(m) */
export const MID_DEPTH = 3;

/** 땅 높이 h(m)와 물 높이 lv(m)로 칸의 종류를 정한다 */
export function cellOf(h: number, lv: number): Cell {
  if (h >= lv) return h >= LAND_H ? CELL.land : CELL.sand;
  const d = lv - h;
  if (d < SHOAL_DEPTH) return CELL.shoal;
  if (d < MID_DEPTH) return CELL.mid;
  return CELL.deep;
}

export const isDry = (c: number): boolean => c === CELL.sand || c === CELL.land;

/** 칸 cw×ch개의 종류를 만든다. 칸 (i, j)의 가운데가 가리키는 게임 좌표를 heightAt으로 읽는다. */
/** 실제 지형 범위 밖에서 Heightfield가 경계값을 반복하지 않게 차단한다. */
export function inBounds(b: Bounds | undefined, x: number, z: number): boolean {
  return !b || (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
}

/** 물때와 무관한 표본을 시야별로 정확하게 캐시한다. */
export function sampleHeights(
  heightAt: (x: number, z: number) => number, view: View, cw: number, ch: number, cellPx: number, terrainBounds?: Bounds,
): Float64Array {
  const out = new Float64Array(cw * ch);
  for (let j = 0; j < ch; j++) {
    const z = ((j + 0.5) * cellPx - view.oz) / view.k;
    for (let i = 0; i < cw; i++) {
      const x = ((i + 0.5) * cellPx - view.ox) / view.k;
      out[j * cw + i] = inBounds(terrainBounds, x, z) ? heightAt(x, z) : NaN;
    }
  }
  return out;
}

/** 정확한 lv로 분류하여 이전 분류와 같은지 함께 확인한다. */
export function classifyHeights(heights: Float64Array, lv: number, previous?: Uint8Array | null): { cls: Uint8Array; changed: boolean } {
  const cls = new Uint8Array(heights.length);
  let changed = !previous || previous.length !== heights.length;
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i];
    cls[i] = Number.isFinite(h) ? cellOf(h, lv) : UNKNOWN_CELL;
    if (previous && cls[i] !== previous[i]) changed = true;
  }
  return { cls, changed };
}

export function classify(
  heightAt: (x: number, z: number) => number, lv: number, view: View, cw: number, ch: number, cellPx: number, terrainBounds?: Bounds,
): Uint8Array {
  return classifyHeights(sampleHeights(heightAt, view, cw, ch, cellPx, terrainBounds), lv).cls;
}

/** 마른 칸이 물 칸과 맞닿은 곳(해안선)인가 */
export function isShore(cls: Uint8Array, cw: number, ch: number, i: number, j: number): boolean {
  if (!isDry(cls[j * cw + i])) return false;
  const wet = (a: number, b: number) => a >= 0 && b >= 0 && a < cw && b < ch && cls[b * cw + a] !== UNKNOWN_CELL && !isDry(cls[b * cw + a]);
  return wet(i - 1, j) || wet(i + 1, j) || wet(i, j - 1) || wet(i, j + 1);
}

const RGB = {
  [CELL.deep]: [216, 183, 131],
  [CELL.mid]: [167, 199, 186],
  [CELL.shoal]: [84, 139, 136],
  [CELL.sand]: [225, 188, 114],
  [CELL.land]: [246, 231, 200],
} as const;
const INK = [105, 72, 38] as const;
const UNKNOWN_RGB = [216, 207, 185] as const;

/** 종류 배열을 색칠한 RGBA 픽셀로(해안선은 잉크색) */
export function paintCells(cls: Uint8Array, cw: number, ch: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(cw * ch * 4);
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const c = cls[j * cw + i];
      const rgb = c === UNKNOWN_CELL ? UNKNOWN_RGB : isShore(cls, cw, ch, i, j) ? INK : RGB[c as Cell];
      const o = (j * cw + i) * 4;
      px[o] = rgb[0];
      px[o + 1] = rgb[1];
      px[o + 2] = rgb[2];
      px[o + 3] = 255;
    }
  }
  return px;
}

/** 작은 해도 전용 색(M-1에서 승인된 값 그대로). 큰 해도 색과 따로 둔다 */
export const MINI_C = {
  ink: '#3b2a0b',
  halo: 'rgba(244,234,208,.92)',
  boat: '#ff6a3d',
  spot: '#b8860b',
  ring: 'rgba(47,122,140,.9)',
  hatch: 'rgba(60,110,125,.20)',
  edge: '#6b4a1f',
  /** 지나온 길 점선(M-2): 해안선 잉크색과 헷갈리지 않게 붉은 먹색 */
  track: '#8a1f3d',
  /** 걷는 중에 세워 둔 배와 가장자리 화살표(M-2): 내 모양(주황)과 구별되는 짙은 청록 */
  anchor: '#14515b',
} as const;
/** 작은 해도 전용 글꼴(M-1에서 승인된 값 그대로) */
export const MINI_FONT = '"Do Hyeon","IBM Plex Sans KR",sans-serif';
const C = {
  ink: '#3b2a0b', halo: '#f9edcf', spot: '#14515b', ring: '#14515b',
  selected: '#a33d24', stamp: '#8d4730', paper: '#f9ebcb', track: MINI_C.track,
  breakwater: '#6f6a5f', light: '#2f7d3b', shelter: '#7a4a24',
} as const;
const FONT = CHART_FONT;
/** 보통 1.5 CSS px 표본; 큰 화면에서는 약 210k 표본 예산에 맞춘다. */
export const cellSize = (w: number, h: number): number => Math.max(1.5, Math.ceil(Math.sqrt(w * h / 210_000) * 2) / 2);

/** '(범위 밖)' 글자가 캔버스 가장자리에서 잘리지 않도록 위치와 가로 정렬을 정한다. */
export function outsideLabelLayout(x: number, y: number, w: number, h: number): { x: number; y: number; align: CanvasTextAlign } {
  const ly = y > h - 32 ? y - 18 : y + 20;
  if (x < 34) return { x: Math.max(6, x - 8), y: ly, align: 'left' };
  if (x > w - 34) return { x: Math.min(w - 6, x + 8), y: ly, align: 'right' };
  return { x, y: ly, align: 'center' };
}

/**
 * 전체 화면 해도에서 사용할 캔버스 크기. 게임 HUD가 아니라 해도 헤더·탭 아래 높이를 기준으로 한다.
 * 지도 좌표의 가로세로 비율은 fitView에서 유지하므로, 넓은 화면의 여유 공간도 자연스럽게 쓴다.
 */
export function mapCanvasSize(avail: number, viewportHeight: number, tabsBottom: number, controlsSpace = 24): { w: number; h: number } {
  const w = Math.max(0, Math.floor(Math.min(avail, 1920)));
  const usable = Math.max(160, Math.floor(viewportHeight - Math.max(0, tabsBottom) - controlsSpace));
  const h = Math.max(1, Math.min(usable, Math.round(w * 0.9)));
  return { w, h };
}

export type SeaSelection = { kind: 'spot' | 'label' | 'bar' | 'pier' | 'port' | 'hint' | 'pin' | 'depth'; id: string };
export interface SeaRecordState {
  spots?: ReadonlyMap<string, 'low' | 'high' | 'both'>;
  visited?: ReadonlySet<string>;
  bars?: ReadonlySet<string>;
}
export function labelId(l: MapLabel): string { return l.id ?? l.name; }
const MAX_LOCAL_ZOOM = 8;
const TAP_SLOP = 6;
const TAP_MS = 600;
const STEP = 1.8;
const near = (x: number, y: number, a: number, b: number, d: number): boolean => Math.hypot(x - a, y - b) < d;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** 겹치는 핀은 실제 위치를 보관한 채 몸체만 옮긴다. 인출선과 클릭 영역이 같은 계산을 공유한다. */
export function displacedAnchor(ax: number, ay: number, w: number, h: number, reserved: readonly XZ[], pad = 20): XZ {
  const good = (x: number, y: number): boolean =>
    x >= pad && x <= w - pad && y >= pad && y <= h - pad && !reserved.some(([a, b]) => near(x, y, a, b, 34));
  if (good(ax, ay)) return [ax, ay];
  for (const d of [20, 28, 36]) for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1], [-.7, -.7], [.7, -.7], [-.7, .7], [.7, .7]]) {
    const x = ax + dx * d, y = ay + dy * d;
    if (good(x, y)) return [x, y];
  }
  return [clamp(ax, pad, w - pad), clamp(ay, pad, h - pad)];
}

/** 해도와 미니맵의 동일한 닻 기호. 중심점은 선착장 바다 쪽 끝이다. */
export function drawPierAnchor(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, selected = false): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = '#f6eacd'; ctx.fill();
  ctx.strokeStyle = selected ? '#a33d24' : '#245e61';
  ctx.lineWidth = selected ? 2 : 1.2; ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -r * .48, r * .18, 0, Math.PI * 2);
  ctx.moveTo(0, -r * .28); ctx.lineTo(0, r * .57);
  ctx.moveTo(-r * .38, -r * .04); ctx.lineTo(r * .38, -r * .04);
  ctx.moveTo(-r * .59, r * .14); ctx.quadraticCurveTo(-r * .57, r * .61, 0, r * .6);
  ctx.quadraticCurveTo(r * .57, r * .61, r * .59, r * .14);
  ctx.lineWidth = Math.max(1.2, r * .15); ctx.strokeStyle = '#245e61'; ctx.stroke();
  ctx.restore();
}

const sameSelection = (a: SeaSelection | null, b: SeaSelection | null): boolean =>
  a?.kind === b?.kind && a?.id === b?.id;

/** 색 마스크 자체는 확장하거나 흐리지 않고 표본의 높이/마스크에만 판화 무늬를 더한다. */
function styledPixels(cls: Uint8Array, heights: Float64Array, cw: number, ch: number, view: View, interval: number): Uint8ClampedArray {
  const out = paintCells(cls, cw, ch);
  const rippleSand = Int8Array.from({ length: cw }, (_, i) => Math.round(Math.sin(i / 5) * 1.4));
  const rippleDeep = Int8Array.from({ length: cw }, (_, i) => Math.round(Math.sin(i / 8) * 1.2));
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const n = j * cw + i, c = cls[n], o = n * 4;
      const x = Math.floor((i * interval - view.ox) / view.k * 1.3);
      const z = Math.floor((j * interval - view.oz) / view.k * 1.3);
      const noise = (Math.imul(x, 1597334677) ^ Math.imul(z, 3812015801)) >>> 0;
      let tone = noise % 9 - 4;
      if (c === CELL.land && !isShore(cls, cw, ch, i, j)) {
        // 판화풍 음영과 등고선 모티프를 지형 높이에서만 가져온다.
        const height = heights[n];
        const east = i + 1 < cw && cls[n + 1] === CELL.land ? heights[n + 1] : height;
        const south = j + 1 < ch && cls[n + cw] === CELL.land ? heights[n + cw] : height;
        tone += Math.max(-35, Math.min(5, (height - east - (south - height)) * .75 - Math.min(18, height * .14)));
        if (i + 1 < cw && cls[n + 1] === CELL.land && Math.floor(east / 12) !== Math.floor(height / 12)) tone -= 10;
      } else if (c === CELL.shoal && (i + j) % 7 < 1) tone -= 19;
      else if (c === CELL.sand && !isShore(cls, cw, ch, i, j) && (j + rippleSand[i]) % 7 === 0) tone -= 14;
      else if (c === CELL.deep && (j + rippleDeep[i]) % 15 === 0 && i % 11 < 6) tone -= 15;
      else if (c === UNKNOWN_CELL && (i + j) % 9 === 0) tone -= 13;
      out[o] += tone;
      out[o + 1] += tone;
      out[o + 2] += tone;
    }
  }
  return out;
}

export class SeaMapUi {
  private base: HTMLCanvasElement | null = null;
  private raster: HTMLCanvasElement | null = null;
  private mask: HTMLCanvasElement | null = null;
  private relief: HTMLCanvasElement | null = null;
  private baseKey = '';
  private heights: Float64Array | null = null;
  private cls: Uint8Array | null = null;
  private cw = 0;
  private ch = 0;
  private interval = 1.5;
  private sampledLv = NaN;
  private baseView: View = { k: 1, ox: 0, oz: 0 };
  private v: View = { k: 1, ox: 0, oz: 0 };
  private css = { w: 0, h: 0 };
  private lastNow: MapNow | null = null;
  private level = 0;
  private seamark: SeamarkOverlay | null = null;
  private comparePending = false;
  private records: SeaRecordState = {};
  private selection: SeaSelection | null = null;
  private focusPending: XZ | null = null;
  private fitPending = false;
  private hits: HitRegion[] = [];
  private portsDrawn: PortMark[] = [];
  get portMarks(): readonly PortMark[] { return this.portsDrawn.map(m => ({ ...m })); }
  private ptrs = new Map<number, XZ>();
  private tap: { x: number; y: number; t: number; moved: boolean } | null = null;
  private raf: number | null = null;
  private wheelTimer: number | null = null;
  private wheelActive = false;
  private decorativeDirty = true;
  private assetsRequested = false;
  private observer: ResizeObserver | null = null;

  onPlacePin?: (point: XZ | null) => void;
  onCancelPlace?: () => void;
  onPlaceGuess?: (point: XZ | null) => void;
  onCancelGuess?: () => void;
  onSelect?: (selection: SeaSelection | null) => void;
  onCandidates?: (choices: readonly SeaSelection[]) => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly spec: MapSpec,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    // 시험의 최소 캔버스 객체에서도 순수 배치 계산을 사용할 수 있다.
    if (typeof this.canvas.addEventListener === 'function') this.bind();
  }

  get view(): View { return { ...this.v }; }
  get width(): number { return this.css.w; }
  get size(): { w: number; h: number } { return { ...this.css }; }
  get selected(): SeaSelection | null { return this.selection && { ...this.selection }; }
  private get lim() { return limitsOf(fitView(this.spec.bounds, this.css.w, this.css.h), MAX_LOCAL_ZOOM); }
  private get panBounds(): Bounds { return this.spec.terrainBounds ?? this.spec.bounds; }

  toPx(x: number, z: number): XZ { return toPx(this.v, x, z); }

  /** 시험·상태 설명: 그리는 격자와 독립적으로 실제 물높이에서 해당 게임 위치를 분류한다. */
  cellAt(x: number, z: number): Cell | undefined {
    if (!inBounds(this.spec.terrainBounds ?? this.spec.bounds, x, z)) return undefined;
    const h = this.heightAt(x, z);
    return Number.isFinite(h) ? cellOf(h, this.level) : undefined;
  }

  setSeamark(overlay: SeamarkOverlay | null, focusResult = false): void {
    if (!!overlay !== !!this.seamark) {
      this.lastNow = null;
      this.focusPending = null;
      this.hits = [];
      this.portsDrawn = [];
      const cv = this.canvas;
      cv.getContext?.('2d')?.clearRect(0, 0, cv.width, cv.height);
    }
    this.seamark = overlay;
    this.comparePending = !!(focusResult && overlay?.candidate && overlay.confirmed);
    if (this.comparePending) {
      this.focusPending = null;
      this.fitPending = false;
    } else if (focusResult && overlay?.confirmed) this.fitHereView();
    else if (overlay && !overlay.confirmed && !overlay.picking) this.fitAllView();
    this.schedule();
  }

  setAnnotations(hints: readonly MapHint[], pins: readonly MapPin[]): void {
    this.spec.hints = hints;
    this.spec.pins = pins;
    this.hits = this.hits.filter(h => h.kind !== 'pin' && h.kind !== 'hint');
    if (this.selection && !this.find(this.selection.kind, this.selection.id)) {
      this.focusPending = null;
      this.clearSelection();
    }
    this.schedule();
  }

  setDepths(depths: readonly DepthMark[]): void {
    this.spec.depths = depths;
    this.hits = this.hits.filter(h => h.kind !== 'depth');
    if(this.selection?.kind === 'depth' && !this.find('depth',this.selection.id)) {
      this.focusPending=null;this.clearSelection();
    }
    this.schedule();
  }

  setRecordState(state: SeaRecordState = {}): void {
    const a = this.records;
    // MapSheet의 물때 갱신마다 새 Map/Set을 넘겨도 바탕을 불필요하게 다시 만들지 않는다.
    const setSame = (x?: ReadonlySet<string>, y?: ReadonlySet<string>): boolean =>
      (x?.size ?? 0) === (y?.size ?? 0) && (!x || [...x].every((v) => y?.has(v)));
    if (!setSame(a.visited, state.visited)) this.decorativeDirty = true;
    const changed = this.decorativeDirty || !setSame(a.bars, state.bars) ||
      (a.spots?.size ?? 0) !== (state.spots?.size ?? 0) ||
      !!(a.spots && [...a.spots].some(([id, value]) => state.spots?.get(id) !== value));
    this.records = state;
    if (changed) this.schedule();
  }

  private get visible(): boolean {
    const sheet = this.canvas.closest?.('#seaMap');
    return (!sheet || sheet.classList.contains('open')) && !this.canvas.closest?.('[hidden]');
  }

  private applyPendingFocus(): void {
    const { w, h } = this.css;
    if (!this.focusPending || !w || !h || !this.visible) return;
    const k = Math.max(this.v.k, this.lim.min * 1.8);
    this.v = centerOn(this.focusPending[0], this.focusPending[1], k, this.panBounds, w, h, this.lim);
    this.focusPending = null;
  }

  private find(kind: SeaSelection['kind'], id: string): { x: number; z: number } | undefined {
    if (kind === 'pin') return this.spec.pins?.find(p => p.id === id);
    if (kind === 'depth') return this.spec.depths?.find(p => p.id === id);
    if (kind === 'hint') return this.spec.hints?.find(p => p.id === id);
    if (kind === 'port') {
      const p = this.spec.ports?.find(p => p.id === id);
      return p && { x: p.end[0], z: p.end[1] };
    }
    if (kind === 'pier') {
      const p = this.spec.piers.find(p => p.id === id);
      return p && { x: p.x1, z: p.z1 };
    }
    return kind === 'spot' ? this.spec.spots.find((s) => s.id === id) :
      kind === 'bar' ? this.spec.bars.find((b) => b.id === id) : this.spec.labels.find((l) => labelId(l) === id);
  }

  select(kind: SeaSelection['kind'], id: string, focus = false): boolean {
    const target = this.find(kind, id);
    if (!target) return false;
    const next = { kind, id };
    const changed = !sameSelection(this.selection, next);
    this.selection = next;
    if (focus) {
      this.focusPending = [target.x, target.z];
      this.fitPending = false;
      this.applyPendingFocus();
    }
    if (changed) this.onSelect?.(this.selected);
    this.schedule();
    return true;
  }

  clearSelection(): void {
    if (!this.selection) return;
    this.selection = null;
    this.onSelect?.(null);
    this.schedule();
  }

  zoomBy(factor: number): void {
    if (!this.css.w || !Number.isFinite(factor) || factor <= 0) return;
    this.setView(zoomAt(this.v, this.css.w / 2, this.css.h / 2, factor, this.panBounds, this.css.w, this.css.h, this.lim));
  }

  fitAllView(): void {
    this.focusPending = null;
    this.fitPending = true;
    if (this.css.w && this.css.h && this.visible) {
      this.v = fitView(this.spec.bounds, this.css.w, this.css.h);
      this.fitPending = false;
    }
    this.cancelInteractions();
    this.schedule();
  }

  fitHereView(): void {
    const here = this.seamark ? this.seamark.confirmed : this.lastNow;
    if (!here) return;
    this.focusPending = [here.x, here.z];
    this.fitPending = false;
    this.applyPendingFocus();
    this.cancelInteractions();
    this.schedule();
  }

  private setView(v: View): void {
    this.v = v;
    this.schedule();
  }

  private schedule = (): void => {
    if (this.raf !== null || typeof requestAnimationFrame !== 'function') return;
    this.raf = requestAnimationFrame(() => {
      this.raf = null;
      this.render(this.lastNow);
    });
  };

  /** 숨겨진 탭/포커스 상실에서 다음 포인터로 동작이 이어지지 않게 한다. */
  cancelInteractions(): void {
    const ids = [...this.ptrs.keys()];
    this.ptrs.clear();
    this.tap = null;
    this.wheelActive = false;
    for (const id of ids) if (this.canvas.hasPointerCapture?.(id)) this.canvas.releasePointerCapture(id);
    if (this.wheelTimer !== null) window.clearTimeout(this.wheelTimer);
    this.wheelTimer = null;
    this.schedule();
  }

  cancelPointer(): void { this.cancelInteractions(); this.onCancelPlace?.(); this.onCancelGuess?.(); }

  private bind(): void {
    const cv = this.canvas;
    cv.style.touchAction = 'none';
    cv.tabIndex = 0;
    const point = (e: MouseEvent): XZ => {
      const r = cv.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !this.css.w) return;
      const p = point(e);
      this.ptrs.set(e.pointerId, p);
      try { cv.setPointerCapture(e.pointerId); } catch { /* 취소된 포인터 */ }
      if (this.ptrs.size === 1) this.tap = { x: p[0], y: p[1], t: performance.now(), moved: false };
      else this.tap = null;
      cv.focus({ preventScroll: true });
      e.preventDefault();
    });
    cv.addEventListener('pointermove', (e) => {
      const old = this.ptrs.get(e.pointerId);
      if (!old || !this.css.w) return;
      const p = point(e), { w, h } = this.css;
      const before = [...this.ptrs.values()];
      this.ptrs.set(e.pointerId, p);
      const after = [...this.ptrs.values()];
      if (before.length > 1) {
        this.tap = null;
        this.setView(pinchView(this.v, before[0], before[1], after[0], after[1], this.panBounds, w, h, this.lim));
      } else {
        if (this.tap && !this.tap.moved) {
          if (near(p[0], p[1], this.tap.x, this.tap.y, TAP_SLOP)) return;
          this.tap.moved = true;
          this.setView(panBy(this.v, p[0] - this.tap.x, p[1] - this.tap.y, this.panBounds, w, h, this.lim));
        } else this.setView(panBy(this.v, p[0] - old[0], p[1] - old[1], this.panBounds, w, h, this.lim));
      }
      e.preventDefault();
    });
    const end = (e: PointerEvent): void => {
      if (!this.ptrs.has(e.pointerId)) return;
      const p = point(e), tap = this.tap;
      this.ptrs.delete(e.pointerId);
      this.tap = null;
      if (cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId);
      if (e.type === 'pointerup' && !this.ptrs.size && tap && !tap.moved &&
          near(p[0], p[1], tap.x, tap.y, TAP_SLOP) && performance.now() - tap.t < TAP_MS) this.click(p[0], p[1]);
      this.schedule();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', () => this.cancelInteractions());
    cv.addEventListener('lostpointercapture', (e) => { if (this.ptrs.has(e.pointerId)) this.cancelInteractions(); });
    cv.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey || !this.css.w) return;
      e.preventDefault();
      const [x, y] = point(e);
      this.wheelActive = true;
      if (this.wheelTimer !== null) window.clearTimeout(this.wheelTimer);
      this.wheelTimer = window.setTimeout(() => {
        this.wheelTimer = null; this.wheelActive = false; this.schedule();
      }, 90);
      this.setView(zoomAt(this.v, x, y, Math.exp(-e.deltaY * .0016), this.panBounds, this.css.w, this.css.h, this.lim));
    }, { passive: false });
    cv.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !this.css.w) return;
      const { w, h } = this.css;
      const dx = e.key === 'ArrowLeft' ? 40 : e.key === 'ArrowRight' ? -40 : 0;
      const dy = e.key === 'ArrowUp' ? 40 : e.key === 'ArrowDown' ? -40 : 0;
      if (dx || dy) this.setView(panBy(this.v, dx, dy, this.panBounds, w, h, this.lim));
      else if (e.key === '+' || e.key === '=') this.zoomBy(STEP);
      else if (e.key === '-') this.zoomBy(1 / STEP);
      else if (e.key === '0') this.fitAllView();
      else if (e.key === 'Enter' && (this.onPlacePin || this.onPlaceGuess)) this.click(w / 2, h / 2);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    cv.addEventListener('blur', () => this.cancelInteractions());
    if (typeof ResizeObserver === 'function' && cv.parentElement) {
      this.observer = new ResizeObserver(this.schedule);
      this.observer.observe(cv.parentElement);
    }
  }

  private click(x: number, y: number): void {
    if (!(x >= 0 && x < this.css.w && y >= 0 && y < this.css.h)) return;
    const place = this.onPlacePin ?? this.onPlaceGuess;
    if (place) {
      const point = toWorld(this.v, x, y);
      place(this.cellAt(...point) === undefined ? null : point);
      return;
    }
    const choices = chartChoices(this.hits, x, y);
    if (!choices.length) this.clearSelection();
    else if (choices.length > 1 && this.onCandidates) this.onCandidates(choices);
    else this.select(choices[0].kind, choices[0].id);
  }

  /** 실제 래퍼 공간과 CSS px 좌표를 사용한다. 숨은 지도는 캐시만 보존한다. */
  render(now: MapNow | null, lv = now?.lv ?? this.level): void {
    if (this.seamark) now = null;
    this.level = lv;
    this.lastNow = now;
    const cv = this.canvas, root = cv.parentElement;
    const w = Math.floor(root?.clientWidth ?? cv.clientWidth);
    if (!this.visible || w < 40 || (cv.getClientRects && cv.getClientRects().length === 0)) return;
    const tabsBottom = document.querySelector('#seaMap .tabs')?.getBoundingClientRect().bottom ?? 0;
    const h = Math.floor(root?.clientHeight || mapCanvasSize(w, window.innerHeight, tabsBottom).h);
    if (h < 40) return;
    if (!this.assetsRequested) {
      this.assetsRequested = true;
      chartArt.load(() => { this.decorativeDirty = true; this.schedule(); });
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w !== this.css.w || h !== this.css.h || cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      this.v = resizeView(this.v, this.spec.bounds, this.css.w, this.css.h, w, h, MAX_LOCAL_ZOOM, this.panBounds);
      this.css = { w, h };
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      this.baseKey = '';
      this.cancelInteractions();
    }
    if (this.fitPending) { this.v = fitView(this.spec.bounds, w, h); this.fitPending = false; }
    this.applyPendingFocus();
    if (this.comparePending && this.seamark?.confirmed && this.seamark.candidate) {
      this.v = compareView(this.seamark.confirmed, this.seamark.candidate, this.panBounds, w, h, this.lim);
      this.comparePending = false;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const moving = this.ptrs.size > 0 || this.wheelActive;
    const key = `${w}x${h}@${this.v.k},${this.v.ox},${this.v.oz}`;
    if (!this.baseKey || !this.heights || (key !== this.baseKey && !moving)) this.sampleBase(w, h, key);
    const sampled = this.heights;
    if (!sampled) return;
    if (lv !== this.sampledLv || !this.cls) {
      const { cls, changed } = classifyHeights(sampled, lv, this.cls);
      this.cls = cls;
      this.sampledLv = lv;
      if (changed) this.decorativeDirty = true;
    }
    if (this.decorativeDirty || !this.base) this.buildBase(w, h);
    if (!this.base) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#d8cfb9';
    ctx.fillRect(0, 0, w, h);
    const f = this.v.k / this.baseView.k;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(this.base, this.v.ox - this.baseView.ox * f, this.v.oz - this.baseView.oz * f, w * f, h * f);
    this.drawOverlay(ctx, w, h, now);
  }

  private sampleBase(w: number, h: number, key: string): void {
    this.interval = cellSize(w, h);
    this.cw = Math.ceil(w / this.interval);
    this.ch = Math.ceil(h / this.interval);
    this.baseView = { ...this.v };
    this.heights = sampleHeights(this.heightAt, this.baseView, this.cw, this.ch, this.interval, this.spec.terrainBounds ?? this.spec.bounds);
    this.cls = null;
    this.sampledLv = NaN;
    this.baseKey = key;
  }

  private buildBase(w: number, h: number): void {
    if (!this.cls || !this.heights) return;
    const cls = this.cls, heights = this.heights, cw = this.cw, ch = this.ch, interval = this.interval;
    const base = this.base ?? document.createElement('canvas');
    const raster = this.raster ?? document.createElement('canvas');
    const mask = this.mask ?? document.createElement('canvas');
    const relief = this.relief ?? document.createElement('canvas');
    for (const cv of [base, relief]) { if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h; }
    for (const cv of [raster, mask]) { if (cv.width !== cw) cv.width = cw; if (cv.height !== ch) cv.height = ch; }
    const ctx = base.getContext('2d');
    const rctx = raster.getContext('2d');
    const mctx = mask.getContext('2d');
    const lctx = relief.getContext('2d');
    if (!ctx || !rctx || !mctx || !lctx) return;
    lctx.clearRect(0, 0, w, h);
    const image = rctx.createImageData(cw, ch);
    image.data.set(styledPixels(cls, heights, cw, ch, this.baseView, interval));
    rctx.putImageData(image, 0, 0);
    const land = mctx.createImageData(cw, ch);
    for (let i = 0; i < cls.length; i++) if (cls[i] === CELL.land) land.data[i * 4 + 3] = 255;
    mctx.putImageData(land, 0, 0);
    chartArt.paper(ctx, w, h);
    ctx.globalAlpha = .96;
    // 색의 경계만 보간한다. 수심 분류·육지 마스크는 원본 표본 그대로다.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(raster, 0, 0, cw * interval, ch * interval);
    ctx.globalAlpha = 1;
    // 높고 충분히 넓은 곳에 자연 삽화만 제한하여 배치한다.
    const zoom = this.baseView.k / fitView(this.spec.bounds, w, h).k;
    const step = zoom >= 4 ? 49 : zoom >= 2 ? 60 : 76;
    const at = (x: number, y: number): { h: number; c: number } => {
      const i = Math.floor(x / interval), j = Math.floor(y / interval);
      if (i < 0 || j < 0 || i >= cw || j >= ch) return { h: NaN, c: UNKNOWN_CELL };
      const n = j * cw + i;
      return { h: heights[n], c: cls[n] };
    };
    for (let y = step * .65; y < h; y += step) for (let x = step * .5; x < w; x += step) {
      const jitter = (Math.sin(x * 17 + y * 25) * 43758.5453) % 1;
      const px = x + jitter * 14, py = y + jitter * 10;
      const { h: elev, c } = at(px, py);
      if (c !== CELL.land || elev < 8) continue;
      const width = elev > 28 ? (zoom >= 2 ? 50 : 43) : (zoom >= 2 ? 34 : 28);
      if ([[-width * .45, -width * .2], [width * .45, -width * .2], [0, -width * .6]].some(([dx, dy]) => at(px + dx, py + dy).c !== CELL.land)) continue;
      chartArt.relief(lctx, elev > 28 ? 'ridge' : elev > 15 ? 'pine' : 'rocks', px, py, width, true);
    }
    for (const l of this.spec.labels) {
      if (l.kind !== 'island' || !this.records.visited?.has(labelId(l))) continue;
      const [x, y] = toPx(this.baseView, l.x, l.z);
      if (at(x, y).c === CELL.land) chartArt.relief(lctx, 'pine', x, y - 12, 34, false);
    }
    // 지형에 근거한 선착장 주변의 어촌 장식도 육지 마스크 밖에서는 절대 그리지 않는다.
    if (zoom >= 2) for (const p of this.spec.piers) {
      const [x, y] = toPx(this.baseView, p.x0, p.z0);
      if (at(x, y).c === CELL.land) chartArt.relief(lctx, 'village', x, y, 32, true);
    }
    lctx.globalCompositeOperation = 'destination-in';
    lctx.imageSmoothingEnabled = false;
    lctx.drawImage(mask, 0, 0, cw * interval, ch * interval);
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(relief, 0, 0);
    // 방위선은 고지도의 장식이다. 깊은 바다 마스크에서만 보이며 실제 항로와 무관하다.
    for (let i = 0; i < cls.length; i++) land.data[i * 4 + 3] = cls[i] === CELL.deep ? 255 : 0;
    mctx.putImageData(land, 0, 0);
    lctx.clearRect(0, 0, w, h);
    const cx = w * .77, cy = h * .72, r = Math.hypot(w, h);
    lctx.strokeStyle = 'rgba(109,77,40,.17)';
    lctx.lineWidth = .7;
    lctx.beginPath();
    for (let n = 0; n < 12; n++) {
      const a = n * Math.PI / 12, dx = Math.cos(a) * r, dy = Math.sin(a) * r;
      lctx.moveTo(cx - dx, cy - dy); lctx.lineTo(cx + dx, cy + dy);
    }
    lctx.stroke();
    lctx.globalCompositeOperation = 'destination-in';
    lctx.drawImage(mask, 0, 0, cw * interval, ch * interval);
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(relief, 0, 0);
    chartArt.paperTexture(ctx, w, h);
    this.base = base; this.raster = raster; this.mask = mask; this.relief = relief;
    this.decorativeDirty = false;
  }

  /**
   * 방파제는 종이색 바탕선 위에 회갈색 선(폭은 3 게임 m와 4 px 중 큰 쪽), 등대는 머리에 초록 점,
   * 대합실은 가까이 볼 때만 작은 네모. 색만으로 구별하지 않도록 모양(선·점·네모)이 다르고,
   * 자리를 확인하기 전인 시설은 점선과 속이 빈 모양으로 그린다. 눌러 고를 수는 없다.
   */
  private drawHarbor(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const harbor = this.spec.harbor;
    if (!harbor) return;
    const P = (x: number, z: number): XZ => this.toPx(x, z);
    const zoomed = this.v.k > fitView(this.spec.bounds, w, h).k * 2;
    const widthPx = Math.max(4, this.v.k * 3);
    ctx.save();
    ctx.lineJoin = 'round';
    for (const b of harbor.breakwaters) {
      if (b.pts.length < 2) continue;
      const px = b.pts.map(([x, z]) => P(x, z));
      const trace = (): void => {
        ctx.beginPath();
        px.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      };
      ctx.lineCap = 'butt';
      ctx.setLineDash([]);
      ctx.strokeStyle = C.paper; ctx.lineWidth = widthPx + 2.5; trace(); ctx.stroke();
      ctx.strokeStyle = C.breakwater; ctx.lineWidth = widthPx;
      ctx.setLineDash(b.p ? [7, 5] : []);
      trace(); ctx.stroke();
      ctx.setLineDash([]);
      if (b.light) {
        const [hx, hy] = px[px.length - 1];
        ctx.lineCap = 'round'; ctx.lineWidth = 1.6; ctx.strokeStyle = C.light;
        if (zoomed) {
          for (let i = 0; i < 4; i++) {
            const a = (Math.PI / 2) * i + Math.PI / 4;
            ctx.beginPath();
            ctx.moveTo(hx + Math.cos(a) * 5.4, hy + Math.sin(a) * 5.4);
            ctx.lineTo(hx + Math.cos(a) * 8.6, hy + Math.sin(a) * 8.6);
            ctx.stroke();
          }
        }
        ctx.beginPath(); ctx.arc(hx, hy, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = b.p ? C.paper : C.light; ctx.fill();
        ctx.lineWidth = b.p ? 1.6 : 1.2; ctx.strokeStyle = b.p ? C.light : C.paper; ctx.stroke();
      }
    }
    if (zoomed) {
      for (const s of harbor.shelters) {
        const [x, y] = P(s.x, s.z);
        ctx.fillStyle = C.paper; ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
        ctx.setLineDash(s.p ? [2.5, 2] : []);
        ctx.strokeStyle = C.shelter; ctx.lineWidth = 1.6; ctx.strokeRect(x - 3, y - 3, 6, 6);
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, now: MapNow | null): void {
    const P = (x: number, z: number): XZ => this.toPx(x, z);
    const visible = (x: number, y: number): boolean => x >= 1 && x <= w - 1 && y >= 1 && y <= h - 1;
    const selected = (kind: SeaSelection['kind'], id: string): boolean => this.selection?.kind === kind && this.selection.id === id;
    const haloText = (text: string, x: number, y: number, size: number, color: string = C.ink): void => {
      ctx.font = `600 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = C.halo;
      ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
    };
    const ring = (x: number, y: number, r: number, color: string, dash: number[] = []): void => {
      ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    };
    const line = (x: number, y: number, a: number, b: number): void => {
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(a, b); ctx.stroke();
    };
    const anchor = (x: number, y: number): void => {
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
    };
    const sb = scaleBar(this.v.k, Math.min(w * .24, 130));
    const side = w < 620 ? 75 : 90;
    const detail = this.canvas.ownerDocument?.getElementById('mapSelection');
    const scaleTop = w < 620 && !!detail && !detail.hidden;
    const reserves = [{ x: w - side - 5, y: 4, w: side, h: side }, { x: 5, y: scaleTop ? 4 : h - 40, w: Math.max(sb.px + 24, 100), h: 36 }];
    if (detail && !detail.hidden) {
      const r = this.canvas.getBoundingClientRect(), p = detail.getBoundingClientRect();
      if (p.width && p.height && getComputedStyle(detail).visibility !== 'hidden')
        reserves.push({ x: p.left - r.left, y: p.top - r.top, w: p.width, h: p.height });
    }
    const pinReserved: XZ[] = [];
    let player: XZ | null = null, outside = false;
    if (now) {
      const [x, y] = P(now.x, now.z), m = 16;
      outside = x < m || x > w - m || y < m || y > h - m;
      player = [clamp(x, m, w - m), clamp(y, m, h - m)];
      pinReserved.push(player);
      reserves.push({ x: player[0] - 17, y: player[1] - 21, w: 34, h: outside ? 65 : 45 });
    }
    // 걷는 중에는 세워 둔 배(돌아갈 곳)도 그린다. 화면 안에 있을 때만(밖이면 그리지 않는다)
    let anchoredBoat: XZ | null = null;
    if (now?.walking && now.boat) {
      const [bx, by] = P(now.boat.x, now.boat.z);
      if (visible(bx, by)) {
        anchoredBoat = [bx, by];
        pinReserved.push(anchoredBoat);
        reserves.push({ x: bx - 15, y: by - 19, w: 30, h: 40 });
      }
    }
    this.hits = [];
    chartArt.ornaments(ctx, w, h);
    // 모래톱이 물에 잠겨도 실제 기준 위치를 점선으로 표시한다.
    for (const b of this.spec.bars) {
      const [x, y] = P(b.x, b.z);
      if (!visible(x, y)) continue;
      ring(x, y, 13, selected('bar', b.id) ? C.selected : C.ring, [4, 4]);
      if (this.records.bars?.has(b.id)) chartArt.marker(ctx, 'stamp', x + 14, y - 12, 17);
      this.hits.push({ kind: 'bar', id: b.id, x, y, ax: x, ay: y, r: 18 });
      reserves.push({ x: x - 13, y: y - 13, w: 26, h: 26 });
    }
    // 낮은 배율에서는 닻만, 확대하면 잔교 양 끝과 검증된 접안 면을 표시한다.
    const pierZoom = this.v.k / fitView(this.spec.bounds, w, h).k;
    if (pierZoom >= 2) for (const p of this.spec.piers) {
      const [x, y] = P(p.x0, p.z0), [a, b] = P(p.x1, p.z1);
      if (!visible(x,y) && !visible(a,b)) continue;
      ctx.lineCap = 'round'; ctx.strokeStyle = C.halo; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(a, b); ctx.stroke();
      ctx.strokeStyle = selected('pier',p.id) ? C.selected : '#745032'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.lineCap = 'butt';
      for (const side of p.sides) {
        if (!side.enabled) continue;
        const [sx,sy] = P(side.x,side.z);
        if (visible(sx,sy)) ring(sx,sy,2.8,'#245e61');
      }
    }
    this.drawHarbor(ctx, w, h);
    // 지나온 길: 점선. 핀·이름·내 모양보다 아래에, 항구 시설 위에 그린다
    strokeTrack(ctx, now?.track, now ? { x: now.x, z: now.z } : null, P, { color: C.track, width: 2.6, gap: 6 });
    // 선택된 선착장 이름과 닻은 종이에 읽을 수 있게 표시한다. 터치 범위는 항상 22 CSS px.
    for (const p of this.spec.piers) {
      const [ax,ay] = P(p.x1,p.z1);
      if (!visible(ax,ay)) continue;
      const [x,y] = displacedAnchor(ax,ay,w,h,pinReserved,16);
      if (x !== ax || y !== ay) { line(ax,ay,x,y); anchor(ax,ay); }
      const sel = selected('pier',p.id);
      drawPierAnchor(ctx,x,y,sel ? 12 : 9,sel);
      const hit: HitRegion = {kind:'pier',id:p.id,x,y,ax,ay,r:22};
      if (sel) {
        ctx.font = `600 13px ${FONT}`;
        const tw = ctx.measureText(p.name).width + 8;
        const tx = clamp(x,tw/2+3,Math.max(tw/2+3,w-tw/2-3));
        const ty = clamp(y+23,12,h-12);
        haloText(p.name,tx,ty,13,C.selected);
        hit.box = {x:tx-tw/2,y:ty-9,w:tw,h:18};
        reserves.push(hit.box);
      }
      this.hits.push(hit);
      reserves.push({x:x-12,y:y-12,w:24,h:24});
      pinReserved.push([x,y]);
    }
    const labelReqs: LabelReq[] = [];
    const labelInfo: Array<{ req: LabelReq; label: MapLabel; size: number }> = [];
    // 관측 핀 앵커는 그대로, 핀 몸체를 옮겨 플레이어 및 다른 핀과 충돌을 줄인다.
    this.spec.spots.forEach((s, i) => {
      const [ax, ay] = P(s.x, s.z);
      if (!visible(ax, ay)) return;
      const [x, centerY] = displacedAnchor(ax, ay - 15, w, h - 12, pinReserved, 20);
      const y = centerY + 15;
      pinReserved.push([x, centerY]);
      if (x !== ax || y !== ay) { line(ax, ay, x, y); anchor(ax, ay); }
      if (selected('spot', s.id)) ring(x, y - 16, 17, C.selected);
      chartArt.marker(ctx, 'pin', x, y, 30);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = C.ink; ctx.font = `700 12px ${FONT}`;
      ctx.fillText(String(i + 1), x, y - 20);
      const record = this.records.spots?.get(s.id);
      if (record) {
        const symbol = record === 'both' ? '✓' : record === 'low' ? MAP_T.recordLow : MAP_T.recordHigh;
        ctx.fillStyle = C.paper;
        ctx.beginPath(); ctx.arc(x + 11, y - 9, 8, 0, Math.PI * 2); ctx.fill();
        haloText(symbol, x + 11, y - 8.5, 10, C.stamp);
      }
      this.hits.push({ kind: 'spot', id: s.id, x, y: y - 13, ax, ay, r: 22 });
      reserves.push({ x: x - 18, y: y - 35, w: 38, h: 40 });
    });
    // 항구 이동 표식은 기존 관측·선착장·배와 겹치지 않게 배치한다.
    const groups = layoutLocalPortMarks(this.spec.ports ?? [], (x, z) => P(x, z), w, h,
      pinReserved.map(([x, y]) => ({ x, y, r: 16 })));
    this.portsDrawn = groups.flat();
    for (const group of groups) {
      for (const m of group) this.hits.push({ kind: 'port', id: m.id, x: m.x, y: m.y, ax: m.x, ay: m.y, r: PORT_PX.hit });
      reserves.push(portBox(group[0].x, group[0].y));
      drawPortGroup(ctx, group, group.some(m => selected('port', m.id)), C.selected);
    }
    // 조작 버튼과 나침반의 실제 화면 자리도 지명 후보 제외 영역으로 둔다.
    const controls = this.canvas.parentElement?.querySelectorAll<HTMLElement>('button');
    if (controls?.length && this.canvas.getBoundingClientRect) {
      const r = this.canvas.getBoundingClientRect();
      for (const button of controls) {
        const b = button.getBoundingClientRect();
        if (b.width && b.height) reserves.push({ x: b.left - r.left - 2, y: b.top - r.top - 2, w: b.width + 4, h: b.height + 4 });
      }
    }
    for (const l of this.spec.labels) {
      const [x, y] = P(l.x, l.z);
      if (!visible(x, y)) continue;
      const id = labelId(l), sel = selected('label', id);
      const important = sel || l.kind === 'bar' || ['daeijak', 'soijak', 'seungbong', 'mokseom-road'].includes(id);
      const size = important ? (w < 600 ? 15 : 18) : (w < 600 ? 13 : 15);
      const visited = this.records.visited?.has(id);
      const name = visited ? `${l.name} ✓` : l.name;
      ctx.font = `600 ${size}px ${FONT}`;
      const width = Math.min(w - 8, Math.ceil(ctx.measureText(name).width + 6));
      const req: LabelReq = { id, x, y, r: 12, w: width, h: size + 5, centered: l.kind === 'island', wide: true, prio: sel ? 0 : important ? 1 : 2 };
      labelReqs.push(req); labelInfo.push({ req, label: l, size });
      this.hits.push({ kind: 'label', id, x, y, ax: x, ay: y, r: 18 });
      if (sel) ring(x, y, 8, C.selected);
    }
    // 배치 가능한 지명은 인출선으로 앵커에 연결; 공간 부족 시 목록으로 접근 가능.
    for (const pos of placeLabels(labelReqs, w, h, 3, reserves)) {
      const item = labelInfo.find((i) => i.req.id === pos.id);
      if (!item) continue;
      const { req, label, size } = item;
      const x = pos.x + req.w / 2, y = pos.y + req.h / 2;
      if (!near(x, y, req.x, req.y, 4)) {
        // 풀등의 경우 별도 고리와 중복 앵커를 최소화한다.
        line(req.x, req.y, x, y); anchor(req.x, req.y);
      }
      const name = this.records.visited?.has(req.id) ? `${label.name} ✓` : label.name;
      haloText(name, x, y, size, selected('label', req.id) ? C.selected : C.ink);
      const hit = this.hits.find((h) => h.kind === 'label' && h.id === req.id);
      if (hit) { hit.x = x; hit.y = y; hit.box = { x: pos.x, y: pos.y, w: req.w, h: req.h }; }
    }
    if (this.spec.hints?.length || this.spec.pins?.length || this.spec.depths?.length) {
      for (const hit of this.hits) if (hit.kind === 'label' && hit.box) reserves.push(hit.box);
      drawChartAnnotations(ctx, w, h, P, this.spec.hints ?? [], this.spec.pins ?? [], this.hits, reserves, selected, this.spec.depths, this.level);
    }
    // 세워 둔 배: 내 모양보다 조금 작게, 내 모양 아래에
    if (anchoredBoat && now?.boat) {
      const [bx, by] = anchoredBoat;
      chartArt.marker(ctx, 'boat', bx, by, 22, Math.PI - now.boat.h);
    }
    // 최상위 현재 위치와 범위 밖 안내. 물때와 지도 선택과는 무관한 실제 위치다.
    if (player && now) {
      const [x, y] = player;
      ctx.fillStyle = '#f9ebcbdd';
      ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
      chartArt.marker(ctx, now.walking ? 'walker' : 'boat', x, y, 26, now.walking ? 0 : Math.PI - now.h);
      if (outside) {
        const ol = outsideLabelLayout(x, y, w, h);
        ctx.font = `600 12px ${FONT}`; ctx.textAlign = ol.align; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3; ctx.strokeStyle = C.halo;
        const text = inBounds(this.spec.terrainBounds ?? this.spec.bounds, now.x, now.z) ? MAP_T.screenOutside : MAP_T.outside;
        ctx.strokeText(text, ol.x, ol.y); ctx.fillStyle = C.ink; ctx.fillText(text, ol.x, ol.y);
      }
    }
    const bx = 13, by = scaleTop ? 32 : h - 14;
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by); ctx.lineTo(bx + sb.px, by); ctx.lineTo(bx + sb.px, by - 5); ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = `600 12px ${FONT}`;
    ctx.strokeStyle = C.halo; ctx.lineWidth = 3; ctx.strokeText(MAP_T.scale(sb.m), bx, by - 13);
    ctx.fillStyle = C.ink; ctx.fillText(MAP_T.scale(sb.m), bx, by - 13);
    if (this.seamark) drawSeamark(ctx, this.seamark, w, h, P);
  }
}

/** 칸 종류의 대표 색(범례용) */
export const cellCss = (c: Cell): string => `rgb(${RGB[c].join(',')})`;
