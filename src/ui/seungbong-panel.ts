import type { SeatId } from '../seungbong/seat';
import { SEUNGBONG_PANEL_T, SEUNGBONG_CONTROLLER_T } from "./texts";
import type { SeungbongFeatures } from "../seungbong/features";
import type { Journal, PhotoView } from '../journal/journal';
import { availablePhotos, pinPhoto } from '../ijak/exhibit';
import { FOCUS_GRAPHIC,fillProductionGraphic,productionIcon } from '../seungbong/asset-graphics';
import { FOCUS_LABELS } from '../seungbong/listen';
import {
  MAX_SOUND_CARDS, playableRecipe, availableSoijakCovers, lookupSoijakCover, resolveSoundGreeting, soundDurationMs,
  type SoundCard, type SoundFocus, type SoundRecipe, type SoundCover, type GreetingRef,
  type SeungbongMemory, type SeungbongAction, type Handle, type Season,
} from '../seungbong/memory';
import { beachDrawing, describeCover, coverSourceKey, linkedSourcesKey, renderLinkedCover } from '../seungbong/cover';
import './seungbong.css';

export type SeungbongActionId = 'listen' | 'capture' | 'workshop' | 'reply' | 'assist' | 'retryReply' | 'retryVisit' | 'concert' | 'exhibit' | 'cards' | 'season' | 'stop' | 'talk' | 'closeTalk' | 'dog' | 'sit' | `seat-${SeatId}`;
export interface SeungbongContext {
  action: 'listen' | 'workshop' | 'reply' | 'concert' | 'exhibit' | 'sit' | 'retryVisit';
  label: string;
  seaPct?: number;
  manual?: boolean;
  focus?: SoundFocus | null;
  available?: readonly SoundFocus[];
  still?: boolean;
  message?: string;
  resident?: { id:string; name:string; dialogue?:string };
  dog?: boolean;
  followingDog?: boolean;
  canSit?: boolean;
  seats?:readonly SeatId[];
  sitting?: boolean;
  canListen?:boolean;
  canExhibit?:boolean;
  retry?:boolean;
  retryVisit?:boolean;
  concertLabel?:string;
  canSeason?:boolean;
}
export interface ReplyView {
  elapsed: number; allowAssist?:boolean; rest?: boolean; raised?: boolean; answered?: boolean; message?: string; retry?: boolean;
}
type Result = boolean | void | Promise<boolean | void>;
export interface SeungbongPanelHooks {
  onOpenChange(open: boolean): void;
  onAction(action: SeungbongActionId): void;
  onManual(pct: number | null): void;
  onFocus(focus: SoundFocus): void;
  onSave(replaceId?: string, expected?: SeungbongMemory): Result;
  onEdit(action: SeungbongAction, expected?: SeungbongMemory): Result;
  onPlay(card: SoundCard, reply: boolean): void;
  onStop(): void;
  onPreview(recipe: SoundRecipe): void;
  onHearBell?(): void;
  onHearGreeting?(ref: GreetingRef): void;
  onHearFocus?(focus: SoundFocus): void;
}
type Mode = 'capture' | 'cards' | 'workshop' | 'season';
const SEAT_LABEL:Record<SeatId,string>={bench:SEUNGBONG_PANEL_T.seat_bench,forestBench:SEUNGBONG_PANEL_T.seat_forest, sunsetBench:SEUNGBONG_PANEL_T.seat_bench,rockingChair:SEUNGBONG_PANEL_T.seat_rocker,swing:SEUNGBONG_PANEL_T.seat_swing};
const SITE_LABEL: Record<string, string> = { N:SEUNGBONG_PANEL_T.panel_001, W:SEUNGBONG_PANEL_T.panel_002, F:SEUNGBONG_PANEL_T.panel_003, S:SEUNGBONG_PANEL_T.panel_004, P:SEUNGBONG_PANEL_T.panel_005 };
const PHASE_LABEL = { waiting: SEUNGBONG_PANEL_T.panel_006, away: SEUNGBONG_PANEL_T.panel_007, ready: SEUNGBONG_PANEL_T.panel_008, answered: SEUNGBONG_PANEL_T.panel_009 } as const;
const HANDLE_LABEL: Record<Handle,string> = { wood:SEUNGBONG_PANEL_T.panel_010,wave:SEUNGBONG_PANEL_T.panel_011,needle:SEUNGBONG_PANEL_T.panel_012 };
const SEASON_LABEL: Record<Season,string> = { base:SEUNGBONG_PANEL_T.panel_013,spring:SEUNGBONG_PANEL_T.panel_014,summer:SEUNGBONG_PANEL_T.panel_015,autumn:SEUNGBONG_PANEL_T.panel_016,winter:SEUNGBONG_PANEL_T.panel_017 };
const HINT: Record<SoundFocus,string> = {
  sea:SEUNGBONG_PANEL_T.panel_018, pine:SEUNGBONG_PANEL_T.panel_019, pebble:SEUNGBONG_PANEL_T.panel_020,
  chime:SEUNGBONG_PANEL_T.panel_021, cricket:SEUNGBONG_PANEL_T.panel_022, wetStep:SEUNGBONG_PANEL_T.panel_023, breaker:SEUNGBONG_PANEL_T.panel_024,
};
const FOCUS_MARK: Record<SoundFocus,string> = { sea:'≈',pine:'⋔',pebble:'•••',wetStep:'∴',breaker:'≋',chime:'◇',cricket:'Ⅲ' };
function el<K extends keyof HTMLElementTagNameMap>(tag:K, cls='', content=''):HTMLElementTagNameMap[K] {
  const n=document.createElement(tag); n.className=cls; n.textContent=content; return n;
}
function button(id:string, label:string, click?:()=>void, cls='sb-btn'):HTMLButtonElement {
  const b=el('button',cls,label); b.type='button'; if(id)b.id=id;
  if(click)b.addEventListener('click',click); return b;
}
function mark(focus:SoundFocus):string { return FOCUS_MARK[focus] ?? '≈'; }
function recipeName(recipe:SoundRecipe|null):string {
  return recipe ? (FOCUS_LABELS[recipe.focus] ?? SEUNGBONG_PANEL_T.panel_025) : SEUNGBONG_PANEL_T.panel_026;
}
function settingRow(title:string, ...controls:HTMLElement[]): HTMLElement {
  const r=el('section','sb-setting');r.append(el('h3','',title),...controls);return r;
}
function pressed(b:HTMLElement,value:boolean):void { b.setAttribute('aria-pressed',String(value)); }
function clampPct(value:number|undefined):number { return Math.max(0,Math.min(100,Math.round(value ?? 50))); }
function displayPct(value:number):string { return SEUNGBONG_PANEL_T.panel_027+value+SEUNGBONG_PANEL_T.panel_028+(100-value); }
function createWeave(pct:number, focus?:SoundFocus|null, answered=false):HTMLElement {
  const weave=el('div','sb-weave'); weave.setAttribute('role','img');
  weave.setAttribute('aria-label',displayPct(pct)+(focus?' · '+recipeName({focus} as SoundRecipe):'')+(answered?SEUNGBONG_PANEL_T.panel_029:''));
  for(let i=0;i<10;i++){const c=el('span','sb-stitch',i<Math.round(pct/10)?'≈':'⋔'); c.setAttribute('aria-hidden','true'); weave.append(c);}
  if(focus){weave.append(productionIcon(FOCUS_GRAPHIC[focus],'sb-theme-mark',mark(focus)));}
  if(answered){weave.classList.add('answered');const embroidery=productionIcon('SB60','sb-embroidery-mark','━');weave.append(embroidery);}
  return weave;
}
function coverFigure(card:SoundCard|undefined,journal:Journal|undefined,draft=false,option=false):HTMLElement {
  const box=el(option?'span':'figure','sb-cover');
  const ref=card?.cover;
  const source=ref&&journal?describeCover(ref,journal,draft):null;
  const caption=el(option?'span':'figcaption','sb-cover-caption',SEUNGBONG_PANEL_T.panel_030);
  box.append(beachDrawing(),caption);
  if(!ref||!journal||!source||source.kind==='default')return box;
  if(source.kind==='changed'){caption.textContent=SEUNGBONG_PANEL_T.panel_031;return box;}
  if(source.kind==='missing'){caption.textContent=SEUNGBONG_PANEL_T.panel_032;return box;}
  caption.textContent=SEUNGBONG_PANEL_T.panel_033;
  const label=source.kind==='soijak'?SEUNGBONG_PANEL_T.panel_034:SEUNGBONG_PANEL_T.panel_035+source.photo.clock;
  void renderLinkedCover(ref,journal,480,draft).then(canvas=>{
    if(!box.isConnected||coverSourceKey(ref,journal,draft)!==source.key)return;
    if(!canvas){caption.textContent=SEUNGBONG_PANEL_T.panel_032;return;}
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label',label);canvas.className='sb-linked-cover';
    box.replaceChildren(canvas,caption);caption.textContent=label;
  }).catch(()=>{if(box.isConnected&&coverSourceKey(ref,journal,draft)===source.key)caption.textContent=SEUNGBONG_PANEL_T.panel_036;});
  return box;
}
function selectPhotoCover(photo:PhotoView):SoundCover {
  if(photo.vp && (photo.slot==='high'||photo.slot==='low')) return {kind:'slot',vp:photo.vp,slot:photo.slot};
  const pin=pinPhoto(photo);
  return pin.kind==='pinned'? pin : {kind:'default'};
}

