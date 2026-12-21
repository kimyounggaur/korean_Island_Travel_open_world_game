import type { Stamp } from './stamps';

interface Revision { generation: number; version: number }
export const recordCounter = (v: unknown): number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;

/** A stale patch can be replayed against a newer revision, never across deletion. */
export function canMergeRecord(current: Revision, expected: Revision): boolean {
  return current.generation === expected.generation && current.version >= expected.version &&
    current.version < Number.MAX_SAFE_INTEGER;
}

export const VILLAGE_MEMORY_KEY = 'village:memory:v1';
export const noteIds = [1, 2, 4, 6, 7, 8, 9] as const;
export type NoteId = typeof noteIds[number];
export const noteTargets = {
  1: 'soijak-lookout', 2: 'lookout', 4: 'largeBeach', 6: 'soijak-lookout',
  7: 'music', 8: 'seungbong-beach', 9: 'buoy-keunpulan',
} as const satisfies Record<NoteId, string>;
export type HintId = typeof noteTargets[NoteId];
export type HintState = 'open' | 'visited';
export const villageStampId = (hint: HintId): string => 'village-hint-' + hint;
export interface VillageMemory extends Revision {
  schema: 1;
  read: NoteId[];
  hints: Partial<Record<HintId, HintState>>;
  heard: string[];
  lastNeapDay: number | null;
}
export type VillageAction =
  | { type: 'readNote'; id: NoteId }
  | { type: 'visitHint'; id: HintId; stamp: Omit<Stamp, 'id'> }
  | { type: 'hearLine'; id: string }
  | { type: 'markNeapDay'; day: number };

export interface VillageChange {
  ok: boolean;
  changed: boolean;
  memory: VillageMemory;
  stamp?: Stamp;
}
export interface StoredVillage extends VillageChange { writable: boolean }
export interface VillageWriteResult extends VillageChange { persisted: boolean }
export function emptyVillage(generation = 0): VillageMemory {
  return { schema: 1, version: 0, generation, read: [], hints: {}, heard: [], lastNeapDay: null };
}
export function cloneVillage(memory: VillageMemory): VillageMemory {
  return { ...memory, read: [...memory.read], heard: [...memory.heard], hints: { ...memory.hints } };
}
const validLine = (id: unknown): id is string =>
  typeof id === 'string' && /^(yeonok|doyun|haneul|chorong)-(ebb|low|flood|high|extra)$/.test(id);
const validDay = (v: unknown): v is number => typeof v === 'number' && recordCounter(v) === v;

/** The existing Ijak tombstone is authoritative even for databases upgraded after a clear. */
export function decodeVillage(raw: unknown, generation: number): { memory: VillageMemory; writable: boolean } {
  const memory = emptyVillage(generation);
  if (!raw || typeof raw !== 'object') return { memory, writable: true };
  const r = raw as Partial<VillageMemory>;
  if (typeof r.schema === 'number' && r.schema > 1) return { memory, writable: false };
  if (r.schema !== 1 || recordCounter(r.generation) !== generation) {
    return { memory, writable: recordCounter(r.generation) <= generation };
  }
  memory.version = recordCounter(r.version);
  for (const id of noteIds) {
    if (!Array.isArray(r.read) || !r.read.includes(id)) continue;
    memory.read.push(id);
    const target = noteTargets[id];
    memory.hints[target] = r.hints?.[target] === 'visited' ? 'visited' : 'open';
  }
  if (Array.isArray(r.heard)) memory.heard = [...new Set(r.heard.filter(validLine))];
  if (validDay(r.lastNeapDay)) memory.lastNeapDay = r.lastNeapDay;
  return { memory, writable: memory.version < Number.MAX_SAFE_INTEGER };
}

export function mergeVillage(current: VillageMemory, expected: VillageMemory, action: VillageAction): VillageChange {
  const unchanged = (ok: boolean): VillageChange => ({ ok, changed: false, memory: cloneVillage(current) });
  if (!canMergeRecord(current, expected)) return unchanged(false);
  const memory = cloneVillage(current);
  let stamp: Stamp | undefined;
  switch (action.type) {
    case 'readNote': {
      if (!noteIds.includes(action.id)) return unchanged(false);
      if (memory.read.includes(action.id)) return unchanged(true);
      memory.read.push(action.id);
      memory.read.sort((a, b) => a - b);
      memory.hints[noteTargets[action.id]] ??= 'open';
      break;
    }
    case 'visitHint': {
      if (memory.hints[action.id] === 'visited') return unchanged(true);
      if (memory.hints[action.id] !== 'open' || !action.stamp) return unchanged(false);
      const { title, clock, level } = action.stamp;
      if (typeof title !== 'string' || !title.trim() || typeof clock !== 'string' ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock) || !Number.isFinite(level)) return unchanged(false);
      memory.hints[action.id] = 'visited';
      stamp = { id: villageStampId(action.id), title, clock, level };
      break;
    }
    case 'hearLine':
      if (!validLine(action.id)) return unchanged(false);
      if (memory.heard.includes(action.id)) return unchanged(true);
      memory.heard.push(action.id);
      break;
    case 'markNeapDay':
      if (!validDay(action.day)) return unchanged(false);
      if (memory.lastNeapDay === action.day) return unchanged(true);
      if (memory.lastNeapDay !== expected.lastNeapDay) return unchanged(false);
      memory.lastNeapDay = action.day;
      break;
    default: return unchanged(false);
  }
  memory.version++;
  return { ok: true, changed: true, memory, stamp };
}
