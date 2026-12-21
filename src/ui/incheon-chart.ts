/**
 * 해도의 '인천 전체' 보기(설계 05의 B-2): 섬 197곳을 점으로 그리고, 누르면 이름·등급·확인 여부를 보여 주며, 아래에 197곳 목록을 둔다.
 * 계산은 src/ui/incheon-view.ts(순수 함수, 시험함)가 하고, 이 파일은 캔버스 그리기와 마우스·손가락 처리, 글을 채우는 일을 한다.
 * 2D 그림이라 3D 그리기 횟수와는 상관없다. 좌표는 모두 게임 m이고 실제 위도·경도는 없다(AGENT_RULES 10).
 * 점은 공식 대표점이 있는 165곳과 지형 자료로 정한 제안 자리(점선 고리)뿐이다. 나머지 섬은 목록에만 있다.
 * 구상 08의 M-3: 내 표시는 어떤 배율에서도 같은 크기이고(배율이 낮으면 '내 위치' 글자도 함께), 지금 바다 네모를 크게 보면
 * 안에 '이 바다' 해도와 같은 색의 지형과 지나온 길(점선)을 깔며(src/ui/incheon-terrain.ts), '내 위치'로 내 자리를 가운데에 둔다.
 */
import { CARD_IDS, FACTS, GRADE, type Grade, type CardId } from '../data/island-facts';
import { trackSignature, type TrackView } from '../play/track';
import { chartFrame } from '../play/seamark';
import { esc } from './html';
import {
  DRAFT_CSS,
  GRADE_CSS,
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
  toPx,
  zoomAt,
  type ChartItem,
  type Hit,
  type LabelReq,
  type Limits,
  type View,
} from './incheon-view';
import { fitView, toWorld, scaleBar, type LabelBox, type Bounds, type XZ } from './chart-view';
import { chartArt, CHART_COLORS, CHART_FONT } from './chart-art';
import { TerrainLayer, areaRect, hereZoom, levelChanged, recenterOnOpen } from './incheon-terrain';
import { MINI_C } from './sea-map';
import { CARD_T, INC_T, MAP_T, NEIGHBOR_MAP_T, SEAMARK_MAP_T } from './texts';
import type { NeighborItem } from '../data/neighbors';
import { NeighborMap } from './neighbor-map';
import { combinedHits, fitNeighborGroup, NEIGHBOR_GROUP, revealNeighbor } from './neighbor-view';
import { strokeTrack } from './track-draw';
import type { PortSpec } from '../play/port-travel';
import { drawPort, layoutGlobalPortMarks, portAt, portBox, type PortMark, type PortObstacle } from './port-marks';

export interface IncheonEls {
  /** 캔버스를 감싼 상자(너비를 여기서 읽는다) */
  wrap: HTMLElement;
  canvas: HTMLCanvasElement;
  info: HTMLElement;
  summary: HTMLElement;
  legend: HTMLElement;
  note: HTMLElement;
  listTitle: HTMLElement;
  listNote: HTMLElement;
  list: HTMLElement;
  zoomIn: HTMLElement;
  zoomOut: HTMLElement;
  fitAll: HTMLElement;
  fitHere: HTMLElement;
  fitPlayer?: HTMLElement;
  localMap?: HTMLElement;
}

/** 지금 자리(배 또는 걷는 사람). 좌표는 이 바다(권역)의 게임 m다. 인천 전체 지도의 좌표가 아니라서, 그릴 때 이 바다가 놓인 자리를 더한다 */
export interface IncheonNow {
  hiddenPlayer?: boolean;
  x: number;
  z: number;
  h?: number;
  walking?: boolean;
  /** 지금 물 높이(m). 있으면 지형의 색이 이 높이를 따른다 */
  lv?: number;
  /** 지나온 길(구상 08, M-2). 지형이 보이는 배율에서만 점선으로 그린다 */
  track?: TrackView | null;
}

const C = {
  area: '#ad522c',
  areaFill: 'rgba(204,107,60,.18)',
  teal: '#176b69',
  white: '#fff8ea',
  dotEdge: 'rgba(75,53,27,.92)',
} as const;

/** 점을 누른 것으로 보는 거리(CSS px). 손가락 끝을 생각해 넉넉히 잡는다 */
const HIT_R = 18;
/** 이 거리(px) 이상 움직이면 누르기가 아니라 끌기다 */
const TAP_SLOP = 6;
/** 이 시간(ms) 안에 뗀 것만 누르기다 */
const TAP_MS = 600;
/** 한 번 누른 확대·축소 단추의 배율 */
const STEP = 1.8;
/** 목록에서 섬을 고르면 캔버스 너비가 이만큼의 게임 m가 되게 보여 준다 */
const FOCUS_SPAN = 4500;
/** 전체 보기의 이 배수 이상으로 확대하면 모든 섬의 이름을 보여 준다(그 아래에서는 중요한 섬만) */
const LABEL_ZOOM = 5;
/** 내 표시의 크기(CSS px). 어떤 배율에서도 같다(구상 08, M-3) */
const MARKER_PX = 24;
/** 내 표시 둘레에 비워 두는 여유(CSS px): 이름표가 겹치지 않게 하고, 가장자리에서 표시가 잘리지 않게 한다 */
const MARKER_PAD = 4;
/** 내 표시 옆 '내 위치' 글자(지형이 안 보일 만큼 멀리 볼 때만): 글자 크기와 표시와의 사이(CSS px) */
const ME_FONT_PX = 12;
const ME_GAP = 3;
/** 지나온 길 점선: '이 바다' 해도와 같은 빛깔·굵기·간격 */
const TRACK_STYLE = { color: MINI_C.track, width: 2.6, gap: 6 } as const;

export class IncheonChart {
  private readonly items: ChartItem[];
  private readonly neighbor: NeighborMap;
  private pendingNeighbor: string | null = null;
  private neighborReturn: {
    v: View; center: XZ; zoom: number; w: number; h: number;
    sel: string | null; nearCount: number; nearIds: string[]; focus: HTMLElement | null;
    drawer: HTMLDetailsElement | null; scroll: number; panelScroll: number; spread: boolean;
  } | null = null;
  private readonly withPoint: ChartItem[];
  private readonly byId = new Map<string, ChartItem>();
  private readonly cardIds = new Map<string, CardId>();
  /** 이 바다 한가운데가 '인천 전체' 지도에 놓인 자리. 놓을 수 없는 바다(연습 바다)면 null */
  private readonly origin: XZ | null;
  private readonly aligned: boolean;
  private readonly terrain: TerrainLayer | null;
  private visited = new Set<string>();
  private nearIds: string[] = [];
  private readonly bounds: Bounds;
  private readonly half: number;
  private readonly buttons = new Map<string, HTMLElement>();
  private ports: readonly PortSpec[] = [];
  private visiblePorts: PortMark[] = [];

