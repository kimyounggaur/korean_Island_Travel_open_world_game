import { DEOKJEOK_COPY } from "./deokjeok-panel-copy";
import type { DeokjeokMemory, DeokjeokAction } from '../deokjeok/memory';
import { DEFAULT_FLAG, FLAG_COLORS, flagSvg, type FlagDesign } from '../deokjeok/flag';
import { APPEARANCE_OPTIONS, BUILTIN_ITEMS, CABIN_SLOTS, compatibleCabinReference, defaultCabin, normalizeBoatName, placeCabin, swapCabin, type Appearance, type Cabin, type CabinReference, type CabinSlot } from '../deokjeok/wardrobe';
import { SEASON_DETAILS, concertOffer } from '../deokjeok/concert';
import type { LinkResult } from '../deokjeok/links';
import { cabinWalkControls } from './cabin-walk-controls';
import { mountBoatPreview, mountCabinPreview } from '../render/deokjeok-preview';
import './deokjeok.css';

export type DeokjeokMode = 'workshop' | 'appearance' | 'cabin' | 'cafe' | 'talk' | 'observe';
export type DeokjeokPanelAction = DeokjeokMode | 'return';
export interface DeokjeokActionView { id: DeokjeokPanelAction; label: string }
export type DeokjeokResident = 'doyun'|'yunseul'|'naru'|'eunha'|'bori'|'danchu';
export interface DeokjeokPanelOptions {
  canPair?: boolean; canEdit?: boolean; writable?: boolean; persistent?: boolean;
  resident?: DeokjeokResident; observation?: 'fan'|'stack'|'bend'|'pebble'|'hill';
  hour?: number; links?: readonly {ref: CabinReference; label: string; notice?:string}[];
  lowMotion?: boolean; distanceToBoat?: number;
  resolveCabin?: (ref: CabinReference) => LinkResult;
}
export interface DeokjeokPanelHooks {
  onOpenChange(open: boolean): void;
  onAction(action: DeokjeokPanelAction): void;
  onMutate(action: DeokjeokAction, expected: DeokjeokMemory): Promise<{ok: boolean; persisted?: boolean; memory: DeokjeokMemory; reason?: string}>;
  onMusic?(): void; onReturn?(): void; onStamp?(): void; onWalk?(): void;
}
const TITLES: Record<DeokjeokMode,string> = {workshop:DEOKJEOK_COPY.deokjeok_panel_01,appearance:DEOKJEOK_COPY.deokjeok_panel_02,cabin:DEOKJEOK_COPY.deokjeok_panel_03,cafe:DEOKJEOK_COPY.deokjeok_panel_04,talk:DEOKJEOK_COPY.deokjeok_panel_05,observe:DEOKJEOK_COPY.deokjeok_panel_06};
const SHAPES = {rect:DEOKJEOK_COPY.deokjeok_panel_07,fork:DEOKJEOK_COPY.deokjeok_panel_08,round:DEOKJEOK_COPY.deokjeok_panel_09} as const;
const BASES = {glass:DEOKJEOK_COPY.deokjeok_panel_10,navy:DEOKJEOK_COPY.deokjeok_panel_11,coral:DEOKJEOK_COPY.deokjeok_panel_12,cream:DEOKJEOK_COPY.deokjeok_panel_13,pine:DEOKJEOK_COPY.deokjeok_panel_14,dusk:DEOKJEOK_COPY.deokjeok_panel_15} as const;
const MOTIFS = {pine:DEOKJEOK_COPY.deokjeok_panel_16,pebble:DEOKJEOK_COPY.deokjeok_panel_17,reed:DEOKJEOK_COPY.deokjeok_panel_18} as const;
const INKS = {light:DEOKJEOK_COPY.deokjeok_panel_19,dark:DEOKJEOK_COPY.deokjeok_panel_20} as const;
const PLACEMENTS = {center:DEOKJEOK_COPY.deokjeok_panel_21,left:DEOKJEOK_COPY.deokjeok_panel_22,right:DEOKJEOK_COPY.deokjeok_panel_23} as const;
const VARIATIONS = {plain:DEOKJEOK_COPY.deokjeok_panel_24,fan:DEOKJEOK_COPY.deokjeok_panel_25,stack:DEOKJEOK_COPY.deokjeok_panel_26,bend:DEOKJEOK_COPY.deokjeok_panel_27} as const;
const SLOT_NAMES: Record<CabinSlot,string> = {wallA:DEOKJEOK_COPY.deokjeok_panel_28,wallB:DEOKJEOK_COPY.deokjeok_panel_29,shelfL:DEOKJEOK_COPY.deokjeok_panel_30,shelfR:DEOKJEOK_COPY.deokjeok_panel_31,desk:DEOKJEOK_COPY.deokjeok_panel_32,radio:DEOKJEOK_COPY.deokjeok_panel_33};
const RESIDENTS = {
  doyun:[DEOKJEOK_COPY.deokjeok_panel_34,DEOKJEOK_COPY.deokjeok_panel_35,DEOKJEOK_COPY.deokjeok_panel_36],
  yunseul:[DEOKJEOK_COPY.deokjeok_panel_37,DEOKJEOK_COPY.deokjeok_panel_38,DEOKJEOK_COPY.deokjeok_panel_39],
  naru:[DEOKJEOK_COPY.deokjeok_panel_40,DEOKJEOK_COPY.deokjeok_panel_41,DEOKJEOK_COPY.deokjeok_panel_42],
  eunha:[DEOKJEOK_COPY.deokjeok_panel_43,DEOKJEOK_COPY.deokjeok_panel_44,DEOKJEOK_COPY.deokjeok_panel_45],
  bori:[DEOKJEOK_COPY.deokjeok_panel_46,DEOKJEOK_COPY.deokjeok_panel_47,DEOKJEOK_COPY.deokjeok_panel_48],
  danchu:[DEOKJEOK_COPY.deokjeok_panel_49,DEOKJEOK_COPY.deokjeok_panel_50,DEOKJEOK_COPY.deokjeok_panel_51],
} as const;
const SEASONS = {base:[DEOKJEOK_COPY.deokjeok_panel_52,DEOKJEOK_COPY.deokjeok_panel_53],spring:[DEOKJEOK_COPY.deokjeok_panel_54,DEOKJEOK_COPY.deokjeok_panel_55],summer:[DEOKJEOK_COPY.deokjeok_panel_56,DEOKJEOK_COPY.deokjeok_panel_57],autumn:[DEOKJEOK_COPY.deokjeok_panel_58,DEOKJEOK_COPY.deokjeok_panel_59],winter:[DEOKJEOK_COPY.deokjeok_panel_60,DEOKJEOK_COPY.deokjeok_panel_61]} as const;
const clone = <T>(v:T):T => structuredClone(v);
const same = (a:unknown,b:unknown) => JSON.stringify(a) === JSON.stringify(b);
function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',txt=''):HTMLElementTagNameMap[K] {
  const e=document.createElement(tag); e.className=cls; e.textContent=txt; return e;
}
function btn(label:string,action:()=>void,cls='dj-btn',id=''):HTMLButtonElement {
  const b=el('button',cls,label); b.type='button'; b.dataset.djFocus=label; if(id)b.id=id; b.addEventListener('click',action); return b;
}
function pressed(b:HTMLButtonElement,v:boolean) { b.setAttribute('aria-pressed',String(v)); return b; }
function group(label:string):HTMLFieldSetElement {
  const f=el('fieldset','dj-choice-group'); f.append(el('legend','',label)); return f;
}
function controls(...children:HTMLElement[]):HTMLDivElement {
  const n=el('div','dj-controls'); n.append(...children); return n;
}
export function flagLabel(d:FlagDesign):string {
  return [BASES[d.base],SHAPES[d.shape],MOTIFS[d.motif],INKS[d.ink],d.variation!=='plain'?VARIATIONS[d.variation]:''].filter(Boolean).join(', ');
}
export function flagDesignKey(d:FlagDesign):string {
  return JSON.stringify([d.shape,d.base,d.ink,d.motif,d.placement,d.variation,d.trim,d.stitchRef??null]);
}
export function availableVariations(motif:FlagDesign['motif'],seen:readonly string[]):FlagDesign['variation'][] {
  const match={pine:'fan',pebble:'stack',reed:'bend'} as const;
  return seen.includes(match[motif])?['plain',match[motif]]:['plain'];
}
function flagImage(d:FlagDesign,caption=''):HTMLElement {
  const f=el('figure','dj-flag');
  const image=el('img'); image.alt=flagLabel(d); image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(flagSvg(d));
  f.append(image); if(caption)f.append(el('figcaption','',caption)); return f;
}
function itemLabel(ref:CabinReference|null,flags:DeokjeokMemory['flags'],resolve?:DeokjeokPanelOptions['resolveCabin']):string {
  if(!ref)return DEOKJEOK_COPY.deokjeok_panel_62;
  if(ref.kind==='builtin')return BUILTIN_ITEMS[ref.item]?.label??DEOKJEOK_COPY.deokjeok_panel_63;
  if(ref.kind==='flag'){const f=flags.find(f=>f.id===ref.id);return f?flagLabel(f):DEOKJEOK_COPY.deokjeok_panel_64;}
  const result=resolve?.(ref);
  return result?.status==='ready'?result.label:result?.status==='changed'?DEOKJEOK_COPY.deokjeok_panel_65:result?.label??DEOKJEOK_COPY.deokjeok_panel_66;
}
function boatSketch(a:Appearance,flag?:FlagDesign,angle='back'):HTMLElement {
  const n=el('div','dj-boat-mini'); n.dataset.angle=angle;
  n.setAttribute('role','img'); n.setAttribute('aria-label',DEOKJEOK_COPY.deokjeok_panel_67+(flag?flagLabel(flag):DEOKJEOK_COPY.deokjeok_panel_68));
  const h=APPEARANCE_OPTIONS.hull.find(o=>o.id===a.hull)?.color??'#eae2cd';
  const r=APPEARANCE_OPTIONS.roof.find(o=>o.id===a.roof)?.color??'#3a7478';
  const deck=APPEARANCE_OPTIONS.deck.find(o=>o.id===a.deck)?.color??'#c6a67c';
  n.style.setProperty('--hull',h);n.style.setProperty('--roof',r);n.style.setProperty('--deck',deck);
  const body=el('div','dj-boat-body'); body.append(el('div','dj-boat-hull'),el('div','dj-boat-deck'),el('div','dj-boat-cabin'),el('div','dj-boat-roof'),el('div','dj-boat-window'),el('div','dj-boat-mast'),el('div','dj-boat-orange'));
  if(flag){const f=flagImage(flag);f.classList.add('dj-boat-flag');body.append(f);}
  if(a.name||a.nameplate!=='original'){const name=el('span','dj-boat-name',a.name||DEOKJEOK_COPY.deokjeok_panel_69);name.dataset.wood=a.nameplate;body.append(name);}
  n.append(body,el('small','dj-preview-hint',DEOKJEOK_COPY.deokjeok_panel_70));return n;
}

