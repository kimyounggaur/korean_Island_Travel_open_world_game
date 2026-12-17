/**
 * 해도의 '인천 전체' 보기(설계 05의 B-2): 섬 197곳을 점으로 그리고, 누르면 이름·등급·확인 여부를 보여 주며, 아래에 197곳 목록을 둔다.
 * 계산은 src/ui/incheon-view.ts(순수 함수, 시험함)가 하고, 이 파일은 캔버스 그리기와 마우스·손가락 처리, 글을 채우는 일을 한다.
 * 2D 그림이라 3D 그리기 횟수와는 상관없다. 좌표는 모두 게임 m이고 실제 위도·경도는 없다(AGENT_RULES 10).
 * 점은 공식 대표점이 있는 165곳과 지형 자료로 정한 제안 자리(점선 고리)뿐이다. 나머지 섬은 목록에만 있다.
 */
import { CARD_IDS, FACTS, GRADE, type Grade, type CardId } from '../data/island-facts';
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
import { fitView, mapBounds, scaleBar, type Bounds, type XZ } from './chart-view';
import { chartArt, CHART_COLORS, CHART_FONT } from './chart-art';
import { CARD_T, INC_T, MAP_T } from './texts';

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

/** 지금 자리(배 또는 걷는 사람, 게임 m) */
export interface IncheonNow {
  x: number;
  z: number;
  h?: number;
  walking?: boolean;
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
/** '지금 바다로' 단추: 놀이 구역 네모가 캔버스 짧은 변의 이만큼을 차지하게 */
const HERE_FILL = 0.5;

export class IncheonChart {
  private readonly items: ChartItem[];
  private readonly withPoint: ChartItem[];
  private readonly byId = new Map<string, ChartItem>();
  private readonly cardIds = new Map<string, CardId>();
  private readonly aligned: boolean;
  private visited = new Set<string>();
  private nearIds: string[] = [];
  private readonly bounds: Bounds;
  private readonly half: number;
  private readonly buttons = new Map<string, HTMLElement>();

