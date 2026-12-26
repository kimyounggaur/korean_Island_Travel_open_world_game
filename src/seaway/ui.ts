import { SEAWAY_T as T } from '../ui/texts';
import type { CourseId } from './courses';
import './seaway.css';

export type SeawayCard = {
  id:CourseId;
  today:string;
  now?:boolean;
  going?:boolean;
  done?:boolean;
  next?:string|null;
  completed?:boolean;
  href?:string;
  /** The ink card becomes a normal course only in the verified destination sea. */
  inkPlayable?:boolean;
  mapAvailable?:boolean;
  finishReady?:boolean;
};
export type SeawayPhoto = {id:string;src:string;name:string;clock:string;water:string};
export type SeawayEnd = {id:SeawayCard['id'];visited:string[];photos:SeawayPhoto[];temporary?:boolean};
export type SeawayStrip = {title:string;next:string|null;compactNext?:string;completed:boolean};
export interface SeawayUiOptions {
  openSheet:(id:'seawayPick'|'seawayEnd')=>void;
  closeSheets:()=>void;
  getCards:()=>SeawayCard[];
  onSelect:(id:SeawayCard['id'])=>void;
  onQuit:()=>void;
  onMap:()=>void;
  onFinish:()=>void;
  onEndOpened?:()=>void;
  onKeep:(ids:string[])=>Promise<{saved:string[];full:boolean}>;
  getEnd:()=>SeawayEnd|null;
  onNotice:(text:string)=>void;
  isStarted:()=>boolean;
}
const q=(id:string):HTMLElement=>document.getElementById(id)!;
function node<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string,cls?:string):HTMLElementTagNameMap[K] {
  const el=document.createElement(tag);
  if(text !== undefined) el.textContent=text;
  if(cls) el.className=cls;
  return el;
}
function button(text:string,action:()=>void,cls='btn'):HTMLButtonElement {
  const b=node('button',text,cls);
  b.type='button';
  b.addEventListener('click',action);
  return b;
}

/** The existing sheet stack owns pause, Escape and focus restoration. No new HUD button is introduced. */
export class SeawayUi {
  private active=false;
  private enabled=false;
  private inkHref:string|undefined;
  private strip:SeawayStrip|null=null;
  private changedTo:SeawayCard['id']|null=null;
  private photoKey='';
  private endNotice='';
  private readonly selected=new Set<string>();
  private readonly saved=new Set<string>();
  private saving=false;
  private runVersion=0;

  constructor(private opts:SeawayUiOptions) {
    q('stSeaway').addEventListener('click',()=>this.openPick());
    q('seawayStrip').addEventListener('click',()=>{
      if(this.strip?.completed && this.opts.getEnd()) this.openEnd();
      else this.openPick();
    });
    q('seawayIntro').textContent=T.intro;
    q('seawayNote').textContent=T.note;
    for(const sheet of [q('seawayPick'),q('seawayEnd')]) {
      sheet.addEventListener('keydown',ev=>{
        if(ev.key!=='Tab')return;
        const els=[...sheet.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex="0"]')].filter(el=>el.tabIndex>=0&&el.getClientRects().length&&!el.closest('[hidden],[inert]'));
        if(!els.length)return;
        if(ev.shiftKey&&document.activeElement===els[0]){ev.preventDefault();els.at(-1)?.focus();}
        else if(!ev.shiftKey&&document.activeElement===els.at(-1)){ev.preventDefault();els[0]?.focus();}
      });
    }
  }

  /** Relocate (not clone or retype) the links only when this feature is enabled in the start screen. */
  enable():void {
    if(this.enabled)return;
    this.enabled=true;
    q('stSeaway').hidden=false;
    q('start').classList.add('seaway-pick-enabled');
    const dest=q('seawayLinks');
    const nav=q('start').querySelector<HTMLElement>('.dj-journey-links');
    if(nav) {
      for(const a of [...nav.querySelectorAll<HTMLAnchorElement>('a')]) {
        if(a.getAttribute('href')?.includes('entry=meok'))this.inkHref=a.getAttribute('href') ?? undefined;
        dest.append(a);
      }
      nav.remove();
    }
    const mungap=q('stMungap');
    if(!mungap.hidden)dest.append(mungap);
  }

  openPick():void {
    if(!this.enabled || this.saving)return;
    this.changedTo=null;
    this.refreshPick();
    this.opts.openSheet('seawayPick');
  }