  private css = { w: 0, h: 0 };
  private base: View = { k: 1, ox: 0, oz: 0 };
  private lim: Limits = { min: 1, max: 1 };
  private v: View = { k: 1, ox: 0, oz: 0 };
  private ready = false;
  private sel: string | null = null;
  private nearCount = 0;
  private now: IncheonNow | null = null;
  private hiddenPlayer = false;
  private paintedNow: IncheonNow | null = null;
  private artRequested = false;
  private dirty = true;
  /** 지난번 그림에서 지형을 칠했나 / 끄는 중이라 성기게 칠했나 / 그때의 물 높이와 길 */
  private terrainShown = false;
  private coarseDrawn = false;
  private paintedLv: number | null = null;
  private paintedTrack = '';
  private lastLv: number | null = null;
  /** 해도를 열 때(reopen) 맡겨 두는 일: 다음에 그릴 때 내 자리를 가운데로 맞출지 본다 */
  private pendingRecenter = false;
  private readonly redrawArt = (): void => { this.dirty = true; this.draw(); };

  private readonly ptrs = new Map<number, XZ>();
  private readonly winEnds = new Map<number, () => void>();
  private tap: { x: number; y: number; t: number; moved: boolean } | null = null;

  constructor(
    private readonly els: IncheonEls,
    items: ChartItem[],
    private readonly opts: {
      areaHalf: number;
      asOf: string | null;
      /** 이 바다 한가운데가 인천 전체 지도에 놓인 자리(권역 설명의 chart). null이면 놓을 수 없는 바다. 안 주면 원점 */
      origin?: XZ | null;
      /** 지형 높이를 읽는 함수(이 바다 좌표). 주면 지금 바다 네모를 크게 볼 때 안에 지형을 칠한다 */
      terrain?: { heightAt: (x: number, z: number) => number };
      neighbors?: readonly NeighborItem[];
      onNeighborActive?: (active: boolean) => void;
      onNeighborBack?: () => void;
      onNeighborExit?: () => void;
      canOpenNeighbor?: () => boolean;
      onCard?: (id: CardId) => void;
      onLocalMap?: () => void;
      onPortPick?: (id: string) => void;
      onSelect?: (id: string | null) => void;
      /** Separate observation-sea movement from island landing permissions. */
      travelLabel?: (id: string) => string | null;
      onTravel?: (id: string) => void;
    },
  ) {
    this.items = items;
    this.withPoint = items.filter((i) => i.at);
    for (const it of items) this.byId.set(it.id, it);
    this.half = opts.areaHalf;
    this.origin = opts.origin === undefined ? [0, 0] : opts.origin;
    this.aligned = this.origin !== null;
    this.terrain = this.origin && opts.terrain ? new TerrainLayer(opts.terrain.heightAt, opts.areaHalf) : null;
    for (const c of CARD_IDS) {
      const id = FACTS[c].registryId;
      if (id) this.cardIds.set(id, c);
    }
    this.updateControls();
    this.fillStatic();
    this.neighbor = new NeighborMap(els, opts.neighbors ?? [], id => this.selectNeighbor(id), () => this.backNeighbor(), this.redrawArt);
    this.bounds = chartBounds(items, this.half, this.origin, this.neighbor.points.map(p => p.at));
    this.bind();
    this.showInfo();
  }

  /* ----- 시험·바깥에서 쓰는 것 ----- */

  get selected(): string | null {
    return this.sel;
  }

  get view(): View {
    return this.v;
  }

  /** 현재 권역의 항구 목록. 원점이 없는 권역은 전체 지도에 표시하지 않는다. */
  setPorts(ports: readonly PortSpec[] | undefined): void {
    this.ports = ports ?? [];
    this.visiblePorts = [];
    this.dirty = true;
  }

  /** 실제 마지막으로 그린 표와 동일한 누름 영역이다. */
  get portMarks(): readonly PortMark[] {
    return this.visiblePorts;
  }

  /** 지금 캔버스의 CSS 크기(그릴 수 없었으면 0) */
  get size(): { w: number; h: number } {
    return this.css;
  }

  /** 지금 칠한 지형 칸의 크기(CSS px). 지형을 칠하지 않았으면 0(시험용) */
  get terrainCell(): number {
    return this.terrainShown ? (this.terrain?.cellPx ?? 0) : 0;
  }

  /** 섬의 해도 자리(게임 m). 점이 없으면 null */
  at(id: string): XZ | null {
    return this.byId.get(id)?.at ?? this.neighbor.points.find(p => p.id === id)?.at ?? null;
  }

  /** 인천 전체 지도의 게임 좌표 → 캔버스 안의 CSS 픽셀(시험용). 대이작도 권역은 이 바다 좌표와 같다 */
  toPx(x: number, z: number): XZ {
    return toPx(this.v, x, z);
  }

  /* ----- 시트가 열려 있고 이 보기가 보일 때 불러 그린다 ----- */

  /** 설정·승하선 시 안 보이는 탭도 함께 지워 둔다. 다시 열 때의 위치는 다음 refresh에서 받는다. */
  setPlayerHidden(hidden: boolean): void {
    if (this.hiddenPlayer === hidden || !this.aligned) return;
    this.hiddenPlayer = hidden;
    this.pendingRecenter = false;
    this.now = this.paintedNow = null;
    this.paintedTrack = '';
    this.visiblePorts = [];
    this.dirty = true;
    const cv = this.els.canvas;
    cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
    this.updateControls();
    this.updateNote();
    if (!this.sel) this.showInfo();
  }

  refresh(now: IncheonNow | null): void {
    if (!this.aligned) now = null;
    if (now) this.setPlayerHidden(!!now.hiddenPlayer);
    const { player, level } = chartFrame(now, this.hiddenPlayer);
    now = player;
    const old = this.paintedNow;
    let changed = old === null || now === null
      ? old !== now
      : Math.hypot(now.x - old.x, now.z - old.z) > 2 || now.walking !== old.walking || Math.abs((now.h ?? 0) - (old.h ?? 0)) > .025;
    if (level !== undefined && Number.isFinite(level)) this.lastLv = level;
    // 지형을 깔고 있는 동안에는 물 높이나 지나온 길이 달라져도 다시 그린다(그 밖에는 달라질 것이 없다)
    if (this.terrainShown) {
      if (level !== undefined && levelChanged(this.paintedLv, level)) changed = true;
      if (trackSignature(now?.track) !== this.paintedTrack) changed = true;
    }
    const hasNowChanged = Boolean(this.now) !== Boolean(now);
    this.now = now;
    if (hasNowChanged) this.updateControls();
    if (this.pendingNeighbor && this.fit()) {
      const id = this.pendingNeighbor;
      this.pendingNeighbor = null;
      this.selectNeighbor(id);
    }
    if (this.pendingRecenter) this.applyReopen();
    if (changed) this.dirty = true;
    this.draw();
  }