export class SeungbongPanel {
  private readonly context=el('div','sb-context');
  private readonly action:HTMLButtonElement;
  private readonly chooser=el('div','sb-chooser');
  private readonly summary=el('output','sb-ratio');
  private readonly visual=el('div','sb-live-visual');
  private readonly announce=el('span','sb-sr');
  private readonly available=el('div','sb-row');
  private readonly shortcut=el('div','sb-row');
  private readonly range:HTMLInputElement;
  private readonly viewButton:HTMLButtonElement;
  private readonly captureButton:HTMLButtonElement;
  private readonly contextMessage=el('p','sb-context-msg');
  private readonly contextExtra=el('div','sb-row sb-context-extra');
  private readonly talkLine=el('p','sb-dialogue-line');
  private readonly reply=el('aside','sb-reply');
  private readonly replyMessage=el('p','sb-reply-message');
  private readonly replyWeave=el('div','sb-reply-weave');
  private readonly replyProgress=el('progress','sb-progress');
  private readonly assist:HTMLButtonElement;
  private readonly retry:HTMLButtonElement;
  private readonly dialog=el('dialog','sb-dialog');
  private readonly title=el('h2');
  private readonly contents=el('div','sb-content');
  private readonly notice=el('p','sb-notice');
  private readonly closeButton:HTMLButtonElement;
  private readonly journalButton:HTMLButtonElement;
  private readonly mini=el('div','sb-radio-minibar');
  private readonly miniLabel=el('span','');
  private readonly miniProgress=el('progress','sb-mini-progress');
  private readonly miniStop:HTMLButtonElement;
  private readonly previewStatus=el('p','sb-playing');
  private readonly previewProgress=el('progress','sb-progress sb-preview-progress');
  private contextView:SeungbongContext|null=null;
  private openMode:Mode|null=null;
  private expanded=false;
  private contextSig='';
  private extraSig='';
  private lastPct=-1;
  private lastAnnounced=0;
  private memory:SeungbongMemory|null=null;
  private snapshot:SeungbongMemory|null=null;
  private journal:Journal|undefined;
  private draft:SoundRecipe|null=null;
  private editingCard:SoundCard|null=null;
  private selectedId:string|null=null;
  private dirty=false;
  private busy=false;
  private serial=0;
  private opener:HTMLElement|null=null;
  private playing=false;
  private playingLabel='';
  private cardsTab:'cards'|'soundbook'|'radio'='cards';
  private replyKey='';
  private writable=true;
  private editorAllowed=true;
  private features:SeungbongFeatures={harbor:true,walkway:true,listening:true,reply:true,exhibit:true,concert:true};
  private beachOpen=false;
  private editConfirm=false;
  private sourceSignature='';
  private refreshDecorateSources:(()=>void)|null=null;
  private minimizing=false;
  get isMinimizing():boolean { return this.minimizing; }

