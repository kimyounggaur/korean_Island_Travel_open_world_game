/** Experience is a bounded set of firsts, never a voyage log or an action counter.
 * A commit merges a delta against the latest revision in its deletion generation. */
import { SEAMANSHIP_TEXT as T } from '../ui/texts';

export const SEAMANSHIP_MEMORY_KEY = 'seamanship:memory:v1';
export const SKILLS = ['dock', 'tide', 'nav', 'rope', 'depth'] as const;
export type Skill = typeof SKILLS[number];
const LEVELS = ['learning', 'familiar', 'fluent'] as const;
export type SkillLevel = typeof LEVELS[number];
export type DeedId = keyof typeof T.deeds;
export const DEEDS = Object.keys(T.deeds) as DeedId[];
const PIERS = ['ijak-pier', 'soijak-pier', 'seungbong-pier'] as const;
type Pier = typeof PIERS[number];
const CYCLES = ['spring', 'neap'] as const;
const CROSSINGS = ['plain','solo','resident','guide','position','residentPosition','guidePosition'] as const;
type Crossing = typeof CROSSINGS[number];
type Speaker = 'doyun' | 'yeonok';
type Guide<P extends string = string> = { speaker?: P };
type Notes<P extends string, S extends string> =
  Partial<Record<Crossing, { target: P } & Guide<S>>> & { near?: boolean; bar?: Guide<S>; buoy?: Guide<S> };
interface Facts<P extends string> {
  landed: P[];
  tied: P[];
  linked: P[];
  cycles: (typeof CYCLES[number])[];
}
export interface SeamanshipMemory {
  schema: 1;
  generation: number;
  version: number;
  reconciled: boolean;
  deeds: DeedId[];
  facts: Facts<Pier>;
  notes: Notes<Pier, Speaker>;
  best: Partial<Record<Skill, SkillLevel>>;
  delivered: string[];
}
export interface SeamanshipDelta {
  generation: number;
  deeds?: DeedId[];
  facts?: Partial<Facts<string>>;
  notes?: Notes<string, string>;
  delivered?: string[];
}
export interface SeamanshipOptions {
  rest: boolean;
  lesson: boolean;
  nav: boolean;
  rope: boolean;
  depth?: boolean;
  underseaLook?: boolean;
  underseaPair?: boolean;
}
export const BASE_SEAMANSHIP: SeamanshipOptions = { rest:false, lesson:false, nav:false, rope:false };
export interface SeamanshipChange {
  ok: boolean;
  changed: boolean;
  memory: SeamanshipMemory;
  added: DeedId[];
  promoted: Skill[];
}
export interface StoredSeamanship extends SeamanshipChange { writable: boolean }
export interface SeamanshipResult extends SeamanshipChange { temporary: boolean }
export interface SeamanshipEvidence {
  road: boolean;
  pair: boolean;
}

export function emptySeamanship(generation=0, reconciled=false): SeamanshipMemory {
  return {schema:1, generation, version:0, reconciled, deeds:[],
    facts:{landed:[], tied:[], linked:[], cycles:[]}, notes:{}, best:{}, delivered:[]};
}

export const availableDeeds = (skill: Skill, options: SeamanshipOptions): DeedId[] =>
  DEEDS.filter(id => id.startsWith(skill + '.') && (skill !== 'nav' || options.nav) &&
    (skill !== 'rope' || options.rope) && (id !== 'rope.lesson' || options.lesson) &&
    (id !== 'tide.rest' || options.rest) &&
    (skill !== 'depth' || (id==='depth.look' ? options.underseaLook : id==='depth.pair' ? options.underseaPair : options.depth)));

/** Changes in availability alone never change a stored rank. */
export function skillLevel(count: number, available: number): SkillLevel | undefined {
  if (count < 1 || available < 3) return;
  if (count >= Math.max(3, available - 1)) return 'fluent';
  return count >= Math.ceil(available / 2) ? 'familiar' : 'learning';
}

export function skillLevelLabel(level?: SkillLevel): string {
  return level ? T.levels[level] : '';
}

/** One deed may retain several honest first examples (e.g. with and without help). */
export function deedLines(memory: SeamanshipMemory, id: DeedId): string[] {
  if (!memory.deeds.includes(id)) return [];
  const notes = memory.notes;
  if (id === 'nav.cross') {
    const lines: string[] = [];
    for (const key of CROSSINGS) {
      const note = notes[key];
      if (note) lines.push(T.cross[key](T.islands[note.target], T.person[note.speaker ?? 'neighbor']));
    }
    if (lines.length) return lines;
  }
  if (id === 'nav.guess' && notes.near) return [T.deeds[id] + ' ' + T.near];
  const via = id === 'tide.bar' ? notes.bar : id === 'nav.buoy' ? notes.buoy : undefined;
  return [via ? T.explained(T.person[via.speaker ?? 'neighbor'], T.deeds[id]) : T.deeds[id]];
}

