/** 승봉도의 소리 엽서: 항해록 메타의 v1 계약. 음원·사진·일회용 URL은 복제하지 않는다. */
import { isTag, type IjakMemory } from '../ijak/memory';
import { validateGreeting, type Greeting } from '../ijak/greeting';
import { decodeCard as decodeSoijakCard, type Card as SoijakCard } from '../soijak/memory';

export const SEUNGBONG_MEMORY_KEY = 'seungbong:memory:v1';
export const SOIJAK_MEMORY_KEY = 'soijak:memory:v1';
export const MAX_SOUND_CARDS = 12;
export const SOUND_FOCI = ['sea', 'pine', 'pebble', 'wetStep', 'breaker', 'chime', 'cricket'] as const;
export type SoundFocus = typeof SOUND_FOCI[number];
export const SOUND_SITES = ['N', 'F', 'W', 'S', 'P'] as const;
export type SoundSite = typeof SOUND_SITES[number];
export type Weather = 'clear' | 'mist' | 'wind';
export type Season = 'base' | 'spring' | 'summer' | 'autumn' | 'winter';
export type Handle = 'wood' | 'wave' | 'needle';
export type SoundTide = 'low' | 'mid' | 'high';
export type SoundPhase = 'waiting' | 'away' | 'ready' | 'answered';
export type BellBeat = 13 | 14 | 15;

export interface SoundRecipe {
  audioVersion: number;
  seed: number;
  site: SoundSite;
  focus: SoundFocus;
  seaPct: number;
  tide: SoundTide;
  levelMm: number;
  minuteOfDay: number;
  weather: Weather;
}
export type SoundCover =
  | { kind: 'default' }
  | { kind: 'pinned'; id: string; tag: string }
  | { kind: 'slot'; vp: string; slot: 'low' | 'high' }
  | { kind: 'soijak'; cardId: string; revision: number; face: 'cover'; generation: number };
export interface GreetingRef { generation: number; revision: number }
export interface SoundCard {
  id: string;
  revision: number;
  soundRevision: number;
  /** 손상된 조합은 그림만 읽을 수 있도록 별도로 격리한다. */
  recipe: SoundRecipe | null;
  handle: Handle;
  cover: SoundCover;
  greetingRef: GreetingRef | null;
  phase: SoundPhase;
  bellBeat: BellBeat | null;
}
export interface SeungbongMemory {
  schema: 1;
  version: number;
  generation: number;
  nextId: number;
  cards: SoundCard[];
  discovered: SoundFocus[];
  activeCardId: string | null;
  displayCardId: string | null;
  season: Season;
}
export type SeungbongAction =
  | { type: 'save'; recipe: SoundRecipe; replaceId?: string }
  | { type: 'edit'; id: string; revision: number; handle?: Handle; cover?: SoundCover; greetingRef?: GreetingRef | null }
  | { type: 'activate'; id: string | null }
  | { type: 'display'; id: string | null }
  | { type: 'delete'; id: string; revision: number }
  | { type: 'phase'; id: string; soundRevision: number; phase: 'away' | 'ready' | 'answered'; bellBeat?: BellBeat }
  | { type: 'season'; season: Season };
