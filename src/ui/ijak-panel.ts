import type { Journal, PhotoView } from '../journal/journal';
import type { IjakDisplay } from '../ijak/memory';
import { availablePhotos, defaultDisplay, hasPair, makeDisplay, pairDisplay, resolveDisplay } from '../ijak/exhibit';
import { IJAK_PANEL_T as T, LOOP_ACTION_T, ROUTE_T, UNDERSEA_PAIR_T as UT } from './texts';
import './ijak.css';

export interface TalkOption { id: string; name: string; select: () => void }
type IjakMode = 'music' | 'exhibit' | 'talk';
export type IjakAction = 'ask-haneul' | 'ask-yeonok' | 'ask-doyun' | 'ask-chorong' | 'ask-lamp' | 'music' | 'exhibit' | 'sit' | 'stand' | 'replay' | 'buoy' | 'map' | 'talk' | 'rest' | 'board' | 'rewind';
export interface IjakActionView { id: IjakAction; label: string; target?:string; disabled?:boolean }
type Result = boolean | void | Promise<boolean | void>;
export interface IjakPanelHooks {
  onOpenChange: (open: boolean) => void;
  onAction: (action: IjakAction) => void;
  onHit: (key: number) => boolean | void;
  onPreview: () => void;
  onRestart: () => void;
  onSave: () => Result;
  onDisplay: (display: IjakDisplay) => Result;
  onClearGreeting?: () => Result;
  onReplay?: () => void;
}
const NOTES = [
  { name: T.do, mark: '━', color: '#d96756', pattern: T.doPattern },
  { name: T.re, mark: '≈', color: '#e59342', pattern: T.rePattern },
  { name: T.mi, mark: '•••', color: '#eac854', pattern: T.miPattern },
  { name: T.sol, mark: '✳', color: '#94b85f', pattern: T.solPattern },
  { name: T.la, mark: '╱╱╱╱╱', color: '#379b9a', pattern: T.laPattern },
] as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function button(id: string, text: string, action?: () => void, cls = 'ijak-btn'): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  if (id) b.id = id;
  if (action) b.addEventListener('click', action);
  return b;
}
function pad(key: number, interactive = false): HTMLElement {
  const note = NOTES[key - 1];
  const b = interactive ? button('', '', undefined, 'ijak-pad') : el('span', 'ijak-chip');
  b.style.setProperty('--pad-color', note?.color ?? '#8a8879');
  const mark = el('span', 'ijak-mark', note?.mark ?? '·');
  mark.setAttribute('aria-hidden', 'true');
  if (interactive) {
    (b as HTMLButtonElement).dataset.note = String(key);
    b.append(el('span', 'ijak-pad-name', String(key) + ' ' + note.name), mark);
    b.setAttribute('aria-label', String(key) + ' ' + note.name + ' · ' + note.pattern);
  } else {
    b.append(el('span', 'ijak-chip-name', note ? String(key) + ' ' + note.name : T.emptyNote), mark);
  }
  return b;
}

/** 음악 자동 답례는 개별 음마다 화면 읽기 프로그램을 깨우지 않는다. */
export function greetingSummary(keys: readonly number[], gaps: readonly number[]): string {
  const names: string[] = [];
  keys.slice(0, 5).forEach((key, i) => {
    const name = NOTES[key - 1]?.name;
    if (!name) return;
    if (i && (gaps[i] ?? 0) >= 800) names.push(T.pause);
    names.push(name);
  });
  return names.join(', ');
}
function drawing(tide: 'high' | 'low'): SVGSVGElement {
  // 원본 그림은 사진의 대체물이다. 밀물 그림과 썰물 그림 모두 같은 시선을 사용한다.
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 240 140');
  svg.setAttribute('aria-hidden', 'true');
  const shape = (tag: string, attrs: Record<string, string>) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.appendChild(n);
  };
  shape('rect', {width:'240',height:'140',fill:'#f0e3c8'});
  shape('path',{d:'M0 61 Q30 39 63 55 Q89 42 123 61 M155 62 Q187 48 240 59',fill:'none',stroke:'#6b7c71','stroke-width':'2.5','stroke-linejoin':'round'});
  shape('path',{d:'M0 65H240V140H0Z',fill:'#8daca8',opacity:'.58'});
  for (let i = 0; i < 7; i++) {
    const y = 75 + i * 9;
    shape('path',{d:`M${12+i*4} ${y} Q54 ${y-3} 104 ${y} T${225-i*3} ${y}`,fill:'none',stroke:'#577c7d',opacity:'.46','stroke-width':'1'});
  }
  if (tide === 'low') {
    shape('path',{d:'M12 116Q48 107 80 96Q136 85 193 106L230 113Q178 119 138 123Q63 131 12 116Z',fill:'#e5cf9f',stroke:'#957753','stroke-width':'1.5'});
    shape('path',{d:'M48 114Q92 100 148 110M99 119Q150 107 193 113',fill:'none',stroke:'#9b805b','stroke-width':'1'});
  }
  shape('circle',{cx:'176',cy:'87',r:'2.5',fill:'#b76647'});
  shape('path',{d:'M176 87V79L180 77',fill:'none',stroke:'#604d32','stroke-width':'1.5'});
  return svg;
}

