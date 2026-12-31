import {SM_UI_T} from './texts';
import type {Journal} from '../journal/journal';
import {ASSETS, BAR_TICKS, END_TICK, ENDING_LABELS, ENDINGS, MAX_TRACKS, SKY_PATTERNS, POSES, addTrack, chooseEnding, copyDraft, defaultDraft, emptyDraft, evaluateEnding, patternComplete, poseAt, project, putKey, removeTrack, screenPoint, skyEdge} from '../seonmi/model';
import type {AssetId, CeilingSlot, Draft, Keyframe, PaperDesign, Pose, SeonmiOperation, SeonmiRead, SkyId, Work} from '../seonmi/model';
import {cabinIllustration, createPaperStage, sideStage, svgNode, updatePaperStage} from '../render/paper-stage';
import './seonmi-panel.css';

interface Options {journal:Journal;canOpen:()=>boolean;onChange:()=>void;onClose?:()=>void;reducedMotion?:()=>boolean;muted?:()=>boolean;playPerformance?:(offsetMs:number)=>void;stopPerformance?:()=>void;playUnfold?:()=>void}
type Page='room'|'edit'|'shelf'|'sky'|'craft'|'help'|'play';
const div=(className='',text='')=>{const a=document.createElement('div');a.className=className;a.textContent=text;return a;};
const heading=(tag:'h2'|'h3',text:string)=>{const e=document.createElement(tag);e.textContent=text;return e;};
const button=(text:string,fn:()=>void,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.disabled=disabled;b.onclick=fn;return b;};
const paragraph=(text:string)=>{const p=document.createElement('p');p.textContent=text;return p;};
const bound=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const select=<T extends string>(label:string,items:readonly T[],value:T,names:(v:T)=>string,fn:(v:T)=>void)=>{const w=document.createElement('label');w.textContent=label;const e=document.createElement('select');for(const v of items){const o=document.createElement('option');o.value=v;o.textContent=names(v);e.append(o);}e.value=value;e.onchange=()=>fn(e.value as T);w.append(e);return w;};
const range=(label:string,min:number,max:number,step:number,value:number,fn:(value:number)=>void)=>{const w=document.createElement('label');const text=document.createElement('span');text.textContent=label+' · '+value;const e=document.createElement('input');e.type='range';e.min=String(min);e.max=String(max);e.step=String(step);e.value=String(value);e.setAttribute('aria-label',label);e.oninput=()=>text.textContent=label+' · '+e.value;e.onchange=()=>fn(Number(e.value));w.append(text,e);return w;};
const toggle=(label:string,value:boolean,fn:(v:boolean)=>void)=>{const w=document.createElement('label');const i=document.createElement('input');i.type='checkbox';i.checked=value;i.onchange=()=>fn(i.checked);w.append(i,document.createTextNode(label));return w;};
const clone=<T>(v:T):T=>structuredClone(v);
const reasonText:Record<string,string>={conflict:SM_UI_T.label001,readOnly:SM_UI_T.label002,capacity:SM_UI_T.label003,invalid:SM_UI_T.label004};

