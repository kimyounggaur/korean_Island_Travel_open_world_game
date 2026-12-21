/** Read-only resolution with source identity and source owner checks. */
import type { DeokjeokMemory } from '../deokjeok/memory';
import type { FlagRecord } from '../deokjeok/flag';
import type { MungapMemory,MungapPot } from '../mungap/memory';
import type { MungapGift } from '../mungap/gifts';
import { resolveDisplay as resolveSoyaRef,visibleWaterlineWidth,type SoyaPage,type SoyaSample } from '../soya/book';
import { equal,validSourceRef,type ArchipelagoMemory,type ArchipelagoRead,type Motifs,type TargetRef,type SourceRef,type Ink,type BoatShore,type Island,type InkRef,type BoatShoreRef,type PotRef,type FlagRef,type ReplyRef,type TravelPattern } from './memory';
export type {TravelPattern} from './memory';

export const flagRef=(memory:DeokjeokMemory,flag:FlagRecord):FlagRef=>({kind:'flag',generation:memory.generation,id:flag.id,revision:flag.revision});
export const inkRef=(memory:ArchipelagoMemory,ink:Ink):InkRef=>({kind:'ink',generation:memory.generation,epoch:memory.epoch,id:ink.id,revision:ink.revision});
export const shoreRef=(memory:ArchipelagoMemory,shore:BoatShore):BoatShoreRef=>({kind:'boat-shore',generation:memory.generation,epoch:memory.epoch,id:shore.id,revision:shore.revision});
export const potRef=(memory:MungapMemory,pot:MungapPot):PotRef=>({kind:'pot',generation:memory.generation,epoch:memory.epoch,id:pot.id,revision:pot.revision});
export const replyRef=(memory:MungapMemory,gift:MungapGift):ReplyRef=>({kind:'reply',generation:memory.generation,epoch:memory.epoch,id:gift.giftId,revision:gift.revision});

export type ResolvedSource =
  | {kind:'flag';flag:FlagRecord}
  | {kind:'ink';ink:Ink}
  | {kind:'boat-shore';shore:BoatShore}
  | {kind:'soya-page';page:SoyaPage;sample:SoyaSample}
  | {kind:'pot';pot:MungapPot}
  | {kind:'reply';gift:MungapGift};
