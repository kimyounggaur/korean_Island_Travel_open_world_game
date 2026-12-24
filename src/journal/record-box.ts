import type { Stamp } from './stamps';

interface Revision { generation: number; version: number }
export const recordCounter = (v: unknown): number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;
export function canMergeRecord(current: Revision, expected: Revision): boolean {
  return current.generation === expected.generation && current.version >= expected.version &&
    current.version < Number.MAX_SAFE_INTEGER;
}

export const VILLAGE_MEMORY_KEY = 'village:memory:v1';
export const noteIds = [1,2,3,4,5,6,7,8,9,10,11,12] as const;
export type NoteId = typeof noteIds[number];
export const hintIds = ['soijak-lookout','lookout','largeBeach','music','seungbong-beach','buoy-keunpulan'] as const;
export type HintId = typeof hintIds[number];
export const noteTargets: Partial<Record<NoteId, HintId>> = {
  1:'soijak-lookout', 2:'lookout', 4:'largeBeach', 5:'seungbong-beach', 6:'soijak-lookout',
  7:'music', 8:'seungbong-beach', 9:'buoy-keunpulan',
};
export type RouteProfile = 'lookout'|'buoy';
export function noteTarget(id: NoteId, route: RouteProfile = 'lookout'): HintId | undefined {
  return route === 'buoy' && (id === 1 || id === 6) ? 'buoy-keunpulan' : noteTargets[id];
}
export type HintState = 'open'|'visited';
export const villageStampId = (hint: HintId): string => 'village-hint-' + hint;
export const askIds = ['haneul','yeonok','doyun'] as const;
export type AskId = typeof askIds[number];
export type AskRoute = 'buoy-keunpulan'|'soijak-lookout';
export type ReturnPhase = 'waiting'|'away'|'landed';
export interface AskRecord {state:'accepted'|'told'|'changed';revision:number;route?:AskRoute;returnPhase?:ReturnPhase}
export const bookIds = ['b01','b02','b03','b04','b05','b06','b07','b08','b09'] as const;
export type BookId = typeof bookIds[number];
export const islandIds = ['daeijak','soijak','seungbong'] as const;
export type IslandId = typeof islandIds[number];
export type BookEvidence = Partial<Record<'heard'|'seen'|'sure',string>>;
export interface LookEvidence {any:boolean;low?:boolean;high?:boolean}
export interface ChainRecord {state:'hidden'|'first'|'second'|'observe'|'awaitDaeijak'|'returned';returnPhase?:'away'|'landed';readHigh?:true}
export type LampMethod = 'interval'|'color';
export interface VillageMemory extends Revision {
  schema:2;
  read:NoteId[];
  hints:Partial<Record<HintId,HintState>>;
  bindings:Partial<Record<NoteId,HintId>>;
  heard:string[];
  lastNeapDay:number|null;
  asks:Partial<Record<AskId,AskRecord>>;
  lamp:{observed:boolean;method?:LampMethod};
  looked:Partial<Record<string,LookEvidence>>;
  book:Partial<Record<BookId,BookEvidence>>;
  residents:string[];
  chain:ChainRecord;
  tunes:{heard:IslandId[];learned:IslandId[];carried:string[]};
}
type StampData = Omit<Stamp,'id'>;
export type VillageAction =
  | {type:'readNote';id:NoteId;target?:HintId}
  | {type:'visitHint';id:HintId;stamp:StampData}
  | {type:'hearLine';id:string}
  | {type:'markNeapDay';day:number}
  | {type:'acceptAsk';id:AskId;route?:AskRoute}
  | {type:'dropAsk';id:AskId;revision:number}
  | {type:'tellAsk';id:AskId;revision:number;stamp:StampData}
  | {type:'returnAsk';id:AskId;revision:number;phase:'away'|'landed'|'changed'}
  | {type:'observeLamp'}
  | {type:'finishLamp';method:LampMethod}
  | {type:'observeLook';id:string;phase?:'low'|'high'}
  | {type:'addEvidence';id:BookId;kind:'heard'|'seen'|'sure';source:string}
  | {type:'observeResident';id:string}
  | {type:'readChain';from:'hidden'|'first'|'second'}
  | {type:'finishChain'|'readAndFinishChain';stamp:StampData}
  | {type:'returnChain';phase:'away'|'landed'|'returned'}
  | {type:'hearTune';id:IslandId}
  | {type:'learnTune';id:IslandId}
  | {type:'carryTune';from:IslandId;to:IslandId;stamp:StampData};

