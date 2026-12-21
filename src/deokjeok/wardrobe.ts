import { DEOKJEOK_COPY } from "../ui/deokjeok-wardrobe-copy";
/** Cosmetic-only choices. No boat, collision, tide or play-state parameters live here. */
import type { FlagRecord } from './flag';
import { IJAK_BUOY, isTag } from '../ijak/memory';

export interface Appearance {
  hull: 'original' | 'ivory' | 'mint' | 'navy' | 'coral';
  roof: 'original' | 'wood' | 'cream' | 'teal';
  nameplate: 'original' | 'oak' | 'walnut';
  name: string;
  deck: 'original' | 'oak' | 'weathered';
  rope: 'original' | 'coil' | 'double';
  lamp: 'off' | 'amber' | 'warm';
}

interface Choice<T extends string> { id: T; label: string; color?: string }
const original = {id:'original', label:DEOKJEOK_COPY.wardrobe_01} as const;
export const APPEARANCE_OPTIONS: { [K in Exclude<keyof Appearance,'name'>]: readonly Choice<Appearance[K]>[] } = {
  hull: [original,{id:'ivory',label:DEOKJEOK_COPY.wardrobe_02,color:'#F0E5CA'},{id:'mint',label:DEOKJEOK_COPY.wardrobe_03,color:'#76B8A9'},{id:'navy',label:DEOKJEOK_COPY.wardrobe_04,color:'#24485B'},{id:'coral',label:DEOKJEOK_COPY.wardrobe_05,color:'#D77462'}],
  roof: [original,{id:'wood',label:DEOKJEOK_COPY.wardrobe_06,color:'#A97647'},{id:'cream',label:DEOKJEOK_COPY.wardrobe_07,color:'#FAE5BB'},{id:'teal',label:DEOKJEOK_COPY.wardrobe_08,color:'#398985'}],
  nameplate: [original,{id:'oak',label:DEOKJEOK_COPY.wardrobe_09,color:'#D1A779'},{id:'walnut',label:DEOKJEOK_COPY.wardrobe_10,color:'#633E2A'}],
  deck: [original,{id:'oak',label:DEOKJEOK_COPY.wardrobe_11,color:'#D0A67C'},{id:'weathered',label:DEOKJEOK_COPY.wardrobe_12,color:'#A59D83'}],
  rope: [original,{id:'coil',label:DEOKJEOK_COPY.wardrobe_13},{id:'double',label:DEOKJEOK_COPY.wardrobe_14}],
  lamp: [{id:'off',label:DEOKJEOK_COPY.wardrobe_15},{id:'amber',label:DEOKJEOK_COPY.wardrobe_16,color:'#FFBE70'},{id:'warm',label:DEOKJEOK_COPY.wardrobe_17,color:'#FFE6B7'}],
};
export const defaultAppearance = (): Appearance => ({hull:'original', roof:'original', nameplate:'original', name:'', deck:'original', rope:'original',lamp:'off'});
// IME composition must finish in the UI before this is called. Strip bidi/control characters,
// NFC-normalize Hangul and clip by visible grapheme, not UTF-16 units.
export function normalizeBoatName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const name = value.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/gu, ' ').trim();
  const chars = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('ko',{granularity:'grapheme'}).segment(name), s => s.segment)
    : Array.from(name);
  return chars.slice(0,8).join('').trim();
}
function obj(v: unknown): Record<string,unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string,unknown> : null;
}
export function decodeAppearance(value: unknown): Appearance {
  const raw = obj(value);
  const choice = <K extends Exclude<keyof Appearance,'name'>>(k: K): Appearance[K] => {
    return (APPEARANCE_OPTIONS[k] as readonly Choice<Appearance[K]>[]).find(v=>v.id===raw?.[k])?.id ?? defaultAppearance()[k];
  };
  return {hull:choice('hull'),roof:choice('roof'),nameplate:choice('nameplate'),name:normalizeBoatName(raw?.name),deck:choice('deck'),rope:choice('rope'),lamp:choice('lamp')};
}
export const CABIN_SLOTS = ['wallA','wallB','shelfL','shelfR','desk','radio'] as const;
export type CabinSlot = typeof CABIN_SLOTS[number];
export const CABIN_SLOT_LABELS: Record<CabinSlot,string> = {wallA:DEOKJEOK_COPY.wardrobe_18,wallB:DEOKJEOK_COPY.wardrobe_19,shelfL:DEOKJEOK_COPY.wardrobe_20,shelfR:DEOKJEOK_COPY.wardrobe_21,desk:DEOKJEOK_COPY.wardrobe_22,radio:DEOKJEOK_COPY.wardrobe_23};
interface ItemSpec {label:string;slots:readonly CabinSlot[]}
export const BUILTIN_ITEMS = {
  beachPrint:{label:DEOKJEOK_COPY.wardrobe_24,slots:['wallA','desk']},
  glassBottle:{label:DEOKJEOK_COPY.wardrobe_25,slots:['shelfL']},
  compass:{label:DEOKJEOK_COPY.wardrobe_26,slots:['shelfR']},
  logbook:{label:DEOKJEOK_COPY.wardrobe_27,slots:['desk']},
  knot:{label:DEOKJEOK_COPY.wardrobe_28,slots:['wallB','shelfR']},
  lighthouse:{label:DEOKJEOK_COPY.wardrobe_29,slots:['shelfL','shelfR']},
  marimba:{label:DEOKJEOK_COPY.wardrobe_30,slots:['shelfL']},
  woodBoat:{label:DEOKJEOK_COPY.wardrobe_31,slots:['shelfR']},
  woodFrame:{label:DEOKJEOK_COPY.wardrobe_32,slots:['wallA','desk']},
  flowerVase:{label:DEOKJEOK_COPY.wardrobe_33,slots:['shelfL']},
  springPot:{label:DEOKJEOK_COPY.wardrobe_34,slots:['shelfL','shelfR']},
  boatCard:{label:DEOKJEOK_COPY.wardrobe_35,slots:['desk','wallA']},
  autumnFrame:{label:DEOKJEOK_COPY.wardrobe_36,slots:['wallA','desk']},
  starLamp:{label:DEOKJEOK_COPY.wardrobe_37,slots:['shelfR']},
  twoCloths:{label:DEOKJEOK_COPY.wardrobe_38,slots:['radio']},
  ijakSketchHigh:{label:DEOKJEOK_COPY.wardrobe_39,slots:['wallA','desk']},
  ijakSketchLow:{label:DEOKJEOK_COPY.wardrobe_40,slots:['wallA','desk']},
} as const satisfies Record<string,ItemSpec>;
export type BuiltinItem = keyof typeof BUILTIN_ITEMS;
export type CabinAngle = 0|-15|15;
export type CabinReference =
  | {kind:'builtin';item:BuiltinItem;angle:CabinAngle}
  | {kind:'flag';id:string;angle:0}
  | {kind:'slot';vp:typeof IJAK_BUOY;slot:'low'|'high';generation:number;angle:0}
  | {kind:'pinned';id:string;tag:string;generation:number;angle:0}
  | {kind:'soijak';cardId:string;revision:number;face:'cover'|'A'|'B';generation:number;angle:0}
  | {kind:'stitch'|'sound';cardId:string;soundRevision:number;generation:number;angle:0}
  | {kind:'ijakGreeting';revision:number;generation:number;angle:CabinAngle};