export class SeonmiPanel {
  isOpen=false;
  private dialog=document.createElement('dialog'); private body=div('sm-body');private status=div('sm-status');private previous:HTMLElement|null=null;
  private page:Page='room';private read?:SeonmiRead;private draft:Draft=defaultDraft();private dirty=false;private busy=false;
  private undo:Draft[]=[];private redo:Draft[]=[];private tick=0;private selected='p1';private revision?:{workId:string;revision:number};private disposed=false;
  private stage?:SVGSVGElement;private raf=0;private unfoldTimer=0;private opening=false;private view:'front'|'side'|'both'='both';
  private playDraft?:Draft;private playReturn:Page='edit';private series:Draft[]=[];private playIndex=0;private playTick=0;private loopStart:number|null=null;private previewUrls:string[]=[];private running=false;private origin=0;private startTick=0;private breakTimer=0;
  private skyId:SkyId='orion';private skyPoint:number|null=null;private ceilingSlot=0;
  private craftAsset:AssetId='moka';private craftPaper:PaperDesign['paper']='ink';private craftName:string=SM_UI_T.label005;private craftColor='#3f574d';private craftVariants=[0,0];
  private drag?:{id:string;key:Keyframe;offsetX:number;offsetY:number;pointer:number};private concert:Set<string>=new Set();
  constructor(private options:Options){
    this.dialog.className='sm-theatre';this.dialog.setAttribute('aria-label',SM_UI_T.label006);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});
    this.dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();this.close();}});
    this.dialog.addEventListener('close',()=>{if(this.isOpen)this.interrupt();});
    this.status.setAttribute('role','status');this.status.setAttribute('aria-live','polite');document.body.append(this.dialog);
    document.addEventListener('visibilitychange',this.visibility);
  }
  private visibility=()=>{if(document.hidden)this.pause();};
  async open():Promise<boolean>{
    if(this.disposed||this.isOpen||!this.options.canOpen())return false;
    const read=await this.options.journal.loadSeonmi().catch(()=>undefined);if(!read||this.disposed||!this.options.canOpen()||this.isOpen)return false;
    this.read=read;if(!this.dirty){this.draft=clone(read.memory.draft??defaultDraft());this.revision=undefined;}this.undo=[];this.redo=[];this.selected=this.draft.tracks[0]?.id??'';this.tick=0;
    this.page='room';this.previous=document.activeElement instanceof HTMLElement?document.activeElement:null;this.isOpen=true;
    this.dialog.showModal();this.options.onChange();this.render();return true;
  }
  close(){if(!this.isOpen)return;if(this.dirty){this.pause();if(this.body.querySelector('.sm-confirm'))return;this.body.prepend(this.confirm(SM_UI_T.label007,[
    [SM_UI_T.label008,()=>void this.saveDraft(true)],[SM_UI_T.label009,()=>{this.dirty=false;this.finishClose();}],[SM_UI_T.label010,()=>this.render()]
  ]));return;}this.finishClose();}
  interrupt(){if(!this.isOpen)return;this.finishClose();}
  private releasePreviews(){for(const url of this.previewUrls)URL.revokeObjectURL(url);this.previewUrls=[];}
  private finishClose(){this.releasePreviews();this.pause();clearTimeout(this.unfoldTimer);this.opening=false;this.drag=undefined;this.revision=undefined;this.isOpen=false;this.dialog.close();this.previous?.focus();this.options.onClose?.();this.options.onChange();}
  dispose(){this.disposed=true;this.interrupt();document.removeEventListener('visibilitychange',this.visibility);this.dialog.remove();}
  private notify(message:string){this.status.textContent=message;}
  private confirm(message:string,choices:[string,()=>void][]){const box=div('sm-confirm');box.append(paragraph(message));const row=div('sm-actions');for(const [name,fn] of choices)row.append(button(name,fn));box.append(row);return box;}
  private async operation(op:SeonmiOperation):Promise<boolean>{
    if(this.busy||!this.read)return false;if(!this.read.writable){this.notify(SM_UI_T.label011);return false;}
    this.busy=true;this.dialog.setAttribute('aria-busy','true');try{
      const r=await this.options.journal.saveSeonmi(this.read.memory,op);
      this.read=r;if(!r.ok){this.notify(reasonText[r.reason??'']??SM_UI_T.label012+(r.reason??''));return false;}
      this.options.onChange();this.notify(r.persisted?SM_UI_T.label013:SM_UI_T.label014);return true;
    }catch{this.notify(SM_UI_T.label015);return false;}finally{this.busy=false;this.dialog.removeAttribute('aria-busy');}
  }
  private id(){return crypto.randomUUID();}
  private async saveDraft(close=false){const snapshot=this.draft;if(await this.operation({id:this.id(),action:'draft',draft:snapshot})){if(this.draft===snapshot)this.dirty=false;if(close&&!this.dirty)this.finishClose();else this.render();}}
  private alter(next:Draft){if(next===this.draft)return;this.undo.push(clone(this.draft));if(this.undo.length>30)this.undo.shift();this.redo=[];this.draft=next;this.dirty=true;this.render();}
  private changePage(page:Page){this.pause();clearTimeout(this.unfoldTimer);this.opening=false;this.page=page;this.render();}
  private unfold(){if(this.opening)return;this.opening=true;if(this.options.reducedMotion?.()){this.opening=false;this.changePage('edit');return;}this.options.playUnfold?.();this.render();this.unfoldTimer=window.setTimeout(()=>{this.opening=false;if(this.isOpen)this.changePage('edit');},2400);}
  private render(){
    if(!this.isOpen)return;
    const active=document.activeElement;const focusable='button,select,input';const before=[...this.dialog.querySelectorAll<HTMLElement>(focusable)];const idx=active instanceof HTMLElement?before.indexOf(active):-1;
    const focusName=active instanceof HTMLElement?active.getAttribute('aria-label')??active.textContent:null;
    this.releasePreviews();this.body.replaceChildren();const head=div('sm-head');const title=div();title.append(heading('h2',SM_UI_T.label016));head.append(title,button(SM_UI_T.label017,()=>this.close()));const nav=div('sm-nav');
    for(const [page,label] of [['room',SM_UI_T.label018],['edit',SM_UI_T.label019],['craft',SM_UI_T.label020],['sky',SM_UI_T.label021],['shelf',SM_UI_T.label022],['help',SM_UI_T.label023]] as [Page,string][]){const b=button(label,()=>page==='edit'&&this.page==='room'?this.unfold():this.changePage(page));if(this.page===page)b.setAttribute('aria-current','page');nav.append(b);}
    this.dialog.replaceChildren(head,nav,this.status,this.body);
    switch(this.page){case 'room':this.room();break;case 'edit':this.editor();break;case 'shelf':this.shelf();break;case 'sky':this.sky();break;case 'craft':this.craft();break;case 'help':this.help();break;case 'play':this.player();break;}
    if(idx>=0){const next=[...this.dialog.querySelectorAll<HTMLElement>(focusable)];const byName=next.find(e=>(e.getAttribute('aria-label')??e.textContent)===focusName&&!e.hasAttribute('disabled'));(byName??next[Math.min(idx,next.length-1)])?.focus({preventScroll:true});}
  }
  private room(){
    this.body.append(cabinIllustration(this.opening),heading('h3',SM_UI_T.label024),paragraph(SM_UI_T.label025));
    const row=div('sm-actions');row.append(button(this.opening?SM_UI_T.label026:SM_UI_T.label027,()=>{if(this.opening){clearTimeout(this.unfoldTimer);this.opening=false;this.options.stopPerformance?.();this.changePage('edit');}else this.unfold();}),button(SM_UI_T.label022,()=>this.changePage('shelf')),button(SM_UI_T.label021,()=>this.changePage('sky')));this.body.append(row);
    const arrived=this.read?.memory.visits.filter(v=>v.state==='arrived').length??0;if(arrived)this.body.append(paragraph(SM_UI_T.label028+arrived+SM_UI_T.label029));
  }
  private track(){return this.draft.tracks.find(t=>t.id===this.selected);}
  private key(track=this.track()):Keyframe|null{return track?poseAt(track,this.tick)??{tick:this.tick,x:0,y:-72,d:60,pose:'still',visible:true,ease:false}:null;}
  private patchKey(p:Partial<Keyframe>){const t=this.track(),k=this.key(t);if(t&&k)this.alter(putKey(this.draft,t.id,{...k,...p,tick:this.tick}));}
  private mountedStage(draft:Draft,tick:number,selected=''){const v=createPaperStage();updatePaperStage(v,draft,tick,selected);return v;}
  private editor(){
    const d=this.draft,t=this.track(),k=this.key(t);const title=document.createElement('input');title.type='text';title.value=d.title;title.maxLength=64;title.setAttribute('aria-label',SM_UI_T.label030);title.onchange=()=>this.alter({...d,title:Array.from(title.value.trim()).slice(0,32).join('')||SM_UI_T.label031});
    const panel=div('sm-edit-top');panel.append(title,select(SM_UI_T.label032,ENDINGS,d.intent,v=>ENDING_LABELS[v],v=>this.alter(chooseEnding(d,v))));
    this.body.append(panel);
    const actions=div('sm-actions');actions.append(button(SM_UI_T.label033,()=>{if(this.undo.length){this.redo.push(this.draft);this.draft=this.undo.pop()!;this.dirty=true;this.render();}},!this.undo.length),button(SM_UI_T.label034,()=>{if(this.redo.length){this.undo.push(this.draft);this.draft=this.redo.pop()!;this.dirty=true;this.render();}},!this.redo.length),button(SM_UI_T.label035,()=>{this.revision=undefined;this.alter(emptyDraft());}),button(SM_UI_T.label036,()=>{this.revision=undefined;this.alter(defaultDraft());}));this.body.append(actions);
    const view=div('sm-actions');for(const [id,label] of [['front',SM_UI_T.label037],['side',SM_UI_T.label038],['both',SM_UI_T.label039]] as const){const b=button(label,()=>{this.view=id;this.render();});b.setAttribute('aria-pressed',String(this.view===id));view.append(b);}this.body.append(view);
    const art=div('sm-art');if(this.view!=='side'){this.stage=this.mountedStage(d,this.tick,this.selected);this.stage.classList.add('sm-draggable');this.bindDrag(this.stage);art.append(this.stage);}if(this.view!=='front')art.append(sideStage(t,k));this.body.append(art);
    const timeline=div('sm-timeline');timeline.append(range(SM_UI_T.label040,0,END_TICK,60,this.tick,v=>{this.tick=v;this.render();}));
    const jumps=div('sm-actions');for(const [label,v] of [[SM_UI_T.label041,0],[SM_UI_T.label042,BAR_TICKS],[SM_UI_T.label043,BAR_TICKS*2],[SM_UI_T.label044,END_TICK]] as [string,number][])jumps.append(button(label,()=>{this.tick=v;this.render();}));jumps.append(button('−60',()=>{this.tick=bound(this.tick-60,0,END_TICK);this.render();}),button('+60',()=>{this.tick=bound(this.tick+60,0,END_TICK);this.render();}));timeline.append(jumps,paragraph(SM_UI_T.label045+Math.min(3,1+Math.floor(this.tick/BAR_TICKS))+' · '+(this.tick/480).toFixed(3)+SM_UI_T.label046+this.tick+' / '+END_TICK+' tick'));
    const tracks=div('sm-tracks');for(const tr of d.tracks){const row=div('sm-track-row');const b=button(ASSETS[tr.asset].label,()=>{this.selected=tr.id;this.render();});b.setAttribute('aria-pressed',String(tr.id===this.selected));const rail=div('sm-keyrail');for(const key of tr.keys){const marker=button('◆',()=>{this.selected=tr.id;this.tick=key.tick;this.render();});marker.style.left=(key.tick/END_TICK*100)+'%';marker.setAttribute('aria-label',ASSETS[tr.asset].label+' '+key.tick+SM_UI_T.label047);marker.title=key.tick+' tick';rail.append(marker);}row.append(b,rail);tracks.append(row);}timeline.append(tracks);this.body.append(timeline);
    const props=div('sm-props');props.append(heading('h3',SM_UI_T.label048+d.tracks.length+'/'+MAX_TRACKS));const grid=div('sm-prop-grid');
    for(const [id,asset] of Object.entries(ASSETS) as [AssetId,typeof ASSETS[AssetId]][]){const unlocked=!asset.reply||this.read?.memory.unlocked.includes(id);const b=button(asset.label+(unlocked?'':SM_UI_T.label049),()=>{const next=addTrack(d,id,{tick:this.tick,x:0,y:-72,d:60,pose:'still',visible:true,ease:false});this.selected=next.tracks.at(-1)?.id??'';this.alter(next);},!unlocked||d.tracks.length>=MAX_TRACKS);grid.append(b);}props.append(grid);this.body.append(props);
    if(t&&k){
      const board=div('sm-controls');board.append(heading('h3',ASSETS[t.asset].label+SM_UI_T.label050),paragraph(SM_UI_T.label051+k.d.toFixed(1)+SM_UI_T.label052+project(t,k).m.toFixed(2)+SM_UI_T.label053));
      board.append(range(SM_UI_T.label054,60,150,5,k.d,v=>this.patchKey({d:v})),range(SM_UI_T.label055,-192,192,1,k.x,v=>this.patchKey({x:v})),range(SM_UI_T.label056,-108,108,1,k.y,v=>this.patchKey({y:v})),select(SM_UI_T.label057,POSES,k.pose,v=>poseLabels[v]??v,v=>this.patchKey({pose:v,angle:undefined,opening:undefined})),toggle(SM_UI_T.label058,k.visible,v=>this.patchKey({visible:v})),toggle(SM_UI_T.label059,k.ease,v=>this.patchKey({ease:v})));
      const nudge=div('sm-actions');nudge.append(button('←',()=>this.patchKey({x:bound(k.x-2,-192,192)})),button('→',()=>this.patchKey({x:bound(k.x+2,-192,192)})),button('↑',()=>this.patchKey({y:bound(k.y+2,-108,108)})),button('↓',()=>this.patchKey({y:bound(k.y-2,-108,108)})),button(SM_UI_T.label060,()=>this.patchKey({})),button(SM_UI_T.label061,()=>this.alter({...d,tracks:d.tracks.map(tr=>tr.id===t.id?{...tr,keys:tr.keys.filter(a=>a.tick!==this.tick)}:tr)}),t.keys.length<=1||!t.keys.some(a=>a.tick===this.tick)),button(SM_UI_T.label062,()=>{const next=removeTrack(d,t.id);this.selected=next.tracks[0]?.id??'';this.alter(next);}));
      board.append(nudge,range(SM_UI_T.label063,0,7,1,t.layer,v=>this.alter({...d,tracks:d.tracks.map(tr=>tr.id===t.id?{...tr,layer:v}:tr)})));
      if(this.read?.memory.designs.some(x=>x.asset===t.asset)){const designs=this.read.memory.designs.filter(x=>x.asset===t.asset);board.append(select(SM_UI_T.label064,[SM_UI_T.label065,...designs.map(x=>x.id)],t.design?.id??SM_UI_T.label065,v=>designs.find(x=>x.id===v)?.name??SM_UI_T.label065,v=>this.alter({...d,tracks:d.tracks.map(tr=>tr.id===t.id?{...tr,design:clone(designs.find(x=>x.id===v))}:tr)})));}
      this.body.append(board);
    }
    const refs=div('sm-props');refs.append(heading('h3',SM_UI_T.label066));
    const sources=this.read?.sources??[];
    for(const source of sources){const attached=d.references.some(old=>JSON.stringify(old)===JSON.stringify(source.ref));const row=div('sm-actions');row.append(paragraph(source.label));if(source.preview){const img=document.createElement('img');img.alt=source.label+SM_UI_T.label067;img.className='sm-source-photo';const url=URL.createObjectURL(source.preview);this.previewUrls.push(url);img.src=url;row.append(img);}row.append(button(attached?SM_UI_T.label068:SM_UI_T.label069,()=>{let next={...d,references:[...d.references.filter(old=>old.kind!==source.ref.kind),clone(source.ref)]};if(source.asset&&next.tracks.length<MAX_TRACKS){next=addTrack(next,source.asset);const t=next.tracks.at(-1)!;this.selected=t.id;if(source.color)t.design={id:'reference-'+this.id(),asset:t.asset,name:SM_UI_T.label070,paper:'hanji',color:source.color,variants:[]};}this.alter(next);},attached));refs.append(row);}
    if(!sources.length)refs.append(paragraph(SM_UI_T.label071));
    for(const ref of d.references){const row=div('sm-actions');const source=sources.find(s=>JSON.stringify(s.ref)===JSON.stringify(ref));row.append(paragraph(source?.label??SM_UI_T.label072+ref.kind),button(SM_UI_T.label073,()=>this.alter({...d,references:d.references.filter(old=>old.kind!==ref.kind)})));refs.append(row);}
    this.body.append(refs);
    const verdict=evaluateEnding(d);this.body.append(paragraph((verdict.ok?SM_UI_T.label074:SM_UI_T.label075)+' · '+verdict.reason));
    const bottom=div('sm-actions sm-actions-bottom');bottom.append(button(SM_UI_T.label076,()=>this.startShow([d],'edit')),button(SM_UI_T.label077,()=>this.startShow([d],'edit',this.tick)),button(SM_UI_T.label078,()=>{const start=Math.min(BAR_TICKS*2,Math.floor(this.tick/BAR_TICKS)*BAR_TICKS);this.startShow([d],'edit',start,true);}),button(SM_UI_T.label079,()=>this.alter({...d,coverTick:this.tick})),button(SM_UI_T.label080,()=>void this.saveDraft(),this.busy),button(SM_UI_T.label081,()=>void this.publish(),!verdict.ok||this.busy));this.body.append(bottom);
  }
  private bindDrag(v:SVGSVGElement){
    v.addEventListener('pointerdown',e=>{if(e.button!==0)return;const match=(e.target as Element).closest('[data-track-id]');const id=match?.getAttribute('data-track-id');const track=this.draft.tracks.find(x=>x.id===id);const k=track?poseAt(track,this.tick):null;const p=screenPoint(e.clientX,e.clientY,v.getBoundingClientRect());if(!track||!k||!p)return;e.preventDefault();this.selected=track.id;this.drag={id:track.id,key:{...k},offsetX:p.x-k.x,offsetY:p.y-k.y,pointer:e.pointerId};v.setPointerCapture(e.pointerId);updatePaperStage(v,this.draft,this.tick,this.selected);});
    v.addEventListener('pointermove',e=>{const drag=this.drag;if(!drag||drag.pointer!==e.pointerId)return;const p=screenPoint(e.clientX,e.clientY,v.getBoundingClientRect());if(!p)return;drag.key.x=bound(Math.round(p.x-drag.offsetX),-192,192);drag.key.y=bound(Math.round(p.y-drag.offsetY),-108,108);updatePaperStage(v,this.draft,this.tick,drag.id,drag);});
    const cancel=()=>{if(this.drag){this.drag=undefined;this.render();}};
    v.addEventListener('pointerup',e=>{const drag=this.drag;if(!drag||drag.pointer!==e.pointerId)return;this.drag=undefined;this.alter(putKey(this.draft,drag.id,{...drag.key,tick:this.tick}));});
    v.addEventListener('pointercancel',cancel);v.addEventListener('lostpointercapture',cancel);
  }
  private async publish(){const snapshot=this.draft;if(!evaluateEnding(snapshot).ok)return;const rev=this.revision;if(await this.operation({id:this.id(),action:'publish',draft:snapshot,...rev})){if(this.draft===snapshot)this.dirty=false;this.revision=undefined;this.changePage('shelf');}}
  private help(){this.body.append(heading('h3',SM_UI_T.label082),paragraph(SM_UI_T.label083),paragraph(SM_UI_T.label084),paragraph(SM_UI_T.label085),button(SM_UI_T.label086,()=>this.changePage('edit')));}
  private startShow(drafts:Draft[],back:Page,offset=0,loop=false){if(!drafts.length)return;this.pause();this.loopStart=loop?offset:null;this.series=drafts.map(clone).slice(0,3);this.playIndex=0;this.playDraft=this.series[0];this.playTick=offset>=END_TICK?0:offset;this.playReturn=back;this.page='play';this.render();this.resume();}
  private player(){
    if(!this.playDraft)return;
    this.body.append(heading('h3',this.playDraft.title+' · '+(this.playIndex+1)+'/'+this.series.length));
    this.stage=this.mountedStage(this.playDraft,this.playTick);this.body.append(this.stage);
    const progress=document.createElement('progress');progress.max=END_TICK;progress.value=this.playTick;progress.setAttribute('aria-label',SM_UI_T.label087);progress.className='sm-show-progress';this.body.append(progress);
    const label=paragraph((this.playTick/480).toFixed(1)+SM_UI_T.label088);label.className='sm-show-time';this.body.append(label);
    const actions=div('sm-actions');actions.append(button(this.running?SM_UI_T.label089:SM_UI_T.label090,()=>{if(this.running){this.pause();this.render();}else this.resume();}),button(SM_UI_T.label091,()=>{this.pause();this.playTick=this.loopStart??0;this.resume();}),button(SM_UI_T.label092,()=>this.changePage(this.playReturn)));this.body.append(actions);
  }
  private resume(){
    if(!this.playDraft||this.running||!this.isOpen)return;this.playTick=this.playTick>=END_TICK?0:this.playTick;this.startTick=this.playTick;this.origin=performance.now();this.running=true;this.render();
    if(!this.options.muted?.())this.options.playPerformance?.(this.playTick/480*1000);
    const step=(now:number)=>{if(!this.running||!this.playDraft||!this.stage)return;this.playTick=Math.min(this.loopStart===null?END_TICK:this.loopStart+BAR_TICKS,this.startTick+(now-this.origin)*.48);updatePaperStage(this.stage,this.playDraft,this.playTick);
      const pr=this.body.querySelector<HTMLProgressElement>('progress');if(pr)pr.value=this.playTick;const label=this.body.querySelector('.sm-show-time');if(label)label.textContent=(this.playTick/480).toFixed(1)+SM_UI_T.label088;
      if(this.loopStart!==null&&this.playTick>=this.loopStart+BAR_TICKS){this.playTick=this.loopStart;this.startTick=this.loopStart;this.origin=now;this.options.stopPerformance?.();if(!this.options.muted?.())this.options.playPerformance?.(this.playTick/480*1000);}
      else if(this.playTick>=END_TICK){
        this.pause();if(this.playIndex<this.series.length-1){this.notify(SM_UI_T.label093);this.breakTimer=window.setTimeout(()=>{if(this.isOpen&&this.page==='play'){this.playDraft=this.series[++this.playIndex];this.playTick=0;this.resume();}},2000);}else{this.notify(SM_UI_T.label094);this.render();}return;
      }this.raf=requestAnimationFrame(step);
    };this.raf=requestAnimationFrame(step);
  }
  private pause(){this.running=false;cancelAnimationFrame(this.raf);clearTimeout(this.breakTimer);this.options.stopPerformance?.();}
  private takeWork(w:Work,copy:boolean){const switchWork=()=>{this.draft=copy?copyDraft(w):clone(w);if(copy)this.draft.title=Array.from(w.title+SM_UI_T.label095).slice(0,32).join('');else{const {workId,revision,...d}=w;this.draft=clone(d);this.revision={workId,revision};}if(copy)this.revision=undefined;this.dirty=true;this.undo=[];this.redo=[];this.tick=0;this.selected=this.draft.tracks[0]?.id??'';this.changePage('edit');};
    if(this.dirty)this.body.prepend(this.confirm(SM_UI_T.label096,[[SM_UI_T.label097,()=>void this.saveDraft().then(()=>{if(!this.dirty)switchWork();})],[SM_UI_T.label098,switchWork],[SM_UI_T.label099,()=>this.render()]]));else switchWork();
  }
  private shelf(){
    const mem=this.read?.memory;if(!mem)return;this.body.append(heading('h3',SM_UI_T.label100+mem.works.length+'/24'),paragraph(SM_UI_T.label101));
    const row=div('sm-actions');row.append(button(SM_UI_T.label102,()=>this.startShow(mem.works.filter(w=>this.concert.has(w.workId)),'shelf'),!this.concert.size));this.body.append(row);
    if(!mem.works.length)this.body.append(paragraph(SM_UI_T.label103),button(SM_UI_T.label086,()=>this.changePage('edit')));
    const list=div('sm-work-grid');for(const w of mem.works){const card=div('sm-work');card.append(this.mountedStage(w,w.coverTick),heading('h3',w.title),paragraph(ENDING_LABELS[w.intent]+SM_UI_T.label104+w.revision));
      const visit=mem.visits.find(v=>v.workId===w.workId);if(visit){card.append(paragraph(({pending:SM_UI_T.label105,away:SM_UI_T.label106,arrived:SM_UI_T.label107,seen:SM_UI_T.label108})[visit.state]));if(visit.state==='arrived')card.append(button(SM_UI_T.label109+ASSETS[visit.reply].label,()=>void this.operation({id:this.id(),action:'receive',workId:w.workId}).then(ok=>{if(ok)this.render();})));if(visit.state==='seen')card.append(this.mountedStage({...w,tracks:visit.lastFrame},END_TICK));}
      const r=div('sm-actions');r.append(button(SM_UI_T.label090,()=>this.startShow([w],'shelf')),button(SM_UI_T.label110,()=>this.takeWork(w,false)),button(SM_UI_T.label111,()=>this.takeWork(w,true)),button(SM_UI_T.label112,()=>card.append(this.confirm(SM_UI_T.label113,[[SM_UI_T.label112,()=>void this.operation({id:this.id(),action:'delete',workId:w.workId,revision:w.revision}).then(ok=>{if(ok){this.concert.delete(w.workId);if(this.revision?.workId===w.workId)this.revision=undefined;this.render();}})],[SM_UI_T.label099,()=>this.render()]]))));card.append(r,toggle(SM_UI_T.label114,this.concert.has(w.workId),v=>{if(v&&this.concert.size>=3)this.notify(SM_UI_T.label115);else if(v)this.concert.add(w.workId);else this.concert.delete(w.workId);this.render();}));list.append(card);
    }this.body.append(list);
  }
  private starView(id:SkyId,edges:string[],selected:number|null,rotation=0,brightness=100,lines=true){
    const data=SKY_PATTERNS[id],v=svgNode('svg',{viewBox:'0 0 300 220',class:'sm-sky',role:'img','aria-label':data.label});v.append(svgNode('rect',{width:300,height:220,rx:12,fill:'#173c50'}));const g=svgNode('g',{transform:'translate(150 110) rotate('+rotation+') translate(-150 -110)',opacity:brightness/100});
    // Normalize each constellation's published coordinate system to the common frame.
    const xs=data.points.map(p=>p[0]),ys=data.points.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys),dx=Math.max(1e-6,Math.max(...xs)-x0),dy=Math.max(1e-6,Math.max(...ys)-y0);
    const points=data.points.map(([x,y])=>[40+220*(x-x0)/dx,35+150*(y-y0)/dy]);
    if(lines)for(const edge of edges){const [a,b]=edge.split('-').map(Number);const u=points[a-1],w=points[b-1];if(u&&w)g.append(svgNode('line',{x1:u[0],y1:u[1],x2:w[0],y2:w[1],stroke:'#f2d3a2','stroke-width':2.5}));}
    for(let i=0;i<points.length;i++){const [x,y]=points[i],node=svgNode('circle',{cx:x,cy:y,r:selected===i+1?10:5,fill:selected===i+1?'#f98b50':'#f4dda9',stroke:'#fff1cf','stroke-width':1});g.append(node);if(selected!==null||rotation===0){const t=svgNode('text',{x:x+11,y:y-9,fill:'#fff4d6','font-size':14});t.textContent=String(i+1);g.append(t);}}v.append(g);return v;
  }
  private async chooseStar(n:number){if(this.skyPoint===null){this.skyPoint=n;this.render();return;}const a=this.skyPoint;this.skyPoint=null;if(a===n){this.render();return;}if(!SKY_PATTERNS[this.skyId].edges.includes(skyEdge(a,n))){this.notify(SM_UI_T.label116);this.render();return;}await this.operation({id:this.id(),action:'pattern',pattern:this.skyId,a,b:n});this.render();}
  private sky(){
    const m=this.read?.memory;if(!m)return;this.body.append(heading('h3',SM_UI_T.label021));const ids=Object.keys(SKY_PATTERNS) as SkyId[];
    this.body.append(select(SM_UI_T.label117,ids,this.skyId,v=>SKY_PATTERNS[v].label,v=>{this.skyId=v;this.skyPoint=null;this.render();}));
    const p=m.patterns.find(x=>x.id===this.skyId),completed=!!p&&patternComplete(p),data=SKY_PATTERNS[this.skyId];
    this.body.append(this.starView(this.skyId,p?.edges??[],this.skyPoint),paragraph((p?.edges.length??0)+' / '+data.edges.length+SM_UI_T.label118+(completed?SM_UI_T.label119:'')+(p?.assisted?SM_UI_T.label120:'')));const stars=div('sm-actions');
    data.points.forEach((_,i)=>{const b=button(SM_UI_T.label121+(i+1),()=>void this.chooseStar(i+1));b.setAttribute('aria-pressed',String(this.skyPoint===i+1));stars.append(b);});
    stars.append(button(SM_UI_T.label122,()=>{this.skyPoint=null;this.render();}),button(SM_UI_T.label123,()=>void this.operation({id:this.id(),action:'pattern',pattern:this.skyId,assist:true}).then(()=>this.render()),completed));this.body.append(stars);
    const placements=div('sm-ceiling');placements.append(heading('h3',SM_UI_T.label124));const slots=div('sm-actions');for(let i=0;i<3;i++){const b=button((i+1)+SM_UI_T.label125+(m.ceiling[i]?SKY_PATTERNS[m.ceiling[i]!.pattern].label:SM_UI_T.label126),()=>{this.ceilingSlot=i;this.render();});b.setAttribute('aria-pressed',String(this.ceilingSlot===i));slots.append(b);}placements.append(slots);
    const slot=m.ceiling[this.ceilingSlot],setSlot=(value:CeilingSlot|null)=>void this.operation({id:this.id(),action:'ceiling',slot:this.ceilingSlot,value}).then(()=>this.render());
    if(slot){placements.append(range(SM_UI_T.label127,0,345,15,slot.rotation,v=>setSlot({...slot,rotation:v})),range(SM_UI_T.label128,0,100,25,slot.brightness,v=>setSlot({...slot,brightness:v})),toggle(SM_UI_T.label129,slot.lines,v=>setSlot({...slot,lines:v})),button(SM_UI_T.label130,()=>setSlot(null)));}
    placements.append(button(SM_UI_T.label131,()=>setSlot({pattern:this.skyId,rotation:0,brightness:100,lines:true}),!completed));
    const preview=div('sm-ceiling-grid');for(const item of m.ceiling){if(item){const patt=m.patterns.find(x=>x.id===item.pattern);preview.append(this.starView(item.pattern,patt?.edges??[],null,item.rotation,item.brightness,item.lines));}else preview.append(div('sm-empty-ceiling',SM_UI_T.label126));}placements.append(preview);this.body.append(placements);
  }
  private craft(){
    const mem=this.read?.memory;if(!mem)return;this.body.append(heading('h3',SM_UI_T.label132),paragraph(SM_UI_T.label133));
    const ids=(Object.keys(ASSETS) as AssetId[]).filter(a=>!ASSETS[a].reply||mem.unlocked.includes(a));
    const form=div('sm-craft-form');form.append(select(SM_UI_T.label134,ids,this.craftAsset,v=>ASSETS[v].label,v=>{this.craftAsset=v;this.render();}),select(SM_UI_T.label135,['ink','hanji','cutout'],this.craftPaper,v=>({ink:SM_UI_T.label136,hanji:SM_UI_T.label137,cutout:SM_UI_T.label138})[v],v=>{this.craftPaper=v;this.render();}));
    const name=document.createElement('input');name.type='text';name.maxLength=64;name.value=this.craftName;name.setAttribute('aria-label',SM_UI_T.label139);name.oninput=()=>this.craftName=Array.from(name.value).slice(0,16).join('');
    const color=document.createElement('input');color.type='color';color.value=this.craftColor;color.setAttribute('aria-label',SM_UI_T.label140);color.onchange=()=>{this.craftColor=color.value;this.render();};
    form.append(name,color,range(SM_UI_T.label141,0,10,1,this.craftVariants[0],v=>{this.craftVariants[0]=v;this.render();}),range(SM_UI_T.label142,0,10,1,this.craftVariants[1],v=>{this.craftVariants[1]=v;this.render();}));this.body.append(form);
    const design:PaperDesign={id:'preview',asset:this.craftAsset,name:this.craftName||SM_UI_T.label143,paper:this.craftPaper,color:this.craftColor,variants:[...this.craftVariants]};
    const d=addTrack(emptyDraft(),this.craftAsset);d.tracks[0].design=design;this.body.append(this.mountedStage(d,0));
    this.body.append(button(SM_UI_T.label144,()=>void this.operation({id:this.id(),action:'design',design:{...design,id:this.id(),name:this.craftName||SM_UI_T.label143}}).then(ok=>{if(ok)this.render();}),mem.designs.length>=32));
    const shelf=div('sm-craft-list');shelf.append(heading('h3',SM_UI_T.label145+mem.designs.length+'/32'));
    for(const item of mem.designs){const row=div('sm-design-row');const swatch=div('sm-swatch');swatch.style.backgroundColor=item.color;row.append(swatch,paragraph(item.name+' · '+ASSETS[item.asset].label),button(SM_UI_T.label146,()=>{const next=addTrack(this.draft,item.asset,{tick:this.tick,x:0,y:-72,d:60,pose:'still',visible:true,ease:false});if(next!==this.draft){const last=next.tracks.at(-1)!;last.design=clone(item);this.selected=last.id;this.page='edit';this.alter(next);}},this.draft.tracks.length>=MAX_TRACKS));shelf.append(row);}this.body.append(shelf);
  }
}
const poseLabels:Partial<Record<Pose,string>>={still:SM_UI_T.label065,sail0:SM_UI_T.label147,sail2:SM_UI_T.label148,walk:SM_UI_T.label149,sit:SM_UI_T.label150,look:SM_UI_T.label151,reach:SM_UI_T.label152,pawFull:SM_UI_T.label153,curl:SM_UI_T.label154,tilt:SM_UI_T.label155,tilted8:SM_UI_T.label156,closed:SM_UI_T.label157,open:SM_UI_T.label158,carry:SM_UI_T.label159,placed:SM_UI_T.label160,spread:SM_UI_T.label161,fly:SM_UI_T.label162,land:SM_UI_T.label163,rise:SM_UI_T.label164,flap:SM_UI_T.label165};