export interface VillageChange { ok:boolean;changed:boolean;memory:VillageMemory;stamp?:Stamp }
export interface StoredVillage extends VillageChange { writable:boolean }
export interface VillageWriteResult extends VillageChange { persisted:boolean }

export function emptyVillage(generation = 0): VillageMemory {
  return {schema:2,version:0,generation,read:[],hints:{},bindings:{},heard:[],lastNeapDay:null,
    asks:{},lamp:{observed:false},looked:{},book:{},residents:[],chain:{state:'hidden'},tunes:{heard:[],learned:[],carried:[]}};
}
export function cloneVillage(memory: VillageMemory): VillageMemory { return structuredClone(memory); }
const validLine = (id:unknown): id is string => typeof id === 'string' && /^(yeonok|doyun|haneul|chorong)-(ebb|low|flood|high|extra)$/.test(id);
const validDay = (v:unknown):v is number => typeof v === 'number' && recordCounter(v) === v;
const object = (v:unknown):Record<string,unknown> => v != null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string,unknown> : {};
const validRoute = (v:unknown):v is AskRoute => v === 'buoy-keunpulan' || v === 'soijak-lookout';
const validTarget = (id:NoteId,hint:unknown):hint is HintId => hint !== undefined && (hint === noteTarget(id,'lookout') || hint === noteTarget(id,'buoy'));
const validLook = (v:unknown):v is string => typeof v === 'string' && /^k(?:0[1-9]|1[012])(?:[-:/][a-z0-9-]{1,36})?$/.test(v);
const validResident = (v:unknown):v is string => typeof v === 'string' && ['haneul','doyun','chorong','sol'].includes(v);
const fields = ['heard','seen','sure'] as const;
const validSource = (v:unknown):v is string => typeof v === 'string' && v.length > 0 && v.length <= 100;
const lampMethod = (v:unknown):v is LampMethod => v === 'interval' || v === 'color';
const same = (a:unknown,b:unknown) => JSON.stringify(a)===JSON.stringify(b);
const chainStates = ['hidden','first','second','observe','awaitDaeijak','returned'] as const;
const direction = (from:IslandId,to:IslandId) => from+'>'+to;
const validDirection = (v:unknown):v is string => typeof v === 'string' && islandIds.some(f=>islandIds.some(t=>f!==t&&v===direction(f,t)));
const arrayFilter = <T>(v:unknown, keep:(item:unknown)=>item is T):T[] => Array.isArray(v) ? [...new Set(v.filter(keep))] : [];
const validIsland = (v:unknown):v is IslandId => islandIds.includes(v as IslandId);
function stampOf(data:StampData,id:string):Stamp|undefined {
  const {title,clock,level} = data ?? {};
  return typeof title==='string' && title.trim() && title.length<=120 && typeof clock==='string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(clock) && Number.isFinite(level) ? {id,title,clock,level} : undefined;
}

