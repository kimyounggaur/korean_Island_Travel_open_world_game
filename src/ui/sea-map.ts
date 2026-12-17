/**
 * 해도(바다 지도): 직접 그린 느낌의 단순한 지도. 지형 높이에서 지금 물높이로 '드러난 곳'과 '얕은 곳'을 칠하므로
 * 물때에 따라 풀등과 목섬 바닷길이 나타났다 사라진다. 배(또는 사람) 위치, 관측 지점, 이름, 방위, 축척 막대를 그린다.
 * 좌표는 모두 게임 m다. 실제 위도·경도와 실제 해도 그림은 쓰지 않는다(AGENT_RULES 10). 축척 막대도 '게임 m'다.
 * 계산(범위 맞추기, 칸 분류, 축척 막대)은 순수 함수로 두어 시험하고, 그리기(SeaMapUi)는 화면에서 확인한다.
 */
import { DRAFT } from '../play/boat';
import { MAP_T } from './texts';

export type XZ = [number, number];

export interface Bounds {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface MapLabel {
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

export interface MapSpec {
  bounds: Bounds;
  labels: MapLabel[];
  piers: { x0: number; z0: number; x1: number; z1: number }[];
  spots: MapSpot[];
  bars: MapBar[];
}

export interface MapNow {
  x: number;
  z: number;
  /** 배 방향(라디안, 앞이 (sin h, cos h)) */
  h: number;
  /** 물 높이(m) */
  lv: number;
  walking: boolean;
}

/** 점들이 모두 들어오는 범위(둘레에 pad 비율만큼 여유). 점이 없으면 기본 범위 */
export function mapBounds(points: readonly XZ[], pad = 0.14): Bounds {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const [x, z] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  if (!Number.isFinite(x0)) return { x0: -500, x1: 500, z0: -500, z1: 500 };
  const w = Math.max(x1 - x0, 100);
  const h = Math.max(z1 - z0, 100);
  return { x0: x0 - w * pad, x1: x1 + w * pad, z0: z0 - h * pad, z1: z1 + h * pad };
}

/** 범위의 가로세로 비(높이/너비)를 min~max 안으로 */
export function mapAspect(b: Bounds, min = 0.5, max = 1): number {
  const r = (b.z1 - b.z0) / Math.max(1, b.x1 - b.x0);
  return Math.min(max, Math.max(min, r));
}

/** 범위가 w×h 화면에 가운데로 꼭 맞게: 화면 좌표 = (ox + x·k, oz + z·k) */
export function fitView(b: Bounds, w: number, h: number): { k: number; ox: number; oz: number } {
  const k = Math.min(w / (b.x1 - b.x0), h / (b.z1 - b.z0));
  const ox = (w - (b.x1 - b.x0) * k) / 2 - b.x0 * k;
  const oz = (h - (b.z1 - b.z0) * k) / 2 - b.z0 * k;
  return { k, ox, oz };
}

/** 축척 막대: 화면에서 targetPx쯤 되는 '깔끔한' 게임 m(100·200·250·500·1000…)와 그 길이(px) */
export function scaleBar(k: number, targetPx: number): { m: number; px: number } {
  const want = targetPx / k;
  const pow = 10 ** Math.floor(Math.log10(want));
  let m = pow;
  for (const f of [1, 2, 2.5, 5, 10]) {
    m = pow * f;
    if (m >= want * 0.8) break;
  }
  return { m, px: m * k };
}

/** 칸의 종류: 깊은 물, 얕은 물, 배가 걸리는 얕은 곳, 드러난 모래, 늘 마른 땅 */
export const CELL = { deep: 0, mid: 1, shoal: 2, sand: 3, land: 4 } as const;
export type Cell = (typeof CELL)[keyof typeof CELL];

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
export function classify(
  heightAt: (x: number, z: number) => number,
  lv: number,
  view: { k: number; ox: number; oz: number },
  cw: number,
  ch: number,
  cellPx: number,
): Uint8Array {
  const out = new Uint8Array(cw * ch);
  for (let j = 0; j < ch; j++) {
    const z = ((j + 0.5) * cellPx - view.oz) / view.k;
    for (let i = 0; i < cw; i++) {
      const x = ((i + 0.5) * cellPx - view.ox) / view.k;
      out[j * cw + i] = cellOf(heightAt(x, z), lv);
    }
  }
  return out;
}

/** 마른 칸이 물 칸과 맞닿은 곳(해안선)인가 */
export function isShore(cls: Uint8Array, cw: number, ch: number, i: number, j: number): boolean {
  if (!isDry(cls[j * cw + i])) return false;
  const wet = (a: number, b: number) => a >= 0 && b >= 0 && a < cw && b < ch && !isDry(cls[b * cw + a]);
  return wet(i - 1, j) || wet(i + 1, j) || wet(i, j - 1) || wet(i, j + 1);
}

const RGB = {
  [CELL.deep]: [244, 234, 208],
  [CELL.mid]: [201, 226, 221],
  [CELL.shoal]: [124, 188, 196],
  [CELL.sand]: [238, 216, 152],
  [CELL.land]: [206, 178, 120],
} as const;
const INK = [74, 52, 16] as const;

/** 종류 배열을 색칠한 RGBA 픽셀로(해안선은 잉크색) */
export function paintCells(cls: Uint8Array, cw: number, ch: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(cw * ch * 4);
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const c = cls[j * cw + i] as Cell;
      const rgb = isShore(cls, cw, ch, i, j) ? INK : RGB[c];
      const o = (j * cw + i) * 4;
      px[o] = rgb[0];
      px[o + 1] = rgb[1];
      px[o + 2] = rgb[2];
      px[o + 3] = 255;
    }
  }
  return px;
}