export function resolveSource(read:ArchipelagoRead,ref:SourceRef):ResolvedSource|null{
  if(!validSourceRef(ref)||ref.generation!==read.memory.generation)return null;
  const o=read.owners,m=read.memory;
  switch(ref.kind){
    case 'flag': {
      if(!read.ownerWritable.deokjeok||o.deokjeok.generation!==ref.generation)return null;
      const flag=o.deokjeok.flags.find(f=>f.id===ref.id&&f.revision===ref.revision);return flag?{kind:'flag',flag}:null;
    }
    case 'ink': {
      const ink=ref.epoch===m.epoch?m.inks.find(x=>x.id===ref.id&&x.revision===ref.revision):undefined;return ink?{kind:'ink',ink}:null;
    }
    case 'boat-shore':{
      const shore=ref.epoch===m.epoch?m.shores.find(x=>x.id===ref.id&&x.revision===ref.revision):undefined;return shore?{kind:'boat-shore',shore}:null;
    }
    case 'soya-page':{
      if(!read.ownerWritable.soya)return null;
      const found=resolveSoyaRef(o.soya,ref);return found&&found.sample.evidence!=='trace'?{kind:'soya-page',...found}:null;
    }
    case 'pot': {
      if(!read.ownerWritable.mungap||o.mungap.generation!==ref.generation||o.mungap.epoch!==ref.epoch)return null;
      const pot=o.mungap.pots.find(p=>p.id===ref.id&&p.revision===ref.revision);return pot?{kind:'pot',pot}:null;
    }
    case 'reply': {
      if(!read.ownerWritable.mungap||o.mungap.generation!==ref.generation||o.mungap.epoch!==ref.epoch)return null;
      const gift=o.mungap.gifts.find(g=>g.giftId===ref.id&&g.revision===ref.revision&&g.state==='seen');return gift?{kind:'reply',gift}:null;
    }
  }
}
export function sourceIsland(ref:SourceRef):Island {
  switch(ref.kind){case 'flag':return 'deokjeok';case 'ink':return 'meok';case 'soya-page':case 'boat-shore':return 'soya';default:return 'mungap';}
}
function sourceOwner(ref:SourceRef):keyof ArchipelagoRead['ownerWritable']|'archipelago'{
  return ref.kind==='flag'?'deokjeok':ref.kind==='soya-page'?'soya':ref.kind==='pot'||ref.kind==='reply'?'mungap':'archipelago';
}
function uncertain(read:ArchipelagoRead,ref:SourceRef){const owner=sourceOwner(ref);return owner!=='archipelago'&&!read.ownerWritable[owner]}
function availableWaterline(line:(number|null)[]):boolean {
  return visibleWaterlineWidth(line)>=.2;
}
export function resolveMotifs(read:ArchipelagoRead,motifs:Motifs):TravelPattern{
  const ink=motifs.ink&&resolveSource(read,motifs.ink),wave=motifs.shore&&resolveSource(read,motifs.shore),flower=motifs.flower&&resolveSource(read,motifs.flower);
  const result:TravelPattern={};
  if(ink&&ink.kind==='ink')result.ink=[...ink.ink.ridge];
  const line=wave&&wave.kind==='boat-shore'?wave.shore.waterlineY:wave&&wave.kind==='soya-page'&&wave.sample.evidence!=='trace'?wave.sample.waterlineY:null;
  if(line&&availableWaterline(line))result.waves=[...line];
  if(flower&&flower.kind==='pot'&&read.owners.mungap.plants.some(p=>p.id===flower.pot.plantId&&p.species==='rugosa'))result.flower='rugosa';
  if(flower&&flower.kind==='reply'&&'species' in flower.gift.snapshot&&flower.gift.snapshot.species==='rugosa')result.flower='rugosa';
  return result;
}
export const patternForMotifs=resolveMotifs;
export function motifsForTarget(read:ArchipelagoRead,target:TargetRef):Motifs {
  if(!resolveSource(read,target))return {};
  const layer=read.memory.layers.find(l=>equal(l.target,target));
  if(!layer)return {};
  // Retain temporarily unavailable references for editing (unless removed intentionally).
  const {ink,shore,flower}=layer;
  return structuredClone({...(ink?{ink}:{}),...(shore?{shore}:{}),...(flower?{flower}:{})});
}
export function patternForTarget(read:ArchipelagoRead,target:TargetRef):TravelPattern{
  return resolveMotifs(read,motifsForTarget(read,target));
}
export function patternForGift(read:ArchipelagoRead,giftId:string):TravelPattern|null{
  if(!read.ownerWritable.mungap)return null;
  const m=read.owners.mungap,g=m.gifts.find(x=>x.giftId===giftId);
  const p=g&&read.memory.sentPatterns.find(x=>x.giftId===giftId&&x.giftRevision===g.revision&&x.mungapEpoch===m.epoch);
  return p?structuredClone({...(p.ink?{ink:p.ink}:{}),...(p.waves?{waves:p.waves}:{}),...(p.flower?{flower:p.flower}:{})}):null;
}
/** Returns whether the normalized projection has changed. Never erase opaque
 * owners; references cannot resolve while those owners are unsupported. */
export function reconcileReferences(read:ArchipelagoRead):boolean{
  const m=read.memory,before=structuredClone(m);
  const keep=(ref:SourceRef)=>!!resolveSource(read,ref)||uncertain(read,ref);
  m.layers=m.layers.filter(l=>keep(l.target)).flatMap(l=>{
    const changed={...l};
    for(const k of ['ink','shore','flower'] as const){
      const ref=changed[k];if(ref&&!keep(ref))delete changed[k];
    }
    if(!(changed.ink||changed.shore||changed.flower))return [];
    if(!equal(changed,l))changed.revision++;
    return [changed];
  });
  for(const d of Object.values(m.drawers))if(d.selection&&!keep(d.selection)){d.selection=null;d.manualEmpty=true;}
  if(m.exhibit&&!keep(m.exhibit))m.exhibit=null;
  if(read.ownerWritable.mungap)m.sentPatterns=m.sentPatterns.filter(p=>p.mungapEpoch===read.owners.mungap.epoch&&read.owners.mungap.gifts.some(g=>g.giftId===p.giftId&&g.revision===p.giftRevision));
  return !equal(before,m);
}
