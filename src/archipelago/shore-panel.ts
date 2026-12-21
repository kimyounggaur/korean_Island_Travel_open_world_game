import { DJ_ARCH_T } from '../ui/texts';
import {BoatShoreGate, boatShoreView, captureBoatShore, compareBoatShore, comparableLandShore, waterlineMotif,
  type BoatShoreCapture,type BoatShoreDraft,type BoatShoreRecord,type ComparableShore} from './boat-shore';
import {splitWaterline, type SoyaMemory} from '../soya/book';
import type {MungapWorksiteInput,MungapWorksiteState} from '../mungap/layout';
import type {SoyaCameraPose} from '../soya/controller';
import {newArchipelagoOperationId,type ArchipelagoMemory} from './memory';
import './shore-panel.css';

export interface ShorePanelRead {
  memory:ArchipelagoMemory;
  writable:boolean;
  owners:{soya:SoyaMemory};
}
export interface ShorePanelResult extends ShorePanelRead{
  ok:boolean;
  resultId?:string|null;
  reason?:string;
  persisted?:boolean;
}
export interface ShorePanelOptions {
  read:()=>Promise<ShorePanelRead>;
  save:(expected:ArchipelagoMemory,op:{id:string;action:'addShore';shore:BoatShoreDraft})=>Promise<ShorePanelResult>;
  snapshot:()=>BoatShoreCapture|null;
  onLock:()=>void;
  onClose?:()=>void;
  /** Caller may open the corresponding real edit flow; panel never writes decorations by itself. */
  onUse?:(record:BoatShoreRecord,target:'pot'|'flag')=>void;
  persistent?:()=>boolean;
  /** Caller displays the actual fixed camera in cameraPose.frame while modal freezes the world. */
  liveCamera?:boolean;
}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text=''):HTMLElementTagNameMap[K]=>{
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
};
const button=(label:string,run:()=>void,cls='arch-shore-button')=>{
  const b=el('button',cls,label);b.type='button';b.addEventListener('click',run);return b;
};
const svgEl=<K extends keyof SVGElementTagNameMap>(tag:K,attrs:Record<string,string|number>={})=>{
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;
};
const time=(minute:number)=>`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
const tide=(mm:number)=>(mm<0?'':'+')+(mm/1000).toFixed(2)+' m';
const caption=(r:ComparableShore)=>`${r.site==='soya-west-boat'?DJ_ARCH_T.shorePanel01:DJ_ARCH_T.shorePanel02} · ${time(r.gameMinute)} · ${tide(r.waterMm)}${r.practice?DJ_ARCH_T.shorePanel03:''}`;
const phaseLabel={low:DJ_ARCH_T.shorePanel04,rising:DJ_ARCH_T.shorePanel05,high:DJ_ARCH_T.shorePanel06,falling:DJ_ARCH_T.shorePanel07} as const;
const draftView=(r:BoatShoreDraft):ComparableShore=>({...r,id:'draft'});
function drawWaterline(a:ComparableShore,b?:ComparableShore,zoom:1|2|4=1,transparent=false){
  const w=960/zoom,h=720/zoom;
  const svg=svgEl('svg',{viewBox:`${(960-w)/2} ${(720-h)/2} ${w} ${h}`,role:'img',
    'aria-label':b?DJ_ARCH_T.shorePanel08:caption(a),preserveAspectRatio:'xMidYMid meet'});
  if(!transparent)svg.append(svgEl('rect',{width:960,height:720,fill:'#f7ecd2'}));
  const append=(record:ComparableShore,second:boolean)=>{
    for(const line of splitWaterline(record.waterlineY)){
      const d=line.map(([x,y],i)=>`${i?'L':'M'}${x} ${y}`).join(' ');
      if(!transparent&&!second)svg.append(svgEl('path',{d:`${d} L${line.at(-1)![0]} 720 L${line[0][0]} 720 Z`,fill:'#9ac8cf','fill-opacity':'.56'}));
      svg.append(svgEl('path',{d,fill:'none',stroke:second?'#9b5839':transparent?'#f8dc93':'#194e59',
        'stroke-width':6,'stroke-linecap':'round','stroke-linejoin':'round','stroke-dasharray':second?'16 12':'none',
        'vector-effect':'non-scaling-stroke'}));
    }
  };
  append(a,false);if(b)append(b,true);
  return svg;
}

/** Water-level-only section for sparse but comparable observations. No invented ground profile. */
function levelSection(a:ComparableShore,b:ComparableShore){
  const svg=svgEl('svg',{viewBox:'0 0 960 260',role:'img','aria-label':DJ_ARCH_T.shorePanel09});
  svg.append(svgEl('rect',{width:960,height:260,fill:'#f7ecd2'}));
  const low=Math.min(a.waterMm,b.waterMm)-300,high=Math.max(a.waterMm,b.waterMm)+300;
  const y=(mm:number)=>220-(mm-low)/(high-low)*180;
  const draw=(r:ComparableShore,other:boolean)=>{
    const h=y(r.waterMm);
    svg.append(svgEl('path',{d:`M28 ${h} H932`,stroke:other?'#9b5839':'#194e59','stroke-width':5,
      'stroke-dasharray':other?'16 12':'none'}));
    const label=svgEl('text',{x:other?580:36,y:h>44?h-12:h+25,fill:other?'#9b5839':'#194e59','font-size':28,'font-weight':600});
    label.textContent=tide(r.waterMm);svg.append(label);
  };
  draw(a,false);draw(b,true);return svg;
}
/** Own modal and action indicator. A draft always originates in a valid stop, never in zoom or canvas events. */
export class BoatShorePanel{
  readonly gate=new BoatShoreGate();
  private state:MungapWorksiteState|null=null;
  private context=el('div','arch-shore-context');
  private indicator=el('span','arch-shore-hint');
  private action=button(DJ_ARCH_T.shorePanel10,()=>void this.open());
  private dialog=el('dialog','arch-shore-dialog');
  private title=el('h2','',DJ_ARCH_T.shorePanel11);
  private closeButton=button(DJ_ARCH_T.cabin28,()=>this.close());
  private body=el('div','arch-shore-body');
  private notice=el('p','arch-shore-status');
  private draft:BoatShoreDraft|null=null;
  private current:ShorePanelRead|null=null;
  private saved:BoatShoreRecord|null=null;
  private opId='';
  private previousFocus:HTMLElement|null=null;
  private zoom:1|2|4=1;
  private aperture:HTMLElement|null=null;
  private busy=false;
  private stale=false;
  private serial=0;
  private dead=false;
  private view:'draft'|'history'='draft';
  private keydown=(e:KeyboardEvent)=>{
    if(!this.isOpen)return;
    // Stop the game keyboard handler while preserving native keyboard operation of dialog controls.
    e.stopImmediatePropagation();
    if(e.code==='Escape'){e.preventDefault();this.close();}
    if(e.isComposing)return;
    if(['Tab','Enter','Space'].includes(e.code)||e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement)return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD'].includes(e.code))e.preventDefault();
  };
  constructor(private readonly options:ShorePanelOptions){
    this.context.id='arch-shore-context';this.context.hidden=true;this.context.tabIndex=-1;
    this.indicator.setAttribute('aria-live','polite');
    this.action.id='arch-shore-observe';this.context.append(this.indicator,this.action);
    this.dialog.id='arch-shore-panel';this.dialog.classList.toggle('arch-shore-camera-dialog',!!options.liveCamera);this.title.id='arch-shore-title';
    this.dialog.setAttribute('aria-labelledby',this.title.id);
    this.notice.setAttribute('role','status');this.notice.setAttribute('aria-live','polite');
    const header=el('header','arch-shore-header');header.append(this.title,this.closeButton);
    this.dialog.append(header,this.body,this.notice);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});
    this.dialog.addEventListener('close',()=>{if(this.draft!==null&&!this.dialog.open)this.close(true);});
    document.addEventListener('keydown',this.keydown,true);
    document.body.append(this.context,this.dialog);
  }
  get isOpen(){return this.dialog.open;}
  get cameraPose():SoyaCameraPose|null{
    if(!this.isOpen||!this.options.liveCamera||!this.aperture)return null;
    const r=this.aperture.getBoundingClientRect(),width=this.aperture.clientWidth,height=this.aperture.clientHeight;
    if(!width||!height)return null;
    return {...boatShoreView(this.zoom),frame:{left:r.left+this.aperture.clientLeft,top:r.top+this.aperture.clientTop,width,height}};
  }
  update(input:MungapWorksiteInput,rawDt:number){
    this.state=this.gate.update({...input,panelOpen:input.panelOpen||this.isOpen},rawDt);
    const state=this.state;
    this.context.hidden=!state.visible||this.isOpen||!input.active||input.panelOpen||input.warning||input.grounded||input.timeSkipping||state.reason==='busy';
    this.action.disabled=!state.ready;
    const status=state.ready?DJ_ARCH_T.shorePanel12:state.reason==='outside'?DJ_ARCH_T.shorePanel13:
      state.reason==='wrong-form'?DJ_ARCH_T.shorePanel14:state.reason==='shallow'?DJ_ARCH_T.shorePanel15:DJ_ARCH_T.shorePanel16;
    if(status!==this.indicator.textContent)this.indicator.textContent=status;
    return state;
  }
  private async open(){
    if(this.dead||this.isOpen||!this.state?.ready)return;
    let capture:BoatShoreCapture|null;
    try{capture=this.options.snapshot();}catch{return;}
    if(!capture)return;
    this.previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    try{this.draft=captureBoatShore(capture);}catch{this.draft=null;}
    if(!this.draft)return;
    this.current=null;this.saved=null;this.stale=false;this.opId=newArchipelagoOperationId();this.zoom=1;this.view='draft';
    this.context.hidden=true;this.dialog.showModal();this.options.onLock();this.closeButton.focus({preventScroll:true});
    const serial=++this.serial;
    this.notice.textContent=DJ_ARCH_T.shorePanel17;
    this.render();
    try{const r=await this.options.read();if(serial!==this.serial)return;this.current=r;this.notice.textContent=r.writable?'':DJ_ARCH_T.shorePanel18;this.render();}
    catch{if(serial===this.serial)this.notice.textContent=DJ_ARCH_T.shorePanel19;}
  }
  close(force=false):boolean{
    if(this.busy&&!force)return false;
    if(!this.dialog.open&&this.draft===null)return true;
    this.serial++;this.busy=false;this.stale=false;this.draft=null;this.current=null;this.saved=null;this.aperture=null;this.state=null;this.gate.reset();
    if(this.dialog.open)this.dialog.close();this.body.replaceChildren();this.notice.textContent='';
    this.options.onLock();this.options.onClose?.();
    if(this.previousFocus===this.action){this.context.hidden=false;this.action.disabled=true;this.context.focus({preventScroll:true});}
    else if(this.previousFocus?.isConnected&&this.previousFocus.getClientRects().length)this.previousFocus.focus({preventScroll:true});
    this.previousFocus=null;return true;
  }
  reset(){this.close(true);this.gate.reset();this.state=null;this.context.hidden=true;}
  dispose(){if(this.dead)return;this.dead=true;this.reset();document.removeEventListener('keydown',this.keydown,true);this.context.remove();this.dialog.remove();}
  /** The same base draft persists across retries even if the user has zoomed or rotated. */
  private async commit(){
    if(!this.draft||!this.current?.writable||this.busy||this.saved||this.stale)return;
    this.busy=true;this.notice.textContent=DJ_ARCH_T.shorePanel20;const serial=this.serial;
    const {memory}=this.current, draft=this.draft;
    this.render();
    try{
      const r=await this.options.save(memory,{id:this.opId,action:'addShore',shore:draft});
      if(serial!==this.serial)return;
      // A deleted generation/epoch cannot resurrect a captured draft by retry.
      if(r.memory.generation!==memory.generation||r.memory.epoch!==memory.epoch){
        this.stale=true;this.current=null;this.saved=null;
        this.notice.textContent=DJ_ARCH_T.shorePanel21;
        return;
      }
      this.current=r;
      const saved=r.ok?r.memory.shores.find(s=>s.id===r.resultId):undefined;
      if(saved){
        this.saved=saved;
        const permanent=r.persisted??this.options.persistent?.()??false;
        this.notice.textContent=permanent?DJ_ARCH_T.shorePanel22:DJ_ARCH_T.shorePanel23;
      }else{
        this.notice.textContent=r.reason==='limit'?DJ_ARCH_T.shorePanel24:
          r.reason==='conflict'?DJ_ARCH_T.shorePanel25:DJ_ARCH_T.shorePanel26;
      }
    }catch{if(serial===this.serial)this.notice.textContent=DJ_ARCH_T.shorePanel26;}
    finally{if(serial===this.serial){this.busy=false;this.render();}}
  }
  private records():ComparableShore[]{
    if(!this.current)return [];
    return [...this.current.memory.shores,
      ...this.current.owners.soya.pages.flatMap(p=>p.samples.filter(s=>s.evidence!=='trace').map(s=>comparableLandShore(p,s)))];
  }
  private render(){
    if(!this.draft||!this.dialog.open)return;const draft=this.draft;
    this.closeButton.disabled=this.busy;this.aperture=null;this.body.replaceChildren();
    if(this.stale){this.body.append(el('p','arch-shore-help',DJ_ARCH_T.shorePanel27));return;}
    if(this.view==='history'){
      this.renderHistory();return;
    }
    const metadata=el('p','arch-shore-meta',`${phaseLabel[draft.phase]} · ${time(draft.gameMinute)} · ${tide(draft.waterMm)}`);
    const controls=el('div','arch-shore-side'),stage=el('section','arch-shore-stage');
    const viewport=el('div','arch-shore-paper');
    const updateView=()=>{
      viewport.replaceChildren(drawWaterline(draftView(draft),undefined,this.zoom,!!this.options.liveCamera));
      viewport.classList.toggle('arch-shore-live',!!this.options.liveCamera);
    };
    if(this.options.liveCamera){this.aperture=viewport;}
    updateView();
    const zoomRow=el('div','arch-shore-row');zoomRow.setAttribute('aria-label',DJ_ARCH_T.shorePanel28);
    const zoomButtons=([1,2,4] as const).map(k=>{
      const b=button(DJ_ARCH_T.shorePanel29(k),()=>{this.zoom=k;updateZoom();updateView();});
      return {k,b};
    });
    const updateZoom=()=>{for(const {k,b} of zoomButtons)b.setAttribute('aria-pressed',String(this.zoom===k));};
    updateZoom();zoomRow.append(...zoomButtons.map(z=>z.b));stage.append(viewport,zoomRow);
    const save=button(this.saved?DJ_ARCH_T.shorePanel30:DJ_ARCH_T.shorePanel31,()=>void this.commit(),'arch-shore-button arch-shore-primary');
    save.disabled=this.busy||!!this.saved||!this.current?.writable;
    const compare=button(DJ_ARCH_T.shorePanel32,()=>{this.view='history';this.render();});
    compare.disabled=this.busy||this.records().length===0;
    controls.append(metadata,el('p','arch-shore-help',DJ_ARCH_T.shorePanel33),
      el('p','arch-shore-meta',waterlineMotif(draft.waterlineY).length?DJ_ARCH_T.shorePanel34:DJ_ARCH_T.shorePanel35),save,compare);
    if(this.saved&&waterlineMotif(this.saved.waterlineY).length){
      const saved=this.saved;
      const use=(target:'pot'|'flag')=>{
        if(this.options.onUse){this.close();this.options.onUse(saved,target);}
        else this.notice.textContent=target==='pot'?DJ_ARCH_T.shorePanel36:DJ_ARCH_T.shorePanel37;
      };
      controls.append(button(DJ_ARCH_T.shorePanel38,()=>use('pot')),button(DJ_ARCH_T.shorePanel39,()=>use('flag')));
    }
    this.body.append(stage,controls);
  }
  private renderHistory(){
    if(!this.draft)return;
    const draft=this.saved??draftView(this.draft);
    const records=this.records();
    const side=el('div','arch-shore-side'),stage=el('section','arch-shore-stage');
    side.append(el('p','arch-shore-meta',DJ_ARCH_T.shorePanel40));
    const select=el('select','arch-shore-select');select.setAttribute('aria-label',DJ_ARCH_T.shorePanel41);
    records.forEach((r,i)=>{const o=el('option','',caption(r));o.value=String(i);select.append(o);});
    const back=button(DJ_ARCH_T.shorePanel42,()=>{this.view='draft';this.render();});
    side.append(select,back);this.body.append(stage,side);
    const update=()=>{
      const b=records[Number(select.value)];if(!b){stage.replaceChildren(el('p','',DJ_ARCH_T.shorePanel43));return;}
      const c=compareBoatShore(draft,b);const pair=el('div','arch-shore-comparison');
      const summary=c.mode==='single'?DJ_ARCH_T.shorePanel44:c.mode==='parallel'?DJ_ARCH_T.shorePanel45:
        c.sectionFirst?DJ_ARCH_T.shorePanel46:
        c.recommend?DJ_ARCH_T.shorePanel47:DJ_ARCH_T.shorePanel48;
      const stats=el('p','arch-shore-meta',DJ_ARCH_T.shorePanel51((c.deltaMm/1000).toFixed(2), c.mode==='overlay'?DJ_ARCH_T.shorePanel49+c.commonColumns+'/33'+(c.medianPx!==null?DJ_ARCH_T.shorePanel50+c.medianPx+' px':''):''));
      if(c.mode==='single'){pair.append(drawWaterline(draft));}
      else if(c.mode==='overlay'&&!c.sectionFirst){
        const overlay=()=>pair.replaceChildren(drawWaterline(draft,b),el('p','arch-shore-meta',DJ_ARCH_T.shorePanel52));
        const separate=()=>{
          const aFig=el('figure'),bFig=el('figure');aFig.append(drawWaterline(draft),el('figcaption','',caption(draft)));
          bFig.append(drawWaterline(b),el('figcaption','',caption(b)));pair.replaceChildren(aFig,bFig);
        };
        const present=el('div','arch-shore-row');present.append(button(DJ_ARCH_T.shorePanel53,overlay),button(DJ_ARCH_T.shorePanel54,separate));overlay();
        stage.replaceChildren(el('h3','',summary),stats,present,pair);return;
      }
      else{
        const aFig=el('figure'),bFig=el('figure');aFig.append(drawWaterline(draft),el('figcaption','',caption(draft)));
        bFig.append(drawWaterline(b),el('figcaption','',caption(b)));pair.append(aFig,bFig);
      }
      if(c.mode==='overlay'&&c.sectionFirst)stage.replaceChildren(el('h3','',summary),stats,levelSection(draft,b),pair);
      else stage.replaceChildren(el('h3','',summary),stats,pair);
    };
    select.addEventListener('change',update);update();
  }
}
