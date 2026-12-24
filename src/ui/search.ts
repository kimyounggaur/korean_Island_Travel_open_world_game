import { SEARCH_T as T, DJ_PERSONAL_T } from './texts';
import { buildSearchIndex, searchEntries, type SearchEntry, type SearchKind, type MungapSearchContext, type VillageSearchFeatures, type TaskSearchEntry, type BookSearchEntry } from '../data/search-index';
import type { RegistryFile } from '../data/island-registry';
import type { ChartFile } from '../data/incheon-chart';
import type { IslandsFile } from '../data/islands';
import type { HintId } from '../journal/record-box';
import { revealed, type VillageContext } from '../village/notes';
import type { Journal } from '../journal/journal';
import type { ObsSpot } from '../photo/flow';
import type { PortalFile } from '../data/island-portal';
import type { MapPier } from './sea-map';
import type { SailingFeatures } from '../play/sailing-features';
import type { UnderseaFeatures } from '../play/undersea';
import type { DepthMark } from './chart-depths';
import { isMungapOptIn } from '../data/rollbook-content';
import type { NeighborItem } from '../data/neighbors';
import './search.css';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag); if(cls) n.className=cls; if(text) n.textContent=text; return n;
};
type Filter = 'all' | SearchKind;
const filters: readonly Filter[] = ['all','rollbook','island','neighbor','card','pier','observation','journal'];

function actionLabel(entry: SearchEntry): string {
  switch (entry.kind) {
    case 'rollbook': return T.book;
    case 'island': return entry.hasPoint ? T.map : T.listOnly;
    case 'neighbor': return T.neighborOpen;
    case 'card': return T.cardOpen;
    case 'journal': return entry.villageHint ? T.localMap : T.journalOpen;
    case 'pier': return T.localMap;
    case 'observation': return T.localMap;
  }
}

export class UnifiedSearch {
  readonly dialog = $<HTMLDialogElement>('globalSearch');
  private readonly input = $<HTMLInputElement>('searchInput');
  private readonly results = $<HTMLElement>('searchResults');
  private readonly status = $<HTMLElement>('searchStatus');
  private readonly filters = $<HTMLElement>('searchFilters');
  private readonly more = $<HTMLButtonElement>('searchMore');
  private kind: Filter = 'all';
  private visible = 30;
  private entries: SearchEntry[] = [];
  private archRecords: SearchEntry[] = [];
  private archSerial = 0;
  private opener: HTMLElement | null = null;
  private composing = false;
  private buttons = new Map<Filter, HTMLButtonElement>();
  beforeOpen = () => {};
  onChange = () => {};
  onSelect: (entry: SearchEntry, back?:()=>void) => void = () => {};
  /** 실제 저장 상태 제공. 기본값은 명시적 선상 체험판의 설명만 허용한다. */
  getMungapContext: () => MungapSearchContext = () => ({enabled: isMungapOptIn(location.search)});
  getVillageContext: () => VillageContext | undefined = () => undefined;
  getVillageFeatures:()=>VillageSearchFeatures|undefined=()=>undefined;
  getTaskEntries:()=>readonly TaskSearchEntry[]=()=>[];
  getBookEntries:()=>readonly BookSearchEntry[]=()=>[];
  onVillageHint?: (id: HintId) => void;
  /** 검색에서 받은 답례를 읽기만 한다. 항해/발송/확인 이벤트를 만들지 않는다. */
  onMungapReply: ((entry: SearchEntry) => void) | null = null;
  getData: () => {
    registry: RegistryFile;
    chart: ChartFile;
    islands: IslandsFile;
    journal: Journal | null;
    spots: readonly ObsSpot[];
    portal?: PortalFile | null;
    piers?: readonly MapPier[];
    neighbors?: readonly NeighborItem[];
    sailing?: SailingFeatures;
    depths?: readonly DepthMark[];
    undersea?: UnderseaFeatures;
  } = () => { throw new Error('missing data'); };
  canSelect: (entry: SearchEntry) => boolean = () => true;

