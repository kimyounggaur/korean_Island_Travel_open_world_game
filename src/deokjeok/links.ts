import { DEOKJEOK_COPY } from "../ui/deokjeok-wardrobe-copy";
import { decodeIjak, IJAK_BUOY, isTag } from '../ijak/memory';
import { validateGreeting, type Greeting } from '../ijak/greeting';
import { availablePhotos } from '../ijak/exhibit';
import type { Journal } from '../journal/journal';
import type { PhotoRecord, Saved } from '../journal/store';
import type { CabinReference } from './wardrobe';

export type LinkedRef = Extract<CabinReference,{generation:number}>;
export interface LinkResult {
  status:'ready'|'missing'|'changed'|'unsupported';
  label:string;
  photo?:PhotoRecord;
  greeting?:Greeting;
  /** Display-only values from a source module, never stored in Deokjeok memory. */
  artwork?:Blob;
  sound?:{duration:number; play:()=>void; stop:()=>void};
}
export interface LinkChoice {ref:CabinReference;label:string;notice?:string}
export interface OptionalLinkSource {
  list(generation:number):readonly LinkChoice[];
  resolve(ref:LinkedRef,generation:number):LinkResult;
}
export interface OptionalLinkSources {soijak?:OptionalLinkSource;seungbong?:OptionalLinkSource}
export const SLOT_NOTICE=DEOKJEOK_COPY.links_01;
const missing=(label:string=DEOKJEOK_COPY.links_02):LinkResult=>({status:'missing',label});
const changed=(label=DEOKJEOK_COPY.links_03):LinkResult=>({status:'changed',label});
const unavailable:LinkResult={status:'unsupported',label:DEOKJEOK_COPY.links_04};
const photoLabel=(p:PhotoRecord)=>p.slot==='free'?DEOKJEOK_COPY.links_05+p.clock:DEOKJEOK_COPY.links_06+(p.slot==='low'?DEOKJEOK_COPY.links_07:DEOKJEOK_COPY.links_08)+' · '+p.clock;
const validSourcePhoto=(p:PhotoRecord)=>/^p[0-9]+$/.test(p.id)&&p.blob instanceof Blob&&p.blob.size>0;
function eligiblePhotos(saved: Pick<Saved,'photos'>):PhotoRecord[]{
  return saved.photos.filter(validSourcePhoto).sort((a,b)=>b.seq-a.seq);
}
/** Actual baseline supports Ijak. Optional Soijak/Seungbong adapters only expose their
 * validated, active owner-module records. No guessing unimplemented metadata schemas. */
export function availableCabinLinks(saved:Pick<Saved,'photos'|'ijak'>,generation:number,sources:OptionalLinkSources={}):LinkChoice[]{
  const decoded=decodeIjak(saved.ijak);
  const {memory,writable}=decoded;
  if(memory.generation!==generation||!writable)return [];
  const out:LinkChoice[]=[];
  for(const slot of ['high','low'] as const){
    const ref={kind:'slot',vp:IJAK_BUOY,slot,generation,angle:0} as const;
    const resolved=resolveCabinLink(ref,saved,generation,sources);
    if(resolved.status==='ready')out.push({ref,label:resolved.label,notice:SLOT_NOTICE});
  }
  for(const p of eligiblePhotos(saved)){
    if(p.slot!=='free'||!isTag(p.displayTag))continue;
    out.push({ref:{kind:'pinned',id:p.id,tag:p.displayTag,generation,angle:0},label:photoLabel(p)});
  }
  if(saved.ijak&&(memory.display.left.kind==='sketch'||memory.display.right.kind==='sketch')){
    const tides=new Set([memory.display.left,memory.display.right].flatMap(v=>v.kind==='sketch'?[v.tide]:[]));
    for(const tide of tides)out.push({ref:{kind:'builtin',item:tide==='high'?'ijakSketchHigh':'ijakSketchLow',angle:0},label:DEOKJEOK_COPY.links_09+(tide==='high'?DEOKJEOK_COPY.links_10:DEOKJEOK_COPY.links_11)+DEOKJEOK_COPY.links_12});
  }
  const greeting=validateGreeting(memory.greeting);
  if(greeting)out.push({ref:{kind:'ijakGreeting',revision:greeting.revision,generation,angle:0},label:DEOKJEOK_COPY.links_13});
  for(const source of [sources.soijak,sources.seungbong]){
    if(!source)continue;
    for(const choice of source.list(generation)){
      if(!('generation' in choice.ref)||choice.ref.generation!==generation)continue;
      if(resolveCabinLink(choice.ref,saved,generation,sources).status==='ready')out.push(choice);
    }
  }
  return out;
}
/** Always read the latest owner state; no durable duplicate or playback occurs here. */
export function resolveCabinLink(ref:CabinReference,saved:Pick<Saved,'photos'|'ijak'>,generation:number,sources:OptionalLinkSources={}):LinkResult{
  if(!('generation' in ref))return unavailable;
  const {memory,writable}=decodeIjak(saved.ijak);
  if(ref.generation!==generation||memory.generation!==generation)return missing(DEOKJEOK_COPY.links_14);
  if(!writable)return unavailable;
  switch(ref.kind){
    case 'slot':{
      const p=eligiblePhotos(saved).find(p=>p.vp===IJAK_BUOY&&p.slot===ref.slot);
      return p?{status:'ready',label:photoLabel(p),photo:p}:missing(DEOKJEOK_COPY.links_15);
    }
    case 'pinned':{
      const all=eligiblePhotos(saved);
      const p=all.find(p=>p.id===ref.id&&p.displayTag===ref.tag);
      return p?{status:'ready',label:photoLabel(p),photo:p}:missing(DEOKJEOK_COPY.links_16);
    }
    case 'ijakGreeting':{
      const greeting=validateGreeting(memory.greeting);
      return greeting?(greeting.revision===ref.revision?{status:'ready',label:DEOKJEOK_COPY.links_17,greeting}:changed()):missing(DEOKJEOK_COPY.links_18);
    }
    case 'soijak': return sources.soijak?.resolve(ref,generation)??unavailable;
    case 'stitch': case 'sound':return sources.seungbong?.resolve(ref,generation)??unavailable;
  }
}
export function invalidCabinLinks(cabin:Record<string,CabinReference|null>,saved:Pick<Saved,'photos'|'ijak'>,generation:number,sources:OptionalLinkSources={}):string[]{
  return Object.entries(cabin).flatMap(([slot,ref])=>ref&&'generation' in ref&&resolveCabinLink(ref,saved,generation,sources).status!=='ready'?[slot]:[]);
}

export function journalCabinSource(journal:Journal): Pick<Saved,'photos'|'ijak'> {
  return {photos:availablePhotos(journal),ijak:journal.ijakMemory};
}
