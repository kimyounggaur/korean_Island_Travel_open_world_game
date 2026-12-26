import {activeSoundCard,playableRecipe,type SeungbongAction,type SeungbongMemory} from './memory';
export type VisitAction = Extract<SeungbongAction,{type:'phase'}> & {phase:'away'|'ready'};
export interface PendingVisit {action:VisitAction;generation:number}
export interface PendingReply {id:string;soundRevision:number;generation:number;beat:13|14|15}
export type PendingStatus = 'waiting'|'applied'|'obsolete';

/** A verified world event belongs to one immutable sound revision and generation. */
export function visitStatus(p:PendingVisit,m:SeungbongMemory):PendingStatus{
  const c=activeSoundCard(m);
  if(m.generation!==p.generation||!c||c.id!==p.action.id||c.soundRevision!==p.action.soundRevision||!playableRecipe(c.recipe))return 'obsolete';
  if(p.action.phase==='away')return c.phase==='waiting'?'waiting':'applied';
  if(c.phase==='waiting')return 'obsolete';
  return c.phase==='away'?'waiting':'applied';
}
export function replyStatus(p:PendingReply,m:SeungbongMemory):PendingStatus{
  const c=activeSoundCard(m);
  if(m.generation!==p.generation||!c||c.id!==p.id||c.soundRevision!==p.soundRevision||!playableRecipe(c.recipe))return 'obsolete';
  if(c.phase==='answered')return c.bellBeat===p.beat?'applied':'obsolete';
  return c.phase==='ready'?'waiting':'obsolete';
}
export function stageSeconds(previous:number,dt:number,valid:boolean):number{
  return valid&&Number.isFinite(dt)&&dt>0&&dt<=.25?Math.min(1,Math.max(0,previous)+dt):0;
}