  constructor(private readonly hooks:SeungbongPanelHooks) {
    this.context.id='seungbong-context';this.context.hidden=true;this.context.setAttribute('role','group');this.context.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_037);
    this.action=button('seungbong-action',SEUNGBONG_PANEL_T.panel_038,()=>this.contextAction(),'sb-btn sb-context-action');
    this.action.setAttribute('aria-expanded','false');
    this.summary.id='seungbong-sea-pct';this.summary.textContent=displayPct(50);
    this.summary.setAttribute('aria-live','off');
    this.announce.setAttribute('aria-live','polite');this.announce.setAttribute('aria-atomic','true');
    this.range=el('input','sb-slider');this.range.type='range';this.range.min='0';this.range.max='100';this.range.step='5';this.range.value='50';
    this.range.id='seungbong-sea-slider'; this.range.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_039);
    this.range.addEventListener('input',()=>this.hooks.onManual(Number(this.range.value)));
    this.range.addEventListener('keydown',e=>e.stopPropagation());
    this.range.addEventListener('keyup',()=>{ this.announce.textContent=displayPct(Number(this.range.value)); });
    for(const [label,n] of [[SEUNGBONG_PANEL_T.panel_040,100],[SEUNGBONG_PANEL_T.panel_041,50],[SEUNGBONG_PANEL_T.panel_042,0]] as const){
      this.shortcut.append(button('',label,()=>this.hooks.onManual(n)));
    }
    this.viewButton=button('seungbong-use-view',SEUNGBONG_PANEL_T.panel_043,()=>this.hooks.onManual(null));
    this.captureButton=button('seungbong-capture',SEUNGBONG_PANEL_T.panel_044,()=>this.hooks.onAction('capture'),'sb-btn sb-primary');
    this.chooser.hidden=true;
    this.chooser.append(this.visual,this.summary,this.announce,this.range,this.shortcut,this.viewButton,this.available,this.captureButton);
    this.context.append(this.action,this.contextMessage,this.chooser,this.contextExtra,this.talkLine);
    this.context.addEventListener('keydown',e=>{
      if(this.contextView?.sitting){
        // The focused stand button must not trap Esc or movement keys.
        // Enter/Space retain native button behavior and all other widgets
        // retain their own shortcuts.
        if(e.code==='Escape'){e.preventDefault();e.stopPropagation();if(!e.repeat)this.hooks.onAction('sit');return;}
        if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))return;
      }
      if(e.target instanceof HTMLElement&&e.target.closest('button,input,select'))e.stopPropagation();
    });
    this.reply.id='seungbong-reply';this.reply.hidden=true;this.reply.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_045);
    this.replyProgress.max=10;this.replyProgress.value=0;this.replyProgress.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_046);
    this.assist=button('seungbong-assist',SEUNGBONG_PANEL_T.panel_047,()=>this.hooks.onAction('assist'));
    this.retry=button('seungbong-retry',SEUNGBONG_PANEL_T.panel_048,()=>this.hooks.onAction('retryReply'),'sb-btn sb-primary');this.retry.hidden=true;
    this.reply.append(this.replyMessage,this.replyWeave,this.replyProgress,this.assist,this.retry,button('',SEUNGBONG_PANEL_T.panel_049,()=>this.hooks.onAction('stop')));
    this.reply.addEventListener('keydown',e=>{if(e.target instanceof HTMLButtonElement)e.stopPropagation()});
    this.dialog.id='seungbong-panel';
    this.title.id='seungbong-heading';this.dialog.setAttribute('aria-labelledby',this.title.id);
    this.notice.id='seungbong-notice';this.notice.setAttribute('role','status');
    this.closeButton=button('seungbong-cancel',SEUNGBONG_PANEL_T.panel_050,()=>this.requestClose(),'sb-btn sb-close');
    const header=el('header','sb-head');header.append(this.title,this.closeButton);
    this.dialog.append(header,this.contents,this.notice);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.requestClose()});
    this.dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();this.requestClose()}});
    this.dialog.addEventListener('close',()=>{if(!this.dialog.open&&this.openMode)this.finishClose(true)});
    this.journalButton=button('seungbong-cards',SEUNGBONG_PANEL_T.panel_051,()=>this.hooks.onAction('cards'),'btn sb-journal');
    const journalHeader=document.querySelector('#journal > header');
    journalHeader?.insertBefore(this.journalButton,journalHeader.querySelector('[data-close]'));
    this.mini.id='seungbong-radio-minibar';this.mini.hidden=true;this.mini.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_052);
    this.miniStop=button('seungbong-radio-stop',SEUNGBONG_PANEL_T.panel_053,()=>this.hooks.onStop(),'sb-btn');
    this.miniProgress.max=10;this.miniProgress.value=0;this.miniProgress.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_054);
    this.mini.append(this.miniLabel,this.miniProgress,this.miniStop);
    this.previewProgress.max=10;this.previewProgress.value=0;this.previewProgress.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_055);
    document.body.append(this.context,this.reply,this.dialog,this.mini);
  }
  get isOpen():boolean { return this.dialog.open; }
  get mode():Mode|null { return this.openMode; }
  setFeatures(features:SeungbongFeatures):void {
    this.features={...features};
    this.journalButton.hidden=!features.harbor||!(features.exhibit||features.reply||features.listening);
    if(!features.listening&&this.cardsTab==='soundbook'||!features.exhibit&&this.cardsTab==='radio')this.cardsTab='cards';
    if(this.openMode==='cards')this.renderCards();
  }
  setWritable(writable:boolean):void { this.writable=writable; }
  setBeachOpen(open:boolean):void { this.beachOpen=open; }

  setContext(view:SeungbongContext|null):void {
    const changed = this.contextView?.action!==view?.action;
    this.contextView=view;
    if(changed){this.expanded=false;this.contextSig='';}
    if(!view){this.context.hidden=true;return}
    this.context.hidden=this.isOpen||!this.reply.hidden;
    this.context.dataset.seatAction=String(view.action==='sit');
    this.action.textContent=view.action==='sit'&&!view.sitting&&view.seats?.length?SEAT_LABEL[view.seats[0]]:view.label;
    this.action.setAttribute('aria-expanded',String(view.action==='listen'&&this.expanded));
    this.contextMessage.textContent=view.message??'';
    const listening=view.action==='listen';
    this.chooser.hidden=!listening||!this.expanded;
    if(listening){
      const pct=clampPct(view.seaPct);
      if(pct!==this.lastPct||view.focus!==this.visual.dataset.focus){
        this.lastPct=pct;this.summary.textContent=displayPct(pct); this.range.value=String(pct);
        this.range.setAttribute('aria-valuetext',displayPct(pct));this.visual.dataset.focus=view.focus??'';
        this.visual.replaceChildren(createWeave(pct,view.focus));
      }
      const now=performance.now();
      if(now-this.lastAnnounced>=500&&this.announce.textContent!==displayPct(pct)){
        this.lastAnnounced=now;this.announce.textContent=displayPct(pct);
      }
      this.viewButton.hidden=!view.manual;
      this.captureButton.disabled=!view.still||!view.focus;
      this.captureButton.textContent=view.still?SEUNGBONG_PANEL_T.panel_044:SEUNGBONG_PANEL_T.panel_056;
      const sig=JSON.stringify([view.available,view.focus]);
      if(sig!==this.contextSig){
        this.contextSig=sig;const focused=document.activeElement instanceof HTMLElement?document.activeElement.dataset.focus:undefined;
        this.available.replaceChildren(...(view.available??[]).map(f=>{
          const b=button('',FOCUS_LABELS[f],()=>this.hooks.onFocus(f),'sb-btn sb-choice');b.prepend(productionIcon(FOCUS_GRAPHIC[f],'sb-choice-art',mark(f)));b.dataset.focus=f;pressed(b,f===view.focus);return b;
        }));
        if(focused)this.available.querySelector<HTMLElement>(`[data-focus="${focused}"]`)?.focus({preventScroll:true});
      }
    }
    const extras = view.canSeason===true;
    const sig=JSON.stringify([extras,view.concertLabel,view.resident?.id,view.resident?.name,!!view.resident?.dialogue,view.dog,view.followingDog,view.canSit,view.seats,view.sitting,view.canListen,view.canExhibit,view.retry,view.retryVisit,view.action]);
    if(sig!==this.extraSig){
      this.extraSig=sig;
      const focused=document.activeElement instanceof HTMLElement?document.activeElement.id:'';
      const controls:HTMLButtonElement[]=[];
      if(view.retryVisit&&view.action!=='retryVisit')controls.push(button('seungbong-retry-visit',SEUNGBONG_CONTROLLER_T.controller_026,()=>this.hooks.onAction('retryVisit'),'sb-btn sb-primary'));
      if(view.retry)controls.push(button('seungbong-retry-context',SEUNGBONG_PANEL_T.panel_048,()=>this.hooks.onAction('retryReply'),'sb-btn sb-primary'));
      if(view.concertLabel)controls.push(button('seungbong-concert-extra',view.concertLabel,()=>this.hooks.onAction('concert')));
      if(extras)controls.push(button('seungbong-season',SEUNGBONG_PANEL_T.panel_057,()=>this.hooks.onAction('season')));
      if(view.canListen && view.action!=='listen')controls.push(button('seungbong-listen-extra',SEUNGBONG_PANEL_T.panel_058,()=>this.hooks.onAction('listen')));
      if(view.canExhibit && view.action!=='exhibit')controls.push(button('seungbong-exhibit-extra',SEUNGBONG_PANEL_T.panel_025,()=>this.hooks.onAction('exhibit')));
      if(!view.sitting&&view.resident)controls.push(button('seungbong-talk',view.resident.dialogue?SEUNGBONG_PANEL_T.panel_059:view.resident.name+SEUNGBONG_PANEL_T.panel_060,()=>this.hooks.onAction(view.resident?.dialogue?'closeTalk':'talk')));
      if(!view.sitting&&(view.dog||view.followingDog))controls.push(button('seungbong-dog',view.followingDog?SEUNGBONG_PANEL_T.panel_061:SEUNGBONG_PANEL_T.panel_062,()=>this.hooks.onAction('dog')));
      if(!view.sitting)for(const id of (view.action==='sit'?(view.seats??[]).slice(1):view.seats??[]))controls.push(button('seungbong-seat-'+id,SEAT_LABEL[id],()=>this.hooks.onAction(`seat-${id}`)));
      this.contextExtra.replaceChildren(...controls);
      if(focused)controls.find(b=>b.id===focused)?.focus({preventScroll:true});
    }
    const talk=view.sitting?'':view.resident?.dialogue??'';
    if(this.talkLine.textContent!==talk)this.talkLine.textContent=talk;
    this.talkLine.hidden=!talk;
  }

  private contextAction():void {
    const v=this.contextView;if(!v)return;
    if(v.action==='listen'){this.expanded=!this.expanded;this.chooser.hidden=!this.expanded;this.action.setAttribute('aria-expanded',String(this.expanded));}
    this.hooks.onAction(v.action);
  }
  private open(mode:Mode,title:string,memory:SeungbongMemory,journal?:Journal):void {
    if(this.openMode)this.close(false);
    this.editorAllowed=true;this.memory=memory;this.snapshot=structuredClone(memory);this.journal=journal;this.sourceSignature=journal?linkedSourcesKey(journal):'';this.refreshDecorateSources=null;this.openMode=mode;this.title.textContent=title;
    this.opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.dirty=false;this.editConfirm=false;this.busy=false;this.serial++;this.notice.textContent='';this.previewStatus.textContent='';
    if(journal)this.setWritable(journal.seungbongWritable !== false);
    this.context.hidden=true;this.mini.hidden=true;
    this.dialog.showModal();this.closeButton.focus({preventScroll:true});this.hooks.onOpenChange(true);
  }
  escape():void { this.requestClose(); }
  private requestClose():void {
    if(this.dirty&&!this.editConfirm){
      this.editConfirm=true;this.notice.replaceChildren(el('span','',SEUNGBONG_PANEL_T.panel_065),button('',SEUNGBONG_PANEL_T.panel_066,()=>{this.editConfirm=false;this.setNotice('')}),button('',SEUNGBONG_PANEL_T.panel_067,()=>this.close()));
    }else if(!this.dirty)this.close();
  }
  close(restoreFocus=true):void {
    if(!this.openMode)return;
    if(this.dialog.open)this.dialog.close();this.finishClose(restoreFocus);
  }
  private finishClose(restoreFocus:boolean):void {
    if(!this.openMode)return;
    const opener=this.opener;this.serial++;this.openMode=null;this.opener=null;this.memory=null;this.snapshot=null;this.journal=undefined;this.draft=null;this.editingCard=null;this.refreshDecorateSources=null;this.sourceSignature='';this.dirty=false;this.busy=false;
    this.notice.replaceChildren();this.contents.replaceChildren();this.dialog.removeAttribute('aria-busy');
    this.context.hidden=!this.contextView||!this.reply.hidden;this.hooks.onOpenChange(false);
    this.mini.hidden=!this.playing||!this.reply.hidden;
    if(restoreFocus){
      if(opener?.isConnected&&opener.getClientRects().length)opener.focus({preventScroll:true});
      else if(!this.context.hidden)this.action.focus({preventScroll:true});
      else document.getElementById('view')?.focus({preventScroll:true});
    }
  }

  setNotice(message:string):void { this.editConfirm=false; this.notice.textContent=message; }
  updateMemory(memory:SeungbongMemory):void {
    const old=this.memory;
    if(old&&old.generation!==memory.generation){this.close();return;}
    this.memory=memory;
    const sources=this.journal?linkedSourcesKey(this.journal):'';
    const sourceChanged=sources!==this.sourceSignature;
    this.sourceSignature=sources;
    // Keep draft selections (including stale references) frozen, refresh only their source previews.
    if(sourceChanged&&!this.busy&&this.refreshDecorateSources)this.refreshDecorateSources();
    if(!this.busy&&!this.dirty&&!this.editingCard&&this.openMode==='cards'&&(old?.version!==memory.version||sourceChanged)){
      this.snapshot=structuredClone(memory);this.renderCards();
    }
  }
  setPlaying(playing:boolean,label=''):void {
    if(playing===this.playing&&label===this.playingLabel)return;
    this.playing=playing;this.playingLabel=label;this.miniProgress.value=0;
    this.previewStatus.textContent=playing?(label||SEUNGBONG_PANEL_T.panel_068):'';
    if(playing&&this.isOpen){this.previewProgress.value=0;this.previewStatus.append(this.previewProgress);}
    this.miniLabel.textContent=label||SEUNGBONG_PANEL_T.panel_069;
    this.mini.hidden=!playing||this.isOpen||!this.reply.hidden;
    const fold=this.dialog.querySelector<HTMLButtonElement>('#seungbong-radio-fold');if(fold)fold.disabled=!playing;
    // Preview button is a real play/stop toggle (also works when acoustics are muted).
    for(const b of this.dialog.querySelectorAll<HTMLButtonElement>('[data-playing-toggle]')){
      b.textContent=playing?SEUNGBONG_PANEL_T.panel_053:(b.dataset.playingToggle||SEUNGBONG_PANEL_T.panel_070);
    }
  }
  setPreviewProgress(elapsed:number):void {
    if(!this.playing)return;
    this.previewProgress.value=this.miniProgress.value=Math.max(0,Math.min(10,elapsed));
    if(this.isOpen&&!this.previewStatus.contains(this.previewProgress))this.previewStatus.append(this.previewProgress);
  }
  setReply(view:ReplyView|null):void {
    this.reply.hidden=!view;
    this.context.hidden=!!view||this.isOpen||!this.contextView;
    if(!view){this.replyKey='';this.mini.hidden=!this.playing||this.isOpen;return}
    this.mini.hidden=true;
    this.replyProgress.value=Math.max(0,Math.min(10,view.elapsed));
    const message=view.message??(view.answered?SEUNGBONG_PANEL_T.panel_071:view.rest?SEUNGBONG_PANEL_T.panel_072:view.raised?SEUNGBONG_PANEL_T.panel_073:SEUNGBONG_PANEL_T.panel_074);
    if(this.replyMessage.textContent!==message)this.replyMessage.textContent=message;
    if(this.isOpen){
      if(this.previewStatus.firstChild?.textContent!==message){this.previewStatus.replaceChildren(document.createTextNode(message),this.previewProgress);}
      this.setPreviewProgress(view.elapsed);
    }
    const nextKey=[view.raised,view.rest,view.answered,view.retry,view.allowAssist].join('/');
    if(nextKey!==this.replyKey){
      this.replyKey=nextKey;
      this.replyWeave.replaceChildren(...Array.from({length:4},(_,i)=>{
        const n=el('span','sb-beat',i===3?(view.answered?'━':'○'):'≈');
        n.dataset.done=String(i<3||!!view.answered);n.setAttribute('aria-hidden','true');if(i===3&&view.answered)fillProductionGraphic(n,'SB60');return n;
      }));
      this.replyWeave.setAttribute('aria-label',view.answered?SEUNGBONG_PANEL_T.panel_075:SEUNGBONG_PANEL_T.panel_076);
      this.retry.hidden=!view.retry;
      this.assist.hidden=view.allowAssist===false||!!view.answered||!!view.retry;
    }
  }

  private async attempt(write:()=>Result,onOk:()=>void):Promise<void> {
    if(this.busy||!this.writable||!this.editorAllowed)return;
    const serial=this.serial;this.busy=true;this.dialog.setAttribute('aria-busy','true');
    const controls=[...this.contents.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('button,input,select')];
    const disabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
    try{
      const result=await write();
      if(serial!==this.serial)return;
      if(result!==false)onOk();
      else {
        if(!this.notice.textContent)this.setNotice(SEUNGBONG_PANEL_T.panel_077);
        // A stale edit never silently writes on top of another tab. The user chooses to reload.
        const current=this.memory;
        if(current&&this.snapshot&&current.version!==this.snapshot.version){
          this.notice.append(button('',SEUNGBONG_PANEL_T.panel_078,()=>{
            if(!this.memory)return;
            this.snapshot=structuredClone(this.memory);this.editingCard=null;this.dirty=false;this.editConfirm=false;
            this.setNotice(SEUNGBONG_PANEL_T.panel_079);
            if(this.openMode==='capture')this.renderCapture();
            else if(this.openMode==='cards')this.renderCards();
            else if(this.openMode==='workshop')this.renderWorkshop();
            else if(this.openMode==='season')this.renderSeason();
          }));
        }
      }
    }catch{if(serial===this.serial)this.setNotice(SEUNGBONG_PANEL_T.panel_080)}
    finally{
      if(serial===this.serial){this.busy=false;this.dialog.removeAttribute('aria-busy');controls.forEach((c,i)=>{if(c.isConnected)c.disabled=disabled[i]});if(this.editingCard&&this.refreshDecorateSources)this.refreshDecorateSources();}
    }
  }

  openCapture(recipe:SoundRecipe,memory:SeungbongMemory):void {
    if(!this.features.harbor||!this.features.listening)return;
    this.open('capture',SEUNGBONG_PANEL_T.panel_081,memory);this.draft=recipe;this.renderCapture();
  }
  private renderCapture():void {
    const recipe=this.draft;const memory=this.memory;if(!recipe||!memory)return;
    const title=el('div','sb-meta');title.append(el('strong','',SITE_LABEL[recipe.site]??SEUNGBONG_PANEL_T.panel_082),el('span','',recipeName(recipe)+SEUNGBONG_PANEL_T.panel_083));
    const preview=button('seungbong-play',this.playing?SEUNGBONG_PANEL_T.panel_053:SEUNGBONG_PANEL_T.panel_084,()=>{
      if(this.playing)this.hooks.onStop();else this.hooks.onPreview(recipe);
    });preview.dataset.playingToggle=SEUNGBONG_PANEL_T.panel_084;
    const recreate=button('',SEUNGBONG_PANEL_T.panel_085,()=>this.close());
    const save=button('seungbong-save',SEUNGBONG_PANEL_T.panel_086,()=>this.save(),'sb-btn sb-primary');
    save.disabled=!this.writable;
    const controls=el('div','sb-row');controls.append(preview,recreate,save);
    const info=el('p','sb-muted',SEUNGBONG_PANEL_T.panel_087);
    this.contents.replaceChildren(title,coverFigure(undefined,undefined),createWeave(recipe.seaPct,recipe.focus),el('p','sb-ratio',displayPct(recipe.seaPct)),this.previewStatus,info,controls);
    if(!this.writable)this.setNotice(SEUNGBONG_PANEL_T.panel_088);
  }
  private save():void {
    const m=this.memory; if(!m||!this.draft)return;
    if(m.cards.length>=MAX_SOUND_CARDS){this.renderReplacement();return}
    void this.attempt(()=>this.hooks.onSave(undefined,this.snapshot??m),()=>this.close());
  }
  private renderReplacement():void {
    const m=this.memory;if(!m)return;
    const section=el('section','sb-confirm');section.append(el('h3','',SEUNGBONG_PANEL_T.panel_089),el('p','',SEUNGBONG_PANEL_T.panel_090));
    for(const card of m.cards){
      const row=button('',recipeName(card.recipe)+' · '+PHASE_LABEL[card.phase]+(card.id===m.displayCardId?SEUNGBONG_PANEL_T.panel_091:''),()=>{
        section.replaceChildren(el('h3','',SEUNGBONG_PANEL_T.panel_092),coverFigure(card,this.journal),el('p','',recipeName(card.recipe)+' · '+PHASE_LABEL[card.phase]+(card.id===m.displayCardId?SEUNGBONG_PANEL_T.panel_091:'')),button('seungbong-replace-confirm',SEUNGBONG_PANEL_T.panel_093,()=>{void this.attempt(()=>this.hooks.onSave(card.id,this.snapshot??m),()=>this.close())},'sb-btn sb-primary'),button('',SEUNGBONG_PANEL_T.panel_094,()=>this.renderReplacement()),button('',SEUNGBONG_PANEL_T.panel_095,()=>this.renderCapture()));
      });row.classList.add('sb-card-choice');section.append(row);
    }
    section.append(button('',SEUNGBONG_PANEL_T.panel_096,()=>this.renderCapture()));
    this.contents.querySelector('.sb-confirm')?.remove();this.contents.append(section);section.scrollIntoView({block:'nearest'});
  }

  openCards(memory:SeungbongMemory,journal?:Journal,editorAllowed=true):void {
    if(!this.features.harbor||!(this.features.exhibit||this.features.reply||this.features.listening))return;
    this.open('cards',SEUNGBONG_PANEL_T.panel_097,memory,journal);this.cardsTab='cards';this.editorAllowed=editorAllowed;
    this.selectedId=memory.displayCardId??memory.activeCardId??memory.cards[0]?.id??null;this.editingCard=null;this.renderCards();
  }
  openWorkshop(memory:SeungbongMemory,journal?:Journal):void {
    if(!this.features.harbor||!this.features.exhibit)return;
    this.open('workshop',SEUNGBONG_PANEL_T.panel_098,memory,journal);
    this.selectedId=memory.activeCardId??memory.cards[0]?.id??null;this.renderWorkshop();
  }
  openSeason(memory:SeungbongMemory):void {
    if(!this.features.harbor||!this.features.concert)return;
    this.open('season',SEUNGBONG_PANEL_T.panel_057,memory);this.renderSeason();
  }

  private tabs():HTMLElement {
    const tabs=el('div','sb-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_099);
    for(const [id,label] of [['cards',SEUNGBONG_PANEL_T.panel_100],['soundbook',SEUNGBONG_PANEL_T.panel_101],['radio',SEUNGBONG_PANEL_T.panel_102]] as const){
      if(id==='soundbook'&&!this.features.listening||id==='radio'&&!this.features.exhibit)continue;
      const b=button('',label,()=>{this.hooks.onStop();this.cardsTab=id;this.editingCard=null;this.dirty=false;this.renderCards()});
      pressed(b,this.cardsTab===id);tabs.append(b);
    }return tabs;
  }
  private selected(memory:SeungbongMemory):SoundCard|undefined {
    return memory.cards.find(c=>c.id===this.selectedId)??memory.cards[0];
  }
  private chooseCard(memory:SeungbongMemory,cb:()=>void):HTMLElement {
    const label=el('label','sb-select-label',SEUNGBONG_PANEL_T.panel_103);
    const select=el('select','sb-select');select.setAttribute('aria-label',SEUNGBONG_PANEL_T.panel_103);
    const c=this.selected(memory);
    memory.cards.forEach((v,i)=>{
      const opt=el('option','',`${i+1}. ${recipeName(v.recipe)} · ${PHASE_LABEL[v.phase]}`);opt.value=v.id;select.append(opt);
    });
    select.value=c?.id??'';
    select.addEventListener('change',()=>{this.hooks.onStop();this.selectedId=select.value;cb()});label.append(select);
    return label;
  }
  private renderCards():void {
    const memory=this.memory;if(!memory)return;
    this.refreshDecorateSources=null;
    this.title.textContent=this.cardsTab==='cards'?SEUNGBONG_PANEL_T.panel_097:this.cardsTab==='radio'?SEUNGBONG_PANEL_T.panel_104:SEUNGBONG_PANEL_T.panel_105;
    this.contents.replaceChildren(this.tabs());
    if(this.cardsTab==='soundbook'){this.renderSoundbook(memory);return}
    const radio=this.cardsTab==='radio';
    if(!memory.cards.length){this.contents.append(el('p','sb-empty',radio?SEUNGBONG_PANEL_T.panel_106:SEUNGBONG_PANEL_T.panel_107));return;}
    this.contents.append(el('p','sb-meta',SEUNGBONG_PANEL_T.panel_108(memory.cards.length, MAX_SOUND_CARDS)),this.chooseCard(memory,()=>this.renderCards()));
    const card=this.selected(memory);if(!card)return;this.selectedId=card.id;
    this.contents.append(el('h3','sb-card-title',recipeName(card.recipe)),coverFigure(card,this.journal));
    if(card.recipe){
      this.contents.append(createWeave(card.recipe.seaPct,card.recipe.focus,card.phase==='answered'),el('p','sb-ratio',displayPct(card.recipe.seaPct)));
    }
    const greeting=this.journal?resolveSoundGreeting(card.greetingRef,this.journal.ijakMemory):null;
    const info=el('p','sb-muted',SEUNGBONG_PANEL_T.panel_109(card.recipe?SITE_LABEL[card.recipe.site]:SEUNGBONG_PANEL_T.panel_110, PHASE_LABEL[card.phase], soundDurationMs(greeting)/1000));
    this.contents.append(info);
    if(card.greetingRef&&!greeting)this.contents.append(el('p','sb-muted',SEUNGBONG_PANEL_T.panel_111));
    const playable=playableRecipe(card.recipe);
    const play=button('seungbong-play',this.playing?SEUNGBONG_PANEL_T.panel_053:SEUNGBONG_PANEL_T.panel_070,()=>{if(this.playing)this.hooks.onStop();else if(playable)this.hooks.onPlay(card,false)},'sb-btn sb-primary');
    play.dataset.playingToggle=SEUNGBONG_PANEL_T.panel_070;play.disabled=!playable;
    const buttons=el('div','sb-row');buttons.append(play);
    if(card.phase==='answered'&&this.features.reply){
      const reply=button('seungbong-card-ensemble',SEUNGBONG_PANEL_T.panel_112,()=>{if(playable)this.hooks.onPlay(card,true)});reply.disabled=!playable;buttons.append(reply)
    }
    this.contents.append(buttons,this.previewStatus);
    if(!playable)this.contents.append(el('p','sb-muted',SEUNGBONG_PANEL_T.panel_113));
    if(!radio){
      const actions=el('div','sb-row');
      const edit=button('',SEUNGBONG_PANEL_T.panel_114,()=>this.renderDecorate(card));
      const display=button('',memory.displayCardId===card.id?SEUNGBONG_PANEL_T.panel_115:SEUNGBONG_PANEL_T.panel_116,()=>this.edit({type:'display',id:memory.displayCardId===card.id?null:card.id}));
      const active=button('',memory.activeCardId===card.id?SEUNGBONG_PANEL_T.panel_117:SEUNGBONG_PANEL_T.panel_118,()=>{
        if(memory.activeCardId===card.id)return;
        const old=memory.cards.find(c=>c.id===memory.activeCardId);
        if(old?.phase==='away'||old?.phase==='ready')this.confirm(SEUNGBONG_PANEL_T.panel_119,()=>this.edit({type:'activate',id:card.id}));
        else this.edit({type:'activate',id:card.id});
      });
      const erase=button('',SEUNGBONG_PANEL_T.panel_120,()=>this.confirm(SEUNGBONG_PANEL_T.panel_121,()=>this.edit({type:'delete',id:card.id,revision:card.revision})));
      for(const b of [edit,display,active,erase])b.disabled=!this.writable||!this.editorAllowed;
      active.disabled ||= card.phase==='answered'||memory.activeCardId===card.id;
      if(this.features.exhibit)actions.append(edit,display);
      if(this.features.reply)actions.append(active);
      if(this.features.exhibit)actions.append(erase);
      if(actions.childElementCount)this.contents.append(actions);
    }else{
      this.contents.append(el('p','sb-muted',SEUNGBONG_PANEL_T.panel_122));
      const fold = button('seungbong-radio-fold',SEUNGBONG_PANEL_T.panel_123,()=>{
        if(!this.playing)return;
        this.minimizing=true;try{this.close(false)}finally{this.minimizing=false}
      });fold.disabled=!this.playing;this.contents.append(fold);
    }
  }
  private renderSoundbook(memory:SeungbongMemory):void {
    const allowed:SoundFocus[]=this.beachOpen?['sea','pine','pebble','chime','cricket','wetStep','breaker']:['sea','pine','pebble','chime','cricket'];
    const count=allowed.filter(f=>memory.discovered.includes(f)).length;
    this.contents.append(el('p','sb-meta',SEUNGBONG_PANEL_T.panel_124(count, allowed.length)));
    for(const focus of allowed){
      const found=memory.discovered.includes(focus);const cards=memory.cards.filter(c=>c.recipe?.focus===focus);
      const item=el('div','sb-soundbook-item');item.append(productionIcon(FOCUS_GRAPHIC[focus],'sb-sound-icon',mark(focus)));
      const desc=el('div','sb-book-desc');desc.append(el('strong','',found?FOCUS_LABELS[focus]:HINT[focus]),el('span','sb-muted',found?SEUNGBONG_PANEL_T.panel_125(cards.length):SEUNGBONG_PANEL_T.panel_126));item.append(desc);
      if(found){
        const listen=button('',cards.length?SEUNGBONG_PANEL_T.panel_127:SEUNGBONG_PANEL_T.panel_128,()=>{
          if(cards[0])this.hooks.onPlay(cards[0],false);else this.hooks.onHearFocus?.(focus);
        });listen.disabled=!cards.length&&!this.hooks.onHearFocus;item.append(listen);
      }
      this.contents.append(item);
    }
    const stored=memory.discovered.filter(f=>!allowed.includes(f));
    if(stored.length)this.contents.append(el('p','sb-muted',SEUNGBONG_PANEL_T.panel_129+stored.map(f=>FOCUS_LABELS[f]).join(', ')));
    if(!this.beachOpen)this.contents.append(el('p','sb-muted',SEUNGBONG_PANEL_T.panel_130));
    this.contents.append(this.previewStatus,button('',SEUNGBONG_PANEL_T.panel_131,()=>this.hooks.onStop()));
  }
  private confirm(message:string,confirm:()=>void):void {
    this.contents.querySelector('.sb-confirm')?.remove();
    const box=el('div','sb-confirm');box.append(el('p','',message),button('',SEUNGBONG_PANEL_T.panel_132,()=>{box.remove();confirm()},'sb-btn sb-primary'),button('',SEUNGBONG_PANEL_T.panel_095,()=>box.remove()));
    this.contents.append(box);box.scrollIntoView({block:'nearest'});
  }
  private edit(action:SeungbongAction,cb?:()=>void):void {
    const m=this.snapshot??this.memory;if(!m)return;
    void this.attempt(()=>this.hooks.onEdit(action,m),()=>{
      this.dirty=false;this.editConfirm=false;this.editingCard=null;
      if(this.memory)this.snapshot=structuredClone(this.memory);
      if(cb)cb();
      else if(this.openMode==='cards')this.renderCards();
      else if(this.openMode==='workshop')this.renderWorkshop();
      else if(this.openMode==='season')this.renderSeason();
    });
  }

  private renderDecorate(card:SoundCard):void {
    this.hooks.onStop();this.editingCard=card;this.dirty=false;
    let cover:SoundCover=card.cover, greetingRef:GreetingRef|null=card.greetingRef, handle:Handle=card.handle;
    const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
    const markDirty=()=>{this.dirty=!equal(cover,card.cover)||!equal(greetingRef,card.greetingRef)||handle!==card.handle;};
    const opts=el('div','sb-cover-options');
    const figure=el('div','sb-decor-preview');
    const coverNotice=el('p','sb-muted');coverNotice.setAttribute('aria-live','polite');
    const greetingButtons=el('div','sb-row');
    const greetingNotice=el('p','sb-muted');greetingNotice.setAttribute('aria-live','polite');
    const renderFigure=()=>{
      figure.replaceChildren(coverFigure({...card,cover},this.journal,true));
      if(cover.kind==='soijak'&&this.journal){
        const look=lookupSoijakCover(cover,this.journal.soijakMemory);
        coverNotice.textContent=look.status==='changed'
          ?SEUNGBONG_PANEL_T.panel_133
          :look.status==='missing'?SEUNGBONG_PANEL_T.panel_134:SEUNGBONG_PANEL_T.panel_135;
      }else if(cover.kind!=='default'&&this.journal&&describeCover(cover,this.journal,true).kind==='missing'){
        coverNotice.textContent=SEUNGBONG_PANEL_T.panel_136;
      }else coverNotice.textContent=cover.kind==='slot'?SEUNGBONG_PANEL_T.panel_137:'';
    };
    const renderOptions=()=>{
      const buttons:{b:HTMLButtonElement;ref:SoundCover}[]=[];
      const add=(ref:SoundCover,label:string,thumb?:HTMLElement)=>{
        const b=button('',label,()=>{
          cover=ref;markDirty();renderFigure();
          buttons.forEach(o=>pressed(o.b,equal(o.ref,cover)));
        },thumb?'sb-btn sb-photo-choice':'sb-btn');
        if(thumb)b.prepend(thumb);
        b.disabled=!this.writable||this.busy;pressed(b,equal(ref,cover));buttons.push({b,ref});return b;
      };
      opts.replaceChildren(add({kind:'default'},SEUNGBONG_PANEL_T.panel_138));
      const journal=this.journal;if(!journal)return;
      for(const photo of availablePhotos(journal)){
        const img=el('img');img.src=photo.url;img.alt='';
        opts.append(add(selectPhotoCover(photo),photo.clock+' · '+(photo.slot==='free'?SEUNGBONG_PANEL_T.panel_139:photo.slot==='high'?SEUNGBONG_PANEL_T.panel_140:SEUNGBONG_PANEL_T.panel_141),img));
      }
      const choices=availableSoijakCovers(journal.soijakMemory);
      if(choices.length)opts.append(el('h4','sb-source-heading',SEUNGBONG_PANEL_T.panel_142));
      for(const choice of choices){
        const stale=cover.kind==='soijak'&&cover.generation===choice.ref.generation&&cover.cardId===choice.ref.cardId&&cover.revision!==choice.ref.revision;
        const thumb=coverFigure({...card,cover:choice.ref},journal,false,true);
        opts.append(add(choice.ref,(stale?SEUNGBONG_PANEL_T.panel_143:'')+choice.ref.cardId+' · '+(choice.card.cover==='A'?SEUNGBONG_PANEL_T.panel_144:SEUNGBONG_PANEL_T.panel_145)+SEUNGBONG_PANEL_T.panel_146,thumb));
      }
    };
    const renderGreetings=()=>{
      const ij=this.journal?.ijakMemory;
      const current=ij?.greeting?{generation:ij.generation,revision:ij.greeting.revision}:null;
      const valid=current&&ij?resolveSoundGreeting(current,ij):null;
      const selected=!!greetingRef&&!!ij&&!!resolveSoundGreeting(greetingRef,ij);
      const choose=(v:GreetingRef|null)=>{
        this.hooks.onStop();greetingRef=v;markDirty();renderGreetings();
      };
      const no=button('',SEUNGBONG_PANEL_T.panel_147,()=>choose(null));
      const yes=button('',greetingRef&&!selected&&valid?SEUNGBONG_PANEL_T.panel_148:SEUNGBONG_PANEL_T.panel_149,()=>choose(current));
      pressed(no,!greetingRef);pressed(yes,!!current&&equal(greetingRef,current));
      yes.disabled=!valid||!this.writable||this.busy;no.disabled=!this.writable||this.busy;
      greetingButtons.replaceChildren(no,yes);
      if(current&&valid&&this.hooks.onHearGreeting){
        const hear=button('',this.playing?SEUNGBONG_PANEL_T.panel_053:SEUNGBONG_PANEL_T.panel_150,()=>{if(this.playing)this.hooks.onStop();else this.hooks.onHearGreeting?.(current);});
        hear.dataset.playingToggle=SEUNGBONG_PANEL_T.panel_150;hear.disabled=this.busy;
        greetingButtons.append(hear);
      }
      const greeting=selected&&ij?resolveSoundGreeting(greetingRef,ij):null;
      greetingNotice.textContent=greetingRef&&!selected?SEUNGBONG_PANEL_T.panel_151:SEUNGBONG_PANEL_T.panel_152+soundDurationMs(greeting)/1000+SEUNGBONG_PANEL_T.panel_153;
    };
    const refresh=()=>{renderFigure();renderOptions();renderGreetings();};
    this.refreshDecorateSources=refresh;
    const handles=this.handles(handle,v=>{handle=v;markDirty();});
    const apply=button('seungbong-edit-apply',SEUNGBONG_PANEL_T.panel_154,()=>{
      // Stale but unchanged links remain as references; only an explicit new selection is validated/written.
      const action:SeungbongAction={type:'edit',id:card.id,revision:card.revision};
      if(!equal(cover,card.cover))action.cover=cover;
      if(!equal(greetingRef,card.greetingRef))action.greetingRef=greetingRef;
      if(handle!==card.handle)action.handle=handle;
      this.edit(action);
    },'sb-btn sb-primary');
    const toCards=()=>{this.hooks.onStop();this.dirty=false;this.editingCard=null;this.refreshDecorateSources=null;this.renderCards();};
    const back=button('',SEUNGBONG_PANEL_T.panel_155,()=>{if(this.dirty)this.confirm(SEUNGBONG_PANEL_T.panel_156,toCards);else toCards();});
    const actions=el('div','sb-row');actions.append(apply,back);
    this.contents.replaceChildren(el('h3','',recipeName(card.recipe)),figure,
      settingRow(SEUNGBONG_PANEL_T.panel_157,coverNotice,opts),settingRow(SEUNGBONG_PANEL_T.panel_158,greetingNotice,greetingButtons,this.previewStatus),
      settingRow(SEUNGBONG_PANEL_T.panel_159,...(card.recipe?[createWeave(card.recipe.seaPct,card.recipe.focus,card.phase==='answered'),el('p','sb-ratio',displayPct(card.recipe.seaPct))]:[]),handles),actions);
    refresh();
    if(!this.writable)apply.disabled=true;
  }
  private handles(selected:Handle,onChange:(h:Handle)=>void):HTMLElement {
    const row=el('div','sb-handle-row');
    const buttons:HTMLButtonElement[]=[];
    for(const h of ['wood','wave','needle'] as const) {
      const b=button('',HANDLE_LABEL[h],()=>{
        buttons.forEach(v=>pressed(v,v.dataset.handle===h));onChange(h);
      });b.dataset.handle=h;pressed(b,h===selected);
      const visual=el('span','sb-handle-mark',h==='wood'?'━':h==='wave'?'≈':'⋔');
      visual.setAttribute('aria-hidden','true');visual.dataset.handle=h;b.prepend(visual);buttons.push(b);row.append(b);
    }
    return row;
  }
  private renderWorkshop():void {
    const m=this.memory;if(!m)return;
    const c=this.selected(m);let handle:Handle=c?.handle??'wood';
    this.contents.replaceChildren(el('p','sb-muted',SEUNGBONG_PANEL_T.panel_160));
    if(c)this.contents.append(this.chooseCard(m,()=>{if(this.dirty){this.setNotice(SEUNGBONG_PANEL_T.panel_161);this.dirty=false;}this.renderWorkshop()}));
    else this.contents.append(el('p','sb-muted',SEUNGBONG_PANEL_T.panel_162));
    this.contents.append(this.handles(handle,v=>{handle=v;this.dirty=!!c&&handle!==c.handle;}));
    const row=el('div','sb-row');const bell=button('',SEUNGBONG_PANEL_T.panel_163,()=>{
      this.hooks.onHearBell?.();this.setNotice(SEUNGBONG_PANEL_T.panel_164);
    });row.append(bell);
    if(c){const apply=button('seungbong-handle-apply',SEUNGBONG_PANEL_T.panel_154,()=>this.edit({type:'edit',id:c.id,revision:c.revision,handle}),'sb-btn sb-primary');apply.disabled=!this.writable;row.append(apply);}
    else row.append(button('',SEUNGBONG_PANEL_T.panel_165,()=>this.close()));
    this.contents.append(row);
  }
  private renderSeason():void {
    const m=this.memory;if(!m)return;
    this.contents.replaceChildren(el('p','sb-muted',SEUNGBONG_PANEL_T.panel_166));
    for(const season of ['base','spring','summer','autumn','winter'] as const){
      const b=button('',SEASON_LABEL[season],()=>this.edit({type:'season',season},()=>{this.renderSeason();this.setNotice(SEUNGBONG_PANEL_T.panel_167)}),'sb-btn sb-card-choice');
      b.disabled=!this.writable;pressed(b,m.season===season);this.contents.append(b);
    }
  }

  dispose():void {
    this.close(false);this.context.remove();this.reply.remove();this.dialog.remove();this.journalButton.remove();this.mini.remove();
  }
}
