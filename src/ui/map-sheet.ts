import { DJ_ARCH_T, UNDERSEA_T } from './texts';
import { portsOf, type PortPlan } from '../play/port-travel';
import { ANCHOR_SVG } from './port-marks';
import { portCardText } from './port-card-text';
/**
 * 해도 시트: 장소 파일(게임 좌표)과 지형에서 해도 자료를 만들고,
 * 물때, 범례, 키보드 접근 가능한 장소 목록과 선택 카드 연결을 관리한다.
 * 게임 시간이나 위치 및 항해록 원본을 직접 변경하지 않는다.
 */
import { bearingDir, type Places } from '../world/places';
import type { PierSite } from '../world/pier-plan';
import { pierDepthText, sideName } from './pier-hud';
import { FACTS, GRADE, isCardId, type CardId } from '../data/island-facts';
import type { Journal, PhotoView } from '../journal/journal';
import { photoKind, thresholds } from '../photo/kind';
import { esc } from './html';
import { CELL, SeaMapUi, cellCss, mapBounds, type Cell, type MapNow, type MapHint, type MapPierSide, type MapSpec, type SeaSelection, type XZ } from './sea-map';
import { MapPinPanel } from './map-pin-panel';
import { MapSeamarkControls, type PositionShown, type SampleAtPress } from './map-sheet-seamark';
import { chartFrame } from '../play/seamark';
import { PIN_STYLE, type MapPin } from './chart-pins';
import type { ChartDepths } from './chart-depths';
import { currentDepthText, lowTideText, markDepthText, MODEL_NOTE } from '../play/undersea';
import { MAP_T, PIER_T as PT, PORT_T, CHART_PIN_T as T, VILLAGE_T } from './texts';
import { SOIJAK_FEATURES } from '../data/soijak-content';
import { SOIJAK_MAP_T } from './texts';


export const MAPT = {
  now: (lv: number, rt: number): string => MAP_T.now(fmtLevel(lv), rt),
  hint: MAP_T.hint,
  spotsTitle: MAP_T.spotsTitle,
  note: MAP_T.note,
  legend: [
    { cls: CELL.land, label: MAP_T.legend.land },
    { cls: CELL.sand, label: MAP_T.legend.sand },
    { cls: CELL.shoal, label: MAP_T.legend.shoal },
    { cls: CELL.mid, label: MAP_T.legend.mid },
    { cls: CELL.deep, label: MAP_T.legend.deep },
  ] as { cls: Cell; label: string }[],
} as const;

/** +1.2, −3.4처럼 부호를 붙인 소수 한 자리(음수는 '−') */
export function fmtLevel(lv: number): string {
  const v = Math.round(lv * 10) / 10;
  return v < 0 ? `−${Math.abs(v).toFixed(1)}` : `+${v.toFixed(1)}`;
}

type Label = MapSpec['labels'][number] & { id?: string; noLanding?: boolean };
export type GuideSpot = { id:string; name:string; x:number; z:number; guide:string };
type Spot = MapSpec['spots'][number] & { lowLevel?: number; highLevel?: number; guide?:string };
type Bar = MapSpec['bars'][number] & { crest?: number };
export interface MapSheetSpec extends MapSpec {
  labels: Label[];
  spots: Spot[];
  bars: Bar[];
}
export interface MapRecords {
  spots: ReadonlyMap<string, 'low' | 'high' | 'both'>;
  visited: ReadonlySet<string>;
  bars: ReadonlySet<string>;
}
const D = MAP_T.detail;
const EMPTY_RECORDS: MapRecords = { spots: new Map(), visited: new Set(), bars: new Set() };
const el = (id: string): HTMLElement | null => document.getElementById(id);
const labelId = (label: Label): string => label.id ?? label.name;

/**
 * 모래톱 메타·장소 파일(게임 좌표)로 해도 자료를 만든다.
 * 카드 ID는 이 권역의 카드와 정확한 이름 또는 명시된 검색어로만 연결한다.
 * 이름이 같은 모래톱은 데이터의 ID를 사용하며 다른 섬으로 위치를 추측하지 않는다.
 */