  /**
   * 해도를 열 때 부른다. 다음에 그릴 때(이 보기가 보이는 때), 확대해 둔 상태이고 내 자리를 알면 내 자리를 가운데로 맞춘다.
   * 배율은 그대로 두고, 전체 보기에 가까우면 아무것도 하지 않는다(그때는 내 표시가 보인다).
   */
  reopen(): void {
    this.pendingRecenter = !this.hiddenPlayer && !this.neighborActive && !this.pendingNeighbor;
  }

  private applyReopen(): void {
    this.pendingRecenter = false;
    const here = this.hereXZ();
    if (!this.ready || !here || !recenterOnOpen(this.v, this.base)) return;
    this.v = centerOn(here[0], here[1], this.v.k, this.bounds, this.css.w, this.css.h, this.lim);
    this.dirty = true;
  }

  /** 지금 자리의 인천 전체 지도 좌표(이 바다 좌표에 이 바다가 놓인 자리를 더한다). 알 수 없으면 null */
  private hereXZ(): XZ | null {
    return this.now && this.origin ? [this.now.x + this.origin[0], this.now.z + this.origin[1]] : null;
  }

  get neighborActive(): boolean { return !!this.neighborReturn; }

  /** S1~S4 최초 진입 한 번만 복귀 위치를 기억한다. */
  selectNeighbor(id: string): boolean {
    const n = this.neighbor;
    const item = n.items.find(it => it.id === id);
    if (!n.items.length || (!item && id !== NEIGHBOR_GROUP) || this.opts.canOpenNeighbor?.() === false) return false;
    this.pendingRecenter = false;
    this.pendingNeighbor = null;
    if (!this.fit()) {
      this.pendingNeighbor = id;
      return true;
    }
    this.cancelPointer();
    n.dismiss(true);
    const drawer = this.els.wrap.closest('#mapAllPane')?.querySelector<HTMLDetailsElement>('.chart-drawer[open]') ?? null;
    const first = !this.neighborReturn;
    if (first) {
      const { w, h } = this.css;
      this.neighborReturn = {
        v: this.v, center: toWorld(this.v, w / 2, h / 2), zoom: this.v.k / this.base.k, w, h,
        sel: this.sel, nearCount: this.nearCount, nearIds: this.nearIds, focus: document.activeElement as HTMLElement | null,
        drawer, scroll: drawer?.querySelector('.chart-drawer-content')?.scrollTop ?? 0, panelScroll: n.panel.scrollTop, spread: n.spread,
      };
      this.sel = null;
      this.markList();
      this.opts.onNeighborActive?.(true);
    }
    if (drawer) drawer.open = false;
    const same = item && item.id === n.card.id;
    n.show(item);
    n.panel.classList.toggle('neighbor-narrow', this.css.w - n.panel.offsetWidth < 280);
    if (n.points.length && !same && (!item || item.at)) {
      const frame = { ...this.css, bounds: this.bounds, view: this.v, limits: this.lim, reserved: this.blockedAreas() };
      if (first || !item) {
        this.v = fitNeighborGroup(n.points, frame) ?? this.v;
        n.spread = true;
      } else if (item.at) this.v = revealNeighbor(item.at, frame);
    }
    this.redrawArt();
    return true;
  }

  /** Esc·빈 바다·카드 ×는 후보 → 자료 → 카드 → 묶음 중 한 층만 닫는다. */
  backNeighbor(): boolean {
    if (this.neighbor.dismiss(true)) {
      this.redrawArt();
      return true;
    }
    if (this.pendingNeighbor) {
      this.pendingNeighbor = null;
      return true;
    }
    if (!this.neighborReturn) return false;
    if (this.neighbor.card.back()) return true;
    if (this.neighbor.card.id) {
      this.neighbor.show();
      this.redrawArt();
    } else {
      this.exitNeighbor(true);
      this.opts.onNeighborBack?.();
    }
    return true;
  }

  /** 명시적 이동은 옛 시야로 되돌리지 않는다. */
  exitNeighbor(restore = false): void {
    this.pendingNeighbor = null;
    const n = this.neighbor;
    const dismissed = n.dismiss(false);
    const saved = this.neighborReturn;
    if (!saved) {
      if (dismissed) this.redrawArt();
      return;
    }
    this.cancelPointer();
    this.pendingRecenter = false;
    this.neighborReturn = null;
    n.card.hide();
    n.panel.classList.remove('neighbor-active', 'neighbor-narrow');
    if (restore) {
      this.fit();
      const { w, h } = this.css;
      this.v = w === saved.w && h === saved.h ? saved.v : centerOn(...saved.center, saved.zoom * this.base.k, this.bounds, w, h, this.lim);
      this.sel = saved.sel && this.byId.has(saved.sel) ? saved.sel : null;
      this.nearIds = saved.nearIds.filter(id => this.byId.has(id));
      this.nearCount = saved.nearCount;
      n.spread = saved.spread;
    }
    this.showInfo();
    this.markList();
    this.redrawArt();
    if (restore) {
      n.panel.scrollTop = saved.panelScroll;
      if (saved.drawer?.isConnected) {
        saved.drawer.open = true;
        const content = saved.drawer.querySelector('.chart-drawer-content');
        if (content) content.scrollTop = saved.scroll;
      }
      const focus = saved.focus;
      const usable = focus?.isConnected && focus.getClientRects().length && getComputedStyle(focus).visibility !== 'hidden' && !focus.matches(':disabled');
      const fallback = saved.drawer?.querySelector('summary') ?? document.getElementById('mapSearch') ?? this.els.canvas;
      (usable ? focus : fallback).focus({ preventScroll: true });
    } else this.opts.onNeighborExit?.();
    this.opts.onNeighborActive?.(false);
  }

