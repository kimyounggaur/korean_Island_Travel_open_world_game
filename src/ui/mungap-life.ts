import { MUNGAP_LIFE_T as LIFE_T } from '../data/mungap-life-copy';
/** MG-9/11/12/13: player-side, locally persisted fictional village activities. */
import {
  MUNGAP_GARDEN, GARDEN_CATALOG, GARDEN_CATEGORIES, GardenEditHistory, activeGardenItems, storedGardenItems,
  catalogGardenItem, recoverGarden, gardenFootprint, rotateGardenPlacement, validateGarden, putAwayGardenItem,
  gardenAnchorKind, gardenAnchorSupports, mountGardenItem, replaceGardenItem,
  type GardenPlacement, type SavedGardenItem, type GardenOptions, type GardenCategory,
} from '../mungap/garden';
import {
  SECRET_ANSWERS, SECRET_PATTERN, SEASONS, isGardenPhotoRef, villageStage,
  type GardenPhotoRef, type MungapMemory, type MungapOperation, type MungapRead, type MungapResult, type MungapSeason,
} from '../mungap/memory';
import type { Saved } from '../journal/store';
import type { GameAudio, MungapClip } from '../audio/audio';
import { greetingOffer, playGreetingOffer, photoPin, resolvePinnedPhoto, type GreetingOffer } from '../soya/exchange';
import { decodeSoya, displayReference, resolveDisplay, type SoyaDisplayRef } from '../soya/book';
import { drawing as renderSoyaDrawing } from '../soya/controller';
import './mungap-life.css';