export function buildMapSpec(gp: Places | null, bars: Bar[], size: number, pierSites: readonly PierSite[] = [], guides:readonly GuideSpot[] = []): MapSheetSpec {
  const pts: XZ[] = [];
  const cards = [...new Set(gp?.cards?.map((v) => v.id) ?? [])].filter(isCardId).map(id => FACTS[id]);
  const labels: Label[] = (gp?.labels ?? []).map(l => {
    const exact = cards.find(c => c.name === l.name);
    const possible = cards.filter(c => c.keywords.includes(l.name));
    const card = exact ?? (possible.length === 1 ? possible[0] : undefined);
    const bar = bars.find(b => b.name === l.name);
    const closed = gp?.noLanding?.find(n => n.name === l.name);
    return { name: l.name, id: card?.id ?? bar?.id ?? closed?.id ?? l.name, x: l.x, z: l.z,
      kind: l.kind === 'bar' ? 'bar' : 'island', ...(closed ? { noLanding: true } : {}) };
  });
  const piers = (gp?.piers ?? []).map((p) => {
    const [dx, dz] = bearingDir(p.dirDeg);
    const site = pierSites.find(s => s.id === p.id);
    const cardId = site?.cardId ?? ({ 'ijak-pier': 'daeijak', 'soijak-pier': 'soijak', 'seungbong-pier': 'seungbong' } as Record<string,string>)[p.id] ?? null;
    return { id:p.id, name:p.name, cardId: isCardId(cardId) ? cardId : null,
      x0: p.x, z0: p.z, x1: p.x + dx * p.len, z1: p.z + dz * p.len,
      sides: site?.berths.map(b => ({ side:b.side, x:b.boat.x,z:b.boat.z, dockBottom:b.dockBottom, maxBottom:b.maxBottom,minWater:b.minWater,maxWater:b.maxWater,enabled:b.enabled,blockedReason:b.blockedReason })) ?? [] };
  });
  const spots: Spot[] = (gp?.viewpoints ?? []).map((v) => ({
    id: v.id, name: v.name, x: v.x, z: v.z, lowLevel: v.lowLevel, highLevel: v.highLevel,
  }));
  spots.push(...guides.map(g=>({...g})));
  for (const c of gp?.cards ?? []) for (const q of c.poly) pts.push(q);
  for (const l of labels) pts.push([l.x, l.z]);
  for (const p of piers) pts.push([p.x0, p.z0], [p.x1, p.z1]);
  for (const s of spots) pts.push([s.x, s.z]);
  for (const b of bars) pts.push([b.x, b.z]);
  // 방파제·대합실: 시설이 하나라도 있을 때만 harbor 항목을 만든다(없으면 항목 자체가 없다).
  const bws = (gp?.breakwaters ?? []).map((b) => ({ pts: b.pts.map(([x, z]): XZ => [x, z]), light: !!b.light, p: b.p === true }));
  const shs = (gp?.shelters ?? []).map((v) => ({ x: v.x, z: v.z, p: v.p === true }));
  for (const b of bws) for (const q of b.pts) pts.push(q);
  for (const v of shs) pts.push([v.x, v.z]);
  const harbor = bws.length || shs.length ? { breakwaters: bws, shelters: shs } : undefined;
  // 자료가 없으면 지형 가운데 60%를 보인다
  const raw = pts.length ? mapBounds(pts) : { x0: -size * 0.3, x1: size * 0.3, z0: -size * 0.3, z1: size * 0.3 };
  const half = size / 2;
  const terrainBounds = { x0: -half, x1: half, z0: -half, z1: half };
  const bounds = { x0: Math.max(-half, raw.x0), x1: Math.min(half, raw.x1), z0: Math.max(-half, raw.z0), z1: Math.min(half, raw.z1) };
  return { bounds, terrainBounds, labels, piers, spots, bars, ports: portsOf(gp), ...(harbor ? { harbor } : {}) };
}

/** 해도에서의 원거리 수심·정적 경로 정보. 플레이어의 자세·조작을 판정하지 않는다. */
export function pierSideSummary(side: MapPierSide | undefined, lv: number): string {
  if (!side) return PT.remoteUnknown;
  const depth = pierDepthText(lv - side.dockBottom);
  const status = !side.enabled
    ? side.blockedReason === 'blocked' ? PT.remoteBlocked : PT.remoteNoPath
    : !Number.isFinite(side.maxBottom) || !Number.isFinite(lv) ? PT.remoteUnknown
    : lv - side.maxBottom < 0.95 ? PT.remoteShallow
    : lv < side.minWater || lv > side.maxWater ? PT.remoteHeight
    : PT.remoteReady;
  return PT.remoteSummary(depth,status);
}

/** 기호 설명에 어떤 시설 줄을 보일지: 이 바다에 있는 시설만(없으면 모두 숨김). 4번째 줄은 점선 시설이 있을 때만. */
export function harborSymbols(h: MapSpec['harbor']): { breakwater: boolean; light: boolean; shelter: boolean; proposed: boolean } {
  const bw = h?.breakwaters ?? [];
  const sh = h?.shelters ?? [];
  return {
    breakwater: bw.length > 0,
    light: bw.some((b) => b.light),
    shelter: sh.length > 0,
    proposed: bw.some((b) => b.p) || sh.some((v) => v.p),
  };
}

export interface MapEls {
  canvas: HTMLCanvasElement;
  now: HTMLElement;
  legend: HTMLElement;
  spots: HTMLElement;
  note: HTMLElement;
}
interface PlaceItem extends SeaSelection { name: string }

/** 기록 카드의 표시는 저장된 사진만 사용하며, 지도 선택은 획득 상태를 바꾸지 않는다. */
export class MapSheet {
  readonly ui: SeaMapUi;
  private readonly pinPanel: MapPinPanel;
  private seamark?: MapSeamarkControls;
  private depthStore: ChartDepths | null = null;
  private readonly pinNames = new Map<string, string>();
  private journal: Journal | null = null;
  private crest: number | null = null;
  private records: MapRecords = EMPTY_RECORDS;
  private now: MapNow | Pick<MapNow, 'lv'> | null = null;
  private nowRt = 0;
  private depthNoticeTimer = 0;
  private candidates: readonly SeaSelection[] | null = null;
  portPlan?: (id: string) => PortPlan | null;
  onGoPort?: (id: string) => void;
  onOpenCard?: (id: CardId) => void;
  onOpenJournal?: (spotId: string) => void;
  onBackToGame?: () => void;
  onSelection?: (selection: SeaSelection | null) => void;

