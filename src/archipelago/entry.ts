import { DJ_ARCH_T } from '../ui/texts';
import type { Pose } from '../world/pier-plan';
import { ARRIVAL_POSES } from '../play/region-travel';

export type ArchipelagoEntryKind = 'travel'|'rollback'|'free'|'meokIntro'|'mungapOnly'|'soyaTrial'|'deokTrial'|'other';
export interface EntryOptions { terrain:string; search:string; enabled:boolean; mungapOnly:boolean; soyaTrial:boolean; deokTrial:boolean; handoff?:{rollback?:boolean}|null }
export interface ArchipelagoEntry { kind:ArchipelagoEntryKind; integrated:boolean; boatWorkshop:boolean; canObserveMeok:boolean; canReadCabin:boolean; activePierIds:readonly string[] }
export const MEOK_START:Pose={x:450,z:595,h:Math.atan2(-70,495)};
export function resolveArchipelagoEntry(o:EntryOptions):ArchipelagoEntry {
  const p=new URLSearchParams(o.search);
  const dj=o.terrain==='deokjeok';
  const one=(k:string,v:string)=>p.getAll(k).length===1&&p.get(k)===v;
  // Explicit new modes win over the default DEV trial, but never over valid travel or legacy explicit trials.
  const intro=one('entry','meok');
  const explicitTrial=one('deokjeok','1');
  let kind:ArchipelagoEntryKind='other';
  if(dj) {
    if(o.handoff)kind=o.handoff.rollback?'rollback':'travel';
    else if(o.mungapOnly)kind='mungapOnly';
    else if(o.soyaTrial)kind='soyaTrial';
    else if(o.deokTrial&&(!o.enabled||explicitTrial||(!intro&&!one('deokjeok','0'))))kind='deokTrial';
    else kind=o.enabled&&intro?'meokIntro':'free';
  }
  const integrated=dj&&o.enabled&&['travel','rollback','free','meokIntro'].includes(kind);
  return {kind,integrated,boatWorkshop:dj&&(kind==='mungapOnly'||integrated),canObserveMeok:integrated,canReadCabin:integrated,activePierIds:[]};
}
export function archipelagoStart(entry:ArchipelagoEntry, fallback:Pose, safe:(p:Pose)=>boolean, handoff?:Pose|null):{pose:Pose;introDenied:boolean}{
  if(handoff)return {pose:{...handoff},introDenied:false};
  if(!entry.integrated)return {pose:{...fallback},introDenied:false};
  if(entry.kind==='meokIntro'&&safe(MEOK_START))return {pose:{...MEOK_START},introDenied:false};
  const s=ARRIVAL_POSES.deokjeok;
  return {pose:safe(s)?{...s}:{...fallback},introDenied:entry.kind==='meokIntro'};
}


/** Read-only in-game chart guidance; these are not piers, teleports, or photo stamps. */
export function archipelagoGuideSpots(meok:boolean,shore:boolean){
  return [
    {id:'dj-s',name:DJ_ARCH_T.entry01,x:-1750,z:-375,guide:DJ_ARCH_T.entry02},
    ...(meok?[
      {id:'dj-a',name:DJ_ARCH_T.entry03,x:450,z:595,guide:DJ_ARCH_T.entry04},
      {id:'dj-b',name:DJ_ARCH_T.entry05,x:380,z:1090,guide:DJ_ARCH_T.entry06},
    ]:[]),
    {id:'dj-w',name:DJ_ARCH_T.entry07,x:-499,z:1018,guide:DJ_ARCH_T.entry08},
    ...(shore?[{id:'dj-y',name:DJ_ARCH_T.entry09,x:460,z:180,guide:DJ_ARCH_T.entry10}]:[]),
  ];
}