  /** 섬을 고른다. focus가 참이고 점이 있으면 그 섬이 가운데 오게 옮긴다. null이면 선택을 푼다 */
  select(id: string | null, focus = false, nearCount = 0, nearIds: string[] = []): void {
    this.exitNeighbor();
    const it = id ? this.byId.get(id) : undefined;
    const changed = (it?.id ?? null) !== this.sel;
    this.sel = it ? it.id : null;
    this.nearCount = it ? nearCount : 0;
    this.nearIds = it ? nearIds : [];
    if (it?.at && focus && this.ready) {
      const k = Math.min(this.lim.max, Math.max(this.v.k, this.css.w / FOCUS_SPAN));
      this.v = centerOn(it.at[0], it.at[1], k, this.bounds, this.css.w, this.css.h, this.lim);
    }
    if (it) for (const panel of this.els.wrap.closest('#mapAllPane')?.querySelectorAll<HTMLDetailsElement>('.chart-drawer[open]') ?? []) panel.open = false;
    this.showInfo();
    if (changed) {
      const panel = this.els.info.closest<HTMLElement>('#incSelection');
      if (panel) panel.scrollTop = 0;
    }
    this.markList();
    this.opts.onSelect?.(this.sel);
    this.dirty = true;
    this.draw();
  }

  fitAllView(): void {
    this.exitNeighbor();
    if (!this.ready) return;
    this.setView(this.base);
  }

  /** 지금 바다 한가운데로 간다. 네모가 캔버스 짧은 변의 절반쯤(낮은 화면에서는 더 크게) 보이게 당긴다 */
  fitHereView(): void {
    this.exitNeighbor();
    if (!this.ready || !this.origin) return;
    const k = hereZoom(this.half, this.css.w, this.css.h);
    this.setView(centerOn(this.origin[0], this.origin[1], k, this.bounds, this.css.w, this.css.h, this.lim));
  }

  /**
   * 내 자리가 가운데 오게 옮긴다. 멀리 보고 있었으면 '지금 바다로'만큼 가까이 당기고, 가까이 보고 있었으면 배율은 그대로 둔다.
   * 지도를 옮길 뿐 놀이 상태(배·사람의 자리)는 바꾸지 않는다.
   */
  fitPlayerView(): void {
    this.exitNeighbor();
    const here = this.hereXZ();
    if (!this.ready || !here) return;
    const k = Math.max(this.v.k, hereZoom(this.half, this.css.w, this.css.h));
    this.setView(centerOn(here[0], here[1], k, this.bounds, this.css.w, this.css.h, this.lim));
  }

  /** 실제로 확인된 항해록 방문 ID만 표시하며, 원래 등급색/제안점 표시를 보존한다. */
  setVisited(ids: ReadonlySet<string>): void {
    const next = new Set([...ids].filter((id) => this.byId.has(id)));
    if (next.size === this.visited.size && [...next].every((id) => this.visited.has(id))) return;
    this.visited = next;
    for (const [id, b] of this.buttons) {
      const state = b.querySelector<HTMLElement>('.visit-state');
      if (state) state.textContent = this.visited.has(id) ? ` · ${INC_T.visitRecorded}` : '';
    }
    this.showInfo();
    this.dirty = true;
    this.draw();
  }

  /** 숨겨진 탭에서 조작 중인 포인터 상태를 정리한다. */
  cancelPointer(): void {
    const cv = this.els.canvas;
    const ids = [...this.ptrs.keys()];
    this.ptrs.clear();
    for (const id of ids) {
      if (cv.hasPointerCapture(id)) cv.releasePointerCapture(id);
    }
    for (const cleanup of this.winEnds.values()) cleanup();
    this.winEnds.clear();
    this.tap = null;
    this.finishCoarse();
  }

  /** 끌기·벌리기가 끝났다: 성기게 칠해 둔 지형을 제 크기로 다시 칠한다 */
  private finishCoarse(): void {
    if (this.ptrs.size > 0 || !this.coarseDrawn) return;
    this.dirty = true;
    this.draw();
  }

  private updateControls(): void {
    const disable = (button: HTMLElement | undefined, disabled: boolean, title: string): void => {
      if (!button) return;
      if (button instanceof HTMLButtonElement) button.disabled = disabled;
      button.setAttribute('aria-disabled', String(disabled));
      button.title = disabled ? title : '';
    };
    disable(this.els.fitHere, !this.aligned, INC_T.unaligned);
    disable(this.els.fitPlayer, !this.aligned || !this.now, this.aligned ? INC_T.playerMissing : INC_T.unaligned);
    // 이 바다를 인천 전체 지도에 놓을 수 없으면(연습 바다) 두 단추를 아예 감춘다(구상 08, M-3). 눌러 봐야 할 일이 없다
    this.els.fitHere.hidden = !this.aligned;
    if (this.els.fitPlayer) this.els.fitPlayer.hidden = !this.aligned || this.hiddenPlayer;
  }

  zoomBy(factor: number): void {
    if (!this.ready) return;
    this.setView(zoomAt(this.v, this.css.w / 2, this.css.h / 2, factor, this.bounds, this.css.w, this.css.h, this.lim));
  }

  /* ----- 글과 목록 채우기 ----- */

  private get playerHint(): string {
    return this.aligned ? ' ' + (this.hiddenPlayer ? SEAMARK_MAP_T.localHint : INC_T.hintMe) : '';
  }

  private updateNote(): void {
    const { asOf } = this.opts;
    this.els.note.textContent = INC_T.note + this.playerHint + (asOf ? ' ' + CARD_T.registrySrc(asOf) : '');
  }

  private fillStatic(): void {
    const e = this.els;
    e.summary.textContent = INC_T.summary(this.items.length, decidedCount(this.items));
    const dot = (css: string, extra = ''): string => `<i style="background:${css};border-radius:50%;width:12px;height:12px;${extra}"></i>`;
    const grades = ([1, 2, 3, 4, 5, 6] as Grade[]).map((g) => `<li>${dot(GRADE_CSS[g])}${esc(`${GRADE[g].mark} ${GRADE[g].name}`)}</li>`);
    e.legend.innerHTML = [
      ...grades,
      `<li>${dot(DRAFT_CSS)}${esc(INC_T.legendDraft)}</li>`,
      this.aligned ? `<li><i style="background:${C.areaFill};border:2px solid ${C.area};border-radius:2px;width:14px;height:12px"></i>${esc(INC_T.legendArea)}</li>` : `<li>${esc(INC_T.unaligned)}</li>`,
      `<li>${esc(INC_T.legendBig)} · ${esc(INC_T.visitLegend)}</li>`,
      ...(this.items.some((i) => i.proposed) ? [`<li>${dot('transparent', 'border:1.5px dashed currentColor;box-sizing:border-box;')}${esc(INC_T.legendProposed)}</li>`] : []),
    ].join('');
    // 안내 글(hint)은 섬을 고르기 전에는 보이지 않으므로, 내 표시를 알리는 한 문장은 범례 아래 글에도 둔다
    this.updateNote();
    e.listTitle.textContent = INC_T.listH(this.items.length);
    e.listNote.textContent = INC_T.listNote;
    e.list.innerHTML = listOrder(this.items)
      .map((it) => {
        const g = GRADE[it.grade];
        const meta = [`${g.mark} ${g.name}`, CARD_T.people[it.people], INC_T.status[it.status], ...(it.at ? [] : [INC_T.onlyList]), ...(it.proposed ? [INC_T.proposedTag] : [])].join(' · ');
        return `<li><button type="button" data-id="${esc(it.id)}"><span class="nm">${dot(colorOf(it), 'flex:none;border:1px solid rgba(255,255,255,.35)')}${esc(this.nameOf(it))}</span><span class="meta small">${esc(meta)}<span class="visit-state"></span></span></button></li>`;
      })
      .join('');
    for (const b of e.list.querySelectorAll<HTMLElement>('button[data-id]')) this.buttons.set(b.dataset.id ?? '', b);
  }