  constructor(
    private readonly els: MapEls,
    readonly spec: MapSheetSpec,
    heightAt: (x: number, z: number) => number,
  ) {
    this.ui = new SeaMapUi(els.canvas, spec, heightAt);
    this.pinPanel = new MapPinPanel(this.ui, els.canvas, pins => this.setAnnotations(spec.hints ?? [], pins), () => {
      this.seamark?.dismiss();
      this.candidates = null;
      this.ui.clearSelection();
      this.updateSelection();
    });
    el('mapListPanel')?.querySelector('.chart-drawer-content')?.insertAdjacentHTML('beforeend',
      `<h3 id="mapHintsH" hidden>${T.hints}</h3><ol id="mapHints" class="inclist" hidden></ol>`);
    el('mapLegendPanel')?.querySelector('.chart-symbols')?.insertAdjacentHTML('beforeend',
      `<li id="symHint" hidden><b aria-hidden="true">? ✉ ✓</b>${T.hints}</li>
       <li id="symPersonalPin" hidden><b aria-hidden="true">● ◆ ▲</b>${T.pins}</li>
       <li id="symDepthMark" hidden><b aria-hidden="true" style="color:#226d71">●</b> ${UNDERSEA_T.legend}</li>`);
    el('mapPinPanel')?.querySelector('.chart-drawer-content')?.insertAdjacentHTML('beforeend',
      `<h3 id="mapDepthsH" hidden>${UNDERSEA_T.mark}</h3><ol id="mapDepths" class="inclist" hidden></ol>
       <p id="mapDepthsEmpty" hidden>${UNDERSEA_T.markEmpty}</p>`);
    el('mapNow')?.insertAdjacentHTML('afterend','<p id="mapDepthNotice" class="chart-status" role="status" hidden></p>');
    window.addEventListener('storage',e=>{if(this.depthStore&&(!e.key||e.key.startsWith(this.depthStore.prefix)))this.refreshDepths();});
    this.ui.onSelect = selection => {
      this.candidates = null;
      if (selection) this.closeDrawers();
      this.updateSelection();
      this.onSelection?.(selection);
    };
    this.ui.onCandidates = selections => {
      this.candidates = selections;
      this.closeDrawers();
      this.updateSelection();
    };
    el('mapIn')?.addEventListener('click', () => this.ui.zoomBy(1.8));
    el('mapOut')?.addEventListener('click', () => this.ui.zoomBy(1 / 1.8));
    el('mapAll')?.addEventListener('click', () => this.ui.fitAllView());
    el('mapHere')?.addEventListener('click', () => this.ui.fitHereView());
    el('mapSelectionClose')?.addEventListener('click', () => this.closePanel());
    // 모바일에서 처음 카드의 지도 가림을 줄이고, 필요할 때 더 넓게 펼칠 수 있다.
    for (const [id, expandLabel, collapseLabel] of [
      ['mapSelectionExpand', MAP_T.chartUi.expandPlace, MAP_T.chartUi.collapsePlace],
      ['incSelectionExpand', MAP_T.chartUi.expandIsland, MAP_T.chartUi.collapseIsland],
    ]) {
      const button = el(id), panel = button?.closest('.chart-detail');
      button?.addEventListener('click', () => {
        const expanded = panel?.classList.toggle('expanded') ?? false;
        button.setAttribute('aria-expanded', String(expanded));
        button.setAttribute('aria-label', expanded ? collapseLabel : expandLabel);
      });
    }

    for (const id of ['mapSpots', 'mapPlaces', 'mapPorts', 'mapHints', 'mapPins', 'mapDepths', 'mapInfo']) {
      el(id)?.addEventListener('click', e => {
        const button = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-map-kind],button[data-map-action]');
        if (!button) return;
        const kind = button.dataset.mapKind as SeaSelection['kind'] | undefined;
        const target = kind === 'hint' ? this.spec.hints?.[Number(button.dataset.mapId)]?.id : button.dataset.mapId;
        if (kind && target) {
          if (this.select(kind, target, button.dataset.mapFocus !== 'false')) {
            el('mapSelectionClose')?.focus({ preventScroll: true });
          }
        }
        else if (button.dataset.mapAction === 'depth-delete' && target && this.selected?.kind==='depth' && this.selected.id===target) {
          if(this.depthStore?.remove(target)){
            this.refreshDepths();this.els.canvas.focus({preventScroll:true});
            const note=el('mapDepthNotice');
            if(note){note.hidden=false;note.textContent=UNDERSEA_T.deleteOK;window.clearTimeout(this.depthNoticeTimer);this.depthNoticeTimer=window.setTimeout(()=>{note.hidden=true;note.textContent='';},4000);}
          }
          else this.setText(el('mapDepthStatus'),UNDERSEA_T.deleteError);
        }
        else if (button.dataset.mapAction === 'journal' && target) this.onOpenJournal?.(target);
        else if (button.dataset.mapAction === 'card' && isCardId(target)) this.onOpenCard?.(target);
        else if (button.dataset.mapAction === 'game') this.onBackToGame?.();
        else if (button.dataset.mapAction === 'port-go' && target && !button.disabled && this.selected?.kind === 'port' && this.selected.id === target) this.onGoPort?.(target);
      });
    }
    // 한 탭 안의 범례·목록이 동시에 펼쳐지지 않게 하되 선택 ID와 지도 위치는 보존한다.
    document.querySelectorAll<HTMLDetailsElement>('#seaMap .chart-drawer').forEach(details => {
      details.addEventListener('toggle', () => {
        if (!details.open) return;
        document.querySelectorAll<HTMLDetailsElement>('#seaMap .chart-drawer[open]').forEach(other => {
          if (other !== details) other.open = false;
        });
      });
    });
    els.legend.innerHTML = MAPT.legend.map((l) => `<li><i data-cell="${l.cls}" style="background-color:${cellCss(l.cls)}"></i>${esc(l.label)}</li>`).join('');
    els.note.textContent = `${MAPT.hint} ${MAP_T.outsideTerrain}. ${MAPT.note}`;
    const shown = harborSymbols(spec.harbor);
    for (const [id, on] of [['symBreakwater', shown.breakwater], ['symLight', shown.light], ['symShelter', shown.shelter], ['symProposed', shown.proposed]] as const) {
      const li = el(id);
      if (li) li.hidden = !on;
    }
    const symPier = el('symPier');
    if (symPier) symPier.hidden = !spec.piers.length;
    const symPort = el('symPort');
    if (symPort) symPort.hidden = !spec.ports?.length;
    this.renderLists();
    this.updateSelection();
  }

  setPinRegion(region: string): void { this.pinPanel.setRegion(region); }

  setDepths(store:ChartDepths|null):void {
    this.depthStore=store;
    this.refreshDepths();
  }
  refreshDepths():void {
    this.depthStore?.refresh();
    const depths=this.depthStore?.list()??[];
    const enabled=!!this.depthStore;
    const legend = el('symDepthMark');if(legend)legend.hidden=!enabled;
    const title=el('mapDepthsH');if(title)title.hidden=!enabled;
    const list=el('mapDepths');if(list)list.hidden=!enabled||!depths.length;
    const empty=el('mapDepthsEmpty');if(empty)empty.hidden=!enabled||!!depths.length;
    if(JSON.stringify(depths)===JSON.stringify(this.spec.depths??[]))return;
    this.candidates=null;
    this.ui.setDepths(depths);
    this.renderAnnotations();this.updateSelection();
  }

  setSeamark(active: boolean, sample: SampleAtPress, shown: PositionShown): void {
    if (!active && !this.seamark) return;
    this.seamark ??= new MapSeamarkControls(this.ui, this.els.canvas, () => {
      this.pinPanel.cancel();
      this.closeDrawers();
      this.candidates = null;
      if (this.selected) this.ui.clearSelection();
      else this.updateSelection();
    });
    const changed = this.seamark.active !== active;
    this.seamark.configure(active, sample, shown);
    if (!changed) return;
    if (active && this.now) this.now = { lv: this.now.lv };
    this.updateTideHint();
  }

  confirmSeamark(): void { if (this.seamark?.active) this.seamark.reset(); }
  dismissSeamark(): void { this.seamark?.dismiss(); }

  setHints(hints: readonly MapHint[]): void {
    const visible = new Map(hints.filter(h => h.notes.length && Number.isFinite(h.x) && Number.isFinite(h.z)).map(h => [h.id, h]));
    const next = [...visible.values()];
    if (JSON.stringify(this.spec.hints ?? []) === JSON.stringify(next)) return;
    this.setAnnotations(next, this.spec.pins ?? []);
  }

  private setAnnotations(hints: readonly MapHint[], pins: readonly MapPin[]): void {
    this.candidates = null;
    this.ui.setAnnotations(hints, pins);
    this.renderAnnotations();
    this.updateSelection();
  }

  /** 게임의 관측 사진 판정과 같은 현재 권역의 모래톱 꼭대기 값을 받는다. */
  setJournal(journal: Journal, crest?: number): void {
    this.journal = journal;
    this.crest = typeof crest === 'number' && Number.isFinite(crest) ? crest : null;
    this.updateSelection();
  }

  /** Journal 변경 이벤트에서 계산한 지도용 파생 상태를 한 번만 받는다. */
  setRecordState(records: MapRecords): void {
    this.records = records;
    this.ui.setRecordState(records);
    this.updateListStates();
    this.updateSelection();
  }

  get selected(): SeaSelection | null { return this.ui.selected; }

  /** 검색·접근 가능한 목록은 지도에 실제 있는 ID로 선택한다. */
  select(kind: SeaSelection['kind'], id: string, focus = true): boolean {
    this.candidates = null;
    this.pinPanel.cancel();
    this.seamark?.dismiss();
    const ok = this.ui.select(kind, id, focus);
    if (ok) {
      this.closeDrawers();
      this.updateSelection();
    }
    return ok;
  }
  selectSpot(id: string): boolean { return this.select('spot', id); }
  cancelInteractions(): void { this.ui.cancelInteractions(); }

  /** 펼친 내부 패널을 먼저 닫는다. 지도 탭과 뷰포트는 바뀌지 않는다. */
  closePanel(): boolean {
    if (this.pinPanel.cancel(true)) return true;
    if (this.ui.onPlaceGuess && this.seamark?.dismiss(true)) return true;
    const d = document.querySelector<HTMLDetailsElement>('#mapSeaPane .chart-drawer[open]');
    if (d) {
      d.open = false;
      d.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
      return true;
    }
    if (this.candidates) {
      this.candidates = null;
      this.updateSelection();
      (this.selected ? el('mapSelectionClose') : this.els.canvas)?.focus({ preventScroll: true });
      return true;
    }
    if (this.selected) {
      this.ui.clearSelection();
      this.updateSelection();
      this.els.canvas.focus({ preventScroll: true });
      return true;
    }
    return false;
  }
  private closeDrawers(): void {
    document.querySelectorAll<HTMLDetailsElement>('#mapSeaPane .chart-drawer[open]').forEach(d => { d.open = false; });
  }

  /** 시트가 열려 있을 때 불러 그린다. 실제 물높이 변화는 카드를 다시 만들지 않고 텍스트만 갱신한다. */
  refresh(now: MapNow, rt: number): void {
    const { player } = chartFrame(now, !!this.seamark?.active);
    this.now = player ?? { lv: now.lv };
    this.nowRt = rt;
    this.setText(this.els.now, MAPT.now(now.lv, rt));
    this.ui.render(player, now.lv);
    this.updateTideHint();
  }

  private setText(node: HTMLElement | null, text: string): void {
    if (node && node.textContent !== text) node.textContent = text;
  }

  private item(selection: SeaSelection): PlaceItem | null {
    if(selection.kind==='depth') {
      const at=this.spec.depths?.findIndex(p=>p.id===selection.id)??-1;
      return at>=0?{...selection,name:UNDERSEA_T.markName(at)}:null;
    }
    if (selection.kind === 'pin') {
      const name = this.pinNames.get(selection.id);
      return name ? { ...selection, name } : null;
    }
    if (selection.kind === 'hint') {
      const h = this.spec.hints?.find(p => p.id === selection.id);
      if (!h) return null;
      return { ...selection, name: h.visited ? '✓ ' + h.name : h.spot ? '✉ ' + h.name : '? ' + h.clue };
    }
    if (selection.kind === 'port') {
      const port = this.spec.ports?.find(p => p.id === selection.id);
      return port ? { ...selection, name: port.name } : null;
    }
    const items = selection.kind === 'spot' ? this.spec.spots
      : selection.kind === 'bar' ? this.spec.bars : selection.kind === 'pier' ? this.spec.piers : this.spec.labels;
    const found = items.find(x => ('id' in x ? x.id ?? x.name : x.name) === selection.id);
    return found ? { ...selection, name: found.name } : null;
  }

  private renderLists(): void {
    const spots: PlaceItem[] = this.spec.spots.map(s => ({ kind: 'spot', id: s.id, name: s.name }));
    const bars: PlaceItem[] = this.spec.bars.map(b => ({ kind: 'bar', id: b.id, name: b.name }));
    const labels: PlaceItem[] = this.spec.labels
      .filter(l => !this.spec.bars.some(b => b.id === labelId(l)))
      .map(l => ({ kind: 'label', id: labelId(l), name: l.name }));
    const piers: PlaceItem[] = this.spec.piers.map(p => ({kind:'pier', id:p.id, name:p.name}));
    const places = [...labels, ...bars];
    const markup = (list: readonly PlaceItem[]) => list.map(item => `<li>${this.listButton(item)}</li>`).join('');
    this.els.spots.innerHTML = markup(spots);
    this.els.spots.hidden = !spots.length;
    const placesEl = el('mapPlaces');
    if (placesEl) { placesEl.innerHTML = markup(places) + (piers.length ? `<li class="pier-list-title">${PT.label}</li>` + markup(piers) : ''); placesEl.hidden = !places.length && !piers.length; }
    const ports: PlaceItem[] = (this.spec.ports ?? []).map(p => ({ kind: 'port', id: p.id, name: p.name }));
    const portList = el('mapPorts'), portTitle = el('mapPortsH');
    if (portList) { portList.innerHTML = markup(ports); portList.hidden = !ports.length; }
    if (portTitle) portTitle.hidden = !ports.length;
    const emptySpots = el('mapEmptySpots'), emptyPlaces = el('mapEmptyPlaces');
    if (emptySpots) emptySpots.hidden = !!spots.length;
    if (emptyPlaces) emptyPlaces.hidden = !!places.length || !!piers.length;
    this.renderAnnotations();
    this.updateListStates();
  }

  private renderAnnotations(): void {
    this.pinNames.clear();
    const counts = new Map<string, number>();
    for (const {color, id} of this.spec.pins ?? []) {
      const n = (counts.get(color) ?? 0) + 1;
      counts.set(color, n);
      this.pinNames.set(id, PIN_STYLE[color].shape + ' ' + T.name(T.colors[color], n));
    }
    for (const [kind, listId, legend, data] of [
      ['hint', 'mapHints', 'symHint', this.spec.hints],
      ['pin', 'mapPins', 'symPersonalPin', this.spec.pins],
      ['depth', 'mapDepths', '', this.spec.depths],
    ] as const) {
      const list = el(listId);
      if (!list) continue;
      list.innerHTML = (data ?? []).map(entry => {
        const item = this.item({kind, id: entry.id});
        return item ? `<li>${this.listButton(item)}</li>` : '';
      }).join('');
      list.hidden = !data?.length;
      if(kind !== 'depth')for (const node of [el(legend), el(listId + 'H')]) if (node) node.hidden = list.hidden;
    }
  }

  private notes(hint: MapHint): string {
    return hint.notes.map(n => `<span class="chart-note"><strong>${esc(n.author)}</strong>${esc(n.body)}</span>`).join('');
  }
  private listButton(item: PlaceItem, focus = true): string {
    // 새 목적지 ID에는 정답이 들어갈 수 있으므로 DOM에는 현재 목록의 번호만 쓴다.
    const hint = item.kind === 'hint' && this.spec.hints?.find(h => h.id === item.id);
    const target = hint ? String(this.spec.hints!.indexOf(hint)) : item.id;
    return `<button type="button" data-map-kind="${item.kind}" data-map-id="${esc(target)}" data-map-focus="${focus}" aria-current="false"><span class="nm">${esc(item.name)}</span><span class="small" data-map-record></span>${hint && focus ? this.notes(hint) : ''}</button>`;
  }
  private recordText(item: SeaSelection): string {
    if (item.kind === 'hint') return this.spec.hints?.find(h => h.id === item.id)?.visited ? VILLAGE_T.visited : '';
    if (item.kind === 'pin') return '';
    if (item.kind === 'depth') {
      const mark=this.spec.depths?.find(p=>p.id===item.id);
      if(!mark||!this.now)return '';
      const text=markDepthText(mark.bottom,this.now.lv);
      return text===UNDERSEA_T.markDry?text:`${text} m`;
    }
    if (item.kind === 'spot') {
      if(this.spec.spots.find(s=>s.id===item.id)?.guide)return DJ_ARCH_T.mapSheet01;
      switch (this.records.spots.get(item.id)) {
        case 'both': return D.complete;
        case 'low': return D.lowDone;
        case 'high': return D.highDone;
        default: return D.unshot;
      }
    }
    if (item.kind === 'pier') return PT.symbol;
    if (item.kind === 'port') return '';
    if (item.kind === 'bar') return this.records.bars.has(item.id) ? D.found : D.unfound;
    if (!isCardId(item.id)) return '';
    return this.records.visited.has(item.id) ? D.visited : D.unvisited;
  }
  private updateListStates(): void {
    document.querySelectorAll<HTMLButtonElement>('#mapSpots button[data-map-kind],#mapPlaces button[data-map-kind],#mapPorts button[data-map-kind],#mapHints button[data-map-kind],#mapPins button[data-map-kind],#mapDepths button[data-map-kind]').forEach(b => {
      const item = { kind: b.dataset.mapKind as SeaSelection['kind'], id: b.dataset.mapId! };
      if (item.kind === 'hint') item.id = this.spec.hints?.[Number(item.id)]?.id ?? '';
      const current = this.selected?.id === item.id && (this.selected.kind === item.kind || (item.kind === 'bar' && this.selected.kind === 'label'));
      b.setAttribute('aria-current', current ? 'true' : 'false');
      this.setText(b.querySelector<HTMLElement>('[data-map-record]'), this.recordText(item));
    });
  }
  private updateSelection(): void {
    this.updateListStates();
    const panel = el('mapSelection'), info = el('mapInfo');
    if (!panel || !info) return;
    if (this.candidates) {
      const list = this.candidates.map(s => this.item(s)).filter((x): x is PlaceItem => x !== null);
      if (list.length) {
        info.innerHTML = `<h3>${D.candidates}</h3><p>${D.choose}</p><ol class="inclist">${list.map(item => `<li>${this.listButton(item, false)}</li>`).join('')}</ol>`;
        panel.hidden = false;
        return;
      }
    }
    const selection = this.selected;
    const item = selection && this.item(selection);
    if (!item) {
      info.textContent = D.chooseMap;
      panel.hidden = true;
      panel.classList.remove('expanded');
      const button = el('mapSelectionExpand');
      button?.setAttribute('aria-expanded', 'false');
      button?.setAttribute('aria-label', MAP_T.chartUi.expandPlace);
      return;
    }
    // 같은 선착장 카드에 있는 초점과 스크롤은 물때 및 항해록 갱신 중 보존한다.
    if(item.kind==='depth') {
      const mark=this.spec.depths?.find(p=>p.id===item.id);
      if(!mark)return;
      // Mark remeasurement updates the saved fields; normal tide ticks update only the reading.
      const key=JSON.stringify(mark);
      if(info.firstElementChild?.getAttribute('data-depth-revision')!==key){
        info.innerHTML=`<h3 data-depth-revision="${esc(key)}">${UNDERSEA_T.mark}</h3><p id="mapDepthNow"></p><p>${esc(UNDERSEA_T.markClock(mark.clock))} ${esc(lowTideText(mark.bottom))}</p><p class="small">${MODEL_NOTE}</p><div class="chart-card-actions"><button type="button" class="btn" data-map-action="depth-delete" data-map-id="${esc(mark.id)}">${UNDERSEA_T.delete}</button></div><p id="mapDepthStatus" role="status"></p>`;
      }
    } else if (item.kind === 'pin') {
      const pin = this.spec.pins?.find(p => p.id === item.id);
      if (pin) this.pinPanel.showCard(info, pin, item.name);
    } else if (item.kind === 'hint') {
      const hint = this.spec.hints?.find(h => h.id === item.id);
      if (!hint) return;
      const destination = isCardId(hint.cardId)
        ? `<button type="button" class="btn" data-map-action="card" data-map-id="${esc(hint.cardId)}">${VILLAGE_T.onCard}</button>` : '';
      info.innerHTML = `<h3>${esc(item.name)}</h3>${this.notes(hint)}<p class="small">${T.explain}</p>
        <div class="chart-card-actions">${destination} <button type="button" class="btn" data-map-action="game">${D.game}</button></div>`;
    } else if (item.kind === 'port') {
      if (info.firstElementChild?.getAttribute('data-port-card') !== item.id) info.innerHTML = this.portCard(item);
    } else if (item.kind === 'pier') {
      if (info.firstElementChild?.getAttribute('data-pier-card') !== item.id) info.innerHTML = this.pierCard(item);
    } else {
      info.innerHTML = item.kind === 'spot' ? this.spotCard(item) : this.placeCard(item);
    }
    panel.hidden = false;
    this.updateTideHint();
  }

  private photoSlot(p: PhotoView | null, slot: 'low' | 'high', state?: 'low' | 'high' | 'both'): string {
    const name = slot === 'low' ? D.low : D.high;
    const record = p || state === slot || state === 'both';
    // 주소는 Journal이 만든 로컬 blob URL이며 별도로 저장하지 않는다.
    return `<figure>${p ? `<img src="${esc(p.url)}" alt="${D.photoAlt(name)}">` :  `<div class="chart-photo-empty">${D.absent}</div>`}<figcaption><strong>${name}</strong><br>${p ? D.photoMeta(esc(p.clock), fmtLevel(p.level)) : record ? D.recorded : D.unshot}</figcaption></figure>`;
  }
  private spotCard(item: PlaceItem): string {
    const guide=this.spec.spots.find(s=>s.id===item.id)?.guide;
    if(guide)return DJ_ARCH_T.mapSheet02(esc(item.name), esc(guide), D.game);
    const n = this.spec.spots.findIndex(s => s.id === item.id) + 1;
    const pair = this.journal?.pair(item.id);
    const state = this.records.spots.get(item.id);
    const status = pair?.low && pair.high ? D.complete : this.recordText(item);
    const delta = pair?.low && pair.high ? `<p>${D.delta(Math.abs(pair.high.level - pair.low.level).toFixed(1))}</p>` : '';
    const access = !SOIJAK_FEATURES.remaster ? '' : item.id === 'buoy-keunpulan'
      ? SOIJAK_MAP_T.spotCard_access
      : item.id === 'soijak-lookout' ? SOIJAK_MAP_T.spotCard_access_2 : '';
    return `<h3>${n}. ${esc(item.name)}</h3>${access}<p class="chart-record">${esc(status)}</p><div class="chart-photo-pair">${this.photoSlot(pair?.low ?? null, 'low', state)}${this.photoSlot(pair?.high ?? null, 'high', state)}</div>${delta}<p id="mapSpotTide"></p><p>${D.visit}</p><div class="chart-card-actions"><button type="button" class="btn" data-map-action="journal" data-map-id="${esc(item.id)}">${D.journal}</button> <button type="button" class="btn" data-map-action="game">${D.game}</button></div>`;
  }
  private placeCard(item: PlaceItem): string {
    const fact = isCardId(item.id) ? FACTS[item.id] : null;
    const label = this.spec.labels.find(l => labelId(l) === item.id);
    const bar = this.spec.bars.find(b => b.id === item.id);
    const grade = fact ? GRADE[fact.grade] : label?.noLanding ? GRADE[4] : null;
    const status = bar ? this.recordText({ id: item.id, kind: 'bar' }) : this.recordText(item);
    return `<h3>${esc(item.name)}</h3>${grade ? `<p><strong>${grade.mark} ${esc(grade.name)}</strong></p><p>${esc(grade.text)}</p>` : `<p>${D.unnamed}</p>`}${status ? `<p class="chart-record">${esc(status)}</p>` : ''}${bar ? '<p id="mapBarTide"></p>' : ''}<div class="chart-card-actions">${fact ? `<button type="button" class="btn" data-map-action="card" data-map-id="${esc(fact.id)}">${D.card}</button> ` : ''}<button type="button" class="btn" data-map-action="game">${D.game}</button></div>`;
  }
  private pierCard(item: PlaceItem): string {
    const pier = this.spec.piers.find(p => p.id === item.id);
    if (!pier) return '';
    const fact = isCardId(pier.cardId) ? FACTS[pier.cardId] : null;
    return `<h3 data-pier-card="${esc(pier.id)}">⚓ ${esc(item.name)}</h3><p>${fact ? esc(fact.name) : PT.practice}</p><p id="mapPierTide"></p><p id="mapPierOwnBoat" class="chart-record" hidden></p>
    <div class="pier-side-state"><strong>${sideName(-1)}</strong><span id="mapPierLeft">${PT.remoteUnknown}</span></div>
    <div class="pier-side-state"><strong>${sideName(1)}</strong><span id="mapPierRight">${PT.remoteUnknown}</span></div>
    <p>${PT.remoteHow}</p>
    <p class="small">${PT.note}</p>
    <div class="chart-card-actions">${fact ? `<button type="button" class="btn" data-map-action="card" data-map-id="${esc(fact.id)}">${D.card}</button> ` : ''}<button type="button" class="btn" data-map-action="game">${D.game}</button></div>`;
  }
  private portCard(item: PlaceItem): string {
    return `<h3 data-port-card="${esc(item.id)}" class="port-title">${ANCHOR_SVG}<span>${esc(item.name)}</span></h3><p id="mapPortDist"></p><p id="mapPortWhere" hidden></p><p id="mapPortNote" class="port-note"></p><div class="chart-card-actions"><button type="button" class="btn port-go" id="mapPortGo" data-map-action="port-go" data-map-id="${esc(item.id)}" aria-describedby="mapPortWhere mapPortNote" disabled>${PORT_T.go}</button> <button type="button" class="btn" data-map-action="game">${D.game}</button></div>`;
  }
  private updatePortCard(id: string): void {
    const view = portCardText(this.portPlan?.(id) ?? null);
    const distance = el('mapPortDist');
    const hide = !!this.seamark?.active;
    if (distance && distance.hidden !== hide) distance.hidden = hide;
    this.setText(distance, hide ? '' : view.dist);
    const where = el('mapPortWhere');
    this.setText(where, view.where);
    if (where) where.hidden = !view.where;
    const note = el('mapPortNote');
    this.setText(note, view.note);
    note?.classList.toggle('port-why', !view.ok);
    const button = el('mapPortGo') as HTMLButtonElement | null;
    if (button) button.disabled = !view.ok;
  }
  private updateTideHint(): void {
    if(this.now&&this.spec.depths?.length) {
      document.querySelectorAll<HTMLButtonElement>('#mapDepths button[data-map-kind="depth"]').forEach(b=>{
        this.setText(b.querySelector<HTMLElement>('[data-map-record]'),this.recordText({kind:'depth',id:b.dataset.mapId??''}));
      });
    }
    if (this.selected?.kind === 'port' && !this.candidates) { this.updatePortCard(this.selected.id); return; }
    if (!this.now || !this.selected || this.candidates) return;
    const selection = this.selected;
    if (selection.kind === 'depth') {
      const mark=this.spec.depths?.find(p=>p.id===selection.id);
      if(mark)this.setText(el('mapDepthNow'),currentDepthText(mark.bottom,this.now.lv));
    } else if (selection.kind === 'pier') {
      const pier = this.spec.piers.find(p => p.id === selection.id);
      if (!pier) return;
      this.setText(el('mapPierTide'), MAPT.now(this.now.lv,this.nowRt));
      this.setText(el('mapPierLeft'),pierSideSummary(pier.sides.find(s => s.side === -1),this.now.lv));
      this.setText(el('mapPierRight'),pierSideSummary(pier.sides.find(s => s.side === 1),this.now.lv));
      const m = 'pierMooring' in this.now ? this.now.pierMooring : null;
      const own = el('mapPierOwnBoat');
      if (own) {
        own.hidden = !m || m.pierId !== pier.id;
        if (own.hidden) this.setText(own, '');
        if (m && m.pierId === pier.id && 'x' in this.now) {
          const side = pier.sides.find(s => s.side === m.side);
          const ready = side?.enabled && this.now.lv >= side.minWater && this.now.lv <= side.maxWater;
          this.setText(own, PT.ownBoat(Math.hypot(this.now.x-m.foot.x,this.now.z-m.foot.z),sideName(m.side),ready ? PT.ownBoatReady : PT.ownBoatWait));
        }
      }
    } else if (selection.kind === 'spot') {
      const spot = this.spec.spots.find(s => s.id === selection.id);
      if (!spot||spot.guide) return;
      if (this.crest === null) return this.setText(el('mapSpotTide'), D.unknownTide);
      const th = thresholds(spot, this.crest);
      const kind = photoKind(this.now.lv, th);
      const nowText = kind === 'low' ? D.lowTide : kind === 'high' ? D.highTide : D.midTide;
      this.setText(el('mapSpotTide'), D.tide(nowText, fmtLevel(th.low), fmtLevel(th.high)));
    } else {
      const bar = this.spec.bars.find(b => b.id === selection.id);
      if (bar?.crest !== undefined) {
        const dry = this.now.lv <= bar.crest;
        this.setText(el('mapBarTide'), D.barTide(fmtLevel(this.now.lv), fmtLevel(bar.crest), dry));
      }
    }
  }

  /** 게임 좌표 → 캔버스 안 CSS 픽셀(시험용) */
  toPx(x: number, z: number): XZ { return this.ui.toPx(x, z); }
}
