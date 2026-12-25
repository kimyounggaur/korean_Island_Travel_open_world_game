/** 문갑도의 순수 상태 전이. 한 사용자 행동의 저장/성공/화면 표시는 거래 완료 후에만 이루어진다. */
import { isSavedGardenItem, validateSavedGarden, type SavedGardenItem } from './garden';
import { validatePotDesign, type PotteryDesign } from './pottery';
import { addGrowth, issueBud, isSpecies, MAX_GROWTH_MS, type MungapPlant, type PlantSpecies } from './growth';
import { GIFT_SLOTS, isSlot, isBudSlot, REPLY_IDS, type GiftSlot, type MungapGift, type GiftSnapshot, type FurnitureDesign } from './gifts';
export type { GiftSlot, MungapGift } from './gifts';
export type { MungapPlant } from './growth';

export const MUNGAP_MEMORY_KEY = 'mungap:memory:v1' as const;
export const MUNGAP_CHANNEL = 'iiv-journal:mungap';
export const MUNGAP_LIMITS = { plants: 48, pots: 32, placements: 40, recentOps: 64, bytes: 512*1024 } as const;
export const SEASONS = ['spring','summer','autumn','winter'] as const;
export type MungapSeason = typeof SEASONS[number];
export type PotLocation = 'boatStand'|'storage'|'garden'|'shelf'|'workshop';
export interface MungapPot {id:string; revision:number; location:PotLocation; plantId:string|null; design:PotteryDesign}
export interface MungapPlacement {id:string; kind:string; [key:string]:unknown}
export interface MungapReference { [key:string]:unknown }
export interface GardenPhotoRef extends MungapReference {kind:'garden-photo'; id:string; tag:string}
export function isGardenPhotoRef(v:unknown):v is GardenPhotoRef {
  return !!v&&typeof v==='object'&&(v as GardenPhotoRef).kind==='garden-photo'&&
    typeof (v as GardenPhotoRef).id==='string'&&/^p\d+$/.test((v as GardenPhotoRef).id)&&typeof (v as GardenPhotoRef).tag==='string'&&
    /^[0-9a-z-]{16,128}$/i.test((v as GardenPhotoRef).tag);
}
export const SECRET_ANSWERS=['pine','water','three'] as const;
export const SECRET_PATTERN='three-leaves' as const;
interface RecordedOperation {id:string; action:string; result:string; version:number; fingerprint:string}
export interface MungapMemory {
  key: typeof MUNGAP_MEMORY_KEY;
  schema: 1;
  generation:number;
  epoch:number;
  version:number;
  firstWorkDone:boolean;
  voyageAway:boolean;
  season:MungapSeason;
  festivalSeen:MungapSeason[];
  patternsUnlocked:string[];
  pots:MungapPot[];
  plants:MungapPlant[];
  gifts:MungapGift[];
  discoveredSlots:GiftSlot[];
  hiddenSlots:GiftSlot[];
  decorLevel:'full'|'reduced';
  placements:MungapPlacement[];
  references:MungapReference[];
  recentOps:RecordedOperation[];
}
export interface MungapRead {memory:MungapMemory; writable:boolean}
export type MungapReason = 'conflict'|'readOnly'|'invalid'|'limit'|'occupied'|'ineligible'|'noBud'|'operationReused';
export interface MungapResult extends MungapRead {ok:boolean; reason?:MungapReason; result?:string; /** True only for a newly applied state change, not an idempotent retry. */ changed?:boolean}
export type MungapOperation = {id:string} & (
  | {action:'firstWork';design:PotteryDesign;seed?:number}
  | {action:'send';slot:GiftSlot;sourceId:string;sourceRevision:number;budId?:string}
  | {action:'leave'} | {action:'return'}
  | {action:'inspect';slot:GiftSlot;giftId:string;revision:number}
  | {action:'reset'}
  | {action:'createPot';design:PotteryDesign;location?:PotLocation}
  | {action:'editPot';potId:string;revision:number;design:PotteryDesign}
  | {action:'movePot';potId:string;revision:number;location:PotLocation}
  | {action:'deletePot';potId:string;revision:number}
  | {action:'plant';potId:string;revision:number;species:PlantSpecies;color:string;seed:number;starting:'seed'|'seedling'}
  | {action:'water';plantId:string}
  | {action:'grow';ms:number}
  | {action:'setSeason';season:MungapSeason}
  | {action:'completeFestival';season:MungapSeason}
  | {action:'hideSlot';slot:GiftSlot;hidden:boolean}
  | {action:'setDecor';level:'full'|'reduced'}
  | {action:'setGarden';items:SavedGardenItem[]}
  | {action:'completeSecret';answers:readonly [string,string,string]}
  | {action:'setGardenPhoto';photo:GardenPhotoRef|null}
);
const FESTIVAL_PATTERNS: Readonly<Record<MungapSeason,string>> = { spring:'sprout',summer:'pink-garland',autumn:'comb-border',winter:'star-shade' };
const record = (v:unknown):v is Record<string,unknown> => typeof v==='object'&&v!==null&&!Array.isArray(v);
const nonnegative = (v:unknown):v is number => typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const positive = (v:unknown):v is number => nonnegative(v)&&v>0;
const identifier = (v:unknown):v is string => typeof v==='string'&&v.length>0&&v.length<=200&&!/[\x00-\x20\x7f]/.test(v);
const nullableId = (v:unknown):v is string|null => v===null||identifier(v);
const color = (v:unknown):v is string => typeof v==='string'&&v.length>0&&v.length<=64&&!/[\x00-\x1f\x7f]/.test(v);
const isSeason = (v:unknown):v is MungapSeason => typeof v==='string'&&(SEASONS as readonly string[]).includes(v);
const isLocation = (v:unknown):v is PotLocation => v==='boatStand'||v==='storage'||v==='garden'||v==='shelf'||v==='workshop';
const unique = <T>(values:readonly T[]):boolean => new Set(values).size===values.length;
const arr = <T>(v:unknown, test:(e:unknown)=>e is T, cap:number):v is T[] => Array.isArray(v)&&v.length<=cap&&v.every(test);
const slotArray = (v:unknown):v is GiftSlot[] => arr(v,isSlot,GIFT_SLOTS.length)&&unique(v);
const strList = (v:unknown):v is string[] => arr(v,identifier,128)&&unique(v);
export const cloneMungap = (m:MungapMemory):MungapMemory => structuredClone(m);
export function defaultMungap(generation=0, epoch=0, version=0):MungapMemory {
  return { key:MUNGAP_MEMORY_KEY,schema:1,generation,epoch,version,firstWorkDone:false,voyageAway:false,season:'summer',festivalSeen:[],patternsUnlocked:[],pots:[],plants:[],gifts:[],discoveredSlots:[],hiddenSlots:[],decorLevel:'full',placements:[],references:[],recentOps:[] };
}
function validPot(v:unknown):v is MungapPot {
  return record(v)&&identifier(v.id)&&positive(v.revision)&&isLocation(v.location)&&nullableId(v.plantId)&&validatePotDesign(v.design);
}
function validPlant(v:unknown):v is MungapPlant {
  return record(v)&&identifier(v.id)&&isSpecies(v.species)&&color(v.color)&&nonnegative(v.seed)&&typeof v.watered==='boolean'&&nonnegative(v.growthMs)&&v.growthMs<=MAX_GROWTH_MS&&typeof v.firstMatured==='boolean'&&v.firstMatured===(v.growthMs===MAX_GROWTH_MS)&&nonnegative(v.budSerial)&&nullableId(v.availableBudId)&&nullableId(v.pendingGiftId)&&!(v.availableBudId&&v.pendingGiftId)&&(!v.firstMatured? v.budSerial===0&&!v.availableBudId&&!v.pendingGiftId : v.watered&&v.budSerial>0&&(!!v.availableBudId||!!v.pendingGiftId));
}
function furniture(v:unknown):v is FurnitureDesign {
  return record(v)&&(v.kind==='bench'||v.kind==='lantern'||v.kind==='birdhouse')&&identifier(v.variant);
}
function validGift(v:unknown):v is MungapGift {
  if (!record(v)||!identifier(v.giftId)||!positive(v.revision)||!isSlot(v.slot)||!nonnegative(v.sentGeneration)||!identifier(v.sourceId)||!nullableId(v.consumedBudId)||!nullableId(v.previousReply)||!nullableId(v.reply)||!nullableId(v.issuedBudId)||!record(v.snapshot)) return false;
  const state=v.state; if (state!=='sent'&&state!=='away'&&state!=='replied'&&state!=='seen') return false;
  if ((state==='replied'||state==='seen') ? v.reply!==REPLY_IDS[v.slot]||v.previousReply!==null : v.reply!==null) return false;
  if (v.previousReply!==null&&v.previousReply!==REPLY_IDS[v.slot]) return false;
  const s=v.snapshot;
  if (isBudSlot(v.slot)) return !!v.consumedBudId&&(state==='seen'? !!v.issuedBudId : v.issuedBudId===null)&&isSpecies(s.species)&&color(s.color)&&nonnegative(s.seed)&&identifier(s.potId)&&positive(s.potRevision)&&validatePotDesign(s.design);
  if (v.consumedBudId!==null||v.issuedBudId!==null||!positive(s.sourceRevision)) return false;
  if (v.slot==='cafe') return validatePotDesign(s.design)&&s.design.form==='vase';
  return furniture(s.design)&&s.design.kind===({seat:'bench',light:'lantern',birdhouse:'birdhouse'} as const)[v.slot];
}
function validPlacement(v:unknown):v is MungapPlacement {
  return record(v)&&identifier(v.id)&&identifier(v.kind)&&(v.mode===undefined||isSavedGardenItem(v));
}
function validOp(v:unknown):v is RecordedOperation { return record(v)&&identifier(v.id)&&identifier(v.action)&&identifier(v.result)&&positive(v.version)&&typeof v.fingerprint==='string'&&v.fingerprint.length<=16_384; }
function underLimit(v:unknown):boolean {try { return new TextEncoder().encode(JSON.stringify(v)).byteLength<=MUNGAP_LIMITS.bytes; } catch { return false; }}
/** 깨진 행/미래 형식은 프리뷰용 기본 상태로만 연다. 원래 행을 덮어쓰지 않으며 명시적 초기화도 막는다. */
export function decodeMungap(raw:unknown, generation:number):MungapRead {
  if (raw===undefined) return {memory:defaultMungap(generation),writable:true};
  const fallback: MungapRead = { memory:defaultMungap(generation),writable:false };
  if (!record(raw)||raw.key!==MUNGAP_MEMORY_KEY||raw.schema!==1||raw.generation!==generation||!nonnegative(raw.epoch)||!nonnegative(raw.version)||raw.version>=Number.MAX_SAFE_INTEGER||raw.epoch>=Number.MAX_SAFE_INTEGER||typeof raw.firstWorkDone!=='boolean'||typeof raw.voyageAway!=='boolean'||!isSeason(raw.season)||!arr(raw.festivalSeen,isSeason,4)||!unique(raw.festivalSeen)||!strList(raw.patternsUnlocked)||!arr(raw.pots,validPot,MUNGAP_LIMITS.pots)||!arr(raw.plants,validPlant,MUNGAP_LIMITS.plants)||!arr(raw.gifts,validGift,GIFT_SLOTS.length)||!slotArray(raw.discoveredSlots)||!slotArray(raw.hiddenSlots)||(raw.decorLevel!=='full'&&raw.decorLevel!=='reduced')||!arr(raw.placements,validPlacement,MUNGAP_LIMITS.placements)||!arr(raw.references,record,128)||!arr(raw.recentOps,validOp,MUNGAP_LIMITS.recentOps)||!underLimit(raw)) return fallback;
  if (!unique(raw.pots.map(p=>p.id))||!unique(raw.plants.map(p=>p.id))||!unique(raw.gifts.map(g=>g.slot))||!unique(raw.gifts.map(g=>g.giftId))||!unique(raw.gifts.filter(g=>g.consumedBudId).map(g=>g.consumedBudId))||!unique(raw.plants.filter(p=>p.availableBudId).map(p=>p.availableBudId))||!unique(raw.placements.map(p=>p.id))||!unique(raw.recentOps.map(o=>o.id))||raw.pots.filter(p=>p.location==='boatStand').length>1) return fallback;
  const plants=raw.plants, pots=raw.pots, gifts=raw.gifts;
  if (raw.references.some(r=>r.kind==='garden-photo'&&!isGardenPhotoRef(r))||
    raw.references.filter(r=>r.kind==='garden-photo').length>1) return fallback;
  if (pots.some(p=>p.plantId&&!plants.some(q=>q.id===p.plantId))) return fallback;
  for (const plant of plants) {
    if (pots.filter(p=>p.plantId===plant.id).length!==1) return fallback;
    if (plant.availableBudId&&gifts.some(g=>g.consumedBudId===plant.availableBudId)) return fallback;
    if (plant.pendingGiftId&&!gifts.some(g=>g.giftId===plant.pendingGiftId&&g.sourceId===plant.id&&g.state!=='seen'&&isBudSlot(g.slot))) return fallback;
  }
  for (const gift of gifts) {
    if (gift.sentGeneration!==generation) return fallback;
    if ((gift.state==='replied'||gift.state==='seen')&&!raw.discoveredSlots.includes(gift.slot)) return fallback;
    if (gift.state==='away'&&!raw.voyageAway) return fallback;
    if (isBudSlot(gift.slot)&&gift.state!=='seen'&&!plants.some(p=>p.id===gift.sourceId&&p.pendingGiftId===gift.giftId)) return fallback;
  }
  if (raw.discoveredSlots.some(s=>!gifts.some(g=>g.slot===s))) return fallback;
  const savedVersion=raw.version;
  if (raw.recentOps.some(o=>o.version>savedVersion)) return fallback;
  return {memory:structuredClone(raw) as unknown as MungapMemory,writable:true};
}
/** 입력 순서, 객체 키 순서가 달라도 의미가 같은 요청인지 비교. */
const canonical = (v:unknown):unknown => Array.isArray(v) ? v.map(canonical) : record(v) ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])) : v;
const fingerprint = (op:MungapOperation):string => JSON.stringify(canonical(op));
export function villageStage(memory:MungapMemory):'A'|'B'|'C'|'D'|'E' {
  const n=new Set(memory.discoveredSlots).size;
  return n>=5?'E':n>=3?'D':n>=1?'C':memory.gifts.length?'B':'A';
}
const newId = (m:MungapMemory, prefix:string):string => `${prefix}:g${m.generation}:e${m.epoch}:v${m.version+1}`;
const ok = (m:MungapMemory,result?:string,changed=false):MungapResult => ({ok:true,writable:true,memory:cloneMungap(m),result,changed});
const rejected=(m:MungapMemory,reason:MungapReason):MungapResult=>({ok:false,writable:reason!=='readOnly',memory:cloneMungap(m),reason});
function findPot(m:MungapMemory,id:string,revision:number):MungapPot|undefined { return m.pots.find(p=>p.id===id&&p.revision===revision); }
const activePlants=(m:MungapMemory):MungapPlant[]=>m.plants.filter(p=>m.pots.some(pot=>pot.plantId===p.id&&pot.location!=='storage'));
/** 원본과 snapshot은 항상 다른 참조. 다음 변경 시 이전 이웃 작품을 바꾸지 않는다. */
export function applyMungapOperation(current:MungapMemory,expected:MungapMemory,op:MungapOperation):MungapResult {
  if (current.generation!==expected.generation||current.epoch!==expected.epoch||expected.version>current.version) return rejected(current,'conflict');
  if (!identifier(op?.id)) return rejected(current,'invalid');
  let fp:string; try {fp=fingerprint(op); if(fp.length>16_384)return rejected(current,'limit');} catch {return rejected(current,'invalid');}
  const prior=current.recentOps.find(p=>p.id===op.id);
  if(prior) return prior.fingerprint===fp?ok(current,prior.result):rejected(current,'operationReused');
  if(current.version!==expected.version) return rejected(current,'conflict');
  if(current.version>=Number.MAX_SAFE_INTEGER-1) return rejected(current,'readOnly');
  let next=cloneMungap(current); let result:string=op.action;
  switch(op.action) {
    case 'firstWork': {
      if(next.firstWorkDone||next.pots.some(p=>p.location==='boatStand'))return rejected(current,'occupied');
      if(next.pots.length>=MUNGAP_LIMITS.pots||next.plants.length>=MUNGAP_LIMITS.plants)return rejected(current,'limit');
      if(!validatePotDesign(op.design)||(op.design.form!=='round'&&op.design.form!=='square')||(op.seed!==undefined&&!nonnegative(op.seed)))return rejected(current,'invalid');
      const potId=newId(next,'pot'), plantId=newId(next,'plant');
      const plant:MungapPlant={id:plantId,species:'rugosa',color:'pink',seed:op.seed??17,watered:true,growthMs:MAX_GROWTH_MS,firstMatured:true,budSerial:0,availableBudId:null,pendingGiftId:null};
      issueBud(plant);
      next.pots.push({id:potId,revision:1,location:'boatStand',plantId,design:structuredClone(op.design)}); next.plants.push(plant);next.firstWorkDone=true;result=potId;break;
    }
    case 'send': {
      if(!isSlot(op.slot)||!positive(op.sourceRevision)||!identifier(op.sourceId))return rejected(current,'invalid');
      const i=next.gifts.findIndex(g=>g.slot===op.slot); const old=next.gifts[i];
      if(old&&old.state!=='seen')return rejected(current,'occupied');
      if(old&&old.revision>=Number.MAX_SAFE_INTEGER)return rejected(current,'readOnly');
      let snapshot:GiftSnapshot;let consumedBudId:string|null=null;const giftId=newId(next,'gift');
      if(isBudSlot(op.slot)) {
        const plant=next.plants.find(p=>p.id===op.sourceId); const pot=next.pots.find(p=>p.plantId===plant?.id);
        if(!plant||!pot||pot.revision!==op.sourceRevision)return rejected(current,'conflict');
        if(!plant.availableBudId||plant.pendingGiftId||plant.availableBudId!==op.budId)return rejected(current,'noBud');
        consumedBudId=plant.availableBudId;plant.availableBudId=null;plant.pendingGiftId=giftId;
        snapshot={species:plant.species,color:plant.color,seed:plant.seed,potId:pot.id,potRevision:pot.revision,design:structuredClone(pot.design)};
      } else if(op.slot==='cafe') {
        const p=findPot(next,op.sourceId,op.sourceRevision);
        if(!p||p.design.form!=='vase'||op.budId!==undefined)return rejected(current,'ineligible');
        snapshot={design:structuredClone(p.design),sourceRevision:p.revision};
      } else {
        // 가구는 이미 소유하고 검증된 배치 도안만 보낼 수 있다. 선물/미리보기 견본과 구별한다.
        const item=next.placements.find(p=>p.id===op.sourceId);
        const kind=({seat:'bench',light:'lantern',birdhouse:'birdhouse'} as const)[op.slot];
        if(!item||item.kind!==kind||item.revision!==op.sourceRevision||!identifier(item.variant)||op.budId!==undefined)return rejected(current,'ineligible');
        snapshot={design:{kind,variant:item.variant},sourceRevision:op.sourceRevision};
      }
      const gift:MungapGift={giftId,revision:(old?.revision??0)+1,slot:op.slot,state:'sent',sentGeneration:next.generation,sourceId:op.sourceId,consumedBudId,snapshot,previousReply:old?.reply??null,reply:null,issuedBudId:null};
      if(i<0)next.gifts.push(gift);else next.gifts[i]=gift;
      result=giftId;break;
    }
    case 'leave': {
      if(next.voyageAway)return ok(current,'leave');
      const sent=next.gifts.filter(g=>g.state==='sent');
      if(!sent.length&&!activePlants(next).some(p=>p.watered&&p.growthMs<MAX_GROWTH_MS))return ok(current,'leave');
      next.voyageAway=true;sent.forEach(g=>{g.state='away'});result=sent[0]?.giftId??'leave';break;
    }
    case 'return': {
      if(!next.voyageAway)return ok(current,'return');
      next.voyageAway=false;const away=next.gifts.filter(g=>g.state==='away');
      for(const g of away){g.state='replied';g.previousReply=null;g.reply=REPLY_IDS[g.slot];if(!next.discoveredSlots.includes(g.slot))next.discoveredSlots.push(g.slot);}
      for(const p of activePlants(next))addGrowth(p,MAX_GROWTH_MS);result=away[0]?.giftId??'return';break;
    }
    case 'inspect': {
      const g=next.gifts.find(g=>g.slot===op.slot&&g.giftId===op.giftId&&g.revision===op.revision);
      if(!g)return rejected(current,'conflict');
      if(g.state==='seen')return ok(current,g.issuedBudId??g.giftId);
      if(g.state!=='replied')return rejected(current,'ineligible');
      if(isBudSlot(g.slot)) {
        const p=next.plants.find(p=>p.id===g.sourceId);
        if(!p||p.pendingGiftId!==g.giftId||p.availableBudId)return rejected(current,'invalid');
        p.pendingGiftId=null;g.issuedBudId=issueBud(p);
        if(!g.issuedBudId)return rejected(current,'limit');
      }
      g.state='seen';result=g.issuedBudId??g.giftId;break;
    }
    case 'reset': {
      if(current.epoch>=Number.MAX_SAFE_INTEGER-1)return rejected(current,'readOnly');
      next=defaultMungap(current.generation,current.epoch+1,0);result='reset';break;
    }
    case 'createPot': {
      if(!validatePotDesign(op.design)||(op.location!==undefined&&!isLocation(op.location)))return rejected(current,'invalid');
      if(next.pots.length>=MUNGAP_LIMITS.pots)return rejected(current,'limit');
      const location=op.location??'storage';if(location==='boatStand'&&(next.pots.some(p=>p.location===location)||!['round','square'].includes(op.design.form)))return rejected(current,'occupied');
      const id=newId(next,'pot');next.pots.push({id,revision:1,location,plantId:null,design:structuredClone(op.design)});result=id;break;
    }
    case 'editPot':case 'movePot':case 'deletePot': {
      const p=findPot(next,op.potId,op.revision);if(!p)return rejected(current,'conflict');
      if(p.revision>=Number.MAX_SAFE_INTEGER)return rejected(current,'readOnly');
      if(op.action==='editPot') {
        if(!validatePotDesign(op.design)||(p.location==='boatStand'&&!['round','square'].includes(op.design.form))||(p.plantId&&!['round','square','succulent','wall','onggi'].includes(op.design.form)))return rejected(current,'invalid');
        if(JSON.stringify(canonical(p.design))===JSON.stringify(canonical(op.design)))return ok(current,p.id);
        p.design=structuredClone(op.design);p.revision++;
      } else if(op.action==='movePot') {
        if(!isLocation(op.location))return rejected(current,'invalid');if(p.location===op.location)return ok(current,p.id);
        if(op.location==='boatStand'&&(next.pots.some(q=>q.location===op.location)||!['round','square'].includes(p.design.form)))return rejected(current,'occupied');
        p.location=op.location;p.revision++;
      } else {
        const plant=next.plants.find(q=>q.id===p.plantId);if(plant?.pendingGiftId)return rejected(current,'ineligible');
        next.plants=next.plants.filter(q=>q.id!==p.plantId);next.pots=next.pots.filter(q=>q.id!==p.id);
      }
      result=p.id;break;
    }
    case 'plant': {
      const pot=findPot(next,op.potId,op.revision);if(!pot)return rejected(current,'conflict');
      if(pot.plantId)return rejected(current,'occupied');if(next.plants.length>=MUNGAP_LIMITS.plants)return rejected(current,'limit');
      if(!isSpecies(op.species)||!color(op.color)||!nonnegative(op.seed)||(op.starting!=='seed'&&op.starting!=='seedling')||!['round','square','succulent','wall','onggi'].includes(pot.design.form))return rejected(current,'invalid');
      const id=newId(next,'plant');next.plants.push({id,species:op.species,color:op.color,seed:op.seed,watered:false,growthMs:op.starting==='seedling'?30_000:0,firstMatured:false,budSerial:0,availableBudId:null,pendingGiftId:null});pot.plantId=id;pot.revision++;result=id;break;
    }
    case 'water': {
      const p=activePlants(next).find(p=>p.id===op.plantId);if(!p)return rejected(current,'ineligible');if(p.watered)return ok(current,p.id);p.watered=true;result=p.id;break;
    }
    case 'grow': {
      // 호출부는 실제 활성 초만 합산한다. 지연된 브라우저 타이머, 벽시계, 배의 시간은 전달 금지.
      if(!positive(op.ms)||op.ms>MAX_GROWTH_MS)return rejected(current,'invalid');
      let changed=false;for(const p of activePlants(next))changed=addGrowth(p,op.ms)||changed;if(!changed)return ok(current,'grow');break;
    }
    case 'setSeason': if(!isSeason(op.season))return rejected(current,'invalid');if(next.season===op.season)return ok(current,op.season);next.season=op.season;result=op.season;break;
    case 'completeFestival': if(!isSeason(op.season))return rejected(current,'invalid');if(next.festivalSeen.includes(op.season))return ok(current,op.season);next.festivalSeen.push(op.season);next.patternsUnlocked.push(FESTIVAL_PATTERNS[op.season]);result=op.season;break;
    case 'hideSlot': if(!isSlot(op.slot)||typeof op.hidden!=='boolean')return rejected(current,'invalid');if(!next.discoveredSlots.includes(op.slot))return rejected(current,'ineligible');if(next.hiddenSlots.includes(op.slot)===op.hidden)return ok(current,op.slot);next.hiddenSlots=op.hidden?[...next.hiddenSlots,op.slot]:next.hiddenSlots.filter(s=>s!==op.slot);result=op.slot;break;
    case 'setDecor': if(op.level!=='full'&&op.level!=='reduced')return rejected(current,'invalid');if(next.decorLevel===op.level)return ok(current,op.level);next.decorLevel=op.level;break;
    case 'setGarden': {
      if(!Array.isArray(op.items)||!validateSavedGarden(op.items))return rejected(current,'invalid');
      const previous=next.placements.filter(isSavedGardenItem), legacy=next.placements.filter(p=>!isSavedGardenItem(p));
      if(legacy.length+op.items.length>MUNGAP_LIMITS.placements||
        op.items.some(p=>legacy.some(old=>old.id===p.id)))return rejected(current,'limit');
      // 회수는 보관 상태로 이전한다. 기존 도안을 조용히 삭제하지 않는다.
      if(previous.some(p=>!op.items.some(q=>q.id===p.id)))return rejected(current,'invalid');
      const revised:SavedGardenItem[]=[];
      for(const item of op.items){
        const prior=previous.find(p=>p.id===item.id);
        if(prior && (prior.revision!==item.revision||prior.kind!==item.kind))return rejected(current,'conflict');
        if(!prior&&item.revision!==1)return rejected(current,'invalid');
        const same=prior&&JSON.stringify(canonical(prior))===JSON.stringify(canonical(item));
        if(prior&&!same&&prior.revision>=Number.MAX_SAFE_INTEGER-1)return rejected(current,'readOnly');
        revised.push({...structuredClone(item),revision:prior?(same?prior.revision:prior.revision+1):1});
      }
      const rows=[...legacy,...revised] as MungapPlacement[];
      if(JSON.stringify(canonical(rows))===JSON.stringify(canonical(next.placements)))return ok(current,'setGarden');
      next.placements=rows;break;
    }
    case 'completeSecret': {
      if(!Array.isArray(op.answers)||op.answers.length!==3||SECRET_ANSWERS.some((v,i)=>op.answers[i]!==v))return rejected(current,'invalid');
      if(next.patternsUnlocked.includes(SECRET_PATTERN))return ok(current,SECRET_PATTERN);
      next.patternsUnlocked.push(SECRET_PATTERN);result=SECRET_PATTERN;break;
    }
    case 'setGardenPhoto': {
      if(op.photo!==null&&!isGardenPhotoRef(op.photo))return rejected(current,'invalid');
      const refs=next.references.filter(r=>r.kind!=='garden-photo');if(op.photo)refs.push({kind:'garden-photo',id:op.photo.id,tag:op.photo.tag});
      if(JSON.stringify(canonical(refs))===JSON.stringify(canonical(next.references)))return ok(current,'setGardenPhoto');
      next.references=refs;break;
    }
    default:return rejected(current,'invalid');
  }
  next.version++;
  next.recentOps=[...next.recentOps,{id:op.id,action:op.action,result,version:next.version,fingerprint:fp}].slice(-MUNGAP_LIMITS.recentOps);
  if(!underLimit(next))return rejected(current,'limit');
  // 상태 전이 자체도 디코더 조건을 만족해야 한다. 쓰기 전에 깨진 참조를 차단한다.
  if(!decodeMungap(next,next.generation).writable)return rejected(current,'invalid');
  return ok(next,result,true);
}
