import type { PhotoView } from '../journal/journal';
import type { Card, FaceKey, Letter, SoijakMemory, Sticker, Stroke } from '../soijak/memory';
import {
  blankDraft, draftOf, type CardDraft, loadPhoto, paintFace, renderFace, normalizeCaption, captionLength,
  photoSourceKey, resolvePhotoSource, sourceForPhoto, type RenderFaceOptions,
} from '../soijak/postcard';
import { appendPoint, clampSticker, History, INKS, LIMIT_MESSAGE, moveSticker, nearestStroke, pointerPoint, Q, simplifyStroke, STICKER_SIZE, STROKE_LIMIT, POINT_LIMIT, STROKE_POINTS, strokePointCount, toLogical, type Point } from '../soijak/drawing';
import { BUOY, LOOKOUT, comparisonMode, latestFirst, sheetTurn, twoTides, twoViews, type Tide } from '../soijak/comparison';
import { LETTER_TEXT } from '../soijak/letters';
import './soijak-panel.css';
import { SOIJAK_PANEL_T } from './texts';


export interface SoijakAction { id:string;label:string;run:()=>void }
export interface SoijakPanelDeps {
  memory:()=>SoijakMemory;
  photos:()=>readonly PhotoView[];
  viewpointLabel?:(id:string)=>string|undefined;
  save:(draft:CardDraft,expected:Card|null,generation:number)=>Promise<Card|null>;
  place:(target:'rack'|'cabin',value:SoijakMemory['placements']['rack'|'cabin'])=>Promise<boolean>;
  deleteCard:(id:string)=>Promise<boolean>;
  markRead:(id:string)=>Promise<boolean>;
  removeLetters:(ids:string[])=>Promise<boolean>;
  onOpenChange:(open:boolean,paused:boolean)=>void;
  map:(vp:string)=>void;
  onLetterOpen?:(letter:Letter)=>void;
  playLetter?:(letter:Letter)=>void;
  onLetterClose?:()=>void;
  editorEnabled?:()=>boolean;
  mailEnabled?:()=>boolean;
  readonly?:()=>boolean;
  persistent?:()=>boolean;
  onDraw?:()=>void;
  onFold?:()=>void;
  onClip?:()=>void;
  motionReduced:()=>boolean;
  toast:(message:string)=>void;
}
type Mode='editor'|'resume'|'gallery'|'view'|'placement'|'letters'|'letter'|'compare'|'greeting'|'saved';
type Place='rack'|'cabin';
type DraftState={draft:CardDraft;base:Card|null;generation:number;step:number;face:FaceKey;initial:string;sourceKeys:[string,string];folded:boolean;history:History<CardDraft>};
const STAGES=[SOIJAK_PANEL_T.sTAGES,SOIJAK_PANEL_T.sTAGES_2,SOIJAK_PANEL_T.sTAGES_3,SOIJAK_PANEL_T.sTAGES_4,SOIJAK_PANEL_T.sTAGES_5,SOIJAK_PANEL_T.sTAGES_6];
const PAPER_NAMES={ivory:SOIJAK_PANEL_T.pAPER_NAMES_ivory,blue:SOIJAK_PANEL_T.pAPER_NAMES_blue,recycled:SOIJAK_PANEL_T.pAPER_NAMES_recycled};
const BOOKMARK_NAMES={boat:SOIJAK_PANEL_T.bOOKMARK_NAMES_boat,pine:SOIJAK_PANEL_T.bOOKMARK_NAMES_pine};
const COLOR_NAMES:Record<Stroke['color'],string>={ink:SOIJAK_PANEL_T.cOLOR_NAMES_ink,sea:SOIJAK_PANEL_T.cOLOR_NAMES_sea,pine:SOIJAK_PANEL_T.cOLOR_NAMES_pine,brick:SOIJAK_PANEL_T.cOLOR_NAMES_brick,ochre:SOIJAK_PANEL_T.cOLOR_NAMES_ochre,violet:SOIJAK_PANEL_T.cOLOR_NAMES_violet};
const STICKER_NAMES:Record<Sticker['type'],string>={boat:SOIJAK_PANEL_T.bOOKMARK_NAMES_boat,gull:SOIJAK_PANEL_T.sTICKER_NAMES_gull,hydrangea:SOIJAK_PANEL_T.sTICKER_NAMES_hydrangea,pencil:SOIJAK_PANEL_T.sTICKER_NAMES_pencil,pine:SOIJAK_PANEL_T.bOOKMARK_NAMES_pine,shell:SOIJAK_PANEL_T.sTICKER_NAMES_shell};
const BORDER_NAMES={none:SOIJAK_PANEL_T.bORDER_NAMES_none,pencil:SOIJAK_PANEL_T.bORDER_NAMES_pencil,wave:SOIJAK_PANEL_T.bORDER_NAMES_wave};
const OTHER=(key:FaceKey):FaceKey=>key==='A'?'B':'A';
const TITLE:Record<Mode,string>={editor:SOIJAK_PANEL_T.tITLE_editor,resume:SOIJAK_PANEL_T.tITLE_resume,gallery:SOIJAK_PANEL_T.tITLE_gallery,view:SOIJAK_PANEL_T.tITLE_view,placement:SOIJAK_PANEL_T.tITLE_placement,letters:SOIJAK_PANEL_T.tITLE_letters,letter:SOIJAK_PANEL_T.tITLE_letter,compare:SOIJAK_PANEL_T.tITLE_compare,greeting:SOIJAK_PANEL_T.tITLE_greeting,saved:SOIJAK_PANEL_T.tITLE_saved};
function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text=''):HTMLElementTagNameMap[K]{
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
}
function button(label:string,run:()=>void,selected?:boolean,disabled=false,primary=false):HTMLButtonElement{
  const b=el('button',primary?'soijak-btn soijak-primary':'soijak-btn',label);
  b.type='button';b.disabled=disabled;
  if(selected!==undefined)b.setAttribute('aria-pressed',String(selected));
  b.addEventListener('click',run);return b;
}
function row(...nodes:(HTMLElement|null)[]):HTMLElement{const r=el('div','soijak-row');r.append(...nodes.filter(n=>n!==null));return r;}
function section(title:string,...nodes:HTMLElement[]):HTMLElement{const r=el('section','soijak-group');r.append(el('h3','',title),...nodes);return r;}
function desc(text:string):HTMLElement{return el('p','soijak-desc',text);}
function photoLabel(photo:PhotoView,viewpointLabel?:SoijakPanelDeps['viewpointLabel']):string {
  const place=photo.vp===LOOKOUT?SOIJAK_PANEL_T.photoLabel_place:photo.vp===BUOY?SOIJAK_PANEL_T.photoLabel_place_2:photo.vp?(viewpointLabel?.(photo.vp)??photo.vp):SOIJAK_PANEL_T.photoLabel_place_3;
  return [place,photo.slot==='low'?SOIJAK_PANEL_T.photoLabel:photo.slot==='high'?SOIJAK_PANEL_T.photoLabel_2:SOIJAK_PANEL_T.photoLabel_3,photo.clock].join(' · ');
}

