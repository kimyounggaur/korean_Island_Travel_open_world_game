import { noteIds, noteTargets, type HintId, type NoteId, type VillageMemory } from '../journal/record-box';
import { IJAK_CORE_T as I, VILLAGE_T as T } from '../ui/texts';

export type BoardId = 'daeijak' | 'soijak' | 'seungbong';
export const boardIds: readonly BoardId[] = ['daeijak','soijak','seungbong'];
export interface VillageContext {
  memory: VillageMemory;
  tides: boolean;
  /** Only destinations available on this terrain may be selected. */
  available?: ReadonlySet<HintId>;
}
const sources: Record<NoteId, BoardId> = {
  1:'daeijak', 2:'daeijak', 4:'daeijak', 6:'soijak', 7:'soijak', 8:'seungbong', 9:'seungbong',
};
export const hintCards: Record<HintId, BoardId> = {
  'soijak-lookout':'soijak', lookout:'daeijak', largeBeach:'daeijak', music:'daeijak',
  'seungbong-beach':'seungbong', 'buoy-keunpulan':'daeijak',
};

export const hintName = (id: HintId) => T.names[id];
export const noteText = (id: NoteId) => T.notes[id];
export const noteAuthor = (id: NoteId) =>
  id === 1 ? I.yeonok : id === 2 ? I.haneul : id === 4 ? I.chorong : T.traveler;
export const isZone = (id: HintId): id is 'lookout' | 'largeBeach' | 'music' =>
  id === 'lookout' || id === 'largeBeach' || id === 'music';

export const noteEnabled = (id: NoteId, context: VillageContext) =>
  (id !== 4 || context.tides) && (context.available?.has(noteTargets[id]) ?? true);

export function boardNotes(id: BoardId, ctx: VillageContext): NoteId[] {
  return noteIds.filter(n => sources[n] === id && noteEnabled(n, ctx)).slice(0,4);
}
export function noteState(id: NoteId, memory: VillageMemory): 'unread' | 'read' | 'visited' {
  if (!memory.read.includes(id)) return 'unread';
  return memory.hints[noteTargets[id]] === 'visited' ? 'visited' : 'read';
}
/** Both 1 and 6 can reach a single chart marker and a single stamp. */
export function revealed(ctx: VillageContext): Map<HintId, NoteId[]> {
  const groups = new Map<HintId, NoteId[]>();
  for (const id of noteIds) {
    if (!ctx.memory.read.includes(id) || !noteEnabled(id, ctx)) continue;
    const target = noteTargets[id];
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
