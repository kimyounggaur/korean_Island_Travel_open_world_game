import * as THREE from 'three';
import type { GiftSlot, MungapMemory, MungapOperation, MungapResult } from '../mungap/memory';
import { growthStage } from '../mungap/growth';
import { defaultPotteryDesign, createPotteryModel, potterySoilHeight, type PotteryDesign, type PotteryForm, type PotteryGlaze } from '../mungap/pottery';
import { createPlantModel } from '../mungap/plants';
import { MungapPreview } from '../render/mungap-scene';
import { MUNGAP_PANEL_T as T } from './texts';
import './mungap.css';

/** The caller owns the physical stop/water gate and journal transaction. This dialog never moves the boat. */
export interface MungapPanelOptions {
  read: () => Promise<{ memory: MungapMemory; writable: boolean }>;
  apply: (expected: MungapMemory, operation: MungapOperation) => Promise<MungapResult>;
  onClose: () => void;
  onRollbook?: (trigger: HTMLElement) => void;
  previewGround?: (x: number, z: number) => number;
  getWater?: () => number;
  persistent?: boolean;
}
type BoatSlot = Extract<GiftSlot, 'fork' | 'bench'>;
type Step = 'loading' | 'welcome' | 'shape' | 'glaze' | 'motif' | 'plant' | 'water' | 'growth' | 'save' | 'kept' | 'village' | 'confirm' | 'closeConfirm';
type PreviewState = 'live' | 'base' | 'gift' | 'reply';
const glazes = [
  { id: 'earth', label: T.earth, color: '#9c674b' },
  { id: 'honey', label: T.honey, color: '#c28b46' },
  { id: 'teal', label: T.teal, color: '#467f7b' },
  { id: 'milk', label: T.milk, color: '#e7d7b7' },
] as const;
const motifs = [
  { id: 'wave', label: T.wave, mark: '≈' },
  { id: 'stone', label: T.stone, mark: '▧' },
  { id: 'rose', label: T.rose, mark: '✿' },
  { id: 'pine', label: T.pine, mark: '⋔' },
] as const;
const slots = {
  fork: { label: T.fork, person: T.bom, before: T.forkBefore, reply: T.forkReply, message: T.bomMessage },
  bench: { label: T.bench, person: T.yeoul, before: T.benchBefore, reply: T.benchReply, message: T.yeoulMessage },
} as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
}
function button(id: string, label: string, action: () => void, cls = 'mg-btn'): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button'; b.dataset.mgAction = id; b.addEventListener('click', action);
  return b;
}
const svgNS = 'http://www.w3.org/2000/svg';
function svgElement<K extends keyof SVGElementTagNameMap>(name: K, attr: Record<string, string | number>): SVGElementTagNameMap[K] {
  const n = document.createElementNS(svgNS, name);
  for (const [k,v] of Object.entries(attr)) n.setAttribute(k, String(v));
  return n;
}
function svgPath(d: string, fill: string, stroke?: string, width = 2): SVGPathElement {
  return svgElement('path', { d, fill, ...(stroke ? { stroke, 'stroke-width': width, 'stroke-linecap':'round', 'stroke-linejoin':'round' } : {}) });
}
/** Fallbacks are explicitly labelled illustrations: they do not synthesize visit or gift state. */
function potIllustration(design: PotteryDesign, stage: number, watered: boolean, hasBud=true): SVGSVGElement {
  const svg = svgElement('svg', { viewBox:'0 0 320 240', role:'img', 'aria-label':T.potAlt });
  const glaze = glazes.find(g=>g.id===design.glaze)?.color ?? '#c28b46';
  svg.append(svgElement('rect',{width:320,height:240,fill:'#dfd7b9'}),
    svgPath('M0 155Q112 148 320 162V240H0Z','#b5a17b'),
    svgElement('ellipse',{cx:160,cy:208,rx:100,ry:15,fill:'#7c7559',opacity:'.4'}),
    svgPath('M28 207H292M18 226H302M87 176H240','none','#ae9574',1));
  if (stage > 0) {
    svg.append(svgPath('M160 140Q156 94 132 65M160 139Q183 92 195 76M160 143Q163 73 164 51','none','#315e40',5));
    const leaves = [[134,93,-34],[183,102,25],[147,115,29],[162,77,-27],[188,121,42]] as const;
    for (const [x,y,a] of leaves) svg.append(svgElement('ellipse',{cx:x,cy:y,rx:22,ry:10,fill:'#447450',transform:`rotate(${a} ${x} ${y})`,stroke:'#315e40','stroke-width':1}));
    if (stage === 4) svg.append(svgElement('ellipse',{cx:164,cy:52,rx:12,ry:18,fill:'#DF6683',stroke:'#ac4158','stroke-width':1}));
    if (stage >= 5) {
      for(let i=0;i<5;i++) {const a=-Math.PI/2+i*2*Math.PI/5;const x=164+Math.cos(a)*16,y=50+Math.sin(a)*16;svg.append(svgElement('ellipse',{cx:x,cy:y,rx:13,ry:12,fill:'#DF6683',stroke:'#b04f66','stroke-width':1}));}
      svg.append(svgElement('circle',{cx:164,cy:50,r:7,fill:'#F2C25A'}));
    }
    if (stage >= 6 && hasBud) svg.append(svgPath('M194 143Q211 121 217 111M201 130Q214 126 228 132M209 121Q205 113 207 109','none','#498052',4),svgElement('ellipse',{cx:217,cy:111,rx:6,ry:11,fill:'#81a363',transform:'rotate(37 217 111)'}));
  }
  if (design.form==='square') {
    svg.append(svgPath('M92 141 L225 141 209 207 108 207Z',glaze,'#594b36'),svgPath('M225 141L244 130 227 191 209 207Z','#6c624c'));
    svg.append(svgPath('M92 141L108 128H244L225 141Z','#473c2f'),svgPath('M109 137L118 130H229L219 137Z',watered?'#634633':'#9a694c'));
  } else {
    svg.append(svgPath('M94 144C94 129 226 129 226 144C234 167 218 198 194 204Q160 214 126 204C102 198 86 167 94 144Z',glaze,'#594b36'));
    svg.append(svgElement('ellipse',{cx:160,cy:143,rx:66,ry:17,fill:glaze,stroke:'#594b36','stroke-width':2}),svgElement('ellipse',{cx:160,cy:144,rx:56,ry:11,fill:watered?'#634633':stage>0?'#9a694c':'#493828'}));
  }
  const mark = design.marks[0]?.motif;
  const path = mark==='wave'?'M116 175Q127 165 138 175T160 175T182 175T204 175':mark==='stone'?'M116 170H204M116 180H204M134 170V180M160 170V180M186 170V180':mark==='pine'?'M160 161V190M160 173L143 164M160 179L177 169':mark==='rose'?'M160 165Q144 150 144 173Q134 185 160 183Q182 185 176 173Q176 153 160 165Z':'';
  if (path) svg.append(svgPath(path,'none','#5d4c32',2.1));
  svg.append(svgPath('M112 156Q106 167 117 190','none','#fff6d2',4));
  return svg;
}
function villageIllustration(memory: MungapMemory, mode: PreviewState, chosen: BoatSlot): SVGSVGElement {
  const svg=svgElement('svg',{viewBox:'0 0 320 240',role:'img','aria-label':T.villageAlt});
  svg.append(svgElement('rect',{width:320,height:240,fill:'#d3decc'}),svgPath('M0 94Q70 27 153 83Q242 8 320 83V152H0Z','#617c62'), svgPath('M0 133Q160 103 320 124V240H0Z','#b3bf8c'),svgPath('M0 193Q150 176 320 191V240H0Z','#6a9fa3'));
  const house=(x:number,y:number)=>svg.append(svgElement('rect',{x,y,width:54,height:37,fill:'#ead6b2'}),svgPath(`M${x-7} ${y}L${x+27} ${y-24} ${x+61} ${y}Z`,'#6f5c57'),svgElement('rect',{x:x+22,y:y+13,width:12,height:24,fill:'#788d79'}));
  house(210,87);house(256,72);house(23,89);
  svg.append(svgPath('M152 191L189 117L202 117 169 191Z','#e0d3ae'),svgPath('M174 161L255 128L260 142 180 175Z','#e0d3ae'),svgPath('M205 153L267 130','none','#a28d66',10));
  const bench=(x:number,y:number,chair=false)=>{
    svg.append(svgPath(`M${x} ${y}H${x+(chair?18:41)}M${x} ${y+7}H${x+(chair?18:41)}M${x+3} ${y+7}V${y+18}M${x+(chair?15:38)} ${y+7}V${y+18}`,'none','#6e4e35',4));
  };bench(56,145);
  const flower=(x:number,y:number,white=false)=>{
    svg.append(svgPath(`M${x-5} ${y}h10l-2 9h-6Z`,'#a9794d','#795734',1),svgPath(`M${x} ${y}v-10`,'none','#447450',2),svgElement('circle',{cx:x,cy:y-12,r:5,fill:white?'#fff9e4':'#df6683',stroke:'#5d6e4b','stroke-width':1}),svgElement('circle',{cx:x,cy:y-12,r:1.5,fill:'#ebc55a'}));
  };
  for(const slot of ['fork','bench'] as const) {
    const gift=memory.gifts.find(g=>g.slot===slot);const hypothetical=slot===chosen&&(mode==='gift'||mode==='reply');
    const hasGift=mode!=='base'&&(!!gift||hypothetical); const hasReply=mode!=='base'&&((gift&&(gift.state==='replied'||gift.state==='seen'))||(mode==='reply'&&slot===chosen));
    const x=slot==='fork'?225:110,y=slot==='fork'?147:160;
    if(hasGift)flower(x,y);
    if(hasReply){flower(x+14,y,true);if(slot==='fork')flower(x+26,y-9,true);else bench(29,146,true);}
    const label=svgElement('text',{x:slot==='fork'?231:76,y:181,'font-size':11,'font-weight':700,fill:'#263523','text-anchor':'middle'});label.textContent=slots[slot].label;svg.append(label);
  }
  for(let i=0;i<5;i++)svg.append(svgPath(`M${10+i*28} ${208+i*3}h${34+i*13}`,'none','#b5d5cf',1));
  return svg;
}
function disposeModel(group: THREE.Object3D): void {
  group.traverse(o=>{ if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); const mats=Array.isArray(o.material)?o.material:[o.material]; for(const mat of mats) { for(const val of Object.values(mat))if(val instanceof THREE.Texture)val.dispose(); mat.dispose(); } });
}
class PotPreview {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34,4/3,0.01,10);
  private readonly renderer: THREE.WebGLRenderer;
  private observer: ResizeObserver | null = null;
  private readonly stage = new THREE.Group();
  private model: THREE.Group | null = null;
  private lost = false;
  private readonly onContextLost = (e: Event): void => { e.preventDefault(); this.lost = true; };
  private readonly onContextRestored = (): void => { this.lost = false; this.render(); };
  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
    try {
      const el = this.renderer.domElement;
      el.addEventListener('webglcontextlost', this.onContextLost);
      el.addEventListener('webglcontextrestored', this.onContextRestored);
      this.renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));
      this.renderer.outputColorSpace=THREE.SRGBColorSpace;
      this.scene.background=new THREE.Color('#ded7b9');
      this.camera.position.set(.49,.32,.62);this.camera.lookAt(0,.15,0);
      this.scene.add(new THREE.HemisphereLight('#fff9dd','#526f63',2.0));
      const key=new THREE.DirectionalLight('#fff2d5',2.0);key.position.set(2,3,2);this.scene.add(key);
      const fill=new THREE.DirectionalLight('#c5e0e6',.8);fill.position.set(-2,1,-1);this.scene.add(fill);
      const base=new THREE.Mesh(new THREE.CylinderGeometry(.24,.27,.018,64),new THREE.MeshStandardMaterial({color:'#9b8060',roughness:.98})); base.position.y=-.014;
      this.stage.add(base);this.scene.add(this.stage);
      el.setAttribute('role','img');el.setAttribute('aria-label',T.potAlt);
      this.container.replaceChildren(el);
      if (typeof ResizeObserver !== 'undefined') { this.observer=new ResizeObserver(()=>this.render());this.observer.observe(this.container); }
    } catch (err) {
      this.dispose();
      throw err;
    }
  }
  update(design:PotteryDesign, stage:number, watered:boolean, rotation:number, hasBud=true):void {
    if(this.model){this.stage.remove(this.model);disposeModel(this.model);}
    this.model=createPotteryModel(design,{lod:0,soil:stage>0,watered});
    if(stage>0){const plant=createPlantModel('rugosa',{stage:stage as 1|2|3|4|5|6,color:'pink',seed:17,lod:0,miniatureWidth:.24,watered});plant.position.y=potterySoilHeight(design);const bud=plant.getObjectByName('OffsetBud');if(bud)bud.visible=hasBud;this.model.add(plant);}
    this.model.rotation.y=rotation;this.stage.add(this.model);this.render();
  }
  setRotation(rotation:number):void { if (this.model) { this.model.rotation.y = rotation; this.render(); } }
  render():void { if(this.lost)return;const w=this.container.clientWidth,h=this.container.clientHeight;if(w<1||h<1)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.render(this.scene,this.camera); }
  dispose():void {
    this.observer?.disconnect();this.observer=null;
    const el=this.renderer.domElement;
    el.removeEventListener('webglcontextlost',this.onContextLost);
    el.removeEventListener('webglcontextrestored',this.onContextRestored);
    disposeModel(this.stage);this.renderer.dispose();this.renderer.forceContextLoss();el.remove();
  }
}