/** Native dialog retains focus containment and isolates game key presses from editing. */
export class SoijakPanel {
  private readonly context=el('div','soijak-context');
  private readonly dialog=el('dialog','soijak-dialog');
  private readonly title=el('h2');
  private readonly head=el('header','soijak-head');
  private readonly content=el('div','soijak-content');
  private readonly notice=el('p','soijak-notice');
  private readonly closeButton=button(SOIJAK_PANEL_T.closeButton,()=>this.escape());
  private mode:Mode|null=null;private actionSig='';private actionMap=new Map<string,SoijakAction>();
  private opener:HTMLElement|null=null;private openerId:string|undefined;private revision=0;private busy=false;
  private state:DraftState|null=null;private selectedCard='';private savedCard:Card|null=null;
  private viewBack=false;private viewFace:'both'|FaceKey='both';private selectedLetter='';private placeTarget:Place='rack';private placedId='';private placedFace:'cover'|FaceKey='cover';private placedClip:'left'|'right'='left';
  private brush:Stroke['color']='ink';private width:Stroke['width']=7;private erase=false;private stickerIndex=-1;
  private compareKind:'tides'|'views'='tides';private compareA:Tide|undefined;private compareB:Tide|undefined;
  private sheetCovered=false;private compareSwap=false;private showLines=true;private foldTimer=0;private audioTimers:number[]=[];
  private cleanup=()=>{};private readonly motionChanged=()=>this.cancelLive();private cancelLive=()=>{};
  private confirmKind:string|null=null;private generation:number;private composing=false;
  private renderedStep=-1;
  constructor(private readonly deps:SoijakPanelDeps){
    this.generation=deps.memory().generation;
    this.context.id='soijak-context';this.context.hidden=true;this.context.setAttribute('role','group');this.context.setAttribute('aria-label',SOIJAK_PANEL_T.setup);
    this.dialog.id='soijak-panel';this.title.id='soijak-title';this.title.tabIndex=-1;this.dialog.setAttribute('aria-labelledby',this.title.id);
    this.closeButton.id='soijak-close';this.notice.id='soijak-notice';this.notice.setAttribute('role','status');
    this.head.append(this.title,this.closeButton);this.dialog.append(this.head,this.content,this.notice);document.body.append(this.context,this.dialog);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.escape();});
    this.dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'&&!e.isComposing&&!this.composing){e.preventDefault();this.escape();}
    });
    this.dialog.addEventListener('close',()=>{if(!this.dialog.open&&this.mode)this.finishClose();});
    window.addEventListener('resize',this.motionChanged);
  }
  get isOpen(){return this.dialog.open;}
  get paused(){return this.isOpen&&this.mode!=='greeting';}
  get currentMode(){return this.mode;}
  get letterId(){return this.mode==='letter'?this.selectedLetter:null;}
  setActions(actions:readonly SoijakAction[]):void{
    this.actionMap=new Map(actions.map(a=>[a.id,a]));
    const sig=JSON.stringify(actions.map(a=>[a.id,a.label]));
    if(sig!==this.actionSig){
      this.actionSig=sig;
      const focused=this.context.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset.action:undefined;
      this.context.replaceChildren(...actions.map(a=>{
        const b=button(a.label,()=>{b.focus({preventScroll:true});this.actionMap.get(a.id)?.run();});
        b.dataset.action=a.id;b.className='soijak-context-btn';return b;
      }));
      if(focused)this.actionButton(focused)?.focus({preventScroll:true});
    }
    this.updateContext();
  }
  private actionButton(id:string):HTMLButtonElement|undefined{return [...this.context.querySelectorAll('button')].find(b=>b.dataset.action===id);}
  private updateContext(){this.context.hidden=!this.context.childElementCount||this.isOpen;}
  private resetRender(){
    clearTimeout(this.foldTimer);this.cleanup();this.cleanup=()=>{};this.cancelLive=()=>{};this.composing=false;
    this.content.replaceChildren();this.confirmKind=null;
    this.notice.textContent='';this.revision++;
  }
  private setMode(mode:Mode){
    if(this.mode==='letter'&&mode!=='letter')this.stopLetter();
    const open=this.isOpen,wasPaused=this.paused;
    const focused=this.dialog.contains(document.activeElement)?document.activeElement as HTMLElement:null;
    const focusSnapshot=focused&&{id:focused.id,label:focused.textContent,tag:focused.tagName};
    if(!open){
      this.opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
      this.openerId=this.opener?.dataset.action;
    }
    if(mode!=='editor')this.renderedStep=-1;
    this.mode=mode;this.title.textContent=TITLE[mode];this.resetRender();
    if(!open){this.dialog.showModal();this.updateContext();this.deps.onOpenChange(true,this.paused);this.closeButton.focus({preventScroll:true});}
    else if(focusSnapshot){
      const token=this.revision;
      queueMicrotask(()=>{
        if(token!==this.revision||!this.dialog.open)return;
        if(document.activeElement instanceof HTMLElement&&this.dialog.contains(document.activeElement)&&document.activeElement!==this.dialog)return;
        const matches=[...this.dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,canvas[tabindex],[tabindex="0"]')];
        const next=(focusSnapshot.id?matches.find(n=>n.id===focusSnapshot.id):undefined)??matches.find(n=>n.tagName===focusSnapshot.tag&&n.textContent===focusSnapshot.label)??this.closeButton;
        next.focus({preventScroll:true});
      });
    }
    if(open&&wasPaused!==this.paused)this.deps.onOpenChange(true,this.paused);
  }
  private finishClose(){
    this.resetRender();this.mode=null;this.stopLetter();this.savedCard=null;this.selectedLetter='';this.stickerIndex=-1;
    this.busy=false;this.dialog.removeAttribute('aria-busy');this.updateContext();this.deps.onOpenChange(false,false);
    const focus=this.opener?.isConnected&&!this.opener.closest('[hidden]')?this.opener:this.openerId?this.actionButton(this.openerId):undefined;
    const safe=focus??document.querySelector<HTMLElement>('#view,#game-canvas,canvas[tabindex],#game,main');
    if(safe){if(safe.tabIndex<0)safe.tabIndex=-1;safe.focus({preventScroll:true});}
    this.opener=null;this.openerId=undefined;
  }
  /** Forced exits may keep an unsaved tab-local draft, never a half pointer stroke. */
  cancel(force=true){this.close(force);}
  close(force=false){
    if(!this.isOpen&&!this.mode)return;
    if(!force&&this.mode==='editor'&&this.dirty()){this.confirmExit();return;}
    if(this.dialog.open)this.dialog.close();
    this.finishClose();
  }
  escape(){
    if(!this.mode||!this.isOpen||this.composing)return;
    if(this.busy){this.notice.textContent=SOIJAK_PANEL_T.escape;return;}
    if(this.confirmKind){if(this.confirmKind==='conflict'||this.confirmKind==='photos')this.close(true);else this.renderCurrent();return;}
    if(this.mode==='editor'&&this.state&&this.state.step>0){this.state.step--;this.renderEditor();return;}
    if(this.mode==='compare'){this.leaveCompare();return;}
    if(this.mode==='letter'){this.openLetters();return;}
    if(this.mode==='view'){if(this.viewBack)this.renderLetter();else this.openGallery();return;}
    this.close();
  }
  clearDraft(){this.state=null;this.cancelLive();if(this.isOpen)this.close(true);}
  dispose(){this.close(true);this.context.remove();this.dialog.remove();window.removeEventListener('resize',this.motionChanged);}
  private canEdit(){return (this.deps.editorEnabled?.()??true)&&!(this.deps.readonly?.()??false);}
  private canWrite(){return !(this.deps.readonly?.()??false);}
  private canMail(){return (this.deps.mailEnabled?.()??true)&&this.canWrite();}
  private dirty(){return !!this.state&&JSON.stringify(this.state.draft)!==this.state.initial;}
  private sourceKeys(draft:CardDraft):[string,string]{const photos=this.deps.photos();return [photoSourceKey(draft.A.source,photos),photoSourceKey(draft.B.source,photos)];}
  private newDraft(card:Card|null=null){
    const draft=card?draftOf(card):blankDraft();
    this.state={draft,base:card?structuredClone(card):null,generation:this.deps.memory().generation,step:0,face:'A',initial:JSON.stringify(draft),sourceKeys:this.sourceKeys(draft),folded:false,history:new History()};
    this.stickerIndex=-1;this.erase=false;
  }
  openEditor(){
    if(!this.canEdit()){this.openGallery();return;}
    if(this.state){
      this.setMode('resume');
      this.content.append(desc(SOIJAK_PANEL_T.openEditor),
        button(SOIJAK_PANEL_T.openEditor_2,()=>this.renderEditor(),undefined,false,true),
        button(SOIJAK_PANEL_T.openEditor_3,()=>this.confirm(SOIJAK_PANEL_T.openEditor_4,()=>{this.newDraft();this.renderEditor();})),
        button(SOIJAK_PANEL_T.openEditor_5,()=>this.openGallery()));
    }else{this.newDraft();this.renderEditor();}
  }
  private editCard(card:Card,copy=false){
    if(!this.canEdit())return;
    const start=()=>{
      this.newDraft(card);
      if(copy&&this.state){this.state.base=null;this.state.initial=JSON.stringify(blankDraft());}
      this.renderEditor();
    };
    if(this.state&&this.dirty())this.confirm(SOIJAK_PANEL_T.editCard,start);
    else start();
  }
  private confirm(message:string,run:()=>void,label:string=SOIJAK_PANEL_T.confirm){
    if(this.confirmKind)return;
    this.confirmKind='generic';const box=el('section','soijak-confirm');
    box.append(desc(message),row(button(label,()=>{this.confirmKind=null;box.remove();run();},undefined,false,true),button(SOIJAK_PANEL_T.confirm_2,()=>{this.confirmKind=null;box.remove();})));
    this.content.append(box);box.querySelector('button')?.focus({preventScroll:false});
  }
  private confirmExit(){
    if(this.confirmKind)return;
    this.confirmKind='exit';const box=el('section','soijak-confirm');
    box.append(desc(SOIJAK_PANEL_T.confirmExit),button(SOIJAK_PANEL_T.openEditor_2,()=>{this.confirmKind=null;box.remove();}),
      button(SOIJAK_PANEL_T.confirmExit_2,()=>this.close(true),undefined,false,true),
      button(SOIJAK_PANEL_T.confirmExit_3,()=>{this.state=null;this.close(true);}));
    this.content.append(box);box.querySelector('button')?.focus();
  }
  private checkDraft():boolean{
    const s=this.state;if(!s)return false;const memory=this.deps.memory();
    if(s.generation!==memory.generation){this.state=null;this.close(true);this.deps.toast(SOIJAK_PANEL_T.checkDraft);return false;}
    const current=s.base?memory.cards.find(c=>c.id===s.base!.id):null;
    if(s.base&&current?.revision!==s.base.revision){
      this.confirmKind='conflict';this.content.append(desc(SOIJAK_PANEL_T.checkDraft_2),
        row(button(SOIJAK_PANEL_T.checkDraft_3,()=>{if(current)this.newDraft(current);else this.newDraft();this.renderEditor();}),
          button(SOIJAK_PANEL_T.checkDraft_4,()=>{s.base=null;s.initial=JSON.stringify(blankDraft());this.renderEditor();},undefined,false,true),
          button(SOIJAK_PANEL_T.confirmExit_2,()=>this.close(true))));
      return false;
    }
    const keys=this.sourceKeys(s.draft);
    if(keys.some((v,i)=>v!==s.sourceKeys[i])){
      const affected=keys.map((v,i)=>v!==s.sourceKeys[i]?i===0?'A':'B':null).filter(Boolean).join(', ');
      const accept=()=>{
        // Deleted pinned photos can no longer be selected. Keep the player's ink and
        // decorations, replacing only the missing background. Slots still track tides.
        const photos=this.deps.photos();
        for(const face of ['A','B'] as const){
          const source=s.draft[face].source;
          if(source.kind==='pinned'&&!resolvePhotoSource(source,photos))s.draft[face].source={kind:'sketch',art:face==='A'?'horizon':'sandbar'};
        }
        if(current)s.base=structuredClone(current);
        s.sourceKeys=this.sourceKeys(s.draft);
      };
      this.confirmKind='photos';this.content.append(desc(affected+SOIJAK_PANEL_T.checkDraft_5),this.previewPair(s.draft),
        row(button(SOIJAK_PANEL_T.checkDraft_6,()=>{accept();this.renderEditor();},undefined,false,true),
          button(SOIJAK_PANEL_T.checkDraft_7,()=>{accept();s.step=1;this.renderEditor();}),button(SOIJAK_PANEL_T.confirmExit_2,()=>this.close(true))));
      return false;
    }
    // The delivered-answer marker is not authored art and may change during a parallel visit.
    if(current&&s.base)s.base=structuredClone(current);
    return true;
  }
  private change(fn:(d:CardDraft)=>void,repaint=true){
    const s=this.state;if(!s)return;
    const next=structuredClone(s.draft);fn(next);
    if(JSON.stringify(next)!==JSON.stringify(s.draft)){
      s.history.record(s.draft);s.draft=next;s.sourceKeys=this.sourceKeys(next);
    }
    if(repaint)this.renderEditor();
  }
  private noticeText(message:string){this.notice.textContent=message;}
  private renderCurrent(){
    switch(this.mode){
      case 'editor':this.renderEditor();break;
      case 'resume':this.openEditor();break;
      case 'gallery':this.openGallery();break;
      case 'view':this.openCard(this.selectedCard,this.viewBack,this.viewFace);break;
      case 'placement':this.renderPlacement();break;
      case 'letters':this.openLetters();break;
      case 'letter':this.renderLetter();break;
      case 'compare':this.renderCompare();break;
      case 'saved':this.renderSaved();break;
    }
  }
  refresh(){
    const memory=this.deps.memory();
    if(memory.generation!==this.generation){this.generation=memory.generation;this.clearDraft();return;}
    if(!this.mode||this.busy)return;
    if(this.mode==='editor'&&this.state&&!this.composing){
      const s=this.state;
      const changed=s.base&&memory.cards.find(c=>c.id===s.base!.id)?.revision!==s.base.revision;
      const photoChanged=this.sourceKeys(s.draft).some((v,i)=>v!==s.sourceKeys[i]);
      if(changed||photoChanged)this.renderEditor();
      else if(s.base){const current=memory.cards.find(c=>c.id===s.base!.id);if(current)s.base=structuredClone(current);}
    }else if(this.mode==='letter'){
      if(!memory.letters.some(l=>l.id===this.selectedLetter))this.openLetters();
      else {
        const letter=memory.letters.find(l=>l.id===this.selectedLetter)!;
        const read=[...this.content.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===SOIJAK_PANEL_T.refresh_read||b.textContent===SOIJAK_PANEL_T.refresh_read_2);
        if(read&&letter.read){read.textContent=SOIJAK_PANEL_T.refresh_read_2;read.disabled=true;}
      }
    }else if(this.mode!=='greeting')this.renderCurrent();
  }
  private stageControls():HTMLElement{
    const s=this.state!;return row(
      button(SOIJAK_PANEL_T.stageControls,()=>{if(s.step>0){s.step--;this.renderEditor();}else this.escape();}),
      s.step<5?button(SOIJAK_PANEL_T.stageControls_2,()=>{s.step++;this.renderEditor();},undefined,false,true):null);
  }
  private faceControls(s:DraftState):HTMLElement{
    return row(...(['A','B'] as const).map(key=>button(key+SOIJAK_PANEL_T.faceControls,()=>{s.face=key;this.stickerIndex=-1;this.renderEditor();},s.face===key)));
  }
  private preview(draft:CardDraft,key:FaceKey,opts:RenderFaceOptions={},title?:string):HTMLElement{
    const fig=el('figure','soijak-preview');
    fig.append(el('div','soijak-loading',SOIJAK_PANEL_T.preview));
    void renderFace(draft,key,this.deps.photos(),{width:480,...opts}).then(canvas=>{
      if(!fig.isConnected)return;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',title??key+SOIJAK_PANEL_T.preview_2);
      fig.firstElementChild?.replaceWith(canvas);
    });
    if(title)fig.append(el('figcaption','',title));
    return fig;
  }
  private previewPair(draft:CardDraft,opts:RenderFaceOptions={}):HTMLElement{
    const pair=el('div','soijak-pair');pair.append(this.preview(draft,'A',opts,SOIJAK_PANEL_T.previewPair),this.preview(draft,'B',opts,SOIJAK_PANEL_T.previewPair_2));return pair;
  }
  private renderEditor(){
    if(!this.state){this.newDraft();}
    this.setMode('editor');
    if(!this.canEdit()){this.content.append(desc(SOIJAK_PANEL_T.renderEditor),button(SOIJAK_PANEL_T.renderEditor_2,()=>this.openGallery()));return;}
    const s=this.state!;if(!this.checkDraft())return;
    this.title.textContent=String(s.step+1)+' / 6 · '+STAGES[s.step];
    if(s.base)this.content.append(desc(SOIJAK_PANEL_T.renderEditor_3+s.base.id+SOIJAK_PANEL_T.renderEditor_4+s.base.revision));
    const step=el('div','soijak-progress');step.setAttribute('role','progressbar');step.setAttribute('aria-label',SOIJAK_PANEL_T.renderEditor_5);step.setAttribute('aria-valuemin','1');step.setAttribute('aria-valuemax','6');step.setAttribute('aria-valuenow',String(s.step+1));
    step.style.setProperty('--progress',String((s.step+1)/6));this.content.append(step);
    if(s.step===0)this.paperStage();
    else if(s.step===1)this.photoStage();
    else if(s.step===2)this.drawStage();
    else if(s.step===3)this.decorStage();
    else if(s.step===4)this.foldStage();
    else this.saveStage();
    this.content.append(this.stageControls());
    if(this.renderedStep!==s.step){this.renderedStep=s.step;this.dialog.scrollTop=0;this.title.focus({preventScroll:true});}
  }
  private paperStage(){
    const d=this.state!.draft;
    this.content.append(this.preview(d,d.cover,{bookmark:true,blank:true},SOIJAK_PANEL_T.paperStage),
      section(SOIJAK_PANEL_T.paperStage_2,row(...(Object.keys(PAPER_NAMES) as Card['paper'][]).map(p=>button(PAPER_NAMES[p],()=>this.change(x=>{x.paper=p;}),d.paper===p)))),
      section(SOIJAK_PANEL_T.paperStage_3,row(...(Object.keys(BOOKMARK_NAMES) as Card['bookmark'][]).map(p=>button(BOOKMARK_NAMES[p],()=>this.change(x=>{x.bookmark=p;}),d.bookmark===p)))));
  }
  private mapTo(vp:string){this.close(true);this.deps.map(vp);}
  private photoStage(){
    const s=this.state!,d=s.draft,key=s.face,photos=this.deps.photos();
    const tides=twoTides(photos),views=twoViews(photos);
    const applyPair=(pair:typeof tides)=>this.change(next=>{
      next.A.source=pair.A?sourceForPhoto(pair.A):{kind:'sketch',art:'sandbar'};
      next.B.source=pair.B?sourceForPhoto(pair.B):{kind:'sketch',art:'horizon'};
    });
    const art=(art:'horizon'|'sandbar')=>button(art==='horizon'?SOIJAK_PANEL_T.photoStage_art:SOIJAK_PANEL_T.photoStage_art_2,()=>this.change(x=>{x[key].source={kind:'sketch',art};}),d[key].source.kind==='sketch'&&d[key].source.art===art);
    this.content.append(this.faceControls(s),this.preview(d,key,{},key+SOIJAK_PANEL_T.faceControls),
      section(SOIJAK_PANEL_T.photoStage,row(art('horizon'),art('sandbar'))),
      section(SOIJAK_PANEL_T.photoStage_2,row(button(SOIJAK_PANEL_T.photoStage_3,()=>applyPair(tides)),button(SOIJAK_PANEL_T.photoStage_4,()=>applyPair(views)),button(SOIJAK_PANEL_T.photoStage_5,()=>this.openCompare())),
        row(button(SOIJAK_PANEL_T.photoStage_6,()=>this.mapTo(LOOKOUT)),button(SOIJAK_PANEL_T.photoStage_7,()=>this.mapTo(BUOY)))));
    if(views.A&&views.B&&views.A.slot!==views.B.slot)this.content.append(desc(SOIJAK_PANEL_T.photoStage_8));
    const list=el('div','soijak-photos');
    for(const p of photos){
      const source=sourceForPhoto(p),chosen=JSON.stringify(source)===JSON.stringify(d[key].source);
      const b=button(photoLabel(p,this.deps.viewpointLabel),()=>this.change(x=>{x[key].source=source;}),chosen);
      const img=el('img');img.src=p.url;img.alt='';img.loading='lazy';img.addEventListener('error',()=>{img.remove();});
      b.prepend(img);list.append(b);
    }
    this.content.append(section(SOIJAK_PANEL_T.photoStage_9,photos.length?list:desc(SOIJAK_PANEL_T.photoStage_10)));
    const combinations=el('div','soijak-row');
    for(const a of ['low','high'] as const)for(const b of ['low','high'] as const) {
      const p=twoViews(photos,a,b);
      if(p.A&&p.B)combinations.append(button(SOIJAK_PANEL_T.photoStage_11+(a==='low'?SOIJAK_PANEL_T.photoLabel:SOIJAK_PANEL_T.photoLabel_2)+SOIJAK_PANEL_T.photoStage_12+(b==='low'?SOIJAK_PANEL_T.photoLabel:SOIJAK_PANEL_T.photoLabel_2),()=>applyPair(p)));
    }
    if(combinations.childElementCount)this.content.append(section(SOIJAK_PANEL_T.photoStage_13,combinations));
  }
  private drawStage(){
    const s=this.state!,face=s.draft[s.face];
    this.content.append(this.faceControls(s));
    const layout=el('div','soijak-workspace'), tools=el('div','soijak-tools');
    layout.append(this.editCanvas('ink'),tools);this.content.append(layout);
    const colors=(Object.keys(INKS) as Stroke['color'][]).map(color=>{
      const b=button(COLOR_NAMES[color],()=>{this.brush=color;this.erase=false;this.renderEditor();},!this.erase&&this.brush===color);
      b.style.setProperty('--ink',INKS[color]);b.classList.add('soijak-color');return b;
    });
    tools.append(section(SOIJAK_PANEL_T.drawStage,row(...colors)),section(SOIJAK_PANEL_T.drawStage_2,row(...([3,7,13] as const).map(w=>button(String(w)+' px',()=>{this.width=w;this.erase=false;this.renderEditor();},this.width===w&&!this.erase)))),
      row(button(SOIJAK_PANEL_T.drawStage_3,()=>{this.erase=!this.erase;this.renderEditor();},this.erase)),
      this.historyButtons(),row(button(SOIJAK_PANEL_T.drawStage_4,()=>this.confirm(SOIJAK_PANEL_T.drawStage_5,()=>this.change(d=>{d[s.face].strokes=[];}),SOIJAK_PANEL_T.drawStage_6),undefined,!face.strokes.length)));
    if(face.strokes.length>=STROKE_LIMIT||strokePointCount(face.strokes)>=POINT_LIMIT)this.noticeText(LIMIT_MESSAGE);
  }
  private historyButtons():HTMLElement{
    const s=this.state!;
    const apply=(redo:boolean)=>{
      const next=redo?s.history.redo(s.draft):s.history.undo(s.draft);
      if(next){s.draft=next;s.sourceKeys=this.sourceKeys(next);this.stickerIndex=-1;this.renderEditor();}
    };
    return row(button(SOIJAK_PANEL_T.historyButtons,()=>apply(false),undefined,!s.history.canUndo),button(SOIJAK_PANEL_T.historyButtons_2,()=>apply(true),undefined,!s.history.canRedo));
  }
  private editCanvas(mode:'ink'|'sticker'):HTMLElement{
    const s=this.state!,key=s.face,face=s.draft[key];const fig=el('figure','soijak-preview soijak-edit-preview');
    const canvas=el('canvas','soijak-edit-canvas');const dpr=navigator.hardwareConcurrency>0&&navigator.hardwareConcurrency<=4?1:Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(960*dpr);canvas.height=Math.round(720*dpr);canvas.tabIndex=0;
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label',key+SOIJAK_PANEL_T.editCanvas+(mode==='ink'?SOIJAK_PANEL_T.editCanvas_2:SOIJAK_PANEL_T.editCanvas_3));
    fig.append(canvas,el('figcaption','',key+SOIJAK_PANEL_T.faceControls));
    let image:HTMLImageElement|null=null,active:number|null=null,live:Stroke|undefined,highlight=-1,dragIndex=-1,dragCopy:Sticker|null=null;
    let start:Point|null=null, startViewport:{width:number;height:number}|null=null;
    const repaint=()=>{
      let draft=s.draft;
      if(dragCopy&&dragIndex>=0){draft=structuredClone(draft);draft[key].stickers[dragIndex]=dragCopy;}
      paintFace(canvas,draft,key,image,{liveStroke:live,highlightedStroke:highlight,selectedSticker:mode==='sticker'?this.stickerIndex:-1});
    };
    const cleanup=()=>{
      if(active!==null){
        const pointer=active;active=null;try{if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);}catch{/* removed */}
      }
      live=undefined;highlight=-1;dragCopy=null;dragIndex=-1;start=null;startViewport=null;repaint();
    };
    const p=(e:PointerEvent)=>{
      const bounds=canvas.getBoundingClientRect(),style=getComputedStyle(canvas);
      const l=parseFloat(style.borderLeftWidth)||0,r=parseFloat(style.borderRightWidth)||0,t=parseFloat(style.borderTopWidth)||0,b=parseFloat(style.borderBottomWidth)||0;
      return pointerPoint(e.clientX,e.clientY,{left:bounds.left+l,top:bounds.top+t,width:bounds.width-l-r,height:bounds.height-t-b});
    };
    repaint();
    let disposed=false;void loadPhoto(resolvePhotoSource(face.source,this.deps.photos())).then(img=>{if(!disposed){image=img;repaint();}});
    this.cancelLive=cleanup;this.cleanup=()=>{disposed=true;cleanup();};
    canvas.addEventListener('pointerdown',e=>{
      if(active!==null||!e.isPrimary||e.button!==0)return;
      e.preventDefault();canvas.focus({preventScroll:true});active=e.pointerId;start=p(e);
      startViewport={width:window.innerWidth,height:window.innerHeight};
      try{canvas.setPointerCapture(e.pointerId);}catch{cleanup();return;}
      const pt=start;
      if(mode==='ink'){
        if(this.erase){highlight=nearestStroke(s.draft[key].strokes,pt);repaint();return;}
        const list=s.draft[key].strokes;
        if(list.length>=STROKE_LIMIT||strokePointCount(list)>=POINT_LIMIT){this.noticeText(LIMIT_MESSAGE);cleanup();return;}
        live={color:this.brush,width:this.width,points:[pt]};repaint();
      }else {
        const [x,y]=toLogical(pt);const stickers=s.draft[key].stickers;
        // Hit test rotated sticker square, newest on top.
        for(let i=stickers.length-1;i>=0;i--){
          const st=stickers[i], [cx,cy]=toLogical([st.x,st.y]),theta=-st.rotation*Math.PI/180,dx=x-cx,dy=y-cy,sz=STICKER_SIZE*st.scale/2;
          if(Math.abs(dx*Math.cos(theta)-dy*Math.sin(theta))<=sz&&Math.abs(dx*Math.sin(theta)+dy*Math.cos(theta))<=sz){
            dragIndex=i;dragCopy=structuredClone(st);this.stickerIndex=i;break;
          }
        }repaint();
      }
    });
    canvas.addEventListener('pointermove',e=>{
      if(active!==e.pointerId)return; e.preventDefault();const pt=p(e);
      if(live){
        if(!appendPoint(live.points,pt,Math.min(STROKE_POINTS,POINT_LIMIT-strokePointCount(s.draft[key].strokes))))this.noticeText(LIMIT_MESSAGE);
      }else if(mode==='ink'&&this.erase)highlight=nearestStroke(s.draft[key].strokes,pt);
      else if(dragCopy&&start){
        const st=s.draft[key].stickers[dragIndex];
        dragCopy=clampSticker({...st,x:st.x+pt[0]-start[0],y:st.y+pt[1]-start[1]},key);
      }repaint();
    });
    canvas.addEventListener('pointerup',e=>{
      if(active!==e.pointerId)return;
      // A resize may have happened before the queued resize event is delivered.
      // Do not commit a stroke or sticker using two different canvas geometries.
      if(startViewport && (startViewport.width!==window.innerWidth || startViewport.height!==window.innerHeight)){cleanup();return;}
      const stroke=live?{...live,points:simplifyStroke(live.points)}:null, erased=highlight, sticker=dragCopy, index=dragIndex;
      cleanup();
      if(stroke){this.deps.onDraw?.();this.change(d=>{d[key].strokes.push(stroke);});}
      else if(erased>=0)this.change(d=>{d[key].strokes.splice(erased,1);});
      else if(sticker&&index>=0)this.change(d=>{d[key].stickers[index]=sticker;});
    });
    canvas.addEventListener('pointercancel',e=>{if(active===e.pointerId)cleanup();});
    canvas.addEventListener('lostpointercapture',e=>{if(active===e.pointerId)cleanup();});
    canvas.addEventListener('keydown',e=>{
      if(mode!=='sticker'||this.stickerIndex<0)return;
      const movement:Record<string,[number,number]>={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]};
      const m=movement[e.key];if(!m)return;e.preventDefault();this.moveSelected(...m);
      this.content.querySelector<HTMLCanvasElement>('.soijak-edit-canvas')?.focus({preventScroll:true});
    });
    return fig;
  }
  private moveSelected(dx:number,dy:number){
    const s=this.state!,index=this.stickerIndex;if(index<0||!s.draft[s.face].stickers[index])return;
    this.change(d=>{d[s.face].stickers[index]=moveSticker(d[s.face].stickers[index],s.face,dx,dy);});
  }
  private decorStage(){
    const s=this.state!,key=s.face,f=s.draft[key];
    if(this.stickerIndex>=f.stickers.length)this.stickerIndex=-1;
    this.content.append(this.faceControls(s));const layout=el('div','soijak-workspace'),tools=el('div','soijak-tools');
    layout.append(this.editCanvas('sticker'),tools);this.content.append(layout);
    const add=(type:Sticker['type'])=>{
      this.stickerIndex=f.stickers.length;
      this.change(d=>{d[key].stickers.push(clampSticker({type,x:Math.round(Q*(.18+.20*this.stickerIndex)),y:Math.round(Q*.18),scale:1,rotation:0},key));});
    };
    tools.append(section(SOIJAK_PANEL_T.decorStage,row(...(Object.keys(BORDER_NAMES) as (keyof typeof BORDER_NAMES)[]).map(k=>button(BORDER_NAMES[k],()=>this.change(d=>{d[key].border=k;}),f.border===k)))),
      section(SOIJAK_PANEL_T.decorStage_2+f.stickers.length+' / 3',row(...(Object.keys(STICKER_NAMES) as Sticker['type'][]).map(k=>button(STICKER_NAMES[k],()=>add(k),undefined,f.stickers.length>=3)))));
    const choices=row(...f.stickers.map((st,i)=>button((i+1)+' · '+STICKER_NAMES[st.type],()=>{this.stickerIndex=i;this.renderEditor();},this.stickerIndex===i)));
    if(f.stickers.length)tools.append(section(SOIJAK_PANEL_T.decorStage_3,choices));
    const st=f.stickers[this.stickerIndex];
    if(st){
      const edit=(patch:Partial<Sticker>)=>this.change(d=>{d[key].stickers[this.stickerIndex]=clampSticker({...st,...patch},key);});
      tools.append(section(SOIJAK_PANEL_T.decorStage_4,row(button(SOIJAK_PANEL_T.decorStage_5,()=>this.moveSelected(-8,0)),button(SOIJAK_PANEL_T.decorStage_6,()=>this.moveSelected(0,-8)),button(SOIJAK_PANEL_T.decorStage_7,()=>this.moveSelected(0,8)),button(SOIJAK_PANEL_T.decorStage_8,()=>this.moveSelected(8,0)))),
        section(SOIJAK_PANEL_T.decorStage_9,row(...([.75,1,1.25] as const).map(scale=>button(String(scale)+SOIJAK_PANEL_T.decorStage_10,()=>edit({scale}),st.scale===scale)))),
        section(SOIJAK_PANEL_T.decorStage_11,row(...([-15,0,15] as const).map(rotation=>button(rotation+'°',()=>edit({rotation}),st.rotation===rotation)))),
        button(SOIJAK_PANEL_T.decorStage_12,()=>{const index=this.stickerIndex;this.stickerIndex=-1;this.change(d=>{d[key].stickers.splice(index,1);});}));
    }
    const label=el('label','',SOIJAK_PANEL_T.decorStage_label);
    const input=el('textarea');input.id='soijak-caption';input.rows=2;input.value=s.draft.caption;label.htmlFor=input.id;
    const count=el('p','soijak-desc',captionLength(input.value)+SOIJAK_PANEL_T.decorStage_count);
    const commit=()=>{
      const normalized=normalizeCaption(input.value);if(normalized!==input.value)input.value=normalized;
      this.change(d=>{d.caption=normalized;},false);count.textContent=captionLength(normalized)+SOIJAK_PANEL_T.decorStage_count;
    };
    input.addEventListener('compositionstart',()=>{this.composing=true;});
    input.addEventListener('compositionend',()=>{this.composing=false;commit();});
    input.addEventListener('input',e=>{if(!this.composing&&!(e as InputEvent).isComposing)commit();});
    this.content.append(section(SOIJAK_PANEL_T.decorStage_13,label,input,count),this.historyButtons());
  }
  private foldStage(){
    const s=this.state!,d=s.draft;
    const paper=el('div','soijak-fold'+(s.folded?' folded':''));
    paper.append(this.preview(d,'A',{bookmark:s.folded&&d.cover==='A'},SOIJAK_PANEL_T.previewPair),this.preview(d,'B',{bookmark:s.folded&&d.cover==='B'},SOIJAK_PANEL_T.previewPair_2));
    paper.dataset.cover=d.cover;
    const turn=(fold:boolean)=>{
      this.deps.onFold?.();s.folded=fold;
      if(this.deps.motionReduced()||window.matchMedia('(prefers-reduced-motion: reduce)').matches){this.renderEditor();return;}
      clearTimeout(this.foldTimer);paper.classList.toggle('folded',fold);paper.classList.add('turning');paper.dataset.moving=fold?'fold':'open';
      this.foldTimer=window.setTimeout(()=>{if(this.mode==='editor'&&this.state===s&&s.step===4)this.renderEditor();},fold?320:280);
    };
    this.content.append(paper,section(SOIJAK_PANEL_T.foldStage,row(button(SOIJAK_PANEL_T.previewPair,()=>this.change(next=>{next.cover='A';}),d.cover==='A'),button(SOIJAK_PANEL_T.previewPair_2,()=>this.change(next=>{next.cover='B';}),d.cover==='B'))),
      row(button(SOIJAK_PANEL_T.foldStage_2,()=>turn(true),s.folded),button(SOIJAK_PANEL_T.foldStage_3,()=>turn(false),!s.folded)));
  }
  private saveStage(){
    const s=this.state!,d=s.draft,m=this.deps.memory();
    this.content.append(this.preview(d,d.cover,{bookmark:true},SOIJAK_PANEL_T.saveStage+BOOKMARK_NAMES[d.bookmark]),desc(SOIJAK_PANEL_T.saveStage_2+Math.max(0,12-m.cards.length)+SOIJAK_PANEL_T.saveStage_3));
    if(!s.base&&m.cards.length>=12){
      this.content.append(desc(SOIJAK_PANEL_T.saveStage_4),
        button(SOIJAK_PANEL_T.saveStage_5,()=>this.openGallery()),button(SOIJAK_PANEL_T.confirmExit_2,()=>this.close(true)));return;
    }
    this.content.append(button(SOIJAK_PANEL_T.saveStage_6,()=>void this.saveDraft(),undefined,this.busy||!this.canEdit(),true));
    if(this.deps.persistent?.()===false)this.content.append(desc(SOIJAK_PANEL_T.saveStage_7));
  }
  private async saveDraft(){
    const s=this.state;if(!s||this.busy||!this.canEdit())return;
    this.busy=true;this.dialog.setAttribute('aria-busy','true');
    const saveButton=[...this.content.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===SOIJAK_PANEL_T.saveStage_6);if(saveButton)saveButton.disabled=true;
    this.noticeText(SOIJAK_PANEL_T.saveDraft);const token=this.revision;
    let card:Card|null=null;
    try{card=await this.deps.save(structuredClone(s.draft),s.base?structuredClone(s.base):null,s.generation);}
    catch{/* failure remains edit mode */}
    this.busy=false;this.dialog.removeAttribute('aria-busy');
    if(this.deps.memory().generation!==s.generation){this.clearDraft();return;}
    if(card&&this.state===s)this.state=null;
    if(this.revision!==token||!this.isOpen)return;
    if(!card){if(saveButton)saveButton.disabled=false;this.noticeText(SOIJAK_PANEL_T.saveDraft_2);return;}
    this.savedCard=card;this.renderSaved();
  }
  private renderSaved(){
    const card=this.savedCard;if(!card){this.openGallery();return;}
    this.setMode('saved');this.content.append(this.preview(card,card.cover,{bookmark:true},SOIJAK_PANEL_T.renderSaved),
      desc(this.deps.persistent?.()===false?SOIJAK_PANEL_T.renderSaved_2:SOIJAK_PANEL_T.renderSaved_3),
      row(button(SOIJAK_PANEL_T.renderSaved_4,()=>this.openPlacement('rack',card.id)),button(SOIJAK_PANEL_T.renderSaved_5,()=>this.openPlacement('cabin',card.id))),
      button(SOIJAK_PANEL_T.renderSaved_6,()=>this.close(true),undefined,false,true));
  }
  openGallery(){
    this.setMode('gallery');const memory=this.deps.memory();
    this.content.append(desc(SOIJAK_PANEL_T.renderEditor_3+memory.cards.length+SOIJAK_PANEL_T.openGallery));
    if(this.canEdit()){
      this.content.append(row(button(memory.cards.length?SOIJAK_PANEL_T.openGallery_2:SOIJAK_PANEL_T.openGallery_3,()=>this.openEditor(),undefined,false,true),
        this.state?button(SOIJAK_PANEL_T.openEditor_2,()=>this.renderEditor()):null));
    }
    if(!memory.cards.length)this.content.append(this.previewPair(blankDraft()),desc(SOIJAK_PANEL_T.openGallery_4));
    const grid=el('div','soijak-gallery');
    for(const [i,card] of [...memory.cards].reverse().entries()){
      const item=el('article','soijak-gallery-card');
      item.append(this.preview(card,card.cover,{bookmark:true},SOIJAK_PANEL_T.renderEditor_3+String(memory.cards.length-i)),
        row(button(SOIJAK_PANEL_T.openGallery_5,()=>this.openCard(card.id)),
          this.canEdit()?button(SOIJAK_PANEL_T.openGallery_6,()=>this.editCard(card)):null,
          this.canEdit()?button(SOIJAK_PANEL_T.openGallery_7,()=>this.confirmDelete(card)):null));grid.append(item);
    }
    this.content.append(grid,button(SOIJAK_PANEL_T.openGallery_8,()=>this.openCompare()));
  }
  private confirmDelete(card:Card){
    const m=this.deps.memory();const locations=[m.placements.rack?.cardId===card.id?SOIJAK_PANEL_T.confirmDelete_locations:null,m.placements.cabin?.cardId===card.id?SOIJAK_PANEL_T.confirmDelete_locations_2:null].filter(Boolean);
    this.confirm(SOIJAK_PANEL_T.confirmDelete+(locations.length?locations.join(' · ')+SOIJAK_PANEL_T.confirmDelete_2:'')+
      (m.reply?.cardId===card.id?SOIJAK_PANEL_T.confirmDelete_3:'')+SOIJAK_PANEL_T.confirmDelete_4,()=>void this.commitAction(()=>this.deps.deleteCard(card.id),()=>this.openGallery()),SOIJAK_PANEL_T.confirmDelete_5);
  }
  private openCard(id:string,back=false,face:'both'|FaceKey='both'){
    const card=this.deps.memory().cards.find(c=>c.id===id);if(!card){this.openGallery();return;}
    this.selectedCard=id;this.viewBack=back;this.viewFace=face;this.setMode('view');
    this.content.append(face==='both'?this.previewPair(card):this.preview(card,face,{bookmark:face===card.cover},face+SOIJAK_PANEL_T.faceControls),
      row(button(SOIJAK_PANEL_T.openCard,()=>this.openCard(id,back,'A'),face==='A'),button(SOIJAK_PANEL_T.openCard_2,()=>this.openCard(id,back,'B'),face==='B'),button(SOIJAK_PANEL_T.openCard_3,()=>this.openCard(id,back,'both'),face==='both')),desc(SOIJAK_PANEL_T.openCard_4+card.cover+SOIJAK_PANEL_T.openCard_5+BOOKMARK_NAMES[card.bookmark]+SOIJAK_PANEL_T.openCard_6),
      card.caption?desc(card.caption):el('span'),
      row(button(SOIJAK_PANEL_T.renderSaved_4,()=>this.openPlacement('rack',id)),button(SOIJAK_PANEL_T.renderSaved_5,()=>this.openPlacement('cabin',id))),
      row(this.canEdit()?button(SOIJAK_PANEL_T.openGallery_6,()=>this.editCard(card)):null,this.canEdit()?button(SOIJAK_PANEL_T.openCard_7,()=>this.editCard(card,true)):null,
        this.canEdit()?button(SOIJAK_PANEL_T.openGallery_7,()=>this.confirmDelete(card)):null),
      button(back?SOIJAK_PANEL_T.openCard_8:SOIJAK_PANEL_T.openCard_9,()=>back?this.renderLetter():this.openGallery()));
  }
  /** Opening on board is display only; if writes are disabled the existing slot is readable. */
  openPlacement(target:Place,cardId?:string){
    const m=this.deps.memory(),old=m.placements[target];this.placeTarget=target;
    this.placedId=cardId??old?.cardId??m.cards.at(-1)?.id??'';
    this.placedFace=cardId?'cover':old?.face??'cover';this.placedClip=(target==='rack'&&!cardId?m.placements.rack?.clip:undefined)??'left';
    this.renderPlacement();
  }
  private renderPlacement(){
    this.setMode('placement');const memory=this.deps.memory(),target=this.placeTarget,rack=target==='rack';
    this.title.textContent=rack?SOIJAK_PANEL_T.renderPlacement:SOIJAK_PANEL_T.renderPlacement_2;
    const existing=memory.placements[target];
    const selected=memory.cards.find(c=>c.id===this.placedId);
    if(!memory.cards.length){
      this.content.append(this.preview(blankDraft(),'A',{},rack?SOIJAK_PANEL_T.renderPlacement_3:SOIJAK_PANEL_T.renderPlacement_4),desc(SOIJAK_PANEL_T.renderPlacement_5),
        button(SOIJAK_PANEL_T.renderPlacement_6,()=>this.close(true)));return;
    }
    const select=el('select');select.id='soijak-place-card';
    const label=el('label','',SOIJAK_PANEL_T.renderPlacement_label);label.htmlFor=select.id;
    memory.cards.forEach((c,i)=>{const o=el('option','',String(i+1)+SOIJAK_PANEL_T.renderPlacement_o+BOOKMARK_NAMES[c.bookmark]);o.value=c.id;select.append(o);});
    select.value=selected?.id??'';
    select.addEventListener('change',()=>{this.placedId=select.value;this.renderPlacement();this.content.querySelector('select')?.focus();});
    this.content.append(label,select);
    if(selected){
      const face=this.placedFace==='cover'?selected.cover:this.placedFace;
      const stamped=selected.answeredRevision===selected.revision;
      this.content.append(this.preview(selected,face,{bookmark:this.placedFace==='cover',clip:rack?this.placedClip:undefined,stamp:rack&&stamped},SOIJAK_PANEL_T.renderPlacement_7),
        section(SOIJAK_PANEL_T.renderPlacement_8,row(...(['cover','A','B'] as const).map(k=>button(k==='cover'?SOIJAK_PANEL_T.foldStage:k+SOIJAK_PANEL_T.faceControls,()=>{this.placedFace=k;this.renderPlacement();},this.placedFace===k)))));
      if(rack)this.content.append(section(SOIJAK_PANEL_T.renderPlacement_9,row(...(['left','right'] as const).map(k=>button(k==='left'?SOIJAK_PANEL_T.renderPlacement_10:SOIJAK_PANEL_T.renderPlacement_11,()=>{this.placedClip=k;this.renderPlacement();},this.placedClip===k)))));
      this.content.append(button(rack?SOIJAK_PANEL_T.renderPlacement_12:SOIJAK_PANEL_T.renderSaved_5,()=>{
        const display={cardId:selected.id,face:this.placedFace};
        void this.commitAction(()=>this.deps.place(target,rack?{...display,clip:this.placedClip}:display),()=>{
          this.noticeText(rack?SOIJAK_PANEL_T.renderPlacement_13:SOIJAK_PANEL_T.renderPlacement_14);
          this.close(true);this.deps.toast(rack?SOIJAK_PANEL_T.renderPlacement_13:SOIJAK_PANEL_T.renderPlacement_14);
        });
      },undefined,!this.canWrite()||this.busy,true));
    }
    this.content.append(row(button(rack?SOIJAK_PANEL_T.renderPlacement_15:SOIJAK_PANEL_T.renderPlacement_16,()=>void this.commitAction(()=>this.deps.place(target,null),()=>{this.renderPlacement();this.noticeText(SOIJAK_PANEL_T.renderPlacement_17);}),undefined,!existing||!this.canWrite()),button(SOIJAK_PANEL_T.renderPlacement_6,()=>this.close(true))));
  }
  private async commitAction(run:()=>Promise<boolean>,done:()=>void){
    if(this.busy||!this.canWrite())return;
    this.busy=true;this.dialog.setAttribute('aria-busy','true');const token=this.revision;
    let result=false;try{result=await run();}catch{/* preserve UI */}
    this.busy=false;this.dialog.removeAttribute('aria-busy');
    if(!this.isOpen||token!==this.revision)return;
    if(result)done();else{this.noticeText(SOIJAK_PANEL_T.commitAction);}
  }
  openLetters(){
    this.setMode('letters');const m=this.deps.memory();
    if(m.pendingLetter)this.content.append(desc(SOIJAK_PANEL_T.openLetters));
    if(!m.letters.length){this.content.append(desc(SOIJAK_PANEL_T.openLetters_2),button(SOIJAK_PANEL_T.renderPlacement_6,()=>this.close(true)));return;}
    const recent=[...m.letters].reverse().sort((a,b)=>Number(a.read)-Number(b.read));
    const selected=new Set<string>();const list=el('div','soijak-letters');
    for(const letter of recent){
      const line=el('div','soijak-letter-row');line.append(button((letter.read?SOIJAK_PANEL_T.refresh_read_2:SOIJAK_PANEL_T.openLetters_3)+' · '+LETTER_TEXT[letter.template].title,()=>this.openLetter(letter)));
      if(letter.read&&this.canMail()){
        const label=el('label','soijak-check',SOIJAK_PANEL_T.openLetters_label);const check=el('input');check.type='checkbox';check.setAttribute('aria-label',LETTER_TEXT[letter.template].title+SOIJAK_PANEL_T.openLetters_4);
        check.addEventListener('change',()=>{if(check.checked)selected.add(letter.id);else selected.delete(letter.id);remove.disabled=!selected.size;});label.prepend(check);line.append(label);
      }list.append(line);
    }
    const remove=button(SOIJAK_PANEL_T.openLetters_remove,()=>{
      if(!selected.size)return;
      this.confirm(SOIJAK_PANEL_T.openLetters_remove_2+selected.size+SOIJAK_PANEL_T.openLetters_remove_3,()=>void this.commitAction(()=>this.deps.removeLetters([...selected]),()=>this.openLetters()),SOIJAK_PANEL_T.openLetters_label);
    },undefined,true);
    this.content.append(list);
    if(this.canMail())this.content.append(remove);this.content.append(button(SOIJAK_PANEL_T.renderPlacement_6,()=>this.close(true)));
  }
  private stopLetter(){for(const timer of this.audioTimers)clearTimeout(timer);this.audioTimers=[];this.deps.onLetterClose?.();}
  private openLetter(letter:Letter){this.selectedLetter=letter.id;this.renderLetter(true);if(this.canMail()&&!letter.introSeen)this.deps.onLetterOpen?.(letter);}
  private renderLetter(intro=false){
    const m=this.deps.memory(),letter=m.letters.find(l=>l.id===this.selectedLetter);
    if(!letter){this.openLetters();return;}
    this.setMode('letter');const data=LETTER_TEXT[letter.template];this.title.textContent=data.title;
    const message=el('article','soijak-message');message.append(el('h3','',SOIJAK_PANEL_T.renderLetter));
    for(const paragraph of data.body.split('\n'))message.append(el('p','',paragraph));
    message.append(el('p','soijak-sign','— '+BOOKMARK_NAMES[letter.bookmark]+SOIJAK_PANEL_T.openCard_6));
    const song=el('div','soijak-song');song.setAttribute('role','img');song.setAttribute('aria-label',SOIJAK_PANEL_T.renderLetter_2);
    const icons=['●','●','╱','⛵'].map(text=>el('span','',text));
    song.append(...icons);message.append(song);this.content.append(message);
    this.audioTimers.forEach(clearTimeout);this.audioTimers=[];
    if(intro&&!letter.introSeen&&!this.deps.motionReduced()&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      icons.forEach((icon,i)=>{icon.classList.add('unplayed');this.audioTimers.push(window.setTimeout(()=>icon.classList.remove('unplayed'),[0,750,3000,3750][i]));});
    }
    const card=m.cards.find(c=>c.id===letter.cardId);
    if(card){
      this.content.append(this.preview(card,OTHER(card.cover),{},card.revision===letter.revision?SOIJAK_PANEL_T.renderLetter_3:SOIJAK_PANEL_T.renderLetter_4),
        button(card.revision===letter.revision?data.action:SOIJAK_PANEL_T.renderLetter_5,()=>this.openCard(card.id,true,letter.template==='two_tides'?'both':OTHER(card.cover))));
    }else this.content.append(desc(SOIJAK_PANEL_T.renderLetter_6));
    this.content.append(row(button(SOIJAK_PANEL_T.renderLetter_7,()=>{
      this.deps.playLetter?.(letter);
      this.audioTimers.forEach(clearTimeout);this.audioTimers=[];
      if(!this.deps.motionReduced())icons.forEach((icon,i)=>{icon.classList.add('unplayed');this.audioTimers.push(window.setTimeout(()=>icon.classList.remove('unplayed'),[0,750,3000,3750][i]));});
    },undefined,!this.deps.playLetter),
      button(letter.read?SOIJAK_PANEL_T.refresh_read_2:SOIJAK_PANEL_T.refresh_read,()=>void this.commitAction(()=>this.deps.markRead(letter.id),()=>{this.renderLetter();this.noticeText(SOIJAK_PANEL_T.renderLetter_8);}),undefined,letter.read||!this.canMail(),true)),
      button(SOIJAK_PANEL_T.renderLetter_9,()=>this.openLetters()));
  }
  openGreeting(text:string,choices:readonly SoijakAction[]){
    this.setMode('greeting');this.content.append(desc(text),row(...choices.map(c=>button(c.label,c.run))));
  }
  private compareReturn:Mode|null=null;
  private compareFailure=new Set<string>();
  openCompare(){
    if(this.mode!=='compare')this.compareReturn=this.mode;
    this.compareFailure.clear();this.compareKind='tides';this.compareA=undefined;this.compareB=undefined;this.compareSwap=false;this.showLines=true;this.sheetCovered=false;
    this.renderCompare();
  }
  private renderCompare(){
    this.setMode('compare');const photos=this.deps.photos();
    const selection=this.compareKind==='tides'?twoTides(photos):twoViews(photos,this.compareA,this.compareB);
    if(selection.A&&this.compareFailure.has(selection.A.url))selection.A=null;
    if(selection.B&&this.compareFailure.has(selection.B.url))selection.B=null;
    let mode=comparisonMode(selection);if(this.compareKind==='views')mode='alongside';
    if(mode==='overlay'){
      const token=this.revision;
      const pairs=[selection.A,selection.B];
      void Promise.all(pairs.map(p=>loadPhoto(p))).then(images=>{
        if(this.mode!=='compare'||token!==this.revision)return;
        pairs.forEach((p,i)=>{if(p&&!images[i])this.compareFailure.add(p.url);});
        if(images.some(p=>!p))this.renderCompare();
      });
    }
    if(this.compareFailure.size)this.content.append(desc(SOIJAK_PANEL_T.renderCompare));

    const isViews=this.compareKind==='views',draft=blankDraft();
    draft.A.source=selection.A?sourceForPhoto(selection.A):{kind:'sketch',art:'sandbar'};
    draft.B.source=selection.B?sourceForPhoto(selection.B):{kind:'sketch',art:'horizon'};
    this.content.append(row(button(SOIJAK_PANEL_T.photoStage_3,()=>{this.compareKind='tides';this.sheetCovered=false;this.renderCompare();},!isViews),button(SOIJAK_PANEL_T.photoStage_4,()=>{this.compareKind='views';this.sheetCovered=false;this.renderCompare();},isViews)));
    if(isViews){
      const combos=el('div','soijak-row');
      for(const a of ['low','high'] as const)for(const b of ['low','high'] as const){
        const p=twoViews(photos,a,b);
        if(p.A&&p.B)combos.append(button((a==='low'?SOIJAK_PANEL_T.photoLabel:SOIJAK_PANEL_T.photoLabel_2)+SOIJAK_PANEL_T.renderCompare_2+(b==='low'?SOIJAK_PANEL_T.photoLabel:SOIJAK_PANEL_T.photoLabel_2)+SOIJAK_PANEL_T.renderCompare_3,()=>{this.compareA=a;this.compareB=b;this.renderCompare();},selection.A?.slot===a&&selection.B?.slot===b));
      }
      if(combos.childElementCount)this.content.append(combos);
      this.content.append(desc(selection.A&&selection.B&&selection.A.slot!==selection.B.slot?SOIJAK_PANEL_T.photoStage_8:SOIJAK_PANEL_T.renderCompare_4));
    }else if(mode==='alongside')this.content.append(desc(SOIJAK_PANEL_T.renderCompare_5));
    else if(mode==='practice')this.content.append(desc(!selection.A&&!selection.B?SOIJAK_PANEL_T.renderCompare_6:SOIJAK_PANEL_T.renderCompare_7));
    else this.content.append(desc(SOIJAK_PANEL_T.renderCompare_8));
    const caption=(key:FaceKey)=>selection[key]?photoLabel(selection[key]!,this.deps.viewpointLabel):SOIJAK_PANEL_T.renderCompare_caption;
    let [front,back]:[FaceKey,FaceKey]=latestFirst(selection)[0]===selection.A?['A','B']:['B','A'];
    if(this.compareSwap)[front,back]=[back,front];
    if(mode==='alongside'){
      const pair=el('div','soijak-pair');
      pair.append(this.preview(draft,front,{original:true},caption(front)),this.preview(draft,back,{original:true},caption(back)));this.content.append(pair);
    }else{
      const sheet=el('div','soijak-sheet');sheet.tabIndex=0;sheet.setAttribute('aria-label',SOIJAK_PANEL_T.renderCompare_9);
      const render=()=>{const shown=mode==='practice'&&this.sheetCovered?back:front;sheet.replaceChildren(this.preview(draft,shown,{original:true,sketchLines:mode==='overlay'&&this.showLines&&this.sheetCovered?(back==='A'?'sandbar':'horizon'):undefined},caption(shown)));sheet.dataset.covered=String(this.sheetCovered);};
      const turn=(covered:boolean)=>{this.sheetCovered=covered;render();turnButton.textContent=covered?SOIJAK_PANEL_T.renderCompare_turn:SOIJAK_PANEL_T.renderCompare_turn_2;};
      const turnButton=button(this.sheetCovered?SOIJAK_PANEL_T.renderCompare_turn:SOIJAK_PANEL_T.renderCompare_turn_2,()=>turn(!this.sheetCovered),undefined,false,true);
      render();this.content.append(sheet,row(turnButton,button(this.showLines?SOIJAK_PANEL_T.renderCompare_10:SOIJAK_PANEL_T.renderCompare_11,()=>{this.showLines=!this.showLines;this.renderCompare();},this.showLines)));
      let id:number|null=null,start=0;
      sheet.addEventListener('pointerdown',e=>{
        const bounds=sheet.getBoundingClientRect();if(!e.isPrimary||e.button!==0||id!==null||e.clientX<bounds.left+bounds.width*.70)return;
        id=e.pointerId;start=e.clientX;try{sheet.setPointerCapture(id);}catch{id=null;}
      });
      sheet.addEventListener('pointermove',e=>{
        if(id!==e.pointerId||this.deps.motionReduced())return;sheet.style.setProperty('--drag',String(Math.max(0,Math.min(1,(start-e.clientX)/sheet.getBoundingClientRect().width))));
      });
      const reset=(e:PointerEvent,commit:boolean)=>{
        if(id!==e.pointerId)return;id=null;sheet.style.removeProperty('--drag');
        if(commit&&sheetTurn(start,e.clientX,sheet.getBoundingClientRect().width))turn(!this.sheetCovered);
      };
      this.cancelLive=()=>{
        if(id!==null){const pointer=id;id=null;try{if(sheet.hasPointerCapture(pointer))sheet.releasePointerCapture(pointer);}catch{/* disconnected */}}
        sheet.style.removeProperty('--drag');
      };
      this.cleanup=this.cancelLive;
      sheet.addEventListener('pointerup',e=>reset(e,true));sheet.addEventListener('pointercancel',e=>reset(e,false));sheet.addEventListener('lostpointercapture',e=>reset(e,false));
      sheet.addEventListener('keydown',e=>{
        if(e.key==='ArrowLeft'||e.key==='End'){e.preventDefault();turn(true);}
        else if(e.key==='ArrowRight'||e.key==='Home'){e.preventDefault();turn(false);}
      });
    }
    this.content.append(row(button(SOIJAK_PANEL_T.renderCompare_12,()=>{this.compareSwap=!this.compareSwap;this.renderCompare();}),
      button(SOIJAK_PANEL_T.photoStage_6,()=>this.mapTo(LOOKOUT)),isViews?button(SOIJAK_PANEL_T.photoStage_7,()=>this.mapTo(BUOY)):null),
      button(SOIJAK_PANEL_T.renderPlacement_6,()=>this.leaveCompare()));
  }
  private leaveCompare(){
    if(this.compareReturn==='editor'&&this.state)this.renderEditor();
    else if(this.compareReturn==='gallery')this.openGallery();
    else this.close(true);
    this.compareReturn=null;
  }
}