  private css = { w: 0, h: 0 };
  private base: View = { k: 1, ox: 0, oz: 0 };
  private lim: Limits = { min: 1, max: 1 };
  private v: View = { k: 1, ox: 0, oz: 0 };
  private ready = false;
  private sel: string | null = null;
  private nearCount = 0;
  private now: IncheonNow | null = null;
  private paintedNow: IncheonNow | null = null;
  private artRequested = false;
  private dirty = true;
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
      aligned?: boolean;
      onCard?: (id: CardId) => void;
      onLocalMap?: () => void;
      onSelect?: (id: string | null) => void;
    },
  ) {
    this.items = items;
    this.withPoint = items.filter((i) => i.at);
    for (const it of items) this.byId.set(it.id, it);
    this.half = opts.areaHalf;
    this.aligned = opts.aligned !== false;
    this.bounds = this.aligned ? chartBounds(items, opts.areaHalf) : mapBounds(this.withPoint.map((it) => it.at as XZ), 0.05);
    for (const c of CARD_IDS) {
      const id = FACTS[c].registryId;
      if (id) this.cardIds.set(id, c);
    }
    this.updateControls();
    this.fillStatic(opts.asOf);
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

  /** 지금 캔버스의 CSS 크기(그릴 수 없었으면 0) */
  get size(): { w: number; h: number } {
    return this.css;
  }

  /** 섬의 해도 자리(게임 m). 점이 없으면 null */
  at(id: string): XZ | null {
    return this.byId.get(id)?.at ?? null;
  }

  /** 게임 좌표 → 캔버스 안의 CSS 픽셀(시험용) */
  toPx(x: number, z: number): XZ {
    return toPx(this.v, x, z);
  }

  /* ----- 시트가 열려 있고 이 보기가 보일 때 불러 그린다 ----- */

  refresh(now: IncheonNow | null): void {
    if (!this.aligned) now = null;
    const old = this.paintedNow;
    const moved = old === null || now === null
      ? old !== now
      : Math.hypot(now.x - old.x, now.z - old.z) > 2 || now.walking !== old.walking || Math.abs((now.h ?? 0) - (old.h ?? 0)) > .025;
    const hasNowChanged = Boolean(this.now) !== Boolean(now);
    this.now = now;
    if (hasNowChanged) this.updateControls();
    if (moved) this.dirty = true;
    this.draw();
  }

  /** 섬을 고른다. focus가 참이고 점이 있으면 그 섬이 가운데 오게 옮긴다. null이면 선택을 푼다 */
  select(id: string | null, focus = false, nearCount = 0, nearIds: string[] = []): void {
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
    if (!this.ready) return;
    this.setView(this.base);
  }

  fitHereView(): void {
    if (!this.ready || !this.aligned) return;
    const k = (Math.min(this.css.w, this.css.h) * HERE_FILL) / (this.half * 2);
    this.setView(centerOn(0, 0, k, this.bounds, this.css.w, this.css.h, this.lim));
  }

  /** 현재 위치로 지도의 중심만 옮긴다. 플레이어의 위치는 변경하지 않는다. */
  fitPlayerView(): void {
    if (!this.ready || !this.aligned || !this.now) return;
    this.setView(centerOn(this.now.x, this.now.z, this.v.k, this.bounds, this.css.w, this.css.h, this.lim));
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
  }

  zoomBy(factor: number): void {
    if (!this.ready) return;
    this.setView(zoomAt(this.v, this.css.w / 2, this.css.h / 2, factor, this.bounds, this.css.w, this.css.h, this.lim));
  }

  /* ----- 글과 목록 채우기 ----- */

  private fillStatic(asOf: string | null): void {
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
    e.note.textContent = asOf ? `${INC_T.note} ${CARD_T.registrySrc(asOf)}` : INC_T.note;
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
    const it = this.sel ? this.byId.get(this.sel) : undefined;
    const panel = this.els.info.closest<HTMLElement>('#incSelection');
    if (panel) panel.hidden = !it;
    if (!it) {
      panel?.classList.remove('expanded');
      const expand = panel?.querySelector('#incSelectionExpand');
      expand?.setAttribute('aria-expanded', 'false');
      expand?.setAttribute('aria-label', MAP_T.chartUi.expandIsland);
      this.els.info.innerHTML = `<p class="small">${esc(INC_T.hint)}</p>`;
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
      if (wasOne && ev.type === 'pointerup' && t && !t.moved && performance.now() - t.t < TAP_MS) this.onTap(t.x, t.y);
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
    e.localMap?.addEventListener('click', () => this.opts.onLocalMap?.());
    const detail = e.info.closest<HTMLElement>('#incSelection');
    detail?.querySelector('#incSelectionExpand')?.addEventListener('click', () => { this.dirty = true; this.draw(); });
    detail?.querySelector('#incSelectionClose')?.addEventListener('click', () => {
      this.select(null);
      cv.focus({ preventScroll: true });
    });
    e.info.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('button');
      if (b?.dataset.card) this.opts.onCard?.(b.dataset.card as CardId);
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
    const hits: Hit[] = hitTest(this.withPoint, this.v, x, y, HIT_R);
    if (hits.length === 0) {
      this.select(null);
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
    this.css = { w, h };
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
    if (!this.fit() || !this.dirty) return;
    this.dirty = false;
    const cv = this.els.canvas;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const { w, h } = this.css;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    chartArt.paper(ctx, w, h);
    chartArt.ornaments(ctx, w, h);
    if (this.aligned) this.paintArea(ctx);
    const grow = Math.min(1.9, 1 + Math.log2(this.v.k / this.base.k) * 0.15);
    this.paintDots(ctx, w, h, grow);
    this.paintLabels(ctx, w, h, grow);
    this.paintNow(ctx, w, h);
    this.paintedNow = this.now;
    this.paintScale(ctx, w, h);
  }

  /** 지금 바다(놀이 구역)의 네모 */
  private paintArea(ctx: CanvasRenderingContext2D): void {
    const [x0, y0] = toPx(this.v, -this.half, -this.half);
    const [x1, y1] = toPx(this.v, this.half, this.half);
    const s = Math.max(10, x1 - x0);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    ctx.fillStyle = C.areaFill;
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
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

  private paintLabels(ctx: CanvasRenderingContext2D, w: number, h: number, grow: number): void {
    const all = this.v.k >= this.base.k * LABEL_ZOOM;
    const reqs: LabelReq[] = [];
    const text = new Map<string, { s: string; px: number }>();
    const reserved = [{ x: w - 92, y: 0, w: 92, h: 92 }, { x: 0, y: w < 620 && this.sel ? 4 : h - 40, w: 150, h: 40 }];
    if (this.aligned && this.now) {
      const [px, py] = toPx(this.v, this.now.x, this.now.z);
      const r = this.playerSize() / 2 + 4;
      if (px >= r && px <= w - r && py >= r && py <= h - r) reserved.push({ x: px - r, y: py - r, w: r * 2, h: r * 2 });
    }
    const panel = this.els.info.closest<HTMLElement>('#incSelection');
    if (panel && !panel.hidden) {
      const r = this.els.canvas.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      reserved.push({ x: p.left - r.left, y: p.top - r.top, w: p.width, h: p.height });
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

  private playerSize(): number {
    return Math.min(28, 20 + 2 * Math.max(0, Math.log2(this.v.k / this.base.k)));
  }

  /** 실제 현재 위치, 또는 바깥에 있을 때 방향만 알리는 가장자리 표식. */
  private paintNow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    if (!this.aligned || !this.now) return;
    const [x, y] = toPx(this.v, this.now.x, this.now.z);
    const size = this.playerSize();
    const r = size / 2 + 4;
    if (x >= r && x <= w - r && y >= r && y <= h - r) {
      chartArt.marker(ctx, this.now.walking ? 'walker' : 'boat', x, y, size, this.now.walking ? 0 : Math.PI - (this.now.h ?? 0));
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
    const by = w < 620 && this.sel ? 32 : h - 16;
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
