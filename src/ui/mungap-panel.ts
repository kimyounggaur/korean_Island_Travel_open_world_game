import { MUNGAP_WORKSHOP_COPY as COPY } from '../data/mungap-workshop-copy';
import { DJ_ARCH_T } from './texts';
import { isPlanterConfirm, wasPotConfirmed, type BeginActivity } from '../seaway/activity';
import * as THREE from 'three';
import type { GiftSlot, MungapMemory, MungapOperation, MungapResult, MungapPlant, MungapPot, PotLocation } from '../mungap/memory';
import { growthStage, MAX_GROWTH_MS } from '../mungap/growth';
import { isBudSlot, GIFT_SLOTS } from '../mungap/gifts';
import { villageStage, MUNGAP_LIMITS } from '../mungap/memory';
import { hidesBaseMark, potPatternStrokes, type PotTravelPattern } from '../mungap/travel-pattern';
import { defaultPotteryDesign, createPotteryModel, potterySoilHeight, adjustRoundPottery, addPotteryMark, validatePotDesign, potteryDragDelta, potteryAllowsSurface, POTTERY_FORMS, POTTERY_FORM_NAMES, POTTERY_MOTIFS, type PotteryDesign, type PotteryForm, type PotteryGlaze, type Profile } from '../mungap/pottery';
import { createPlantModel, PLANT_SPECIES, PLANT_INFO, type PlantSpecies } from '../mungap/plants';
import { MungapPreview, type MungapVisualMemory } from '../render/mungap-scene';
import { createWorkshopEquipment, type WorkshopEquipment, type WorkshopEquipmentMode } from '../render/mungap-workshop';
import { equal, type ArchipelagoRead,type ArchipelagoMemory,type ArchipelagoOperation,type ArchipelagoResult,type Motifs } from '../archipelago/memory';
import { inkRef,shoreRef,potRef,replyRef,motifsForTarget,patternForTarget,patternForGift,patternForMotifs } from '../archipelago/references';
import { displayReference } from '../soya/book';
import { MUNGAP_PANEL_T as T } from './texts';
import { MUNGAP_LAND_T, fixedLandGiftSlot, type MungapPanelPlace } from '../mungap/land-copy';
import { MungapLifePanel, type MungapLifeMode, type MungapLifeOptions } from './mungap-life';
import './mungap.css';

/** The caller owns the physical stop/water gate and journal transaction. This dialog never moves the boat. */
export interface MungapPanelOptions {
  read: () => Promise<{ memory: MungapMemory; writable: boolean;archipelago?:ArchipelagoRead }>;
  apply: (expected: MungapMemory, operation: MungapOperation, decoration?:{expected:ArchipelagoMemory;motifs:Motifs}) => Promise<MungapResult&{archipelago?:ArchipelagoRead}>;
  archipelago?: {apply: (expected:ArchipelagoMemory,op:ArchipelagoOperation)=>Promise<ArchipelagoResult>;shoreDecoration:boolean;onCabin?:()=>void};
  onClose: () => void;
  beginPotConfirm?: BeginActivity;
  onRollbook?: (trigger: HTMLElement) => void;
  previewGround?: (x: number, z: number) => number;
  getWater?: () => number;
  persistent?: boolean;
  walkableVillage?: boolean;
  gardenTerrain?:MungapLifeOptions['terrain'];
  readTravel?:MungapLifeOptions['travel'];
  greetingAudio?:MungapLifeOptions['greetingAudio'];
}
type CraftStep = 'craft-form'|'craft-wheel'|'craft-body'|'craft-mouth'|'craft-mark'|'craft-glaze'|'craft-fire'|'craft-finish';
const CRAFT_STEPS: readonly CraftStep[]=['craft-form','craft-wheel','craft-body','craft-mouth','craft-mark','craft-glaze','craft-fire','craft-finish'];
const CRAFT_LABELS=[COPY.text001,COPY.text002,COPY.text003,COPY.text004,COPY.text005,COPY.text006,COPY.text007,COPY.text008];
const PLANTER_FORMS: readonly PotteryForm[]=['round','square','succulent','wall','onggi'];
const SEASON_NAMES={spring:COPY.text009,summer:COPY.text010,autumn:COPY.text011,winter:COPY.text012} as const;
const FLOWER_NOTES:Record<PlantSpecies,string>={tulip:COPY.text013,narcissus:COPY.text014,daisy:COPY.text015,rugosa:COPY.text016,hydrangea:COPY.text017,sunflower:COPY.text018,cosmos:COPY.text019,mum:COPY.text020,gujeolcho:COPY.text021,camellia:COPY.text022,hellebore:COPY.text023,pansy:COPY.text024};
const MOTIF_NAMES:Record<string,string>={wave:COPY.text025,stone:COPY.text026,comb:COPY.text027,pine:COPY.text028,rose:COPY.text029,bird:COPY.text030,wind:COPY.text031,pebble:COPY.text032,leaf:COPY.text033,petal:COPY.text034,sprout:COPY.text035, 'pink-garland':COPY.text036,'comb-border':COPY.text037,'star-shade':COPY.text038,'three-leaves':COPY.text039};
const LOCATION_NAMES:Record<PotLocation,string>={boatStand:COPY.text040,storage:COPY.text041,garden:COPY.text042,shelf:COPY.text043,workshop:COPY.text044};
const GROWTH_NAMES=['',COPY.text045,COPY.text046,COPY.text047,COPY.text048,COPY.text049,COPY.text050];
type Step = 'loading' | 'welcome' | 'shape' | 'glaze' | 'motif' | 'plant' | 'water' | 'growth' | 'save' | 'kept' | 'village' | 'confirm' | 'closeConfirm' | 'decorate' | 'inventory' | 'plant-choice' | 'plant-care' | 'delete-pot' | CraftStep;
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
  cafe:{label:COPY.text051,person:COPY.text052,before:COPY.text053,reply:COPY.text054,message:COPY.text055},
  seat:{label:COPY.text056,person:COPY.text057,before:COPY.text058,reply:COPY.text059,message:COPY.text060},
  light:{label:COPY.text061,person:COPY.text057,before:COPY.text062,reply:COPY.text063,message:COPY.text064},
  birdhouse:{label:COPY.text065,person:COPY.text066,before:COPY.text067,reply:COPY.text068,message:COPY.text069},
} as const;

