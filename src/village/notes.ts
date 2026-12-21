import { VILLAGE_COPY } from "../ui/texts";
import { noteIds, noteTarget, type HintId, type NoteId, type RouteProfile, type VillageMemory } from '../journal/record-box';
import { IJAK_CORE_T as I, VILLAGE_T as T } from '../ui/texts';

export type BoardId = 'daeijak' | 'soijak' | 'seungbong';
export const boardIds: readonly BoardId[] = ['daeijak','soijak','seungbong'];
export interface VillageContext {
  memory: VillageMemory;
  tides: boolean;
  asks?: boolean;
  doyun?: boolean;
  yeonok?: boolean;
  chain?: boolean;
  route?: RouteProfile;
  /** Only destinations available on this terrain may be selected. */
  available?: ReadonlySet<HintId>;
}
const sources: Record<NoteId, BoardId> = {
  1:'daeijak', 2:'daeijak', 3:'daeijak',4:'daeijak', 5:'daeijak',6:'soijak', 7:'soijak', 8:'seungbong', 9:'seungbong',10:'seungbong',11:'daeijak',12:'daeijak',
};
export const hintCards: Record<HintId, BoardId> = {
  'soijak-lookout':'soijak', lookout:'daeijak', largeBeach:'daeijak', music:'daeijak',
  'seungbong-beach':'seungbong', 'buoy-keunpulan':'daeijak',
};

export const hintName = (id: HintId) => T.names[id];
const extraTexts:Partial<Record<NoteId,string>> = {
  3:VILLAGE_COPY.notes.text01,
  5:VILLAGE_COPY.notes.text02,
  7:VILLAGE_COPY.notes.text03,
  10:VILLAGE_COPY.notes.text04,
  11:VILLAGE_COPY.notes.text05,
  12:VILLAGE_COPY.notes.text06,
};
export function noteText(id:NoteId,route:RouteProfile='lookout'):string {
  if(route==='buoy'){
    if(id===1)return VILLAGE_COPY.notes.text07;
    if(id===6)return VILLAGE_COPY.notes.text08;
  }else{
    if(id===6)return VILLAGE_COPY.notes.text09;
    if(id===11)return VILLAGE_COPY.notes.text10;
  }
  return extraTexts[id] ?? (T.notes as Partial<Record<NoteId,string>>)[id] ?? '';
}
export const noteAuthor = (id: NoteId) =>
  id === 1 || id===5 ? I.yeonok : [2,11,12].includes(id) ? I.haneul :
    id===3? I.doyun : id===4?I.chorong : id===6||id===7?VILLAGE_COPY.notes.text11:T.traveler;
export const isZone = (id: HintId): id is 'lookout' | 'largeBeach' | 'music' =>
  id === 'lookout' || id === 'largeBeach' || id === 'music';

export function noteEnabled(id:NoteId,context:VillageContext):boolean {
  const m=context.memory;
  if(id===4&&!context.tides)return false;
  if((id===3||id===10)&&(!context.asks||context.doyun===false))return false;
  if(id===5&&(!context.asks||context.yeonok===false||m.asks.yeonok?.state!=='changed'))return false;
  if((id===11||id===12)&&!context.chain)return false;
  if(id===12&&m.chain.state!=='returned')return false;
  const target=noteTarget(id,context.route);
  return !target||(context.available?.has(target)??true);
}

export function boardNotes(id: BoardId, ctx: VillageContext): NoteId[] {
  return noteIds.filter(n => sources[n] === id && noteEnabled(n, ctx));
}
export function noteState(id: NoteId, memory: VillageMemory, route:RouteProfile='lookout'): 'unread' | 'read' | 'visited' {
  const target=noteTarget(id,route);
  if (!memory.read.includes(id) || target&&memory.bindings[id]!==target) return 'unread';
  return target&&memory.hints[target] === 'visited' ? 'visited' : 'read';
}
/** Duplicate target notes share a marker and stamp. Route-changed text needs a fresh read. */
export function revealed(ctx: VillageContext): Map<HintId, NoteId[]> {
  const groups = new Map<HintId, NoteId[]>();
  for (const id of noteIds) {
    if (!noteEnabled(id,ctx)||noteState(id,ctx.memory,ctx.route)==='unread') continue;
    const target = noteTarget(id,ctx.route);
    if(!target)continue;
    const ids = groups.get(target) ?? [];
    ids.push(id);
    groups.set(target, ids);
  }
  return groups;
}
export function visitedHints(ctx?: VillageContext): HintId[] {
  return ctx ? [...revealed(ctx).keys()].filter(id => ctx.memory.hints[id] === 'visited') : [];
}

/** A match is meaningful only on its own island and with a unique sight name. */
export function visitedSightIndices(visited: readonly HintId[], names: readonly string[]): Set<number> {
  const matched = new Set<number>();
  const normal = (s: string) => s.normalize('NFKC').replace(/\s+/g,'');
  const titles = names.map(normal);
  for (const id of visited) {
    if (id === 'buoy-keunpulan') continue;
    const key = normal(T.keywords[id]);
    if (!key) continue;
    const indices = titles.flatMap((name, i) => name.includes(key) ? [i] : []);
    if (indices.length === 1) matched.add(indices[0]);
  }
  return matched;
}