/** 화면은 위치 판정을 하지 않는다. 모든 실제 저장과 재생은 controller에 위임한다. */
export class DeokjeokPanel {
  private readonly context=el('div','dj-context');
  private readonly reply=el('aside','dj-reply');
  private readonly performance=el('aside','dj-performance');
  private readonly dialog=el('dialog','dj-dialog');
  private readonly title=el('h2');
  private readonly preview=el('div','dj-preview');
  private readonly content=el('div','dj-content');
  private readonly footer=el('footer','dj-footer');
  private readonly notice=el('p','dj-notice');
  private readonly confirmBox=el('div','dj-confirm');
  private readonly closeButton:HTMLButtonElement;
  private mode:DeokjeokMode|null=null;
  private opts:DeokjeokPanelOptions={};
  private memory:DeokjeokMemory|null=null;
  private expected:DeokjeokMemory|null=null;
  private opener:HTMLElement|null=null;
  private actionKey='';
  private life=0;
  private busy=false;
  private dirty=false;
  private actions:readonly DeokjeokActionView[]=[];
  private draft:FlagDesign=clone(DEFAULT_FLAG);
  private undo:FlagDesign[]=[];
  private stamped=false;
  private stage:'make'|'samples'|'boat'='make';
  private boatView='back';
  private showOriginal=false;
  private appearance:Appearance|null=null;
  private cabin:Cabin|null=null;
  private selectedSlot:CabinSlot='wallA';
  private roomAngle=0;
  private roomPitch=0;
  private boatForm:'survey'|'speed'='survey';
  private model: {kind:'boat';node:HTMLElement;handle:ReturnType<typeof mountBoatPreview>} | {kind:'cabin';node:HTMLElement;handle:ReturnType<typeof mountCabinPreview>} | null=null;
  private recover:{generation:number;draft:FlagDesign;undo:FlagDesign[];stamped:boolean}|null=null;