export function firstGrowthStage(ms:number): 3 | 4 | 5 | 6 { return ms>=4500?6:ms>=3000?5:ms>=1500?4:3; }
export function boatGiftState(memory:MungapMemory,slot:BoatSlot): 'empty'|'sent'|'away'|'replied'|'seen' {return memory.gifts.find(g=>g.slot===slot)?.state??'empty';}
export function mungapOperationId():string {return `mg-${typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;}
const operationId = mungapOperationId;

export class MungapPanel {
  readonly dialog=el('dialog','mg-dialog');
  private readonly header=el('header','mg-header');
  private readonly heading=el('h2','',T.title);
  private readonly headerStatus=el('span','mg-header-status');
  private readonly body=el('div','mg-body');
  private readonly viewColumn=el('div','mg-view-column');
  private readonly preview=el('div','mg-preview');
  private readonly tools=el('div','mg-view-tools');
  private readonly controls=el('section','mg-controls');
  private readonly footer=el('footer','mg-footer');
  private readonly closeButton=button('close',T.close,()=>this.close(),'mg-btn mg-small');
  private readonly openBook=button('rollbook',T.help,()=>this.options.onRollbook?.(this.openBook),'mg-btn mg-small');
  private readonly caption=el('p','mg-caption');
  private memory:MungapMemory|null=null;
  private writable=false;
  private active=false;
  private opener:HTMLElement|null=null;
  private step:Step='loading';
  private villageBack:Step='welcome';
  private closeBack:Step='welcome';
  private selectedSlot:BoatSlot='fork';
  private villageMode:PreviewState='live';
  private dirty=false;
  private busy=false;
  private warning='';
  private conflict=false;
  private token=0;
  private form:PotteryForm='round';
  private glaze:PotteryGlaze='honey';
  private motif:string='wave';
  private growth=0;
  private watered=false;
  private growthMs=0;
  private lastFrame:number|null=null;
  private raf=0;
  private pause=false;
  private rotation=0;
  private pending:MungapOperation|null=null;
  private potPreview:PotPreview|null=null;
  private villagePreview:MungapPreview|null=null;
  private fallbackPot=false;
  private fallbackVillage=false;
  constructor(private readonly options:MungapPanelOptions) {
    this.dialog.id='mungapPanel';this.dialog.setAttribute('aria-labelledby','mg-title');this.heading.id='mg-title';
    this.headerStatus.setAttribute('aria-live','polite');this.header.append(this.closeButton,this.heading,this.headerStatus);
    if(options.onRollbook)this.header.append(this.openBook);
    this.viewColumn.append(this.preview,this.tools,this.caption);this.body.append(this.viewColumn,this.controls);
    this.dialog.append(this.header,this.body,this.footer);document.body.append(this.dialog);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.escape();});
    this.dialog.addEventListener('close',()=>{if(!this.dialog.open)this.finishClose();});
    this.dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();this.escape();}if(e.key==='Tab')this.trapFocus(e);});
    this.dialog.addEventListener('keyup',e=>e.stopPropagation());
  }
  get isOpen():boolean{return this.active;}
  async open(trigger?:HTMLElement):Promise<void> {
    if(this.active)return;
    this.active=true;this.opener=trigger??(document.activeElement instanceof HTMLElement?document.activeElement:null);this.resetDraft();this.step='loading';this.memory=null;this.warning='';this.conflict=false;this.fallbackPot=false;this.fallbackVillage=false;this.pause=false;
    this.dialog.showModal();this.render();this.closeButton.focus({preventScroll:true});await this.refresh();
  }
  async refresh():Promise<void> {
    if(!this.active)return;const token=this.token;
    try{const result=await this.options.read();if(!this.active||token!==this.token)return;
      const was=this.memory;this.memory=result.memory;this.writable=result.writable;
      if(this.step==='loading')this.step=this.memory.firstWorkDone?'kept':'welcome';
      if(was&&this.dirty&&(was.generation!==this.memory.generation||was.epoch!==this.memory.epoch)){this.resetDraft();this.step=this.memory.firstWorkDone?'kept':'welcome';this.warning=T.resetDraftConflict;this.conflict=false;}
      else if(was&&(this.dirty||this.step==='confirm')&&was.version!==this.memory.version){this.warning=T.draftConflict;this.conflict=true;this.pending=null;}
      else if(!this.dirty&&this.step==='welcome'&&this.memory.firstWorkDone)this.step='kept';
      this.render();
    }catch{if(!this.active||token!==this.token)return;this.warning=T.readFailed;this.writable=false;this.render();}
  }
  setPaused(paused:boolean):void {this.pause=paused;this.lastFrame=null;if(!paused&&this.step==='growth')this.startGrowth();}
  close(force=false):void {
    if(!this.active)return;
    if(force){this.finishClose();return;}
    if(this.busy)return;
    if(this.dirty){this.closeBack=this.step;this.step='closeConfirm';this.stopGrowth();this.render();return;}
    this.finishClose();
  }
  private finishClose():void {
    if(!this.active)return;this.active=false;this.token++;this.busy=false;this.stopGrowth();this.disposePreviews();
    if(this.dialog.open)this.dialog.close();this.resetDraft();this.options.onClose();this.opener?.focus({preventScroll:true});this.opener=null;
  }
  private resetDraft():void{this.dirty=false;this.busy=false;this.pending=null;this.form='round';this.glaze='honey';this.motif='wave';this.growth=0;this.watered=false;this.growthMs=0;this.rotation=0;}
  private trapFocus(e:KeyboardEvent):void {
    const nodes=Array.from(this.dialog.querySelectorAll<HTMLElement>('button:not([disabled]),[tabindex="0"]')).filter(n=>!n.hidden&&n.getClientRects().length>0);
    const first=nodes[0],last=nodes.at(-1);if(!first||!last)return;
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  }
  private escape():void {
    if(this.busy)return;
    if(this.step==='closeConfirm'){this.navigate(this.closeBack);return;}
    if(this.step==='confirm'){this.navigate('village');return;}
    if(this.step==='village'){this.navigate(this.villageBack);return;}
    const prev:Partial<Record<Step,Step>>={shape:'welcome',glaze:'shape',motif:'glaze',plant:'motif',water:'plant',growth:'water',save:'water'};
    const back=prev[this.step];if(back){if(this.step==='growth'||this.step==='save'){this.watered=false;this.growthMs=0;this.growth=3;}if(back==='welcome')this.resetDraft();this.navigate(back);return;}
    this.close();
  }
  private navigate(step:Step):void {this.stopGrowth();this.step=step;this.warning='';this.conflict=false;this.render();if(step==='growth')this.startGrowth();}
  private startGrowth():void {
    if(this.raf||!this.active||this.step!=='growth')return;
    this.lastFrame=null;
    const tick=(time:number)=>{this.raf=0;if(!this.active||this.step!=='growth')return;
      if(document.visibilityState==='hidden'||this.pause)this.lastFrame=null;
      else{if(this.lastFrame!==null)this.growthMs=Math.min(4500,this.growthMs+Math.min(100,time-this.lastFrame));this.lastFrame=time;
        const stage=firstGrowthStage(this.growthMs);if(stage!==this.growth){this.growth=stage;this.updatePreview();}
        const bar=this.controls.querySelector('progress');if(bar)bar.value=this.growthMs;
      }
      if(this.growthMs>=4500){this.finishGrowth();return;}this.raf=requestAnimationFrame(tick);
    };this.raf=requestAnimationFrame(tick);
  }
  private stopGrowth():void {if(this.raf)cancelAnimationFrame(this.raf);this.raf=0;this.lastFrame=null;}
  private finishGrowth():void{this.growthMs=4500;this.growth=6;this.navigate('save');}
  private get boatPot(){return this.memory?.pots.find(p=>p.location==='boatStand');}
  private get boatPlant(){return this.memory?.plants.find(p=>p.id===this.boatPot?.plantId);}
  private get draftDesign():PotteryDesign{return defaultPotteryDesign(this.form,this.glaze,this.motif);}
  private disposePreviews():void {this.potPreview?.dispose();this.potPreview=null;this.villagePreview?.dispose();this.villagePreview=null;this.preview.replaceChildren();}
  private viewVillage():boolean{return this.step==='village'||this.step==='confirm'||(this.step==='closeConfirm'&&this.closeBack==='village');}
  private updatePreview():void {
    if(this.step==='loading'||!this.memory){this.disposePreviews();this.preview.hidden=true;this.tools.replaceChildren();this.caption.textContent='';return;}
    this.preview.hidden=false;
    if(this.viewVillage()) {
      this.potPreview?.dispose();this.potPreview=null;
      if(!this.villagePreview&&!this.fallbackVillage){this.preview.replaceChildren();try{this.villagePreview=new MungapPreview(this.preview,{ground:this.options.previewGround,water:this.options.getWater?.()});}catch{this.fallbackVillage=true;}}
      const mode=this.step==='confirm'?'proposal':this.villageMode;
      if(this.villagePreview){try{this.villagePreview.update(this.memory,mode,this.selectedSlot);}catch{this.villagePreview.dispose();this.villagePreview=null;this.fallbackVillage=true;}}
      if(!this.villagePreview)this.preview.replaceChildren(villageIllustration(this.memory,mode==='proposal'?'gift':mode,this.selectedSlot));
      this.tools.replaceChildren(button('base-preview',mode==='base'?T.livePreview:T.basePreview,()=>{this.villageMode=mode==='base'?'live':'base';this.updatePreview();},'mg-btn mg-small'));
      if(this.step==='confirm')this.tools.replaceChildren();
      this.caption.textContent=this.villagePreview?T.villageCaption:T.villageFallbackCaption;
      return;
    }
    this.villagePreview?.dispose();this.villagePreview=null;
    const showExisting=this.memory.firstWorkDone&&!this.dirty;
    const design=showExisting&&this.boatPot?this.boatPot.design:this.draftDesign;
    const stage=showExisting&&this.boatPlant?growthStage(this.boatPlant.growthMs):this.growth;
    const watered=showExisting?!!this.boatPlant?.watered:this.watered;
    const hasBud=!showExisting||!!this.boatPlant?.availableBudId;
    if(!this.potPreview&&!this.fallbackPot){try{this.potPreview=new PotPreview(this.preview);}catch{this.fallbackPot=true;}}
    if(this.potPreview){try{this.potPreview.update(design,stage,watered,this.rotation,hasBud);}catch{this.potPreview.dispose();this.potPreview=null;this.fallbackPot=true;}}
    if(!this.potPreview)this.preview.replaceChildren(potIllustration(design,stage,watered,hasBud));
    this.tools.replaceChildren();if(this.potPreview)this.tools.append(button('rotate',T.rotate,()=>{this.rotation+=Math.PI/12;this.potPreview?.setRotation(this.rotation);},'mg-btn mg-small'));
    this.caption.textContent=this.potPreview?T.potCaption:T.potFallbackCaption;
  }
  private drawChoice(id:string,label:string,selected:boolean,choose:()=>void,mark?:string,swatch?:string):HTMLButtonElement {
    const b=button(id,'',choose,'mg-btn mg-choice');b.setAttribute('aria-pressed',String(selected));
    if(swatch){const s=el('span','mg-swatch');s.style.backgroundColor=swatch;s.setAttribute('aria-hidden','true');b.append(s);}
    if(mark){const m=el('span','mg-choice-mark',mark);m.setAttribute('aria-hidden','true');b.append(m);}
    b.append(el('span','',label));return b;
  }
  private optionsGrid(...nodes:HTMLElement[]):void {const grid=el('div','mg-options');grid.append(...nodes);this.controls.append(grid);}
  private primary(id:string,label:string,action:()=>void):HTMLButtonElement {const b=button(id,label,action,'mg-btn mg-primary');b.disabled=this.busy;this.footer.append(b);return b;}
  private secondary(id:string,label:string,action:()=>void):void {const b=button(id,label,action);b.disabled=this.busy;this.footer.append(b);}
  private headingText(title:string,description?:string):void {const h=el('h3','',title);h.tabIndex=-1;this.controls.append(h);if(description)this.controls.append(el('p','',description));}
  private selectedAction(id:string):void{this.render();this.dialog.querySelector<HTMLElement>(`[data-mg-action="${id}"]`)?.focus({preventScroll:true});}
  private placeChoice(slot:BoatSlot):HTMLButtonElement {
    const place=slots[slot], state=boatGiftState(this.memory!,slot);const b=button(`slot-${slot}`,'',()=>{this.selectedSlot=slot;this.villageMode='live';this.selectedAction(`slot-${slot}`);},'mg-btn mg-choice mg-place');
    b.setAttribute('aria-pressed',String(this.selectedSlot===slot));b.append(el('strong','',place.label),el('span','mg-choice-detail',state==='empty'?place.before:state==='replied'||state==='seen'?place.reply:T.giftSentHint));return b;
  }
  private showVillage(from:Step):void {this.villageBack=from;this.villageMode='live';this.selectedSlot=this.memory?.gifts.some(g=>g.slot==='bench'&&g.state==='replied')?'bench':'fork';this.navigate('village');}
  private compare():HTMLElement {
    const grid=el('div','mg-comparison');const design=this.boatPot?.design??this.draftDesign;
    for(const [label,stage] of [[T.originalPot,6],[T.budFor(slots[this.selectedSlot].person),3]] as const){const f=el('figure');f.append(potIllustration(design,stage,true,stage===6),el('figcaption','',label));grid.append(f);}return grid;
  }
  private render():void {
    const focused=document.activeElement instanceof HTMLElement&&this.dialog.contains(document.activeElement)?document.activeElement.dataset.mgAction:undefined;
    this.controls.replaceChildren();this.footer.replaceChildren();this.closeButton.disabled=this.busy;
    this.headerStatus.textContent=this.busy?T.saving:this.options.persistent===false?T.temporary:!this.writable&&this.memory?T.readOnly:this.memory?.firstWorkDone?T.hasWork:T.aboard;
    this.updatePreview();
    if(this.warning){const n=el('p','mg-error',this.warning);n.setAttribute('role','alert');this.controls.append(n);}
    if(this.memory&&!this.writable){this.controls.append(el('p','mg-note',T.readOnlyHint),button('read-again',T.reread,()=>void this.refresh()));}
    if(this.options.persistent===false&&this.step==='welcome')this.controls.append(el('p','mg-note',T.temporaryHint));
    if(this.conflict){
      const latest=this.boatPot;
      if(this.dirty&&latest){const comparison=el('div','mg-comparison');for(const [design,label] of [[latest.design,T.latestPot],[this.draftDesign,T.myDraft]] as const){const f=el('figure');f.append(potIllustration(design,6,true),el('figcaption','',label));comparison.append(f);}this.controls.append(comparison);}
      this.controls.append(button('accept-latest',T.latest,()=>{this.conflict=false;this.pending=null;this.warning='';if(this.step==='confirm')this.navigate('village');else this.render();}));
    }
    switch(this.step){
      case 'loading':this.headingText(T.loading);if(this.warning)this.primary('read-again',T.retry,()=>void this.refresh());break;
      case 'welcome':
        this.headingText(T.welcome,T.welcomeBody);this.controls.append(el('p','mg-note',T.flowerNote));
        this.secondary('look',T.look,()=>this.showVillage('welcome'));this.primary('start',T.firstWork,()=>{this.resetDraft();this.dirty=true;this.navigate('shape');}).disabled=!this.writable;break;
      case 'shape':
        this.headingText(T.chooseShape,T.shapeBody);this.optionsGrid(...(['round','square'] as const).map(f=>this.drawChoice(f,f==='round'?T.round:T.square,this.form===f,()=>{this.form=f;this.pending=null;this.selectedAction(f);},f==='round'?'○':'□')));this.secondary('back',T.back,()=>this.escape());this.primary('next-glaze',T.chooseGlaze,()=>this.navigate('glaze'));break;
      case 'glaze':
        this.headingText(T.glazeTitle,T.glazeBody);this.optionsGrid(...glazes.map(g=>this.drawChoice(g.id,g.label,this.glaze===g.id,()=>{this.glaze=g.id;this.pending=null;this.selectedAction(g.id);},undefined,g.color)));this.secondary('back',T.back,()=>this.escape());this.primary('next-motif',T.chooseMotif,()=>this.navigate('motif'));break;
      case 'motif':
        this.headingText(T.motifTitle,T.motifBody);this.optionsGrid(...motifs.map(m=>this.drawChoice(m.id,m.label,this.motif===m.id,()=>{this.motif=m.id;this.pending=null;this.selectedAction(m.id);},m.mark)));this.secondary('back',T.back,()=>this.escape());this.primary('next-plant',T.choosePlant,()=>this.navigate('plant'));break;
      case 'plant':
        this.headingText(T.rugosa,T.plantBody);this.secondary('back',T.back,()=>this.escape());this.primary('plant',T.plant,()=>{this.growth=3;this.watered=false;this.navigate('water');});break;
      case 'water':
        this.headingText(T.waterTitle,T.waterBody);this.secondary('back',T.back,()=>this.escape());this.primary('water',T.water,()=>{this.watered=true;this.growthMs=0;this.navigate('growth');});break;
      case 'growth': {
        this.headingText(T.growthTitle,T.growthBody);const wrap=el('div','mg-progress');const p=el('progress');p.max=4500;p.value=this.growthMs;p.setAttribute('aria-label',T.growthAria);wrap.append(p,el('span','',T.growthDuration));this.controls.append(wrap);this.secondary('back',T.back,()=>this.escape());this.primary('skip',T.skip,()=>this.finishGrowth());break;}
      case 'save':
        this.headingText(T.complete,T.completeBody);this.secondary('back',T.back,()=>this.escape());this.primary('save',this.busy?T.storing:T.save,()=>void this.saveFirst()).disabled=!this.writable||this.busy||this.conflict||!!this.memory?.firstWorkDone;break;
      case 'kept': {
        this.headingText(this.boatPot?T.myPot:T.firstStory,this.boatPot?T.myPotBody:T.noPotBody);
        const pending=this.memory?.gifts.find(g=>g.state==='sent'||g.state==='away');const reply=this.memory?.gifts.find(g=>g.state==='replied');
        if(this.boatPlant?.availableBudId)this.controls.append(el('p','mg-note',T.budNote));
        else if(reply)this.controls.append(el('p','mg-note',T.replyHint));
        else if(pending)this.controls.append(el('p','mg-note',T.pendingHint));
        this.secondary('later',T.later,()=>this.close());this.primary('village',T.village,()=>this.showVillage('kept'));break;}
      case 'village': {
        const state=boatGiftState(this.memory!,this.selectedSlot);const p=slots[this.selectedSlot];
        this.headingText(T.villageTitle,T.villageBody);const grid=el('div','mg-options mg-wide');grid.append(this.placeChoice('fork'),this.placeChoice('bench'));this.controls.append(grid);
        if(state==='replied'||state==='seen'){this.controls.append(el('p','mg-note',`${p.person} “${p.message}”`));}
        else if(state==='sent'||state==='away')this.controls.append(el('p','mg-note',T.occupied));
        this.secondary('back',T.return,()=>this.navigate(this.villageBack));
        if(state==='replied')this.primary('inspect',T.inspect,()=>void this.inspect()).disabled=!this.writable||this.busy||this.conflict||this.villageMode==='base';
        else if((state==='empty'||state==='seen')&&this.boatPlant?.availableBudId&&this.boatPot)this.primary('choose-slot',state==='seen'?T.replace:T.share,()=>this.navigate('confirm')).disabled=!this.writable||this.busy||this.conflict||this.villageMode==='base';
        else this.primary('return-boat',T.later,()=>this.close());break;}
      case 'confirm': {
        const p=slots[this.selectedSlot];this.headingText(T.shareTitle(p.label),T.shareBody(p.person));this.controls.append(this.compare());this.secondary('different',T.different,()=>this.navigate('village'));this.primary('send',T.send,()=>void this.send()).disabled=!this.writable||this.busy||this.conflict;break;}
      case 'closeConfirm':this.headingText(T.unsaved,T.unsavedBody);this.secondary('stay',T.stay,()=>this.navigate(this.closeBack));this.primary('discard',T.discard,()=>this.finishClose());break;
    }
    if(this.busy)for(const b of this.dialog.querySelectorAll<HTMLButtonElement>('button'))b.disabled=true;
    else if(this.options.onRollbook)this.openBook.disabled=false;
    if(focused){const same=this.dialog.querySelector<HTMLElement>(`[data-mg-action="${focused}"]`);if(same&&!same.hasAttribute('disabled'))same.focus({preventScroll:true});else if(document.activeElement===document.body||!this.dialog.contains(document.activeElement))this.controls.querySelector<HTMLElement>('h3')?.focus({preventScroll:true});}
  }
  private async saveFirst():Promise<void>{
    if(this.step!=='save'||this.growth!==6||!this.watered||this.memory?.firstWorkDone)return;
    const op=this.pending?.action==='firstWork'?this.pending:{id:operationId(),action:'firstWork',design:this.draftDesign,seed:17} as const;
    await this.commit(op,()=>{this.resetDraft();this.navigate('kept');});
  }
  private async send():Promise<void>{
    const plant=this.boatPlant,pot=this.boatPot;if(!plant?.availableBudId||!pot||this.step!=='confirm')return;
    const op=this.pending?.action==='send'&&this.pending.slot===this.selectedSlot?this.pending:{id:operationId(),action:'send',slot:this.selectedSlot,sourceId:plant.id,sourceRevision:pot.revision,budId:plant.availableBudId} as const;
    await this.commit(op,()=>{this.villageMode='live';this.navigate('village');});
  }
  private async inspect():Promise<void>{
    const gift=this.memory?.gifts.find(g=>g.slot===this.selectedSlot);if(!gift||gift.state!=='replied'||this.step!=='village')return;
    const op=this.pending?.action==='inspect'&&this.pending.giftId===gift.giftId?this.pending:{id:operationId(),action:'inspect',slot:this.selectedSlot,giftId:gift.giftId,revision:gift.revision} as const;
    await this.commit(op,()=>this.navigate('village'));
  }
  private async commit(operation:MungapOperation,onSuccess:()=>void):Promise<void>{
    if(!this.memory||!this.writable||this.busy||this.conflict)return;this.busy=true;this.pending=operation;this.warning='';const token=this.token;const expected=this.memory;this.render();
    try{const result=await this.options.apply(expected,operation);if(token!==this.token||!this.active)return;
      this.busy=false;this.writable=result.writable;
      if(result.ok){this.memory=result.memory;this.pending=null;onSuccess();return;}
      if(result.reason==='conflict'){this.conflict=true;this.warning=T.conflict;if(result.memory.generation!==expected.generation||result.memory.epoch!==expected.epoch){this.resetDraft();this.step=result.memory.firstWorkDone?'kept':'welcome';this.warning=T.resetConflict;this.conflict=false;}this.memory=result.memory;this.pending=null;}
      else{this.memory=result.memory;this.pending=null;this.warning=result.reason==='occupied'?T.occupied:result.reason==='limit'?T.limit:result.reason==='readOnly'?T.readOnlyFailure:T.invalidFailure;}
      this.render();
    }catch{if(!this.active||token!==this.token)return;this.busy=false;this.warning=T.storageFailure;this.render();}
  }
}