export type Cabin = Record<CabinSlot,CabinReference|null>;

export const defaultCabin=():Cabin=>({
  wallA:{kind:'builtin',item:'beachPrint',angle:0},wallB:null,
  shelfL:{kind:'builtin',item:'glassBottle',angle:0},shelfR:{kind:'builtin',item:'compass',angle:0},
  desk:{kind:'builtin',item:'logbook',angle:0},radio:null,
});
export const emptyCabin=():Cabin=>({wallA:null,wallB:null,shelfL:null,shelfR:null,desk:null,radio:null});
export const cloneCabin=(c:Cabin):Cabin=>Object.fromEntries(CABIN_SLOTS.map(s=>[s,c[s]?{...c[s]}:null])) as Cabin;
const count=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const id=(v:unknown,prefix:string):v is string=>typeof v==='string'&&new RegExp('^'+prefix+'[1-9][0-9]*$').test(v)&&v.length<32;
const angle=(v:unknown):v is CabinAngle=>v===0||v===-15||v===15;
const isItem=(v:unknown):v is BuiltinItem=>typeof v==='string'&&Object.hasOwn(BUILTIN_ITEMS,v);
export function decodeCabinReference(raw:unknown):CabinReference|null {
  const r=obj(raw);
  if(!r||!angle(r.angle)) return null;
  if(r.kind==='builtin'&&isItem(r.item)) return {kind:'builtin',item:r.item,angle:r.angle};
  if(r.kind==='flag'&&id(r.id,'dj')) return {kind:'flag',id:r.id,angle:0};
  if(!count(r.generation)) return null;
  if(r.kind==='slot'&&r.vp===IJAK_BUOY&&(r.slot==='low'||r.slot==='high')) return {kind:'slot',vp:r.vp,slot:r.slot,generation:r.generation,angle:0};
  if(r.kind==='pinned'&&id(r.id,'p')&&isTag(r.tag)) return {kind:'pinned',id:r.id,tag:r.tag,generation:r.generation,angle:0};
  if(r.kind==='soijak'&&id(r.cardId,'s')&&count(r.revision,1)&&(r.face==='cover'||r.face==='A'||r.face==='B')) return {kind:'soijak',cardId:r.cardId,revision:r.revision,face:r.face,generation:r.generation,angle:0};
  if((r.kind==='stitch'||r.kind==='sound')&&id(r.cardId,'sb')&&count(r.soundRevision,1)) return {kind:r.kind,cardId:r.cardId,soundRevision:r.soundRevision,generation:r.generation,angle:0};
  if(r.kind==='ijakGreeting'&&count(r.revision,1)) return {kind:r.kind,revision:r.revision,generation:r.generation,angle:r.angle};
  return null;
}
export function compatibleCabinReference(slot:CabinSlot,ref:CabinReference|null):boolean {
  if(!ref)return true;
  switch(ref.kind){
    case 'builtin': return (BUILTIN_ITEMS[ref.item]?.slots as readonly CabinSlot[])?.includes(slot)??false;
    case 'flag': case 'stitch': return slot==='wallB';
    case 'sound': return slot==='radio';
    case 'ijakGreeting': return slot==='shelfL';
    case 'slot': case 'pinned': case 'soijak': return slot==='wallA'||slot==='desk';
  }
}
export function identityCabinReference(ref:CabinReference):string{
  switch(ref.kind) {
    case 'builtin': return 'builtin:'+ref.item;
    case 'flag': return 'flag:'+ref.id;
    case 'pinned': return 'pinned:'+ref.generation+':'+ref.id+':'+ref.tag;
    case 'slot': return 'slot:'+ref.generation+':'+ref.vp+':'+ref.slot;
    case 'soijak': return 'soijak:'+ref.generation+':'+ref.cardId;
    case 'stitch': case 'sound': return ref.kind+':'+ref.generation+':'+ref.cardId;
    case 'ijakGreeting': return 'ijakGreeting:'+ref.generation;
  }
}
function atSlot(slot:CabinSlot,ref:CabinReference):CabinReference{
  // Objects have stable side angles only on the shelves. Flat pictures, radio etc remain straight.
  return {...ref,angle:slot==='shelfL'||slot==='shelfR'?ref.angle:0} as CabinReference;
}
export function decodeCabin(raw:unknown,flags?:readonly Pick<FlagRecord,'id'>[]):Cabin {
  const r=obj(raw); if(!r)return defaultCabin();
  const next=emptyCabin(), seen=new Set<string>();
  for(const slot of CABIN_SLOTS){
    const ref=decodeCabinReference(r[slot]);
    if(!ref||!compatibleCabinReference(slot,ref)||seen.has(identityCabinReference(ref)))continue;
    if(ref.kind==='flag'&&flags&&!flags.some(f=>f.id===ref.id))continue;
    next[slot]=atSlot(slot,ref); seen.add(identityCabinReference(ref));
  }
  return next;
}
/** Atomic draft operation. No source deletion, no partial changes, no implicit duplicate/overwrite. */
export function placeCabin(cabin:Cabin,slot:CabinSlot,ref:CabinReference|null,allowReplace=false):Cabin|null {
  if(!CABIN_SLOTS.includes(slot))return null;
  const next=cloneCabin(cabin);
  if(ref===null){next[slot]=null;return next;}
  const valid=decodeCabinReference(ref);
  if(!valid||!compatibleCabinReference(slot,valid))return null;
  const key=identityCabinReference(valid);
  if(next[slot]&&identityCabinReference(next[slot]!)!==key&&!allowReplace)return null;
  if(CABIN_SLOTS.some(s=>s!==slot&&next[s]&&identityCabinReference(next[s]!)===key))return null;
  next[slot]=atSlot(slot,valid); return next;
}
export function swapCabin(cabin:Cabin,from:CabinSlot,to:CabinSlot):Cabin|null {
  if(!CABIN_SLOTS.includes(from)||!CABIN_SLOTS.includes(to))return null;
  const a=cabin[from],b=cabin[to];
  if(!compatibleCabinReference(to,a)||!compatibleCabinReference(from,b))return null;
  const next=cloneCabin(cabin);
  if(from!==to){next[to]=a?atSlot(to,a):null;next[from]=b?atSlot(from,b):null;}
  return next;
}