export type SeungbongStatus = 'saved' | 'unchanged' | 'full' | 'conflict' | 'invalid' | 'readonly' | 'storage-error' | 'generation';
export interface SeungbongWriteResult {
  ok: boolean;
  persisted: boolean;
  memory: SeungbongMemory;
  status: SeungbongStatus;
}
export type SeungbongExpected = Pick<SeungbongMemory, 'generation' | 'version'>;
export interface DecodedSeungbong { memory: SeungbongMemory; writable: boolean; quarantined: number }
export interface SeungbongChange { memory: SeungbongMemory; status: SeungbongStatus }
const asObject = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const int = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const isFocus = (v: unknown): v is SoundFocus => SOUND_FOCI.includes(v as SoundFocus);
const isSite = (v: unknown): v is SoundSite => SOUND_SITES.includes(v as SoundSite);
const isWeather = (v: unknown): v is Weather => v === 'clear' || v === 'mist' || v === 'wind';
const isTide = (v: unknown): v is SoundTide => v === 'low' || v === 'mid' || v === 'high';
const isHandle = (v: unknown): v is Handle => v === 'wood' || v === 'wave' || v === 'needle';
export const isSeason = (v: unknown): v is Season => v === 'base' || v === 'spring' || v === 'summer' || v === 'autumn' || v === 'winter';
const isPhase = (v: unknown): v is SoundPhase => v === 'waiting' || v === 'away' || v === 'ready' || v === 'answered';
const isBeat = (v: unknown): v is BellBeat => v === 13 || v === 14 || v === 15;
const isCardId = (v: unknown): v is string => typeof v === 'string' && /^sb[1-9]\d{0,15}$/.test(v) && int(Number(v.slice(2)), 1);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export function defaultSeungbong(generation = 0, version = 0): SeungbongMemory {
  return { schema: 1, version, generation, nextId: 1, cards: [], discovered: [], activeCardId: null, displayCardId: null, season: 'base' };
}
export function cloneSeungbong(memory: SeungbongMemory): SeungbongMemory {
  return structuredClone(memory);
}
export function activeSoundCard(memory: SeungbongMemory): SoundCard | null {
  return memory.cards.find(c => c.id === memory.activeCardId) ?? null;
}
export const displayedSoundCard = (memory: SeungbongMemory): SoundCard | null =>
  memory.cards.find(c => c.id === memory.displayCardId) ?? null;

