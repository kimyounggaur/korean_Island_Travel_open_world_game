import { DJ_ARCH_T } from '../ui/texts';
import { wasInkRecorded, type BeginActivity } from '../seaway/activity';
import type { MeokGeometry, MeokMeasure } from './meok-geometry';
import { meokRidgePath, type MeokArt } from './meok-art';
import type { MeokObservation } from './meok-observation';
import { newArchipelagoOperationId, type ArchipelagoRead, type ArchipelagoMemory, type ArchipelagoOperation, type ArchipelagoResult, type InkDraft } from './memory';

type ObservationFrame=Parameters<MeokObservation['update']>[0];
interface Options {
 geometry:MeokGeometry; observation:MeokObservation;
 read:()=>Promise<ArchipelagoRead>;
 save:(expected:ArchipelagoMemory,op:ArchipelagoOperation)=>Promise<ArchipelagoResult>;
 gameMinute:()=>number; modelRef:()=>string; terrainRev:string;
 canOpen:()=>boolean; lock:()=>void; changed:()=>void; notify:(text:string)=>void;
 beginInkRecord?:BeginActivity;
}
const make=(tag:string,label:string,cls='')=>{const n=document.createElement(tag);n.textContent=label;n.className=cls;return n;};
function button(label:string,click:()=>void){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=label;b.onclick=click;return b;}
function plot(c:HTMLCanvasElement,m:MeokMeasure|null,art?:MeokArt){const g=c.getContext('2d');if(!g)return;const {width:w,height:h}=c;
 g.fillStyle='#f5eedc';g.fillRect(0,0,w,h);g.fillStyle='#b7d4cf';const seaY=art?h*.05+(255-art.baseline)*h*.68/255:h*.75;g.fillRect(0,seaY,w,h-seaY);
 if(art){const path=meokRidgePath(art,w-24,h*.68);if(path){g.save();g.translate(12,h*.05);g.fillStyle='#263b40';g.fill(new Path2D(path));g.restore();}}
 else if(m){const left=Math.min(m.meok.min,m.deokjeok.min)-2,right=Math.max(m.meok.max,m.deokjeok.max)+2;
 const x=(a:number)=>w*(a-left)/Math.max(1,right-left);
 const segment=(name:string,min:number,max:number,y:number,color:string)=>{g.fillStyle=color;g.fillRect(x(min),y,Math.max(2,x(max)-x(min)),22);g.font='16px sans-serif';g.textAlign='center';g.fillText(name,(x(min)+x(max))/2,y-6);};
 segment(DJ_ARCH_T.cabin01,m.deokjeok.min,m.deokjeok.max,h*.27,'#6b8178');
 segment(DJ_ARCH_T.cabin03,m.meok.min,m.meok.max,h*.56,'#33464a');
 }else{g.fillStyle='#51686a';g.font='20px sans-serif';g.textAlign='center';g.fillText(DJ_ARCH_T.meokPanel01,w/2,h*.45);}
}
export class MeokPanel {
 private root=document.createElement('section');
 private diagram=document.createElement('canvas');
 private summary=make('div',DJ_ARCH_T.meokPanel02,'dj-observe-label');
 private action=button(DJ_ARCH_T.meokPanel03,()=>{void this.open();});
 private dialog=document.createElement('dialog');
 private opener:HTMLElement|null=null;
 private draft:InkDraft|null=null;
 private saveId='';
 private origin:Promise<ArchipelagoRead|null>|null=null;
 private read:ArchipelagoRead|null=null;
 private busy=false;
 private serial=0;
 private ready=false;
 private lastCandidate:unknown=null;
 private lastDisplay='';
 private collapsed=false;
 get isOpen(){return this.dialog.open;}
 get pending(){return !!this.draft||!!this.lastCandidate;}
 constructor(private o:Options){
  this.root.className='dj-observe';this.root.hidden=true;this.root.setAttribute('aria-label',DJ_ARCH_T.meokPanel04);
  this.diagram.width=240;this.diagram.height=180;this.diagram.setAttribute('aria-hidden','true');
  this.summary.setAttribute('role','status');const fold=button(DJ_ARCH_T.meokPanel05,()=>{this.collapsed=!this.collapsed;this.diagram.hidden=this.collapsed;fold.textContent=this.collapsed?DJ_ARCH_T.meokPanel06:DJ_ARCH_T.meokPanel05;});
  this.root.append(this.summary,this.diagram,fold,this.action);this.action.hidden=true;
  this.dialog.className='meok-dialog';this.dialog.setAttribute('aria-label',DJ_ARCH_T.meokPanel07);
  this.dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();if(!this.busy)this.close();}});
  this.dialog.addEventListener('cancel',e=>{e.preventDefault();if(!this.busy)this.close();});
  this.dialog.addEventListener('close',()=>{this.serial++;this.read=null;this.o.lock();});
  document.body.append(this.root,this.dialog);
 }
 update(frame:ObservationFrame){
  const s=this.o.observation.update(frame);
  this.ready=s.ready;
  if(s.candidate&&this.lastCandidate!==s.candidate){
   this.lastCandidate=s.candidate;
   const a=this.o.geometry.art(s.candidate);
   this.draft=a?{kind:'ink',...a,direction:s.candidate.direction,gameMinute:this.o.gameMinute(),waterMm:Math.round(s.candidate.water*1000),modelRef:this.o.modelRef(),terrainRev:this.o.terrainRev,frameRev:1}:null;
   this.saveId=newArchipelagoOperationId();
   this.origin=this.o.read().catch(()=>null);
  }else if(!s.candidate){this.lastCandidate=null;this.draft=null;this.origin=null;}
  this.root.hidden=this.isOpen||(!s.measure&&!s.candidate)||!frame.eligible;
  const msg=s.candidate?(this.draft?DJ_ARCH_T.meokPanel08:DJ_ARCH_T.meokPanel09):s.measure?(Math.abs(s.measure.gap)<=.3?DJ_ARCH_T.meokPanel10:s.measure.gap>0?DJ_ARCH_T.meokPanel11:DJ_ARCH_T.meokPanel12):DJ_ARCH_T.meokPanel01;
  if(this.summary.textContent!==msg)this.summary.textContent=msg;
  this.action.hidden=!s.candidate;this.action.disabled=!this.ready;
  const key=s.candidate?'capture:'+this.saveId:s.measure?String(Math.round(s.measure.gap*10)):'none';
  if(key!==this.lastDisplay){this.lastDisplay=key;plot(this.diagram,s.measure,this.draft??undefined);}
 }
 async open(){
  if(this.isOpen||!this.ready||!this.o.canOpen()||!this.lastCandidate)return;
  this.opener=document.activeElement as HTMLElement;this.dialog.showModal();this.o.lock();this.render(DJ_ARCH_T.meokPanel13);
  const serial=++this.serial;try{
    const origin=await this.origin;const read=await this.o.read();if(serial!==this.serial)return;
    if(!origin||origin.memory.generation!==read.memory.generation||origin.memory.epoch!==read.memory.epoch){
      this.read=null;this.render(DJ_ARCH_T.meokPanel14);return;
    }
    this.read=read;this.render();}
  catch{if(serial===this.serial)this.render(DJ_ARCH_T.meokPanel15);}
 }
 private render(message=''){
  this.dialog.replaceChildren(make('h2',DJ_ARCH_T.meokPanel16));
  const c=document.createElement('canvas');c.width=480;c.height=360;c.className='dj-paper';plot(c,null,this.draft??undefined);c.setAttribute('aria-label',DJ_ARCH_T.meokPanel17);this.dialog.append(c);
  const info=make('p',this.draft?(this.draft.direction==='join'?DJ_ARCH_T.cabin13:DJ_ARCH_T.cabin14):DJ_ARCH_T.meokPanel18);this.dialog.append(info);
  const status=make('p',message,'dj-status');status.setAttribute('role','status');this.dialog.append(status);
  const buttons=make('div','','dj-actions');
  const keep=button(DJ_ARCH_T.meokPanel19,()=>{void this.store();});keep.disabled=this.busy||!this.draft||!this.read?.writable;
  const again=button(DJ_ARCH_T.meokPanel20,()=>{this.discard(true);this.close();});again.disabled=this.busy;
  const later=button(DJ_ARCH_T.meokPanel21,()=>this.close());later.disabled=this.busy;buttons.append(keep,again,later);this.dialog.append(buttons);
 }
 async store(){
  if(!this.draft||!this.read||this.busy)return;
  const serial=this.serial;const expected=this.read.memory;const recorded=this.o.beginInkRecord?.();this.busy=true;this.render(DJ_ARCH_T.meokPanel22);
  try{const r=await this.o.save(expected,{id:this.saveId,action:'addInk',ink:this.draft});this.read=r;this.busy=false;
   if(r.memory.generation!==expected.generation||r.memory.epoch!==expected.epoch){this.read=null;if(serial===this.serial)this.render(DJ_ARCH_T.meokPanel23);return;}
   if(r.ok){if(wasInkRecorded(expected,r))recorded?.();this.discard(false);this.o.changed();if(serial===this.serial){this.close();this.o.notify(r.persisted===false?DJ_ARCH_T.meokTemporary:DJ_ARCH_T.meokSaved);}}
   else if(serial===this.serial){if(r.reason==='conflict')this.saveId=newArchipelagoOperationId();this.render(r.reason==='limit'?DJ_ARCH_T.meokPanel24:DJ_ARCH_T.meokPanel25);}
  }catch{this.busy=false;if(serial===this.serial)this.render(DJ_ARCH_T.meokPanel26);}
 }
 close(){if(this.busy)return;this.serial++;this.read=null;const opener=this.opener;this.opener=null;if(this.isOpen)this.dialog.close();this.o.lock();if(opener?.isConnected&&opener.getClientRects().length)opener.focus({preventScroll:true});else document.getElementById('view')?.focus({preventScroll:true});}
 discard(retry=false){if(retry)this.o.observation.retry();else this.o.observation.recorded();this.lastCandidate=null;this.draft=null;this.origin=null;this.ready=false;this.root.hidden=true;}
 interrupt(){this.o.observation.interrupt();this.ready=false;if(this.isOpen&&!this.busy)this.close();this.root.hidden=true;}
 dispose(){this.o.observation.interrupt();this.ready=false;this.busy=false;this.serial++;this.read=null;if(this.isOpen)this.dialog.close();this.opener=null;this.root.remove();this.dialog.remove();}
}