  private nameOf(it: ChartItem): string {
    return it.unnamed ? INC_T.unnamed(it.id) : it.name;
  }

  private showInfo(): void {
    if (this.neighborActive || this.neighbor.choosing) return;
    const it = this.sel ? this.byId.get(this.sel) : undefined;
    const panel = this.els.info.closest<HTMLElement>('#incSelection');
    if (panel) panel.hidden = !it;
    if (!it) {
      panel?.classList.remove('expanded');
      const expand = panel?.querySelector('#incSelectionExpand');
      expand?.setAttribute('aria-expanded', 'false');
      expand?.setAttribute('aria-label', MAP_T.chartUi.expandIsland);
      this.els.info.innerHTML = `<p class="small">${esc(INC_T.hint + this.playerHint)}</p>`;
      return;
    }
    const g = GRADE[it.grade];
    const where = [INC_T.where(it.sigungu, it.eupmyeon), it.mgmt ? CARD_T.mgmt(it.mgmt) : ''].filter(Boolean).join(' · ');
    let h = `<h3 class="incName">${esc(this.nameOf(it))}</h3>`;
    h += `<p class="grade"><span class="chip"><i class="cdot" style="background:${colorOf(it)}"></i>${esc(`${g.mark} ${g.name}`)}</span><span class="chip">${esc(INC_T.status[it.status])}</span><span class="chip">${esc(CARD_T.people[it.people])}</span></p>`;
    h += `<p>${esc(g.text)}</p><p class="small">${esc(where)}</p>`;
    if (!it.at) h += `<p class="small">${esc(INC_T.noPoint)}</p>`;
    else if (it.proposed) h += `<p class="small">${esc(INC_T.proposed)}</p>`;
    h += `<p class="small">${this.visited.has(it.id) ? esc(INC_T.visitRecorded) : esc(INC_T.visitMissing)}</p>`;
    const cardId = this.cardIds.get(it.id);
    if (cardId && this.opts.onCard) h += `<div class="chart-card-actions"><button type="button" class="btn" data-card="${esc(cardId)}">${esc(INC_T.openIslandCard)}</button></div>`;
    else if (!cardId) h += `<p class="small">${esc(INC_T.noIslandCard)}</p>`;
    const travel = this.opts.travelLabel?.(it.id);
    if (travel && this.opts.onTravel) h += `<div class="chart-card-actions"><button type="button" class="btn" data-travel="${esc(it.id)}">${esc(travel)}</button></div>`;
    if (this.nearCount > 0) {
      h += `<p class="small">${esc(INC_T.near(this.nearCount))}</p>`;
      if (this.nearIds.length) h += `<ul class="inclist" aria-label="${esc(INC_T.nearList)}">${this.nearIds.map((id) => {
        const near = this.byId.get(id);
        return near ? `<li><button type="button" data-near="${esc(id)}">${esc(this.nameOf(near))} · ${esc(GRADE[near.grade].mark)}</button></li>` : '';
      }).join('')}</ul>`;
    }
    this.els.info.innerHTML = h;
  }

  private markList(): void {
    for (const [id, b] of this.buttons) {
      if (id === this.sel) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  }

  /* ----- 마우스·손가락 ----- */

  private local(e: { clientX: number; clientY: number }): XZ {
    const r = this.els.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private setView(v: View): void {
    this.neighbor.dismiss(false);
    this.v = v;
    this.dirty = true;
    this.draw();
  }

  private bind(): void {
    const e = this.els;
    const cv = e.canvas;
    cv.tabIndex = 0;
    cv.setAttribute('aria-label', `${INC_T.canvas}. ${INC_T.keyboardHelp}`);
    cv.addEventListener('keydown', (ev) => {
      if (!this.ready || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const d = 40;
      const delta: Record<string, [number, number]> = { ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
      if (delta[ev.key]) this.setView(panBy(this.v, ...delta[ev.key], this.bounds, this.css.w, this.css.h, this.lim));
      else if (ev.key === '+' || ev.key === '=') this.zoomBy(STEP);
      else if (ev.key === '-' || ev.key === '−') this.zoomBy(1 / STEP);
      else if (ev.key === '0') this.fitAllView();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    });
    window.addEventListener('blur', () => this.cancelPointer());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.cancelPointer(); });

    cv.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return; // 오른쪽·가운데 단추는 쓰지 않는다
      let captured = false;
      try {
        cv.setPointerCapture(ev.pointerId);
        captured = true;
      } catch {
        /* 합성 이벤트 등 잡을 수 없는 포인터는 창 전체에서 끝냄을 듣는다 */
      }
      const p = this.local(ev);
      this.ptrs.set(ev.pointerId, p);
      this.tap = this.ptrs.size === 1 ? { x: p[0], y: p[1], t: performance.now(), moved: false } : null;
      if (!captured) {
        const winEnd = (we: PointerEvent) => {
          if (we.pointerId === ev.pointerId) end(we);
        };
        window.addEventListener('pointerup', winEnd);
        window.addEventListener('pointercancel', winEnd);
        this.winEnds.set(ev.pointerId, () => {
          window.removeEventListener('pointerup', winEnd);
          window.removeEventListener('pointercancel', winEnd);
        });
      }
    });

    cv.addEventListener('pointermove', (ev) => {
      const prev = this.ptrs.get(ev.pointerId);
      if (!prev || !this.ready) return;
      const p = this.local(ev);
      if (this.ptrs.size >= 2) {
        const ids = [...this.ptrs.keys()];
        const a0 = this.ptrs.get(ids[0]) as XZ;
        const b0 = this.ptrs.get(ids[1]) as XZ;
        this.ptrs.set(ev.pointerId, p);
        const a1 = this.ptrs.get(ids[0]) as XZ;
        const b1 = this.ptrs.get(ids[1]) as XZ;
        this.setView(pinchView(this.v, a0, b0, a1, b1, this.bounds, this.css.w, this.css.h, this.lim));
        return;
      }
      this.ptrs.set(ev.pointerId, p);
      if (this.tap && !this.tap.moved && Math.hypot(p[0] - this.tap.x, p[1] - this.tap.y) > TAP_SLOP) this.tap.moved = true;
      if (!this.tap || this.tap.moved) this.setView(panBy(this.v, p[0] - prev[0], p[1] - prev[1], this.bounds, this.css.w, this.css.h, this.lim));
    });

    const end = (ev: PointerEvent): void => {
      if (ev.type !== 'pointerup' && this.ptrs.has(ev.pointerId)) {
        this.cancelPointer();
        return;
      }
      this.winEnds.get(ev.pointerId)?.();
      this.winEnds.delete(ev.pointerId);
      if (!this.ptrs.has(ev.pointerId)) return;
      const wasOne = this.ptrs.size === 1;
      this.ptrs.delete(ev.pointerId);
      const t = this.tap;
      this.tap = null;
      if (wasOne && ev.type === 'pointerup' && t && !t.moved && performance.now() - t.t < TAP_MS) {
        const [x, y] = this.local(ev);
        if (Math.hypot(x - t.x, y - t.y) <= TAP_SLOP) this.onTap(t.x, t.y);
      }
      this.finishCoarse();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('lostpointercapture', end);

    cv.addEventListener(
      'wheel',
      (ev) => {
        if (!this.ready) return;
        ev.preventDefault();
        const p = this.local(ev);
        const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
        this.setView(zoomAt(this.v, p[0], p[1], Math.exp(-dy * 0.0016), this.bounds, this.css.w, this.css.h, this.lim));
      },
      { passive: false },
    );

    e.zoomIn.addEventListener('click', () => this.zoomBy(STEP));
    e.zoomOut.addEventListener('click', () => this.zoomBy(1 / STEP));
    e.fitAll.addEventListener('click', () => this.fitAllView());
    e.fitHere.addEventListener('click', () => this.fitHereView());
    e.fitPlayer?.addEventListener('click', () => this.fitPlayerView());
    e.localMap?.addEventListener('click', () => { this.exitNeighbor(); this.opts.onLocalMap?.(); });
    const detail = e.info.closest<HTMLElement>('#incSelection');
    detail?.querySelector('#incSelectionExpand')?.addEventListener('click', () => { this.dirty = true; this.draw(); });
    detail?.querySelector('#incSelectionClose')?.addEventListener('click', () => {
      if (this.backNeighbor()) return;
      this.select(null);
      cv.focus({ preventScroll: true });
    });
    e.info.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('button');
      if (b?.dataset.travel) this.opts.onTravel?.(b.dataset.travel);
      else if (b?.dataset.card) this.opts.onCard?.(b.dataset.card as CardId);
      else if (b?.dataset.near) this.select(b.dataset.near, true);
    });