  refreshPick():void {
    const cards=this.opts.getCards();
    q('seawayLinks').hidden=this.opts.isStarted();
    const body=q('seawayCards');
    body.replaceChildren();
    for(const card of cards){
      const copy=T[card.id];
      const active=!!(card.going||card.completed);
      const foreign=card.id==='ink'&&!card.inkPlayable;
      const href=card.href ?? this.inkHref;
      if(foreign&&!href)continue;
      const item=node('article',undefined,'seaway-course');
      item.dataset.course=card.id;
      if(active)item.classList.add('active');
      const heading=node('span',undefined,'seaway-card-head');
      const title=node('span',copy.title,'seaway-card-name');
      heading.append(title);
      const badge=card.completed?T.chipDone:card.going?T.chipGoing:card.now?T.chipNow:card.done?T.chipDone:undefined;
      if(badge)heading.append(node('span',badge,'seaway-chip'));
      const host=node('span',foreign?T.otherSea:card.id==='ink'?T.inkHost:T.host(copy.host),'seaway-card-host');
      const meta=node('span',copy.meta,'seaway-card-meta');
      const rule=node('span',`${T.rule} · ${copy.rule}`,'seaway-card-rule');
      const foreignBlocked=foreign&&this.opts.isStarted();
      const today=node('span',foreignBlocked?T.otherSeaInGame:foreign?card.today:`${T.today} · ${card.today}`,'seaway-card-today');
      if(active){
        item.append(heading,host,meta,rule,today);
        const progress=node('p',card.completed?(this.opts.getEnd()?T.ended:T.allReached):card.next?T.next(card.next):T.allReached,'seaway-card-next');
        item.append(progress);
        const actions=node('div',undefined,'seaway-actions');
        if(card.completed&&this.opts.getEnd()) actions.append(button(T.ended,()=>this.openEnd()));
        else if(card.next&&!card.completed&&card.mapAvailable!==false) actions.append(button(T.showOnChart,()=>this.opts.onMap()));
        actions.append(button(T.quit,()=>{
          this.resetRun();
          this.opts.closeSheets();
          this.opts.onQuit();
        }));
        item.append(actions);
      }else if(foreign){
        // Preserve ordinary sea links; an enabled M-6 card can supply a one-use course handoff. In play it cannot switch seas.
        if(foreignBlocked){
          item.classList.add('unavailable');
          item.append(heading,host,meta,rule,today);
        }else {
          const link=node('a',undefined,'seaway-card-select');
          link.setAttribute('href',href!);
          link.setAttribute('aria-label',copy.title);
          link.append(heading,host,meta,rule,today);
          item.append(link);
        }
      }else{
        const id=card.id;
        const select=button('',()=>this.choose(id,cards.some(c=>c.going||c.completed)),'seaway-card-select');
        select.setAttribute('aria-label',copy.title);
        select.append(heading,host,meta,rule,today);
        item.append(select);
      }
      body.append(item);
    }
    this.renderSwitch();
  }

  private choose(id:SeawayCard['id'],switching:boolean):void {
    if(switching){this.changedTo=id;this.renderSwitch();q('seawaySwitch').scrollIntoView({block:'nearest'});q('seawaySwitch').querySelector('button')?.focus();}
    else this.select(id);
  }

  private select(id:SeawayCard['id']):void {
    this.changedTo=null;
    this.resetRun();
    this.opts.closeSheets();
    this.opts.onSelect(id);
  }

  private renderSwitch():void {
    const confirm=q('seawaySwitch');
    confirm.hidden = !this.changedTo;
    confirm.replaceChildren();
    if(!this.changedTo)return;
    const target=this.changedTo;
    confirm.append(node('p',T.switchAsk(T[target].title)));
    const row=node('div',undefined,'seaway-actions');
    row.append(button(T.switchYes,()=>this.select(target)),button(T.switchNo,()=>{
      this.changedTo=null;
      this.renderSwitch();
      const card=q('seawayCards').querySelector<HTMLElement>(`[data-course="${target}"] .seaway-card-select`);
      card?.focus();
    }));
    confirm.append(row);
  }

  /** Hide or render the current next stop without changing the tide card layout in phone landscape. */
  updateStrip(active:SeawayStrip|null,show:boolean):void {
    this.strip=active;
    this.active=!!(this.enabled&&active&&show);
    const strip=q('seawayStrip'),land=q('seawayLandscape');
    strip.hidden=land.hidden=!this.active;
    if(!this.active||!active)return;
    const nextText=active.completed?(this.opts.getEnd()?T.ended:T.allReached):active.next?T.next(active.next):'';
    if(q('seawayStripTitle').textContent!==active.title)q('seawayStripTitle').textContent=active.title;
    if(q('seawayStripNext').textContent!==nextText)q('seawayStripNext').textContent=nextText;
    const compactText=active.completed?nextText:active.compactNext?T.next(active.compactNext):nextText;
    if(land.textContent!==compactText)land.textContent=compactText;
    land.title=nextText;
    strip.setAttribute('aria-label',active.completed?T.endedLabel(active.title):T.barLabel(active.title,active.next??''));
  }

