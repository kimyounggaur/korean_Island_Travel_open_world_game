import { DJ_ARCH_T } from '../ui/texts';
import type { BeginActivity } from '../seaway/activity';
import './cabin.css';
import type { Journal } from '../journal/journal';
import type { GameAudio } from '../audio/audio';
import { activeFlag } from '../deokjeok/memory';
import { DEFAULT_FLAG, FLAG_SHAPES, FLAG_BASES, FLAG_MOTIFS, flagName, recommendedInk, type FlagDesign } from '../deokjeok/flag';
import { BUILTIN_ITEMS, CABIN_SLOTS, CABIN_SLOT_LABELS } from '../deokjeok/wardrobe';
import { resolveCabinLink, journalCabinSource } from '../deokjeok/links';
import { growthStage } from '../mungap/growth';
import { POTTERY_FORM_NAMES,POTTERY_GLAZE_NAMES } from '../data/mungap-names';
import { potIllustration } from '../ui/mungap-panel';
import { cabinWalkControls } from '../ui/cabin-walk-controls';
import { mountCabinPreview } from '../render/deokjeok-preview';
import { createPlantedPotModel } from '../render/mungap-scene';
import { ARCHIPELAGO_CHANNEL, newArchipelagoOperationId, equal, type ArchipelagoRead, type ArchipelagoOperation, type SourceRef,type Island,type Motifs, type PotRef, type TravelPattern } from './memory';
import { flagRef, inkRef, shoreRef, potRef, replyRef, resolveSource, patternForTarget, patternForGift, patternForMotifs, motifsForTarget } from './references';
import { drawTravelFlag } from './flag-travel';
import { returnVisual, RETURN_DURATION_MS, RETURN_ISLANDS } from './music';
export interface ArchipelagoCabinOptions {
  journal:Journal;
  audio:GameAudio;
  canOpen:()=>boolean;
  canUseFlag?:()=>boolean;
  onChange:()=>void;
  beginCabinOpen?:BeginActivity;
  reducedMotion?:()=>boolean;
  /** Suppress the return-song UI and audio without changing drawer records. Defaults to enabled. */
  musicEnabled?:boolean;
}
const LABEL:Record<Island,string>={deokjeok:DJ_ARCH_T.cabin01,soya:DJ_ARCH_T.cabin02,meok:DJ_ARCH_T.cabin03,mungap:DJ_ARCH_T.cabin04};
const HANDLES:Record<Island,string>={deokjeok:DJ_ARCH_T.cabin05,soya:DJ_ARCH_T.cabin06,meok:DJ_ARCH_T.cabin07,mungap:DJ_ARCH_T.cabin08};
const SYMBOL:Record<Island,string>={deokjeok:'♧',soya:'∿',meok:'▲',mungap:'✿'};
const EMPTY:Record<Island,string>={deokjeok:DJ_ARCH_T.cabin09,soya:DJ_ARCH_T.cabin10,meok:DJ_ARCH_T.cabin11,mungap:DJ_ARCH_T.cabin12};
type Mode='room'|'drawer'|'flag'|'music';
type Choice={ref:SourceRef;label:string};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',content=''):HTMLElementTagNameMap[K]=>{const n=document.createElement(tag);if(cls)n.className=cls;if(content)n.textContent=content;return n;};
const svg=<K extends keyof SVGElementTagNameMap>(tag:K,attrs:Record<string,string|number>):SVGElementTagNameMap[K]=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
const time=(t:number)=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
const sameRef=(a:SourceRef|null|undefined,b:SourceRef|null|undefined)=>!!a&&!!b&&equal(a,b);
const keyOf=(read:ArchipelagoRead)=>[read.memory.generation,read.memory.epoch,read.memory.version,read.owners.deokjeok.version,read.owners.soya.epoch,read.owners.soya.version,read.owners.mungap.epoch,read.owners.mungap.version,read.writable,JSON.stringify(read.ownerWritable)].join(':');
export function returnMask(read:ArchipelagoRead):number {
  return RETURN_ISLANDS.reduce((mask,island,i)=>{const ref=read.memory.drawers[island].selection;return ref&&resolveSource(read,ref)?mask|(1<<i):mask;},0);
}
export function drawerChoices(read:ArchipelagoRead,island:Island):Choice[] {
  const m=read.memory,o=read.owners;
  let options:Choice[]=[];
  switch(island){
    case 'deokjeok':options=o.deokjeok.flags.map((flag,i)=>({ref:flagRef(o.deokjeok,flag),label:(i+1)+'. '+flagName(flag)}));break;
    case 'meok':options=m.inks.map((ink,i)=>({ref:inkRef(m,ink),label:(i+1)+'. '+(ink.direction==='join'?DJ_ARCH_T.cabin13:DJ_ARCH_T.cabin14)+' · '+time(ink.gameMinute)}));break;
    case 'soya':options=m.shores.map((shore,i)=>({ref:shoreRef(m,shore),label:(i+1)+DJ_ARCH_T.cabin15+time(shore.gameMinute)}));for(const page of o.soya.pages)for(const sample of page.samples)
      if(sample.evidence!=='trace')options.push({ref:{kind:'soya-page',generation:o.soya.generation,epoch:o.soya.epoch,pageId:page.pageId,sampleId:sample.sampleId,frameRev:page.frameRev},label:DJ_ARCH_T.cabin16+time(sample.clockMinute)});break;
    case 'mungap':options=o.mungap.pots.map((pot,i)=>({ref:potRef(o.mungap,pot),label:(i+1)+'. '+POTTERY_FORM_NAMES[pot.design.form]+' / '+POTTERY_GLAZE_NAMES[pot.design.glaze]}));options.push(...o.mungap.gifts.filter(g=>g.state==='seen').map(gift=>({ref:replyRef(o.mungap,gift),label:gift.slot==='fork'?DJ_ARCH_T.cabin17:gift.slot==='bench'?DJ_ARCH_T.cabin18:DJ_ARCH_T.cabin19})));break;
  }
  return options.filter(option=>!!resolveSource(read,option.ref));
}
function flagPicture(flag:FlagDesign,pattern?:TravelPattern|null):HTMLElement {
  const out=el('figure','arch-picture'),canvas=el('canvas');canvas.width=420;canvas.height=200;
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label',flagName(flag));
  const ctx=canvas.getContext('2d');if(ctx)drawTravelFlag(ctx,flag,pattern);
  out.append(canvas);return out;
}
function drawingPicture(points:readonly(number|null)[],kind:'ink'|'shore',baseline=0): SVGSVGElement{
  const view=svg('svg',{viewBox:'0 0 320 182',role:'img','aria-label':kind==='ink'?DJ_ARCH_T.cabin20:DJ_ARCH_T.cabin21,class:'arch-picture'});
  view.append(svg('rect',{width:320,height:182,rx:9,fill:kind==='ink'?'#f0e4c9':'#e1eddf'}));
  const map=(n:number,i:number)=>[12+i*296/(points.length-1),kind==='ink'?162-n/255*144:12+n/719*158] as const;
  let path='',has=false,previous:number|null=null,segment:[number,number][]=[];
  const flush=()=>{if(segment.length>1){path+=' M'+segment.map(([x,y])=>x.toFixed(2)+' '+y.toFixed(2)).join(' L');has=true;}segment=[];};
  points.forEach((n,i)=>{if(n===null||(previous!==null&&kind==='shore'&&Math.abs(n-previous)>72))flush();if(n!==null){const [x,y]=map(n,i);segment.push([x,y]);}previous=n;});flush();
  if(kind==='ink')view.append(svg('path',{d:'M12 '+(162-baseline/255*144)+'H308',stroke:'#7d8c7f','stroke-width':1.8}));
  if(has)view.append(svg('path',{d:path,fill:'none',stroke:kind==='ink'?'#2d3934':'#2d625a','stroke-width':3,'stroke-linejoin':'round','stroke-linecap':'round'}));
  return view;
}
export function piece(read:ArchipelagoRead,ref:SourceRef):HTMLElement|SVGSVGElement {
  const found=resolveSource(read,ref);
  if(!found)return el('p','',DJ_ARCH_T.cabin22);
  switch(found.kind){
    case 'flag':return flagPicture(found.flag,patternForTarget(read,flagRef(read.owners.deokjeok,found.flag)));
    case 'ink':return drawingPicture(found.ink.ridge,'ink',found.ink.baseline);
    case 'boat-shore':return drawingPicture(found.shore.waterlineY,'shore');
    case 'soya-page':return drawingPicture(found.sample.waterlineY,'shore');
    case 'pot': {
      const plant=read.owners.mungap.plants.find(p=>p.id===found.pot.plantId);
      const out=potIllustration(found.pot.design,plant?growthStage(plant.growthMs):0,!!plant?.watered,!!plant?.availableBudId,patternForTarget(read,potRef(read.owners.mungap,found.pot)));
      out.classList.add('arch-picture');return out;
    }
    case 'reply':{
      const box=el('div','arch-panel'),g=found.gift;
      box.append(el('p','',g.slot==='fork'?DJ_ARCH_T.cabin23:g.slot==='bench'?DJ_ARCH_T.cabin24:DJ_ARCH_T.cabin25));
      if('potId'in g.snapshot){const out=potIllustration(g.snapshot.design,6,true,false,patternForGift(read,g.giftId));out.classList.add('arch-picture');box.append(out,el('small','',DJ_ARCH_T.cabin26));}
      return box;
    }
  }
}
export class ArchipelagoCabin {
  private readonly dialog=el('dialog','arch-cabin');
  private readonly title=el('h2','',DJ_ARCH_T.cabin27);
  private readonly nav=el('nav');
  private readonly body=el('div','arch-body');
  private readonly footer=el('footer');
  private readonly notice=el('p','arch-notice');
  private readonly closeButton:HTMLButtonElement;
  private read?:ArchipelagoRead;
  private pattern:TravelPattern|null=null;
  private mode:Mode='room';
  private island:Island='meok';
  private model?:ReturnType<typeof mountCabinPreview>;
  private oldFocus:HTMLElement|null=null;
  private life=0;
  private destroyed=false;
  private busy=false;
  private refreshing=false;
  private refreshAgain=false;
  private unsub:()=>void;
  private channels:BroadcastChannel[]=[];
  private frame=0;
  private song?:{mask:number;start:number;audioStart:number|null;signature:string};
  private songStatus?:HTMLElement;
  private songProgress?:HTMLProgressElement;
  private songBars:HTMLElement[]=[];
  private songLastBar=-1;
  private songLastBeat=-1;
  private songRequest=0;
  private readonly onFocus=()=>{void this.refresh();};
  private readonly onHidden=()=>{if(document.hidden&&this.isOpen)this.close();else if(!document.hidden)void this.refresh();};
  constructor(private readonly opts:ArchipelagoCabinOptions){
    this.dialog.id='archipelago-cabin';this.title.id='archipelago-cabin-title';
    this.dialog.setAttribute('aria-labelledby',this.title.id);
    const header=el('header');
    this.closeButton=this.button(DJ_ARCH_T.cabin28,()=>this.close(),'close');
    header.append(this.title,this.closeButton);
    this.notice.setAttribute('role','status');this.notice.setAttribute('aria-live','polite');
    this.footer.append(this.notice);
    this.dialog.append(header,this.nav,this.body,this.footer);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});
    this.dialog.addEventListener('close',()=>{if(!this.dialog.open&&this.oldFocus)this.finishClose();});
    // The native dialog handles focus containment. Prevent game shortcuts from
    // receiving keyboard events, including IME Enter events and direction keys.
    this.dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();this.close();}});
    this.dialog.addEventListener('keyup',e=>e.stopPropagation());
    document.body.append(this.dialog);
    this.unsub=opts.journal.onChange(()=>void this.refresh());
    window.addEventListener('focus',this.onFocus);document.addEventListener('visibilitychange',this.onHidden);
    if(typeof BroadcastChannel!=='undefined')for(const key of [ARCHIPELAGO_CHANNEL,'iiv-journal:ijak','iiv-journal:mungap','iiv-journal:soya']){
      try{const c=new BroadcastChannel(key);c.onmessage=()=>void this.refresh();this.channels.push(c);}catch{/* focus refresh remains */}
    }
    void this.refresh();
  }
  get isOpen(){return this.dialog.open;}
  get boatFlagPattern():TravelPattern|null{return this.pattern;}
  private applyRead(read:ArchipelagoRead){
    const previous=this.read;
    if(previous&&(read.memory.generation<previous.memory.generation||
      read.memory.generation===previous.memory.generation&&(read.memory.epoch<previous.memory.epoch||
       read.memory.epoch===previous.memory.epoch&&read.memory.version<previous.memory.version)))return;
    if(previous&&read.memory.generation===previous.memory.generation&&read.memory.epoch===previous.memory.epoch&&read.memory.version===previous.memory.version){
      const pd=previous.owners.deokjeok,rd=read.owners.deokjeok;
      const pm=previous.owners.mungap,rm=read.owners.mungap;
      const ps=previous.owners.soya,rs=read.owners.soya;
      if(rd.generation<pd.generation||rd.generation===pd.generation&&rd.version<pd.version)return;
      if(rm.generation<pm.generation||rm.generation===pm.generation&&(rm.epoch<pm.epoch||rm.epoch===pm.epoch&&rm.version<pm.version))return;
      if(rs.generation<ps.generation||rs.generation===ps.generation&&(rs.epoch<ps.epoch||rs.epoch===ps.epoch&&rs.version<ps.version))return;
    }
    const changed=!previous||keyOf(previous)!==keyOf(read);
    this.read=read;
    const flag=activeFlag(read.owners.deokjeok);
    this.pattern=flag?patternForTarget(read,flagRef(read.owners.deokjeok,flag)):null;
    if(this.song&&this.song.signature!==this.signature())this.stopSong(DJ_ARCH_T.cabin29);
    if(changed&&this.isOpen&&!this.busy&&!this.song){this.render();}
  }
  async refresh():Promise<void> {
    if(this.destroyed)return;
    if(this.refreshing){this.refreshAgain=true;return;}
    this.refreshing=true;
    try{const r=await this.opts.journal.loadArchipelago();if(!this.destroyed)this.applyRead(r);}
    catch{if(this.isOpen)this.message(DJ_ARCH_T.cabin30);}
    finally{this.refreshing=false;if(this.refreshAgain){this.refreshAgain=false;void this.refresh();}}
  }
  async open():Promise<boolean>{
    if(this.destroyed||this.isOpen||!this.opts.canOpen())return false;
    const opened=this.opts.beginCabinOpen?.();
    this.life++;this.oldFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.mode='room';this.message('');
    this.nav.replaceChildren();this.body.replaceChildren(el('p','',DJ_ARCH_T.cabin31));
    try{this.dialog.showModal();}catch{this.oldFocus=null;return false;}
    this.opts.onChange();opened?.();this.closeButton.focus();
    if(this.read)this.render();
    await this.refresh();return this.isOpen;
  }
  tick(blocked:boolean){if(this.isOpen&&(blocked||document.hidden))this.close();}
  close(){
    if(!this.isOpen)return;
    this.dialog.close();this.finishClose();
  }
  private finishClose(){
    this.life++;this.stopSong();this.disposeModel();this.nav.replaceChildren();this.body.replaceChildren();
    const last=this.oldFocus;this.oldFocus=null;this.opts.onChange();
    if(last?.isConnected&&last.getClientRects().length)last.focus({preventScroll:true});
    else document.getElementById('djCabin')?.focus({preventScroll:true});
  }
  destroy(){
    if(this.destroyed)return;this.close();this.destroyed=true;this.unsub();
    window.removeEventListener('focus',this.onFocus);document.removeEventListener('visibilitychange',this.onHidden);
    for(const c of this.channels)c.close();this.channels=[];this.dialog.remove();this.disposeModel();this.stopSong();
  }
  private disposeModel(){this.model?.dispose();this.model=undefined;}
  private message(message:string){this.notice.textContent=message;}
  private button(label:string,action:()=>void,id?:string,primary=false){
    const b=el('button',primary?'primary':'',label);b.type='button';if(id)b.dataset.archFocus=id;
    b.addEventListener('click',()=>{if(!b.disabled)action();});return b;
  }
  private setMode(mode:Mode){if(this.mode===mode||mode==='music'&&this.opts.musicEnabled===false)return;this.stopSong();this.mode=mode;this.message('');this.render();}
  private signature():string {
    const read=this.read;
    return read?JSON.stringify([returnMask(read),...RETURN_ISLANDS.map(island=>read.memory.drawers[island].selection)]):'';
  }
  private render(){
    if(!this.read||!this.isOpen)return;
    const focused=(document.activeElement as HTMLElement|null)?.dataset.archFocus;
    this.disposeModel();this.nav.replaceChildren();this.body.replaceChildren();const read=this.read;
    this.dialog.dataset.mode=this.mode;
    for(const [mode,label] of [['room',DJ_ARCH_T.cabin32],['drawer',DJ_ARCH_T.cabin33],['flag',DJ_ARCH_T.cabin34],['music',DJ_ARCH_T.cabin35]] as const){
      if(mode==='music'&&this.opts.musicEnabled===false)continue;
      const b=this.button(label,()=>this.setMode(mode),'tab-'+mode);b.setAttribute('aria-pressed',String(this.mode===mode));b.disabled=this.busy;this.nav.append(b);
    }
    if(read.persisted===false||this.opts.journal.storageKind==='memory')this.body.append(el('small','',DJ_ARCH_T.cabin36));
    if(!read.writable)this.body.append(el('p','',DJ_ARCH_T.cabin37));
    if(this.mode==='room')this.renderRoom(read);
    if(this.mode==='drawer')this.renderDrawers(read);
    if(this.mode==='flag')this.renderFlag(read);
    if(this.mode==='music'&&this.opts.musicEnabled!==false)this.renderSong(read);
    if(focused)Array.from(this.dialog.querySelectorAll<HTMLElement>('[data-arch-focus]')).find(e=>e.dataset.archFocus===focused)?.focus({preventScroll:true});
  }
  private select(label:string,choices:Choice[],current:SourceRef|null|undefined,emptyLabel:string=DJ_ARCH_T.cabin38){
    const wrap=el('label','',label),select=el('select');
    const blank=el('option','',emptyLabel);blank.value='';select.append(blank);
    choices.forEach((c,i)=>{const option=el('option','',c.label);option.value=String(i);select.append(option);});
    const i=choices.findIndex(x=>sameRef(x.ref,current));select.value=i>=0?String(i):'';
    // Stable selection corresponds to the current explicit source, not just its name.
    const get=()=>select.value===''?null:choices[Number(select.value)]?.ref??null;
    select.disabled=!this.read?.writable||this.busy;
    wrap.append(select);return {wrap,get,select};
  }
  private async mutate(operation:ArchipelagoOperation,success:string=DJ_ARCH_T.cabin39):Promise<boolean>{
    if(!this.read||!this.isOpen||this.busy||!this.read.writable)return false;
    this.busy=true;this.stopSong();const life=this.life;this.message(DJ_ARCH_T.cabin40);
    this.dialog.setAttribute('aria-busy','true');this.dialog.querySelectorAll<HTMLButtonElement|HTMLSelectElement|HTMLInputElement>('button,select,input').forEach(x=>{if(x!==this.closeButton)x.disabled=true;});
    let ok=false;
    try{
      const r=await this.opts.journal.saveArchipelago(this.read.memory,operation);ok=r.ok;
      if(!this.destroyed)this.applyRead(r);
      if(this.life===life&&this.isOpen)this.message(r.ok?(r.persisted===false?DJ_ARCH_T.cabin41:success):DJ_ARCH_T.cabin42);
    }catch{if(this.life===life&&this.isOpen)this.message(DJ_ARCH_T.cabin43);}
    finally{this.busy=false;this.dialog.removeAttribute('aria-busy');if(this.isOpen)this.render();}
    return ok;
  }
  private renderRoom(read:ArchipelagoRead){
    const grid=el('div','arch-grid'),room=el('section','arch-block'),right=el('section','arch-block');
    const exhibit=read.memory.exhibit,source=exhibit&&resolveSource(read,exhibit);
    room.append(el('h3','',DJ_ARCH_T.cabin44));
    const preview=el('div','arch-preview');room.append(preview);
    const plant=source?.kind==='pot'?read.owners.mungap.plants.find(p=>p.id===source.pot.plantId):undefined;
    try{
      this.model=mountCabinPreview(preview,read.owners.deokjeok.cabin,
        ref=>resolveCabinLink(ref,journalCabinSource(this.opts.journal),read.memory.generation),
        id=>read.owners.deokjeok.flags.find(f=>f.id===id),{mask:returnMask(read),
          ...(source?.kind==='pot'?{createExhibit:()=>{const pot=createPlantedPotModel(source.pot,plant,patternForTarget(read,potRef(read.owners.mungap,source.pot)),0);pot.rotation.y=2.35;return pot;}}:{})});
      const view=el('div','arch-row');view.append(this.button(DJ_ARCH_T.cabin45,()=>this.model?.view(-25,0),'view-left'),this.button(DJ_ARCH_T.cabin46,()=>this.model?.view(0,0),'view-front'),this.button(DJ_ARCH_T.cabin47,()=>this.model?.view(25,0),'view-right'));room.append(view,cabinWalkControls(this.model,this.opts.reducedMotion));
    }catch{preview.replaceChildren(el('p','',DJ_ARCH_T.cabin48));}
    room.append(el('h4','',DJ_ARCH_T.cabin49));
    const slots=el('dl','arch-slot-grid');for(const slot of CABIN_SLOTS){
      const ref=read.owners.deokjeok.cabin[slot],label=!ref?DJ_ARCH_T.cabin50:ref.kind==='builtin'?BUILTIN_ITEMS[ref.item].label:ref.kind==='flag'?flagName(read.owners.deokjeok.flags.find(f=>f.id===ref.id)??DEFAULT_FLAG):resolveCabinLink(ref,journalCabinSource(this.opts.journal),read.memory.generation).label;
      slots.append(el('dt','',CABIN_SLOT_LABELS[slot]),el('dd','',label));
    }room.append(slots,el('small','',DJ_ARCH_T.cabin51));
    right.append(el('h3','',DJ_ARCH_T.cabin52));
    if(source?.kind==='pot'&&exhibit){
      right.append(piece(read,exhibit));
      const motifs=motifsForTarget(read,potRef(read.owners.mungap,source.pot));
      const line=el('div','arch-row');
      if(motifs.ink&&resolveSource(read,motifs.ink))line.append(this.button(DJ_ARCH_T.cabin53,()=>{this.island='meok';this.showOriginal(motifs.ink!);},'open-exhibit-ink'));
      if(motifs.shore&&resolveSource(read,motifs.shore))line.append(this.button(DJ_ARCH_T.cabin54,()=>{this.island='soya';this.showOriginal(motifs.shore!);},'open-exhibit-shore'));
      right.append(el('p','',DJ_ARCH_T.cabin55),line);
    }else right.append(el('p','',DJ_ARCH_T.cabin56));
    const pots=drawerChoices(read,'mungap').filter(c=>c.ref.kind==='pot'),pick=this.select(DJ_ARCH_T.cabin57,pots,exhibit,DJ_ARCH_T.cabin58);
    right.append(pick.wrap);
    const btn=this.button(DJ_ARCH_T.cabin59,()=>void this.mutate({id:newArchipelagoOperationId(),action:'setExhibit',selection:pick.get() as PotRef|null}),'exhibit-save',true);btn.disabled=!read.writable||this.busy;right.append(btn);
    grid.append(room,right);this.body.append(grid);
  }
  private showOriginal(ref:SourceRef){
    if(!this.read||!resolveSource(this.read,ref))return;
    this.stopSong();this.disposeModel();this.body.replaceChildren();
    const block=el('section','arch-block'),back=this.button(DJ_ARCH_T.cabin60,()=>this.render(),'original-back');block.append(el('h3','',DJ_ARCH_T.cabin61),piece(this.read,ref),back);this.body.append(block);back.focus();
  }
  private renderDrawers(read:ArchipelagoRead){
    const panel=el('div','arch-panel'),drawers=el('div','arch-drawers');
    for(const island of RETURN_ISLANDS){
      const ref=read.memory.drawers[island].selection,has=ref&&resolveSource(read,ref);
      const b=this.button('',()=>{this.island=island;this.render();},'drawer-'+island);
      b.setAttribute('aria-pressed',String(this.island===island));b.dataset.island=island;
      b.append(el('span','',SYMBOL[island]),el('strong','',LABEL[island]),el('span','',has?DJ_ARCH_T.cabin62:DJ_ARCH_T.cabin63));drawers.append(b);
    }
    panel.append(drawers);
    const block=el('section','arch-block'),island=this.island;
    const ref=read.memory.drawers[island].selection;
    block.append(el('h3','',HANDLES[island]+' · '+LABEL[island]));
    if(ref&&resolveSource(read,ref)){
      block.append(piece(read,ref));
      const use=read.memory.layers.filter(l=>[l.ink,l.shore,l.flower].some(v=>sameRef(v,ref))).map(l=>l.target.kind==='flag'?DJ_ARCH_T.cabin64:DJ_ARCH_T.cabin65);
      block.append(el('p','',use.length?DJ_ARCH_T.cabin66+use.join(', '):DJ_ARCH_T.cabin67));
    }else block.append(el('p','',EMPTY[island]));
    const pick=this.select(DJ_ARCH_T.cabin68,drawerChoices(read,island),ref,DJ_ARCH_T.cabin69);block.append(pick.wrap);
    const apply=this.button(DJ_ARCH_T.cabin70,()=>void this.mutate({id:newArchipelagoOperationId(),action:'setDrawer',island,selection:pick.get()}),'drawer-apply',true);
    const clear=this.button(DJ_ARCH_T.cabin69,()=>void this.mutate({id:newArchipelagoOperationId(),action:'setDrawer',island,selection:null}),'drawer-empty');
    apply.disabled=!read.writable||this.busy;clear.disabled=!read.writable||this.busy||!ref;
    block.append(apply,clear,el('small','',DJ_ARCH_T.cabin71));
    if(ref&&(ref.kind==='ink'||ref.kind==='boat-shore')){
      const remove=this.button(DJ_ARCH_T.cabin72,()=>{
        const uses=read.memory.layers.filter(l=>[l.ink,l.shore,l.flower].some(v=>sameRef(v,ref)));
        const confirm=el('section','arch-block');confirm.append(el('h3','',DJ_ARCH_T.cabin73),el('p','',DJ_ARCH_T.cabin74+uses.length+DJ_ARCH_T.cabin75));
        confirm.append(this.button(DJ_ARCH_T.cabin60,()=>this.render(),'delete-cancel'),this.button(DJ_ARCH_T.cabin76,()=>void this.mutate({id:newArchipelagoOperationId(),action:'deleteObservation',ref},DJ_ARCH_T.cabin77),'delete-confirm',true));
        block.append(confirm);remove.disabled=true;confirm.querySelector('button')?.focus();
      },'source-delete');remove.disabled=!read.writable||this.busy;block.append(remove);
    }
    panel.append(block);this.body.append(panel);
  }
  private renderFlag(read:ArchipelagoRead){
    const grid=el('div','arch-grid'),preview=el('section','arch-block'),builder=el('section','arch-block'),m=read.owners.deokjeok,flag=activeFlag(m);
    preview.append(el('h3','',DJ_ARCH_T.cabin78));
    preview.append(el('small','',DJ_ARCH_T.cabin79));
    if(flag){
      const pair=el('div','arch-original');
      for(const [label,pattern] of [[DJ_ARCH_T.cabin80,null],[DJ_ARCH_T.cabin81,patternForTarget(read,flagRef(m,flag))]] as const){
        const col=el('div','arch-panel');col.append(el('h4','',label),flagPicture(flag,pattern));pair.append(col);
      }preview.append(pair);
    }else preview.append(el('p','',DJ_ARCH_T.cabin82));
    builder.append(el('h3','',DJ_ARCH_T.cabin83));
    const draft:FlagDesign={...(flag??DEFAULT_FLAG),variation:'plain',trim:'plain',stitchRef:null};
    const flagsAllowed=read.writable&&read.ownerWritable.deokjeok&&!this.busy&&(this.opts.canUseFlag?.()??true);
    const field=<K extends 'shape'|'base'|'motif'>(key:K,options:readonly FlagDesign[K][],names:readonly string[])=>{
      const label=el('label','',({shape:DJ_ARCH_T.cabin84,base:DJ_ARCH_T.cabin85,motif:DJ_ARCH_T.cabin86})[key]),select=el('select');
      options.forEach((option,i)=>{const o=el('option','',names[i]);o.value=option;select.append(o);});select.value=draft[key];
      select.disabled=!flagsAllowed;label.append(select);builder.append(label);
      select.addEventListener('change',()=>{draft[key]=select.value as FlagDesign[K];if(key==='base')draft.ink=recommendedInk(draft.base);sample.replaceChildren(flagPicture(draft));});
    };
    field('shape',FLAG_SHAPES,[DJ_ARCH_T.cabin87,DJ_ARCH_T.cabin88,DJ_ARCH_T.cabin89]);
    field('base',FLAG_BASES,[DJ_ARCH_T.cabin90,DJ_ARCH_T.cabin91,DJ_ARCH_T.cabin92,DJ_ARCH_T.cabin93,DJ_ARCH_T.cabin94,DJ_ARCH_T.cabin95]);
    field('motif',FLAG_MOTIFS,[DJ_ARCH_T.cabin05,DJ_ARCH_T.cabin96,DJ_ARCH_T.cabin97]);
    const sample=el('div','');sample.append(flagPicture(draft));builder.append(sample);
    const carry=el('input');carry.type='checkbox';carry.disabled=!flagsAllowed||!flag;
    const carryWrap=el('label','arch-row');carryWrap.style.display='flex';carryWrap.append(carry,document.createTextNode(DJ_ARCH_T.cabin98));builder.append(carryWrap);
    const save=this.button(DJ_ARCH_T.cabin99,()=>void this.saveFlag(read,draft,carry.checked),'flag-save',true);save.disabled=!flagsAllowed;builder.append(save);
    if(!flagsAllowed&&read.ownerWritable.deokjeok)builder.append(el('small','',DJ_ARCH_T.cabin100));
    if(flag){
      const edit=el('section','arch-block');edit.append(el('h3','',DJ_ARCH_T.cabin101));
      const old=motifsForTarget(read,flagRef(m,flag));
      const ink=this.select(DJ_ARCH_T.cabin07,drawerChoices(read,'meok'),old.ink,DJ_ARCH_T.cabin102);
      const shoreChoices=drawerChoices(read,'soya').filter(c=>!!patternForMotifs(read,{shore:c.ref as Motifs['shore']}).waves);
      const shore=this.select(DJ_ARCH_T.cabin06,shoreChoices,old.shore,DJ_ARCH_T.cabin103);
      const flowerChoices=drawerChoices(read,'mungap').filter(c=>patternForMotifs(read,{flower:c.ref as Motifs['flower']}).flower==='rugosa');
      const flower=this.select(DJ_ARCH_T.cabin104,flowerChoices,old.flower,DJ_ARCH_T.cabin105);
      for(const choose of [ink,shore,flower])edit.append(choose.wrap);
      const apply=this.button(DJ_ARCH_T.cabin106,()=>void this.mutate({id:newArchipelagoOperationId(),action:'setDecoration',target:flagRef(m,flag),motifs:{ink:ink.get() as Motifs['ink']??undefined,shore:shore.get() as Motifs['shore']??undefined,flower:flower.get() as Motifs['flower']??undefined}},DJ_ARCH_T.cabin107),'flag-decoration-save',true);
      apply.disabled=this.busy||!read.writable;edit.append(apply);preview.append(edit);
    }
    grid.append(preview,builder);this.body.append(grid);
  }
  private async saveFlag(read:ArchipelagoRead,draft:FlagDesign,carry:boolean){
    if(this.busy||!this.isOpen||!(this.opts.canUseFlag?.()??true)||!read.writable||!read.ownerWritable.deokjeok)return;
    const life=this.life;
    this.busy=true;this.dialog.setAttribute('aria-busy','true');this.message(DJ_ARCH_T.cabin108);
    this.dialog.querySelectorAll<HTMLButtonElement|HTMLSelectElement|HTMLInputElement>('button,select,input').forEach(x=>{if(x!==this.closeButton)x.disabled=true;});
    const old=activeFlag(read.owners.deokjeok),motifs=old&&carry?motifsForTarget(read,flagRef(read.owners.deokjeok,old)):{};
    try{
      const saved=await this.opts.journal.updateDeokjeok({type:'saveFlag',design:structuredClone(draft),pair:true},read.owners.deokjeok);
      if(this.destroyed||life!==this.life||!this.isOpen)return;
      const next=await this.opts.journal.loadArchipelago();
      if(this.destroyed||life!==this.life||!this.isOpen)return;
      this.applyRead(next);
      if(!saved.ok){this.message(saved.reason==='full'?DJ_ARCH_T.cabin109:DJ_ARCH_T.cabin110);return;}
      const flag=activeFlag(next.owners.deokjeok);
      if(flag&&carry&&Object.keys(motifs).length&&flag.id!==old?.id){
        const linked=await this.opts.journal.saveArchipelago(next.memory,{id:newArchipelagoOperationId(),action:'setDecoration',target:flagRef(next.owners.deokjeok,flag),motifs});
        if(this.destroyed||life!==this.life||!this.isOpen)return;
        this.applyRead(linked);
        if(!linked.ok){this.message(DJ_ARCH_T.cabin111);return;}
      }
      this.message(saved.persisted?DJ_ARCH_T.cabin112:DJ_ARCH_T.cabin113);
    }catch{if(!this.destroyed&&life===this.life&&this.isOpen)this.message(DJ_ARCH_T.cabin114);}
    finally{this.busy=false;this.dialog.removeAttribute('aria-busy');if(!this.destroyed&&this.isOpen)this.render();}
  }
  private renderSong(read:ArchipelagoRead){
    const panel=el('section','arch-block'),mask=returnMask(read),bars=el('div','arch-song-grid');
    panel.append(el('h3','',DJ_ARCH_T.cabin115),el('p','',DJ_ARCH_T.cabin116));
    this.songBars=RETURN_ISLANDS.map((island,i)=>{
      const b=el('div','');b.append(el('strong','',LABEL[island]),el('p','',mask&(1<<i)?HANDLES[island]:DJ_ARCH_T.cabin117),el('small','',String(i*3)+'~'+String(i*3+3)+DJ_ARCH_T.cabin118),el('div','arch-beats','○○○○'));bars.append(b);return b;
    });
    this.songProgress=el('progress','arch-progress');this.songProgress.max=RETURN_DURATION_MS;this.songProgress.value=0;
    this.songProgress.setAttribute('aria-label',DJ_ARCH_T.cabin119);
    const row=el('div','arch-row');row.append(this.button(DJ_ARCH_T.cabin120,()=>void this.startSong(),'song-play',true),this.button(DJ_ARCH_T.cabin121,()=>this.stopSong(DJ_ARCH_T.cabin122),'song-stop'));
    this.songStatus=el('p','',DJ_ARCH_T.cabin123);this.songStatus.setAttribute('role','status');
    panel.append(bars,this.songProgress,row,this.songStatus);this.body.append(panel);
  }
  private async startSong(){
    if(this.opts.musicEnabled===false||!this.read||!this.isOpen||this.mode!=='music'||this.busy)return;
    this.stopSong();const life=this.life,request=++this.songRequest;
    // Refresh first so a deleted representative cannot be scheduled. The
    // native click unlocks the audio context, with visual-only fallback.
    this.opts.audio.unlock();
    try{const read=await this.opts.journal.loadArchipelago();if(this.life!==life||request!==this.songRequest||!this.isOpen||this.mode!=='music')return;this.applyRead(read);}
    catch{this.message(DJ_ARCH_T.cabin124);return;}
    if(!this.read)return;
    const mask=returnMask(this.read);
    this.song={mask,start:performance.now(),audioStart:this.opts.audio.playArchipelagoReturn(mask),signature:this.signature()};
    this.songLastBar=-1;this.songLastBeat=-1;this.render();
    if(this.songStatus)this.songStatus.textContent=this.song.audioStart===null?DJ_ARCH_T.cabin125:DJ_ARCH_T.cabin126;
    const frame=()=>{
      if(!this.song||!this.isOpen||this.mode!=='music')return;
      const {start,audioStart,mask}=this.song,now=this.opts.audio.archipelagoAudioTime;
      const elapsed=audioStart!==null&&now!==null?Math.max(0,(now-audioStart)*1000):performance.now()-start;
      if(this.songProgress)this.songProgress.value=Math.min(RETURN_DURATION_MS,elapsed);
      const visual=returnVisual(mask,elapsed);
      if(!visual){this.stopSong(DJ_ARCH_T.cabin127,true);return;}
      if(this.songLastBar!==visual.bar||this.songLastBeat!==visual.beat){
        this.songLastBar=visual.bar;this.songLastBeat=visual.beat;
        this.songBars.forEach((v,i)=>{v.dataset.playing=String(i===visual.bar);v.dataset.beat=i===visual.bar?String(visual.beat+1):'';const meter=v.querySelector('.arch-beats');if(meter)meter.textContent=i===visual.bar?'●'.repeat(visual.beat+1)+'○'.repeat(3-visual.beat):'○○○○';});
        if(this.songStatus)this.songStatus.textContent=LABEL[visual.island]+' · '+(visual.wave?DJ_ARCH_T.cabin117:HANDLES[visual.island])+(audioStart===null?DJ_ARCH_T.cabin128:'');
      }
      this.frame=requestAnimationFrame(frame);
    };
    this.frame=requestAnimationFrame(frame);
  }
  private stopSong(message='',finished=false){
    this.songRequest++;if(this.frame)cancelAnimationFrame(this.frame);this.frame=0;
    if(this.song)this.opts.audio.cancelArchipelagoReturn();
    this.song=undefined;this.songLastBar=-1;this.songLastBeat=-1;
    this.songBars.forEach(v=>{delete v.dataset.playing;delete v.dataset.beat;const meter=v.querySelector('.arch-beats');if(meter)meter.textContent='○○○○';});
    if(this.songProgress)this.songProgress.value=finished?RETURN_DURATION_MS:0;
    if(message&&this.songStatus)this.songStatus.textContent=message;
  }
}