    e.list.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement | null)?.closest<HTMLElement>('button[data-id]');
      if (b?.dataset.id) {
        this.select(b.dataset.id, true);
        e.info.closest<HTMLElement>('#incSelection')?.querySelector<HTMLElement>('#incSelectionClose')?.focus({ preventScroll: true });
      }
    });
  }

  /** 캔버스를 눌렀다: 가까운 섬을 고른다(여럿이면 가장 가까운 것, 나머지 수를 알린다). 빈 곳을 누르면 선택을 푼다 */
  private onTap(x: number, y: number): void {
    if (this.neighbor.choosing) {
      this.backNeighbor();
      return;
    }
    if (!this.neighborActive && this.opts.onPortPick) {
      const id = portAt(this.visiblePorts, x, y);
      if (id) {
        this.opts.onPortPick(id);
        return;
      }
    }
    const hits: Hit[] = hitTest(this.withPoint, this.v, x, y, HIT_R);
    const all = combinedHits(hits, this.neighbor.visible, this.v, x, y);
    if (all.length > hits.length && this.opts.canOpenNeighbor?.() !== false) {
      if (all.length === 1) this.selectNeighbor(all[0].id);
      else {
        this.neighbor.choose(all.map(({ id }) => {
          const it = this.byId.get(id);
          return { id, label: it ? this.nameOf(it) + NEIGHBOR_MAP_T.local : this.neighbor.label(id) + NEIGHBOR_MAP_T.gimpo };
        }), id => {
          if (this.byId.has(id)) this.select(id);
          else this.selectNeighbor(id);
        });
        this.redrawArt();
      }
      return;
    }
    if (hits.length === 0) {
      if (!this.backNeighbor()) this.select(null);
      return;
    }
    this.select(hits[0].id, false, hits.length - 1, hits.slice(1).map((h) => h.id));
  }

  /* ----- 그리기 ----- */

  /** 크기가 바뀌었으면 틀을 다시 맞춘다(보던 가운데와 확대 정도는 지킨다). 그릴 수 없으면 false */
  private fit(): boolean {
    const cv = this.els.canvas;
    const w = Math.floor(this.els.wrap.clientWidth);
    const h = Math.floor(this.els.wrap.clientHeight);
    const sheet = this.els.wrap.closest('#seaMap');
    if (w < 40 || h < 40 || (sheet && !sheet.classList.contains('open'))) return false;
    if (!this.artRequested) {
      this.artRequested = true;
      chartArt.load(this.redrawArt);
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === this.css.w && h === this.css.h && cv.width === Math.round(w * dpr)) return true;
    // 보던 가운데와 '전체 보기의 몇 배인가'를 적어 두었다가 새 크기에서 되살린다
    const keep = this.ready ? { c: [(this.css.w / 2 - this.v.ox) / this.v.k, (this.css.h / 2 - this.v.oz) / this.v.k] as XZ, zoom: this.v.k / this.base.k } : null;
    if (this.ptrs.size) {
      this.coarseDrawn = false;
      this.cancelPointer();
    }
    this.css = { w, h };
    if (this.neighborActive) this.neighbor.panel.classList.toggle('neighbor-narrow', w - this.neighbor.panel.offsetWidth < 280);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    this.base = fitView(this.bounds, w, h);
    this.lim = limitsOf(this.base);
    this.v = keep ? centerOn(keep.c[0], keep.c[1], this.base.k * keep.zoom, this.bounds, w, h, this.lim) : clampView(this.base, this.bounds, w, h, this.lim);
    this.ready = true;
    this.dirty = true;
    return true;
  }

  private draw(): void {
    if (!this.fit()) { this.visiblePorts = []; return; }
    if (!this.dirty) return;
    this.dirty = false;
    const cv = this.els.canvas;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const { w, h } = this.css;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    chartArt.paper(ctx, w, h);
    // 지금 바다 네모를 크게 보면 안에 지형을 깐다(나침반 같은 장식이 지형 위에 보이도록 장식보다 먼저). 끄는 중에는 성기게 칠한다
    const coarse = this.ptrs.size > 0;
    this.terrainShown = this.paintTerrain(ctx, w, h, coarse);
    this.coarseDrawn = this.terrainShown && coarse;
    this.paintedLv = this.terrainShown ? (this.now?.lv ?? this.lastLv) : null;
    this.paintedTrack = this.terrainShown ? trackSignature(this.now?.track) : '';
    chartArt.ornaments(ctx, w, h);
    if (this.origin) this.paintArea(ctx, this.terrainShown);
    if (this.terrainShown) this.paintTrack(ctx);
    const grow = Math.min(1.9, 1 + Math.log2(this.v.k / this.base.k) * 0.15);
    this.paintDots(ctx, w, h, grow);
    this.visiblePorts = this.portMarksNow(w, h);
    this.paintLabels(ctx, w, h, grow);
    for (const port of this.visiblePorts) drawPort(ctx, port);
    this.paintNow(ctx, w, h);
    this.paintedNow = this.now;
    this.paintScale(ctx, w, h);
  }

  /** 섬 점·김포 관측점·내 표시의 선택 영역을 덮지 않는 닻을 배치한다. */
  private portMarksNow(w: number, h: number): PortMark[] {
    const origin = this.origin;
    if (!origin || this.neighborActive || this.neighbor.choosing || !this.opts.onPortPick) return [];
    const reserved: PortObstacle[] = [];
    const here = this.hereXZ();
    if (here) {
      const [x, y] = toPx(this.v, ...here);
      reserved.push({ x, y, r: MARKER_PX / 2 + MARKER_PAD });
    }
    for (const it of this.withPoint) {
      const [x, y] = toPx(this.v, ...it.at!);
      if (x >= -40 && x <= w + 40 && y >= -40 && y <= h + 40) reserved.push({ x, y, r: HIT_R });
    }
    for (const point of this.neighbor.points) {
      const [x, y] = toPx(this.v, ...point.at);
      if (x >= -40 && x <= w + 40 && y >= -40 && y <= h + 40) reserved.push({ x, y, r: HIT_R });
    }
    return layoutGlobalPortMarks(this.ports, (x, z) => toPx(this.v, x + origin[0], z + origin[1]), w, h, reserved);
  }

  /** 지금 바다 네모 안의 지형. 네모가 작으면(멀리 보면) 칠하지 않는다. 칠했으면 true */
  private paintTerrain(ctx: CanvasRenderingContext2D, w: number, h: number, coarse: boolean): boolean {
    const lv = this.now?.lv ?? this.lastLv;
    if (!this.terrain || !this.origin || lv === null || lv === undefined) return false;
    return this.terrain.paint(ctx, this.v, this.origin, lv, w, h, coarse);
  }

  /** 지나온 길(점선). 지형이 보이는 배율에서만 그린다(구상 08, M-3) */
  private paintTrack(ctx: CanvasRenderingContext2D): void {
    const now = this.now;
    const o = this.origin;
    if (!now?.track || !o) return;
    strokeTrack(ctx, now.track, { x: now.x, z: now.z }, (x, z) => toPx(this.v, x + o[0], z + o[1]), TRACK_STYLE);
  }

  /** 지금 바다(놀이 구역)의 네모. 지형을 깔았으면 안은 비우고 테두리만 그린다 */
  private paintArea(ctx: CanvasRenderingContext2D, terrainShown: boolean): void {
    if (!this.origin) return;
    const r = areaRect(this.v, this.origin, this.half);
    const s = Math.max(10, r.x1 - r.x0);
    const cx = (r.x0 + r.x1) / 2;
    const cy = (r.y0 + r.y1) / 2;
    if (!terrainShown) {
      ctx.fillStyle = C.areaFill;
      ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    }
    ctx.strokeStyle = C.area;
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - s / 2, cy - s / 2, s, s);
  }

  private radius(it: ChartItem, grow: number): number {
    return (it.inhabited ? 4.6 : 3.3) * grow;
  }

  private paintDots(ctx: CanvasRenderingContext2D, w: number, h: number, grow: number): void {
    ctx.lineWidth = 1;
    ctx.strokeStyle = C.dotEdge;
    // 확인 전(회색)을 먼저, 확인한 섬을 그 위에
    for (const pass of [true, false]) {
      for (const it of this.withPoint) {
        if ((it.status === 'draft') !== pass) continue;
        const [x, y] = toPx(this.v, (it.at as XZ)[0], (it.at as XZ)[1]);
        if (x < -10 || x > w + 10 || y < -10 || y > h + 10) continue;
        ctx.beginPath();
        ctx.arc(x, y, this.radius(it, grow), 0, Math.PI * 2);
        ctx.fillStyle = colorOf(it);
        ctx.fill();
        ctx.stroke();
        if (this.visited.has(it.id)) {
          ctx.beginPath();
          ctx.arc(x, y, this.radius(it, grow) + 2.5, 0, Math.PI * 2);
          ctx.strokeStyle = C.teal;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.strokeStyle = C.dotEdge;
          ctx.lineWidth = 1;
        }
      }
    }
    // 제안 자리(공식 대표점이 아니라 지형 자료로 대략 정한 자리): 점선 고리
    ctx.save();
    ctx.setLineDash([2.5, 2.5]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = CHART_COLORS.ink;
    for (const it of this.withPoint) {
      if (!it.proposed) continue;
      const [x, y] = toPx(this.v, (it.at as XZ)[0], (it.at as XZ)[1]);
      if (x < -10 || x > w + 10 || y < -10 || y > h + 10) continue;
      ctx.beginPath();
      ctx.arc(x, y, this.radius(it, grow) + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    // 고른 섬: 흰 테두리와 청록 고리, 등급색은 그대로 유지
    const s = this.sel ? this.byId.get(this.sel) : undefined;
    if (s?.at) {
      const [x, y] = toPx(this.v, s.at[0], s.at[1]);
      const r = this.radius(s, grow) + 4;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = C.white;
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = C.teal;
      ctx.stroke();
    }
  }

  private blockedAreas(): LabelBox[] {
    const { w, h } = this.css;
    const top = w < 620 && (this.sel || this.neighborActive || this.neighbor.choosing);
    const boxes = [{ x: w - 92, y: 0, w: 92, h: 92 }, { x: 0, y: top ? 4 : h - 40, w: 150, h: 40 }];
    const panel = this.neighbor.panel;
    if (!panel.hidden) {
      const r = this.els.canvas.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      boxes.push({ x: p.left - r.left, y: p.top - r.top, w: p.width, h: p.height });
    }
    return boxes;
  }

  private paintLabels(ctx: CanvasRenderingContext2D, w: number, h: number, grow: number): void {
    const all = this.v.k >= this.base.k * LABEL_ZOOM;
    const reqs: LabelReq[] = [];
    const text = new Map<string, { s: string; px: number }>();
    const reserved = this.blockedAreas();
    for (const p of this.visiblePorts) reserved.push(portBox(p.x, p.y));
    const here = this.hereXZ();
    if (here) {
      const [px, py] = toPx(this.v, here[0], here[1]);
      const r = MARKER_PX / 2 + MARKER_PAD;
      if (px >= r && px <= w - r && py >= r && py <= h - r) {
        reserved.push({ x: px - r, y: py - r, w: r * 2, h: r * 2 });
        const me = this.meText(ctx, px, py, w);
        if (me) reserved.push(me.box);
      }
    }
    for (const it of this.withPoint) {
      const prio = it.id === this.sel ? 0 : this.cardIds.has(it.id) ? 1 : it.inhabited ? 2 : all && !it.unnamed ? 3 : -1;
      if (prio < 0) continue;
      const [x, y] = toPx(this.v, (it.at as XZ)[0], (it.at as XZ)[1]);
      if (x < 0 || x > w || y < 0 || y > h) continue;
      const px = prio === 0 ? 16 : 13;
      ctx.font = `${prio <= 1 ? 700 : 600} ${px}px ${CHART_FONT}`;
      const s = this.nameOf(it);
      text.set(it.id, { s, px });
      reqs.push({ id: it.id, x, y, r: this.radius(it, grow) + (it.id === this.sel ? 5 : it.proposed ? 3 : 0), w: Math.ceil(ctx.measureText(s).width) + 2, h: px + 2, prio });
    }
    if (this.neighbor.points.length) {
      const protect = this.withPoint.map(it => {
        const [x, y] = toPx(this.v, ...it.at!);
        return { x: x - HIT_R, y: y - HIT_R, w: HIT_R * 2, h: HIT_R * 2 };
      });
      const selected = reqs.find(r => r.id === this.sel);
      if (selected) {
        const pos = placeLabels([selected], w, h, 4, reserved)[0];
        if (pos) protect.push({ x: pos.x, y: pos.y, w: selected.w, h: selected.h });
      }
      this.neighbor.paint(ctx, this.v, w, h, reserved, protect, this.v.k === this.base.k && !this.neighborActive);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const p of placeLabels(reqs, w, h, 4, reserved)) {
      const t = text.get(p.id);
      const q = reqs.find((r) => r.id === p.id);
      if (!t || !q) continue;
      ctx.font = `${q.prio <= 1 ? 700 : 600} ${t.px}px ${CHART_FONT}`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = CHART_COLORS.halo;
      ctx.strokeText(t.s, p.x + 1, p.y + q.h / 2);
      ctx.fillStyle = CHART_COLORS.ink;
      ctx.fillText(t.s, p.x + 1, p.y + q.h / 2);
    }
  }

  /**
   * '내 위치' 글자가 놓일 자리: 내 표시의 오른쪽, 모자라면 왼쪽. 지형이 보일 만큼 가까이 보면 글자를 쓰지 않고(null),
   * 양쪽 다 캔버스 안에 들어가지 않아도 쓰지 않는다. box는 이름표가 비켜 가도록 비워 두는 자리다.
   */
  private meText(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): { s: string; x: number; y: number; align: CanvasTextAlign; box: { x: number; y: number; w: number; h: number } } | null {
    if (this.terrainShown) return null;
    ctx.font = `700 ${ME_FONT_PX}px ${CHART_FONT}`;
    const s = MAP_T.chartUi.here;
    const tw = Math.ceil(ctx.measureText(s).width) + 2;
    const gap = MARKER_PX / 2 + MARKER_PAD + ME_GAP;
    const right = x + gap + tw <= w - 4;
    if (!right && x - gap - tw < 4) return null;
    const tx = right ? x + gap : x - gap;
    return { s, x: tx, y, align: right ? 'left' : 'right', box: { x: right ? tx : tx - tw, y: y - ME_FONT_PX / 2 - 2, w: tw, h: ME_FONT_PX + 4 } };
  }

  /** 실제 현재 위치(어떤 배율에서도 같은 크기), 또는 바깥에 있을 때 방향만 알리는 가장자리 표식. */
  private paintNow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const here = this.hereXZ();
    if (!here || !this.now) return;
    const [x, y] = toPx(this.v, here[0], here[1]);
    const size = MARKER_PX;
    const r = size / 2 + MARKER_PAD;
    if (x >= r && x <= w - r && y >= r && y <= h - r) {
      chartArt.marker(ctx, this.now.walking ? 'walker' : 'boat', x, y, size, this.now.walking ? 0 : Math.PI - (this.now.h ?? 0));
      const me = this.meText(ctx, x, y, w);
      if (me) {
        ctx.save();
        ctx.font = `700 ${ME_FONT_PX}px ${CHART_FONT}`;
        ctx.textAlign = me.align;
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4;
        ctx.strokeStyle = CHART_COLORS.halo;
        ctx.strokeText(me.s, me.x, me.y);
        ctx.fillStyle = CHART_COLORS.ink;
        ctx.fillText(me.s, me.x, me.y);
        ctx.restore();
      }
    } else {
      const dx = x - w / 2;
      const dy = y - h / 2;
      const t = Math.min((w / 2 - r) / Math.max(Math.abs(dx), 1), (h / 2 - r) / Math.max(Math.abs(dy), 1));
      ctx.save();
      ctx.translate(w / 2 + dx * t, h / 2 + dy * t);
      ctx.rotate(Math.atan2(dy, dx));
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-6, -7);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.fillStyle = C.area;
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
  }

  private paintScale(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // 축척 막대(게임 m)
    const bar = scaleBar(this.v.k, Math.min(80, w * .24));
    const bx = 14;
    const by = w < 620 && (this.sel || this.neighborActive || this.neighbor.choosing) ? 32 : h - 16;
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = CHART_COLORS.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + bar.px, by);
    ctx.moveTo(bx, by - 4);
    ctx.lineTo(bx, by + 4);
    ctx.moveTo(bx + bar.px, by - 4);
    ctx.lineTo(bx + bar.px, by + 4);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.lineWidth = 3;
    ctx.strokeStyle = CHART_COLORS.halo;
    ctx.font = `12px ${CHART_FONT}`;
    ctx.strokeText(MAP_T.scale(bar.m), bx, by - 10);
    ctx.fillStyle = CHART_COLORS.ink;
    ctx.fillText(MAP_T.scale(bar.m), bx, by - 10);
  }
}
