/** DK-11: bounded local sources and independent presentation links. */
import type { DeokjeokMemory } from '../deokjeok/memory';
import { displayReference,type SoyaMemory,type SoyaDisplayRef } from '../soya/book';
import type { MungapMemory,MungapOperation } from '../mungap/memory';
import { applyMungapOperation } from '../mungap/memory';
import { resolveSource, sourceIsland, resolveMotifs, reconcileReferences, patternForTarget, potRef, inkRef, shoreRef, replyRef, flagRef } from './references';

export const ARCHIPELAGO_MEMORY_KEY = 'archipelago:memory:v1' as const;
export const ARCHIPELAGO_CHANNEL = 'iiv-journal:archipelago';
export const ARCHIPELAGO_LIMITS = { inks:24, shores:24, layers:44, sentPatterns:6, recentOps:64, bytes:256*1024 } as const;
export const ISLANDS = ['deokjeok','soya','meok','mungap'] as const;
export type Island = typeof ISLANDS[number];
type CommonRef = {generation:number;id:string;revision:number};
type EpochRef = CommonRef & {epoch:number};
export type FlagRef = CommonRef & {kind:'flag'};
export type InkRef = EpochRef & {kind:'ink'};
export type BoatShoreRef = EpochRef & {kind:'boat-shore'};
export type PotRef = EpochRef & {kind:'pot'};
export type ReplyRef = EpochRef & {kind:'reply'};
export type ShoreRef = BoatShoreRef | SoyaDisplayRef;
export type FlowerRef = PotRef | ReplyRef;
export type TargetRef = FlagRef | PotRef;
export type SourceRef = TargetRef | InkRef | ShoreRef | ReplyRef;
export interface Observation {id:string;revision:number;terrainRev:string;modelRef:string;frameRev:number;gameMinute:number;waterMm:number}
export type Ink = Observation & {kind:'ink';direction:'join'|'open';ridge:number[];baseline:number};
export type BoatShore = Observation & {kind:'boat-shore';site:'soya-west-boat';waterlineY:(number|null)[];phase:'low'|'rising'|'high'|'falling'};
export type InkDraft=Omit<Ink,'id'|'revision'>;
export type BoatShoreDraft=Omit<BoatShore,'id'|'revision'>;
export interface Motifs {ink?:InkRef;shore?:ShoreRef;flower?:FlowerRef}
export interface Decoration extends Motifs { target:TargetRef;revision:number }
export interface Drawer {selection:SourceRef|null;manualEmpty:boolean}
export interface TravelPattern {ink?:number[];waves?:(number|null)[];flower?:'rugosa'}
export interface GiftPattern extends TravelPattern {giftId:string;giftRevision:number;mungapEpoch:number}
interface RecentOperation {id:string;payloadKey:string;resultId:string|null}
export interface ArchipelagoMemory {
  key:typeof ARCHIPELAGO_MEMORY_KEY;schema:1;generation:number;epoch:number;version:number;nextId:number;
  inks:Ink[];shores:BoatShore[];layers:Decoration[];drawers:Record<Island,Drawer>;exhibit:PotRef|null;
  sentPatterns:GiftPattern[];recentOps:RecentOperation[];
}
export interface ArchipelagoOwners {deokjeok:DeokjeokMemory;soya:SoyaMemory;mungap:MungapMemory}
export type OwnerWritable = Record<keyof ArchipelagoOwners,boolean>;
export interface DecodedArchipelago {memory:ArchipelagoMemory;writable:boolean}
export interface ArchipelagoRead extends DecodedArchipelago {
  owners:ArchipelagoOwners;ownerWritable:OwnerWritable;persisted?:boolean;
}
export type ArchipelagoReason='conflict'|'readOnly'|'invalid'|'limit'|'missing'|'operationReused'|'saveFailed';
export interface ArchipelagoResult extends ArchipelagoRead {ok:boolean;reason?:ArchipelagoReason;resultId?:string;changed?:boolean}
export type ArchipelagoOperation = {id:string}&(
  | {action:'addInk';ink:InkDraft}
  | {action:'addShore';shore:BoatShoreDraft}
  | {action:'setDecoration';target:TargetRef;motifs:Motifs}
  | {action:'setDrawer';island:Island;selection:SourceRef|null}
  | {action:'setExhibit';selection:PotRef|null}
  | {action:'deleteObservation';ref:InkRef|BoatShoreRef}
  | {action:'reset'}
  | {action:'mungap';expected:MungapMemory;operation:MungapOperation;motifs?:Motifs}
);
const obj=(v:unknown):v is Record<string,unknown> => !!v&&typeof v==='object'&&!Array.isArray(v);
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number => typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const string=(v:unknown):v is string => typeof v==='string'&&v.length>=1&&v.length<=200&&!/[\x00-\x20\x7f]/.test(v);
const tag=(v:unknown):v is string => typeof v==='string'&&/^[a-z][a-z0-9_-]{0,79}$/i.test(v);
const keys=(v:Record<string,unknown>,allowed:readonly string[])=>Object.keys(v).every(k=>allowed.includes(k));
const arr=<T>(v:unknown,check:(x:unknown)=>x is T,limit:number):v is T[] => Array.isArray(v)&&v.length<=limit&&Array.from(v).every(check);
const unique=<T>(v:readonly T[])=>new Set(v).size===v.length;
export const equal=(a:unknown,b:unknown)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
function canon(v:unknown):unknown {return Array.isArray(v)?v.map(canon):obj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v}
export function newArchipelagoOperationId():string{return globalThis.crypto?.randomUUID?.()??('op-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2))}
function underLimit(v:unknown){try{return new TextEncoder().encode(JSON.stringify(v)).length<=ARCHIPELAGO_LIMITS.bytes;}catch{return false;}}
const counterKeys=['id','revision','terrainRev','modelRef','frameRev','gameMinute','waterMm'];
const ridge=(v:unknown):v is number[]=>Array.isArray(v)&&v.length===65&&Array.from(v).every(x=>int(x,0,255));
const waterline=(v:unknown):v is (number|null)[]=>Array.isArray(v)&&v.length===33&&Array.from(v).every(x=>x===null||int(x,0,719));
const recordId=(v:unknown,prefix:string):v is string=>typeof v==='string'&&new RegExp('^'+prefix+'-[1-9]\\d*$').test(v)&&int(Number(v.slice(prefix.length+1)),1);
function observation(v:Record<string,unknown>,p:string){return recordId(v.id,p)&&int(v.revision,1)&&tag(v.terrainRev)&&tag(v.modelRef)&&int(v.frameRev,1)&&int(v.gameMinute,0,1439)&&int(v.waterMm,-100000,100000)}
function validInk(v:unknown):v is Ink{
  return obj(v)&&keys(v,[...counterKeys,'kind','direction','ridge','baseline'])&&v.kind==='ink'&&observation(v,'ink')&&
    (v.direction==='join'||v.direction==='open')&&ridge(v.ridge)&&int(v.baseline,0,255);
}
function validShore(v:unknown):v is BoatShore{
  return obj(v)&&keys(v,[...counterKeys,'kind','site','waterlineY','phase'])&&v.kind==='boat-shore'&&observation(v,'shore')&&
    v.site==='soya-west-boat'&&['low','rising','high','falling'].includes(v.phase as string)&&waterline(v.waterlineY);
}
const commonRef=['generation','kind','id','revision'];
export function validSourceRef(v:unknown):v is SourceRef{
  if(!obj(v)||!int(v.generation))return false;
  if(v.kind==='soya-page')return keys(v,['kind','generation','epoch','pageId','sampleId','frameRev'])&&int(v.epoch)&&string(v.pageId)&&string(v.sampleId)&&int(v.frameRev,1);
  if(!string(v.id)||!int(v.revision,1))return false;
  if(v.kind==='flag')return keys(v,commonRef);
  return keys(v,[...commonRef,'epoch'])&&['ink','boat-shore','pot','reply'].includes(v.kind as string)&&int(v.epoch);
}
function motifsValid(v:Record<string,unknown>){return (v.ink===undefined||validSourceRef(v.ink)&&v.ink.kind==='ink')&&
  (v.shore===undefined||validSourceRef(v.shore)&&(v.shore.kind==='boat-shore'||v.shore.kind==='soya-page'))&&
  (v.flower===undefined||validSourceRef(v.flower)&&(v.flower.kind==='pot'||v.flower.kind==='reply'));}
function validMotifs(v:unknown):v is Motifs{return obj(v)&&keys(v,['ink','shore','flower'])&&motifsValid(v)}
function validDecoration(v:unknown):v is Decoration{
  return obj(v)&&keys(v,['target','revision','ink','shore','flower'])&&validSourceRef(v.target)&&(v.target.kind==='flag'||v.target.kind==='pot')&&int(v.revision,1)&&motifsValid(v)&&!!(v.ink||v.shore||v.flower);
}
function validGift(v:unknown):v is GiftPattern{return obj(v)&&keys(v,['giftId','giftRevision','mungapEpoch','ink','waves','flower'])&&string(v.giftId)&&int(v.giftRevision,1)&&int(v.mungapEpoch)&&(v.ink===undefined||ridge(v.ink))&&(v.waves===undefined||waterline(v.waves))&&(v.flower===undefined||v.flower==='rugosa')&&!!(v.ink||v.waves||v.flower)}
function validRecent(v:unknown):v is RecentOperation{return obj(v)&&keys(v,['id','payloadKey','resultId'])&&string(v.id)&&typeof v.payloadKey==='string'&&v.payloadKey.length<=16_384&&(v.resultId===null||string(v.resultId))}
function validDrawer(v:unknown):v is Drawer{return obj(v)&&keys(v,['selection','manualEmpty'])&&(v.selection===null||validSourceRef(v.selection))&&typeof v.manualEmpty==='boolean'&&(!v.manualEmpty||v.selection===null)}
export function defaultArchipelago(generation=0,epoch=0,version=0):ArchipelagoMemory{
  return {key:ARCHIPELAGO_MEMORY_KEY,schema:1,generation,epoch,version,nextId:1,inks:[],shores:[],layers:[],
    drawers:{deokjeok:{selection:null,manualEmpty:false},soya:{selection:null,manualEmpty:false},meok:{selection:null,manualEmpty:false},mungap:{selection:null,manualEmpty:false}},exhibit:null,sentPatterns:[],recentOps:[]};
}
export function decodeArchipelago(raw:unknown,generation:number):DecodedArchipelago{
  const fallback={memory:defaultArchipelago(generation),writable:false};
  if(raw===undefined)return {...fallback,writable:true};
  if(!obj(raw)||!keys(raw,['key','schema','generation','epoch','version','nextId','inks','shores','layers','drawers','exhibit','sentPatterns','recentOps'])||
    raw.key!==ARCHIPELAGO_MEMORY_KEY||raw.schema!==1||raw.generation!==generation||!int(raw.epoch)||!int(raw.version)||!int(raw.nextId,1)||
    !arr(raw.inks,validInk,ARCHIPELAGO_LIMITS.inks)||!arr(raw.shores,validShore,ARCHIPELAGO_LIMITS.shores)||
    !arr(raw.layers,validDecoration,ARCHIPELAGO_LIMITS.layers)||!arr(raw.sentPatterns,validGift,ARCHIPELAGO_LIMITS.sentPatterns)||!arr(raw.recentOps,validRecent,ARCHIPELAGO_LIMITS.recentOps)||
    !obj(raw.drawers)||!keys(raw.drawers,ISLANDS)||!ISLANDS.every(i=>validDrawer((raw.drawers as Record<string,unknown>)[i]))||
    !(raw.exhibit===null||validSourceRef(raw.exhibit)&&raw.exhibit.kind==='pot')||!underLimit(raw))return fallback;
  const m=structuredClone(raw) as unknown as ArchipelagoMemory;
  if(!unique(m.inks.map(x=>x.id))||!unique(m.shores.map(x=>x.id))||!unique(m.layers.map(x=>x.target.kind+':'+x.target.id))||
    !unique(m.sentPatterns.map(x=>x.giftId))||!unique(m.recentOps.map(x=>x.id))||
    m.nextId<=Math.max(0,...m.inks.map(x=>Number(x.id.slice(4))),...m.shores.map(x=>Number(x.id.slice(6)))))return fallback;
  return {memory:m,writable:m.version<Number.MAX_SAFE_INTEGER&&m.epoch<Number.MAX_SAFE_INTEGER&&m.nextId<Number.MAX_SAFE_INTEGER};
}
function targetSame(a:TargetRef,b:TargetRef){return equal(a,b)}
export function acceptDecoration(read:ArchipelagoRead,target:TargetRef,motifs:Motifs):boolean{
  if(!validSourceRef(target)||target.kind!=='flag'&&target.kind!=='pot'||!resolveSource(read,target)||!validMotifs(motifs))return false;
  if(Object.values(motifs).some(v=>v!==undefined&&!resolveSource(read,v)))return false;
  if(target.kind==='pot'&&motifs.flower?.kind==='pot'&&motifs.flower.id===target.id&&motifs.flower.epoch===target.epoch)return false;
  if(motifs.flower&&!resolveMotifs(read,{flower:motifs.flower}).flower)return false;
  if(motifs.shore&&!resolveMotifs(read,{shore:motifs.shore}).waves)return false;
  return true;
}
function writeLayer(m:ArchipelagoMemory,target:TargetRef,motifs:Motifs):boolean{
  const i=m.layers.findIndex(l=>l.target.kind===target.kind&&l.target.id===target.id),prev=i>=0?m.layers[i]:undefined;
  const next={target:structuredClone(target),...structuredClone(motifs),revision:(prev?.revision??0)+1};
  if(!motifs.ink&&!motifs.shore&&!motifs.flower){if(i>=0)m.layers.splice(i,1);return true;}
  if(!int(next.revision,1)||i<0&&m.layers.length>=ARCHIPELAGO_LIMITS.layers)return false;
  if(i>=0)m.layers[i]=next;else m.layers.push(next);return true;
}
export function selectFirst(m:ArchipelagoMemory,island:Island,ref:SourceRef){const d=m.drawers[island];if(!d.selection&&!d.manualEmpty)d.selection=structuredClone(ref)}
export function selectExisting(read:ArchipelagoRead){
  const m=read.memory,o=read.owners;
  const flag=o.deokjeok.flags[0],pot=o.mungap.pots[0],gift=o.mungap.gifts.find(g=>g.state==='seen');
  if(flag&&read.ownerWritable.deokjeok)selectFirst(m,'deokjeok',flagRef(o.deokjeok,flag));
  if(pot&&read.ownerWritable.mungap)selectFirst(m,'mungap',potRef(o.mungap,pot));
  if(gift&&read.ownerWritable.mungap)selectFirst(m,'mungap',replyRef(o.mungap,gift));
  if(m.inks[0])selectFirst(m,'meok',inkRef(m,m.inks[0]));
  if(m.shores[0])selectFirst(m,'soya',shoreRef(m,m.shores[0]));
  if(read.ownerWritable.soya)for(const p of o.soya.pages){const sample=p.samples.find(s=>s.evidence!=='trace');
    const ref=sample&&displayReference(o.soya,{pageId:p.pageId,sampleId:sample.sampleId});if(ref){selectFirst(m,'soya',ref);break;}}
}
/** Reconcile a known owner transition, including a frozen pre-send pattern and
 * revision rebinding for the same surviving pot. This is called in the owner's transaction. */
export function reconcileMungap(before:ArchipelagoRead,after:ArchipelagoRead,operation:MungapOperation):void{
  const b=before.owners.mungap,a=after.owners.mungap,m=after.memory;
  if(b.epoch===a.epoch){
    for(const prev of b.pots){
      const now=a.pots.find(x=>x.id===prev.id);
      if(!now||prev.revision===now.revision)continue;
      const from=potRef(b,prev),to=potRef(a,now);
      for(const l of m.layers){
        let changed=false;
        if(targetSame(l.target,from)){l.target=to;changed=true;}
        if(l.flower&&equal(l.flower,from)){l.flower=to;changed=true;}
        if(changed)l.revision++;
      }
      if(m.exhibit&&targetSame(m.exhibit,from))m.exhibit=to;
      if(equal(m.drawers.mungap.selection,from))m.drawers.mungap.selection=to;
    }
    if(operation.action==='send'){
      const gift=a.gifts.find(x=>x.slot===operation.slot&&!b.gifts.some(y=>y.giftId===x.giftId));
      if(gift){
        const source=b.pots.find(p=>p.plantId===operation.sourceId||p.id===operation.sourceId);
        const pattern=source&&patternForTarget(before,potRef(b,source));
        m.sentPatterns=m.sentPatterns.filter(p=>a.gifts.some(g=>g.giftId===p.giftId&&g.revision===p.giftRevision));
        if(pattern&&(pattern.ink||pattern.waves||pattern.flower))m.sentPatterns.push({giftId:gift.giftId,giftRevision:gift.revision,mungapEpoch:a.epoch,...pattern});
      }
    }
  }
  reconcileReferences(after);
  const newPot=a.pots.find(p=>!b.pots.some(q=>q.id===p.id));
  if(newPot)selectFirst(m,'mungap',potRef(a,newPot));
  const seen=a.gifts.find(g=>g.state==='seen'&&!b.gifts.some(x=>x.giftId===g.giftId&&x.state==='seen'));
  if(seen)selectFirst(m,'mungap',replyRef(a,seen));
}
/** Full pure transaction: return original read on every rejected branch. */
export function applyArchipelago(current:ArchipelagoRead,expected:ArchipelagoMemory,op:ArchipelagoOperation):ArchipelagoResult{
  const fail=(reason:ArchipelagoReason):ArchipelagoResult=>({...structuredClone(current),ok:false,reason,changed:false});
  const mem=current.memory;
  if(!current.writable)return fail('readOnly');
  if(expected.generation!==mem.generation||expected.epoch!==mem.epoch||expected.version>mem.version)return fail('conflict');
  if(!obj(op)||!string(op.id))return fail('invalid');
  let payloadKey:string;
  // Owner expectation is CAS metadata, not intent. Preserve exact idempotency
  // on a retry without retaining entire island snapshots in recentOps.
  try{const payload=op.action==='mungap'?{id:op.id,action:op.action,operation:op.operation,motifs:op.motifs}:op;
    payloadKey=JSON.stringify(canon(payload));if(payloadKey.length>16_384)return fail('limit');
  }catch{return fail('invalid')}
  const prior=mem.recentOps.find(x=>x.id===op.id);
  if(prior)return prior.payloadKey===payloadKey?{...structuredClone(current),ok:true,changed:false,...(prior.resultId?{resultId:prior.resultId}:{})}:fail('operationReused');
  if(expected.version!==mem.version)return fail('conflict');
  if(mem.version>=Number.MAX_SAFE_INTEGER-1)return fail('readOnly');
  let next=structuredClone(current),m=next.memory,resultId:string|undefined;
  reconcileReferences(next);
  switch(op.action){
    case 'addInk':{
      if(m.inks.length>=ARCHIPELAGO_LIMITS.inks)return fail('limit');
      if(m.nextId>=Number.MAX_SAFE_INTEGER-1)return fail('readOnly');
      const x={...op.ink,id:'ink-'+m.nextId++,revision:1};
      if(!validInk(x))return fail('invalid');
      m.inks.push(x);resultId=x.id;selectFirst(m,'meok',inkRef(m,x));break;
    }
    case 'addShore':{
      if(m.shores.length>=ARCHIPELAGO_LIMITS.shores)return fail('limit');
      if(m.nextId>=Number.MAX_SAFE_INTEGER-1)return fail('readOnly');
      const x={...op.shore,id:'shore-'+m.nextId++,revision:1};
      if(!validShore(x))return fail('invalid');
      m.shores.push(x);resultId=x.id;selectFirst(m,'soya',shoreRef(m,x));break;
    }
    case 'setDecoration':
      if(!acceptDecoration(next,op.target,op.motifs))return fail('missing');
      if(!writeLayer(m,op.target,op.motifs))return fail('limit');
      if(op.target.kind==='pot')m.exhibit=op.target;
      resultId=op.target.id;break;
    case 'setDrawer':
      if(!ISLANDS.includes(op.island)||op.selection!==null&&(!validSourceRef(op.selection)||sourceIsland(op.selection)!==op.island||!resolveSource(next,op.selection)))return fail('missing');
      m.drawers[op.island]={selection:op.selection,manualEmpty:op.selection===null};break;
    case 'setExhibit':
      if(op.selection!==null&&(!validSourceRef(op.selection)||op.selection.kind!=='pot'||!resolveSource(next,op.selection)))return fail('missing');
      m.exhibit=op.selection;break;
    case 'deleteObservation':
      if(!validSourceRef(op.ref)||(op.ref.kind!=='ink'&&op.ref.kind!=='boat-shore')||!resolveSource(next,op.ref))return fail('missing');
      if(op.ref.kind==='ink')m.inks=m.inks.filter(x=>x.id!==op.ref.id);
      else m.shores=m.shores.filter(x=>x.id!==op.ref.id);
      reconcileReferences(next);break;
    case 'reset':
      if(m.epoch>=Number.MAX_SAFE_INTEGER-1)return fail('readOnly');
      m=defaultArchipelago(m.generation,m.epoch+1,m.version);
      for(const d of Object.values(m.drawers))d.manualEmpty=true;
      next.memory=m;break;
    case 'mungap':{
      if(!next.ownerWritable.mungap)return fail('readOnly');
      if(op.motifs&&op.operation.action!=='firstWork'&&op.operation.action!=='createPot')return fail('invalid');
      const r=applyMungapOperation(next.owners.mungap,op.expected,op.operation);
      if(!r.ok)return fail(r.reason==='readOnly'?'readOnly':r.reason==='limit'?'limit':r.reason==='operationReused'?'operationReused':r.reason==='conflict'?'conflict':'invalid');
      const before=structuredClone(next);next.owners.mungap=r.memory;
      reconcileMungap(before,next,op.operation);
      resultId=r.result;
      // An already completed legacy operation cannot attach a second pattern.
      if(op.motifs&&r.memory.version===before.owners.mungap.version)return fail('conflict');
      if(op.operation.action==='firstWork'||op.operation.action==='createPot'){
        const pot=r.memory.pots.find(p=>p.id===r.result);
        if(!pot)return fail('missing');
        const target=potRef(r.memory,pot);
        if(op.motifs&&(!acceptDecoration(next,target,op.motifs)||!writeLayer(m,target,op.motifs)))return fail('missing');
        m.exhibit=target;selectFirst(m,'mungap',target);
      }
      break;
    }
    default:return fail('invalid');
  }
  if(op.action!=='reset'){
    m.recentOps.push({id:op.id,payloadKey,resultId:resultId??null});
    m.recentOps=m.recentOps.slice(-ARCHIPELAGO_LIMITS.recentOps);
  }
  m.version++;
  if(!decodeArchipelago(m,m.generation).writable)return fail('limit');
  return {...structuredClone(next),ok:true,changed:true,...(resultId?{resultId}:{})};
}
