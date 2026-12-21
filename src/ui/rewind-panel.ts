import { VILLAGE_COPY } from "./texts";
import { clampAgo, slideAgo, stripAgo, type RewindWindow } from '../ijak/rewind';
import './rewind.css';

const MAX = 780;
const ns = 'http://www.w3.org/2000/svg';
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, id = '', text = '') => {
  const e = document.createElement(tag); if (id) e.id = id; e.textContent = text; return e;
};
const svgEl = (tag: string, attrs: Record<string, string>) => {
  const n = document.createElementNS(ns, tag);
  for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);
  return n;
};
type Choice = 'low'|'high'|'now'|'close';
interface Hooks {
  choose: (choice: Choice) => void;
  manual: (value: number) => void;
  interrupt: () => void;
  settle: () => void;
  boundary: (side: 'left'|'right') => void;
}

export class RewindPanel {
  private readonly root = make('section','rewind-panel');
  private readonly clock = make('strong','rewind-clock');
  private readonly state = make('p','rewind-state');
  private readonly context = make('p','rewind-context');
  private readonly notice = make('p','rewind-notice');
  private readonly help = make('p','rewind-help',VILLAGE_COPY.rewind_panel.text01);
  private readonly track = make('div','rewind-track');
  private readonly graph = svgEl('svg', { viewBox:'0 0 520 64', preserveAspectRatio:'none', 'aria-hidden':'true' });
  private readonly handle = make('span','rewind-handle');
  private readonly ticks = make('div','rewind-ticks');
  private readonly sr = make('span','rewind-status');
  private readonly buttons = new Map<Choice, HTMLButtonElement>();
  private readonly abort = new AbortController();
  private readonly surface: HTMLElement;
  private origin: HTMLElement | null = null;
  private drag: { id:number; target:HTMLElement; starting:number; x:number; onTrack:boolean; offset:number } | null = null;
  private ago = 0;
  private lastBoundary: 'left'|'right'|null = null;

  constructor(private readonly hooks:Hooks, surface: HTMLElement) {
    this.surface = surface;
    const signal = this.abort.signal;
    this.root.hidden = true;
    this.root.setAttribute('role','region');
    this.root.setAttribute('aria-label',VILLAGE_COPY.rewind_panel.text02);
    this.track.tabIndex = 0;
    this.track.setAttribute('role','slider');
    this.track.setAttribute('aria-label',VILLAGE_COPY.rewind_panel.text03);
    this.track.setAttribute('aria-valuemin','0');
    this.track.setAttribute('aria-valuemax','780');
    this.track.setAttribute('aria-valuenow','780');
    this.handle.setAttribute('aria-hidden','true');
    this.ticks.setAttribute('aria-hidden','true');
    this.ticks.append(make('span','',VILLAGE_COPY.rewind_panel.text04),make('span','',VILLAGE_COPY.rewind_panel.text05));
    this.track.append(this.graph,this.handle);
    const buttons = make('div','rewind-actions');
    for (const [choice,label] of [['low',VILLAGE_COPY.rewind_panel.text06],['high',VILLAGE_COPY.rewind_panel.text07],['now',VILLAGE_COPY.rewind_panel.text08],['close',VILLAGE_COPY.rewind_panel.text09]] as const) {
      const b = make('button','rewind-'+choice,label); b.type='button';
      b.addEventListener('click',()=>hooks.choose(choice),{signal});
      buttons.append(b); this.buttons.set(choice,b);
    }
    this.sr.setAttribute('role','status');
    this.sr.setAttribute('aria-live','polite');
    this.notice.setAttribute('aria-live','polite');
    this.root.append(this.help,this.clock,this.state,this.context,this.track,this.ticks,buttons,this.notice,this.sr);
    document.body.append(this.root);
    for (const target of [this.surface,this.track]) {
      target.addEventListener('pointerdown',e=>this.start(e,target),{capture:true,signal});
      target.addEventListener('pointermove',e=>this.move(e),{capture:true,signal});
      target.addEventListener('pointerup',e=>this.end(e),{capture:true,signal});
      target.addEventListener('pointercancel',e=>this.end(e),{capture:true,signal});
      target.addEventListener('lostpointercapture',e=>this.end(e),{signal});
    }
  }