  constructor(private readonly hooks:DeokjeokPanelHooks) {
    this.context.id='deokjeok-context'; this.context.hidden=true;
    this.context.setAttribute('role','group'); this.context.setAttribute('aria-label',DEOKJEOK_COPY.deokjeok_panel_71);
    this.reply.id='deokjeok-reply'; this.reply.hidden=true; this.reply.setAttribute('role','status');
    this.performance.id='deokjeok-performance'; this.performance.hidden=true;
    this.performance.setAttribute('aria-label',DEOKJEOK_COPY.deokjeok_panel_72); // 매 박자를 읽지 않는다.
    this.dialog.id='deokjeok-panel'; this.title.id='deokjeok-title';
    this.dialog.setAttribute('aria-labelledby',this.title.id);
    this.preview.setAttribute('aria-label',DEOKJEOK_COPY.deokjeok_panel_73);
    this.notice.setAttribute('role','status'); this.notice.id='deokjeok-notice';
    this.confirmBox.hidden=true;
    const header=el('header','dj-head');
    const subtitle=el('small','dj-subtitle',DEOKJEOK_COPY.deokjeok_panel_74);
    const heading=el('div'); heading.append(subtitle,this.title);
    this.closeButton=btn(DEOKJEOK_COPY.deokjeok_panel_75,()=>this.close(),'dj-btn dj-close','deokjeok-close');
    header.append(heading,this.closeButton);
    const body=el('div','dj-body'); body.append(this.preview,this.content);
    this.dialog.append(header,body,this.confirmBox,this.notice,this.footer);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});
    this.dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'&&!e.isComposing){e.preventDefault();if(!this.confirmBox.hidden){this.dismissConfirm();return;} this.close();}
    });
    this.dialog.addEventListener('keyup',e=>e.stopPropagation());
    this.dialog.addEventListener('close',()=>{if(this.mode&&!this.dialog.open)this.finishClose(true);});
    document.body.append(this.context,this.reply,this.performance,this.dialog);
  }
  get isOpen():boolean {return this.dialog.open;}
  get currentMode():DeokjeokMode|null{return this.mode;}
  setActions(actions:readonly DeokjeokActionView[]):void {
    const sig=JSON.stringify(actions); this.actions=actions;
    if(sig!==this.actionKey){
      this.actionKey=sig;
      const focus=(document.activeElement as HTMLElement|null)?.dataset.action;
      this.context.replaceChildren(...actions.map(({id,label})=>{
        const b=btn(label,()=>this.hooks.onAction(id),'dj-context-btn');b.dataset.action=id;return b;
      }));
      if(focus)Array.from(this.context.querySelectorAll('button')).find(b=>b.dataset.action===focus)?.focus({preventScroll:true});
    }
    this.updateContext();
  }
  private updateContext(){this.context.hidden=this.isOpen||!this.actions.length;}
  setReply(message:string|null):void {if(this.reply.textContent!==message)this.reply.textContent=message??'';this.reply.hidden=!message||this.isOpen;}
  setPerformance(bar:number|null,label?:string):void {
    if(bar===null){this.performance.hidden=true;this.performance.textContent='';return;}
    this.performance.hidden=false;
    const text=label??(DEOKJEOK_COPY.deokjeok_panel_76+Math.max(1,Math.min(4,bar))+DEOKJEOK_COPY.deokjeok_panel_77);
    if(text!==this.performance.textContent)this.performance.textContent=text;
  }
  setNotice(message:string):void {this.notice.textContent=message;}
  open(mode:DeokjeokMode,memory:DeokjeokMemory,options:DeokjeokPanelOptions={}):void {
    if(this.isOpen)this.close(true,false);
    this.mode=mode;this.opts=options;this.memory=clone(memory);this.expected=clone(memory);
    this.life++;this.busy=false;this.dirty=false;this.closeButton.disabled=false;this.notice.textContent='';this.dismissConfirm();
    this.opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.title.textContent=TITLES[mode];
    this.draft=clone(DEFAULT_FLAG);this.undo=[];this.stamped=false;this.stage='make';
    if(mode==='workshop'&&this.recover?.generation===memory.generation){
      ({draft:this.draft,undo:this.undo,stamped:this.stamped}=clone(this.recover));
      this.dirty=true;this.setNotice(DEOKJEOK_COPY.deokjeok_panel_78);
    }
    this.recover=null;this.appearance=clone(memory.appearance);this.cabin=clone(memory.cabin);
    this.selectedSlot='wallA';this.boatView='back';this.showOriginal=false;this.roomAngle=0;this.roomPitch=0;this.boatForm='survey';
    this.dialog.showModal();this.updateContext();this.reply.hidden=true;this.render();
    this.closeButton.focus({preventScroll:true});this.hooks.onOpenChange(true);
  }
  refresh(memory:DeokjeokMemory,options?:DeokjeokPanelOptions):void {
    const old=this.memory;this.memory=clone(memory);if(options)this.opts={...this.opts,...options};
    if(!this.isOpen)return;
    if(this.expected?.generation!==memory.generation){this.recover=null;this.close(true,false);return;}
    if(this.busy)return;
    if(old?.version===memory.version){if(options&&this.mode==='cabin')this.render();return;}
    if(this.dirty){this.setNotice(DEOKJEOK_COPY.deokjeok_panel_79);return;}
    this.expected=clone(memory);this.appearance=clone(memory.appearance);this.cabin=clone(memory.cabin);this.render();
  }
  close(force=false,restoreFocus=true):void {
    if(!this.isOpen&&!this.mode)return;
    if(!force&&this.busy){this.setNotice(DEOKJEOK_COPY.deokjeok_panel_80);return;}
    if(!force&&this.dirty){
      this.confirm(DEOKJEOK_COPY.deokjeok_panel_81,DEOKJEOK_COPY.deokjeok_panel_82,()=>{this.dirty=false;this.close(true,restoreFocus);},DEOKJEOK_COPY.deokjeok_panel_83);return;
    }
    if(force&&this.dirty&&this.mode==='workshop'&&this.memory&&this.expected?.generation===this.memory.generation)
      this.recover={generation:this.memory.generation,draft:clone(this.draft),undo:clone(this.undo),stamped:this.stamped};
    if(this.dialog.open)this.dialog.close();this.finishClose(restoreFocus);
  }
  private finishClose(restoreFocus:boolean):void {
    if(!this.mode)return;
    const opener=this.opener,action=opener?.dataset.action;
    this.life++;this.mode=null;this.busy=false;this.dirty=false;this.closeButton.disabled=false;this.opener=null;
    this.dialog.removeAttribute('aria-busy');this.dismissConfirm();
    this.clearModel();this.preview.replaceChildren();this.content.replaceChildren();this.footer.replaceChildren();this.notice.textContent='';
    this.updateContext();this.hooks.onOpenChange(false);
    if(restoreFocus){const fallback=Array.from(this.context.querySelectorAll('button')).find(b=>b.dataset.action===action);(opener?.isConnected&&opener.getClientRects().length?opener:fallback)?.focus({preventScroll:true});}
  }
  destroy():void {this.close(true,false);this.dialog.remove();this.context.remove();this.reply.remove();this.performance.remove();}
  private confirm(message:string,label:string,yes:()=>void,no:string=DEOKJEOK_COPY.deokjeok_panel_84):void {
    this.confirmBox.hidden=false;
    const accept=btn(label,()=>{this.dismissConfirm();yes();},'dj-btn dj-primary');
    const cancel=btn(no,()=>this.dismissConfirm());
    this.confirmBox.replaceChildren(el('p','',message),controls(cancel,accept));cancel.focus({preventScroll:true});
  }
  private dismissConfirm():void {this.confirmBox.hidden=true;this.confirmBox.replaceChildren();}
  private canWrite():boolean{return this.opts.writable!==false&&!this.busy;}
  private mutate(action:DeokjeokAction,onDone?:()=>void):void {
    if(!this.expected||!this.canWrite())return;
    const generation=this.life,expected=clone(this.expected);
    this.busy=true;this.dialog.setAttribute('aria-busy','true');this.setNotice(DEOKJEOK_COPY.deokjeok_panel_85);
    this.dialog.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('button,input,select').forEach(b=>b.disabled=true);
    void Promise.resolve().then(()=>this.hooks.onMutate(action,expected)).then(result=>{
      if(this.life!==generation)return;
      this.busy=false;this.dialog.removeAttribute('aria-busy');this.closeButton.disabled=false;
      if(result.ok){
        this.memory=clone(result.memory);this.expected=clone(result.memory);this.dirty=false;
        this.appearance=clone(result.memory.appearance);this.cabin=clone(result.memory.cabin);
        this.setNotice(result.persisted?DEOKJEOK_COPY.deokjeok_panel_86:DEOKJEOK_COPY.deokjeok_panel_87);onDone?.();this.render();
      }else{
        this.memory=clone(result.memory);
        if(result.memory.generation!==expected.generation){this.recover=null;this.close(true,false);return;}
        this.render();this.setNotice(DEOKJEOK_COPY.deokjeok_panel_88);
        if(result.memory.version!==expected.version){
          const retry=btn(DEOKJEOK_COPY.deokjeok_panel_89,()=>{
            this.expected=clone(result.memory);this.setNotice(DEOKJEOK_COPY.deokjeok_panel_90);this.render();
          });this.footer.append(retry);
        }
      }
    }).catch(()=>{
      if(this.life!==generation)return;
      this.busy=false;this.dialog.removeAttribute('aria-busy');this.closeButton.disabled=false;this.render();this.setNotice(DEOKJEOK_COPY.deokjeok_panel_91);
    });
  }
  private clearModel():void {
    if(this.model){this.model.handle.dispose();this.model.node.remove();this.model=null;}
  }
  private showBoat(a:Appearance,flag:FlagDesign|null):void {
    if(this.model?.kind!=='boat'){
      this.clearModel();
      const node=el('div','dj-model-view');
      this.preview.append(node);
      this.model={kind:'boat',node,handle:mountBoatPreview(node,a,flag,this.boatForm)};
    }else{
      this.preview.append(this.model.node);this.model.handle.update(a,flag,this.boatForm);
    }
    const model=this.model;
    if(model?.kind==='boat'){
      const h=model.handle as typeof model.handle & {angle?:(view:'back'|'side'|'top')=>void};
      h.angle?.(this.boatView as 'back'|'side'|'top');
      if(!model.node.querySelector('canvas'))this.preview.append(boatSketch(a,flag??undefined,this.boatView));
    }
  }
  private showCabin(cabin:Cabin):void {
    if(this.model?.kind!=='cabin'){
      this.clearModel();
      const node=el('div','dj-model-view');
      this.preview.append(node);
      this.model={kind:'cabin',node,handle:mountCabinPreview(node,cabin,
        ref=>this.opts.resolveCabin?.(ref),id=>this.memory?.flags.find(f=>f.id===id))};
    }else{
      this.preview.append(this.model.node);this.model.handle.update(cabin);
    }
    this.model.handle.view(this.roomAngle,this.roomPitch);
  }
  private render():void {
    if(!this.mode||!this.memory)return;
    const focused=(document.activeElement as HTMLElement|null)?.dataset.djFocus;
    const needsModel=this.mode==='appearance'||this.mode==='cabin'||this.mode==='workshop'&&this.stage==='boat';
    if(!needsModel)this.clearModel();
    this.preview.replaceChildren();this.content.replaceChildren();this.footer.replaceChildren();
    this.dialog.dataset.mode=this.mode;
    if(this.opts.persistent===false)this.dialog.dataset.temporary='true';else delete this.dialog.dataset.temporary;
    switch(this.mode){
      case 'workshop':this.renderWorkshop();break;
      case 'appearance':this.renderAppearance();break;
      case 'cabin':this.renderCabin();break;
      case 'cafe':this.renderCafe();break;
      case 'talk':this.renderTalk();break;
      case 'observe':this.renderObserve();break;
    }
    if(this.opts.writable===false)this.setNotice(DEOKJEOK_COPY.deokjeok_panel_92);
    if(focused)Array.from(this.dialog.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.dataset.djFocus===focused&&!b.disabled)?.focus({preventScroll:true});
  }
  private selections<T extends string>(name:string,labels:Record<T,string>,current:T,onChange:(v:T)=>void,colors?:Record<T,string>):HTMLElement {
    const f=group(name),row=el('div','dj-choices');
    for(const [value,label] of Object.entries(labels) as [T,string][]){
      const b=pressed(btn(label,()=>onChange(value)),value===current);
      if(colors){const sw=el('span','dj-swatch');sw.style.backgroundColor=colors[value];sw.setAttribute('aria-hidden','true');b.prepend(sw);}
      b.dataset.value=value;row.append(b);
    }
    f.append(row);return f;
  }
  private changeFlag<K extends keyof FlagDesign>(key:K,value:FlagDesign[K]):void {
    if(this.draft[key]===value)return;
    this.undo.push(clone(this.draft));this.undo=this.undo.slice(-10);
    this.draft={...this.draft,[key]:value};
    if(key==='motif'&&!availableVariations(this.draft.motif,this.memory?.seenPatterns??[]).includes(this.draft.variation))this.draft.variation='plain';
    this.stamped=false;this.dirty=true;this.render();
    const selected=this.content.querySelector<HTMLButtonElement>(`[data-value="${String(value)}"][aria-pressed="true"]`);selected?.focus({preventScroll:true});
  }
  private renderWorkshop():void {
    const m=this.memory!;
    const nav=controls(...(['make','samples']as const).map((s)=>pressed(btn(s==='make'?DEOKJEOK_COPY.deokjeok_panel_93:DEOKJEOK_COPY.deokjeok_panel_94+m.flags.length+'/12',()=>{this.stage=s;this.render();},'dj-btn dj-tab'),this.stage===s||s==='make'&&this.stage==='boat')));
    this.content.append(nav);
    if(this.stage==='samples'){
      const active=m.flags.find(f=>f.id===m.pairId);
      this.preview.append(el('h3','',active?DEOKJEOK_COPY.deokjeok_panel_95:DEOKJEOK_COPY.deokjeok_panel_96),active?flagImage(active,DEOKJEOK_COPY.deokjeok_panel_97):el('div','dj-empty',DEOKJEOK_COPY.deokjeok_panel_98));
      const list=el('div','dj-samples');
      if(!m.flags.length)list.append(el('p','dj-empty',DEOKJEOK_COPY.deokjeok_panel_99));
      for(const f of m.flags){
        const item=el('article','dj-sample');item.append(flagImage(f),el('p','',flagLabel(f)+(m.pairId===f.id?DEOKJEOK_COPY.deokjeok_panel_100:'')));
        const use=btn(DEOKJEOK_COPY.deokjeok_panel_101,()=>{this.draft=clone(f);this.stage='make';this.stamped=true;this.undo=[];this.render();});
        const apply=btn(DEOKJEOK_COPY.deokjeok_panel_102,()=>this.mutate({type:'pair',id:f.id}),'dj-btn dj-primary');
        apply.disabled=!this.opts.canPair||!this.canWrite()||m.pairId===f.id;
        const erase=btn(DEOKJEOK_COPY.deokjeok_panel_103,()=>this.confirm(DEOKJEOK_COPY.deokjeok_panel_104,DEOKJEOK_COPY.deokjeok_panel_105,()=>this.mutate({type:'deleteFlag',id:f.id})));
        erase.disabled=!this.canWrite();item.append(controls(use,apply,erase));list.append(item);
      }
      this.content.append(list);
      if(m.pairId){const remove=btn(DEOKJEOK_COPY.deokjeok_panel_106,()=>this.confirm(DEOKJEOK_COPY.deokjeok_panel_107,DEOKJEOK_COPY.deokjeok_panel_108,()=>this.mutate({type:'unpair'})));remove.disabled=!this.opts.canPair||!this.canWrite();this.footer.append(remove);}
      if(this.hooks.onReturn)this.footer.append(btn(DEOKJEOK_COPY.deokjeok_panel_109,()=>{this.close(true);this.hooks.onReturn?.();},'dj-btn dj-primary'));
      return;
    }
    if(this.stage==='boat'){
      this.showBoat(m.appearance,this.showOriginal?null:this.draft);this.preview.append(flagImage(this.draft,DEOKJEOK_COPY.deokjeok_panel_110));
      this.preview.append(controls(...['back','side','top'].map((s,i)=>pressed(btn([DEOKJEOK_COPY.deokjeok_panel_111,DEOKJEOK_COPY.deokjeok_panel_112,DEOKJEOK_COPY.deokjeok_panel_113][i],()=>{this.boatView=s;this.render();}),s===this.boatView)),btn(this.showOriginal?DEOKJEOK_COPY.deokjeok_panel_114:DEOKJEOK_COPY.deokjeok_panel_115,()=>{this.showOriginal=!this.showOriginal;this.render();})));
      this.preview.append(this.formControls());
      this.content.append(el('h3','',DEOKJEOK_COPY.deokjeok_panel_116),el('p','',flagLabel(this.draft)),el('p','dj-help',DEOKJEOK_COPY.deokjeok_panel_117));
      const duplicate=m.flags.find(f=>flagDesignKey(f)===flagDesignKey(this.draft));
      if(duplicate)this.content.append(el('p','dj-note',DEOKJEOK_COPY.deokjeok_panel_118));
      const apply=btn(duplicate?DEOKJEOK_COPY.deokjeok_panel_119:DEOKJEOK_COPY.deokjeok_panel_120,()=>this.saveFlag(true),'dj-btn dj-primary','deokjeok-apply');
      apply.disabled=!this.opts.canPair||!this.canWrite();
      if(!this.opts.canPair)this.content.append(el('p','dj-note',DEOKJEOK_COPY.deokjeok_panel_121));
      const sample=btn(duplicate?DEOKJEOK_COPY.deokjeok_panel_122:DEOKJEOK_COPY.deokjeok_panel_123,()=>this.saveFlag(false),'dj-btn','deokjeok-save-sample');sample.disabled=!this.canWrite();
      this.footer.append(btn(DEOKJEOK_COPY.deokjeok_panel_124,()=>{this.stage='make';this.render();}),sample,apply);return;
    }
    const cloth=el('div','dj-cloth-pair');
    cloth.append(flagImage(this.draft,DEOKJEOK_COPY.deokjeok_panel_125),flagImage(this.draft,DEOKJEOK_COPY.deokjeok_panel_126));
    if(this.stamped)cloth.dataset.stamped='true';
    this.preview.append(el('h3','',DEOKJEOK_COPY.deokjeok_panel_127),cloth,el('p','dj-help',this.stamped?DEOKJEOK_COPY.deokjeok_panel_128:DEOKJEOK_COPY.deokjeok_panel_129));
    this.content.append(this.selections(DEOKJEOK_COPY.deokjeok_panel_130,SHAPES,this.draft.shape,v=>this.changeFlag('shape',v)),
      this.selections(DEOKJEOK_COPY.deokjeok_panel_131,BASES,this.draft.base,v=>this.changeFlag('base',v),FLAG_COLORS),
      this.selections(DEOKJEOK_COPY.deokjeok_panel_132,MOTIFS,this.draft.motif,v=>this.changeFlag('motif',v)),
      this.selections(DEOKJEOK_COPY.deokjeok_panel_133,INKS,this.draft.ink,v=>this.changeFlag('ink',v)),
      this.selections(DEOKJEOK_COPY.deokjeok_panel_134,PLACEMENTS,this.draft.placement,v=>this.changeFlag('placement',v)));
    const options=availableVariations(this.draft.motif,m.seenPatterns);
    if(options.length>1)this.content.append(this.selections(DEOKJEOK_COPY.deokjeok_panel_135,Object.fromEntries(options.map(o=>[o,VARIATIONS[o]])) as Record<FlagDesign['variation'],string>,this.draft.variation,v=>this.changeFlag('variation',v)));
    const stitches=(this.opts.links??[]).filter(o=>o.ref.kind==='stitch');
    if(this.draft.stitchRef||stitches.length){
      const trim=group(DEOKJEOK_COPY.deokjeok_panel_136);
      trim.append(btn(DEOKJEOK_COPY.deokjeok_panel_137,()=>{
        this.undo.push(clone(this.draft));this.undo=this.undo.slice(-10);
        this.draft={...this.draft,trim:'plain',stitchRef:null};this.stamped=false;this.dirty=true;this.render();
      }));
      for(const {ref,label} of stitches)if(ref.kind==='stitch')trim.append(btn(label,()=>{
        this.undo.push(clone(this.draft));this.undo=this.undo.slice(-10);
        this.draft={...this.draft,trim:'stitched',stitchRef:{cardId:ref.cardId,soundRevision:ref.soundRevision,generation:ref.generation}};
        this.stamped=false;this.dirty=true;this.render();
      }));
      this.content.append(trim);
    }
    const undo=btn(DEOKJEOK_COPY.deokjeok_panel_138,()=>{
      const prev=this.undo.pop();if(prev){this.draft=prev;this.stamped=false;this.dirty=true;this.render();}
    });undo.disabled=!this.undo.length;
    const stamp=btn(this.stamped?DEOKJEOK_COPY.deokjeok_panel_139:DEOKJEOK_COPY.deokjeok_panel_140,()=>{
      this.stamped=true;this.dirty=true;this.hooks.onStamp?.();this.render();
    },'dj-btn','deokjeok-stamp');
    const next=btn(DEOKJEOK_COPY.deokjeok_panel_141,()=>{this.stage='boat';this.render();},'dj-btn dj-primary','deokjeok-preview');next.disabled=!this.stamped;
    this.footer.append(undo,stamp,next);
  }
  private saveFlag(pair:boolean,replaceId?:string):void {
    const m=this.memory!;
    const duplicate=m.flags.find(f=>flagDesignKey(f)===flagDesignKey(this.draft));
    if(!duplicate&&m.flags.length>=12&&!replaceId){
      const list=el('div','dj-replace-list');
      for(const f of m.flags){

        const b=btn(flagLabel(f)+(f.id===m.pairId?DEOKJEOK_COPY.deokjeok_panel_142:''),()=>this.confirm(DEOKJEOK_COPY.deokjeok_panel_143,DEOKJEOK_COPY.deokjeok_panel_144,()=>this.saveFlag(pair,f.id)));
        list.append(b);
      }
      this.confirmBox.hidden=false;this.confirmBox.replaceChildren(el('p','',DEOKJEOK_COPY.deokjeok_panel_145),list,btn(DEOKJEOK_COPY.deokjeok_panel_146,()=>this.dismissConfirm()));
      return;
    }
    const design=clone(this.draft);
    const payload={shape:design.shape,base:design.base,ink:design.ink,motif:design.motif,placement:design.placement,variation:design.variation,trim:design.trim,stitchRef:design.stitchRef??null};
    this.mutate(duplicate&&pair?{type:'pair',id:duplicate.id}:{type:'saveFlag',design:payload,pair,replaceId},()=>{
      this.stage='samples';this.returnOptions();
    });
  }
  private returnOptions():void {
    // 화면은 그대로 두고, 성공 결과는 render된 견본첩에서 확인한다.
    this.stamped=false;this.undo=[];
  }
  private formControls():HTMLElement {
    return controls(...(['survey','speed']as const).map((form,i)=>pressed(btn(i===0?DEOKJEOK_COPY.deokjeok_panel_147:DEOKJEOK_COPY.deokjeok_panel_148,()=>{this.boatForm=form;this.render();}),this.boatForm===form)));
  }
  private renderAppearance():void {
    const m=this.memory!,a=this.appearance!;
    this.showBoat(this.showOriginal?m.appearance:a,m.flags.find(f=>f.id===m.pairId)??null);
    this.preview.append(controls(...['back','side','top'].map((s,i)=>pressed(btn([DEOKJEOK_COPY.deokjeok_panel_149,DEOKJEOK_COPY.deokjeok_panel_150,DEOKJEOK_COPY.deokjeok_panel_151][i],()=>{this.boatView=s;this.render();}),s===this.boatView)),btn(this.showOriginal?DEOKJEOK_COPY.deokjeok_panel_152:DEOKJEOK_COPY.deokjeok_panel_153,()=>{this.showOriginal=!this.showOriginal;this.render();})));
    this.preview.append(this.formControls());
    for(const key of ['hull','roof','nameplate','deck','rope','lamp'] as const){
      const titles={hull:DEOKJEOK_COPY.deokjeok_panel_154,roof:DEOKJEOK_COPY.deokjeok_panel_155,nameplate:DEOKJEOK_COPY.deokjeok_panel_156,deck:DEOKJEOK_COPY.deokjeok_panel_157,rope:DEOKJEOK_COPY.deokjeok_panel_158,lamp:DEOKJEOK_COPY.deokjeok_panel_159};
      const f=group(titles[key]),row=el('div','dj-choices');
      for(const o of APPEARANCE_OPTIONS[key]){
        const b=pressed(btn(o.label,()=>{this.appearance={...this.appearance!,[key]:o.id};this.dirty=true;this.render();}),a[key]===o.id);
        if(o.color){const sw=el('span','dj-swatch');sw.style.backgroundColor=o.color;b.prepend(sw);}
        row.append(b);
      }f.append(row);this.content.append(f);
    }
    const label=el('label','dj-name-label',DEOKJEOK_COPY.deokjeok_panel_160);const inp=el('input','dj-name-input');inp.type='text';inp.value=a.name;inp.autocomplete='off';inp.spellcheck=false;
    inp.addEventListener('input',()=>{this.appearance={...this.appearance!,name:inp.value};this.dirty=true;});
    inp.addEventListener('blur',()=>{const name=normalizeBoatName(inp.value);this.appearance={...this.appearance!,name};inp.value=name;if(this.model?.kind==='boat')this.model.handle.update(this.appearance,m.flags.find(f=>f.id===m.pairId)??null,this.boatForm);});
    label.append(inp);this.content.append(label);
    const apply=btn(DEOKJEOK_COPY.deokjeok_panel_161,()=>this.mutate({type:'appearance',appearance:{...this.appearance!,name:normalizeBoatName(this.appearance!.name)}}),'dj-btn dj-primary');
    apply.disabled=!this.opts.canEdit||!this.canWrite();
    const reset=btn(DEOKJEOK_COPY.deokjeok_panel_162,()=>{this.appearance={hull:'original',roof:'original',nameplate:'original',name:'',deck:'original',rope:'original',lamp:'off'};this.dirty=true;this.render();});
    this.footer.append(reset,apply);
  }
  private renderCabin():void {
    const m=this.memory!,c=this.cabin!;
    this.preview.append(el('h3','',DEOKJEOK_COPY.deokjeok_panel_163));this.showCabin(c);
    if(this.model?.kind==='cabin')this.preview.append(cabinWalkControls(this.model.handle,()=>!!this.opts.lowMotion));
    const room=el('div','dj-room');room.style.setProperty('--room-rotation',this.roomAngle+'deg');
    for(const slot of CABIN_SLOTS){
      const b=pressed(btn('',()=>{this.selectedSlot=slot;this.render();},'dj-room-slot'),slot===this.selectedSlot);
      b.dataset.slot=slot;b.append(el('span','dj-room-slot-name',SLOT_NAMES[slot]),el('strong','',itemLabel(c[slot],m.flags,this.opts.resolveCabin)));
      const ref=c[slot];
      if(ref?.kind==='flag'){const f=m.flags.find(f=>f.id===ref.id);if(f)b.prepend(flagImage(f));}
      room.append(b);
    }
    this.content.append(room);
    this.preview.append(controls(btn(DEOKJEOK_COPY.deokjeok_panel_164,()=>{this.roomAngle=Math.max(-30,this.roomAngle-15);this.render();}),btn(DEOKJEOK_COPY.deokjeok_panel_165,()=>{this.roomAngle=Math.min(30,this.roomAngle+15);this.render();}),btn(DEOKJEOK_COPY.deokjeok_panel_166,()=>{this.roomPitch=Math.min(12,this.roomPitch+6);this.render();}),btn(DEOKJEOK_COPY.deokjeok_panel_167,()=>{this.roomPitch=Math.max(-12,this.roomPitch-6);this.render();})));
    const slot=this.selectedSlot;this.content.append(el('h3','',SLOT_NAMES[slot]),el('p','dj-help',DEOKJEOK_COPY.deokjeok_panel_168+itemLabel(c[slot],m.flags,this.opts.resolveCabin)));
    const list=el('div','dj-choices');
    const available: {ref:CabinReference;label:string}[]=[];
    for(const [item,desc] of Object.entries(BUILTIN_ITEMS)){
      if((desc.slots as readonly CabinSlot[]).includes(slot)&&(!['marimba','ijakSketchHigh','ijakSketchLow'].includes(item))&&(!['flowerVase','springPot','boatCard','autumnFrame','starLamp'].includes(item)||m.keepsakes.includes(item)))available.push({ref:{kind:'builtin',item,angle:0} as CabinReference,label:desc.label});
    }
    for(const f of m.flags)available.push({ref:{kind:'flag',id:f.id,angle:0},label:flagLabel(f)});
    available.push(...(this.opts.links??[]));
    for(const {ref,label} of available.filter(o=>compatibleCabinReference(slot,o.ref))){
      const b=pressed(btn(label,()=>this.chooseCabin(ref)),same(c[slot],ref));list.append(b);
    }
    this.content.append(list);
    const clear=btn(DEOKJEOK_COPY.deokjeok_panel_169,()=>{this.cabin={...c,[slot]:null};this.dirty=true;this.render();});clear.disabled=!c[slot];
    this.content.append(clear);
    const exchange=group(DEOKJEOK_COPY.deokjeok_panel_170);
    for(const to of CABIN_SLOTS.filter(s=>s!==slot)){
      const swapped=swapCabin(c,slot,to);
      if(swapped)exchange.append(btn(SLOT_NAMES[to],()=>{this.cabin=swapped;this.dirty=true;this.render();}));
    }
    if(exchange.childElementCount>1)this.content.append(exchange);
    if(c[slot]?.kind==='builtin'&&slot.startsWith('shelf')){
      this.content.append(controls(...([-15,0,15] as const).map(angle=>pressed(btn(angle+'°',()=>{const ref=this.cabin?.[slot];if(ref?.kind==='builtin'){this.cabin={...c,[slot]:{...ref,angle}};this.dirty=true;this.render();}}),c[slot]?.angle===angle))));
    }
    const save=btn(DEOKJEOK_COPY.deokjeok_panel_171,()=>this.mutate({type:'cabin',cabin:clone(c)}),'dj-btn dj-primary');save.disabled=!this.opts.canEdit||!this.canWrite();
    this.footer.append(btn(DEOKJEOK_COPY.deokjeok_panel_172,()=>{this.cabin=defaultCabin();this.dirty=true;this.render();}),save);
  }
  private chooseCabin(ref:CabinReference):void {
    const c=this.cabin!,slot=this.selectedSlot;
    const next=placeCabin(c,slot,ref,true);
    if(!next){this.setNotice(DEOKJEOK_COPY.deokjeok_panel_173);return;}
    if('generation'in ref&&this.opts.resolveCabin?.(ref)?.status!=='ready'){this.setNotice(DEOKJEOK_COPY.deokjeok_panel_174);return;}
    const apply=()=>{this.cabin=next;this.dirty=true;this.render();if(ref.kind==='slot')this.setNotice(DEOKJEOK_COPY.deokjeok_panel_175);};
    if(c[slot]&&!same(c[slot],ref))this.confirm(DEOKJEOK_COPY.deokjeok_panel_176,DEOKJEOK_COPY.deokjeok_panel_177,apply);else apply();
  }
  private renderCafe():void {
    const m=this.memory!,season=SEASONS[m.season]??SEASONS.base;
    this.preview.append(el('div','dj-cafe-art'),el('h3','',season[0]),el('p','dj-help',season[1]));
    this.content.append(el('h3','',DEOKJEOK_COPY.deokjeok_panel_178),this.selections(DEOKJEOK_COPY.deokjeok_panel_179,Object.fromEntries(Object.entries(SEASONS).map(([k,v])=>[k,v[0]])) as Record<DeokjeokMemory['season'],string>,m.season,v=>this.mutate({type:'season',season:v})));
    this.content.append(el('p','dj-help',DEOKJEOK_COPY.deokjeok_panel_180));
    for(const item of SEASON_DETAILS[m.season].keepsakes){
      const got=m.keepsakes.includes(item);
      const gift=btn(got?BUILTIN_ITEMS[item].label+DEOKJEOK_COPY.deokjeok_panel_181:BUILTIN_ITEMS[item].label+DEOKJEOK_COPY.deokjeok_panel_182,()=>this.mutate({type:'keepsake',item}));gift.disabled=got||!this.canWrite();this.content.append(gift);
    }
    const offer=concertOffer(this.opts.hour??12),evening=offer==='evening';
    const music=btn(evening?DEOKJEOK_COPY.deokjeok_panel_183:DEOKJEOK_COPY.deokjeok_panel_184,()=>{this.close(true);this.hooks.onMusic?.();},'dj-btn dj-primary');music.disabled=!this.hooks.onMusic||offer===null;
    this.content.append(el('h3','',DEOKJEOK_COPY.deokjeok_panel_185),el('p','',offer===null?DEOKJEOK_COPY.deokjeok_panel_186:evening?DEOKJEOK_COPY.deokjeok_panel_187:DEOKJEOK_COPY.deokjeok_panel_188),music);
  }
  private renderTalk():void {
    const m=this.memory!,id=this.opts.resident??'doyun',person=RESIDENTS[id];
    this.preview.append(el('div','dj-resident-art',person[0].slice(0,1)),el('h3','',person[0]));
    const met=(m.residents.met as readonly string[]).includes(id);
    this.content.append(el('p','dj-dialogue',person[met?2:1]));
    if(id==='doyun'&&m.pairId){const flag=m.flags.find(f=>f.id===m.pairId);if(flag)this.content.append(el('p','',MOTIFS[flag.motif]+DEOKJEOK_COPY.deokjeok_panel_189));}
    if(id==='bori'){
      this.footer.append(btn(DEOKJEOK_COPY.deokjeok_panel_190,()=>{this.close(true);this.hooks.onWalk?.();},'dj-btn dj-primary'));
    }else if(id!=='danchu'&&!met){
      const b=btn(DEOKJEOK_COPY.deokjeok_panel_191,()=>this.mutate({type:'meet',resident:id}),'dj-btn dj-primary');b.disabled=!this.canWrite();this.footer.append(b);
    }
  }
  private renderObserve():void {
    const obs=this.opts.observation;
    const selections=obs==='fan'?['fan'] as const:obs==='stack'||obs==='bend'||obs==='pebble'?['stack','bend'] as const:[];
    this.preview.append(el('div','dj-observe-art',obs==='fan'?DEOKJEOK_COPY.deokjeok_panel_192:selections.length?DEOKJEOK_COPY.deokjeok_panel_193:DEOKJEOK_COPY.deokjeok_panel_194));
    this.content.append(el('h3','',DEOKJEOK_COPY.deokjeok_panel_195));
    for(const v of selections){
      const motif=v==='fan'?'pine':v==='stack'?'pebble':'reed';
      const f=flagImage({...DEFAULT_FLAG,motif,variation:v},VARIATIONS[v]);this.content.append(f);
      const has=this.memory!.seenPatterns.includes(v);
      const b=btn(has?DEOKJEOK_COPY.deokjeok_panel_196:DEOKJEOK_COPY.deokjeok_panel_197,()=>this.mutate({type:'observe',variation:v}),'dj-btn dj-primary');
      b.disabled=has||!this.canWrite();this.content.append(b);
    }
    if(!selections.length)this.content.append(el('p','',DEOKJEOK_COPY.deokjeok_panel_198));
  }
}