export function adjustCraftProfile(design:PotteryDesign,kind:'height'|'body'|'mouth',delta:number):PotteryDesign {
  if(!Number.isFinite(delta)||!delta)return design;
  const outer=design.outerYRmm;
  if(design.form==='round')return adjustRoundPottery(design,outer[5][0]+(kind==='height'?delta:0),outer[2][1]+(kind==='body'?delta:0),outer[5][1]+(kind==='mouth'?delta:0));
  // Other prepared forms keep their own contour and valid wall clearance. Limit adjustment to 25% of the prepared size.
  const prepared=defaultPotteryDesign(design.form).outerYRmm, target=kind==='height'?outer[5][0]+delta:kind==='body'?outer[2][1]+delta:outer[5][1]+delta;
  const base=kind==='height'?prepared[5][0]:kind==='body'?prepared[2][1]:prepared[5][1];
  if(target<base*.75||target>base*1.25)return design;
  const ratio=target/(kind==='height'?outer[5][0]:kind==='body'?outer[2][1]:outer[5][1]);
  const weights=kind==='body'?[.4,.6,1,.65,.25,0]:[0,0,0,.2,.8,1];
  const o=outer.map(([h,r],i)=>[kind==='height'?Math.round(h*ratio):h,kind==='height'?r:Math.round(r+delta*weights[i])] as [number,number]) as Profile;
  const inner=design.innerYRmm.map(([h,r],i)=>[kind==='height'?(i===0?Math.max(8,Math.round(h*ratio)):Math.round(h*ratio)):h,kind==='height'?r:Math.round(r+delta*weights[i])] as [number,number]) as Profile;
  const next={...design,outerYRmm:o,innerYRmm:inner};
  return validatePotDesign(next)?next:design;
}
function canStoreAt(pot:MungapPot,location:PotLocation):boolean {
  return location==='storage'||location==='workshop'||potteryAllowsSurface(pot.design.form,location);
}
function isCraftStep(step:Step):step is CraftStep {return CRAFT_STEPS.includes(step as CraftStep);}
function isPotPlantable(pot:MungapPot):boolean {return PLANTER_FORMS.includes(pot.design.form);}
type GiftSource={id:string;revision:number;budId?:string;label:string;pot?:MungapPot;plant?:MungapPlant;design?:unknown;};
export function availableGiftSources(memory:MungapMemory,slot:GiftSlot):GiftSource[] {
  if(isBudSlot(slot))return memory.plants.flatMap(plant=>{
    const pot=memory.pots.find(p=>p.plantId===plant.id);
    return plant.availableBudId&&pot?[{id:plant.id,revision:pot.revision,budId:plant.availableBudId,label:`${PLANT_INFO[plant.species].name} · ${POTTERY_FORM_NAMES[pot.design.form]}`,pot,plant}]:[];
  }).sort((a,b)=>Number(b.pot?.location==='boatStand')-Number(a.pot?.location==='boatStand'));
  if(slot==='cafe')return memory.pots.filter(p=>p.design.form==='vase').map(p=>({id:p.id,revision:p.revision,label:COPY.format070(glazes.find(g=>g.id===p.design.glaze)?.label??p.design.glaze),pot:p}));
  const kind=({seat:'bench',light:'lantern',birdhouse:'birdhouse'} as const)[slot];
  return memory.placements.flatMap(p=>p.kind===kind&&typeof p.variant==='string'&&typeof p.revision==='number'&&Number.isSafeInteger(p.revision)&&p.revision>0&&p.variant.length>0?[{id:p.id,revision:p.revision,label:slot==='seat'?COPY.text071:slot==='light'?COPY.text072:COPY.text073,design:{kind,variant:p.variant}}]:[]);
}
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
export function potIllustration(design: PotteryDesign, stage: number, watered: boolean, hasBud=true, pattern?:PotTravelPattern|null,species:PlantSpecies='rugosa',color?:string): SVGSVGElement {
  const svg = svgElement('svg', { viewBox:'0 0 320 240', role:'img', 'aria-label':POTTERY_FORM_NAMES[design.form]+(stage?(' · '+PLANT_INFO[species].name+COPY.text074):COPY.text074) });
  const glaze = glazes.find(g=>g.id===design.glaze)?.color ?? '#c28b46';
  svg.append(svgElement('rect',{width:320,height:240,fill:'#dfd7b9'}),
    svgPath('M0 155Q112 148 320 162V240H0Z','#b5a17b'),
    svgElement('ellipse',{cx:160,cy:208,rx:100,ry:15,fill:'#7c7559',opacity:'.4'}),
    svgPath('M28 207H292M18 226H302M87 176H240','none','#ae9574',1));
  if (stage > 1) {
    const bloom=color??PLANT_INFO[species].color;
    svg.append(svgPath('M160 140Q156 94 132 65M160 139Q183 92 195 76M160 143Q163 73 164 51','none','#315e40',5));
    const leaves = [[134,93,-34],[183,102,25],[147,115,29],[162,77,-27],[188,121,42]] as const;
    for (const [x,y,a] of leaves) svg.append(svgElement('ellipse',{cx:x,cy:y,rx:22,ry:10,fill:'#447450',transform:`rotate(${a} ${x} ${y})`,stroke:'#315e40','stroke-width':1}));
    if (stage === 4) svg.append(svgElement('ellipse',{cx:164,cy:52,rx:12,ry:18,fill:bloom,stroke:'#ac4158','stroke-width':1}));
    if (stage >= 5) {
      const info=PLANT_INFO[species],petals=info.petals,pw=petals>10?6:13,pr=species==='sunflower'?21:species==='pansy'?13:16;
      for(let i=0;i<petals;i++) {const a=-Math.PI/2+i*2*Math.PI/petals;const x=164+Math.cos(a)*pr,y=50+Math.sin(a)*pr;svg.append(svgElement('ellipse',{cx:x,cy:y,rx:pw,ry:species==='tulip'?18:12,fill:bloom,stroke:'#9b5f63','stroke-width':.8,transform:`rotate(${a*180/Math.PI+90} ${x} ${y})`}));}
      svg.append(svgElement('circle',{cx:164,cy:50,r:species==='sunflower'?13:7,fill:info.center}));
    }
    if (stage >= 6 && hasBud) svg.append(svgPath('M194 143Q211 121 217 111M201 130Q214 126 228 132M209 121Q205 113 207 109','none','#498052',4),svgElement('ellipse',{cx:217,cy:111,rx:6,ry:11,fill:'#81a363',transform:'rotate(37 217 111)'}));
  }
  if (design.form==='square') {
    svg.append(svgPath('M92 141 L225 141 209 207 108 207Z',glaze,'#594b36'),svgPath('M225 141L244 130 227 191 209 207Z','#6c624c'));
    svg.append(svgPath('M92 141L108 128H244L225 141Z','#473c2f'),svgPath('M109 137L118 130H229L219 137Z',watered?'#634633':'#9a694c'));
  } else if(design.form!=='round'){
    const height=design.outerYRmm[5][0],max=Math.max(...design.outerYRmm.map(p=>p[1])),scale=Math.min(85/max,80/height);
    const y=(h:number)=>207-h*scale;
    const left=design.outerYRmm.map(([h,r],i)=>`${i?'L':'M'}${160-r*scale} ${y(h)}`).join(' ');
    const right=[...design.outerYRmm].reverse().map(([h,r])=>`L${160+r*scale} ${y(h)}`).join(' ');
    const r=design.outerYRmm[5][1]*scale;
    svg.append(svgPath(left+right+'Z',glaze,'#594b36'),svgElement('ellipse',{cx:160,cy:y(height),rx:r,ry:Math.max(4,r*.18),fill:glaze,stroke:'#594b36'}),svgElement('ellipse',{cx:160,cy:y(height),rx:Math.max(2,r-5),ry:Math.max(2,r*.12),fill:watered?'#634633':'#493828'}));
  } else {
    svg.append(svgPath('M94 144C94 129 226 129 226 144C234 167 218 198 194 204Q160 214 126 204C102 198 86 167 94 144Z',glaze,'#594b36'));
    svg.append(svgElement('ellipse',{cx:160,cy:143,rx:66,ry:17,fill:glaze,stroke:'#594b36','stroke-width':2}),svgElement('ellipse',{cx:160,cy:144,rx:56,ry:11,fill:watered?'#634633':stage>0?'#9a694c':'#493828'}));
  }
  const strokes=potPatternStrokes(pattern);
  const mark = design.marks.find(m=>!hidesBaseMark(strokes,m))?.motif;
  const path = mark==='wave'?'M116 175Q127 165 138 175T160 175T182 175T204 175':mark==='stone'?'M116 170H204M116 180H204M134 170V180M160 170V180M186 170V180':mark==='pine'?'M160 161V190M160 173L143 164M160 179L177 169':mark==='rose'?'M160 165Q144 150 144 173Q134 185 160 183Q182 185 176 173Q176 153 160 165Z':'';
  if (path) svg.append(svgPath(path,'none','#5d4c32',2.1));
  for(const stroke of strokes){
    const path=stroke.points.map((p,i)=>`${i?'L':'M'}${(160+(p.u-.5)/.18*43).toFixed(2)} ${(204-p.v*59).toFixed(2)}`).join(' ');
    const line=svgPath(path,'none',design.glaze==='teal'?'#e4dfb0':'#654828',2.1);
    line.dataset.pattern=stroke.kind;line.dataset.diagram=JSON.stringify(stroke.points.map(p=>[p.u,p.v]));
    svg.append(line);
  }
  svg.append(svgPath('M112 156Q106 167 117 190','none','#fff6d2',4));
  return svg;
}
function villageIllustration(memory: MungapMemory, mode: PreviewState, chosen: GiftSlot): SVGSVGElement {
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
  if(!isBudSlot(chosen)){
    const state=boatGiftState(memory,chosen),visibleGift=mode!=='base'&&(state!=='empty'||mode==='gift'||mode==='reply');
    const reply=mode!=='base'&&(state==='replied'||state==='seen'||mode==='reply');
    svg.append(svgElement('rect',{x:8,y:4,width:196,height:54,rx:7,fill:'#f5e9ce',stroke:'#807052'}));
    const title=svgElement('text',{x:18,y:20,'font-size':13,'font-weight':700,fill:'#263523'});title.textContent=slots[chosen].label;svg.append(title);
    const note=svgElement('text',{x:18,y:39,'font-size':11,fill:'#263523'});note.textContent=reply?COPY.text075:visibleGift?COPY.text076:COPY.text077;svg.append(note);
    if(visibleGift){
      if(chosen==='cafe')svg.append(svgPath('M168 17Q164 30 157 35T161 48H188Q192 35 184 30L182 17Z','#bc874e','#72583f'));
      else if(chosen==='seat')bench(150,29);
      else if(chosen==='light')svg.append(svgPath('M176 49V18M164 20H188L182 31H170Z','none','#796344',4),svgElement('circle',{cx:176,cy:25,r:6,fill:'#f4cb72'}));
      else svg.append(svgPath('M176 48V28M164 25L176 14L188 25V39H164Z','#b38c58','#735a36',2),svgElement('circle',{cx:176,cy:28,r:4,fill:'#5d4530'}));
      if(reply)svg.append(svgElement('circle',{cx:195,cy:45,r:5,fill:'#e2be5b'}));
    }
  }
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
  private base: THREE.Mesh | null = null;
  private equipment: WorkshopEquipment | null = null;
  private equipmentMode: WorkshopEquipmentMode = 'display';
  private lost = false;
  private front = 0;
  private readonly onContextLost = (e: Event): void => { e.preventDefault(); this.lost = true; };
  private readonly onContextRestored = (): void => { this.lost = false; this.render(); };
  constructor(private readonly container: HTMLElement, renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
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
      this.base=base;this.stage.add(base);this.scene.add(this.stage);
      el.setAttribute('role','img');el.setAttribute('aria-label',T.potAlt);
      this.container.replaceChildren(el);
      if (typeof ResizeObserver !== 'undefined') { this.observer=new ResizeObserver(()=>this.render());this.observer.observe(this.container); }
    } catch (err) {
      this.dispose();
      throw err;
    }
  }
  private setEquipment(mode: WorkshopEquipmentMode):void {
    if(this.equipmentMode===mode)return;
    if(this.equipment){this.stage.remove(this.equipment.root);disposeModel(this.equipment.root);this.equipment=null;}
    this.equipmentMode=mode;
    if(this.base)this.base.visible=mode==='display';
    if(mode!=='display'){this.equipment=createWorkshopEquipment(mode);this.stage.add(this.equipment.root);}
    if(mode==='kiln'){this.camera.position.set(.58,.57,1.38);this.camera.lookAt(-.04,.2,0);}
    else if(mode==='wheel'||mode==='slab'){this.camera.position.set(.69,.52,1.02);this.camera.lookAt(0,.055,0);}
    else {this.camera.position.set(.49,.32,.62);this.camera.lookAt(0,.15,0);}
  }
  update(design:PotteryDesign, stage:number, watered:boolean, rotation:number, hasBud=true, pattern?:PotTravelPattern|null, savedPlant?:MungapPlant,equipmentMode:WorkshopEquipmentMode='display',firingProgress=0):void {
    this.setEquipment(equipmentMode);
    if(this.equipment?.turntable)this.equipment.turntable.rotation.y=rotation;
    this.equipment?.setFiringProgress?.(firingProgress);
    if(this.model){this.stage.remove(this.model);disposeModel(this.model);}
    this.model=createPotteryModel(design,{lod:0,soil:stage>0,watered,pattern});
    if(stage>0){const plant=createPlantModel(savedPlant?.species??'rugosa',{stage:stage as 1|2|3|4|5|6,color:savedPlant?.color??'pink',seed:savedPlant?.seed??17,lod:0,miniatureWidth:.24,watered});plant.position.y=potterySoilHeight(design);const bud=plant.getObjectByName('OffsetBud');if(bud)bud.visible=hasBud;this.model.add(plant);}
    this.renderer.domElement.setAttribute('aria-label',POTTERY_FORM_NAMES[design.form]+(stage>0?' · '+PLANT_INFO[savedPlant?.species??'rugosa'].name+COPY.text078:COPY.text078));
    this.front=potPatternStrokes(pattern).length?Math.atan2(.62,-.49):0;
    this.model.rotation.y=rotation+this.front;this.stage.add(this.model);this.render();
  }
  setRotation(rotation:number):void { if (this.model) { this.model.rotation.y = rotation+this.front;if(this.equipment?.turntable)this.equipment.turntable.rotation.y=rotation;this.render(); } }
  setFiringProgress(progress:number):void {if(this.equipment?.setFiringProgress){this.equipment.setFiringProgress(progress);this.render();}}
  render():void { if(this.lost)return;const w=this.container.clientWidth,h=this.container.clientHeight;if(w<1||h<1)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.render(this.scene,this.camera); }
  dispose():void {
    this.observer?.disconnect();this.observer=null;
    const el=this.renderer.domElement;
    el.removeEventListener('webglcontextlost',this.onContextLost);
    el.removeEventListener('webglcontextrestored',this.onContextRestored);
    disposeModel(this.stage);this.scene.clear();this.renderer.renderLists.dispose();el.remove();
  }
}