/** The original generation tombstone is authoritative. Old paths remain historical on migration. */
export function decodeVillage(raw:unknown,generation:number):{memory:VillageMemory;writable:boolean} {
  const memory=emptyVillage(generation);
  const r=object(raw);
  if (typeof r.schema==='number' && r.schema>2) return {memory,writable:false};
  if ((r.schema!==1&&r.schema!==2) || recordCounter(r.generation)!==generation) return {memory,writable:recordCounter(r.generation)<=generation};
  memory.version=recordCounter(r.version);
  const bindings=object(r.bindings),hints=object(r.hints);
  for (const id of noteIds) {
    if (r.schema===1 && !noteTargets[id]) continue;
    if (!Array.isArray(r.read) || !r.read.includes(id)) continue;
    memory.read.push(id);
    const stored=bindings[id];
    const target = r.schema===2 && validTarget(id,stored) ? stored : noteTarget(id);
    if (target) {
      memory.bindings[id]=target;
      memory.hints[target]=hints[target]==='visited'?'visited':'open';
    }
  }
  if (r.schema===2) for(const h of hintIds) if(hints[h]==='visited' && !memory.hints[h] && memory.read.some(id=>validTarget(id,h))) memory.hints[h]='visited';
  memory.heard=arrayFilter(r.heard,validLine);
  if(validDay(r.lastNeapDay))memory.lastNeapDay=r.lastNeapDay;
  if(r.schema===2) {
    const asks=object(r.asks);
    for(const id of askIds) {
      const a=object(asks[id]);
      if ((a.state!=='accepted'&&a.state!=='told'&&a.state!=='changed') || !validDay(a.revision) || a.revision===0 || a.revision>memory.version) continue;
      const row:AskRecord={state:a.state,revision:a.revision};
      if(id==='yeonok') row.route=validRoute(a.route)?a.route:'buoy-keunpulan';
      if(row.state==='told') row.returnPhase=a.returnPhase==='away'||a.returnPhase==='landed'?a.returnPhase:'waiting';
      memory.asks[id]=row;
    }
    const l=object(r.lamp);
    memory.lamp={observed:l.observed===true};
    if(lampMethod(l.method)&&memory.lamp.observed)memory.lamp.method=l.method;
    for(const [id,v] of Object.entries(object(r.looked))) {
      if(!validLook(id)||memory.looked[id]||Object.keys(memory.looked).length>=48)continue;
      const e=object(v);
      if(e.any===true)memory.looked[id]={any:true,...(e.low===true?{low:true}:{}),...(e.high===true?{high:true}:{})};
    }
    const books=object(r.book);
    for(const id of bookIds) {
      const e=object(books[id]),b:BookEvidence={};
      for(const k of fields)if(validSource(e[k]))b[k]=e[k];
      if(Object.keys(b).length)memory.book[id]=b;
    }
    memory.residents=arrayFilter(r.residents,validResident);
    const c=object(r.chain);
    if (memory.read.includes(11)&&chainStates.includes(c.state as ChainRecord['state'])) {
      memory.chain={state:c.state as ChainRecord['state']};
      if(memory.chain.state==='observe'||(c.readHigh===true&&['awaitDaeijak','returned'].includes(memory.chain.state)))memory.chain.readHigh=true;
      if(memory.chain.state==='awaitDaeijak')memory.chain.returnPhase=c.returnPhase==='landed'?'landed':'away';
    }
    const t=object(r.tunes);
    memory.tunes.heard=arrayFilter(t.heard,validIsland);
    memory.tunes.learned=arrayFilter(t.learned,validIsland).filter(id=>memory.tunes.heard.includes(id));
    memory.tunes.carried=arrayFilter(t.carried,validDirection).filter(v=>memory.tunes.learned.includes(v.split('>')[0] as IslandId));
  }
  return {memory,writable:memory.version<Number.MAX_SAFE_INTEGER};
}

/** Keep V2 readable by earlier clients. Default bindings are reconstructed
 * by decodeVillage from the stable V1 target table, including historical routes. */
export function villageStorageRecord(memory:VillageMemory) {
  const bindings:VillageMemory['bindings']={};
  for(const id of noteIds) {
    const target=memory.bindings[id];
    if(target && target!==noteTargets[id])bindings[id]=target;
  }
  return {...memory,bindings};
}