/** 해도의 색(작은 해도와 같은 색을 쓰도록 내보냄) */
export const C = {
  ink: '#3b2a0b',
  halo: 'rgba(244,234,208,.92)',
  boat: '#ff6a3d',
  spot: '#b8860b',
  ring: 'rgba(47,122,140,.9)',
  hatch: 'rgba(60,110,125,.20)',
  edge: '#6b4a1f',
} as const;

export const FONT = '"Do Hyeon","IBM Plex Sans KR",sans-serif';
/** 칸 한 개의 화면 크기(CSS px). 칸을 크게 잡아 부드럽게 늘리면 손으로 그린 듯한 둥근 해안선이 된다 */
const CELL_PX = 2;

/** '(범위 밖)' 글자가 캔버스 가장자리에서 잘리지 않도록 위치와 가로 정렬을 정한다. */
export function outsideLabelLayout(x: number, y: number, w: number, h: number): { x: number; y: number; align: CanvasTextAlign } {
  const ly = y > h - 32 ? y - 18 : y + 20;
  if (x < 34) return { x: Math.max(6, x - 8), y: ly, align: 'left' };
  if (x > w - 34) return { x: Math.min(w - 6, x + 8), y: ly, align: 'right' };
  return { x, y: ly, align: 'center' };
}

/** 캔버스에 해도를 그린다. 물높이가 0.05 m 이상 바뀔 때만 바탕(지형 색칠)을 다시 만든다. */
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

export class SeaMapUi {
  private base: HTMLCanvasElement | null = null;
  private baseKey = '';
  private cls: Uint8Array | null = null;
  private cw = 0;
  private ch = 0;
  private view = { k: 1, ox: 0, oz: 0 };
  private css = { w: 0, h: 0 };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly spec: MapSpec,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  /** 게임 좌표 → 캔버스 안의 CSS 픽셀 */
  toPx(x: number, z: number): XZ {
    return [this.view.ox + x * this.view.k, this.view.oz + z * this.view.k];
  }

  /** 지금 캔버스의 CSS 크기(그릴 수 없으면 0) */
  get width(): number {
    return this.css.w;
  }