  show(window: RewindWindow, crest: number|null): void {
    this.origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.ago = 0;
    this.notice.textContent = '';
    this.lastBoundary = null;
    this.root.hidden = false;
    document.body.classList.add('rewind-active');
    const all = window.curve.map(p=>p.water);
    if (crest !== null) all.push(crest);
    const bottom = Math.min(...all)-.2, top=Math.max(...all)+.2;
    const xy = (a:number,w:number) => [520*(1-a/MAX), 60 - 55*(w-bottom)/(top-bottom)];
    const line = window.curve.map((p,i)=> (i?'L':'M')+xy(p.ago,p.water).join(',')).join(' ');
    this.graph.replaceChildren(svgEl('path',{d:line,fill:'none',stroke:'#f5dca0','stroke-width':'2','vector-effect':'non-scaling-stroke'}));
    if (crest !== null) {
      const y=String(xy(0,crest)[1]);
      this.graph.prepend(svgEl('line',{x1:'0',x2:'520',y1:y,y2:y,stroke:'#bde0d9','stroke-dasharray':'5 4','stroke-width':'1.5','vector-effect':'non-scaling-stroke'}));
    }
    for (const mark of [window.low,window.high]) if (mark !== null) {
      const p=window.curve.find(p=>Math.abs(p.ago-mark)<1e-7); if (!p) continue;
      const [x,y]=xy(p.ago,p.water);
      this.graph.append(svgEl('line',{x1:String(x),x2:String(x),y1:'5',y2:'60',stroke:'#8cadad','stroke-width':'1','stroke-dasharray':'3 3'}));
      this.graph.append(svgEl('circle',{cx:String(x),cy:String(y),r:'3.8',fill:'#fff4d6'}));
    }
    this.buttons.get('low')!.disabled=window.low===null;
    this.buttons.get('high')!.disabled=window.high===null;
    this.closing(false);
    this.track.focus({preventScroll:true});
  }

  render(ago:number, clock:string, state:string, context:string, announce=false): void {
    this.ago=clampAgo(ago);
    this.handle.style.left=`${100*(1-this.ago/MAX)}%`;
    this.clock.textContent=clock;
    this.state.textContent=state;
    this.context.textContent=context;
    if (announce) {
      this.track.setAttribute('aria-valuenow',String(Math.round(MAX-this.ago)));
      this.track.setAttribute('aria-valuetext',`${clock}. ${state}`);
      this.sr.textContent=`${clock}. ${state}`;
    }
  }
  message(s: string):void { if (this.notice.textContent!==s) this.notice.textContent=s; }
  closing(value:boolean): void {
    this.root.classList.toggle('rewind-closing',value);
    this.track.setAttribute('aria-disabled',String(value));
    // Keep focus on the exit during the short animation, but do not restart it.
    for (const [k,b] of this.buttons) if(k==='now'||k==='close') b.setAttribute('aria-disabled',String(value));
  }
  private get allowed():boolean { return !this.root.hidden && !this.root.classList.contains('rewind-closing'); }
  private start(e:PointerEvent,target:HTMLElement):void {
    if(!this.allowed) return;
    if(e.pointerType==='mouse' && e.button!==0) return;
    if(this.drag) { e.preventDefault();e.stopImmediatePropagation();return; }
    e.preventDefault();e.stopImmediatePropagation();
    this.hooks.interrupt();
    const onTrack=target===this.track,r=this.track.getBoundingClientRect();
    const offset=onTrack && e.target===this.handle ? e.clientX-(r.left+r.width*(1-this.ago/MAX)) : 0;
    this.drag={id:e.pointerId,target,starting:this.ago,x:e.clientX,onTrack,offset};
    try{target.setPointerCapture(e.pointerId);}catch{/* synthetic pointer */}
    if(onTrack)this.move(e);
  }
  private move(e:PointerEvent):void {
    const d=this.drag; if(!d||d.id!==e.pointerId||!this.allowed) return;
    e.preventDefault();e.stopImmediatePropagation();
    const r=this.track.getBoundingClientRect(); if(!r.width)return;
    const raw=d.onTrack? MAX*(1-(e.clientX-r.left-d.offset)/r.width) : d.starting-(e.clientX-d.x)*MAX/r.width;
    const side=raw<0?'right':raw>MAX?'left':null;
    if(side && side!==this.lastBoundary)this.hooks.boundary(side);
    if(!side && this.lastBoundary)this.message('');
    this.lastBoundary=side;
    this.hooks.manual(d.onTrack?stripAgo((e.clientX-r.left-d.offset)/r.width):slideAgo(d.starting,e.clientX-d.x,r.width));
  }
  private end(e:PointerEvent):void {
    const d=this.drag;if(!d||d.id!==e.pointerId)return;
    this.drag=null;this.lastBoundary=null;
    try{if(d.target.hasPointerCapture(e.pointerId))d.target.releasePointerCapture(e.pointerId);}catch{}
    e.stopImmediatePropagation();this.hooks.settle();
  }
  hide(restoreFocus=true):void {
    const d=this.drag;this.drag=null;
    if(d){try{if(d.target.hasPointerCapture(d.id))d.target.releasePointerCapture(d.id);}catch{}}
    this.root.hidden=true;
    document.body.classList.remove('rewind-active');
    if(restoreFocus) {
      const origin=this.origin?.isConnected?this.origin:document.querySelector<HTMLElement>('#ijak-context [data-action="rewind"]');
      origin?.focus({preventScroll:true});
    }
    this.origin=null;
  }
  dispose():void { this.hide(false);this.abort.abort();this.root.remove(); }
}