/** 현재 장소의 주제 조건. N의 비율은 추천일 뿐이며 선택을 제한하지 않는다. */
export function validRecipeContext(site: SoundSite, focus: SoundFocus, tide: SoundTide, time: number, weather: Weather): boolean {
  switch (site) {
    case 'N': return focus === 'sea' || focus === 'pine' || focus === 'pebble' || (focus === 'chime' && weather === 'wind');
    case 'F': return focus === 'pine';
    case 'W': return focus === 'chime' && weather === 'wind';
    case 'S': return focus === 'cricket' && time >= 18 * 60 && time < 22 * 60;
    case 'P': return focus === 'sea' || (focus === 'wetStep' && tide === 'low') || (focus === 'breaker' && tide === 'high');
  }
}
export function decodeRecipe(raw: unknown): SoundRecipe | null {
  const r = asObject(raw);
  if (!r || !int(r.audioVersion, 1) || !int(r.seed, 0, 0xffffffff) || !isSite(r.site) || !isFocus(r.focus) ||
      !int(r.seaPct, 0, 100) || !isTide(r.tide) || !int(r.levelMm, -100000, 100000) ||
      !int(r.minuteOfDay, 0, 1439) || !isWeather(r.weather)) return null;
  if (r.audioVersion === 1 && !validRecipeContext(r.site, r.focus, r.tide, r.minuteOfDay, r.weather)) return null;
  return { audioVersion: r.audioVersion, seed: r.seed, site: r.site, focus: r.focus, seaPct: r.seaPct, tide: r.tide,
    levelMm: r.levelMm, minuteOfDay: r.minuteOfDay, weather: r.weather };
}
export const playableRecipe = (r: SoundRecipe | null): r is SoundRecipe => !!r && r.audioVersion === 1;
export function decodeCover(raw: unknown): SoundCover | null {
  const r = asObject(raw);
  if (!r) return null;
  if (r.kind === 'default') return { kind: 'default' };
  if (r.kind === 'pinned' && typeof r.id === 'string' && /^p[1-9]\d{0,15}$/.test(r.id) && isTag(r.tag)) return { kind: 'pinned', id: r.id, tag: r.tag };
  if (r.kind === 'slot' && typeof r.vp === 'string' && /^[\w-]{1,128}$/.test(r.vp) && (r.slot === 'low' || r.slot === 'high')) return { kind: 'slot', vp: r.vp, slot: r.slot };
  if (r.kind === 'soijak' && typeof r.cardId === 'string' && /^s[1-9]\d{0,15}$/.test(r.cardId) && int(Number(r.cardId.slice(1)), 1) && int(r.revision, 1) && int(r.generation) && r.face === 'cover') {
    return { kind: 'soijak', cardId: r.cardId, revision: r.revision, generation: r.generation, face: 'cover' };
  }
  return null;
}
export function decodeGreetingRef(raw: unknown): GreetingRef | null {
  const r = asObject(raw);
  return r && int(r.generation) && int(r.revision, 1) ? { generation: r.generation, revision: r.revision } : null;
}
function decodeCard(raw: unknown): { card: SoundCard; degraded: boolean } | null {
  const r = asObject(raw);
  if (!r || !isCardId(r.id) || !int(r.revision, 1) || !int(r.soundRevision, 1) || !isPhase(r.phase) ||
      (r.phase === 'answered' ? !isBeat(r.bellBeat) : r.bellBeat !== null)) return null;
  const recipe = decodeRecipe(r.recipe), cover = decodeCover(r.cover), greetingRef = decodeGreetingRef(r.greetingRef);
  return { card: { id: r.id, revision: r.revision, soundRevision: r.soundRevision, recipe, handle: isHandle(r.handle) ? r.handle : 'wood',
    cover: cover ?? { kind: 'default' }, greetingRef, phase: r.phase, bellBeat: isBeat(r.bellBeat) ? r.bellBeat : null },
    degraded: !recipe || !cover || !isHandle(r.handle) || (r.greetingRef !== null && !greetingRef) };
}
/** 정상 항목을 읽되 손상된 원본을 일반 편집으로 덮어쓰지는 않는다. */
export function decodeSeungbong(raw: unknown, currentGeneration?: number): DecodedSeungbong {
  const candidate = asObject(raw)?.generation;
  currentGeneration ??= int(candidate) ? candidate : 0;
  if (raw === undefined || raw === null) return { memory: defaultSeungbong(currentGeneration), writable: true, quarantined: 0 };
  const r = asObject(raw);
  const version = int(r?.version) ? r.version : 0;
  const generation = int(r?.generation) ? r.generation : currentGeneration;
  if (!r || r.schema !== 1 || !int(r.generation) || !int(r.version)) {
    return { memory: defaultSeungbong(currentGeneration, version), writable: false, quarantined: 1 };
  }
  if (generation !== currentGeneration) {
    // 구 세대 자료는 복원하지 않는다. 새 형식/앞선 세대는 보존한다.
    return { memory: defaultSeungbong(currentGeneration), writable: generation < currentGeneration, quarantined: 0 };
  }
  const observed = new Set<string>(), cards: SoundCard[] = [];
  let quarantined = 0, degraded = false, maxId = 0;
  const inputCards = Array.isArray(r.cards) ? r.cards as unknown[] : [];
  if (!Array.isArray(r.cards)) quarantined++;
  for (const rawCard of inputCards) {
    const v = decodeCard(rawCard), id = asObject(rawCard)?.id;
    if (isCardId(id)) maxId = Math.max(maxId, Number(id.slice(2)));
    if (!v || observed.has(v.card.id) || cards.length >= MAX_SOUND_CARDS) { quarantined++; continue; }
    observed.add(v.card.id);
    cards.push(v.card);
    degraded ||= v.degraded;
  }
  const discovered = Array.isArray(r.discovered) ? [...new Set(r.discovered.filter(isFocus))] : [];
  const nextId = int(r.nextId, 1) && r.nextId > maxId ? r.nextId : maxId + 1;
  const activeCardId = typeof r.activeCardId === 'string' && observed.has(r.activeCardId) ? r.activeCardId : null;
  const displayCardId = typeof r.displayCardId === 'string' && observed.has(r.displayCardId) ? r.displayCardId : null;
  const season = isSeason(r.season) ? r.season : 'base';
  return {
    memory: { schema: 1, version, generation, nextId, cards, discovered, activeCardId, displayCardId, season },
    writable: version < Number.MAX_SAFE_INTEGER && int(nextId, 1, Number.MAX_SAFE_INTEGER - 1) && quarantined === 0 && !degraded && int(r.nextId, 1) && r.nextId > maxId,
    quarantined,
  };
}