  constructor() {
    for(const id of ['bSearch','stSearch']) { const b=$<HTMLButtonElement>(id);b.addEventListener('click',()=>this.open(b)); }
    $<HTMLButtonElement>('searchClose').addEventListener('click',()=>this.close());
    this.dialog.addEventListener('cancel', e=>{e.preventDefault();if(!this.composing)this.close()});
    this.dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if (e.key === 'Escape' && !e.isComposing && !this.composing) { e.preventDefault(); this.close(); }
    });
    this.input.addEventListener('compositionstart',()=>this.composing=true);
    this.input.addEventListener('compositionend',()=>{this.composing=false;this.visible=30;this.render()});
    this.input.addEventListener('input',()=>{if(!this.composing){this.visible=30;this.render()}});
    this.more.addEventListener('click',()=>{this.visible+=30;this.render()});
    for(const f of filters) {
      const b=node('button','gs-filter',T[f]); b.type='button'; b.addEventListener('click',()=>{this.kind=f;this.visible=30;this.render()});
      this.buttons.set(f,b);this.filters.append(b);
    }
  }
  get isOpen(): boolean {return this.dialog.open}
  open(trigger: HTMLElement): void {
    if(this.isOpen) return;
    this.beforeOpen();
    this.opener=trigger;
    this.archRecords=[];
    this.index();
    const hasNeighbors = this.entries.some(entry => entry.kind === 'neighbor');
    this.buttons.get('neighbor')!.hidden = !hasNeighbors;
    if (!hasNeighbors && this.kind === 'neighbor') {
      this.kind = 'all';
      this.visible = 30;
    }
    this.dialog.showModal();
    this.render();
    this.input.focus({preventScroll:true});
    this.onChange();
    void this.refreshPersonal();
  }
  private async refreshPersonal(){
    const serial=++this.archSerial,journal=this.getData().journal;
    if(!journal||!this.getMungapContext().archipelago?.enabled)return;
    try{const [read,{personalArchipelagoEntries}]=await Promise.all([journal.loadArchipelago(),import('../archipelago/search-records')]);if(!this.isOpen||serial!==this.archSerial)return;this.archRecords=personalArchipelagoEntries(read);this.index();this.render();}
    catch{if(this.isOpen&&serial===this.archSerial){this.archRecords=[];this.index();this.render();}}
  }
  private index(): void {
    const data=this.getData();
    this.entries=buildSearchIndex(data.registry,data.chart,data.islands,data.journal,data.spots,data.portal,
      data.piers,data.neighbors,this.getMungapContext(),this.getVillageContext(),this.getVillageFeatures(),this.getBookEntries(),this.getTaskEntries(),data.sailing,data.depths,data.undersea);
    if(this.getMungapContext().archipelago?.enabled)this.entries.push(...this.archRecords);
  }
  refreshVillage(): void {
    if (!this.isOpen) return;
    this.index();
    this.render();
  }
  close(restoreFocus = true): void {
    if(!this.isOpen) return;
    const opener = this.opener;
    this.opener = null;
    this.composing = false;
    this.archSerial++;this.archRecords=[];
    this.dialog.close();
    this.onChange();
    if (restoreFocus) opener?.focus({preventScroll:true});
  }
  private returnToResult(entry:SearchEntry):()=>void {
    const {opener,kind,visible}=this,query=this.input.value;
    const scroller=this.results.closest<HTMLElement>('.gs-main');
    const scrollTop=scroller?.scrollTop??0;
    return ()=>{
      if(!opener?.isConnected||this.isOpen)return;
      this.input.value=query;this.kind=kind;this.visible=visible;
      this.open(opener);
      const result=Array.from(this.results.querySelectorAll<HTMLButtonElement>('button.gs-action'))
        .find(b=>b.dataset.id===entry.id&&b.dataset.kind===entry.kind);
      if(scroller)scroller.scrollTop=scrollTop;
      if(result&&!result.disabled)result.focus({preventScroll:true});
    };
  }
  private render(): void {
    for(const [f,b] of this.buttons) b.setAttribute('aria-pressed',String(f===this.kind));
    const query=this.input.value.trim();
    const found=searchEntries(this.entries,query,this.kind);
    this.status.textContent=!query ? T.empty : found.length ? T.count(found.length) : T.none;
    this.results.replaceChildren();
    this.more.hidden=found.length<=this.visible;
    for(const entry of found.slice(0,this.visible)) {
      const card=node('article','gs-result');
      const top=node('div','gs-result-head');
      top.append(node('span','gs-kind',T[entry.kind]),node('h3','',entry.title));
      const description = entry.kind === 'neighbor' && !entry.hasPoint
        ? [entry.description, T.neighborListOnly].join(' · ')
        : entry.description;
      card.append(top,node('p','gs-description',description));
      if(entry.kind==='rollbook') {
        const excerpt=entry.text.split(' ').slice(-24).join(' ');
        card.append(node('p','gs-excerpt',excerpt));
      }
      const button=node('button','gs-action');
      button.type='button'; button.dataset.kind=entry.kind;button.dataset.id=entry.id;
      const ready=this.canSelect(entry) && (!entry.mungapReply || !!this.onMungapReply) && (!entry.villageHint || !!this.onVillageHint);
      button.textContent=ready?(entry.archipelagoRef?DJ_PERSONAL_T.view:actionLabel(entry)):T.beforeStart;button.disabled=!ready;
      button.addEventListener('click', () => {
        if (!this.canSelect(entry)) return;
        if(entry.archipelagoRef){
          const ref=entry.archipelagoRef;
          button.disabled=true;
          void (async()=>{
            try{
              const [read,{resolveSource}]=await Promise.all([this.getData().journal?.loadArchipelago(),import('../archipelago/references')]);
              if(!this.isOpen||!button.isConnected)return;
              if(!read||!resolveSource(read,ref)){await this.refreshPersonal();return;}
              const {piece}=await import('../archipelago/cabin');
              if(!this.isOpen||!button.isConnected)return;
              card.querySelector('.gs-personal-preview')?.remove();
              const v=node('div','gs-personal-preview');v.append(piece(read,ref));card.append(v);
            }catch{if(this.isOpen&&button.isConnected)card.append(node('p','gs-description',DJ_PERSONAL_T.error));}
            finally{if(button.isConnected)button.disabled=false;}
          })();
          return;
        }
        if (entry.villageHint) {
          const context = this.getVillageContext();
          if (!this.onVillageHint || !context || !revealed(context).has(entry.villageHint)) {
            this.refreshVillage();
            return;
          }
          this.close(false); this.onVillageHint(entry.villageHint);
          return;
        }
        if (entry.mungapReply) {
          // 검색을 연 뒤 다른 탭에서 삭제되었을 때 낡은 답례를 열지 않는다.
          const context = this.getMungapContext();
          if (!this.onMungapReply || !context.enabled || !context.benchReplySeen) {
            this.entries = this.entries.filter(item => item.id !== entry.id || !item.mungapReply);
            this.render();
            return;
          }
          this.close(false); this.onMungapReply(entry);
          return;
        }
        const drillDown=entry.kind==='journal' && /^village-(task|book)-/.test(entry.id);
        if(drillDown) {
          this.index();
          if(!this.entries.some(e=>e.kind===entry.kind&&e.id===entry.id)){this.render();return;}
        }
        const back=drillDown?this.returnToResult(entry):undefined;
        this.close(false); this.onSelect(entry,back);
      });
      card.append(button);this.results.append(card);
    }
  }
}
