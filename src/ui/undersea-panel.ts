import { bottomType, depthText, lowTideText, MODEL_NOTE, UNDERSEA, type DepthSample, type UnderseaFeatures } from '../play/undersea';
import type { DepthMark, DepthSaveResult } from './chart-depths';
import './undersea-panel.css';
import { UNDERSEA_T as T } from './texts';

export interface UnderseaPanelOptions {
  features: UnderseaFeatures;
  measure:()=>DepthSample|string;
  save:(sample:DepthSample)=>DepthSaveResult;
  openLook:()=>boolean;
  lookReason?:()=>string|null;
  onClose:()=>void;
  onChange:()=>void;
  reduceMotion:()=>boolean;
  toast:(message:string)=>void;
  measured?:(sample:DepthSample)=>void;
  onSaved?:(mark:DepthMark)=>void;
  canCapture?:(mark:DepthMark)=>boolean;
  capture?:(mark:DepthMark)=>void|Promise<void>;
  sound?:()=>void;
}
const make = <K extends keyof HTMLElementTagNameMap>(tag:K, cls='', value=''):HTMLElementTagNameMap[K] => {
  const n=document.createElement(tag); if(cls)n.className=cls; if(value)n.textContent=value; return n;
};
const action = (id:string, text:string, onClick:()=>void):HTMLButtonElement => {
  const b=make('button','btn',text); b.type='button';b.dataset.underseaAction=id;b.addEventListener('click',onClick);return b;
};

/** A single modal owns chooser and measurement. Escape, background and explicit closure
 * cancel the animation and release focus, without recording unfinished measurements. */