export function applySeungbong(memory: SeungbongMemory, expected: SeungbongExpected, action: SeungbongAction): SeungbongChange {
  const result = (status: SeungbongStatus, m = memory): SeungbongChange => ({ memory: cloneSeungbong(m), status });
  if (expected.generation !== memory.generation) return result('generation');
  const target = 'id' in action ? memory.cards.find(c => c.id === action.id) : undefined;
  // 동일한 실제 타격의 재전송은 새 줄이나 버전을 만들지 않는다.
  if (action.type === 'phase' && action.phase === 'answered' && target?.phase === 'answered' &&
      target.soundRevision === action.soundRevision && target.bellBeat === action.bellBeat && isBeat(action.bellBeat) &&
      expected.version <= memory.version) return result('unchanged');
  if (expected.version !== memory.version) return result('conflict');
  if (memory.version >= Number.MAX_SAFE_INTEGER) return result('readonly');
  const m = cloneSeungbong(memory);
  const get = (id: string | null) => m.cards.find(c => c.id === id);
  const remove = (id: string) => {
    m.cards = m.cards.filter(c => c.id !== id);
    if (m.activeCardId === id) m.activeCardId = null;
    if (m.displayCardId === id) m.displayCardId = null;
  };
  switch (action.type) {
    case 'save': {
      const recipe = decodeRecipe(action.recipe);
      if (!recipe || !playableRecipe(recipe) || !int(m.nextId, 1, Number.MAX_SAFE_INTEGER - 1)) return result('invalid');
      if (action.replaceId !== undefined && !get(action.replaceId)) return result('conflict');
      if (action.replaceId === undefined && m.cards.length >= MAX_SOUND_CARDS) return result('full');
      const first = m.cards.length === 0;
      if (action.replaceId !== undefined) remove(action.replaceId);
      const id = 'sb' + m.nextId++;
      m.cards.push({ id, revision: 1, soundRevision: 1, recipe, handle: 'wood', cover: { kind: 'default' }, greetingRef: null, phase: 'waiting', bellBeat: null });
      if (first) m.activeCardId = id;
      if (!m.discovered.includes(recipe.focus)) m.discovered.push(recipe.focus);
      break;
    }
    case 'edit': {
      const c = get(action.id);
      if (!c || c.revision !== action.revision) return result('conflict');
      if (c.revision >= Number.MAX_SAFE_INTEGER) return result('readonly');
      if (action.handle !== undefined && !isHandle(action.handle)) return result('invalid');
      const cover = action.cover === undefined ? c.cover : decodeCover(action.cover);
      const greetingRef = action.greetingRef === undefined ? c.greetingRef : decodeGreetingRef(action.greetingRef);
      if (!cover || (action.greetingRef != null && !greetingRef)) return result('invalid');
      const handle = action.handle ?? c.handle;
      if (handle === c.handle && same(cover, c.cover) && same(greetingRef, c.greetingRef)) return result('unchanged');
      c.cover = cover; c.greetingRef = greetingRef; c.handle = handle; c.revision++;
      break;
    }
    case 'activate': {
      const c = get(action.id);
      if (action.id !== null && (!c || !playableRecipe(c.recipe) || c.phase === 'answered')) return result('invalid');
      if (m.activeCardId === action.id) return result('unchanged');
      m.activeCardId = action.id; break;
    }
    case 'display':
      if (action.id !== null && !get(action.id)) return result('invalid');
      if (m.displayCardId === action.id) return result('unchanged');
      m.displayCardId = action.id; break;
    case 'delete': {
      const c = get(action.id);
      if (!c || c.revision !== action.revision) return result('conflict');
      remove(c.id);
      break;
    }
    case 'phase': {
      const c = get(action.id);
      if (!c || c.id !== m.activeCardId || !playableRecipe(c.recipe) || c.soundRevision !== action.soundRevision) return result('conflict');
      const previous: Record<'away' | 'ready' | 'answered', SoundPhase> = { away: 'waiting', ready: 'away', answered: 'ready' };
      if (c.phase !== previous[action.phase]) return result('conflict');
      if (action.phase === 'answered' ? !isBeat(action.bellBeat) : action.bellBeat !== undefined) return result('invalid');
      c.phase = action.phase;
      c.bellBeat = action.phase === 'answered' ? action.bellBeat! : null; break;
    }
    case 'season':
      if (!isSeason(action.season)) return result('invalid');
      if (m.season === action.season) return result('unchanged');
      m.season = action.season; break;
    default: return result('invalid');
  }
  m.version++;
  return result('saved', m);
}