function inList<T extends string>(v: unknown, list: readonly T[]): v is T {
  return typeof v === 'string' && (list as readonly string[]).includes(v);
}
const object = (v: unknown): v is Record<string,unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const validCounter = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const unique = <T extends string>(values: T[]) => Array.from(new Set(values)).sort();
const knownKeys = (r: Record<string,unknown>, allowed: readonly string[]) =>
  Object.keys(r).every(k => allowed.includes(k));
const deliveredKeys = new Set([
  ...DEEDS.map(id => 'entry:' + id),
  ...SKILLS.flatMap(skill => LEVELS.flatMap(level =>
    ['level:' + skill + ':' + level, 'resident:' + skill + ':' + level])),
]);

/** The first note of each kind wins, including a non-attributed note. No free text
 * is accepted as an ID. Invalid legacy fields force a read-only view. */
function addNotes(to: SeamanshipMemory, input: unknown): boolean {
  if (!object(input)) return false;
  let valid = true;
  for (const [key,value] of Object.entries(input)) {
    if (key === 'near') {
      if (typeof value !== 'boolean' || !to.deeds.includes('nav.guess')) valid = false;
      else if (value) to.notes.near = true;
      continue;
    }
    if (!object(value) || !knownKeys(value,['target','speaker'])) { valid = false; continue; }
    const speaker = value.speaker;
    if (speaker !== undefined && speaker !== 'doyun' && speaker !== 'yeonok') { valid=false; continue; }
    const guide: Guide<Speaker> = speaker ? {speaker} : {};
    if (key === 'bar' || key === 'buoy') {
      if (value.target !== undefined || !to.deeds.includes(key === 'bar' ? 'tide.bar' : 'nav.buoy')) valid = false;
      else to.notes[key] ??= guide;
    } else if (inList(key,CROSSINGS) && inList(value.target,PIERS) && to.deeds.includes('nav.cross')) {
      if (speaker && key !== 'resident' && key !== 'residentPosition') { valid = false; continue; }
      to.notes[key] ??= {target:value.target, ...guide};
    } else valid = false;
  }
  return valid;
}

export function decodeSeamanship(raw:unknown, generation:number): {memory:SeamanshipMemory; writable:boolean} {
  const memory = emptySeamanship(generation);
  if (raw == null) return {memory, writable:true};
  if (!object(raw) || raw.schema !== 1 || !validCounter(raw.generation) || raw.generation !== generation ||
      !validCounter(raw.version) || typeof raw.reconciled !== 'boolean') return {memory, writable:false};
  memory.version=raw.version;
  memory.reconciled=raw.reconciled;
  let writable = memory.version < Number.MAX_SAFE_INTEGER &&
    knownKeys(raw, ['key','schema','generation','version','reconciled','deeds','facts','notes','best','delivered']) &&
    (raw.key === undefined || raw.key === SEAMANSHIP_MEMORY_KEY);
  const clean = <T extends string>(items:unknown, allow:(x:unknown)=>x is T):T[] => {
    if (!Array.isArray(items)) { writable=false; return []; }
    const keep = items.filter(allow);
    if (items.length !== keep.length) writable=false;
    return unique(keep);
  };
  memory.deeds = clean(raw.deeds,(v):v is DeedId => inList(v,DEEDS));
  memory.delivered = clean(raw.delivered,(v):v is string => typeof v==='string' && deliveredKeys.has(v));
  if (!object(raw.facts) || !knownKeys(raw.facts, Object.keys(memory.facts))) writable = false;
  else {
    for (const key of ['landed','tied','linked'] as const)
      memory.facts[key] = clean(raw.facts[key],(v):v is Pier => inList(v,PIERS));
    memory.facts.cycles = clean(raw.facts.cycles,(v):v is 'spring'|'neap' => inList(v,CYCLES));
  }
  if (!object(raw.best)) writable=false;
  else for (const [key,value] of Object.entries(raw.best)) {
    if (inList(key,SKILLS) && inList(value,LEVELS) && memory.deeds.some(id=>id.startsWith(key + '.'))) memory.best[key]=value;
    else writable=false;
  }
  if (!addNotes(memory,raw.notes)) writable=false;
  return {memory,writable};
}

export function unchangedSeamanship(memory: SeamanshipMemory, ok=false): SeamanshipChange {
  return {ok,changed:false,memory,added:[],promoted:[]};
}