/** 대이작도 전용 조작. 위치와 물때의 판정은 호출부에서 하고 이 화면에서는 조작과 초점만 관리한다. */
export class IjakPanel {
  private readonly context = el('div', 'ijak-context');
  private readonly reply = el('aside', 'ijak-reply');
  private readonly dialog = el('dialog', 'ijak-dialog');
  private readonly header = el('header', 'ijak-head');
  private readonly title = el('h2');
  private readonly contents = el('div', 'ijak-content');
  private readonly notice = el('p', 'ijak-notice');
  private readonly closeButton: HTMLButtonElement;
  private menu: HTMLDialogElement | null = null;
  private trigger: HTMLButtonElement | null = null;
  get menuOpen():boolean { return !!this.menu?.open; }
  closeMenu(restore=true):void {
    const m=this.menu;
    if(!m) return;
    this.menu=null;
    m.close();
    m.remove();
    this.trigger?.setAttribute('aria-expanded','false');
    this.hooks.onOpenChange(false);
    if(restore) this.trigger?.focus({preventScroll:true});
  }
  private showMenu(actions:readonly IjakActionView[]):void {
    if(!this.trigger || this.menu) return;
    const m=this.menu=el('dialog','ijak-more');
    m.id='ijak-more';
    m.setAttribute('aria-label',LOOP_ACTION_T.more);
    m.append(...actions.map(x=>this.makeAction(x)));
    m.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();this.closeMenu();}
    });
    m.addEventListener('cancel',e=>{e.preventDefault();this.closeMenu();});
    m.addEventListener('click',e=>{ if(e.target===m) this.closeMenu(); });
    document.body.append(m);
    const anchor=this.context.getBoundingClientRect();
    m.style.bottom=(innerHeight-anchor.top+5)+'px';
    m.style.maxHeight=Math.max(48,anchor.top-12)+'px';
    this.trigger.setAttribute('aria-expanded','true');
    m.showModal();
    this.hooks.onOpenChange(true);
    m.querySelector('button')?.focus({preventScroll:true});
  }
  private makeAction(a:IjakActionView):HTMLButtonElement {
    const b=button('',a.label,()=>{
      if(b.disabled || !b.isConnected) return;
      if(this.menuOpen) this.closeMenu();
      else b.focus({preventScroll:true});
      this.hooks.onAction(a.id);
    },'ijak-context-btn');
    b.dataset.action=a.id;
    if(a.target) b.dataset.target=a.target;
    b.disabled=!!a.disabled;
    return b;
  }
  private actionKey = '';
  private opener: HTMLElement | null = null;
  private openerAction: IjakAction | null = null;
  private mode: IjakMode | null = null;
  private talkBack?: () => void;
  private generation = 0;
  private busy = false;
  private saved = false;
  private keys: readonly number[] = [];
  private confirm: 'replace' | 'erase' | null = null;
  private sequence: HTMLElement | null = null;
  private save: HTMLButtonElement | null = null;
  private preview: HTMLButtonElement | null = null;
  private restart: HTMLButtonElement | null = null;
  private confirmBox: HTMLElement | null = null;
  private lastPointer: number | null = null;
  private tapTimer: ReturnType<typeof setTimeout> | null = null;
  private exhibitJournal: Journal | null = null;
  private display: IjakDisplay | null = null;
  private exhibitPreview: HTMLElement | null = null;
  private exhibitChoices: HTMLElement | null = null;
  private exhibitTabs: HTMLElement | null = null;
  private tab: 'sketch' | 'photo' | 'pair' = 'sketch';
  private replyActive = false;
  private replyKeys: number[] = [];

  constructor(private readonly hooks: IjakPanelHooks) {
    this.context.id = 'ijak-context';
    this.context.hidden = true;
    this.context.setAttribute('role', 'group');
    this.context.setAttribute('aria-label', T.actions);
    this.reply.id = 'ijak-reply';
    this.reply.hidden = true;
    this.reply.setAttribute('aria-label', T.reply);
    this.dialog.id = 'ijak-panel';
    this.title.id = 'ijak-title';
    this.dialog.setAttribute('aria-labelledby', this.title.id);
    this.notice.setAttribute('role', 'status');
    this.notice.id = 'ijak-notice';
    this.closeButton = button('ijak-close', T.close, () => this.close(), 'ijak-btn ijak-close');
    this.header.append(this.title, this.closeButton);
    this.dialog.append(this.header, this.contents, this.notice);
    this.dialog.addEventListener('cancel', e => { e.preventDefault(); this.close(); });
    this.dialog.addEventListener('keydown', e => this.onKey(e));
    // 게임 전역의 입력 처리에 keyup이 전달되어 누른 방향키를 정상적으로 놓게 한다.
    this.dialog.addEventListener('close', () => {
      if (!this.dialog.open && this.mode !== null) this.finishClose(true);
    });
    document.body.append(this.context, this.reply, this.dialog);
  }

  get isOpen(): boolean { return this.dialog.open; }
  get currentMode(): IjakMode | null { return this.mode; }

  setActions(actions: readonly IjakActionView[]): void {
    const sig = JSON.stringify(actions);
    if (sig !== this.actionKey) {
      this.actionKey = sig;
      const focus = document.activeElement instanceof HTMLElement && this.context.contains(document.activeElement) ? document.activeElement.dataset.action : null;
      this.closeMenu(false);
      this.trigger=null;
      const overflow=actions.length>4;
      this.context.replaceChildren(...(overflow?actions.slice(0,3):actions).map(a=>this.makeAction(a)));
      if(overflow){
        const more=this.trigger=button('',LOOP_ACTION_T.more,()=>this.showMenu(actions.slice(3)),'ijak-context-btn');
        more.dataset.action='more';
        more.setAttribute('aria-controls','ijak-more');
        more.setAttribute('aria-expanded','false');
        this.context.append(more);
      }
      if (focus) Array.from(this.context.querySelectorAll<HTMLButtonElement>('button')).find(b => b.dataset.action === focus)?.focus({preventScroll:true});
    }
    this.context.hidden = !actions.length || this.isOpen || this.replyActive;
  }
  private updateContext(): void {
    this.context.hidden = !this.context.childElementCount || this.isOpen || this.replyActive;
  }
  setNotice(message: string): void { this.notice.textContent = message; }

  private open(mode: IjakMode, title: string): void {
    if (this.isOpen) this.close(false);
    this.cancelReply();
    this.mode = mode;
    this.title.textContent = title;
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.openerAction = this.opener?.dataset.action as IjakAction | null || null;
    this.generation++;
    this.busy = false;
    this.notice.textContent = '';
    this.dialog.showModal();
    this.updateContext();
    this.closeButton.focus({preventScroll:true});
    this.hooks.onOpenChange(true);
  }
  close(restoreFocus = true): void {
    if (!this.isOpen && this.mode === null) return;
    if (this.isOpen) this.dialog.close();
    this.finishClose(restoreFocus);
  }
  private finishClose(restoreFocus: boolean): void {
    if (!this.mode) return;
    const opener = this.opener;
    const action = this.openerAction;
    this.mode = null;
    this.talkBack = undefined;
    this.cancelReply();
    this.opener = null;
    this.openerAction = null;
    this.lastPointer = null;
    this.generation++;
    this.busy = false;
    this.dialog.removeAttribute('aria-busy');
    this.clearTap();
    this.confirm = null;
    this.exhibitJournal = null;
    this.display = null;
    this.exhibitPreview = null;
    this.exhibitChoices = null;
    this.exhibitTabs = null;
    this.sequence = null;
    this.save = null;
    this.preview = null;
    this.restart = null;
    this.confirmBox = null;
    this.contents.replaceChildren();
    this.notice.textContent = '';
    this.updateContext();
    this.hooks.onOpenChange(false);
    if (restoreFocus) {
      const fallback = Array.from(this.context.querySelectorAll<HTMLButtonElement>('button')).find(b => b.dataset.action === action);
      const target = opener?.isConnected && opener.getClientRects().length ? opener : fallback;
      target?.focus({preventScroll:true});
    }
  }

  /** Keep one dialog and the original opener while going from topics to an answer. */
  showTalk(title: string, intro: string, topics: readonly TalkOption[], back?: () => void): void {
    if (this.mode !== 'talk') this.open('talk', title);
    this.title.textContent = title;
    this.talkBack = back;
    const line = el('p', topics.length ? 'ijak-intro' : 'route-answer', intro);
    line.tabIndex = -1;
    line.id = 'ijak-talk-line';
    const choices = el('div', 'route-choices');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-labelledby', line.id);
    for (const topic of topics) {
      const b = button('ijak-' + topic.id, topic.name, () => {
        if (b.isConnected && this.mode === 'talk') topic.select();
      });
      choices.append(b);
    }
    if (back) choices.append(button('ijak-talk-back', ROUTE_T.back, () => this.talkBack?.(), 'ijak-link'));
    this.contents.replaceChildren(line, choices);
    this.dialog.scrollTop = 0;
    if (topics.length) choices.querySelector('button')?.focus({preventScroll:true});
    else line.focus({preventScroll:true});
  }

  openMusic({ saved = false }: {saved?: boolean} = {}): void {
    this.open('music', T.musicTitle);
    this.saved = saved;
    this.keys = [];
    this.confirm = null;
    const intro = el('p', 'ijak-intro', T.musicIntro);
    this.sequence = el('div', 'ijak-sequence');
    this.sequence.id = 'ijak-note-sequence';
    this.sequence.setAttribute('role','group');
    this.sequence.setAttribute('aria-label',T.noteSequence);
    const pads = el('div', 'ijak-pads');
    pads.setAttribute('role','group');
    pads.setAttribute('aria-label',T.fivePads);
    for (let i = 1; i <= 5; i++) {
      const b = pad(i, true) as HTMLButtonElement;
      b.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        // 터치/마우스 모두 첫 누름에서 바로 소리를 냅니다. 뒤따르는 합성 click은 소비합니다.
        this.lastPointer = i;
        e.preventDefault();
        this.hit(i);
      });
      b.addEventListener('pointercancel', () => { if (this.lastPointer === i) this.lastPointer = null; });
      b.addEventListener('click', e => {
        // 클릭이 늦게 도착해도 누른 시간이 길었다는 이유로 새 타격을 만들지 않는다.
        if (e.detail > 0 || this.lastPointer === i) { this.lastPointer = null; return; }
        this.lastPointer = null;
        this.hit(i);
      });
      pads.appendChild(b);
    }
    const controls = el('div', 'ijak-controls');
    this.preview = button('ijak-preview',T.preview,() => { if (!this.busy && this.keys.length) this.hooks.onPreview(); });
    this.restart = button('ijak-restart',T.restart,() => {
      if (this.busy) return;
      this.confirm = null;
      this.renderConfirm();
      this.hooks.onRestart();
      this.setNotes([]);
    });
    this.save = button('ijak-save',T.save,() => this.askSave(),'ijak-btn ijak-primary');
    controls.append(this.preview,this.restart,this.save);
    this.confirmBox = el('div','ijak-confirm');
    this.confirmBox.hidden = true;
    const footer = el('div','ijak-secondary');
    if (saved && this.hooks.onClearGreeting) footer.append(button('ijak-erase',T.erase,() => { this.confirm='erase'; this.renderConfirm(); },'ijak-link'));
    footer.append(button('ijak-walk',T.walk,() => this.close(),'ijak-link'));
    this.contents.replaceChildren(intro, this.sequence, pads, controls, this.confirmBox, footer);
    this.setNotes([]);
  }
  private onKey(e: KeyboardEvent): void {
    // 기존 방향키/단축키는 패널에서 동작하지 않는다.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!e.repeat) {
        if (this.talkBack) this.talkBack();
        else this.close();
      }
      return;
    }
    if (this.mode !== 'music' || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    if (/^[1-5]$/.test(e.key)) {
      e.preventDefault();
      if (!e.repeat) { this.lastPointer = null; this.hit(Number(e.key)); }
    } else if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLElement && e.target.dataset.note) {
      e.preventDefault();
      if (!e.repeat) { this.lastPointer = null; this.hit(Number(e.target.dataset.note)); }
    }
  }
  private hit(key: number): void {
    if (!this.isOpen || this.mode !== 'music' || this.busy || this.confirm || !(key >= 1 && key <= 5)) return;
    // 여섯 번째 타격 여부와 미리 듣기 중단은 연주 상태의 소유자가 판정한다.
    const accepted = this.hooks.onHit(key);
    if (accepted === false) return;
    this.setActiveNote(key);
    this.clearTap();
    this.tapTimer = setTimeout(() => { this.tapTimer = null; this.setActiveNote(null); }, 160);
  }
  private clearTap(): void {
    if (this.tapTimer !== null) clearTimeout(this.tapTimer);
    this.tapTimer = null;
  }
  setActiveNote(key: number | null): void {
    for (const b of this.dialog.querySelectorAll<HTMLElement>('[data-note]'))
      b.dataset.active = String(key !== null && Number(b.dataset.note) === key);
  }
  setNotes(keys: readonly number[], notice?: string): void {
    this.keys = keys.slice(0, 5);
    if (notice !== undefined) this.setNotice(notice);
    if (this.mode !== 'music') return;
    this.sequence?.replaceChildren(...Array.from({length:5}, (_,i) => pad(this.keys[i] || 0)));
    if (this.preview) this.preview.disabled = this.busy || !this.keys.length;
    if (this.restart) this.restart.disabled = this.busy || !this.keys.length;
    if (this.save) this.save.disabled = this.busy || !this.keys.length;
    if (!this.keys.length) this.setActiveNote(null);
  }
  setPreviewActive(active: boolean): void {
    if (this.preview) {
      this.preview.textContent = active ? T.listening : T.preview;
      this.preview.setAttribute('aria-pressed', String(active));
    }
  }
  private askSave(): void {
    if (!this.keys.length || this.busy) return;
    if (this.saved) { this.confirm = 'replace'; this.renderConfirm(); }
    else void this.perform(this.hooks.onSave, T.saveFail);
  }
  private renderConfirm(): void {
    const box = this.confirmBox;
    if (!box) return;
    box.hidden = this.confirm === null;
    box.replaceChildren();
    if (!this.confirm) return;
    const replace = this.confirm === 'replace';
    box.append(el('p','',replace ? T.askReplace : T.askErase));
    const controls = el('div','ijak-controls');
    controls.append(button(replace?'ijak-replace':'ijak-erase-confirm',replace?T.replace:T.eraseConfirm,() => {
      const action = replace ? this.hooks.onSave : this.hooks.onClearGreeting;
      this.confirm = null;
      this.renderConfirm();
      if (action) void this.perform(action,T.changeFail);
    },'ijak-btn ijak-primary'),button('ijak-keep',T.keep,() => { this.confirm = null; this.renderConfirm(); this.save?.focus({preventScroll:true}); }));
    box.append(controls);
    controls.querySelector<HTMLButtonElement>('button:last-child')?.focus({preventScroll:true});
  }
  private async perform(action: () => Result, fail: string): Promise<void> {
    if (this.busy) return;
    const generation = this.generation;
    this.busy = true;
    this.dialog.setAttribute('aria-busy','true');
    this.dialog.querySelectorAll<HTMLButtonElement>('button').forEach(b => { if (b !== this.closeButton) b.disabled = true; });
    let ok: boolean | void = false;
    try { ok = await action(); } catch { /* do not show false success */ }
    if (this.generation !== generation) return;
    this.busy = false;
    this.dialog.removeAttribute('aria-busy');
    if (ok !== false) this.close();
    else {
      this.dialog.querySelectorAll<HTMLButtonElement>('button').forEach(b => { b.disabled = false; });
      if (this.mode === 'music') this.setNotes(this.keys, fail);
      else { this.renderExhibit(); this.setNotice(fail); }
    }
  }

  openExhibit(journal: Journal, selected?: PhotoView): void {
    this.open('exhibit', T.exhibitTitle);
    this.exhibitJournal = journal;
    this.display = selected ? makeDisplay(selected) : structuredClone(journal.ijakMemory.display);
    this.tab = selected ? 'photo' : 'sketch';
    this.exhibitPreview = el('div','ijak-frames');
    this.exhibitPreview.id = 'ijak-exhibit-preview';
    this.exhibitTabs = el('div','ijak-tabs');
    this.exhibitTabs.setAttribute('role','group');
    this.exhibitTabs.setAttribute('aria-label',T.exhibitTabs);
    this.exhibitChoices = el('div','ijak-choices');
    const controls = el('div','ijak-controls');
    controls.append(button('ijak-exhibit-clear',T.clearDisplay,() => {
      this.display = defaultDisplay();
      this.tab = 'sketch';
      this.renderExhibit();
      this.setNotice(T.clearPreview);
    }),button('ijak-exhibit-apply',T.apply,() => {
      const draft = this.display;
      if (draft) void this.perform(() => this.hooks.onDisplay(draft),T.exhibitFail);
    },'ijak-btn ijak-primary'));
    this.contents.replaceChildren(this.exhibitPreview, this.exhibitTabs, this.exhibitChoices, controls);
    this.renderExhibit();
  }
  refreshExhibit(): void {
    if (this.mode === 'exhibit' && !this.busy) this.renderExhibit();
  }
  private renderExhibit(): void {
    const journal = this.exhibitJournal, display = this.display;
    const frames = this.exhibitPreview, tabs = this.exhibitTabs, choices = this.exhibitChoices;
    if (!journal || !display || !frames || !tabs || !choices) return;
    const effective = resolveDisplay(journal, display);
    frames.replaceChildren(...(['left','right'] as const).map((side) => {
      const frame = el('figure','ijak-frame');
      const ref = effective[side];
      if (ref.kind === 'photo') {
        const photo = el('img');
        photo.src = ref.photo.url;
        photo.alt = T.photoAlt;
        frame.append(photo, el('figcaption','',ref.photo.clock + (ref.photo.undersea ? (ref.photo.undersea.phase==='submerged'?UT.submergedSuffix:UT.exposedSuffix) : ref.photo.slot === 'free' ? T.freeSuffix : ref.photo.slot === 'high' ? T.highSuffix : T.lowSuffix)));
      } else {
        frame.append(drawing(ref.tide),el('figcaption','', (ref.tide === 'high' ? T.high : T.low) + T.sketchSuffix));
      }
      return frame;
    }));
    const tabOptions = [
      ['sketch',T.sketch],['photo',T.photo],['pair',T.pair],
    ] as const;
    tabs.replaceChildren(...tabOptions.map(([id,label]) => {
      const b = button('ijak-tab-' + id,label,() => {
        this.tab = id;
        this.renderExhibit();
        tabs.querySelector<HTMLButtonElement>('#ijak-tab-' + id)?.focus({preventScroll:true});
      });
      b.setAttribute('aria-pressed', String(this.tab===id));
      b.disabled = this.busy;
      return b;
    }));
    choices.replaceChildren();
    if (this.tab === 'sketch') {
      const row = el('div','ijak-sketch-choices');
      for (const tide of ['high','low'] as const) {
        const pin = display.left.kind === 'pinned' ? display.left : null;
        const label = pin ? (tide === 'high' ? T.highSketch : T.lowSketch) : (tide === 'high' ? T.highFirst : T.lowFirst);
        const b=button('ijak-sketch-'+tide,label,() => {
          this.display = pin ? {left:pin,right:{kind:'sketch',tide}} :
            tide === 'high' ? defaultDisplay() : {left:{kind:'sketch',tide:'low'},right:{kind:'sketch',tide:'high'}};
          this.renderExhibit();
          this.setNotice(T.applyPreview);
          choices.querySelector<HTMLButtonElement>('#ijak-sketch-'+tide)?.focus({preventScroll:true});
        });
        b.prepend(drawing(tide));
        row.appendChild(b);
      }
      choices.append(row);
    } else if (this.tab === 'photo') {
      const all = availablePhotos(journal,journal.underseaPairsEnabled);
      if (!all.length) {
        choices.append(el('p','ijak-empty',T.emptyAlbum));
        return;
      }
      const photos = el('div','ijak-photos');
      photos.id = 'ijak-photos';
      for (const p of all) {
        const special = p.vp === 'buoy-keunpulan' && p.slot !== 'free';
        const label = p.clock + (p.undersea ? (p.undersea.phase==='submerged'?UT.submergedSuffix:UT.exposedSuffix) : p.slot==='high'?T.highSuffix:p.slot==='low'?T.lowSuffix:T.freeSuffix);
        const b = button('', label, () => {
          this.display = makeDisplay(p);
          this.renderExhibit();
          this.setNotice(special?T.slotReplace:T.applyPreview);
          Array.from(choices.querySelectorAll<HTMLButtonElement>('button')).find(b => b.dataset.photoId === p.id)?.focus({preventScroll:true});
        });
        b.dataset.photoId = p.id;
        b.setAttribute('aria-label', (special?T.buoyPrefix:'') + label);
        const thumb = el('img');
        thumb.src = p.url;
        thumb.alt = '';
        thumb.loading = 'lazy';
        b.prepend(thumb);
        photos.append(b);
      }
      choices.append(photos);
    } else {
      const paired = hasPair(journal);
      choices.append(el('p','ijak-empty',paired
        ? T.pairReady
        : T.pairEmpty));
      const b=button('ijak-pair-select',T.pairSelect,() => {
        if (!hasPair(journal)) return;
        this.display = pairDisplay();
        this.renderExhibit();
        this.setNotice(T.pairReplace);
        choices.querySelector<HTMLButtonElement>('#ijak-pair-select')?.focus({preventScroll:true});
      });
      b.disabled = !paired;
      choices.append(b);
    }
  }

  showReply(keys: readonly number[], gaps: readonly number[], activeIndex: number | null, message: string): void {
    this.clearTap();
    this.closeMenu(false);
    this.replyActive = true;
    this.replyKeys = keys.slice(0, 5);
    if (this.mode === 'music' && this.isOpen) {
      this.reply.hidden = true;
      this.setNotice(T.listeningPrefix + greetingSummary(keys,gaps));
      this.setReplyIndex(activeIndex);
      return;
    }
    const speaker = el('b','ijak-speaker',T.yeonok);
    const quotation = el('p','',message.startsWith(T.yeonokPrefix) ? message.slice(T.yeonokPrefix.length) : message);
    const sequence = el('div','ijak-reply-pads');
    sequence.setAttribute('aria-hidden','true');
    this.replyKeys.forEach((key,i) => {
      const item=pad(key);
      item.dataset.noteIndex=String(i);
      sequence.append(item);
    });
    const summary = el('span','ijak-visually-hidden',greetingSummary(this.replyKeys,gaps));
    summary.setAttribute('role','status');
    summary.setAttribute('aria-live','polite');
    this.reply.replaceChildren(speaker,quotation,sequence,summary);
    this.reply.hidden = false;
    this.setReplyIndex(activeIndex);
    this.updateContext();
  }
  setReplyIndex(index: number | null): void {
    for (const item of this.reply.querySelectorAll<HTMLElement>('[data-note-index]')) {
      item.dataset.active = String(index !== null && Number(item.dataset.noteIndex) === index);
    }
    if (this.mode === 'music' && this.sequence) {
      Array.from(this.sequence.children).forEach((item,i) => (item as HTMLElement).dataset.active = String(index === i));
      this.setActiveNote(index !== null ? (this.replyKeys[index] ?? null) : null);
    }
  }
  cancelReply(): void {
    this.replyActive = false;
    this.replyKeys = [];
    this.clearTap();
    this.setReplyIndex(null);
    if (this.mode === 'music' && this.notice.textContent.startsWith(T.listeningPrefix)) this.setNotice('');
    this.reply.hidden = true;
    this.reply.replaceChildren();
    this.updateContext();
  }
  dispose(): void {
    this.closeMenu(false);
    this.close(false);
    this.cancelReply();
    this.dialog.remove();
    this.context.remove();
    this.reply.remove();
  }
}
