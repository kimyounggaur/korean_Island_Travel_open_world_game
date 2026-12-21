/** D-5, D-9, D-12: validated, versioned metadata; no images, coordinates or live event logs. */
import { DEFAULT_FLAG, decodeFlagDesign, decodeFlagRecord, FLAG_BASES, FLAG_MOTIFS, FLAG_SHAPES, FLAGS_MAX,
  flagKey, greetingKey, isFlagId, type FlagDesign, type FlagRecord, type FlagPhase, type FlagVariation } from './flag';
import { defaultAppearance, defaultCabin, decodeAppearance, decodeCabin, type Appearance, type Cabin } from './wardrobe';

export const DEOKJEOK_MEMORY_KEY = 'deokjeok:memory:v1';
export const DEOKJEOK_RESIDENTS = ['doyun','yunseul','naru','eunha'] as const;
export const DEOKJEOK_SEASONS = ['base','spring','summer','autumn','winter'] as const;
export const DEOKJEOK_KEEPSAKES = ['lighthouse','woodFrame','knot','flowerVase','springPot','boatCard','autumnFrame','starLamp','marimba','glassBottle','woodBoat','compass','logbook','beachPrint','twoCloths','cord'] as const;
export type DeokjeokResident = typeof DEOKJEOK_RESIDENTS[number];
export type DeokjeokSeason = typeof DEOKJEOK_SEASONS[number];
export type ObservedVariation = Exclude<FlagVariation,'plain'>;
export interface DeokjeokMemory {
  schema: 1;
  generation: number;
  version: number;
  nextFlag: number;
  flags: FlagRecord[];
  pairId: string|null;
  appearance: Appearance;
  cabin: Cabin;
  seenPatterns: ObservedVariation[];
  greetings: string[];
  residents: { met: DeokjeokResident[]; cafeSeat: string|null };
  keepsakes: string[];
  season: DeokjeokSeason;
}
export type DeokjeokAction =
  | {type:'saveFlag';design:FlagDesign;pair?:boolean;replaceId?:string}
  | {type:'pair';id:string}
  | {type:'unpair'}
  | {type:'deleteFlag';id:string}
  | {type:'phase';id:string;revision:number;from:FlagPhase;to:FlagPhase}
  | {type:'appearance';appearance:Appearance}
  | {type:'cabin';cabin:Cabin}
  | {type:'observe';variation:ObservedVariation}
  | {type:'meet';resident:DeokjeokResident}
  | {type:'cafeSeat';seat:string|null}
  | {type:'season';season:DeokjeokSeason}
  | {type:'keepsake';item:string};