  /** 시트가 열려 있어 크기가 있을 때 그린다. 크기가 0이면 아무것도 하지 않는다. */
  render(now: MapNow | null): void {
    const cv = this.canvas;
    // 전체 화면 안쪽 여백과 탭 아래 공간을 제외한 크기로 그린다.
    const avail = Math.floor(cv.parentElement?.clientWidth ?? cv.clientWidth);
    if (avail < 40) return;
    const tabsBottom = document.querySelector('#seaMap .tabs')?.getBoundingClientRect().bottom ?? 0;
    const { w, h } = mapCanvasSize(avail, window.innerHeight, tabsBottom);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w !== this.css.w || h !== this.css.h || cv.width !== Math.round(w * dpr)) {
      this.css = { w, h };
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      this.baseKey = '';
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    this.view = fitView(this.spec.bounds, w, h);
    const lv = now?.lv ?? 0;
    const key = `${w}x${h}@${Math.round(lv / 0.05)}`;
    if (key !== this.baseKey || !this.base || !this.cls) this.buildBase(w, h, lv, key);
    if (!this.base) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.base, 0, 0, w, h);
    this.drawOverlay(ctx, w, h, now);
  }

  private buildBase(w: number, h: number, lv: number, key: string): void {
    const cw = Math.ceil(w / CELL_PX);
    const ch = Math.ceil(h / CELL_PX);
    const cls = classify(this.heightAt, lv, this.view, cw, ch, CELL_PX);
    const base = this.base ?? document.createElement('canvas');
    base.width = cw;
    base.height = ch;
    const bctx = base.getContext('2d');
    if (!bctx) return;
    const img = bctx.createImageData(cw, ch);
    img.data.set(paintCells(cls, cw, ch));
    bctx.putImageData(img, 0, 0);
    this.base = base;
    this.cls = cls;
    this.cw = cw;
    this.ch = ch;
    this.baseKey = key;
  }

  private clsAtPx(x: number, y: number): number {
    if (!this.cls) return CELL.deep;
    const i = Math.min(this.cw - 1, Math.max(0, Math.floor(x / CELL_PX)));
    const j = Math.min(this.ch - 1, Math.max(0, Math.floor(y / CELL_PX)));
    return this.cls[j * this.cw + i];
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, now: MapNow | null): void {
    const P = (x: number, z: number): XZ => this.toPx(x, z);

    // 깊은 바다의 물결 줄(판화 느낌)
    ctx.strokeStyle = C.hatch;
    ctx.lineWidth = 1;
    for (let y = 12, r = 0; y < h - 6; y += 14, r++) {
      ctx.beginPath();
      let pen = false;
      for (let x = 6; x < w - 6; x += 6) {
        const yy = y + Math.sin(x / 13 + r) * 1.5;
        if (this.clsAtPx(x, yy) === CELL.deep) {
          if (!pen) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
          pen = true;
        } else pen = false;
      }
      ctx.stroke();
    }

    // 테두리
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 2;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

    // 모래톱 자리: 점선 고리(드러나 있어도 자리를 알 수 있게)
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = C.ring;
    ctx.lineWidth = 1.6;
    for (const b of this.spec.bars) {
      const [x, y] = P(b.x, b.z);
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 선착장
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const p of this.spec.piers) {
      const [a, b] = P(p.x0, p.z0);
      const [c, d] = P(p.x1, p.z1);
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

    // 관측 지점: 번호가 든 마름모(첫 그리기와 리사이즈 뒤에도 가운데 정렬이 맞도록 먼저 정한다)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    this.spec.spots.forEach((s, i) => {
      const [x, y] = P(s.x, s.z);
      ctx.beginPath();
      ctx.moveTo(x, y - 10);
      ctx.lineTo(x + 10, y);
      ctx.lineTo(x, y + 10);
      ctx.lineTo(x - 10, y);
      ctx.closePath();
      ctx.fillStyle = C.spot;
      ctx.fill();
      ctx.strokeStyle = '#fff8ea';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff8ea';
      ctx.font = `12px ${FONT}`;
      ctx.fillText(String(i + 1), x, y + 0.5);
    });

    // 이름: 종이색 테두리를 둘러 읽기 쉽게
    for (const l of this.spec.labels) {
      const [x, y] = P(l.x, l.z);
      const fontSize = l.kind === 'bar' ? 13 : 16;
      ctx.font = `${fontSize}px ${FONT}`;
      // 캔버스가 좁아도 가장자리의 섬 이름이 잘리지 않도록 글자 폭과 높이를 반영한다.
      const maxWidth = Math.max(1, w - 12);
      const halfText = Math.min(maxWidth, ctx.measureText(l.name).width) / 2;
      const labelX = Math.min(w - 6 - halfText, Math.max(6 + halfText, x));
      const labelY = Math.min(h - fontSize / 2 - 4, Math.max(fontSize / 2 + 4, y));
      ctx.lineWidth = 4;
      ctx.strokeStyle = C.halo;
      ctx.strokeText(l.name, labelX, labelY, maxWidth);
      ctx.fillStyle = C.ink;
      ctx.fillText(l.name, labelX, labelY, maxWidth);
    }

    // 지금 자리(배 또는 걷는 사람): 가장자리 밖이면 가장자리에 붙인다
    if (now) {
      let [x, y] = P(now.x, now.z);
      const m = 14;
      const outside = x < m || x > w - m || y < m || y > h - m;
      x = Math.min(w - m, Math.max(m, x));
      y = Math.min(h - m, Math.max(m, y));
      ctx.save();
      ctx.translate(x, y);
      if (now.walking) {
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fillStyle = C.boat;
        ctx.fill();
        ctx.strokeStyle = '#fff8ea';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        // 위쪽(북)을 향한 쐐기를 진행 방향 (sin h, cos h)로 돌린다: 캔버스 회전은 시계 방향이므로 π − h
        ctx.rotate(Math.PI - now.h);
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(7, 8);
        ctx.lineTo(0, 4);
        ctx.lineTo(-7, 8);
        ctx.closePath();
        ctx.fillStyle = C.boat;
        ctx.fill();
        ctx.strokeStyle = '#fff8ea';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
      if (outside) {
        const ol = outsideLabelLayout(x, y, w, h);
        ctx.font = `12px ${FONT}`;
        ctx.textAlign = ol.align;
        ctx.lineWidth = 3;
        ctx.strokeStyle = C.halo;
        ctx.strokeText(MAP_T.outside, ol.x, ol.y);
        ctx.fillStyle = C.ink;
        ctx.fillText(MAP_T.outside, ol.x, ol.y);
        ctx.textAlign = 'center';
      }
    }

    // 방위표(북)
    const cx = w - 26;
    const cy = 30;
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 15);
    ctx.lineTo(cx + 6, cy + 5);
    ctx.lineTo(cx, cy + 1);
    ctx.lineTo(cx - 6, cy + 5);
    ctx.closePath();
    ctx.fill();
    ctx.font = `14px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = C.halo;
    ctx.strokeText(MAP_T.north, cx, cy + 18);
    ctx.fillText(MAP_T.north, cx, cy + 18);

    // 축척 막대(게임 m)
    const sb = scaleBar(this.view.k, Math.min(w * 0.28, 140));
    const bx = 14;
    const by = h - 16;
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by - 5);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + sb.px, by);
    ctx.lineTo(bx + sb.px, by - 5);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = `13px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = C.halo;
    ctx.strokeText(MAP_T.scale(sb.m), bx, by - 13);
    ctx.fillStyle = C.ink;
    ctx.fillText(MAP_T.scale(sb.m), bx, by - 13);
    ctx.textAlign = 'center';
  }
}

/** 칸 종류의 대표 색(범례용) */
export const cellCss = (c: Cell): string => `rgb(${RGB[c].join(',')})`;