  /** Clear the per-run photo selection on reset/switch/quit, not the game's persisted photos. */
  resetRun():void {
    this.runVersion++;
    this.photoKey='';
    this.endNotice='';
    this.selected.clear();
    this.saved.clear();
    this.saving=false;
  }

  openEnd():void {
    const end=this.opts.getEnd();
    if(!this.enabled||!end||this.saving)return;
    this.prepareEnd(end);
    this.renderEnd(end);
    this.opts.openSheet('seawayEnd');
    if(q('seawayEnd').classList.contains('open'))this.opts.onEndOpened?.();
  }

  private prepareEnd(end:SeawayEnd):void {
    const key=JSON.stringify([end.id,end.photos.map(p=>p.id)]);
    if(key===this.photoKey)return;
    this.photoKey=key;
    const available=new Set(end.photos.map(p=>p.id));
    for(const id of this.selected)if(!available.has(id))this.selected.delete(id);
  }

  private renderEnd(end:SeawayEnd):void {
    q('seawayEndHead').textContent=T.endTitle(T[end.id].title);
    const body=q('seawayEndBody');
    body.replaceChildren();
    body.append(node('p',end.photos.length?T.endPhotos:T.endNoPhotos));
    if(end.temporary)body.append(node('p',T.temporary,'seaway-end-notice'));
    const photos=node('div',undefined,'seaway-end-photos');
    const actions=node('div',undefined,'seaway-actions');
    const keep=button(T.keep(this.selected.size),()=>void this.keep(end));
    keep.disabled=this.saving||this.selected.size===0;
    const finish=button(T.finish,()=>{
      this.resetRun();
      this.opts.closeSheets();
      this.opts.onFinish();
    });
    finish.disabled=this.saving;
    const others=button(T.others,()=>this.openPick(),'seaway-others');
    others.disabled=this.saving;
    for(const p of end.photos.slice(0,3)){
      const picked=this.selected.has(p.id);
      const kept=this.saved.has(p.id);
      const tile=button('',()=>{
        if(this.selected.has(p.id))this.selected.delete(p.id);
        else this.selected.add(p.id);
        this.renderEnd(end);
        // Rendering replaced the old grid; recover focus in the new grid.
        [...body.querySelectorAll<HTMLElement>('[data-photo]')].find(el=>el.dataset.photo===p.id)?.focus();
      },'seaway-photo');
      tile.disabled=this.saving||kept;
      tile.dataset.photo=p.id;
      tile.setAttribute('aria-pressed',String(picked));
      tile.setAttribute('aria-label',kept?T.photoKept(p.name):T.photoPick(p.name,picked));
      const img=node('img');img.src=p.src;img.alt=T.photoAlt(p.name);
      tile.append(img,node('strong',p.name),node('span',`${p.clock} · ${p.water}`));
      photos.append(tile);
    }
    if(end.photos.length)body.append(photos);
    body.append(node('h3',T.visited),node('p',end.visited.join(' → ')),node('p',end.id==='bar'?T.barHost:end.id==='compass'?T.compassHost:end.id==='fog'?T.hostFog:T.hostInk));
    // Ink, pottery and cabin records already belong to the existing journal.
    // Never offer imaginary route photos for the M-6 activity summary.
    if((end.id!=='ink'&&end.id!=='fog')||end.photos.length)actions.append(keep);
    actions.append(finish);
    body.append(actions);
    const notice=node('p',this.endNotice,'seaway-end-notice');
    notice.setAttribute('role','status');
    if(this.endNotice)body.append(notice);
    const foot=node('div',undefined,'seaway-end-foot');
    foot.append(node('p',T.noScore),others);
    body.append(foot);
  }

  private async keep(end:SeawayEnd):Promise<void> {
    if(this.saving)return;
    const ids=end.photos.map(p=>p.id).filter(id=>this.selected.has(id)&&!this.saved.has(id));
    if(!ids.length)return;
    const version=this.runVersion;
    this.saving=true;
    this.endNotice='';
    this.renderEnd(end);
    try {
      const result=await this.opts.onKeep(ids);
      if(version!==this.runVersion)return;
      for(const id of result.saved){this.saved.add(id);this.selected.delete(id);}
      const notes=[];
      if(result.saved.length)notes.push(T.kept(result.saved.length));
      if(result.full)notes.push(T.albumFull);
      if(!notes.length)notes.push(T.keepError);
      this.endNotice=notes.join(' ');
      this.opts.onNotice(this.endNotice);
    } catch {if(version===this.runVersion){this.endNotice=T.keepError;this.opts.onNotice(T.keepError);}}
    finally {
      if(version===this.runVersion){
        this.saving=false;
        const current=this.opts.getEnd();
        if(current)this.renderEnd(current);
      }
    }
  }
}