export class UnderseaPanel {
  readonly dialog=make('dialog','undersea-panel');
  private wrapper=make('div','undersea-main');
  private heading=make('h2');
  private body=make('div','undersea-content');
  private closeButton=action('close',T.close,()=>this.close());
  private revision=0;
  private frame=0;
  private finished=false;
  private opener:HTMLElement|null=null;
  private mark:DepthMark|null=null;
  constructor(private readonly opts:UnderseaPanelOptions) {
    this.dialog.id='underseaPanel'; this.heading.id='underseaHeading';
    this.dialog.setAttribute('aria-labelledby',this.heading.id);
    this.wrapper.append(this.heading,this.body,this.closeButton);this.dialog.append(this.wrapper);document.body.append(this.dialog);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});
    this.dialog.addEventListener('keydown',e=>{
      e.stopPropagation(); if(e.code==='Escape'||e.code==='KeyB'){e.preventDefault();this.close();}
    });
    this.dialog.addEventListener('click',e=>{if(e.target===this.dialog)this.close();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.close(false);});
  }
  get isOpen():boolean{return this.dialog.open;}
  private reset():void {
    this.revision++; if(this.frame)cancelAnimationFrame(this.frame); this.frame=0; this.finished=false;this.mark=null;this.body.replaceChildren();
  }
  close(restoreFocus=true):boolean {
    if(!this.dialog.open)return false;
    this.reset();this.dialog.close();const focus=this.opener;this.opener=null;
    this.opts.onClose();this.opts.onChange();if(restoreFocus)focus?.focus({preventScroll:true});return true;
  }
  toggle(trigger?:HTMLElement):boolean {
    if(this.isOpen){this.close();return true;}
    if(trigger)this.opener=trigger;
    const {depth,look}=this.opts.features;
    if(depth&&look){this.openMenu();return true;}
    if(depth){this.openMeasure();return true;}
    if(look)return this.look();
    return false;
  }
  private open(title:string):void {
    this.reset();this.heading.textContent=title;
    if(!this.dialog.open){this.opener??=document.activeElement instanceof HTMLElement?document.activeElement:null;this.dialog.showModal();}
    this.opts.onChange();
  }
  private report(message:string):void {
    if(!this.isOpen){this.opts.toast(message);return;}
    let notice=this.body.querySelector<HTMLElement>('.undersea-status');
    if(!notice){notice=make('p','undersea-status');notice.setAttribute('role','status');this.body.append(notice);}
    notice.textContent=message;
  }
  private look():boolean {
    const reason=this.opts.lookReason?.();
    if(reason){this.report(reason);return false;}
    this.close(false);return this.opts.openLook();
  }
  openMenu():void {
    const {depth,look}=this.opts.features;
    if(!depth&&!look)return;
    this.open(T.action);
    this.body.classList.add('undersea-menu');
    if(look){const b=action('look',T.chooseLook,()=>{this.look();});this.body.append(b);}
    if(depth)this.body.append(action('measure',T.chooseMeasure,()=>this.openMeasure()));
    (this.body.querySelector('button')??this.closeButton).focus();
  }
  openMeasure():void {
    if(!this.opts.features.depth)return;
    // Take the snapshot before acquiring the modal lock. A second measurement from
    // the menu uses the same blocked-UI exception as the measurement screen.
    const sample=this.opts.measure();
    if(typeof sample==='string'){this.report(sample);return;}
    this.open(T.measure);this.body.classList.remove('undersea-menu');
    const token=this.revision;
    const description=make('p','undersea-statement',T.lowering);description.setAttribute('role','status');
    const ruler=make('div','undersea-ruler');ruler.setAttribute('aria-hidden','true');
    const rope=make('div','undersea-rope');rope.append(make('span','undersea-plumb'));ruler.append(rope);
    const reading=make('p','undersea-reading',T.depth('0.0'));
    const particulars=make('div','undersea-particulars');particulars.hidden=true;
    const controls=make('div','undersea-controls');controls.hidden=true;
    const status=make('p','undersea-status');status.setAttribute('role','status');
    const note=make('p','undersea-note',MODEL_NOTE);
    this.body.append(description,ruler,reading,particulars,controls,status,note);
    const save=action('save',T.save,()=>{
      if(!this.finished||token!==this.revision)return;
      const r=this.opts.save(sample);
      if(r.status==='full'){status.textContent=T.full;return;}
      if(!r.mark){status.textContent=T.saveError;return;}
      this.mark=r.mark;
      status.textContent=r.status==='updated'?T.updateOK:T.saveOK;
      this.opts.onSaved?.(r.mark);
      if(this.opts.features.pair&&this.opts.canCapture?.(r.mark)&&!controls.querySelector('[data-undersea-action="capture"]')){
        status.textContent+=' '+T.capturePrompt;
        const capture=action('capture',T.capture,()=>{
          if(!this.mark||!this.opts.canCapture?.(this.mark))return;
          const m=this.mark;capture.disabled=true; this.close(false); void this.opts.capture?.(m);
        });controls.append(capture);
      }
    });
    controls.append(save,action('again',T.again,()=>this.openMeasure()));
    if(this.opts.features.look)controls.append(action('look',T.look,()=>{this.look();}));
    this.closeButton.focus({preventScroll:true});
    const depth=Number(depthText(sample.bottom,sample.water));
    const finish=()=>{
      if(token!==this.revision||!this.isOpen||this.finished)return;
      this.finished=true;description.textContent=T.lowered;
      rope.style.height='100%';reading.textContent=T.depth(depth.toFixed(1));
      particulars.append(make('p','',T.bottom(bottomType(sample.bottom))),
        make('p','',T.water(sample.water)),make('p','',lowTideText(sample.bottom)));
      if(sample.exposure)particulars.append(make('p','',T.exposure(sample.exposure)));
      particulars.hidden=false;controls.hidden=false;
      this.opts.sound?.();this.opts.measured?.(sample);
    };
    if(this.opts.reduceMotion()){finish();return;}
    const start=performance.now();
    const tick=(now:number)=>{
      if(token!==this.revision||!this.isOpen)return;
      const f=Math.max(0,Math.min(1,(now-start)/UNDERSEA.measureMs));
      rope.style.height=`${100*f}%`;reading.textContent=T.depth((depth*f).toFixed(1));
      if(f>=1){this.frame=0;finish();}else this.frame=requestAnimationFrame(tick);
    };this.frame=requestAnimationFrame(tick);
  }
}