export type DeokjeokReason = 'conflict'|'readonly'|'invalid'|'full'|'missing'|'save-failed';
export interface DeokjeokWriteResult {ok:boolean;persisted:boolean;changed?:boolean;memory:DeokjeokMemory;reason?:DeokjeokReason}
export interface DecodedDeokjeok { memory:DeokjeokMemory; writable:boolean }
export interface DeokjeokMergeResult { memory:DeokjeokMemory; ok:boolean; reason?:DeokjeokReason }
const asObject = (v:unknown):Record<string,unknown>|null => v !== null && typeof v === 'object' ? v as Record<string,unknown> : null;
const counter = (v:unknown):number => typeof v === 'number' && Number.isSafeInteger(v) && v>=0 ? v : 0;
const list = (v:unknown):unknown[] => Array.isArray(v)?v:[];
const allowed = <T extends readonly string[]>(v:unknown, choices:T):v is T[number] => typeof v === 'string' && choices.includes(v);
const unique = <T>(v:T[])=>[...new Set(v)];
const greetingKeys = FLAG_MOTIFS.flatMap(m=>FLAG_BASES.flatMap(b=>FLAG_SHAPES.map(s=>[m,b,s].join('.'))));
const variants = ['fan','stack','bend'] as const;
const cafeSeats = ['window','terrace','bench','harbor','left','right','sea','garden'] as const;
const canon=(v:unknown):unknown=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,item])=>[k,canon(item)])):v;
export const sameDeokjeokValue = (a:unknown,b:unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const same=sameDeokjeokValue;
export function defaultDeokjeok(generation=0):DeokjeokMemory {
  return {
    schema:1,generation,version:0,nextFlag:1,flags:[],pairId:null,
    appearance:defaultAppearance(),cabin:defaultCabin(),seenPatterns:[],greetings:[],
    residents:{met:[],cafeSeat:null},keepsakes:[],season:'base',
  };
}
export const cloneDeokjeok=(m:DeokjeokMemory):DeokjeokMemory=>structuredClone(m);
export const activeFlag=(m:DeokjeokMemory):FlagRecord|null=>m.flags.find(f=>f.id===m.pairId && f.phase!==null)??null;
export function decodeDeokjeok(raw:unknown,generation?:number):DecodedDeokjeok {
  const r=asObject(raw), g=generation??counter(r?.generation), version=counter(r?.version);
  if(raw===undefined || raw===null) return {memory:defaultDeokjeok(g),writable:true};
  if(!r || r.schema!==1) return {memory:{...defaultDeokjeok(g),version},writable:false};
  if(typeof r.generation!=='number' || !Number.isSafeInteger(r.generation) || r.generation<0 || r.generation>g) {
    return {memory:defaultDeokjeok(g),writable:false};
  }
  if(r.generation<g) return {memory:defaultDeokjeok(g),writable:true};
  const ids=new Set<string>(),dupes=new Set<string>(); let next=Math.max(1,counter(r.nextFlag));
  const flags:FlagRecord[]=[];
  for(const value of list(r.flags)){
    const candidate=asObject(value);
    if(isFlagId(candidate?.id)){
      const ordinal=Number(candidate.id.slice(2));
      next=Math.max(next,Math.min(Number.MAX_SAFE_INTEGER,ordinal+1));
      if(ids.has(candidate.id)) {dupes.add(candidate.id); continue;}
      ids.add(candidate.id);
    }
    const record=decodeFlagRecord(value);
    if(record && flags.length<FLAGS_MAX) flags.push(record);
  }
  const valid=flags.filter(f=>!dupes.has(f.id));
  const memory:DeokjeokMemory={
    schema:1, generation:g, version,nextFlag:next,
    flags:valid,pairId:valid.some(f=>f.id===r.pairId && f.phase!==null)?r.pairId as string:null,
    appearance:decodeAppearance(r.appearance), cabin:decodeCabin(r.cabin,valid),
    seenPatterns:unique(list(r.seenPatterns).filter((v):v is ObservedVariation=>allowed(v,variants))),
    greetings:unique(list(r.greetings).filter((v):v is string=>allowed(v,greetingKeys))),
    residents:{
      met:unique(list(asObject(r.residents)?.met).filter((v):v is DeokjeokResident=>allowed(v,DEOKJEOK_RESIDENTS))),
      cafeSeat:allowed(asObject(r.residents)?.cafeSeat,cafeSeats)?asObject(r.residents)?.cafeSeat as string:null,
    },
    keepsakes:unique(list(r.keepsakes).filter((v):v is string=>allowed(v,DEOKJEOK_KEEPSAKES))),
    season:allowed(r.season,DEOKJEOK_SEASONS)?r.season:'base',
  };
  return {memory,writable:version<Number.MAX_SAFE_INTEGER && next<Number.MAX_SAFE_INTEGER};
}
function removeFlag(m:DeokjeokMemory,id:string):boolean {
  const index=m.flags.findIndex(f=>f.id===id);
  if(index<0)return false;
  m.flags.splice(index,1); if(m.pairId===id)m.pairId=null;
  for(const k of Object.keys(m.cabin) as (keyof Cabin)[]){
    const ref=m.cabin[k];
    if(ref?.kind==='flag' && ref.id===id) m.cabin[k]=null;
  }
  return true;
}
function pairFlag(m:DeokjeokMemory,id:string):boolean {
  const flag=m.flags.find(f=>f.id===id);
  if(!flag)return false;
  if(flag.phase===null)flag.phase='paired';
  m.pairId=id;
  return true;
}
const phaseSuccessors:Partial<Record<NonNullable<FlagPhase>,FlagPhase>> = {paired:'away',away:'raised',raised:'greeted'};
/** Strict CAS. No automatic merging of unrelated stale edits. Already applied requests are idempotent. */
export function mergeDeokjeok(current:DeokjeokMemory,expected:DeokjeokMemory,action:DeokjeokAction):DeokjeokMergeResult {
  const reject=(reason:DeokjeokReason):DeokjeokMergeResult=>({ok:false,memory:cloneDeokjeok(current),reason});
  if(expected.generation!==current.generation || expected.version>current.version)return reject('conflict');
  if(current.version>=Number.MAX_SAFE_INTEGER)return reject('readonly');
  if(expected.version!==current.version) {
    // One duplicate phase transition may already have succeeded in another tab; never replay it.
    if(action.type==='phase' && current.pairId===action.id && current.flags.some(f=>f.id===action.id&&f.revision===action.revision&&f.phase===action.to))return {ok:true,memory:cloneDeokjeok(current)};
    return reject('conflict');
  }
  const m=cloneDeokjeok(current);
  switch(action.type){
    case 'saveFlag':{
      const design=decodeFlagDesign(action.design);
      if(!design || (design.variation!=='plain'&&!m.seenPatterns.includes(design.variation)) ||
          (design.stitchRef && design.stitchRef.generation!==m.generation))return reject('invalid');
      const existing=m.flags.find(f=>flagKey(f)===flagKey(design));
      if(existing) {
        if(action.pair)pairFlag(m,existing.id);
        break;
      }
      if(m.flags.length>=FLAGS_MAX){
        if(!action.replaceId)return reject('full');
        if(!removeFlag(m,action.replaceId))return reject('missing');
      } else if(action.replaceId)return reject('invalid');
      if(m.nextFlag>=Number.MAX_SAFE_INTEGER)return reject('readonly');
      const id='dj'+m.nextFlag++;
      m.flags.push({...design,id,revision:1,phase:action.pair?'paired':null});
      if(action.pair)m.pairId=id;
      break;
    }
    case 'pair':if(!pairFlag(m,action.id))return reject('missing');break;
    case 'unpair':m.pairId=null;break;
    case 'deleteFlag':if(!removeFlag(m,action.id))return reject('missing');break;
    case 'phase':{
      const flag=activeFlag(m);
      if(!flag || flag.id!==action.id || flag.revision!==action.revision)return reject('conflict');
      if(flag.phase===action.to)break;
      if(!action.from || flag.phase!==action.from || phaseSuccessors[action.from]!==action.to)return reject('invalid');
      flag.phase=action.to;
      if(action.to==='greeted'){
        const k=greetingKey(flag);
        if(!m.greetings.includes(k))m.greetings.push(k);
        if(!m.keepsakes.includes('knot'))m.keepsakes.push('knot');
      }
      break;
    }
    case 'appearance':{
      const appearance=decodeAppearance(action.appearance);
      if(!same(action.appearance,appearance))return reject('invalid');
      m.appearance=appearance;break;
    }
    case 'cabin':{
      const cabin=decodeCabin(action.cabin,m.flags);
      if(!same(action.cabin,cabin))return reject('invalid');
      m.cabin=cabin;break;
    }
    case 'observe':if(!allowed(action.variation,variants))return reject('invalid');else if(!m.seenPatterns.includes(action.variation))m.seenPatterns.push(action.variation);break;
    case 'meet':if(!allowed(action.resident,DEOKJEOK_RESIDENTS))return reject('invalid');else if(!m.residents.met.includes(action.resident))m.residents.met.push(action.resident);break;
    case 'cafeSeat':if(action.seat!==null&&!allowed(action.seat,cafeSeats))return reject('invalid');else m.residents.cafeSeat=action.seat;break;
    case 'season':if(!allowed(action.season,DEOKJEOK_SEASONS))return reject('invalid');else m.season=action.season;break;
    case 'keepsake':if(!allowed(action.item,DEOKJEOK_KEEPSAKES))return reject('invalid');else if(!m.keepsakes.includes(action.item))m.keepsakes.push(action.item);break;
    default: return reject('invalid');
  }
  if(same(m,current))return {ok:true,memory:m};
  m.version++;
  return {ok:true,memory:m};
}
export { DEFAULT_FLAG };