export function firstGrowthStage(ms:number): 3 | 4 | 5 | 6 { return ms>=4500?6:ms>=3000?5:ms>=1500?4:3; }
export function boatGiftState(memory:MungapMemory,slot:GiftSlot): 'empty'|'sent'|'away'|'replied'|'seen' {return memory.gifts.find(g=>g.slot===slot)?.state??'empty';}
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
  private archRead?:ArchipelagoRead;
  private motifs:Motifs={};
  private decorationId?:string;
  private restoring=false;
  private writable=false;
  private active=false;
  private opener:HTMLElement|null=null;
  private step:Step='loading';
  private villageBack:Step='welcome';
  private closeBack:Step='welcome';
  private selectedSlot:GiftSlot='fork';
  private selectedSource='';
  private place:MungapPanelPlace='aboard';
  private selectedPotId='';
  private initialInventory=false;
  private craftDesign=defaultPotteryDesign();
  private craftEditingId:string|null=null;
  private craftUndo:PotteryDesign[]=[];
  private craftMark='wave';
  private markU=.5;
  private markV=.61;
  private craftRaf=0;
  private spinLast:number|null=null;
  private wheelRunning=false;
  private fired=false;
  private kilnMs=0;
  private kilnLast:number|null=null;
    private plantSpecies:PlantSpecies='rugosa';
  private plantColor:string=PLANT_INFO.rugosa.color;
  private starting:'seed'|'seedling'='seed';
  private allFlowers=false;
  private growRaf=0;
  private growLast:number|null=null;
  private growCarry=0;
  private growPending=false;
  private growthPaused=false;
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
  // Both interactive views take turns using one WebGL context. Releasing
  // and recreating contexts during a panel transition can crash low-end GPUs.
  private previewRenderer:THREE.WebGLRenderer|null=null;
  private potPreview:PotPreview|null=null;
  private villagePreview:MungapPreview|null=null;
  private fallbackPot=false;
  private fallbackVillage=false;
  private life:MungapLifePanel|null=null;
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
    let drag:{x:number;y:number;id:number}|null=null;
    this.preview.addEventListener('pointerdown',e=>{
      if(this.step!=='craft-body'&&this.step!=='craft-mouth')return;
      drag={x:e.clientX,y:e.clientY,id:e.pointerId};this.preview.setPointerCapture?.(e.pointerId);
    });
    this.preview.addEventListener('pointercancel',()=>{drag=null;});
    this.preview.addEventListener('pointerup',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      const d=potteryDragDelta(e.clientX-drag.x,e.clientY-drag.y,this.preview.clientWidth);drag=null;
      this.preview.releasePointerCapture?.(e.pointerId);
      if(this.step==='craft-mouth')this.craftAdjust('mouth',d.radiusMm);
      else if(this.step==='craft-body')this.craftAdjust(Math.abs(d.heightMm)>Math.abs(d.radiusMm)?'height':'body',Math.abs(d.heightMm)>Math.abs(d.radiusMm)?d.heightMm:d.radiusMm);
    });
  }
  get isOpen():boolean{return this.active;}
  async open(trigger?:HTMLElement,place:MungapPanelPlace='aboard',initial?:'inventory'):Promise<void> {
    if(this.active)return;
    this.place=place;this.initialInventory=initial==='inventory'&&place!=='aboard';
    this.heading.textContent=place==='aboard'?T.title:place==='workshop'?MUNGAP_LAND_T.workshop:place==='fork'?MUNGAP_LAND_T.fork:place==='bench'?MUNGAP_LAND_T.bench:COPY.text079;
    this.active=true;this.opener=trigger??(document.activeElement instanceof HTMLElement?document.activeElement:null);this.resetDraft();this.step='loading';this.memory=null;this.archRead=undefined;this.warning='';this.conflict=false;this.fallbackPot=false;this.fallbackVillage=false;this.pause=false;
    this.dialog.showModal();this.render();this.closeButton.focus({preventScroll:true});await this.refresh();
    if(!this.active||this.initialInventory)return;
    if(place==='garden'||place==='plaza'||place==='cafe')void this.openLife(place==='plaza'?'village':place);
  }
  async refresh():Promise<void> {
    if(!this.active)return;const token=this.token;
    try{const result=await this.options.read();if(!this.active||token!==this.token)return;
      const was=this.memory,previous=this.archRead?.memory,priorOwners=this.archRead?.owners;this.memory=result.memory;this.writable=result.writable;this.archRead=result.archipelago;
      const current=this.archRead?.memory;
      const archChanged=previous&&current&&(previous.generation!==current.generation||previous.epoch!==current.epoch||previous.version!==current.version||priorOwners?.soya.epoch!==this.archRead?.owners.soya.epoch||priorOwners?.soya.version!==this.archRead?.owners.soya.version);
      if(this.step==='loading'){
        this.step=this.initialInventory?'inventory':this.place==='aboard'||this.place==='workshop'?(this.memory.firstWorkDone?'kept':'welcome'):'inventory';
        const fixed=fixedLandGiftSlot(this.place);
        if(fixed&&!this.initialInventory){this.villageBack=this.step;this.selectedSlot=fixed;this.villageMode='live';this.step='village';}
        if(this.step==='inventory'&&!this.inventoryPot)this.selectedPotId=this.memory.pots.find(p=>p.location!=='boatStand')?.id??this.boatPot?.id??'';
      }
      if(was&&this.dirty&&(was.generation!==this.memory.generation||was.epoch!==this.memory.epoch||previous&&current&&(previous.generation!==current.generation||previous.epoch!==current.epoch))){this.resetDraft();this.step=fixedLandGiftSlot(this.place)?'village':this.memory.firstWorkDone?'kept':'welcome';this.warning=T.resetDraftConflict;this.conflict=false;}
      else if(was&&(this.dirty||this.step==='confirm')&&(was.version!==this.memory.version||archChanged)){this.warning=T.draftConflict;this.conflict=true;this.pending=null;this.decorationId=undefined;}
      else if(!this.dirty&&this.step==='welcome'&&this.memory.firstWorkDone)this.step='kept';
      this.render();
    }catch{if(!this.active||token!==this.token)return;this.warning=T.readFailed;this.writable=false;this.render();}
  }
  setPaused(paused:boolean):void {this.pause=paused;this.lastFrame=null;this.growLast=null;this.spinLast=null;this.kilnLast=null;if(!paused&&this.step==='growth')this.startGrowth();if(!paused&&this.step==='plant-care')this.startPlantGrowth();if(!paused&&isCraftStep(this.step))this.startCraftAnimation();}
  close(force=false):void {
    if(!this.active)return;
    if(force){this.finishClose();return;}
    if(this.busy)return;
    if(this.dirty){this.closeBack=this.step;this.step='closeConfirm';this.stopGrowth();this.stopCraftAnimation();this.stopPlantGrowth();this.render();return;}
    this.finishClose();
  }
  dispose():void{this.close(true);this.life?.dispose();this.life=null;this.dialog.remove();}
  private finishClose():void {
    if(!this.active)return;this.active=false;this.options.greetingAudio?.cancelMungapClip?.();this.life?.close();this.token++;this.busy=false;this.stopGrowth();this.stopCraftAnimation();this.stopPlantGrowth();this.disposePreviews();
    if(this.dialog.open)this.dialog.close();this.resetDraft();this.options.onClose();this.opener?.focus({preventScroll:true});this.opener=null;
  }
  private resetDraft():void{this.dirty=false;this.busy=false;this.pending=null;this.form='round';this.glaze='honey';this.motif='wave';this.growth=0;this.watered=false;this.growthMs=0;this.rotation=0;this.motifs={};this.decorationId=undefined;this.restoring=false;this.craftEditingId=null;this.craftUndo=[];this.craftDesign=defaultPotteryDesign();this.wheelRunning=false;this.fired=false;this.kilnMs=0;this.stopCraftAnimation();this.stopPlantGrowth();this.plantSpecies='rugosa';this.plantColor=PLANT_INFO.rugosa.color;this.allFlowers=false;this.starting='seed';this.selectedSource='';}
  private trapFocus(e:KeyboardEvent):void {
    const nodes=Array.from(this.dialog.querySelectorAll<HTMLElement>('button:not([disabled]),select:not([disabled]),input:not([disabled]),[tabindex="0"]')).filter(n=>!n.hidden&&n.getClientRects().length>0);
    const first=nodes[0],last=nodes.at(-1);if(!first||!last)return;
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  }
  private escape():void {
    if(this.busy)return;
    if(isCraftStep(this.step)){
      const i=CRAFT_STEPS.indexOf(this.step);
      if(i>0)this.navigate(CRAFT_STEPS[i-1]);else{this.resetDraft();this.navigate('inventory');}
      return;
    }
    if(this.step==='plant-choice'||this.step==='plant-care'||this.step==='delete-pot'){this.navigate('inventory');return;}
    if(this.step==='inventory'){const fixed=fixedLandGiftSlot(this.place);if(fixed&&!this.initialInventory){this.selectedSlot=fixed;this.navigate('village');}else this.navigate(this.memory?.firstWorkDone?'kept':'welcome');return;}
    if(this.step==='closeConfirm'){this.navigate(this.closeBack);return;}
    if(this.step==='decorate'){this.resetDraft();this.navigate('kept');return;}
    if(this.step==='confirm'){this.navigate('village');return;}
    if(this.step==='village'){if(fixedLandGiftSlot(this.place))this.close();else this.navigate(this.villageBack);return;}
    const prev:Partial<Record<Step,Step>>={shape:'welcome',glaze:'shape',motif:'glaze',plant:'motif',water:'plant',growth:'water',save:'water'};
    const back=prev[this.step];if(back){if(this.step==='growth'||this.step==='save'){this.watered=false;this.growthMs=0;this.growth=3;}if(back==='welcome'){const restoring=this.restoring;this.resetDraft();this.navigate(restoring?'kept':'welcome');return;}this.navigate(back);return;}
    this.close();
  }
  private navigate(step:Step):void {if(step!==this.step)this.pending=null;this.stopGrowth();this.stopCraftAnimation();this.stopPlantGrowth();this.step=step;this.warning='';this.conflict=false;this.render();if(step==='growth')this.startGrowth();if(step==='plant-care')this.startPlantGrowth();if(isCraftStep(step))this.startCraftAnimation();}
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
  private get inventoryPot():MungapPot|undefined{return this.memory?.pots.find(p=>p.id===this.selectedPotId);}
  private get inventoryPlant():MungapPlant|undefined{return this.memory?.plants.find(p=>p.id===this.inventoryPot?.plantId);}
  private get isLand():boolean{return this.place!=='aboard';}
  private get landUnlocked():boolean{return this.isLand||!!this.options.walkableVillage;}
  private selectInventory():void {
    if(!this.inventoryPot)this.selectedPotId=this.memory?.pots.find(p=>p.location!=='boatStand')?.id??this.boatPot?.id??'';
    this.navigate('inventory');
  }
  private beginCraft(pot?:MungapPot,copy=false):void {
    this.resetDraft();this.dirty=true;this.craftEditingId=pot&&!copy?pot.id:null;
    this.craftDesign=pot?structuredClone(pot.design):defaultPotteryDesign('round');
    this.craftMark=this.craftDesign.marks[0]?.motif??'wave';this.markU=.5;this.markV=.61;
    this.navigate('craft-form');
  }
  private setCraftDesign(next:PotteryDesign):void{
    if(next===this.craftDesign||!validatePotDesign(next))return;
    this.craftUndo.push(structuredClone(this.craftDesign));if(this.craftUndo.length>40)this.craftUndo.shift();
    this.craftDesign=next;this.fired=false;this.kilnMs=0;this.pending=null;
  }
  private craftAdjust(kind:'height'|'body'|'mouth',delta:number):void {
    const next=adjustCraftProfile(this.craftDesign,kind,delta);
    this.warning=next===this.craftDesign?COPY.text080:'';
    this.setCraftDesign(next);this.render();
  }
  private stopCraftAnimation():void{
    if(this.craftRaf)cancelAnimationFrame(this.craftRaf);
    this.craftRaf=0;this.spinLast=null;this.kilnLast=null;
  }
  private startCraftAnimation():void{
    if(this.craftRaf||!this.active||!isCraftStep(this.step))return;
    const wheel=this.step==='craft-wheel'&&this.wheelRunning;
    const kiln=this.step==='craft-fire'&&this.kilnMs>0&&!this.fired;
    if(!wheel&&!kiln)return;
    const tick=(time:number)=>{
      this.craftRaf=0;
      if(!this.active||!isCraftStep(this.step))return;
      if(document.hidden||this.pause){this.spinLast=null;this.kilnLast=null;}
      else if(this.step==='craft-wheel'&&this.wheelRunning){
        if(this.spinLast!==null&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
          this.rotation+=Math.min(80,time-this.spinLast)*24*Math.PI/30000;
          this.potPreview?.setRotation(this.rotation);
        }
        this.spinLast=time;
      }else if(this.step==='craft-fire'&&this.kilnMs>0&&!this.fired){
        if(this.kilnLast!==null)this.kilnMs=Math.min(2500,this.kilnMs+Math.min(100,time-this.kilnLast));
        this.kilnLast=time;
        const bar=this.controls.querySelector('progress');if(bar)bar.value=this.kilnMs;
        this.potPreview?.setFiringProgress(this.kilnMs/2500);
        if(this.kilnMs>=2500){this.fired=true;this.navigate('craft-finish');return;}
      }else return;
      this.craftRaf=requestAnimationFrame(tick);
    };
    this.craftRaf=requestAnimationFrame(tick);
  }
  private stopPlantGrowth():void {
    if(this.growRaf)cancelAnimationFrame(this.growRaf);
    this.growRaf=0;this.growLast=null;this.growCarry=0;
  }
  private startPlantGrowth():void{
    if(this.growRaf||!this.active||this.step!=='plant-care')return;
    const tick=(time:number)=>{
      this.growRaf=0;
      if(!this.active||this.step!=='plant-care')return;
      const plant=this.inventoryPlant, pot=this.inventoryPot;
      if(document.hidden||!document.hasFocus()||this.pause||this.growthPaused||this.busy||this.conflict||!this.writable||!plant?.watered||pot?.location==='storage'||plant.growthMs>=MAX_GROWTH_MS){
        this.growLast=null;this.growCarry=0;
      }else{
        if(this.growLast!==null)this.growCarry+=Math.max(0,Math.min(100,time-this.growLast));this.growLast=time;
        if(this.growCarry>=1000&&!this.growPending){
          const ms=Math.floor(this.growCarry);this.growCarry-=ms;
          this.growPending=true;const generation=this.token;
          const expected=this.memory!,oldStage=growthStage(plant.growthMs);
          void this.options.apply(expected,{id:operationId(),action:'grow',ms}).then(result=>{
            if(generation!==this.token||!this.active)return;
            this.memory=result.memory;this.writable=result.writable;this.archRead=result.archipelago??this.archRead;
            if(!result.ok){this.warning=result.reason==='conflict'?T.draftConflict:T.storageFailure;this.growthPaused=true;}
            if(this.step==='plant-care'){
              const next=this.inventoryPlant;
              if(!result.ok||!next||oldStage!==growthStage(next.growthMs))this.render();
              else{const bar=this.controls.querySelector('progress');if(bar)bar.value=next.growthMs;const note=this.controls.querySelector('.mg-growth-note');if(note)note.textContent=this.growthNote(next);}
            }
          }).catch(()=>{if(generation===this.token&&this.active){this.warning=T.storageFailure;this.growthPaused=true;if(this.step==='plant-care')this.render();}}).finally(()=>{this.growPending=false;});
        }
      }
      this.growRaf=requestAnimationFrame(tick);
    };
    this.growRaf=requestAnimationFrame(tick);
  }
  private get giftSource():GiftSource|undefined{
    if(!this.memory)return;
    const sources=availableGiftSources(this.memory,this.selectedSlot);
    return sources.find(x=>x.id===this.selectedSource)??sources[0];
  }
  private async saveCraft():Promise<void>{
    if(this.step!=='craft-finish'||!this.fired||!validatePotDesign(this.craftDesign))return;
    const p=this.memory?.pots.find(p=>p.id===this.craftEditingId);
    if(this.craftEditingId&&!p){this.warning=COPY.text081;this.render();return;}
    const op:MungapOperation=this.pending??(p?{id:operationId(),action:'editPot',potId:p.id,revision:p.revision,design:this.craftDesign}:{id:operationId(),action:'createPot',location:'workshop',design:this.craftDesign});
    const ids=new Set(this.memory?.pots.map(x=>x.id));
    await this.commit(op,()=>{
      this.selectedPotId=p?.id??this.memory?.pots.find(x=>!ids.has(x.id))?.id??'';
      this.resetDraft();this.navigate('inventory');
    });
  }
  private async plantSelected():Promise<void>{
    const p=this.inventoryPot;if(!p||p.plantId||!isPotPlantable(p)||this.step!=='plant-choice')return;
    const op:MungapOperation=this.pending??{id:operationId(),action:'plant',potId:p.id,revision:p.revision,species:this.plantSpecies,color:this.plantColor,starting:this.starting,seed:17+this.memory!.version};
    await this.commit(op,()=>{this.growthPaused=false;this.navigate('plant-care');void this.options.greetingAudio?.playMungapClip?.('soil');});
  }
  private async openLife(mode:MungapLifeMode):Promise<void>{
    if(this.busy||mode==='garden'&&!this.isLand)return;
    this.stopPlantGrowth();
    this.life??=new MungapLifePanel({
      read:this.options.read,
      apply:(expected,op)=>this.options.apply(expected,op),
      terrain:()=>this.isLand&&this.options.walkableVillage?(this.options.gardenTerrain?.()??null):null,
      travel:this.options.readTravel,greetingAudio:this.options.greetingAudio,walkableVillage:this.options.walkableVillage,
      onCabin:this.options.archipelago?.onCabin?()=>{this.finishClose();this.options.archipelago?.onCabin?.();}:undefined,
      onClose:()=>{if(this.active){void this.refresh();if(this.step==='plant-care')this.startPlantGrowth();}},
    });
    await this.life.open(mode);
  }
  private lifeLinks():void{
    this.optionsGrid(...(this.isLand?[button('garden-life',COPY.text082,()=>void this.openLife('garden'))]:[]),
      button('cafe-life',COPY.text083,()=>void this.openLife('cafe')),
      button('festival-life',COPY.text084,()=>void this.openLife('festival')),
      button('memory-life',COPY.text085,()=>void this.openLife('memory')),
      button('secret-life',COPY.text086,()=>void this.openLife('secret')),
      button('village-life',COPY.text087,()=>void this.openLife('village')));
  }
  private showLifeButton():void{
    if(this.isLand)this.controls.append(button('inventory',COPY.text088,()=>this.selectInventory()));
    this.lifeLinks();
  }
  private get boatPot(){return this.memory?.pots.find(p=>p.location==='boatStand');}
  private get boatPlant(){return this.memory?.plants.find(p=>p.id===this.boatPot?.plantId);}
  private get draftDesign():PotteryDesign{return defaultPotteryDesign(this.form,this.glaze,this.motif);}
  private get editing():boolean{return this.step==='decorate'||this.step==='closeConfirm'&&this.closeBack==='decorate';}
  private existingPattern():PotTravelPattern|null{
    return this.archRead&&this.boatPot?patternForTarget(this.archRead,potRef(this.archRead.owners.mungap,this.boatPot)):null;
  }
  private draftPattern():PotTravelPattern|null{return this.archRead?patternForMotifs(this.archRead,this.motifs):null;}
  private visualMemory():MungapVisualMemory{
    const m=this.memory!,read=this.archRead;if(!read)return m;
    return {...m,travelPatterns:{
      pots:Object.fromEntries(m.pots.map(p=>[p.id,patternForTarget(read,potRef(m,p))])),
      gifts:Object.fromEntries(m.gifts.map(g=>[g.giftId,patternForGift(read,g.giftId)]))
    }};
  }
  private beginDecoration():void {
    if(!this.archRead||!this.boatPot||!this.archRead.writable)return;
    this.resetDraft();this.dirty=true;
    this.motifs=motifsForTarget(this.archRead,potRef(this.archRead.owners.mungap,this.boatPot));
    this.navigate('decorate');
  }
  private patternOptions():void{
    const a=this.archRead;
    if(!this.options.archipelago||!a)return;
    if(!a.writable){
      this.controls.append(el('p','mg-note',DJ_ARCH_T.mungapPanel01));
      if(!this.editing&&Object.keys(this.motifs).length)this.controls.append(button('clear-readonly-pattern',DJ_ARCH_T.mungapPanel02,()=>{this.motifs={};this.pending=null;this.selectedAction('clear-readonly-pattern');}));
      return;
    }
    const ink=a.memory.inks.map((i,n)=>({ref:inkRef(a.memory,i),label:DJ_ARCH_T.mungapPanel03(n+1, i.direction==='join'?DJ_ARCH_T.cabin13:DJ_ARCH_T.cabin14)}));
    const shore:{ref:NonNullable<Motifs['shore']>;label:string}[]=a.memory.shores.map((v,n)=>({ref:shoreRef(a.memory,v),label:DJ_ARCH_T.mungapPanel04(n+1)}));
    for(const [i,page] of a.owners.soya.pages.entries())for(const [j,sample] of page.samples.entries()){
      const ref=displayReference(a.owners.soya,{pageId:page.pageId,sampleId:sample.sampleId});
      if(ref&&sample.evidence!=='trace'&&potPatternStrokes(patternForMotifs(a,{shore:ref})).some(p=>p.kind==='shore'))shore.push({ref,label:DJ_ARCH_T.mungapPanel05(i+1, j+1)});
    }
    const m=a.owners.mungap;
    const flowers:{ref:NonNullable<Motifs['flower']>;label:string}[]=[];
    for(const [i,p] of m.pots.entries())if(p.id!==this.boatPot?.id&&m.plants.some(pl=>pl.id===p.plantId&&pl.species==='rugosa')){
      flowers.push({ref:potRef(m,p),label:DJ_ARCH_T.mungapPanel06(i+1)});
    }
    for(const [i,g] of m.gifts.entries())if(g.state==='seen'&&'species' in g.snapshot&&g.snapshot.species==='rugosa')flowers.push({ref:replyRef(m,g),label:DJ_ARCH_T.mungapPanel07(i+1)});
    const group=el('section','mg-travel-options');
    group.setAttribute('aria-label',DJ_ARCH_T.mungapPanel08);
    const one=<K extends keyof Motifs>(key:K,title:string,empty:string,guide:string,items:{ref:NonNullable<Motifs[K]>;label:string}[])=>{
      const label=el('label','mg-travel-choice',title),select=el('select','mg-btn');
      select.dataset.mgAction='travel-'+key;
      const base=el('option','',empty);base.value='';select.append(base);
      const selected=this.motifs[key];
      const available=items.filter(({ref})=>key!=='shore'||potPatternStrokes(patternForMotifs(a,{shore:ref as NonNullable<Motifs['shore']>})).some(p=>p.kind==='shore'));
      for(const [i,{ref,label:text}] of available.entries()){
        const op=el('option','',text);op.value=String(i+1);select.append(op);
        if(equal(selected,ref))select.value=op.value;
      }
      if(selected&&!available.some(x=>equal(x.ref,selected))){
        const missing=el('option','',DJ_ARCH_T.mungapPanel09);missing.value='missing';select.append(missing);select.value='missing';
      }
      select.addEventListener('change',()=>{
        if(select.value==='missing')return;
        if(!select.value)delete this.motifs[key];else this.motifs[key]=available[Number(select.value)-1].ref as Motifs[K];
        this.pending=null;this.decorationId=undefined;this.selectedAction('travel-'+key);
      });
      label.append(select);group.append(label);
      if(!available.length)group.append(el('p','mg-preview-label',guide));
    };
    one('ink',DJ_ARCH_T.mungapPanel10,DJ_ARCH_T.mungapPanel11,DJ_ARCH_T.mungapPanel12,ink);
    if(this.options.archipelago.shoreDecoration)one('shore',DJ_ARCH_T.mungapPanel13,DJ_ARCH_T.mungapPanel14,DJ_ARCH_T.mungapPanel15,shore);
    one('flower',DJ_ARCH_T.mungapPanel16,DJ_ARCH_T.mungapPanel14,DJ_ARCH_T.mungapPanel17,flowers);
    this.controls.append(group);
  }
  private rendererForPreview():THREE.WebGLRenderer {
    return this.previewRenderer??=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
  }
  private disposePreviews():void {
    this.potPreview?.dispose();this.potPreview=null;this.villagePreview?.dispose();this.villagePreview=null;
    this.previewRenderer?.dispose();this.previewRenderer?.forceContextLoss();this.previewRenderer=null;this.preview.replaceChildren();
  }
  private viewVillage():boolean{return this.step==='village'||this.step==='confirm'||(this.step==='closeConfirm'&&this.closeBack==='village');}
  private updatePreview():void {
    if(this.step==='loading'||!this.memory){this.disposePreviews();this.preview.hidden=true;this.tools.replaceChildren();this.caption.textContent='';return;}
    this.preview.hidden=false;
    this.preview.classList.toggle('mg-shape-edit',this.step==='craft-body'||this.step==='craft-mouth');
    if(this.viewVillage()) {
      this.potPreview?.dispose();this.potPreview=null;
      if(!this.villagePreview&&!this.fallbackVillage){this.preview.replaceChildren();try{this.villagePreview=new MungapPreview(this.preview,{ground:this.options.previewGround,water:this.options.getWater?.(),walkable:this.options.walkableVillage,renderer:this.rendererForPreview()});}catch{this.fallbackVillage=true;}}
      const mode=this.step==='confirm'?'proposal':this.villageMode;
      if(this.villagePreview){try{this.villagePreview.update(this.visualMemory(),mode,this.selectedSlot,this.giftSource);}catch{this.villagePreview.dispose();this.villagePreview=null;this.fallbackVillage=true;}}
      if(!this.villagePreview)this.preview.replaceChildren(villageIllustration(this.memory,mode==='proposal'?'gift':mode,this.selectedSlot));
      this.tools.replaceChildren(button('base-preview',mode==='base'?T.livePreview:T.basePreview,()=>{this.villageMode=mode==='base'?'live':'base';this.updatePreview();},'mg-btn mg-small'));
      if(this.step==='confirm')this.tools.replaceChildren();
      this.caption.textContent=isBudSlot(this.selectedSlot)?this.villagePreview?T.villageCaption:T.villageFallbackCaption:COPY.format089(slots[this.selectedSlot].label, this.villagePreview?COPY.text090:COPY.text091);
      return;
    }
    this.villagePreview?.dispose();this.villagePreview=null;
    const editingCraft=isCraftStep(this.step)||this.step==='closeConfirm'&&isCraftStep(this.closeBack);
    const inventoryView=this.step==='inventory'||this.step==='plant-care'||this.step==='plant-choice'||this.step==='delete-pot';
    const chosen=inventoryView?this.inventoryPot:this.boatPot;
    const savedPlant=inventoryView?this.inventoryPlant:this.boatPlant;
    const showExisting=!editingCraft&&(inventoryView||this.memory.firstWorkDone&&(!this.dirty||this.editing));
    const design=editingCraft?this.craftDesign:showExisting&&chosen?chosen.design:this.draftDesign;
    const plantPreview=this.step==='plant-choice'&&!savedPlant?{id:'preview',species:this.plantSpecies,color:this.plantColor,seed:17,watered:false,growthMs:this.starting==='seed'?0:30000,firstMatured:false,budSerial:0,availableBudId:null,pendingGiftId:null}:undefined;
    const visualPlant=plantPreview??(showExisting?savedPlant:undefined);
    const stage=visualPlant?growthStage(visualPlant.growthMs):editingCraft||inventoryView?0:this.growth;
    const watered=visualPlant?visualPlant.watered:editingCraft||inventoryView?false:this.watered;
    const hasBud=visualPlant?!!visualPlant.availableBudId:!showExisting;
    const pattern=editingCraft?null:inventoryView&&chosen&&this.archRead?patternForTarget(this.archRead,potRef(this.memory,chosen)):this.dirty?this.draftPattern():this.existingPattern();
    if(!this.potPreview&&!this.fallbackPot){try{this.potPreview=new PotPreview(this.preview,this.rendererForPreview());}catch{this.fallbackPot=true;}}
    const equipmentMode:WorkshopEquipmentMode=this.step==='craft-fire'?'kiln':this.step==='craft-wheel'?(design.form==='square'||design.form==='wall'?'slab':'wheel'):'display';
    if(this.potPreview){try{this.potPreview.update(design,stage,watered,this.rotation,hasBud,pattern,visualPlant,equipmentMode,this.kilnMs/2500);}catch{this.potPreview.dispose();this.potPreview=null;this.fallbackPot=true;}}
    if(!this.potPreview)this.preview.replaceChildren(potIllustration(design,stage,watered,hasBud,pattern,visualPlant?.species,visualPlant?.color));
    this.tools.replaceChildren();if(this.potPreview){
      if(this.options.archipelago)this.tools.append(button('rotate-left',DJ_ARCH_T.mungapPanel18,()=>{this.rotation-=Math.PI/12;this.potPreview?.setRotation(this.rotation);},'mg-btn mg-small'));
      this.tools.append(button('rotate',T.rotate,()=>{this.rotation+=Math.PI/12;this.potPreview?.setRotation(this.rotation);},'mg-btn mg-small'));
      if(this.options.archipelago)this.tools.append(button('rotate-reset',DJ_ARCH_T.mungapPanel19,()=>{this.rotation=0;this.potPreview?.setRotation(0);},'mg-btn mg-small'));
    }
    this.caption.textContent=editingCraft?COPY.text092:inventoryView&&!chosen?COPY.text093:(this.memory.firstWorkDone&&!this.boatPot&&!this.dirty?DJ_ARCH_T.mungapPanel20:'')+(this.potPreview?(this.place==='aboard'?T.potCaption:MUNGAP_LAND_T.potCaption):T.potFallbackCaption);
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
  private placeChoice(slot:GiftSlot):HTMLButtonElement {
    const place=slots[slot], state=boatGiftState(this.memory!,slot);const b=button(`slot-${slot}`,'',()=>{this.selectedSlot=slot;this.selectedSource='';this.pending=null;this.villageMode='live';this.selectedAction(`slot-${slot}`);},'mg-btn mg-choice mg-place');
    b.setAttribute('aria-pressed',String(this.selectedSlot===slot));b.append(el('strong','',place.label),el('span','mg-choice-detail',state==='empty'?place.before:state==='replied'||state==='seen'?place.reply:isBudSlot(slot)?T.giftSentHint:COPY.text094));return b;
  }
  private showVillage(from:Step):void {this.villageBack=from;this.villageMode='live';this.selectedSlot=this.memory?.gifts.find(g=>g.state==='replied'&&(this.landUnlocked||isBudSlot(g.slot)))?.slot??'fork';this.selectedSource='';this.navigate('village');}
  private compare():HTMLElement {
    const grid=el('div','mg-comparison'),source=this.giftSource;
    if(source?.pot){
      const design=source.pot.design,plant=source.plant;
      const pat=this.archRead?patternForTarget(this.archRead,potRef(this.memory!,source.pot)):null;
      for(const [label,stage] of [[isBudSlot(this.selectedSlot)?T.originalPot:COPY.text095,plant?growthStage(plant.growthMs):0],[isBudSlot(this.selectedSlot)?T.budFor(slots[this.selectedSlot].person):COPY.text096,plant?3:0]] as const){
        const f=el('figure');f.append(potIllustration(design,stage,!!plant?.watered,stage===6,pat,plant?.species,plant?.color),el('figcaption','',label));grid.append(f);
      }
    }else if(source){
      for(const label of [COPY.text095,COPY.text096]){
        const f=el('figure');f.append(el('p','mg-copy-card',source.label),el('figcaption','',label));grid.append(f);
      }
    }
    return grid;
  }
  private inventoryScreen():void{
    const m=this.memory!,pot=this.inventoryPot,plant=this.inventoryPlant;
    this.headingText(COPY.text097,COPY.format098(m.pots.length, MUNGAP_LIMITS.pots, m.plants.length, MUNGAP_LIMITS.plants));
    if(m.pots.length){
      const label=el('label','mg-travel-choice',COPY.text099),select=el('select','mg-btn');
      select.dataset.mgAction='inventory-select';
      for(const [i,p] of m.pots.entries()){
        const op=el('option','',`${i+1}. ${POTTERY_FORM_NAMES[p.design.form]} · ${LOCATION_NAMES[p.location]}`);op.value=p.id;select.append(op);
      }
      if(pot)select.value=pot.id;else{const option=el('option','',COPY.text100);option.value='';option.textContent=COPY.text100;select.prepend(option);select.value='';}
      select.addEventListener('change',()=>{this.selectedPotId=select.value;this.selectedAction('inventory-select');});label.append(select);this.controls.append(label);
    }else this.controls.append(el('p','mg-note',COPY.text101));
    if(pot){
      this.controls.append(el('p','mg-note',`${POTTERY_FORM_NAMES[pot.design.form]} · ${LOCATION_NAMES[pot.location]}${plant?` · ${PLANT_INFO[plant.species].name} ${GROWTH_NAMES[growthStage(plant.growthMs)]}`:''}`));
      if(plant){
        const b=button('care-plant',COPY.text102,()=>{this.growthPaused=false;this.navigate('plant-care');});this.controls.append(b);
      }else if(isPotPlantable(pot)){
        const b=button('choose-flower',COPY.text103,()=>{this.pending=null;this.allFlowers=false;this.plantSpecies=PLANT_INFO.rugosa.season===m.season?'rugosa':PLANT_SPECIES.find(x=>PLANT_INFO[x].season===m.season)!;this.starting='seed';this.plantColor=PLANT_INFO[this.plantSpecies].color;this.navigate('plant-choice');});b.disabled=!this.writable;this.controls.append(b);
      }
      const move=el('label','mg-travel-choice',COPY.text104);
      const destinations=el('select','mg-btn');destinations.dataset.mgAction='pot-location';destinations.disabled=!this.writable;
      for(const key of Object.keys(LOCATION_NAMES) as PotLocation[]){
        if(!canStoreAt(pot,key)&&key!==pot.location)continue;
        if(key==='boatStand'&&this.boatPot&&this.boatPot.id!==pot.id)continue;
        const option=el('option','',LOCATION_NAMES[key]);option.value=key;destinations.append(option);
      }
      destinations.value=pot.location;destinations.addEventListener('change',()=>{
        const op:MungapOperation={id:operationId(),action:'movePot',potId:pot.id,revision:pot.revision,location:destinations.value as PotLocation};
        void this.commit(op,()=>this.navigate('inventory'));
      });move.append(destinations);this.controls.append(move);
      const edit=button('edit-pot',COPY.text105,()=>this.beginCraft(pot));
      const copy=button('copy-pot',COPY.text106,()=>this.beginCraft(pot,true));
      const del=button('delete-pot',COPY.text107,()=>this.navigate('delete-pot'));
      for(const b of [edit,copy,del])b.disabled=!this.writable;
      this.optionsGrid(edit,copy,del);
    }
    this.controls.append(button('village',COPY.text108,()=>this.showVillage('inventory')));this.lifeLinks();
    this.secondary('back',T.back,()=>this.escape());
    this.primary('new-pot',COPY.text109,()=>this.beginCraft()).disabled=!this.writable||m.pots.length>=MUNGAP_LIMITS.pots;
    if(m.pots.length>=MUNGAP_LIMITS.pots)this.controls.append(el('p','mg-note',COPY.text110));
  }
  private plantChoiceScreen():void{
    const pot=this.inventoryPot;if(!pot){this.headingText(COPY.text111);this.secondary('back',T.back,()=>this.navigate('inventory'));return;}
    this.headingText(COPY.text103,COPY.text112);
    const visible=this.allFlowers?PLANT_SPECIES:PLANT_SPECIES.filter(p=>PLANT_INFO[p].season===this.memory!.season);
    for(const species of visible){
      const i=PLANT_INFO[species],b=this.drawChoice('flower-'+species,i.name,this.plantSpecies===species,()=>{this.plantSpecies=species;this.plantColor=i.color;this.pending=null;this.selectedAction('flower-'+species);},undefined,i.color);
      b.append(el('span','mg-choice-detail',`${SEASON_NAMES[i.season]} · ${i.height.toFixed(2)}m · ${FLOWER_NOTES[species]}`));this.controls.append(b);
    }
    this.controls.append(button('all-flowers',this.allFlowers?COPY.text113:COPY.text114,()=>{this.allFlowers=!this.allFlowers;this.selectedAction('all-flowers');}));
    const palette=[{id:PLANT_INFO[this.plantSpecies].color,label:COPY.text115},{id:'#F8F0DF',label:COPY.text116},{id:'#DF6683',label:COPY.text117},{id:'#A38BC9',label:COPY.text118}];
    this.controls.append(el('p','mg-preview-label',COPY.text119));
    this.optionsGrid(...palette.filter((c,i)=>palette.findIndex(x=>x.id===c.id)===i).map((c,i)=>this.drawChoice('color-'+i,c.label,this.plantColor===c.id,()=>{this.plantColor=c.id;this.pending=null;this.selectedAction('color-'+i);},undefined,c.id)));
    this.optionsGrid(...(['seed','seedling'] as const).map(x=>this.drawChoice(x,x==='seed'?COPY.text045:COPY.text120,this.starting===x,()=>{this.starting=x;this.pending=null;this.selectedAction(x);})));
    this.controls.append(el('p','mg-note',COPY.format121(PLANT_INFO[this.plantSpecies].name, this.starting==='seed'?COPY.text045:COPY.text120, POTTERY_FORM_NAMES[pot.design.form])));
    this.secondary('back',T.back,()=>this.navigate('inventory'));
    this.primary('plant-selected',COPY.text122,()=>void this.plantSelected()).disabled=!this.writable||!!pot.plantId||pot.location==='storage'||this.memory!.plants.length>=MUNGAP_LIMITS.plants;
    if(pot.location==='storage')this.controls.append(el('p','mg-note',COPY.text123));
  }
  private growthNote(plant:MungapPlant):string{
    return COPY.format124(Math.floor(plant.growthMs/1000), plant.availableBudId?COPY.text125:plant.pendingGiftId?COPY.text126:COPY.text127);
  }
  private splashEffect():void{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const overlay=el('div','mg-water-effect');overlay.setAttribute('aria-hidden','true');
    for(let i=0;i<7;i++){const drop=el('i');drop.style.setProperty('--drop',String(i));overlay.append(drop);}
    this.preview.append(overlay);overlay.addEventListener('animationend',e=>{if(e.target===overlay)overlay.remove();});
  }
  private plantCareScreen():void{
    const p=this.inventoryPot,plant=this.inventoryPlant;
    if(!p||!plant){this.headingText(COPY.text128);this.secondary('back',T.back,()=>this.navigate('inventory'));return;}
    const stage=growthStage(plant.growthMs);
    this.headingText(PLANT_INFO[plant.species].name,`${GROWTH_NAMES[stage]} · ${stage}/6 · ${plant.watered?COPY.text129:COPY.text130}`);
    const progress=el('progress');progress.max=MAX_GROWTH_MS;progress.value=plant.growthMs;progress.setAttribute('aria-label',COPY.text131);
    this.controls.append(progress,el('p','mg-note mg-growth-note',this.growthNote(plant)));
    if(p.location==='storage')this.controls.append(el('p','mg-note',COPY.text132));
    if(!plant.watered&&p.location!=='storage'){
      const b=button('water-plant',COPY.text133,()=>void this.commit(this.pending??{id:operationId(),action:'water',plantId:plant.id},()=>{this.growthPaused=false;this.navigate('plant-care');this.splashEffect();}));b.disabled=!this.writable;this.controls.append(b);
    }
    if(plant.watered&&stage!==6&&p.location!=='storage'){
      const b=button('pause-growth',this.growthPaused?COPY.text134:COPY.text135,()=>{this.growthPaused=!this.growthPaused;this.selectedAction('pause-growth');});b.disabled=!this.writable;this.controls.append(b);
    }
    if(plant.availableBudId)this.controls.append(button('share-plant',COPY.text136,()=>{this.showVillage('plant-care');this.selectedSource=plant.id;this.render();}));
    this.primary('back',COPY.text137,()=>this.navigate('inventory'));
  }
  private craftScreen(step:CraftStep):void{
    const index=CRAFT_STEPS.indexOf(step),d=this.craftDesign;
    this.headingText(`${index+1}/8 · ${CRAFT_LABELS[index]}`);
    const progress=el('progress');progress.max=8;progress.value=index+1;progress.setAttribute('aria-label',COPY.text138);this.controls.append(progress);
    const editing=this.memory?.pots.find(p=>p.id===this.craftEditingId);
    if(step==='craft-form'){
      const allowed=POTTERY_FORMS.filter(f=>(!editing?.plantId||PLANTER_FORMS.includes(f))&&(!editing||canStoreAt({...editing,design:defaultPotteryDesign(f)},editing.location)));
      this.controls.append(el('p','',COPY.text139));
      this.optionsGrid(...allowed.map(f=>this.drawChoice('craft-'+f,POTTERY_FORM_NAMES[f],d.form===f,()=>{this.setCraftDesign(defaultPotteryDesign(f,d.glaze));this.selectedAction('craft-'+f);})));
    }else if(step==='craft-wheel'){
      const flat=d.form==='square'||d.form==='wall';
      this.controls.append(el('p','',flat?COPY.text140:COPY.text141));
      const b=button('wheel-start',flat?COPY.text142:this.wheelRunning?COPY.text143:COPY.text144,()=>{
        if(flat){this.navigate('craft-body');return;}this.wheelRunning=!this.wheelRunning;this.selectedAction('wheel-start');this.startCraftAnimation();
      });this.controls.append(b);
    }else if(step==='craft-body'||step==='craft-mouth'){
      this.controls.append(el('p','',COPY.text145));
      const controls=step==='craft-body'?['height','body'] as const:['mouth'] as const;
      for(const kind of controls){
        const value=kind==='height'?d.outerYRmm[5][0]:kind==='body'?d.outerYRmm[2][1]:d.outerYRmm[5][1];
        const label=kind==='height'?COPY.text146:kind==='body'?COPY.text147:COPY.text148;
        this.controls.append(el('p','mg-note',`${label}: ${value}mm`));this.optionsGrid(button(kind+'-minus','−5 mm',()=>this.craftAdjust(kind,-5)),button(kind+'-plus','+5 mm',()=>this.craftAdjust(kind,5)));
      }
    }else if(step==='craft-mark'){
      this.controls.append(el('p','',COPY.format149(d.marks.length)));
      this.optionsGrid(...POTTERY_MOTIFS.filter((m,i)=>i<10||this.memory!.patternsUnlocked.includes(m)||d.marks.some(x=>x.motif===m)).map(m=>this.drawChoice('stamp-'+m,MOTIF_NAMES[m],this.craftMark===m,()=>{this.craftMark=m;this.selectedAction('stamp-'+m);})));
      for(const [axis,label,val] of [['u',COPY.text150,this.markU],['v',COPY.text146,this.markV]] as const){
        const row=el('label','mg-travel-choice',label),range=el('input','mg-range');
        range.type='range';range.min='0';range.max='1';range.step='.05';range.value=String(val);range.setAttribute('aria-label',label);
        range.addEventListener('input',()=>{if(axis==='u')this.markU=Number(range.value);else this.markV=Number(range.value);});
        row.append(range);this.controls.append(row);
      }
      const stamp=button('stamp-apply',COPY.text151,()=>{this.setCraftDesign(addPotteryMark(d,{motif:this.craftMark,u:this.markU,v:this.markV}));this.selectedAction('stamp-apply');});
      stamp.disabled=d.marks.length>=3;this.controls.append(stamp);
      for(const [i,mark] of d.marks.entries()){
        this.controls.append(button('stamp-remove-'+i,COPY.format152(MOTIF_NAMES[mark.motif]),()=>{this.setCraftDesign({...d,marks:d.marks.filter((_,j)=>i!==j)});this.render();}));
      }
      if(d.marks.length>=3)this.controls.append(el('p','mg-note',COPY.text153));
    }else if(step==='craft-glaze'){
      this.controls.append(el('p','',COPY.text154));
      this.optionsGrid(...glazes.map(g=>this.drawChoice('craft-glaze-'+g.id,g.label,d.glaze===g.id,()=>{this.setCraftDesign({...d,glaze:g.id});this.selectedAction('craft-glaze-'+g.id);},undefined,g.color)));
    }else if(step==='craft-fire'){
      this.controls.append(el('p','mg-note',COPY.text155));
      const bar=el('progress');bar.max=2500;bar.value=this.kilnMs;bar.setAttribute('aria-label',COPY.text156);this.controls.append(bar);
      const b=button('kiln-start',COPY.text157,()=>{this.kilnMs=1;this.fired=false;this.render();this.startCraftAnimation();});b.disabled=this.kilnMs>0&&!this.fired;this.controls.append(b);
    }else{
      this.controls.append(el('p','mg-note',COPY.format158(POTTERY_FORM_NAMES[d.form], d.outerYRmm[5][0], d.marks.length)));
    }
    if(this.craftUndo.length&&step!=='craft-finish')this.controls.append(button('craft-undo',COPY.text159,()=>{this.craftDesign=this.craftUndo.pop()!;this.fired=false;this.kilnMs=0;this.pending=null;this.render();}));
    this.secondary('back',index===0?COPY.text160:T.back,()=>this.escape());
    if(step==='craft-fire')this.primary('kiln-skip',COPY.text161,()=>{this.fired=true;this.kilnMs=2500;this.navigate('craft-finish');});
    else if(step==='craft-finish')this.primary('craft-save',COPY.text162,()=>void this.saveCraft()).disabled=!this.writable||this.conflict||!this.fired||this.busy||!editing&&this.memory!.pots.length>=MUNGAP_LIMITS.pots;
    else this.primary('craft-next',CRAFT_LABELS[index+1],()=>this.navigate(CRAFT_STEPS[index+1]));
  }
  private render():void {
    const focused=document.activeElement instanceof HTMLElement&&this.dialog.contains(document.activeElement)?document.activeElement.dataset.mgAction:undefined;
    this.controls.replaceChildren();this.footer.replaceChildren();this.closeButton.disabled=this.busy;
    this.headerStatus.textContent=this.busy?T.saving:this.options.persistent===false?T.temporary:!this.writable&&this.memory?T.readOnly:this.memory?.firstWorkDone?T.hasWork:this.place==='aboard'?T.aboard:MUNGAP_LAND_T.status;
    this.updatePreview();
    if(this.warning){const n=el('p','mg-error',this.warning);n.setAttribute('role','alert');this.controls.append(n);}
    if(this.memory&&!this.writable){this.controls.append(el('p','mg-note',T.readOnlyHint),button('read-again',T.reread,()=>void this.refresh()));}
    if(this.options.persistent===false&&this.step==='welcome')this.controls.append(el('p','mg-note',T.temporaryHint));
    if(this.conflict){
      const craft=isCraftStep(this.step)||this.step==='closeConfirm'&&isCraftStep(this.closeBack);
      const latest=craft?this.memory?.pots.find(p=>p.id===this.craftEditingId):this.boatPot;
      if(this.dirty&&latest){const comparison=el('div','mg-comparison');for(const [design,label] of [[latest.design,T.latestPot],[craft?this.craftDesign:this.draftDesign,T.myDraft]] as const){const f=el('figure');f.append(potIllustration(design,6,true),el('figcaption','',label));comparison.append(f);}this.controls.append(comparison);}
      this.controls.append(button('accept-latest',T.latest,()=>{this.conflict=false;this.pending=null;this.decorationId=undefined;this.warning='';if(this.step==='confirm')this.navigate('village');else if(this.memory?.firstWorkDone&&!this.restoring&&!this.editing&&!isCraftStep(this.step)){this.resetDraft();this.navigate('kept');}else this.render();}));
    }
    switch(this.step){
      case 'loading':this.headingText(T.loading);if(this.warning)this.primary('read-again',T.retry,()=>void this.refresh());break;
      case 'welcome':
        this.headingText(T.welcome,this.place==='aboard'?T.welcomeBody:MUNGAP_LAND_T.welcome);this.controls.append(el('p','mg-note',T.flowerNote));
        this.showLifeButton();
        this.secondary('look',T.look,()=>this.showVillage('welcome'));this.primary('start',T.firstWork,()=>{this.resetDraft();this.dirty=true;this.navigate('shape');}).disabled=!this.writable;break;
      case 'shape':
        this.headingText(T.chooseShape,T.shapeBody);this.optionsGrid(...(['round','square'] as const).map(f=>this.drawChoice(f,f==='round'?T.round:T.square,this.form===f,()=>{this.form=f;this.pending=null;this.selectedAction(f);},f==='round'?'○':'□')));this.secondary('back',T.back,()=>this.escape());this.primary('next-glaze',T.chooseGlaze,()=>this.navigate('glaze'));break;
      case 'glaze':
        this.headingText(T.glazeTitle,T.glazeBody);this.optionsGrid(...glazes.map(g=>this.drawChoice(g.id,g.label,this.glaze===g.id,()=>{this.glaze=g.id;this.pending=null;this.selectedAction(g.id);},undefined,g.color)));this.secondary('back',T.back,()=>this.escape());this.primary('next-motif',T.chooseMotif,()=>this.navigate('motif'));break;
      case 'motif':
        this.headingText(T.motifTitle,T.motifBody);this.optionsGrid(...motifs.map(m=>this.drawChoice(m.id,m.label,this.motif===m.id,()=>{this.motif=m.id;this.pending=null;this.selectedAction(m.id);},m.mark)));this.patternOptions();this.secondary('back',T.back,()=>this.escape());
        if(this.restoring)this.primary('next-plant',DJ_ARCH_T.mungapPanel21,()=>void this.restorePot()).disabled=!this.writable||this.conflict||this.busy;
        else this.primary('next-plant',T.choosePlant,()=>this.navigate('plant'));break;
      case 'plant':
        this.headingText(T.rugosa,T.plantBody);this.secondary('back',T.back,()=>this.escape());this.primary('plant',T.plant,()=>{this.growth=3;this.watered=false;this.navigate('water');});break;
      case 'water':
        this.headingText(T.waterTitle,T.waterBody);this.secondary('back',T.back,()=>this.escape());this.primary('water',T.water,()=>{this.watered=true;this.growthMs=0;this.navigate('growth');});break;
      case 'growth': {
        this.headingText(T.growthTitle,T.growthBody);const wrap=el('div','mg-progress');const p=el('progress');p.max=4500;p.value=this.growthMs;p.setAttribute('aria-label',T.growthAria);wrap.append(p,el('span','',T.growthDuration));this.controls.append(wrap);this.secondary('back',T.back,()=>this.escape());this.primary('skip',T.skip,()=>this.finishGrowth());break;}
      case 'save':
        this.headingText(T.complete,T.completeBody);if(this.options.archipelago&&this.warning)this.controls.append(button('choose-pattern-again',DJ_ARCH_T.mungapPanel22,()=>{this.pending=null;this.conflict=false;this.navigate('motif');}));this.secondary('back',T.back,()=>this.escape());this.primary('save',this.busy?T.storing:T.save,()=>void this.saveFirst()).disabled=!this.writable||this.busy||this.conflict||!!this.memory?.firstWorkDone;break;
      case 'kept': {
        this.headingText(this.boatPot?T.myPot:T.firstStory,this.boatPot?T.myPotBody:T.noPotBody);
        const pending=this.memory?.gifts.find(g=>g.state==='sent'||g.state==='away');const reply=this.memory?.gifts.find(g=>g.state==='replied');
        if(this.boatPlant?.availableBudId)this.controls.append(el('p','mg-note',T.budNote));
        else if(reply)this.controls.append(el('p','mg-note',T.replyHint));
        else if(pending)this.controls.append(el('p','mg-note',T.pendingHint));
        if(this.boatPot&&this.archRead&&this.options.archipelago){
          this.controls.append(button('decorate',DJ_ARCH_T.mungapPanel23,()=>this.beginDecoration()));
          (this.controls.lastElementChild as HTMLButtonElement).disabled=!this.archRead.writable||!this.writable;
          if(this.options.archipelago.onCabin&&this.place==='aboard')this.controls.append(button('cabin',DJ_ARCH_T.mungapPanel24,()=>{this.finishClose();this.options.archipelago?.onCabin?.();}));
        } else if(this.options.archipelago&&!this.boatPot&&this.memory){
          const stored=this.memory.pots.filter(p=>p.location==='storage'&&['round','square'].includes(p.design.form));
          for(const [i,p] of stored.entries()){
            const b=button('restore-'+i,DJ_ARCH_T.mungapPanel25(i+1),()=>void this.commit({id:operationId(),action:'movePot',potId:p.id,revision:p.revision,location:'boatStand'},()=>this.navigate('kept')));
            b.disabled=!this.writable;this.controls.append(b);
          }
          if(!stored.length){const b=button('new-empty',DJ_ARCH_T.mungapPanel26,()=>{this.resetDraft();this.dirty=true;this.restoring=true;this.navigate('shape');});b.disabled=!this.writable;this.controls.append(b);}
        }
        if(this.options.archipelago&&this.boatPot&&!this.boatPlant){
          const pot=this.boatPot,b=button('plant-existing',DJ_ARCH_T.mungapPanel27,()=>void this.commit({id:operationId(),action:'plant',potId:pot.id,revision:pot.revision,species:'rugosa',color:'pink',starting:'seedling',seed:17},()=>this.navigate('kept')));
          b.disabled=!this.writable;this.controls.append(b);
        }else if(this.options.archipelago&&this.boatPlant&&!this.boatPlant.watered){
          const plant=this.boatPlant,b=button('water-existing',DJ_ARCH_T.mungapPanel28,()=>void this.commit({id:operationId(),action:'water',plantId:plant.id},()=>this.navigate('kept')));
          b.disabled=!this.writable;this.controls.append(b);
        }
        this.showLifeButton();
        this.secondary('later',T.later,()=>this.close());this.primary('village',T.village,()=>this.showVillage('kept'));break;}
      case 'decorate': {
        this.headingText(DJ_ARCH_T.mungapPanel29,DJ_ARCH_T.mungapPanel30);
        this.patternOptions();
        if(this.boatPot){
          const comparison=el('div','mg-comparison'),stage=this.boatPlant?growthStage(this.boatPlant.growthMs):0;
          for(const [label,pat] of [[DJ_ARCH_T.mungapPanel31,this.existingPattern()],[DJ_ARCH_T.mungapPanel32,this.draftPattern()]] as const){
            const fig=el('figure');fig.append(potIllustration(this.boatPot.design,stage,!!this.boatPlant?.watered,!!this.boatPlant?.availableBudId,pat),el('figcaption','',label));comparison.append(fig);
          }
          this.controls.append(comparison);
        }
        this.controls.append(button('travel-base',DJ_ARCH_T.mungapPanel02,()=>{this.motifs=this.options.archipelago?.shoreDecoration?{}:this.motifs.shore?{shore:this.motifs.shore}:{};this.decorationId=undefined;this.selectedAction('travel-base');}));
        this.secondary('back',DJ_ARCH_T.mungapPanel33,()=>this.escape());this.primary('apply-pattern',DJ_ARCH_T.mungapPanel34,()=>void this.applyDecoration()).disabled=!this.archRead?.writable||!this.writable||!this.boatPot||this.busy||this.conflict;
        break;}

      case 'inventory':this.inventoryScreen();break;
      case 'plant-choice':this.plantChoiceScreen();break;
      case 'plant-care':this.plantCareScreen();break;
      case 'craft-form':case 'craft-wheel':case 'craft-body':case 'craft-mouth':case 'craft-mark':case 'craft-glaze':case 'craft-fire':case 'craft-finish':this.craftScreen(this.step);break;
      case 'delete-pot': {
        const p=this.inventoryPot,plant=this.inventoryPlant;
        this.headingText(COPY.text163,plant?COPY.text164:COPY.text165);
        if(plant?.pendingGiftId)this.controls.append(el('p','mg-note',COPY.text166));
        this.secondary('back',T.back,()=>this.navigate('inventory'));
        this.primary('delete-pot-confirm',COPY.text167,()=>{if(p)void this.commit(this.pending??{id:operationId(),action:'deletePot',potId:p.id,revision:p.revision},()=>{this.selectedPotId='';this.navigate('inventory');});}).disabled=!p||!this.writable||!!plant?.pendingGiftId;break;
      }
      case 'village': {
        const state=boatGiftState(this.memory!,this.selectedSlot);const p=slots[this.selectedSlot];
        const fixed=fixedLandGiftSlot(this.place),source=this.giftSource;
        this.headingText(fixed?p.label:T.villageTitle,fixed?MUNGAP_LAND_T.slotBody:T.villageBody);
        const grid=el('div','mg-options mg-wide');if(fixed)grid.append(this.placeChoice(fixed));else grid.append(...(this.landUnlocked?GIFT_SLOTS:['fork','bench'] as const).map(slot=>this.placeChoice(slot)));this.controls.append(grid);
        if(this.landUnlocked)this.controls.append(el('p','mg-note',COPY.format168(villageStage(this.memory!), this.memory!.discoveredSlots.length)));
        if(state==='replied'||state==='seen'){this.controls.append(el('p','mg-note',`${p.person} “${p.message}”`));}
        else if(state==='sent'||state==='away')this.controls.append(el('p','mg-note',T.occupied));
        const sources=availableGiftSources(this.memory!,this.selectedSlot);
        if((state==='empty'||state==='seen')&&sources.length>1){
          const label=el('label','mg-travel-choice',COPY.text169),select=el('select','mg-btn');
          select.dataset.mgAction='gift-source';for(const item of sources){const op=el('option','',item.label);op.value=item.id;select.append(op);}select.value=source?.id??'';
          select.addEventListener('change',()=>{this.selectedSource=select.value;this.pending=null;this.selectedAction('gift-source');});label.append(select);this.controls.append(label);
        }else if((state==='empty'||state==='seen')&&!source&&!isBudSlot(this.selectedSlot))this.controls.append(el('p','mg-note',this.selectedSlot==='cafe'?COPY.text170:COPY.text171));
        if(this.isLand&&fixed==='bench')this.controls.append(button('cafe-life',COPY.text172,()=>void this.openLife('cafe')));
        if(this.isLand&&fixed)this.controls.append(button('inventory',COPY.text088,()=>this.selectInventory()));
        if(this.landUnlocked&&this.memory!.discoveredSlots.includes(this.selectedSlot)){
          const hidden=this.memory!.hiddenSlots.includes(this.selectedSlot);
          const b=button('toggle-gift',hidden?COPY.text173:COPY.text174,()=>void this.commit({id:operationId(),action:'hideSlot',slot:this.selectedSlot,hidden:!hidden},()=>this.navigate('village')));
          b.disabled=!this.writable;this.controls.append(b);
        }
        if(this.landUnlocked){
          const reduced=this.memory!.decorLevel==='reduced';
          const b=button('decor-level',reduced?COPY.text175:COPY.text176,()=>void this.commit({id:operationId(),action:'setDecor',level:reduced?'full':'reduced'},()=>this.navigate('village')));
          b.disabled=!this.writable;this.controls.append(b);
        }
        this.secondary('back',T.return,()=>{if(fixedLandGiftSlot(this.place))this.close();else this.navigate(this.villageBack);});
        if(state==='replied')this.primary('inspect',T.inspect,()=>void this.inspect()).disabled=!this.writable||this.busy||this.conflict||this.villageMode==='base';
        else if((state==='empty'||state==='seen')&&source)this.primary('choose-slot',state==='seen'?T.replace:isBudSlot(this.selectedSlot)?T.share:COPY.text177,()=>this.navigate('confirm')).disabled=!this.writable||this.busy||this.conflict||this.villageMode==='base';
        else this.primary('return-boat',T.later,()=>this.close());break;}
      case 'confirm': {
        const p=slots[this.selectedSlot];this.headingText(T.shareTitle(p.label),isBudSlot(this.selectedSlot)?T.shareBody(p.person):COPY.text178);this.controls.append(this.compare());this.secondary('different',fixedLandGiftSlot(this.place)?T.back:T.different,()=>this.navigate('village'));this.primary('send',T.send,()=>void this.send()).disabled=!this.writable||this.busy||this.conflict||!this.giftSource;break;}
      case 'closeConfirm':this.headingText(T.unsaved,T.unsavedBody);this.secondary('stay',T.stay,()=>this.navigate(this.closeBack));this.primary('discard',T.discard,()=>this.finishClose());break;
    }
    if(this.busy)for(const b of this.dialog.querySelectorAll<HTMLButtonElement|HTMLSelectElement|HTMLInputElement>('button,select,input'))b.disabled=true;
    else if(this.options.onRollbook)this.openBook.disabled=false;
    if(focused){const same=this.dialog.querySelector<HTMLElement>(`[data-mg-action="${focused}"]`);if(same&&!same.hasAttribute('disabled'))same.focus({preventScroll:true});else if(document.activeElement===document.body||!this.dialog.contains(document.activeElement))this.controls.querySelector<HTMLElement>('h3')?.focus({preventScroll:true});}
  }
  private async restorePot():Promise<void>{
    if(!this.restoring||this.boatPot||!this.memory?.firstWorkDone)return;
    const op=this.pending?.action==='createPot'?this.pending:{id:operationId(),action:'createPot',location:'boatStand',design:this.draftDesign} as const;
    await this.commit(op,()=>{this.resetDraft();this.navigate('kept');},true);
  }
  private async applyDecoration():Promise<void>{
    const a=this.archRead,m=this.boatPot,apply=this.options.archipelago?.apply;
    if(this.step!=='decorate'||!a?.writable||!m||!apply||this.busy||this.conflict)return;
    this.decorationId??=operationId();const token=this.token;
    this.busy=true;this.warning='';this.render();
    try{
      const saved=await apply(a.memory,{id:this.decorationId,action:'setDecoration',target:potRef(a.owners.mungap,m),motifs:this.motifs});
      if(token!==this.token||!this.active)return;
      this.busy=false;this.archRead=saved;this.memory=saved.owners.mungap;this.writable=saved.ownerWritable.mungap;
      if(saved.ok){this.resetDraft();this.navigate('kept');return;}
      if(saved.reason==='conflict'||saved.reason==='missing'){
        this.conflict=true;this.warning=DJ_ARCH_T.mungapPanel35;
      }else this.warning=saved.reason==='limit'?T.limit:saved.reason==='readOnly'?T.readOnlyFailure:T.invalidFailure;
      this.decorationId=undefined;this.render();
    }catch{if(token!==this.token||!this.active)return;this.busy=false;this.warning=T.storageFailure;this.render();}
  }
  private async saveFirst():Promise<void>{
    if(this.step!=='save'||this.growth!==6||!this.watered||this.memory?.firstWorkDone)return;
    const op=this.pending?.action==='firstWork'?this.pending:{id:operationId(),action:'firstWork',design:this.draftDesign,seed:17} as const;
    await this.commit(op,()=>{this.resetDraft();this.navigate('kept');},true);
  }
  private async send():Promise<void>{
    const source=this.giftSource;if(!source||this.step!=='confirm')return;
    const op=this.pending?.action==='send'&&this.pending.slot===this.selectedSlot?this.pending:{id:operationId(),action:'send',slot:this.selectedSlot,sourceId:source.id,sourceRevision:source.revision,...(source.budId?{budId:source.budId}:{})} as const;
    await this.commit(op,()=>{this.villageMode='live';this.navigate('village');});
  }
  private async inspect():Promise<void>{
    const gift=this.memory?.gifts.find(g=>g.slot===this.selectedSlot);if(!gift||gift.state!=='replied'||this.step!=='village')return;
    const op=this.pending?.action==='inspect'&&this.pending.giftId===gift.giftId?this.pending:{id:operationId(),action:'inspect',slot:this.selectedSlot,giftId:gift.giftId,revision:gift.revision} as const;
    await this.commit(op,()=>this.navigate('village'));
  }
  private async commit(operation:MungapOperation,onSuccess:()=>void,withTravel=false):Promise<void>{
    if(!this.memory||!this.writable||this.busy||this.conflict)return;
    if(withTravel&&Object.keys(this.motifs).length&&!this.archRead?.writable){
      this.warning=DJ_ARCH_T.mungapPanel36;this.render();return;
    }
    const confirmed=isPlanterConfirm(operation)?this.options.beginPotConfirm?.():undefined;
    this.busy=true;this.pending=operation;this.warning='';const token=this.token;const expected=this.memory;this.render();
    try{const a=this.archRead;
      const result=await this.options.apply(expected,operation,withTravel&&a?.writable?{expected:a.memory,motifs:this.motifs}:undefined);if(token!==this.token||!this.active)return;
      this.archRead=result.archipelago??this.archRead;
      this.busy=false;this.writable=result.writable;
      if(result.ok){this.memory=result.memory;this.pending=null;if(wasPotConfirmed(expected,operation,result))confirmed?.();onSuccess();return;}
      if(result.reason==='conflict'){this.conflict=true;this.warning=T.conflict;if(result.memory.generation!==expected.generation||result.memory.epoch!==expected.epoch){this.resetDraft();this.step=fixedLandGiftSlot(this.place)?'village':result.memory.firstWorkDone?'kept':'welcome';this.warning=T.resetConflict;this.conflict=false;}this.memory=result.memory;this.pending=null;}
      else{this.memory=result.memory;this.pending=null;this.warning=result.reason==='occupied'?T.occupied:result.reason==='limit'?T.limit:result.reason==='readOnly'?T.readOnlyFailure:T.invalidFailure;}
      this.render();
    }catch{if(!this.active||token!==this.token)return;this.busy=false;this.warning=T.storageFailure;this.render();}
  }
}