export function resolveSoundGreeting(ref: GreetingRef | null, ijak: IjakMemory): Greeting | null {
  if (!ref || ijak.generation !== ref.generation) return null;
  const greeting = validateGreeting(ijak.greeting);
  return greeting?.revision === ref.revision ? greeting : null;
}
export function soundDurationMs(greeting: Greeting | null): number {
  const valid = validateGreeting(greeting);
  return 10_000 + (valid ? valid.gapsMs.reduce((sum, n) => sum + n, 0) + 300 : 0);
}
export interface CoverPhoto { id: string; vp: string; slot: 'free' | 'low' | 'high'; seq: number; displayTag?: string }
/** 원본 사진/소리 엽서 표지를 참조만 한다. 원본이 사라지면 기본 그림으로 돌아간다. */
export function resolveSoundPhoto<T extends CoverPhoto>(ref: SoundCover, photos: readonly T[]): T | null {
  if (ref.kind === 'pinned') return photos.find(p => p.id === ref.id && p.displayTag === ref.tag) ?? null;
  if (ref.kind === 'slot') return photos.filter(p => p.vp === ref.vp && p.slot === ref.slot).sort((a, b) => b.seq - a.seq)[0] ?? null;
  return null;
}
export type SoijakCoverRef = Extract<SoundCover, { kind: 'soijak' }>;
export interface SoijakCoverChoice { ref: SoijakCoverRef; card: SoijakCard }

/** Only real, unique source identities from the current schema can be linked.
 * Source card decorations are read through the same decoder as the owner's UI.
 */
export function availableSoijakCovers(raw: unknown, generation?: number): SoijakCoverChoice[] {
  const source = asObject(raw);
  if (!source || source.schema !== 1 || !int(source.generation) ||
      (generation !== undefined && source.generation !== generation) || !Array.isArray(source.cards)) return [];
  const identities = source.cards.map(c => asObject(c)?.id);
  const result: SoijakCoverChoice[] = [];
  for (const rawCard of source.cards) {
    const obj = asObject(rawCard);
    if (!obj || (obj.cover !== 'A' && obj.cover !== 'B') ||
        identities.filter(id => id === obj.id).length !== 1) continue;
    const card = decodeSoijakCard(obj);
    if (!card) continue;
    result.push({ card, ref: { kind: 'soijak', cardId: card.id, revision: card.revision,
      generation: source.generation, face: 'cover' } });
  }
  return result;
}
export type SoijakCoverLookup =
  | { status: 'current' | 'changed'; choice: SoijakCoverChoice }
  | { status: 'missing' };
/** A new revision is only offered to the user — never followed automatically. */
export function lookupSoijakCover(ref: SoijakCoverRef, raw: unknown): SoijakCoverLookup {
  const choice = availableSoijakCovers(raw, ref.generation).find(v => v.card.id === ref.cardId);
  if (!choice) return { status: 'missing' };
  return { status: choice.ref.revision === ref.revision ? 'current' : 'changed', choice };
}
export function resolveSoijakCover(ref: SoundCover, raw: unknown): SoijakCard | null {
  if (ref.kind !== 'soijak') return null;
  const lookup = lookupSoijakCover(ref, raw);
  return lookup.status === 'current' ? lookup.choice.card : null;
}
