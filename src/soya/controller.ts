import { SOYA_T_TEXT, SOYA_LAND_T as T } from '../ui/texts';
import './soya.css';
import type { PlaySession, ActKind } from '../play/session';
import type { Berth } from '../world/pier-plan';
import { inSoyaTidalSpur, soyaTidalSurface, type SoyaLayout } from './layout';
import type { TidalWalkWindow } from '../archipelago/tidal-walk';
import { translatedCampGround } from './life';
import { createCampPanel } from './camp-ui';
import { ACTION_LABELS, type SoyaEcology, type SoyaCandidate } from './ecology';
import { examplePage, compareSamples, getSample, pageCategories, deletionImpact, type SoyaMemory, type SoyaPage, type SoyaSample, type SoyaSampleInput } from './book';
import type { SoyaBook } from './memory';
import { createSeasonPanel, createStarPanel } from './life-ui';
import { soyaFixedFrame, soyaTargetPixel, sampleSoyaShoreline, visibleSoya } from './observe';

type Ref = {pageId:string;sampleId:string};
type Mode = 'talk'|'observe'|'review'|'book'|'compare'|'season'|'stars'|'camp'|'tidal';
export interface SoyaCameraPose {
  x:number; y:number; z:number; yaw:number; pitch:number; fov:number;
  frame:{left:number;top:number;width:number;height:number};
}
export interface SoyaTick {
  tide:number; clockText:string; hour:number; timeSec:number; actualSpeed:number;
  running:boolean; physicalInput:boolean;
  phase?:'high'|'low'|'falling'|'rising'; curvature?:number;
}
export interface SoyaDeps {
  layout:SoyaLayout|null; ecology:SoyaEcology|null; book:SoyaBook;
  ground(x:number,z:number):number; playing():boolean; blocked():boolean;
  syncLocks():void; toast(s:string):void; motionReduced():boolean; map():void;
  modelRef():string; photo?():void; tidalStatus?():TidalWalkWindow; mappedPractice?():boolean;
}
const D={x:601,z:86};
const YAW=-Math.PI/2+.09, PITCH=-11*Math.PI/180;
const LABEL:Record<string,string>={shorebird:SOYA_T_TEXT.controller_001,gull:SOYA_T_TEXT.controller_002,heron:SOYA_T_TEXT.controller_003,crab:SOYA_T_TEXT.controller_004,hermit:SOYA_T_TEXT.controller_005,starfish:SOYA_T_TEXT.controller_006,shoal:SOYA_T_TEXT.controller_007,butterfly:SOYA_T_TEXT.controller_008,dragonfly:SOYA_T_TEXT.controller_009,wildflower:SOYA_T_TEXT.controller_010};
const ACTION:Record<string,string>={...ACTION_LABELS,'three-toes':SOYA_T_TEXT.controller_011,look:SOYA_T_TEXT.controller_012,idle:SOYA_T_TEXT.controller_013,step3:SOYA_T_TEXT.controller_014,peck:SOYA_T_TEXT.controller_015,preen:SOYA_T_TEXT.controller_016,retreat:SOYA_T_TEXT.controller_017,lift:SOYA_T_TEXT.controller_018,glide:SOYA_T_TEXT.controller_019,land:SOYA_T_TEXT.controller_020,rock:SOYA_T_TEXT.controller_021,spread:SOYA_T_TEXT.controller_022,fly:SOYA_T_TEXT.controller_023,rest:SOYA_T_TEXT.controller_024,trace:SOYA_T_TEXT.controller_025};
const PHASE:Record<string,string>={high:SOYA_T_TEXT.controller_026,low:SOYA_T_TEXT.controller_027,rising:SOYA_T_TEXT.controller_028,falling:SOYA_T_TEXT.controller_029};
const SEASON:Record<string,string>={spring:SOYA_T_TEXT.controller_030,summer:SOYA_T_TEXT.controller_031,autumn:SOYA_T_TEXT.controller_032,winter:SOYA_T_TEXT.controller_033};
const EVIDENCE:Record<string,string>={direct:SOYA_T_TEXT.controller_034,track:SOYA_T_TEXT.controller_035,trace:SOYA_T_TEXT.controller_025};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',s=''):HTMLElementTagNameMap[K]=>{const n=document.createElement(tag);n.className=cls;n.textContent=s;return n;};
const btn=(s:string,fn:()=>void,cls='sy-btn')=>{const n=el('button',cls,s);n.type='button';n.addEventListener('click',fn);return n;};
const signed=(m:number)=>`${m<0?'':'+'}${(m/1000).toFixed(2)}m`;
const hhmm=(m:number)=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
const sampleTitle=(s:SoyaSample|SoyaSampleInput)=>s.evidence==='track'?SOYA_T_TEXT.book_002:s.evidence==='trace'?SOYA_T_TEXT.controller_036:`${LABEL[s.subject]??SOYA_T_TEXT.controller_037} · ${ACTION[s.action]??s.action}`;
function attrs(node:Element,values:Record<string,string|number>){for(const [k,v] of Object.entries(values))node.setAttribute(k,String(v));return node;}
function svgNode<K extends keyof SVGElementTagNameMap>(tag:K,values:Record<string,string|number>={}):SVGElementTagNameMap[K]{return attrs(document.createElementNS('http://www.w3.org/2000/svg',tag),values) as SVGElementTagNameMap[K];}
function lineSegments(y:readonly (number|null)[]):[number,number][][]{
  const result:[number,number][][]=[]; let last:[number,number][]=[];
  for(let i=0;i<y.length;i++){const v=y[i];if(v===null||!Number.isFinite(v)||(last.length&&Math.abs(last[last.length-1][1]-v)>72)){if(last.length)result.push(last);last=[];}if(v!==null&&Number.isFinite(v))last.push([i*960/32,v]);}
  if(last.length)result.push(last);return result;
}
function waterLayer(s:SoyaSample|SoyaSampleInput,dashed=false,fill=true){
  const g=svgNode('g');for(const points of lineSegments(s.waterlineY)){if(points.length<2)continue;
    const d=points.map(([x,y],i)=>`${i?'L':'M'}${x},${y}`).join(' ');
    if(fill)g.append(svgNode('path',{d:`M${points[0][0]},0 L${points[0][0]},${points[0][1]} ${d.replace(/^M[^ ]+ /,'')} L${points[points.length-1][0]},0 Z`,fill:'#9ACAD0',opacity:'.48'}));
    g.append(svgNode('path',{d,fill:'none',stroke:dashed?'#8E5D45':'#183E44','stroke-width':5,'stroke-dasharray':dashed?'14 12':'none','stroke-linecap':'round','stroke-linejoin':'round'}));}
  return g;
}
function marker(s:SoyaSample|SoyaSampleInput,ghost=false){
  const g=svgNode('g');if(!s.pointPx)return g;
  const [x,y]=s.pointPx; attrs(g,{transform:`translate(${x} ${y})`,opacity:ghost?'.8':'1'});
  if(ghost)g.append(svgNode('circle',{r:26,fill:'none',stroke:'#8E5D45','stroke-width':3,'stroke-dasharray':'6 5'}));
  if(s.evidence==='track')g.append(svgNode('path',{d:'M0 0 L13 12 M0 0 L-8 14 M0 0 L-19 2 M0 0 L3 -14',fill:'none',stroke:'#8E5D45','stroke-width':5,'stroke-linecap':'round'}));
  else if(s.evidence==='direct'&&['shorebird','gull','heron'].includes(s.subject)){
    g.append(svgNode('path',{d:'M-8 0V-22 M8 0V-22',stroke:'#8A5B35','stroke-width':3}),svgNode('ellipse',{cx:0,cy:-30,rx:27,ry:14,fill:'#F8F1D8',stroke:'#183E44','stroke-width':3}),svgNode('circle',{cx:21,cy:-43,r:11,fill:'#F8F1D8',stroke:'#183E44','stroke-width':3}),svgNode('path',{d:'M31 -44 L49 -41 L31 -38Z',fill:'#8A5B35'}),svgNode('circle',{cx:24,cy:-46,r:2.8,fill:'#183E44'}));
  }else g.append(svgNode('circle',{r:13,fill:'#E8C076',stroke:'#183E44','stroke-width':4}));
  return g;
}
function paperBase(){const g=svgNode('g');g.append(svgNode('rect',{width:960,height:720,fill:'#FFF5DA'}));for(const [x,y] of [[30,30],[930,30],[30,690]])g.append(svgNode('path',{d:`M${x-12} ${y}h24 M${x} ${y-12}v24`,stroke:'#7D9D9B','stroke-width':2,opacity:'.65'}));return g;}
export function drawing(s:SoyaSample|SoyaSampleInput){
 const svg=svgNode('svg',{viewBox:'0 0 960 720',role:'img','aria-label':`${sampleTitle(s)}, ${signed(s.heightMm)}, ${EVIDENCE[s.evidence]}`});svg.classList.add('sy-paper-svg'); svg.append(paperBase(),waterLayer(s),marker(s));return svg;
}
let nextClip=0;
function pairedDrawing(a:SoyaSample,b:SoyaSample){
 const id=`sy-comparison-${++nextClip}`, svg=svgNode('svg',{viewBox:'0 0 960 720',role:'img','aria-label':SOYA_T_TEXT.controller_038});
 svg.classList.add('sy-paper-svg'); const defs=svgNode('defs'), clip=svgNode('clipPath',{id}), rect=svgNode('rect',{width:480,height:720});clip.append(rect);defs.append(clip);svg.append(defs,paperBase(),waterLayer(a,true),marker(a,true));
 const bLayer=svgNode('g',{'clip-path':`url(#${id})`});bLayer.append(paperBase(),waterLayer(b),marker(b));svg.append(bLayer);
 const outlines=svgNode('g');outlines.append(waterLayer(a,true,false),waterLayer(b,false,false));svg.append(outlines);const divider=svgNode('line',{x1:480,y1:0,x2:480,y2:720,stroke:'#C26037','stroke-width':5});svg.append(divider);
 return {svg,set(value:number){const x=value*960/100;rect.setAttribute('width',String(x));divider.setAttribute('x1',String(x));divider.setAttribute('x2',String(x));divider.style.display=value>0&&value<100?'':'none';outlines.style.display=value>0&&value<100?'':'none';}};
}
/** Projection in the freely aimed, letterboxed binocular image. Stored cuts are projected by shoreline.ts instead. */
export function aimProjection(p:{x:number;y:number;z:number},cam:Pick<SoyaCameraPose,'x'|'y'|'z'|'yaw'|'pitch'|'fov'>):[number,number]|null{
 const dx=p.x-cam.x,dy=p.y-cam.y,dz=p.z-cam.z, f=dx*Math.sin(cam.yaw)+dz*Math.cos(cam.yaw),r=-dx*Math.cos(cam.yaw)+dz*Math.sin(cam.yaw);
 const depth=f*Math.cos(cam.pitch)+dy*Math.sin(cam.pitch),up=dy*Math.cos(cam.pitch)-f*Math.sin(cam.pitch);
 if(depth<=.02)return null;const k=360/Math.tan(cam.fov*Math.PI/360);const x=480+r*k/depth,y=360-up*k/depth;return x>=0&&x<960&&y>=0&&y<720?[x,y]:null;
}
export function observationFov(zoom:number){return 2*Math.atan(Math.tan(19*Math.PI/180)/zoom)*180/Math.PI;}
export class SoyaController {
 private mode:Mode|null=null;
 private readonly context=el('div','sy-context');
 private readonly dialog=el('dialog','sy-dialog');
 private readonly header=el('header','sy-header');
 private readonly title=el('h2'); private readonly content=el('div','sy-content'); private readonly notice=el('p','sy-notice');
 private readonly closeBtn=btn(SOYA_T_TEXT.controller_039,()=>this.cancel());
 private previousFocus:HTMLElement|null=null;
 private p:PlaySession|null=null; private data:SoyaTick|null=null;
 private enterTime=0; private ready=false; private nearbyTalk=false; private contextKey='';
 private zoom=1; private yaw=0; private pitch=0; private targetKey=''; private stableTargetTime=0; private stableId=''; private uiElapsed=0;
 private observationFrame:HTMLElement|null=null; private targetList:HTMLElement|null=null; private targetMarkers:HTMLElement|null=null; private liveWater:HTMLElement|null=null;
 private draftExpected:SoyaMemory|null=null; private draft:SoyaSampleInput|null=null; private draftRef:Ref|null=null; private request=0; private busy=false;
 private mappedPanel=false;
 private disposed=false; private away=0; private returning=false; private departed=false; private visitCount=0;
 private keyListener=(e:KeyboardEvent)=>this.keydown(e);
 private readonly unsubscribe:()=>void;
 private bookSummary:{epoch:number;generation:number;board:boolean;paper:boolean;pages:number};
 constructor(private readonly d:SoyaDeps){
  const memory=d.book.memory;this.bookSummary={epoch:memory.epoch,generation:memory.generation,board:!!memory.board,paper:memory.paper,pages:memory.pages.length};
  this.unsubscribe=d.book.onChange(()=>{const m=d.book.memory,old=this.bookSummary;this.bookSummary={epoch:m.epoch,generation:m.generation,board:!!m.board,paper:m.paper,pages:m.pages.length};if(m.epoch!==old.epoch||m.generation!==old.generation)this.reset();});
  this.context.id='soya-context';this.context.setAttribute('aria-label',SOYA_T_TEXT.controller_040);this.context.hidden=true;
  this.dialog.id='soya-panel';this.title.id='soya-title';this.dialog.setAttribute('aria-labelledby',this.title.id);
  this.header.append(this.title,this.closeBtn);this.notice.setAttribute('role','status');this.notice.setAttribute('aria-live','polite');this.dialog.append(this.header,this.content,this.notice);
  this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.cancel();});
  this.dialog.addEventListener('close',()=>{if(this.mode&&!this.dialog.open)this.cancel();});
  document.addEventListener('keydown',this.keyListener,true);document.body.append(this.context,this.dialog);
 }
 get isOpen(){return this.mode!==null&&this.dialog.open;}
 get freezeClock(){return this.isOpen&&(this.mode==='book'||this.mode==='compare'||this.mode==='stars'||this.mode==='season'||this.mode==='camp'||this.mode==='tidal');}
 get cameraPose():SoyaCameraPose|null{
  if(!this.isOpen||this.mode!=='observe'||!this.observationFrame)return null;
  const frame=this.observationFrame.getBoundingClientRect();if(!frame.width||!frame.height)return null;
  return {x:D.x,y:this.d.ground(D.x,D.z)+1.6,z:D.z,yaw:YAW+this.yaw,pitch:PITCH+this.pitch,fov:observationFov(this.zoom),frame:{left:frame.left,top:frame.top,width:frame.width,height:frame.height}};
 }
 state(){return {open:this.isOpen,mode:this.mode,ready:this.ready,zoom:this.zoom,visitCount:this.visitCount,paper:this.bookSummary.paper,pages:this.bookSummary.pages};}
 get hasField(){return !!this.d.layout&&!!this.d.ecology;}
 private safeRead(){return !this.d.blocked()&&this.d.playing()&&!!this.p&&!this.p.warnOn&&!this.p.missedOpen&&(this.p.mode==='walk'||Math.abs(this.p.boat.v)<=.1);}
 private fieldReady(){return this.safeRead()&&this.hasField&&!!this.p&&this.p.mode==='walk'&&this.p.walkSupport.kind==='ground'&&this.p.walkSupport.y-this.p.lv>.10;}
 private mappedPracticeReady(){return !this.hasField&&this.safeRead()&&this.d.mappedPractice?.()===true;}
 private near(point:{x:number;z:number}|undefined,r:number){return !!point&&!!this.p&&Math.hypot(this.p.pl.x-point.x,this.p.pl.z-point.z)<=r;}
 act(kind:ActKind|null,before:Berth|null,after:string|null):void{
  if(kind==='board'&&before?.pierId==='soya-test-pier'){this.departed=true;this.away=0;this.returning=false;this.cancel();}
  if(kind==='land'&&after==='soya-test-pier'){if(this.returning)this.visitCount++;else this.visitCount=Math.max(1,this.visitCount);this.departed=false;this.returning=false;this.away=0;
    this.d.toast(this.visitCount>1&&this.bookSummary.board?SOYA_T_TEXT.controller_041:SOYA_T_TEXT.controller_042);}
 }
 tick(p:PlaySession,dt:number,t:SoyaTick):void{
  if(this.disposed)return;this.p=p;this.data=t;
  const blocked=this.d.blocked()||p.warnOn||p.missedOpen||!this.d.playing();
  this.d.ecology?.tick({dt:Math.max(0,dt),tide:t.tide,player:p.mode==='walk'?{x:p.pl.x,z:p.pl.z,speed:blocked||this.isOpen?0:t.actualSpeed,running:!blocked&&!this.isOpen&&t.running,quiet:!t.physicalInput||this.isOpen}:null,active:this.hasField});
  if(this.departed&&p.mode==='boat'&&!this.returning){const away=Math.hypot(p.boat.x-518,p.boat.z-111)>=65&&t.actualSpeed>.1&&t.physicalInput&&!blocked;if(away)this.away+=dt;else this.away=0;if(this.away>=2)this.returning=true;}
  if(this.isOpen&&(blocked||(this.mappedPanel&&!this.mappedPracticeReady())||(this.mode==='observe'&&(!this.fieldReady()||!this.near(D,2.8))))){this.cancel();}
  const dry=!blocked&&this.fieldReady()&&p.evalAct()===null;
  if(dry&&this.near(D,this.ready?2.8:2.2)&&t.actualSpeed<=.1){this.enterTime+=dt;if(this.enterTime>=.35)this.ready=true;}else if(!this.isOpen){this.enterTime=0;this.ready=false;}
  this.nearbyTalk=!!this.d.layout&&dry&&this.near(this.d.layout.points.L,this.nearbyTalk?2.8:2.2);
  if(!this.isOpen){const actions:{label:string;run:()=>void}[]=[];
   if(this.ready)actions.push({label:SOYA_T_TEXT.controller_043,run:()=>this.openObserve()});
   if(this.nearbyTalk)actions.push({label:this.bookSummary.board?(this.visitCount>1?SOYA_T_TEXT.controller_044:SOYA_T_TEXT.controller_045):SOYA_T_TEXT.controller_046,run:()=>this.openTalk()});
   if(this.mappedPracticeReady()&&t.actualSpeed<=.1){
    actions.push({label:T.mappedBook,run:()=>this.openMappedBook()},{label:T.mappedStars,run:()=>this.openMappedStars()},{label:T.mappedCamp,run:()=>this.openMappedCamp()});
   }
   const extra=this.d.layout?.gameOnlyExtensions===true;
   if(extra&&dry&&this.near(this.d.layout?.points.C,.48)&&t.actualSpeed<=.1)actions.push({label:T.openCamp,run:()=>this.openCamp()});
   if(extra&&dry&&this.near(this.d.layout?.points.S,1.2)&&t.actualSpeed<=.1)actions.push({label:T.openStars,run:()=>this.openStars()});
   if(extra&&dry&&this.near(D,2.8)&&this.d.layout?.tidalSpur)actions.push({label:T.tidalGuide,run:()=>this.openTidal()});
   if(extra&&(!blocked||p.warnOn)&&!p.uiLock&&!p.missedOpen&&p.mode==='walk'&&p.walkSupport.kind==='ground'&&inSoyaTidalSpur(this.d.layout,p.pl.x,p.pl.z))actions.push({label:T.tidalRecall,run:()=>this.returnFromSpur()});
   if((this.ready||this.nearbyTalk)&&this.bookSummary.pages)actions.push({label:SOYA_T_TEXT.controller_047,run:()=>this.openBook()});
   const key=actions.map(a=>a.label).join('|');if(key!==this.contextKey){this.contextKey=key;this.context.replaceChildren(...actions.map(a=>btn(a.label,a.run,'sy-context-btn')));}this.context.hidden=!actions.length||(blocked&&!p.warnOn);
  }
  if(this.isOpen&&this.mode==='observe'){this.uiElapsed+=dt;if(this.uiElapsed>=.10){const elapsed=this.uiElapsed;this.uiElapsed=0;this.refreshObservation(elapsed);}}
 }
 private start(mode:Mode,title:string){
  if(this.disposed)return;const was=this.isOpen;this.mode=mode;this.title.textContent=title;this.closeBtn.textContent=mode==='observe'?SOYA_T_TEXT.controller_048:SOYA_T_TEXT.controller_039;this.dialog.dataset.mode=mode;this.content.replaceChildren();this.notice.textContent='';this.context.hidden=true;
  if(!was){this.previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;this.dialog.showModal();this.closeBtn.focus({preventScroll:true});}else if(!this.dialog.contains(document.activeElement))this.closeBtn.focus({preventScroll:true});
  this.d.syncLocks();
 }
 cancel(){
  if(!this.mode)return;this.request++;this.busy=false;this.mode=null;this.mappedPanel=false;this.draft=null;this.draftExpected=null;this.draftRef=null;this.observationFrame=null;this.targetList=null;this.targetMarkers=null;this.liveWater=null;this.targetKey='';this.stableId='';this.stableTargetTime=0;
  if(this.dialog.open)this.dialog.close();this.content.replaceChildren();this.d.syncLocks();if(this.previousFocus?.isConnected)this.previousFocus.focus({preventScroll:true});this.previousFocus=null;
 }
 reset(){this.cancel();this.d.ecology?.reset();this.enterTime=0;this.ready=false;this.nearbyTalk=false;this.away=0;this.departed=false;this.returning=false;this.visitCount=0;this.context.hidden=true;}
 dispose(){if(this.disposed)return;this.cancel();this.disposed=true;this.unsubscribe();document.removeEventListener('keydown',this.keyListener,true);this.context.remove();this.dialog.remove();}
 private keydown(e:KeyboardEvent){if(!this.isOpen)return;if(e.code==='Escape'){if(e.isComposing)return;e.preventDefault();e.stopImmediatePropagation();this.cancel();return;}
  if(e.code==='Tab'||e.code==='Enter'||e.code==='Space'){e.stopImmediatePropagation();return;}
  // Native range/select arrow controls remain usable; game handlers do not receive input.
  if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement){e.stopImmediatePropagation();return;}
  e.stopImmediatePropagation();if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD','KeyF','KeyV','KeyJ','KeyM','KeyC','KeyT','KeyX','KeyE'].includes(e.code))e.preventDefault();
  if(this.mode==='observe'){if(e.code==='ArrowLeft')this.aim(-5,0);if(e.code==='ArrowRight')this.aim(5,0);if(e.code==='ArrowUp')this.aim(0,4);if(e.code==='ArrowDown')this.aim(0,-4);}
 }
 private openTalk(){if(!this.nearbyTalk||!this.fieldReady())return;this.start('talk',SOYA_T_TEXT.controller_049);const board=this.d.book.memory.board;
  this.content.append(el('p','sy-quote',board?SOYA_T_TEXT.controller_050:SOYA_T_TEXT.controller_051),el('p','sy-muted',SOYA_T_TEXT.controller_052));
  if(board)this.content.append(btn(SOYA_T_TEXT.controller_045,()=>this.openBook(board,true),'sy-btn sy-primary'));
  if(!this.d.book.memory.paper)this.content.append(btn(SOYA_T_TEXT.controller_053,()=>void this.takePaper(),'sy-btn sy-primary'));
  this.content.append(btn(SOYA_T_TEXT.controller_054,()=>this.cancel()));
 }
 private async takePaper(){if(this.busy)return;const n=++this.request;this.busy=true;try{const result=await this.d.book.updateSettings({paper:true});if(n!==this.request||!this.isOpen)return;if(result.status==='updated'){this.notice.textContent=result.persisted?SOYA_T_TEXT.controller_055:SOYA_T_TEXT.controller_056;}else this.notice.textContent=SOYA_T_TEXT.controller_057;}finally{if(n===this.request)this.busy=false;}}
 private openObserve(){if(!this.ready||!this.fieldReady()||!this.d.ecology)return;this.zoom=1;this.yaw=0;this.pitch=0;this.targetKey='';this.stableTargetTime=0;this.stableId='';this.draft=null;this.draftRef=null;this.start('observe',SOYA_T_TEXT.controller_058);
  const controls=el('div','sy-ob-controls');this.liveWater=el('p','sy-muted');const zoomRow=el('div','sy-row');zoomRow.setAttribute('aria-label',SOYA_T_TEXT.controller_059);
  for(const zoom of [1,2,4]){const b=btn(`${zoom}${SOYA_T_TEXT.controller_060}`,()=>{this.zoom=zoom;for(const c of zoomRow.querySelectorAll('button'))c.setAttribute('aria-pressed',String(c===b));this.targetKey='';this.refreshObservation(0);});b.setAttribute('aria-pressed',String(zoom===1));zoomRow.append(b);}
  controls.append(this.liveWater,zoomRow,el('p','sy-muted',SOYA_T_TEXT.controller_061));
  const area=el('div','sy-ob-area');this.observationFrame=el('div','sy-ob-frame');this.observationFrame.setAttribute('aria-label',SOYA_T_TEXT.controller_062);this.targetMarkers=el('div','sy-target-markers');this.observationFrame.append(el('div','sy-reticle'),this.targetMarkers);area.append(this.observationFrame);
  let pointer:number|null=null,lastX=0,lastY=0;this.observationFrame.addEventListener('pointerdown',e=>{if(e.target instanceof HTMLButtonElement)return;pointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;this.observationFrame?.setPointerCapture(pointer);});this.observationFrame.addEventListener('pointermove',e=>{if(e.pointerId!==pointer)return;this.aim((lastX-e.clientX)*.18,(e.clientY-lastY)*.18);lastX=e.clientX;lastY=e.clientY;});for(const ev of ['pointerup','pointercancel','lostpointercapture'])this.observationFrame.addEventListener(ev,()=>{pointer=null;});
  const nav=el('div','sy-ob-nav');nav.append(btn(SOYA_T_TEXT.controller_063,()=>{this.yaw=0;this.pitch=0;this.targetKey='';this.refreshObservation(0);}),btn(SOYA_T_TEXT.controller_064,()=>this.aim(-5,0)),btn(SOYA_T_TEXT.controller_065,()=>this.aim(5,0)),btn(SOYA_T_TEXT.controller_066,()=>this.aim(0,4)),btn(SOYA_T_TEXT.controller_067,()=>this.aim(0,-4)));
  this.targetList=el('div','sy-target-list');this.targetList.setAttribute('aria-label',SOYA_T_TEXT.controller_068);const list=el('section','sy-ob-list');list.append(el('h3','',SOYA_T_TEXT.controller_068),this.targetList);if(this.d.photo)list.append(btn(SOYA_T_TEXT.controller_069,()=>{this.cancel();this.d.toast(SOYA_T_TEXT.controller_070);this.d.photo?.();}));
  this.content.append(controls,area,nav,list);this.refreshObservation(0);if(!this.d.book.memory.paper)this.notice.textContent=SOYA_T_TEXT.controller_071;
 }
 private aim(dx:number,dy:number){this.yaw=Math.max(-28,Math.min(28,this.yaw*180/Math.PI+dx))*Math.PI/180;this.pitch=Math.max(-18,Math.min(12,this.pitch*180/Math.PI+dy))*Math.PI/180;this.targetKey='';this.refreshObservation(0);}
 private visibleCandidates(){const cam=this.cameraPose;if(!cam)return [] as {c:SoyaCandidate;px:[number,number]|null}[];const all=this.d.ecology?.candidates()??[];const inView=all.filter(c=>c.evidence!=='trace'&&visibleSoya(cam,c,this.d.ground)).map(c=>({c,px:aimProjection(c,cam)})).filter(a=>a.px!==null);inView.sort((a,b)=>Math.hypot((a.px?.[0]??0)-480,(a.px?.[1]??0)-360)-Math.hypot((b.px?.[0]??0)-480,(b.px?.[1]??0)-360));if(inView.length&&inView.some(v=>v.c.subject==='shorebird'))return inView;
  // A board is an explanatory fallback, never a direct sighting. A zoomed-away target requires re-centring.
  const trace=this.zoom===1&&Math.abs(this.yaw)<.001&&Math.abs(this.pitch)<.001?all.filter(c=>c.evidence==='trace').map(c=>({c,px:null})):[];return [...inView,...trace];
 }
 private refreshObservation(dt:number){if(!this.targetList||!this.targetMarkers)return;const list=this.visibleCandidates();const nearest=list[0];if(nearest?.c.id===this.stableId)this.stableTargetTime+=dt;else{this.stableId=nearest?.c.id??'';this.stableTargetTime=0;}
  if(this.liveWater&&this.data)this.liveWater.textContent=`${this.data.clockText} · ${signed(Math.round(this.data.tide*1000))}`;
  const key=list.map(({c})=>`${c.id}:${c.action}`).join('|');if(key!==this.targetKey){this.targetKey=key;this.targetList.replaceChildren();for(const {c,px} of list){const b=btn(`${px?(px[0]<480?SOYA_T_TEXT.controller_072:SOYA_T_TEXT.controller_073):''}${c.label} · ${EVIDENCE[c.evidence]}`,()=>this.select(c.id));this.targetList.append(b);}if(!list.length)this.targetList.append(el('p','sy-muted',SOYA_T_TEXT.controller_074));}
  const present=new Set(list.filter(v=>v.px).map(v=>v.c.id));for(const old of Array.from(this.targetMarkers.querySelectorAll<HTMLButtonElement>('button')))if(!present.has(old.dataset.candidate??''))old.remove();for(const {c,px} of list){if(!px)continue;let b=Array.from(this.targetMarkers.querySelectorAll<HTMLButtonElement>('button')).find(button=>button.dataset.candidate===c.id);if(!b){b=btn('',()=>this.select(c.id),'sy-target');b.dataset.candidate=c.id;this.targetMarkers.append(b);}b.style.left=`${px[0]/9.6}%`;b.style.top=`${px[1]/7.2}%`;b.title=c.label;b.setAttribute('aria-label',c.label);b.tabIndex=-1;b.classList.toggle('sy-target-steady',c.id===this.stableId&&this.stableTargetTime>=.35);}
 }
 private select(id:string){if(this.mode!=='observe'||!this.fieldReady()||!this.data||!this.p)return;const item=this.visibleCandidates().find(v=>v.c.id===id);if(!item)return;const c=item.c;const data=this.data;const base=soyaFixedFrame(this.d.ground);const point=c.evidence==='trace'?null:soyaTargetPixel(base,c,this.d.ground,data.tide);
  if(c.evidence!=='trace'&&!point){this.notice.textContent=SOYA_T_TEXT.controller_075;return;}
  const tide=data.tide, rate=this.p.rt;this.draftExpected=this.d.book.memory;
  this.draft={topic:c.subject==='shorebird'?'shore':c.subject,site:'soya-west-deck',frameRev:1,terrainRev:'dj-test-1',modelRef:this.d.modelRef(),subject:c.subject,evidence:c.evidence,action:c.evidence==='trace'?'trace-board':c.action,spot:c.evidence==='trace'?null:(c.spot??`${c.subject}-site`),pointPx:point,season:this.d.book.memory.season,clockMinute:Math.max(0,Math.min(1439,Math.floor(data.hour*60))),heightMm:Math.round(tide*1000),rateMmH:Math.round(rate*1000),phase:data.phase??(rate>.12?'rising':rate<-.12?'falling':(data.curvature??-tide)<0?'high':'low'),waterlineY:sampleSoyaShoreline(base,this.d.ground,tide).waterlineY};
  this.start('review',SOYA_T_TEXT.controller_076);this.content.append(drawing(this.draft),el('p','sy-quote',sampleTitle(this.draft)),el('p','sy-muted',SOYA_T_TEXT.controller_077),btn(SOYA_T_TEXT.controller_078,()=>void this.record(),'sy-btn sy-primary'),btn(SOYA_T_TEXT.controller_079,()=>this.openObserve()));
 }
 private async record(){if(!this.draft||this.busy||!this.fieldReady())return;const draft=this.draft,n=++this.request;this.busy=true;const action=Array.from(this.content.querySelectorAll('button')).find(b=>b.textContent===SOYA_T_TEXT.controller_078);if(action)action.disabled=true;
  try{const r=await this.d.book.save(draft,this.draftExpected??this.d.book.memory);if(n!==this.request||!this.isOpen||this.mode!=='review')return;
   if(r.status==='added'||r.status==='duplicate'){this.draftRef=r.ref??null;if(this.draftRef){this.openBook(this.draftRef,true);this.notice.textContent=r.status==='duplicate'?SOYA_T_TEXT.controller_080:r.persisted?SOYA_T_TEXT.controller_081:SOYA_T_TEXT.controller_082;}}
   else {if(r.status==='full')this.offerReplacement(draft);this.notice.textContent=r.status==='full'?SOYA_T_TEXT.controller_083:r.status==='conflict'?SOYA_T_TEXT.controller_084:r.status==='readonly'?SOYA_T_TEXT.controller_085:SOYA_T_TEXT.controller_086;}
  }finally{if(n===this.request){this.busy=false;if(action)action.disabled=false;}}
 }
 private offerReplacement(draft:SoyaSampleInput){
  if(this.content.querySelector('.sy-replace'))return;const mem=this.d.book.memory;const matching=mem.pages.find(p=>p.topic===draft.topic&&p.site===draft.site&&p.frameRev===draft.frameRev&&p.terrainRev===draft.terrainRev&&p.modelRef===draft.modelRef);const choices=matching?.samples.length===8?[matching]:mem.pages.filter(p=>p.samples.length===1);const box=el('div','sy-detail-box sy-replace');box.append(el('h3','',SOYA_T_TEXT.controller_087),el('p','sy-muted',SOYA_T_TEXT.controller_088));
  for(const p of choices)for(const s of p.samples){const ref={pageId:p.pageId,sampleId:s.sampleId};const impact=deletionImpact(mem,ref);if(impact.first&&!impact.last||impact.board||impact.pair)continue;box.append(btn(`${p.title??sampleTitle(s)} · ${hhmm(s.clockMinute)}${SOYA_T_TEXT.controller_089}`,()=>void this.replaceCut(draft,ref,mem)));}
  if(box.querySelectorAll('button').length===0)box.append(el('p','sy-muted',SOYA_T_TEXT.controller_090));box.append(btn(SOYA_T_TEXT.controller_091,()=>this.openBook(undefined,true)));this.content.append(box);
 }
 private async replaceCut(draft:SoyaSampleInput,ref:Ref,expected:SoyaMemory){if(this.busy||!this.fieldReady())return;this.busy=true;const n=++this.request;try{const r=await this.d.book.replace(draft,ref,expected);if(n!==this.request||!this.isOpen)return;if((r.status==='added'||r.status==='duplicate')&&r.ref){this.openBook(r.ref,true);this.notice.textContent=SOYA_T_TEXT.controller_092;}else this.notice.textContent=SOYA_T_TEXT.controller_093;}finally{if(n===this.request)this.busy=false;}}
 private memoryText(){return this.d.book.writable?(this.d.book.persistent?'':SOYA_T_TEXT.controller_094):SOYA_T_TEXT.controller_085;}
 /** Called after the ordinary journal sheet closes, never from an automatic landing. */
 openBook(ref?:Ref,internal=false){if(!internal&&!this.safeRead())return;if(this.disposed||this.d.blocked()||this.p?.warnOn||this.p?.missedOpen)return;
  const mem=this.d.book.memory;const picked=ref?getSample(mem,ref):null;const page=picked?.page??mem.pages[mem.pages.length-1];const sample=picked?.sample??page?.samples[page.samples.length-1];this.start('book',SOYA_T_TEXT.controller_095);
  if(!page||!sample){this.content.append(el('p','sy-quote',SOYA_T_TEXT.controller_096),el('p','sy-muted',this.hasField?SOYA_T_TEXT.controller_097:SOYA_T_TEXT.controller_098),btn(SOYA_T_TEXT.controller_099,()=>this.openExample(),'sy-btn sy-primary'),btn(SOYA_T_TEXT.controller_100,()=>{this.cancel();this.d.map();}));}
  else{
   const actual={pageId:page.pageId,sampleId:sample.sampleId};const displayed=mem.board?.pageId===actual.pageId&&mem.board?.sampleId===actual.sampleId;
   const panel=el('div','sy-book-spread');const fig=el('div','sy-drawing');fig.append(drawing(sample));const meta=el('div','sy-book-meta');meta.append(el('h3','',page.title??sampleTitle(sample)),el('p','sy-quote',sampleTitle(sample)),el('p','',`${hhmm(sample.clockMinute)} · ${signed(sample.heightMm)} · ${SEASON[sample.season]??sample.season}`),el('p','sy-muted',`${EVIDENCE[sample.evidence]} · ${PHASE[sample.phase]}${displayed?SOYA_T_TEXT.controller_101:''}`),el('p','sy-muted',sample.evidence==='direct'?SOYA_T_TEXT.controller_102:sample.evidence==='track'?SOYA_T_TEXT.controller_103:SOYA_T_TEXT.controller_104));panel.append(fig,meta);this.content.append(panel);
   if(page.samples.length>1){const cuts=el('div','sy-row');cuts.setAttribute('aria-label',SOYA_T_TEXT.controller_105);for(const cut of page.samples){const b=btn(`${hhmm(cut.clockMinute)} · ${ACTION[cut.action]??cut.action}`,()=>this.openBook({pageId:page.pageId,sampleId:cut.sampleId},true));b.setAttribute('aria-pressed',String(cut.sampleId===sample.sampleId));cuts.append(b);}this.content.append(cuts);}
   const row=el('div','sy-row');row.append(btn(displayed?SOYA_T_TEXT.controller_106:SOYA_T_TEXT.controller_107,()=>void this.changeBoard(displayed?null:actual,mem),`sy-btn${displayed?'':' sy-primary'}`),btn(SOYA_T_TEXT.controller_108,()=>this.details(page,sample)),btn(page.samples.length>1||mem.pages.length>1?SOYA_T_TEXT.controller_109:SOYA_T_TEXT.controller_110,()=>this.chooseCompare(page,sample)),btn(SOYA_T_TEXT.controller_111,()=>this.confirmDelete(actual)));this.content.append(row);const more=el('details','sy-details');more.append(el('summary','',SOYA_T_TEXT.controller_112));const categories=[SOYA_T_TEXT.book_006,SOYA_T_TEXT.book_007,SOYA_T_TEXT.book_008,SOYA_T_TEXT.book_009,SOYA_T_TEXT.book_010,SOYA_T_TEXT.book_005,SOYA_T_TEXT.book_011];for(const name of categories){const pages=mem.pages.filter(p=>pageCategories(p).includes(name));if(!pages.length)continue;const group=el('section','sy-book-group');group.append(el('h3','',name));for(const pr of pages){const recent=pr.samples[pr.samples.length-1];group.append(btn(pr.title??sampleTitle(recent),()=>this.openBook({pageId:pr.pageId,sampleId:recent.sampleId},true)));}more.append(group);}this.content.append(more);
  }
  const footer=el('div','sy-row');if(this.hasField)footer.append(btn(SOYA_T_TEXT.controller_113,()=>this.openStars()),btn(SOYA_T_TEXT.controller_114,()=>this.openSeason()));footer.append(btn(SOYA_T_TEXT.controller_115,()=>this.openExample()));this.content.append(footer,el('p','sy-muted',SOYA_T_TEXT.controller_116));this.notice.textContent=this.memoryText();
 }
 private details(page:SoyaPage,sample:SoyaSample){const info=el('div','sy-detail-box');info.append(el('p','',`${SOYA_T_TEXT.controller_117}${EVIDENCE[sample.evidence]} · ${LABEL[sample.subject]} · ${ACTION[sample.action]??sample.action}`),el('p','',`${SOYA_T_TEXT.controller_118}${page.frameRev} · ${page.terrainRev} · ${signed(sample.heightMm)}`),el('p','',sample.waterlineY.filter(n=>n!==null).length<8?SOYA_T_TEXT.controller_119:SOYA_T_TEXT.controller_120));const b=btn(SOYA_T_TEXT.controller_039,()=>info.remove());info.append(b);this.content.append(info);b.focus();}
 private async changeBoard(ref:Ref|null,expected:SoyaMemory){if(this.busy||!this.d.book.writable)return;this.busy=true;const n=++this.request;try{const r=await this.d.book.setBoard(ref,expected);if(n!==this.request||!this.isOpen)return;if(r.status==='updated'){this.openBook(ref??undefined,true);this.notice.textContent=r.persisted?(ref?SOYA_T_TEXT.controller_121:SOYA_T_TEXT.controller_122):SOYA_T_TEXT.controller_123;}else this.notice.textContent=SOYA_T_TEXT.controller_124;}finally{if(n===this.request)this.busy=false;}}
 private confirmDelete(ref:Ref){if(this.busy||!this.d.book.writable)return;const mem=this.d.book.memory;const impact=deletionImpact(mem,ref);const selected=getSample(mem,ref);if(!selected)return;const box=el('div','sy-detail-box');box.append(el('h3','',SOYA_T_TEXT.controller_125),el('p','',`${sampleTitle(selected.sample)}${impact.board?SOYA_T_TEXT.controller_126:''}${impact.pair?SOYA_T_TEXT.controller_127:''}${impact.last?SOYA_T_TEXT.controller_128:''}`),el('p','sy-muted',SOYA_T_TEXT.controller_129));
  const no=btn(SOYA_T_TEXT.controller_130,()=>box.remove());const yes=btn(SOYA_T_TEXT.controller_131,()=>void this.deleteRef(ref,mem),'sy-btn sy-primary');box.append(no,yes);this.content.append(box);no.focus();}
 private async deleteRef(ref:Ref,expected:SoyaMemory){if(this.busy)return;this.busy=true;const n=++this.request;try{const r=await this.d.book.deleteSample(ref,expected);if(n!==this.request||!this.isOpen)return;if(r.status==='updated'){this.openBook(undefined,true);this.notice.textContent=SOYA_T_TEXT.controller_132;}else this.notice.textContent=SOYA_T_TEXT.controller_133;}finally{if(n===this.request)this.busy=false;}}
 private openExample(){if(!this.isOpen&&!this.safeRead())return;const ex=examplePage();this.openCompare(ex,ex.samples[0],ex,ex.samples[1]);}
 private chooseCompare(page:SoyaPage,sample:SoyaSample){const mem=this.d.book.memory;const choices=mem.pages.flatMap(p=>p.samples.filter(s=>p.pageId!==page.pageId||s.sampleId!==sample.sampleId).map(s=>({p,s})));if(!choices.length){const ex=examplePage();this.openCompare(page,sample,ex,ex.samples[1]);return;}
  const preferred=page.pair?.find(id=>id!==sample.sampleId);const first=page.samples.find(s=>s.sampleId===preferred);const box=el('div','sy-detail-box');box.append(el('h3','',SOYA_T_TEXT.controller_134));if(first)box.append(btn(SOYA_T_TEXT.controller_135,()=>this.openCompare(page,sample,page,first),'sy-btn sy-primary'));
  for(const {p,s} of choices){box.append(btn(`${p.title??sampleTitle(s)} · ${hhmm(s.clockMinute)} · ${signed(s.heightMm)}`,()=>this.openCompare(page,sample,p,s)));}this.content.append(box);box.querySelector('button')?.focus();
 }
 private openCompare(pa:SoyaPage,a:SoyaSample,pb:SoyaPage,b:SoyaSample){if(this.d.blocked()||this.p?.warnOn||this.p?.missedOpen)return;
  // Time order for display only. Journal IDs and the selected pair are untouched.
  if(pa.pageId===pb.pageId&&pa.samples.indexOf(a)>pb.samples.indexOf(b)){[a,b]=[b,a];[pa,pb]=[pb,pa];}
  const comparison=compareSamples(pa,a,pb,b);if(comparison.mode==='single'){this.openBook({pageId:pa.pageId,sampleId:a.sampleId},true);return;}
  this.start('compare',SOYA_T_TEXT.controller_109);if(comparison.practice)this.content.append(el('p','sy-example',SOYA_T_TEXT.controller_136));
  const stats=el('div','sy-compare-stats');stats.append(el('p','',SOYA_T_TEXT.controller_137+hhmm(a.clockMinute)+' · '+signed(a.heightMm)),el('p','',SOYA_T_TEXT.controller_138+hhmm(b.clockMinute)+' · '+signed(b.heightMm)));this.content.append(stats);
  const summary=el('p','sy-compare-summary',comparison.mode==='parallel'?SOYA_T_TEXT.controller_139:comparison.recommend?`${SOYA_T_TEXT.controller_140}${(comparison.deltaMm/1000).toFixed(2)}${SOYA_T_TEXT.controller_141}${comparison.spotChanged?SOYA_T_TEXT.controller_142:''}`:SOYA_T_TEXT.controller_143);this.content.append(summary);
  const visual=el('div','sy-comparison');this.content.append(visual);
  const sideBySide=()=>{const pair=el('div','sy-pair');pair.append(drawing(a),drawing(b));visual.replaceChildren(pair);};
  const controls=el('div','sy-compare-controls');this.content.append(controls);
  const overlay=()=>{const art=pairedDrawing(a,b);const slider=el('input');slider.type='range';slider.min='0';slider.max='100';slider.step='5';slider.value='50';slider.setAttribute('aria-label',SOYA_T_TEXT.controller_144);const readout=el('p','sy-muted');const set=(v:number)=>{slider.value=String(v);art.set(v);const label=`${SOYA_T_TEXT.controller_145}${v}${SOYA_T_TEXT.controller_146}${100-v}${SOYA_T_TEXT.controller_147}`;readout.textContent=label;slider.setAttribute('aria-valuetext',label);};slider.addEventListener('input',()=>set(Number(slider.value)));const r=el('div','sy-row');r.append(btn(SOYA_T_TEXT.controller_148,()=>set(0)),btn(SOYA_T_TEXT.controller_149,()=>set(50)),btn(SOYA_T_TEXT.controller_150,()=>set(100)));visual.replaceChildren(art.svg,slider,readout,r);set(50);};
  const section=()=>{visual.replaceChildren(el('p','sy-muted',SOYA_T_TEXT.controller_151),this.sectionDrawing(a,b,'F'),this.sectionDrawing(a,b,'B'));};
  if(comparison.mode==='overlay'){if(comparison.sectionFirst)section();else overlay();controls.append(btn(SOYA_T_TEXT.controller_109,overlay),btn(SOYA_T_TEXT.controller_152,section),btn(SOYA_T_TEXT.controller_153,sideBySide));}
  else sideBySide();
  if(!comparison.practice&&pa.pageId===pb.pageId&&comparison.mode==='overlay'){controls.append(btn(SOYA_T_TEXT.controller_154,()=>void this.storePair({pageId:pa.pageId,sampleId:a.sampleId},{pageId:pb.pageId,sampleId:b.sampleId})));}
  controls.append(btn(SOYA_T_TEXT.controller_155,()=>this.openBook(pa.pageId==='example'?undefined:{pageId:pa.pageId,sampleId:a.sampleId},true)));
  this.content.append(el('p','sy-muted',SOYA_T_TEXT.controller_156));
 }
 private sectionDrawing(a:SoyaSample,b:SoyaSample,spot:'F'|'B'){
  const target=spot==='F'?{x:590,z:86}:{x:580,z:90};const dist=Math.hypot(target.x-D.x,target.z-D.z);const height=a.heightMm/1000,high=b.heightMm/1000;const y0=Math.min(height,high,-6),y1=Math.max(height,high,10);const mapY=(y:number)=>210-(y-y0)/(y1-y0)*165;const row=el('div','sy-section');row.append(el('h3','',`${spot==='F'?SOYA_T_TEXT.controller_158:SOYA_T_TEXT.controller_159}${SOYA_T_TEXT.controller_157}`));
  const svg=svgNode('svg',{viewBox:'0 0 960 240',role:'img','aria-label':`${SOYA_T_TEXT.controller_160}${spot}${SOYA_T_TEXT.controller_161}`});svg.classList.add('sy-section-svg');svg.append(svgNode('rect',{width:960,height:240,fill:'#FFF5DA'}));
  // Same terrain revision and sampled test area only. No claim of a surveyed topography.
  const terrain:number[]=[];for(let m=0;m<=160;m+=2)terrain.push(this.d.ground(D.x+(target.x-D.x)*m/dist,D.z+(target.z-D.z)*m/dist));const valid=terrain.every(Number.isFinite)&&this.hasField;
  if(valid){const d=terrain.map((v,i)=>`${i?'L':'M'}${20+i*11.5},${mapY(v)}`).join(' ');svg.append(svgNode('path',{d:`${d} L940,220 L20,220Z`,fill:'#DCC5A0',stroke:'#98765B','stroke-width':2}));}
  const line=(value:number,dash:boolean)=>svgNode('line',{x1:20,y1:mapY(value),x2:940,y2:mapY(value),stroke:dash?'#8E5D45':'#183E44','stroke-width':4,'stroke-dasharray':dash?'12 9':'none'});svg.append(line(height,true),line(high,false));const ground=spot==='F'?4.762:2.778;const xx=20+dist*920/160;svg.append(svgNode('line',{x1:xx,y1:mapY(ground),x2:xx,y2:220,stroke:'#98765B','stroke-width':2,'stroke-dasharray':'4 4'}),svgNode('circle',{cx:xx,cy:mapY(ground),r:7,fill:'#B46B3B'}));row.append(svg,el('p','sy-muted',`${spot}${SOYA_T_TEXT.controller_162}${ground.toFixed(2)}${SOYA_T_TEXT.controller_163}${ground-height>=.10?SOYA_T_TEXT.controller_165:ground-height<=-.05?SOYA_T_TEXT.controller_166:SOYA_T_TEXT.controller_167}${SOYA_T_TEXT.controller_164}${ground-high>=.10?SOYA_T_TEXT.controller_165:ground-high<=-.05?SOYA_T_TEXT.controller_166:SOYA_T_TEXT.controller_167}`));return row;
 }
 private async storePair(a:Ref,b:Ref){if(this.busy)return;this.busy=true;const n=++this.request;try{const r=await this.d.book.setPair(a,b);if(n===this.request&&this.isOpen)this.notice.textContent=r.status==='updated'?(r.persisted?SOYA_T_TEXT.controller_168:SOYA_T_TEXT.controller_169):SOYA_T_TEXT.controller_170;}finally{if(n===this.request)this.busy=false;}}
 private openMappedBook(){if(!this.mappedPracticeReady())return;this.mappedPanel=true;this.openBook();}
 private openMappedStars(){if(!this.mappedPracticeReady())return;this.mappedPanel=true;this.openStars();}
 private openMappedCamp(){
  if(!this.mappedPracticeReady())return;
  this.mappedPanel=true;this.start('camp',T.mappedCampTitle);
  this.content.append(createCampPanel({initial:this.d.book.memory.camp,ground:()=>6,rehearsal:true,apply:async()=>false,close:()=>this.cancel()}));
 }
 private openCamp(){
  const point=this.d.layout?.points.C;
  if(!point||!this.d.layout?.gameOnlyExtensions||!this.fieldReady()||!this.near(point,.48))return;
  const init=this.d.book.memory;this.start('camp',T.campTitle);const n=this.request;
  this.content.append(createCampPanel({initial:init.camp,ground:translatedCampGround(this.d.ground,point),
    apply:async camp=>{
      if(n!==this.request||!this.isOpen||this.mode!=='camp'||!this.fieldReady()||!this.near(point,.48))return false;
      const r=await this.d.book.updateSettings({camp},init);return n===this.request&&this.isOpen&&r.status==='updated';
    },close:()=>{if(n===this.request&&this.isOpen)this.cancel();}}));
 }
 private openTidal(){
  const route=this.d.layout?.tidalSpur;
  if(!route||!this.fieldReady()||!this.near(D,2.8))return;
  const window=this.d.tidalStatus?.();
  const state=soyaTidalSurface(this.d.layout,this.data?.tide??NaN);
  const label={connected:T.tidalConnected,partial:T.tidalPartial,submerged:T.tidalSubmerged,unknown:T.tidalUnknown}[state];
  this.start('tidal',T.tidalTitle);
  this.content.append(el('p','sy-quote',label),el('p','sy-muted',T.tidalInstructions),
    el('p','',window?.safe?T.tidalReady(Math.round(window.roundtripSeconds??0)):T.tidalClosed),
    el('p','sy-muted',T.tidalReturnOnly),btn(T.tidalClose,()=>this.cancel(),'sy-btn sy-primary'));
 }
 private returnFromSpur(){
  const p=this.p,d=this.d.layout?.points.D;
  if(!p||!d||!inSoyaTidalSpur(this.d.layout,p.pl.x,p.pl.z)||!this.d.playing()||(this.d.blocked()&&!p.warnOn)||p.uiLock||p.missedOpen||p.mode!=='walk'||p.walkSupport.kind!=='ground'||d.y-p.lv<=.1)return;
  // Explicit user-triggered game recovery to the already validated dry
  // observation area. Boat, berth, records and world time stay untouched.
  p.pl.x=d.x;p.pl.z=d.z;this.d.toast(T.tidalRecalled);this.d.syncLocks();
 }
 private openSeason(){const init=this.d.book.memory;this.start('season',SOYA_T_TEXT.controller_171);const n=this.request;let savedNotice='';this.content.append(createSeasonPanel({initial:init.season,canApply:()=>n===this.request&&this.d.book.writable&&!this.d.blocked(),apply:async s=>{if(n!==this.request||!this.isOpen)return false;const r=await this.d.book.updateSettings({season:s},init);if(n!==this.request||!this.isOpen)return false;if(r.status==='updated'){savedNotice=r.persisted?SOYA_T_TEXT.controller_172:SOYA_T_TEXT.controller_173;this.notice.textContent=savedNotice;return true;}return false;},close:()=>{if(n!==this.request||!this.isOpen)return;this.openBook(undefined,true);if(savedNotice)this.notice.textContent=savedNotice;}}));}
 private openStars(){const init=this.d.book.memory;this.start('stars',SOYA_T_TEXT.controller_113);const n=this.request;let savedNotice='';this.content.append(createStarPanel({existing:init.stars,hour:this.data?.hour??12,skyAvailable:!!this.d.layout?.gameOnlyExtensions&&this.fieldReady()&&this.near(this.d.layout.points.S,1.2),apply:async stars=>{if(n!==this.request||!this.isOpen)return false;const r=await this.d.book.updateSettings({stars},init);if(n!==this.request||!this.isOpen)return false;if(r.status==='updated'){savedNotice=r.persisted?SOYA_T_TEXT.controller_174:SOYA_T_TEXT.controller_173;this.notice.textContent=savedNotice;return true;}return false;},close:()=>{if(n!==this.request||!this.isOpen)return;this.openBook(undefined,true);if(savedNotice)this.notice.textContent=savedNotice;}}));}
}