const DERIVED = new Set<DeedId>(['dock.all','rope.all','nav.link','tide.cycle']);

/** Never trust an action to award a collective deed. The final member can have
 * been recorded in another tab since the current tab read the journal. */
export function mergeSeamanship(
  current:SeamanshipMemory, delta:SeamanshipDelta, options:SeamanshipOptions, firstRead?:SeamanshipEvidence,
):SeamanshipChange {
  if (current.generation!==delta.generation || current.version>=Number.MAX_SAFE_INTEGER)
    return unchangedSeamanship(current);
  if (firstRead && current.reconciled) return unchangedSeamanship(current,true);
  const next=structuredClone(current);
  const deeds=new Set(current.deeds);
  if (firstRead) {
    next.reconciled=true;
    if (firstRead.road) deeds.add('tide.road');
    if (firstRead.pair) deeds.add('tide.pair');
  } else {
    const allowed = SKILLS.flatMap(skill=>availableDeeds(skill,options));
    for (const id of delta.deeds ?? []) if (allowed.includes(id) && !DERIVED.has(id)) deeds.add(id);
    const f=delta.facts ?? {};
    const facts=next.facts;
    for (const k of ['landed','tied','linked'] as const) {
      if ((k==='tied' && !options.rope) || (k==='linked' && !options.nav)) continue;
      const piers=unique((f[k] ?? []).filter((p):p is Pier=>inList(p,PIERS)));
      if (k==='linked' && piers.length<2) continue;
      facts[k]=unique([...facts[k],...piers]);
    }
    facts.cycles=unique([...facts.cycles,...(f.cycles ?? []).filter(c=>inList(c,CYCLES))]);
    if (facts.landed.length) deeds.add('dock.first');
    if (facts.landed.length===PIERS.length) deeds.add('dock.all');
    if (options.rope && facts.tied.length) deeds.add('rope.first');
    if (options.rope && facts.tied.length===PIERS.length) deeds.add('rope.all');
    if (options.nav && facts.linked.length===PIERS.length) deeds.add('nav.link');
    if (facts.cycles.length===CYCLES.length) deeds.add('tide.cycle');
    // A delayed greeting must still match the current level in the shared record.
    // Claims for diary entries and levels are produced by this transaction only.
    for (const skill of SKILLS) {
      const level = current.best[skill];
      if (!level || level === 'learning' || !availableDeeds(skill, options).length) continue;
      const claim = 'resident:' + skill + ':' + level;
      if (delta.delivered?.includes(claim)) next.delivered.push(claim);
    }
  }
  next.deeds=unique([...deeds]);
  if (!firstRead && delta.notes && options.nav) addNotes(next, delta.notes);
  const added=next.deeds.filter(id=>!current.deeds.includes(id));
  const promoted:Skill[]=[];
  for (const skill of SKILLS) {
    const offered=availableDeeds(skill,options);
    if (!added.some(id=>offered.includes(id))) continue;
    const level=skillLevel(offered.filter(id=>deeds.has(id)).length,offered.length);
    const old=current.best[skill];
    if (!level || (old && LEVELS.indexOf(level)<=LEVELS.indexOf(old))) continue;
    next.best[skill]=level;
    next.delivered.push('level:' + skill + ':' + level);
    if (level!=='learning') promoted.push(skill);
  }
  next.delivered=unique([...next.delivered,...added.map(id=>'entry:' + id)]);
  if (JSON.stringify(current)===JSON.stringify(next)) return unchangedSeamanship(current,true);
  next.version++;
  return {ok:true,changed:true,memory:next,added:firstRead ? [] : added,promoted:firstRead ? [] : promoted};
}

/** Use the latest slot of each unique observation point. Never infer Ijak
 * experience from legacy bar stamps, a quiz answer or practice photos. */
export function seamanshipEvidence(
  stamps: readonly {id:string}[], photos: readonly {id:string; vp:string; slot:string; seq:number}[],
):SeamanshipEvidence {
  const pair=['buoy-keunpulan','soijak-lookout','seungbong-beach'].some(vp=>{
    let low:typeof photos[number]|undefined, high:typeof photos[number]|undefined;
    for (const p of photos) {
      if (p.vp!==vp || typeof p.id!=='string' || !p.id || !validCounter(p.seq)) continue;
      if (p.slot==='low' && (!low || low.seq<p.seq)) low=p;
      if (p.slot==='high' && (!high || high.seq<p.seq)) high=p;
    }
    return !!low && !!high && low.id!==high.id;
  });
  return {pair,road:stamps.some(s=>s.id==='road-found')};
}
