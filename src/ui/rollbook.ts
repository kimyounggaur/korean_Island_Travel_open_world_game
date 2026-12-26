import { VILLAGE_COPY } from "./texts";
import { archipelagoRollbookSections, getRollbookSections, isMungapOptIn, type ArchipelagoRollbookOptions, type MungapRollbookOptions, type RollbookSection, type RollbookCard } from '../data/rollbook-content';
import type {LoopFlags} from '../ijak/loop-flags';
import { ROLLBOOK_T, LOOP_ACTION_T } from './texts';
import { pierDiagram } from './pier-diagrams';
import './rollbook.css';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const normalized = (s: string) => s.normalize('NFKC').toLocaleLowerCase('ko').trim();

/** 게임 초기화에 의존하지 않는다. WebGL을 사용할 수 없는 환경에서도 출항 전 롤북은 열 수 있다. */
export class Rollbook {
  readonly dialog = byId<HTMLDialogElement>('rollbook');
  private readonly input = byId<HTMLInputElement>('rbSearch');
  private readonly clear = byId<HTMLButtonElement>('rbClear');
  private readonly toc = byId<HTMLElement>('rbToc');
  private readonly content = byId<HTMLElement>('rbContent');
  private readonly scroll = byId<HTMLElement>('rbScroll');
  private readonly prev = byId<HTMLButtonElement>('rbPrev');
  private readonly next = byId<HTMLButtonElement>('rbNext');
  private readonly status = byId<HTMLElement>('rbStatus');
  private readonly closeButton = byId<HTMLButtonElement>('rbClose');
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly imageCache = new Map<string, Promise<string>>();
  private chapter = 0;
  private opener: HTMLElement | null = null;
  beforeOpen = () => {};
  onChange = () => {};

  private sections: readonly RollbookSection[];

  constructor(options: MungapRollbookOptions = { mungap: isMungapOptIn(location.search) }, loop?:LoopFlags) {
    const sections=getRollbookSections(options);
    const guidance=loop && [loop.board&&LOOP_ACTION_T.notes,loop.tides&&LOOP_ACTION_T.tide,
      loop.rest&&LOOP_ACTION_T.guide,loop.tabs&&LOOP_ACTION_T.tabs,
      loop.rewind&&VILLAGE_COPY.rollbook.text01,
      loop.asks&&VILLAGE_COPY.rollbook.text02,
      loop.look&&VILLAGE_COPY.rollbook.text03,
      loop.tunes&&VILLAGE_COPY.rollbook.text04].filter(Boolean).join(' ');
    this.sections=guidance ? sections.map(section=>section.id==='ijak-remaster'?{...section,
      cards:section.cards.map(card=>card.id==='ijak-walk'?{...card,body:card.body+' '+guidance}:card)
    }:section):sections;
    for (const id of ['bRollbook', 'stRollbook']) {
      const trigger = byId<HTMLButtonElement>(id);
      trigger.addEventListener('click', () => this.open(trigger));
    }
    this.closeButton.addEventListener('click', () => this.close());
    this.dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    this.dialog.addEventListener('close', () => {
      this.onChange();
      this.opener?.focus({ preventScroll: true });
      this.opener = null;
    });
    // 다이얼로그 바깥의 게임 단축키로 이벤트가 전달되지 않도록 한다.
    this.dialog.addEventListener('keydown', (e) => e.stopPropagation());
    this.sections.forEach((section, i) => {
      const b = el('button', 'rb-toc-item');
      b.dataset.sectionId = section.id;
      b.type = 'button';
      b.append(el('span', 'rb-toc-index', String(i + 1).padStart(2, '0')), el('span', '', section.title));
      b.addEventListener('click', () => this.select(i));
      this.buttons.push(b);
      this.toc.append(b);
    });
    this.input.addEventListener('input', () => this.render());
    this.clear.addEventListener('click', () => {
      this.input.value = '';
      this.render();
      this.input.focus();
    });
    this.prev.addEventListener('click', () => this.select(this.chapter - 1));
    this.next.addEventListener('click', () => this.select(this.chapter + 1));
  }

  /** The seven archipelago sections retain their identity and order. Swap
   * only their guidance after the in-game geometry validation finishes. */
  updateArchipelago(options:ArchipelagoRollbookOptions):void {
    const updated=new Map(archipelagoRollbookSections(options).map(s=>[s.id,s]));
    this.sections=this.sections.map(s=>updated.get(s.id)??s);
    if(this.isOpen)this.render();
  }

  get isOpen(): boolean { return this.dialog.open; }