export function actionStampId(action:VillageAction):string|undefined {
  switch(action.type) {
    case 'visitHint':return villageStampId(action.id);
    case 'tellAsk':return 'village-ask-'+action.id;
    case 'readAndFinishChain':case 'finishChain':return 'village-chain-tidal-path';
    case 'carryTune':return 'village-tune-'+action.to;
    default:return undefined;
  }
}
export function mergeVillage(current:VillageMemory,expected:VillageMemory,action:VillageAction):VillageChange {
  const unchanged=(ok:boolean):VillageChange=>({ok,changed:false,memory:cloneVillage(current)});
  if(!canMergeRecord(current,expected))return unchanged(false);
  const memory=cloneVillage(current);
  let stamp:Stamp|undefined;
  switch(action.type) {
    case 'readNote': {
      const {id,target}=action;
      if(!noteIds.includes(id)||target!==undefined&&!validTarget(id,target))return unchanged(false);
      if(id===5&&memory.asks.yeonok?.state!=='changed'||id===12&&memory.chain.state!=='returned')return unchanged(false);
      const next=target??noteTarget(id);
      if(memory.read.includes(id)&&next===memory.bindings[id])return unchanged(true);
      if(memory.bindings[id]!==expected.bindings[id]&&next!==memory.bindings[id])return unchanged(false);
      if(!memory.read.includes(id))memory.read.push(id);
      memory.read.sort((a,b)=>a-b);
      if(next){memory.bindings[id]=next;memory.hints[next]??='open';}
      if(id===11&&memory.chain.state==='hidden')memory.chain={state:'first'};
      break;
    }
    case 'visitHint': {
      if(memory.hints[action.id]==='visited')return unchanged(true);
      if(memory.hints[action.id]!=='open'||!(stamp=stampOf(action.stamp,villageStampId(action.id))))return unchanged(false);
      memory.hints[action.id]='visited';break;
    }
    case 'hearLine': {
      if(!validLine(action.id))return unchanged(false);
      if(memory.heard.includes(action.id))return unchanged(true);
      memory.heard.push(action.id);break;
    }
    case 'markNeapDay': {
      if(!validDay(action.day))return unchanged(false);
      if(memory.lastNeapDay===action.day)return unchanged(true);
      if(memory.lastNeapDay!==expected.lastNeapDay)return unchanged(false);
      memory.lastNeapDay=action.day;break;
    }
    case 'acceptAsk': {
      if(!askIds.includes(action.id)||action.route!==undefined&&!validRoute(action.route))return unchanged(false);
      if(memory.asks[action.id])return unchanged(true);
      if(expected.asks[action.id])return unchanged(false);
      memory.asks[action.id]={state:'accepted',revision:memory.version+1,...(action.id==='yeonok'?{route:action.route??'buoy-keunpulan'}:{})};break;
    }
    case 'dropAsk': {
      if(!askIds.includes(action.id))return unchanged(false);
      const a=memory.asks[action.id];
      if(!a||a.state!=='accepted'||a.revision!==action.revision)return unchanged(false);
      delete memory.asks[action.id];break;
    }
    case 'tellAsk': {
      if(!askIds.includes(action.id))return unchanged(false);
      const a=memory.asks[action.id];
      if(!a||a.revision!==action.revision)return unchanged(false);
      if(a.state!=='accepted')return unchanged(true);
      if(!(stamp=stampOf(action.stamp,'village-ask-'+action.id)))return unchanged(false);
      a.state='told';a.returnPhase='waiting';break;
    }
    case 'returnAsk': {
      if(!askIds.includes(action.id))return unchanged(false);
      const a=memory.asks[action.id];
      if(!a||a.revision!==action.revision)return unchanged(false);
      if(a.state==='changed'||a.returnPhase===action.phase)return unchanged(true);
      if(a.state!=='told'||expected.asks[action.id]?.returnPhase!==a.returnPhase)return unchanged(false);
      if(action.phase==='away'&&(a.returnPhase==='waiting'||a.returnPhase==='landed'))a.returnPhase='away';
      else if(action.phase==='landed'&&a.returnPhase==='away')a.returnPhase='landed';
      else if(action.phase==='changed'&&a.returnPhase==='landed'){a.state='changed';delete a.returnPhase;}
      else return unchanged(false);
      break;
    }
    case 'observeLamp': {
      if(memory.lamp.observed)return unchanged(true);
      memory.lamp.observed=true;break;
    }
    case 'finishLamp': {
      if(!lampMethod(action.method)||!memory.lamp.observed)return unchanged(false);
      if(memory.lamp.method)return unchanged(true);
      memory.lamp.method=action.method;break;
    }
    case 'observeLook': {
      if(!validLook(action.id)||action.phase!==undefined&&action.phase!=='low'&&action.phase!=='high')return unchanged(false);
      const e=memory.looked[action.id];
      if(e?.any&&(!action.phase||e[action.phase]))return unchanged(true);
      if(!e&&Object.keys(memory.looked).length>=48)return unchanged(false);
      memory.looked[action.id]={...e,any:true,...(action.phase?{[action.phase]:true}:{})};break;
    }
    case 'addEvidence': {
      if(!bookIds.includes(action.id)||!fields.includes(action.kind)||!validSource(action.source))return unchanged(false);
      const b=memory.book[action.id]??={};
      if(b[action.kind])return unchanged(true);
      b[action.kind]=action.source;break;
    }
    case 'observeResident': {
      if(!validResident(action.id))return unchanged(false);
      if(memory.residents.includes(action.id))return unchanged(true);
      memory.residents.push(action.id);break;
    }
    case 'readChain': {
      const from=chainStates.indexOf(action.from),now=chainStates.indexOf(memory.chain.state);
      if(from<0||from>2||now<from)return unchanged(false);
      if(now>from)return unchanged(true);
      if(from===0&&!memory.read.includes(11)){memory.read.push(11);memory.read.sort((a,b)=>a-b);}
      memory.chain=from===2?{state:'observe',readHigh:true}:{state:chainStates[from+1]};break;
    }
    case 'readAndFinishChain':case 'finishChain': {
      if(memory.chain.state==='awaitDaeijak'||memory.chain.state==='returned')return unchanged(true);
      const required=action.type==='readAndFinishChain'?'second':'observe';
      if(memory.chain.state!==required||!(stamp=stampOf(action.stamp,'village-chain-tidal-path')))return unchanged(false);
      memory.chain={...memory.chain,state:'awaitDaeijak',returnPhase:'away'};break;
    }
    case 'returnChain': {
      if(memory.chain.state==='returned')return unchanged(true);
      if(memory.chain.state!=='awaitDaeijak')return unchanged(false);
      if(memory.chain.returnPhase===action.phase)return unchanged(true);
      if(expected.chain.state!=='awaitDaeijak'||expected.chain.returnPhase!==memory.chain.returnPhase)return unchanged(false);
      if(action.phase==='landed'&&memory.chain.returnPhase==='away')memory.chain.returnPhase='landed';
      else if(action.phase==='away'&&memory.chain.returnPhase==='landed')memory.chain.returnPhase='away';
      else if(action.phase==='returned'&&memory.chain.returnPhase==='landed'){
        memory.chain.state='returned';delete memory.chain.returnPhase;
      }
      else return unchanged(false);
      break;
    }
    case 'hearTune':case 'learnTune': {
      if(!validIsland(action.id))return unchanged(false);
      const list=action.type==='hearTune'?memory.tunes.heard:memory.tunes.learned;
      if(action.type==='learnTune'&&!memory.tunes.heard.includes(action.id))return unchanged(false);
      if(list.includes(action.id))return unchanged(true);
      list.push(action.id);break;
    }
    case 'carryTune': {
      const {from,to}=action;
      if(!validIsland(from)||!validIsland(to)||from===to||!memory.tunes.learned.includes(from))return unchanged(false);
      if(memory.tunes.carried.includes(direction(from,to)))return unchanged(true);
      if(!memory.tunes.carried.some(path=>path.endsWith('>'+to)) && !(stamp=stampOf(action.stamp,'village-tune-'+to)))return unchanged(false);
      memory.tunes.carried.push(direction(from,to));break;
    }
    default:return unchanged(false);
  }
  if(same(current,memory))return unchanged(true);
  memory.version++;
  return {ok:true,changed:true,memory,stamp};
}