export type MungapTravelSources = Pick<Saved,'ijak'|'photos'|'soya'|'deokjeok'>;
export type MungapLifeMode = 'garden'|'cafe'|'festival'|'memory'|'secret'|'village';
export interface MungapLifeOptions {
  read:()=>Promise<MungapRead>;
  apply:(expected:MungapMemory,operation:MungapOperation)=>Promise<MungapResult>;
  terrain?:()=>GardenOptions|null;
  travel?:()=>Promise<MungapTravelSources>;
  greetingAudio?:Pick<GameAudio,'playGreeting'|'cancelGreeting'>&Partial<Pick<GameAudio,'playMungapClip'|'cancelMungapClip'>>;
  onCabin?:()=>void;
  onClose?:()=>void;
  walkableVillage?:boolean;
}
const G=MUNGAP_GARDEN;
const MODES:Record<MungapLifeMode,string>={garden:LIFE_T.copy048,cafe:LIFE_T.copy049,festival:LIFE_T.copy050,memory:LIFE_T.copy051,secret:LIFE_T.copy052,village:LIFE_T.copy053};
const STAGES={A:LIFE_T.copy054,B:LIFE_T.copy055,C:LIFE_T.copy056,D:LIFE_T.copy057,E:LIFE_T.copy058} as const;
const GIFT_NAMES={fork:LIFE_T.copy059,bench:LIFE_T.copy060,cafe:LIFE_T.copy061,seat:LIFE_T.copy062,light:LIFE_T.copy063,birdhouse:LIFE_T.copy064} as const;
const FESTIVALS = {
  spring:{label:LIFE_T.copy065,title:LIFE_T.copy066,intro:LIFE_T.copy067,choices:[LIFE_T.copy068,LIFE_T.copy069,LIFE_T.copy070,LIFE_T.copy071],prize:LIFE_T.copy072},
  summer:{label:LIFE_T.copy073,title:LIFE_T.copy074,intro:LIFE_T.copy075,choices:[LIFE_T.copy032,LIFE_T.copy010,LIFE_T.copy076,LIFE_T.copy077],prize:LIFE_T.copy078},
  autumn:{label:LIFE_T.copy079,title:LIFE_T.copy080,intro:LIFE_T.copy081,choices:[LIFE_T.copy082,LIFE_T.copy044,LIFE_T.copy046],prize:LIFE_T.copy083},
  winter:{label:LIFE_T.copy084,title:LIFE_T.copy085,intro:LIFE_T.copy086,choices:[LIFE_T.copy087,LIFE_T.copy088,LIFE_T.copy089],prize:LIFE_T.copy090},
} as const;
const CLUES=[
  {hint:LIFE_T.copy091, choices:[['pine',LIFE_T.copy092],['stone',LIFE_T.copy093],['dock',LIFE_T.copy094]],answer:LIFE_T.copy092},
  {hint:LIFE_T.copy095,choices:[['wind',LIFE_T.copy096],['water',LIFE_T.copy097]],answer:LIFE_T.copy097},
  {hint:LIFE_T.copy098,choices:[['one',LIFE_T.copy099],['two',LIFE_T.copy100],['three',LIFE_T.copy101]],answer:LIFE_T.copy101},
] as const;
function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text=''):HTMLElementTagNameMap[K]{
  const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
}
function btn(id:string,label:string,fn:()=>void,disabled=false):HTMLButtonElement{
  const b=el('button','mgl-btn',label);b.type='button';b.dataset.mglAction=id;b.disabled=disabled;b.addEventListener('click',fn);return b;
}
function choice(id:string,label:string,selected:boolean,fn:()=>void):HTMLButtonElement{
  const b=btn(id,label,fn);b.setAttribute('aria-pressed',String(selected));return b;
}
function group(...nodes:HTMLElement[]):HTMLElement{const box=el('div','mgl-buttons');box.append(...nodes);return box;}
function select<T extends string>(id:string,label:string,items:readonly {id:T;label:string}[],value:T,fn:(v:T)=>void):HTMLElement{
  const wrapper=el('label','mgl-select',label),s=el('select');s.dataset.mglAction=id;
  for(const v of items){const o=el('option','',v.label);o.value=v.id;s.append(o);}s.value=value;s.addEventListener('change',()=>fn(s.value as T));wrapper.append(s);return wrapper;
}
function operationId(){return 'mg-life-'+(globalThis.crypto?.randomUUID?.()??Math.random().toString(36).slice(2));}
function same(a:unknown,b:unknown):boolean{return JSON.stringify(a)===JSON.stringify(b);}
const savedItems=(a:GardenPlacement[])=>a as SavedGardenItem[];
export class MungapLifePanel {
  readonly dialog=el('dialog','mgl-dialog');
  private title=el('h2','',LIFE_T.copy102);
  private nav=el('nav','mgl-nav');
  private body=el('main','mgl-content');
  private status=el('p','mgl-status');
  private headerClose=btn('close',LIFE_T.copy103,()=>this.requestClose());
  private mode:MungapLifeMode='village';
  private memory:MungapMemory|null=null;
  private writable=false;
  private busy=false;
  private live=false;
  private opener:HTMLElement|null=null;
  private token=0;
  private pending:MungapOperation|null=null;
  private notice='';
  private discardClose=false;
  private history:GardenEditHistory|null=null;
  private gardenBase:SavedGardenItem[]=[];
  private gardenExpected:MungapMemory|null=null;
  private suspendedGarden:{items:SavedGardenItem[];base:SavedGardenItem[];expected:MungapMemory}|null=null;
  private cell={c:1,r:1};
  private selected='';
  private category:GardenCategory='rest';
  private kind='bench';
  private variant='wood';
  private free=false;
  private parent='';
  private proposal:SavedGardenItem|null=null;
  private failing='';
  private season:MungapSeason='summer';
  private festivalActive=false;
  private festivalNight=false;
  private festivalPicks:string[]=[];
  private secretAnswers:string[]=[];
  private secretHint=false;
  private cafePot='';
  private cafePreview:'empty'|'current'|'mine'='current';
  private cafeSeat=0;
  private travel:MungapTravelSources|null=null;
  private photoURL='';
  private photoURLKey='';
  private selectedPhoto='';
  private soyaRef:SoyaDisplayRef|null=null;
  private greeting: GreetingOffer|null=null;
  private playing=false;
  private sourceTimer=0;
  private travelKey='';
  private readonly onVisibility=()=>{if(document.visibilityState==='hidden')this.cancelGreeting();};
  constructor(private readonly options:MungapLifeOptions){
    this.dialog.id='mungapLifePanel';this.title.id='mgl-title';this.dialog.setAttribute('aria-labelledby','mgl-title');
    const header=el('header','mgl-header');header.append(this.title,this.headerClose);
    this.status.setAttribute('role','status');this.status.setAttribute('aria-live','polite');
    this.nav.setAttribute('aria-label',LIFE_T.copy104);this.dialog.append(header,this.nav,this.body,this.status);
    document.body.append(this.dialog);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.requestClose();});
    this.dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();this.requestClose();}
      if(e.key==='Tab'){
        const nodes=Array.from(this.dialog.querySelectorAll<HTMLElement>('button:not([disabled]),select:not([disabled]),input:not([disabled]),[tabindex="0"]')).filter(n=>n.tabIndex>=0&&n.getClientRects().length>0);
        const first=nodes[0],last=nodes.at(-1);
        if(first&&last&&e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
        else if(first&&last&&!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      }
    });
    this.dialog.addEventListener('keyup',e=>e.stopPropagation());
    this.dialog.addEventListener('close',()=>{if(this.live)this.close();});
    document.addEventListener('visibilitychange',this.onVisibility);
  }
  get isOpen(){return this.live;}
  async open(mode:MungapLifeMode='village'):Promise<void>{
    if(this.live){this.mode=mode;this.render();return;}
    this.live=true;this.mode=mode;this.token++;const token=this.token;
    this.opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.memory=null;this.writable=false;this.pending=null;this.history=null;this.gardenExpected=null;this.discardClose=false;this.notice='';this.secretAnswers=[];this.secretHint=false;this.festivalActive=false;this.festivalNight=false;this.festivalPicks=[];this.travel=null;this.greeting=null;this.cafePreview='current';this.cafePot='';this.soyaRef=null;this.selectedPhoto='';this.proposal=null;this.failing='';this.selected='';
    this.dialog.showModal();this.render();this.headerClose.focus();
    try{
      const r=await this.options.read();if(!this.live||token!==this.token)return;
      this.memory=r.memory;this.writable=r.writable;this.season=r.memory.season;this.initGarden();
      const suspended=this.suspendedGarden;this.suspendedGarden=null;
      if(suspended&&suspended.expected.generation===r.memory.generation&&suspended.expected.epoch===r.memory.epoch){
        this.gardenBase=suspended.base;this.gardenExpected=suspended.expected;this.history=new GardenEditHistory(suspended.items);
        this.notice=suspended.expected.version===r.memory.version?LIFE_T.copy105:LIFE_T.copy106;
      }
      this.render();
      if(mode==='memory')await this.refreshTravel();
    }catch{if(this.live&&token===this.token){this.notice=LIFE_T.copy107;this.render();}}
  }
  /** Warnings/parent closure keep the uncommitted draft in memory only. Manual discard is explicit. */
  close(preserve=true):void{
    if(!this.live)return;
    if(preserve&&this.gardenDirty()&&this.gardenExpected)this.suspendedGarden={items:this.gardenItems(),base:structuredClone(this.gardenBase),expected:this.gardenExpected};
    else this.suspendedGarden=null;
    this.live=false;this.token++;this.busy=false;this.cancelGreeting();this.stopSources();this.releasePhoto();
    this.history=null;this.memory=null;this.pending=null;this.travel=null;this.travelKey='';this.greeting=null;this.gardenExpected=null;
    if(this.dialog.open)this.dialog.close();
    this.options.onClose?.();this.opener?.focus({preventScroll:true});this.opener=null;
  }
  dispose(){this.close(false);this.suspendedGarden=null;document.removeEventListener('visibilitychange',this.onVisibility);this.dialog.remove();}
  private requestClose(){
    if(this.busy)return;
    if(this.gardenDirty()&&!this.discardClose){this.discardClose=true;this.notice=LIFE_T.copy108;this.render();return;}
    this.close(false);
  }
  private releasePhoto(){if(this.photoURL)URL.revokeObjectURL(this.photoURL);this.photoURL='';this.photoURLKey='';}
  private stopSources(){if(this.sourceTimer)window.clearInterval(this.sourceTimer);this.sourceTimer=0;}
  private cancelGreeting(){this.options.greetingAudio?.cancelGreeting();this.options.greetingAudio?.cancelMungapClip?.();this.playing=false;}
  private async playClip(kind:MungapClip){
    if(!this.options.greetingAudio?.playMungapClip)return;
    this.cancelGreeting();const token=this.token,mode=this.mode;
    const ok=await this.options.greetingAudio.playMungapClip(kind);
    if(this.live&&token===this.token&&mode===this.mode){this.notice=ok?LIFE_T.soundPlaying:LIFE_T.soundSilent;this.render();}
  }
  private stopClip(){this.options.greetingAudio?.cancelMungapClip?.();this.notice=LIFE_T.soundStopped;this.render();}
  private async commit(op:MungapOperation,after?:()=>void,expected?:MungapMemory):Promise<boolean>{
    if(this.busy||!this.memory||!this.writable)return false;
    this.busy=true;this.pending=op;this.notice=LIFE_T.copy109;const token=this.token;
    this.render();
    try{
      const r=await this.options.apply(expected??this.memory,op);
      if(!this.live||token!==this.token)return false;
      this.busy=false;this.memory=r.memory;this.writable=r.writable;
      if(!r.ok){this.notice=r.reason==='conflict'?LIFE_T.copy110:r.reason==='limit'?LIFE_T.copy111:r.reason==='readOnly'?LIFE_T.copy112:LIFE_T.copy113;this.pending=null;this.render();return false;}
      if(op.action!=='setGarden'&&!this.gardenDirty())this.gardenExpected=this.memory;
      this.notice=LIFE_T.copy114;this.pending=null;after?.();this.render();return true;
    }catch{if(this.live&&token===this.token){this.busy=false;this.notice=LIFE_T.copy115;this.render();}return false;}
  }
  private render(){
    if(!this.live)return;
    const focus=document.activeElement instanceof HTMLElement?document.activeElement.dataset.mglAction:undefined;
    this.nav.replaceChildren(...Object.entries(MODES).map(([key,label])=>choice('mode-'+key,label,this.mode===key,()=>this.selectMode(key as MungapLifeMode))));
    this.title.textContent=MODES[this.mode];this.body.replaceChildren();this.headerClose.disabled=this.busy;
    if(!this.memory){this.body.append(el('p','',LIFE_T.copy116));this.status.textContent=this.notice;return;}
    if(!this.writable)this.body.append(el('p','mgl-paper-note',LIFE_T.copy117));
    switch(this.mode){case 'garden':this.renderGarden();break;case 'cafe':this.renderCafe();break;case 'festival':this.renderFestival();break;case 'memory':this.renderMemory();break;case 'secret':this.renderSecret();break;case 'village':this.renderVillage();break;}
    if(this.discardClose)this.body.append(el('p','mgl-paper-note',LIFE_T.copy118),group(btn('keep-open',LIFE_T.copy119,()=>{this.discardClose=false;this.notice='';this.render();}),btn('discard-close',LIFE_T.copy120,()=>this.close(false))));
    if(this.busy)for(const b of this.dialog.querySelectorAll<HTMLButtonElement|HTMLSelectElement>('button, select'))b.disabled=true;
    this.status.textContent=this.notice;
    if(focus)this.dialog.querySelector<HTMLElement>('[data-mgl-action="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});
  }
  private selectMode(mode:MungapLifeMode){
    if(this.busy)return;
    if(this.mode!==mode)this.options.greetingAudio?.cancelMungapClip?.();
    if(this.mode==='memory'&&mode!=='memory'){this.cancelGreeting();this.stopSources();this.releasePhoto();}
    this.mode=mode;this.notice='';this.render();if(mode==='memory')void this.refreshTravel();
  }
  private initGarden(){
    if(!this.memory)return;
    const existing=[...activeGardenItems(this.memory),...storedGardenItems(this.memory)];
    this.gardenBase=structuredClone(existing);this.gardenExpected=this.memory;
    const terrain=this.options.terrain?.();
    let draft=existing;
    if(terrain){
      const r=recoverGarden(activeGardenItems(this.memory),terrain);
      draft=[...savedItems(r.active),...storedGardenItems(this.memory),...savedItems(r.unplaced).map(p=>({...p,stored:true as const}))];
      if(r.unplaced.length)this.notice=LIFE_T.copy121;
    }
    this.history=new GardenEditHistory(draft);
  }
  private gardenItems():SavedGardenItem[]{return this.history?savedItems(this.history.snapshot()):[];}
  private gardenDirty():boolean{return !!this.history&&!same(this.gardenItems(),this.gardenBase);}
  private currentItem(){return this.gardenItems().find(p=>p.id===this.selected);}
  private applyGardenDraft(next:SavedGardenItem[],candidate?:SavedGardenItem):boolean{
    const terrain=this.options.terrain?.();
    if(!terrain){this.notice=LIFE_T.copy122;return false;}
    const r=validateGarden(next.filter(p=>!p.stored),terrain);
    if(!r.ok){this.notice=r.message;this.failing=r.id??candidate?.id??'';this.proposal=candidate??null;return false;}
    this.history?.edit(next);this.notice=LIFE_T.copy123;this.proposal=null;this.failing='';this.discardClose=false;return true;
  }
  private newItem():SavedGardenItem|null {
    const item=catalogGardenItem(this.kind)!;
    const base={id:'garden-'+operationId(),kind:item.kind,variant:this.variant,revision:1,rotation:0,insetCm:3,
      ...(this.parent&&item.surface==='table'?{surface:'table' as const,parentId:this.parent}:{})};
    if(gardenAnchorKind(item.kind)){
      const parent=this.gardenItems().find(p=>p.id===this.parent&&gardenAnchorSupports(item.kind,p));
      if(!parent)return null;
      const child:SavedGardenItem={...base,mode:'free',xCm:0,zCm:0,widthCm:item.w*50,depthCm:item.d*50};
      return mountGardenItem(child,parent);
    }
    if(this.free&&item.small)return {...base,mode:'free',xCm:(this.cell.c-1)*50+25,zCm:(this.cell.r-1)*50+25,widthCm:item.w*50,depthCm:item.d*50};
    return {...base,mode:'grid',c:this.cell.c,r:this.cell.r,w:item.w,d:item.d};
  }
  private addItem(){
    if(this.gardenItems().length>=G.maxActivePlacements){this.notice=LIFE_T.copy124;this.render();return;}
    const p=this.proposal&&this.proposal.kind===this.kind&&!this.gardenItems().some(x=>x.id===this.proposal!.id)?this.proposal:this.newItem();
    if(!p){this.notice=LIFE_T.anchorRequired;this.render();return;}
    if(this.applyGardenDraft([...this.gardenItems(),p],p))this.selected=p.id;this.render();
  }
  private moveItem(){
    const current=this.currentItem();if(!current)return;
    let p:SavedGardenItem;
    if(gardenAnchorKind(current.kind)){
      if(!current.stored){this.notice=LIFE_T.anchorMovesWithParent;this.render();return;}
      const parent=this.gardenItems().find(x=>x.id===current.parentId&&!x.stored);
      const mounted=parent?mountGardenItem(current,parent):null;
      if(!mounted){this.notice=LIFE_T.anchorRestore;this.render();return;}
      p=mounted;
    }else p=current.mode==='grid'?{...current,c:this.cell.c,r:this.cell.r}:{...current,xCm:(this.cell.c-1)*50+25,zCm:(this.cell.r-1)*50+25};
    delete p.stored;this.applyGardenDraft(replaceGardenItem(this.gardenItems(),p),p);this.render();
  }
  private rotate(){
    const p=this.proposal??this.currentItem()??this.newItem();if(!p||gardenAnchorKind(p.kind))return;const rotated=rotateGardenPlacement(p);
    const existing=this.gardenItems().some(x=>x.id===p.id);
    const next=existing?replaceGardenItem(this.gardenItems(),rotated):[...this.gardenItems(),rotated];
    if(existing){this.applyGardenDraft(next,rotated);}
    else{this.proposal=rotated;this.notice=LIFE_T.copy125;}
    this.render();
  }
  private nudge(dx:number,dz:number){
    const p=this.proposal??this.currentItem()??this.newItem();if(!p||p.mode!=='free'||gardenAnchorKind(p.kind))return;
    const next={...p,xCm:p.xCm+dx,zCm:p.zCm+dz};
    if(this.gardenItems().some(x=>x.id===p.id))this.applyGardenDraft(this.gardenItems().map(x=>x.id===p.id?next:x),next);
    else this.proposal=next;
    this.render();
  }
  private storeItem(){
    if(!this.selected)return;
    const all=this.gardenItems(),result=putAwayGardenItem(all.filter(p=>!p.stored),this.selected);
    this.applyGardenDraft([...savedItems(result.active),...all.filter(p=>p.stored),...savedItems(result.stored).map(p=>({...p,stored:true as const}))]);this.selected='';this.render();
  }
  private resetGardenDraft(){
    if(this.memory){this.initGarden();this.notice=LIFE_T.copy126;this.selected='';this.proposal=null;this.failing='';this.discardClose=false;this.render();}
  }
  private async saveGarden(){
    if(!this.gardenExpected||!this.memory||!this.gardenDirty())return;
    const items=this.gardenItems(),terrain=this.options.terrain?.();
    if(!terrain){this.notice=LIFE_T.copy127;this.render();return;}
    const check=validateGarden(items.filter(p=>!p.stored),terrain);if(!check.ok){this.notice=check.message;this.render();return;}
    const op=this.pending?.action==='setGarden'&&same(this.pending.items,items)?this.pending:{id:operationId(),action:'setGarden',items} as const;
    await this.commit(op,()=>{this.initGarden();this.selectionReset();this.discardClose=false;},this.gardenExpected);
  }
  private selectionReset(){this.selected='';this.proposal=null;this.failing='';}
  private renderGarden(){
    const items=this.gardenItems(),active=items.filter(p=>!p.stored),stored=items.filter(p=>p.stored),terrain=this.options.terrain?.();
    this.body.append(el('p','mgl-paper-note',terrain?LIFE_T.copy128:LIFE_T.copy129));
    const columns=el('div','mgl-garden-layout'),chart=el('section','mgl-board'),legend=el('p','mgl-board-legend',LIFE_T.copy130);
    chart.append(legend);
    const grid=el('div','mgl-grid');grid.setAttribute('role','group');grid.setAttribute('aria-label',LIFE_T.copy131);
    const occupied=(p:SavedGardenItem,c:number,r:number)=>{
      if(p.mode==='grid')return c>=p.c&&c<p.c+p.w&&r>=p.r&&r<p.r+p.d;
      const box=gardenFootprint(p,false);if(!box)return false;
      const x=G.minX+(c-.5)*.5,z=G.minZ+(r-.5)*.5;
      const dx=x-box.center.x,dz=z-box.center.z,cs=Math.cos(box.angleRad),sn=Math.sin(box.angleRad);
      return Math.abs(dx*cs+dz*sn)<=box.width/2&&Math.abs(-dx*sn+dz*cs)<=box.depth/2;
    };
    for(let r=1;r<=G.rows;r++)for(let c=1;c<=G.columns;c++){
      const item=active.find(p=>occupied(p,c,r)),proposal=this.proposal&&occupied(this.proposal,c,r);
      const path=c>=G.path.firstColumn&&c<=G.path.lastColumn;
      const isCurrent=this.cell.c===c&&this.cell.r===r;
      const label=c+LIFE_T.copy132+r+LIFE_T.copy133+(path?LIFE_T.copy134:'')+(item?' '+(catalogGardenItem(item.kind)?.label??item.kind):'');
      const b=btn('cell-'+c+'-'+r,item?catalogGardenItem(item.kind)?.mark??'•':path?'·':'',()=>{
        this.cell={c,r};this.proposal=null;this.failing='';if(item)this.selected=item.id;this.render();this.dialog.querySelector<HTMLButtonElement>('[data-mgl-action="cell-'+c+'-'+r+'"]')?.focus();
      });
      b.className='mgl-cell'+(path?' path':'')+(item?' occupied':'')+(item?.id===this.selected?' selected-item':'')+(isCurrent?' current':'')+(proposal?' proposal':'')+((item?.id===this.failing||proposal&&!!this.failing)?' invalid':'');
      b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(isCurrent));b.tabIndex=isCurrent?0:-1;
      b.addEventListener('keydown',e=>{
        const delta:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
        if(e.key in delta){e.preventDefault();const [dx,dz]=delta[e.key];const nc=Math.max(1,Math.min(G.columns,c+dx)),nr=Math.max(1,Math.min(G.rows,r+dz));this.cell={c:nc,r:nr};this.proposal=null;this.render();this.dialog.querySelector<HTMLElement>('[data-mgl-action="cell-'+nc+'-'+nr+'"]')?.focus();}
        if(e.key.toLowerCase()==='r'&&!this.busy&&terrain){e.preventDefault();this.rotate();}
      });
      grid.append(b);
    }
    chart.append(grid,el('p','mgl-board-legend',LIFE_T.copy135+this.cell.c+LIFE_T.copy132+this.cell.r+LIFE_T.copy133));
    const cellOptions=(n:number,unit:string)=>Array.from({length:n},(_,i)=>({id:String(i+1),label:(i+1)+unit}));
    chart.append(group(select('column',LIFE_T.copy136,cellOptions(G.columns,LIFE_T.copy137),String(this.cell.c),v=>{this.cell={...this.cell,c:Number(v)};this.proposal=null;this.render();}),
      select('row',LIFE_T.copy138,cellOptions(G.rows,LIFE_T.copy133),String(this.cell.r),v=>{this.cell={...this.cell,r:Number(v)};this.proposal=null;this.render();})));
    if(this.gardenExpected&&this.memory&&this.gardenExpected.version!==this.memory.version)
      chart.append(el('p','mgl-paper-note',LIFE_T.copy139+activeGardenItems(this.memory).length+LIFE_T.copy140+active.length+LIFE_T.copy141));
    const panel=el('section','mgl-card');panel.append(el('h3','',LIFE_T.copy142));
    const disabled=!terrain||!this.writable;
    panel.append(select('category',LIFE_T.copy143,Object.entries(GARDEN_CATEGORIES).map(([id,label])=>({id:id as GardenCategory,label})),this.category,v=>{
      this.category=v;const p=GARDEN_CATALOG.find(a=>a.category===v)!;this.kind=p.kind;this.variant=p.variants[0].id;this.free=false;this.parent='';this.proposal=null;this.render();
    }));
    panel.append(select('kind',LIFE_T.copy144,GARDEN_CATALOG.filter(a=>a.category===this.category).map(v=>({id:v.kind,label:v.label})),this.kind,v=>{this.kind=v;this.variant=catalogGardenItem(v)!.variants[0].id;this.free=false;this.parent='';this.proposal=null;this.render();}));
    const catalog=catalogGardenItem(this.kind)!;
    panel.append(select('variant',LIFE_T.copy145,catalog.variants,this.variant,v=>{this.variant=v;this.proposal=null;this.render();}));
    const anchor=gardenAnchorKind(this.kind),anchorSelected=!!anchor&&active.some(p=>p.id===this.parent&&gardenAnchorSupports(this.kind,p));
    if(catalog.small&&!anchor)panel.append(choice('free',LIFE_T.copy146,this.free,()=>{this.free=!this.free;this.proposal=null;this.render();}));
    if(catalog.surface==='table'){
      const parents=[{id:'',label:LIFE_T.copy147},...active.filter(p=>p.kind==='table').map(p=>({id:p.id,label:LIFE_T.copy148+p.id.slice(-5)}))];
      panel.append(select('parent',LIFE_T.copy149,parents,this.parent,v=>{this.parent=v;this.proposal=null;this.render();}));
    }
    if(anchor){
      const parents=[{id:'',label:LIFE_T.anchorChoose},...active.filter(p=>gardenAnchorSupports(this.kind,p)).map(p=>({id:p.id,label:(catalogGardenItem(p.kind)?.label??p.kind)+' · '+p.id.slice(-5)}))];
      panel.append(select('parent',LIFE_T.anchorLabel,parents,this.parent,v=>{this.parent=v;this.proposal=null;this.render();}),el('p','mgl-paper-note',LIFE_T.anchorRequired));
    }
    const editMounted=!!gardenAnchorKind((this.proposal??this.currentItem())?.kind??this.kind);
    const needsAnchor=!!anchor&&!anchorSelected;
    panel.append(group(btn('add',LIFE_T.copy150,()=>this.addItem(),disabled||needsAnchor),btn('rotate',LIFE_T.copy151,()=>this.rotate(),disabled||editMounted),btn('proposal',LIFE_T.copy152,()=>{this.proposal=this.newItem();this.notice=LIFE_T.copy153;this.render();},disabled||needsAnchor)));
    if(!editMounted&&(this.free||this.currentItem()?.mode==='free'))panel.append(group(btn('nudge-left','← 5cm',()=>this.nudge(-5,0),disabled),btn('nudge-right','→ 5cm',()=>this.nudge(5,0),disabled),btn('nudge-up','↑ 5cm',()=>this.nudge(0,-5),disabled),btn('nudge-down','↓ 5cm',()=>this.nudge(0,5),disabled)));
    if(active.length)panel.append(select('selected',LIFE_T.copy154,[{id:'',label:LIFE_T.copy155},...active.map(p=>({id:p.id,label:(catalogGardenItem(p.kind)?.label??p.kind)+' · '+p.id.slice(-5)}))],active.some(p=>p.id===this.selected)?this.selected:'',v=>{this.selected=v;this.proposal=null;this.render();}));
    const selected=this.currentItem();if(selected&&!selected.stored){
      const selectedCatalog=catalogGardenItem(selected.kind)!;
      panel.append(select('selected-color',LIFE_T.copy156,selectedCatalog.variants,selected.variant,v=>{this.applyGardenDraft(items.map(p=>p.id===selected.id?{...p,variant:v}:p));this.render();}));
      const mounted=!!gardenAnchorKind(selected.kind);
      if(mounted)panel.append(el('p','mgl-paper-note',LIFE_T.anchorMovesWithParent));
      panel.append(group(btn('move',LIFE_T.copy157,()=>this.moveItem(),disabled||mounted),btn('store',LIFE_T.copy158,()=>this.storeItem(),disabled)));
    }
    if(stored.length){
      panel.append(el('h4','',LIFE_T.copy159+stored.length+')'),select('stored',LIFE_T.copy160,[{id:'',label:LIFE_T.copy155},...stored.map(p=>({id:p.id,label:catalogGardenItem(p.kind)?.label??p.kind}))],stored.some(p=>p.id===this.selected)?this.selected:'',v=>{this.selected=v;this.render();}),btn('restore',LIFE_T.copy161,()=>this.moveItem(),disabled||!selected?.stored));
    }
    if(!active.length)panel.append(btn('starter-beds',LIFE_T.copy162,()=>{
      const beds=G.flowerbeds.map((f,i):SavedGardenItem=>({id:'garden-'+operationId(),kind:'flowerbed',mode:'grid',variant:i===0?'pink':'white',revision:1,c:f.c,r:f.r,w:4,d:2,rotation:0,insetCm:3}));
      this.applyGardenDraft([...items,...beds]);this.render();
    },disabled));
    const controls=group(btn('undo',LIFE_T.copy163,()=>{this.history?.undo();this.selectionReset();this.render();},!this.history?.canUndo),btn('redo',LIFE_T.copy164,()=>{this.history?.redo();this.selectionReset();this.render();},!this.history?.canRedo),btn('cancel-garden',LIFE_T.copy165,()=>this.resetGardenDraft(),!this.gardenDirty()),btn('save-garden',LIFE_T.copy166,()=>void this.saveGarden(),disabled||!this.gardenDirty()));
    columns.append(chart,panel);this.body.append(columns,controls,el('p','mgl-muted',LIFE_T.copy167+active.length+LIFE_T.copy168+stored.length+LIFE_T.copy169));
  }
  private renderCafe(){
    const m=this.memory!,gift=m.gifts.find(g=>g.slot==='cafe'),vases=m.pots.filter(p=>p.design.form==='vase');
    const selected=vases.find(p=>p.id===this.cafePot);
    this.body.append(el('p','mgl-paper-note',LIFE_T.copy170),group(
      choice('cafe-empty',LIFE_T.copy171,this.cafePreview==='empty',()=>{this.cafePreview='empty';this.render();}),
      choice('cafe-current',LIFE_T.copy172,this.cafePreview==='current',()=>{this.cafePreview='current';this.render();}),
      choice('cafe-mine',LIFE_T.copy173,this.cafePreview==='mine',()=>{this.cafePreview='mine';this.render();})));
    const design=this.cafePreview==='mine'?selected?.design:this.cafePreview==='current'&&gift?.snapshot&&'design' in gift.snapshot&&'form' in gift.snapshot.design?gift.snapshot.design:undefined;
    const figure=el('div','mgl-cafe-art seat-'+this.cafeSeat);figure.setAttribute('role','img');figure.setAttribute('aria-label',LIFE_T.copy174+(this.cafeSeat+1)+LIFE_T.copy175);
    figure.append(el('div','mgl-parasol'),el('div','mgl-table'),el('div','mgl-cup a'),el('div','mgl-cup b'));
    if(this.cafePreview==='mine'||design){const vase=el('div','mgl-vase');vase.style.background=({earth:'#a9694c',honey:'#c58c40',teal:'#43847a',milk:'#eee2c5'} as Record<string,string>)[design?.glaze??'honey']??'#c58c40';figure.append(vase);}
    if(this.cafePreview==='current'&&gift&&(gift.state==='seen'||gift.state==='replied'))figure.append(el('span','mgl-cafe-flowers','✿❀✿'));
    this.body.append(figure,group(btn('seat-one',LIFE_T.copy176,()=>{this.cafeSeat=0;this.render();}),btn('seat-two',LIFE_T.copy177,()=>{this.cafeSeat=1;this.render();})));
    this.body.append(select('cafe-pot',LIFE_T.copy178,[{id:'',label:LIFE_T.copy179},...vases.map((p,i)=>({id:p.id,label:LIFE_T.copy180+(i+1)+' · '+p.design.glaze}))],this.cafePot,v=>{this.cafePot=v;this.cafePreview='mine';this.render();}));
    if(gift)this.body.append(el('p','mgl-muted',gift.state==='sent'?LIFE_T.copy181:gift.state==='away'?LIFE_T.copy182:LIFE_T.copy183));
    if(gift?.state==='replied')this.body.append(btn('cafe-inspect',LIFE_T.copy184,()=>void this.commit({id:operationId(),action:'inspect',slot:'cafe',giftId:gift.giftId,revision:gift.revision}),!this.writable));
    if(!gift||gift.state==='seen'){
      this.body.append(el('p','mgl-muted',LIFE_T.copy185));
      this.body.append(btn('cafe-send',LIFE_T.copy186,()=>{if(selected)void this.commit({id:operationId(),action:'send',slot:'cafe',sourceId:selected.id,sourceRevision:selected.revision},()=>{this.cafePreview='current';});},!selected||!this.writable));
    }
  }
  private renderSecret(){
    const done=this.memory!.patternsUnlocked.includes(SECRET_PATTERN);
    if(done){this.body.append(el('div','mgl-leaves','❧  ❧  ❧'),el('h3','',LIFE_T.copy187),el('p','',LIFE_T.copy188));return;}
    const n=this.secretAnswers.length;
    this.body.append(el('p','mgl-paper-note',LIFE_T.copy189),el('div','mgl-leaves',Array.from({length:3},(_,i)=>i<n?'❧':'◇').join('  ')));
    if(n===3){this.body.append(el('h3','',LIFE_T.copy190),btn('secret-save',LIFE_T.copy191,()=>void this.commit({id:operationId(),action:'completeSecret',answers:[...SECRET_ANSWERS]}),!this.writable));return;}
    const clue=CLUES[n];this.body.append(el('h3','',(n+1)+LIFE_T.copy192),el('p','',clue.hint));
    for(const [id,label] of clue.choices)this.body.append(btn('leaf-'+id,label,()=>{if(id===SECRET_ANSWERS[n]){this.secretAnswers.push(id);this.secretHint=false;this.notice=LIFE_T.copy193;}else this.notice=LIFE_T.copy194;this.render();}));
    if(this.secretHint)this.body.append(el('p','mgl-paper-note',LIFE_T.copy195+clue.answer));
    this.body.append(group(btn('leaf-hint',LIFE_T.copy196,()=>{this.secretHint=true;this.render();}),btn('leaf-show',LIFE_T.copy197,()=>{this.secretAnswers=[...SECRET_ANSWERS];this.notice=LIFE_T.copy198;this.render();})));
  }
  private renderFestival(){
    const m=this.memory!,f=FESTIVALS[this.season];
    this.body.append(el('p','mgl-muted',LIFE_T.copy199),group(...SEASONS.map(s=>choice('season-'+s,FESTIVALS[s].label,this.season===s,()=>{this.season=s;this.options.greetingAudio?.cancelMungapClip?.();this.festivalActive=false;this.festivalPicks=[];this.festivalNight=false;this.render();}))));
    const art=el('div','mgl-season season-'+this.season+(this.festivalNight?' night':''));
    art.setAttribute('aria-label',f.title+LIFE_T.copy200);art.setAttribute('role','img');
    art.append(el('div','mgl-season-hill'),el('div','mgl-season-path'),el('div','mgl-season-tree','✿'),el('div','mgl-season-lights',this.festivalNight?'✧　✧　✧':'❀　❀　❀'),el('strong','',f.title));
    this.body.append(art,group(btn('apply-season',LIFE_T.copy201,()=>void this.commit({id:operationId(),action:'setSeason',season:this.season}),!this.writable||m.season===this.season),btn('cancel-season',LIFE_T.copy202,()=>{this.season=m.season;this.options.greetingAudio?.cancelMungapClip?.();this.festivalActive=false;this.festivalPicks=[];this.festivalNight=false;this.render();}),btn('festival-night',this.festivalNight?LIFE_T.copy203:LIFE_T.copy204,()=>{this.festivalNight=!this.festivalNight;this.render();})));
    this.body.append(el('p','mgl-muted',LIFE_T.copy205+FESTIVALS[m.season].label+(m.festivalSeen.includes(this.season)?LIFE_T.copy206+f.prize:'')));
    if(!this.festivalActive){this.body.append(btn('festival-open',LIFE_T.copy207,()=>{this.festivalActive=true;this.festivalPicks=[];this.render();}));return;}
    this.body.append(el('h3','',f.title),el('p','',f.intro+LIFE_T.copy208));
    if(this.options.greetingAudio?.playMungapClip)this.body.append(el('p','mgl-muted',LIFE_T.festivalSoundCaption),group(
      btn('festival-play',LIFE_T.festivalSoundPlay,()=>void this.playClip('festival')),
      btn('festival-stop',LIFE_T.soundStop,()=>this.stopClip())));
    this.body.append(group(...f.choices.map(v=>choice('festival-'+v,(this.festivalPicks.includes(v)?this.festivalPicks.indexOf(v)+1+'. ':'')+v,this.festivalPicks.includes(v),()=>{
      if(this.festivalPicks.includes(v))this.festivalPicks=this.festivalPicks.filter(x=>x!==v);
      else if(this.festivalPicks.length<3)this.festivalPicks.push(v);
      this.render();
    }))));
    this.body.append(group(btn('festival-complete',m.festivalSeen.includes(this.season)?LIFE_T.copy209:LIFE_T.copy210,()=>void this.commit({id:operationId(),action:'completeFestival',season:this.season},()=>{this.options.greetingAudio?.cancelMungapClip?.();this.festivalActive=false;this.notice=LIFE_T.copy211;}),!this.writable||this.festivalPicks.length!==3),btn('festival-close',LIFE_T.copy212,()=>{this.options.greetingAudio?.cancelMungapClip?.();this.festivalActive=false;this.festivalPicks=[];this.festivalNight=false;this.render();})));
  }
  private renderVillage(){
    const m=this.memory!,stage=villageStage(m);
    this.body.append(el('h3','','MG-'+stage+' · '+STAGES[stage]),el('p','mgl-paper-note',LIFE_T.copy213+m.discoveredSlots.length+LIFE_T.copy214));
    const list=el('div','mgl-gift-list');
    for(const [key,label] of Object.entries(GIFT_NAMES)){
      const slot=key as keyof typeof GIFT_NAMES,g=m.gifts.find(x=>x.slot===slot),row=el('section','mgl-card');
      row.append(el('h4','',label),el('p','mgl-muted',!g?LIFE_T.copy215:g.state==='sent'?LIFE_T.copy216:g.state==='away'?LIFE_T.copy217:LIFE_T.copy218+(g.state==='seen'?LIFE_T.copy219:LIFE_T.copy220)));
      if(g?.state==='replied')row.append(btn('seen-'+slot,LIFE_T.copy184,()=>void this.commit({id:operationId(),action:'inspect',slot,giftId:g.giftId,revision:g.revision}),!this.writable));
      if(m.discoveredSlots.includes(slot))row.append(btn('hide-'+slot,m.hiddenSlots.includes(slot)?LIFE_T.copy221:LIFE_T.copy222,()=>void this.commit({id:operationId(),action:'hideSlot',slot,hidden:!m.hiddenSlots.includes(slot)}),!this.writable));
      list.append(row);
    }
    this.body.append(list,group(btn('decor',m.decorLevel==='full'?LIFE_T.copy223:LIFE_T.copy224,()=>void this.commit({id:operationId(),action:'setDecor',level:m.decorLevel==='full'?'reduced':'full'}),!this.writable)));
  }
  private async refreshTravel(){
    if(!this.options.travel||!this.live)return;
    const token=this.token;
    try{
      const data=await this.options.travel();if(!this.live||token!==this.token||this.mode!=='memory')return;
      const offer=greetingOffer(data.ijak),old=this.greeting;
      if(this.playing&&(!offer||!old||offer.revision!==old.revision||offer.generation!==old.generation||!same(offer.draft,old.draft)))this.cancelGreeting();
      this.greeting=offer;this.travel=data;
      if(this.soyaRef){const ref=resolveDisplay(decodeSoya(data.soya,this.memory!.generation).memory,this.soyaRef);if(!ref||ref.sample.subject!=='wildflower'||ref.sample.evidence!=='direct')this.soyaRef=null;}
      const key=JSON.stringify([offer,this.soyaRef,data.photos.map(p=>[p.id,p.displayTag]),data.soya]);
      if(key!==this.travelKey){this.travelKey=key;this.render();}
      if(!this.sourceTimer)this.sourceTimer=window.setInterval(()=>void this.refreshTravel(),3000);
    }catch{if(this.live&&token===this.token){this.cancelGreeting();this.travel=null;this.greeting=null;this.releasePhoto();this.notice=LIFE_T.copy225;this.render();}}
  }
  private async playGreetingNow(){
    if(!this.greeting||!this.options.travel||!this.options.greetingAudio)return;
    const token=this.token,offer=this.greeting;
    try{const saved=await this.options.travel();if(!this.live||token!==this.token||this.mode!=='memory')return;
      const result=playGreetingOffer(offer,saved.ijak,this.options.greetingAudio);
      this.playing=result==='played';this.notice=result==='played'?LIFE_T.copy226:result==='silent'?LIFE_T.copy227:LIFE_T.copy228;this.render();
    }catch{this.cancelGreeting();this.notice=LIFE_T.copy229;this.render();}
  }
  private async applyPhoto(){
    if(!this.options.travel||!this.selectedPhoto||!this.travel)return;
    const chosen=this.travel.photos.find(p=>p.id===this.selectedPhoto&&p.slot==='free'),pin=chosen&&photoPin(chosen);
    if(!pin)return;
    const token=this.token;
    try{
      const data=await this.options.travel();if(!this.live||token!==this.token)return;
      if(!resolvePinnedPhoto(data.photos.filter(p=>p.slot==='free'),pin)){this.notice=LIFE_T.copy230;await this.refreshTravel();return;}
      const photo:GardenPhotoRef={kind:'garden-photo',id:pin.id,tag:pin.tag};await this.commit({id:operationId(),action:'setGardenPhoto',photo});void this.refreshTravel();
    }catch{this.notice=LIFE_T.copy231;this.render();}
  }
  private renderMemory(){
    const m=this.memory!;
    this.body.append(el('p','mgl-paper-note',LIFE_T.copy232));
    const greeting=el('section','mgl-card');greeting.append(el('h3','',LIFE_T.copy233));
    if(this.greeting&&this.greeting.generation===m.generation){
      greeting.append(el('p','',this.greeting.caption));
      if(this.options.greetingAudio)greeting.append(group(btn('greeting-play',LIFE_T.copy234,()=>void this.playGreetingNow()),btn('greeting-stop',LIFE_T.copy235,()=>{this.cancelGreeting();this.notice=LIFE_T.copy236;this.render();})));
      else greeting.append(el('p','mgl-muted',LIFE_T.copy237));
    } else greeting.append(el('p','mgl-muted',LIFE_T.copy238));
    const photo=el('section','mgl-card');photo.append(el('h3','',LIFE_T.copy239));
    const ref=m.references.find(isGardenPhotoRef),photos=this.travel?.photos??[];
    const pinned=ref&&resolvePinnedPhoto(photos.filter(p=>p.slot==='free'),{kind:'pinned',id:ref.id,tag:ref.tag});
    if(pinned){try{const key=pinned.id+':'+pinned.displayTag;if(this.photoURLKey!==key||!this.photoURL){this.releasePhoto();this.photoURL=URL.createObjectURL(pinned.blob);this.photoURLKey=key;}const img=el('img','mgl-photo');img.src=this.photoURL;img.alt=LIFE_T.copy240;photo.append(img);}catch{photo.append(el('p','mgl-muted',LIFE_T.copy241));}}
    else {this.releasePhoto();photo.append(el('div','mgl-empty-frame',LIFE_T.copy242));}
    const available=photos.filter(p=>p.slot==='free'&&!!photoPin(p));
    photo.append(select('photo-choice',LIFE_T.copy243,[{id:'',label:LIFE_T.copy155},...available.map((p,i)=>({id:p.id,label:LIFE_T.copy244+(i+1)}))],this.selectedPhoto,v=>{this.selectedPhoto=v;this.render();}));
    photo.append(group(btn('photo-pin',LIFE_T.copy245,()=>void this.applyPhoto(),!this.writable||!this.selectedPhoto),btn('photo-clear',LIFE_T.copy246,()=>void this.commit({id:operationId(),action:'setGardenPhoto',photo:null}),!ref||!this.writable)));
    const sound=el('section','mgl-card');sound.append(el('h3','',LIFE_T.copy247),el('p','mgl-muted',LIFE_T.copy248));
    if(this.options.greetingAudio?.playMungapClip)sound.append(el('p','mgl-muted',LIFE_T.windSoundCaption),group(
      btn('wind-play',LIFE_T.windSoundPlay,()=>void this.playClip('wind')),
      btn('wind-stop',LIFE_T.soundStop,()=>this.stopClip())));
    const cabin=el('section','mgl-card');cabin.append(el('h3','',LIFE_T.copy249),el('p','mgl-muted',LIFE_T.copy250));
    if(this.options.onCabin)cabin.append(btn('open-cabin',LIFE_T.copy251,()=>{this.close();this.options.onCabin?.();}));
    const soya=el('section','mgl-card');soya.append(el('h3','',LIFE_T.copy252));
    if(this.travel){
      const owner=decodeSoya(this.travel.soya,m.generation).memory;
      const choices=owner.pages.flatMap(p=>p.samples.filter(s=>s.subject==='wildflower'&&s.evidence==='direct').flatMap(s=>{const ref=displayReference(owner,{pageId:p.pageId,sampleId:s.sampleId});return ref?[{id:p.pageId+':'+s.sampleId,label:LIFE_T.copy253+p.pageId+' / '+s.sampleId,ref}]:[];}));
      soya.append(select('soya-reference',LIFE_T.copy254,[{id:'',label:LIFE_T.copy255},...choices],this.soyaRef?this.soyaRef.pageId+':'+this.soyaRef.sampleId:'',v=>{this.soyaRef=choices.find(x=>x.id===v)?.ref??null;this.render();}));
      const sample=this.soyaRef&&resolveDisplay(owner,this.soyaRef);
      if(sample)soya.append(renderSoyaDrawing(sample.sample),el('p','mgl-paper-note',LIFE_T.copy256+FESTIVALS[sample.sample.season].label+' · '+sample.sample.action));
    }
    soya.append(el('p','mgl-muted',LIFE_T.copy257),el('div','mgl-swatches',LIFE_T.copy258));
    this.body.append(greeting,photo,sound,cabin,soya,btn('travel-refresh',LIFE_T.copy259,()=>void this.refreshTravel(),!this.options.travel));
  }
}