  open(trigger: HTMLElement): void {
    if (this.isOpen) return;
    this.beforeOpen();
    this.opener = trigger;
    this.dialog.showModal();
    this.render();
    this.closeButton.focus({ preventScroll: true });
    this.onChange();
  }

  openChapter(trigger: HTMLElement, sectionId: string, cardId: string): void {
    const i = this.sections.findIndex(section => section.id === sectionId);
    if (i < 0 || !this.sections[i].cards.some(card => card.id === cardId)) return;
    this.chapter = i;
    this.input.value = '';
    if (this.isOpen) this.render();
    else this.open(trigger);
    const card = this.content.querySelector<HTMLElement>(`img[data-filename="${cardId}.webp"]`)?.closest('article');
    card?.scrollIntoView({ block: 'nearest' });
    card?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.dialog.close();
    // close 이벤트는 브라우저가 다음 프레임에 전달할 수도 있으므로 즉시 잠금 해제를 알린다.
    this.onChange();
  }

  private select(i: number): void {
    if (i < 0 || i >= this.sections.length) return;
    this.chapter = i;
    this.input.value = '';
    this.render();
  }

  /** fetch를 사용하여 단일 파일 오프라인 버전에서도 같은 이미지를 열 수 있게 한다. */
  private imageUrl(filename: string): Promise<string> {
    let pending = this.imageCache.get(filename);
    if (!pending) {
      pending = fetch(`${import.meta.env.BASE_URL}rollbook/${filename}`)
        .then((res) => {
          if (!res.ok) throw new Error(ROLLBOOK_T.imageFailed);
          return res.blob();
        })
        .then((blob) => URL.createObjectURL(blob))
        .catch((err: unknown) => {
          this.imageCache.delete(filename);
          throw err;
        });
      this.imageCache.set(filename, pending);
    }
    return pending;
  }

  private renderCard(card: RollbookCard): HTMLElement {
    const item = el('article', 'rb-card');
    item.tabIndex = 0;  // 키보드로 모든 설명 카드를 순회하며 읽는다.
    const fig = el('figure', 'rb-figure');
    const img = el('img');
    img.alt = card.alt;
    img.dataset.filename = card.image;
    img.decoding = 'async';
    img.width = 512;
    img.height = 1024;
    // 삽화가 불러오지 못하더라도 대체 설명과 본문은 그대로 표시한다.
    const fallback = el('div', 'rb-image-fallback', card.alt);
    fallback.hidden = true;
    const failImage = () => { img.hidden = true; fallback.hidden = false; };
    img.addEventListener('error', failImage, { once: true });
    void this.imageUrl(card.image).then((src) => { img.src = src; }).catch(failImage);
    fig.append(img, fallback, el('figcaption', '', card.caption));
    const text = el('div', 'rb-card-text');
    text.append(el('h3', '', card.title), el('p', '', card.body));
    const diagram = pierDiagram(card.id);
    if (diagram) text.append(diagram);
    item.append(fig, text);
    return item;
  }

  private render(): void {
    const q = normalized(this.input.value);
    const terms = q.split(/\s+/).filter(Boolean);
    this.clear.hidden = !q;
    this.buttons.forEach((b, i) => {
      if (!q && i === this.chapter) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    this.content.replaceChildren();
    this.scroll.scrollTop = 0;
    const chapter = this.sections[this.chapter]!;
    this.prev.disabled = !!q || this.chapter === 0;
    this.next.disabled = !!q || this.chapter === this.sections.length - 1;
    if (!q) {
      const heading = el('div', 'rb-section-heading');
      heading.append(el('h3', '', chapter.title), el('p', '', chapter.summary));
      const grid = el('div', 'rb-grid');
      chapter.cards.forEach((card) => grid.append(this.renderCard(card)));
      this.content.append(heading, grid);
      this.status.textContent = ROLLBOOK_T.chapter(this.chapter + 1, this.sections.length);
      return;
    }
    let total = 0;
    const title = el('h3', 'rb-results-title', ROLLBOOK_T.results);
    this.content.append(title);
    for (const section of this.sections) {
      const matches = section.cards.filter((card) => {
        const hay = normalized([section.title, section.summary, card.title, card.caption, card.body, card.alt].join(' '));
        return terms.every((term) => hay.includes(term));
      });
      if (!matches.length) continue;
      total += matches.length;
      const heading = el('h4', 'rb-result-chapter', section.title);
      const grid = el('div', 'rb-grid');
      matches.forEach((card) => grid.append(this.renderCard(card)));
      this.content.append(heading, grid);
    }
    if (!total) this.content.append(el('p', 'rb-empty', ROLLBOOK_T.noResults));
    this.status.textContent = ROLLBOOK_T.resultCount(total);
  }
}
