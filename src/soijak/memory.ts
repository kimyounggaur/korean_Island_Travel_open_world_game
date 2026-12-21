import { clampSticker } from './drawing';
export type FaceKey = 'A' | 'B'
export type PhotoSource =
  | { kind: 'sketch', art: 'horizon' | 'sandbar' }
  | { kind: 'slot', vp: 'soijak-lookout' | 'buoy-keunpulan', slot: 'low' | 'high' }
  | { kind: 'pinned', id: string, tag: string }
export type Stroke = {
  color: 'ink' | 'sea' | 'pine' | 'brick' | 'ochre' | 'violet'
  width: 3 | 7 | 13
  points: [number, number][]
}
export type Sticker = {
  type: 'boat' | 'gull' | 'hydrangea' | 'pencil' | 'pine' | 'shell'
  x: number, y: number, scale: 0.75 | 1 | 1.25, rotation: -15 | 0 | 15
}
export type Face = {
  source: PhotoSource, border: 'none' | 'pencil' | 'wave'
  strokes: Stroke[], stickers: Sticker[]
}
export type Card = {
  id: string, revision: number, cover: FaceKey
  paper: 'ivory' | 'blue' | 'recycled', bookmark: 'boat' | 'pine'
  caption: string, answeredRevision: number | null, A: Face, B: Face
}
export type Display = { cardId: string, face: 'cover' | FaceKey }
export type Target = { cardId: string, revision: number }
export type Letter = Target & {
  id: string, template: 'two_tides' | 'two_views' | 'pine' | 'boat'
  bookmark: Card['bookmark'], read: boolean, introSeen?: boolean
}
export type SoijakMemory = {
  key: 'soijak:memory:v1', schema: 1, version: number, generation: number
  nextCard: number, cards: Card[], metMinseo: boolean
  placements: { rack: (Display & { clip: 'left' | 'right' }) | null, cabin: Display | null }
  reply: (Target & { phase: 'waiting' | 'away' | 'delivered' }) | null
  letters: Letter[], pendingLetter: Letter | null
}
/** IndexedDB meta schema; no image bytes, object URLs or device identity are persisted here. */
export const SOIJAK_MEMORY_KEY = 'soijak:memory:v1' as const;
export const MAX_CARDS = 12;
export const MAX_LETTERS = 24;
export const MAX_STROKES = 64;
export const MAX_POINTS = 4096;
export const MAX_STROKE_POINTS = 128;
export const MAX_STICKERS = 3;
const obj = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const int = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const oneOf = <T>(v: unknown, values: readonly T[]): v is T => values.includes(v as T);
const id = (v: unknown): v is string => typeof v === 'string' && /^s[1-9]\d*$/.test(v) && int(Number(v.slice(1)), 1, Number.MAX_SAFE_INTEGER - 1);
const tag = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-z-]{16,128}$/i.test(v);

export function blankSource(face: FaceKey): PhotoSource { return { kind: 'sketch', art: face === 'A' ? 'horizon' : 'sandbar' }; }
export function blankFace(face: FaceKey): Face { return { source: blankSource(face), border: 'none', strokes: [], stickers: [] }; }
export function blankCard(id: string): Card {
  return { id, revision: 1, cover: 'A', paper: 'ivory', bookmark: 'boat', caption: '', answeredRevision: null, A: blankFace('A'), B: blankFace('B') };
}
export function emptySoijak(generation = 0): SoijakMemory {
  return { key: SOIJAK_MEMORY_KEY, schema: 1, version: 0, generation, nextCard: 1, cards: [], metMinseo: false,
    placements: { rack: null, cabin: null }, reply: null, letters: [], pendingLetter: null };
}
export const cloneSoijak = (m: SoijakMemory): SoijakMemory => structuredClone(m);
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  const r = obj(v);
  if (!r) return v;
  return Object.fromEntries(Object.keys(r).sort().map(k => [k, canonical(r[k])]));
}
export const sameSoijak = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** NFC + CRLF normalization; limit by visible graphemes, not JavaScript code units. */
export function cleanCaption(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const value = raw.replace(/\r\n?/g, '\n').normalize('NFC').split('\n').slice(0, 2).join('\n');
  const segments = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(value)].map(x => x.segment) : [...value];
  let count = 0, result = '';
  for (const s of segments) {
    if (s !== '\n' && ++count > 32) break;
    result += s;
  }
  return result;
}
export function decodeSource(raw: unknown, face: FaceKey): PhotoSource {
  const r = obj(raw);
  if (r?.kind === 'sketch' && oneOf(r.art, ['horizon','sandbar'] as const)) return { kind: 'sketch', art: r.art };
  if (r?.kind === 'slot' && oneOf(r.vp, ['soijak-lookout','buoy-keunpulan'] as const) &&
    oneOf(r.slot, ['low','high'] as const)) return { kind: 'slot', vp: r.vp, slot: r.slot };
  if (r?.kind === 'pinned' && typeof r.id === 'string' && /^p[1-9]\d*$/.test(r.id) && tag(r.tag)) return { kind: 'pinned', id: r.id, tag: r.tag };
  return blankSource(face);
}
function decodeStroke(v: unknown): Stroke | null {
  const r = obj(v);
  if (!r || !oneOf(r.color, ['ink','sea','pine','brick','ochre','violet'] as const) ||
    !oneOf(r.width, [3,7,13] as const) || !Array.isArray(r.points) || !r.points.length || r.points.length > MAX_STROKE_POINTS) return null;
  const points: [number,number][] = [];
  for (const p of r.points) {
    if (!Array.isArray(p) || p.length !== 2 || !int(p[0], 0, 4095) || !int(p[1], 0, 4095)) return null;
    points.push([p[0],p[1]]);
  }
  return { color: r.color, width: r.width, points };
}
function decodeSticker(v: unknown): Sticker | null {
  const r = obj(v);
  if (!r || !oneOf(r.type, ['boat','gull','hydrangea','pencil','pine','shell'] as const) ||
    !int(r.x, 0, 4095) || !int(r.y, 0, 4095) || !oneOf(r.scale,[0.75,1,1.25] as const) ||
    !oneOf(r.rotation,[-15,0,15] as const)) return null;
  return { type: r.type, x: r.x, y: r.y, scale: r.scale, rotation: r.rotation };
}
export function decodeFace(v: unknown, face: FaceKey): Face {
  const r = obj(v);
  const strokes: Stroke[] = [], stickers: Sticker[] = [];
  let count = 0;
  for (const raw of arr(r?.strokes)) {
    if (strokes.length >= MAX_STROKES) break;
    const s = decodeStroke(raw);
    if (s && count + s.points.length <= MAX_POINTS) { strokes.push(s); count += s.points.length; }
  }
  for (const raw of arr(r?.stickers)) {
    if (stickers.length >= MAX_STICKERS) break;
    const s = decodeSticker(raw);
    if (s) stickers.push(clampSticker(s,face));
  }
  return { source: decodeSource(r?.source, face), border: oneOf(r?.border, ['none','pencil','wave'] as const) ? r.border : 'none', strokes, stickers };
}
export function decodeCard(v: unknown): Card | null {
  const r = obj(v);
  if (!r || !id(r.id) || !int(r.revision,1)) return null;
  return { id: r.id, revision: r.revision, cover: r.cover === 'B' ? 'B' : 'A',
    paper: oneOf(r.paper,['ivory','blue','recycled'] as const) ? r.paper : 'ivory', bookmark: r.bookmark === 'pine' ? 'pine' : 'boat',
    caption: cleanCaption(r.caption), answeredRevision: int(r.answeredRevision,1,r.revision) ? r.answeredRevision : null,
    A: decodeFace(r.A,'A'), B: decodeFace(r.B,'B') };
}
function decodeDisplay(v: unknown, cards: readonly Card[]): Display | null {
  const r = obj(v);
  return r && id(r.cardId) && cards.some(x => x.id === r.cardId) && oneOf(r.face,['cover','A','B'] as const)
    ? { cardId: r.cardId, face: r.face } : null;
}
function decodeLetter(v: unknown): Letter | null {
  const r = obj(v);
  if (!r || !id(r.cardId) || !int(r.revision,1) || r.id !== r.cardId+'-r'+r.revision ||
    !oneOf(r.template,['two_tides','two_views','boat','pine'] as const) || !oneOf(r.bookmark,['boat','pine'] as const) ||
    typeof r.read !== 'boolean') return null;
  const letter: Letter = { id:r.id, cardId:r.cardId, revision:r.revision, template:r.template, bookmark:r.bookmark, read:r.read };
  if (typeof r.introSeen === 'boolean') letter.introSeen = r.introSeen;
  return letter;
}
export interface DecodedSoijak { memory: SoijakMemory; writable: boolean; readonly: boolean }
export function decodeSoijak(v: unknown, generation = 0): DecodedSoijak {
  const r = obj(v);
  const memory = emptySoijak(generation);
  // An unknown schema must not be overwritten; a shared clear is the only reset.
  const writable = !r || r.schema === 1 && (!int(r.generation) || r.generation <= generation) &&
    (!int(r.version) || r.version < Number.MAX_SAFE_INTEGER);
  if (r?.schema === 1 && r.generation === generation) {
    memory.version = int(r.version) ? r.version : 0;
    memory.nextCard = int(r.nextCard,1) ? r.nextCard : 1;
    memory.metMinseo = r.metMinseo === true;
    for (const raw of arr(r.cards)) {
      const c = decodeCard(raw);
      if (!c) continue;
      memory.nextCard = Math.max(memory.nextCard, Number(c.id.slice(1))+1);
      if (memory.cards.length < MAX_CARDS && !memory.cards.some(x => x.id === c.id)) memory.cards.push(c);
    }
    const placements = obj(r.placements);
    const rack = decodeDisplay(placements?.rack,memory.cards), clip = obj(placements?.rack)?.clip;
    memory.placements.rack = rack && oneOf(clip,['left','right'] as const) ? { ...rack, clip } : null;
    memory.placements.cabin = decodeDisplay(placements?.cabin,memory.cards);
    const reply = obj(r.reply);
    if (reply && id(reply.cardId) && int(reply.revision,1) && oneOf(reply.phase,['waiting','away','delivered'] as const) &&
      memory.cards.some(c => c.id === reply.cardId && c.revision === reply.revision)) memory.reply = { cardId:reply.cardId, revision:reply.revision, phase:reply.phase };
    for (const raw of arr(r.letters)) {
      const l = decodeLetter(raw);
      if (l && memory.letters.length < MAX_LETTERS && !memory.letters.some(x => x.id === l.id)) memory.letters.push(l);
    }
    const pending = decodeLetter(r.pendingLetter);
    if (pending && !memory.letters.some(x => x.id === pending.id)) memory.pendingLetter = pending;
    for (const l of [...memory.letters, ...(memory.pendingLetter ? [memory.pendingLetter] : [])]) {
      memory.nextCard = Math.max(memory.nextCard, Number(l.cardId.slice(1))+1);
    }
  }
  return { memory, writable, readonly: !writable };
}

/** Compare only user-authored content. Slot/repair changes are handled by the photo transaction. */
export function sameCardContent(a: Card, b: Card): boolean {
  const content = ({ cover,paper,bookmark,caption,A,B }: Card) => ({ cover,paper,bookmark,caption,A,B });
  return sameSoijak(content(a),content(b));
}
function mergeList<T extends {id:string}>(current: T[], expected: T[], desired: T[]): T[] | null {
  const result = [...current];
  for (const key of new Set([...expected,...desired].map(x=>x.id))) {
    const before = expected.find(x=>x.id===key), after = desired.find(x=>x.id===key);
    if (sameSoijak(before,after)) continue;
    const at = result.findIndex(x=>x.id===key);
    if (!sameSoijak(result[at], before)) return null;
    if (after) { if (at < 0) result.push(after); else result[at] = after; }
    else if (at >= 0) result.splice(at,1);
  }
  return result;
}
/** Three-way merge of explicitly edited components. Unknown/invalid requested values are rejected, not silently repaired. */
export function mergeSoijak(current: SoijakMemory, expected: SoijakMemory, desired: SoijakMemory): SoijakMemory | null {
  if (current.generation !== expected.generation || desired.generation !== expected.generation ||
    desired.version !== expected.version || current.version < expected.version || current.version >= Number.MAX_SAFE_INTEGER ||
    !sameSoijak(decodeSoijak(desired,expected.generation).memory,desired)) return null;
  if (sameSoijak(expected,desired)) return sameSoijak(current,expected) ? current : null;
  const next = cloneSoijak(current);
  const cards = mergeList(next.cards,expected.cards,desired.cards);
  const letters = mergeList(next.letters,expected.letters,desired.letters);
  if (!cards || !letters) return null;
  next.cards = cards; next.letters = letters;
  if (desired.nextCard !== expected.nextCard) {
    if (current.nextCard !== expected.nextCard || desired.nextCard !== expected.nextCard+1 ||
      !desired.cards.some(c=>c.id==='s'+current.nextCard && !expected.cards.some(x=>x.id===c.id))) return null;
    next.nextCard = desired.nextCard;
  }
  if (desired.cards.some(c=>!expected.cards.some(x=>x.id===c.id) && (c.id !== 's'+expected.nextCard || desired.nextCard!==expected.nextCard+1 || c.revision!==1))) return null;
  for (const c of desired.cards) {
    const before = expected.cards.find(x=>x.id===c.id);
    if (before && c.revision !== before.revision + (sameCardContent(c,before)?0:1)) return null;
  }
  if (desired.metMinseo !== expected.metMinseo) {
    if (desired.metMinseo !== true) return null;
    next.metMinseo = true;
  }
  for (const k of ['rack','cabin'] as const) {
    if (!sameSoijak(desired.placements[k],expected.placements[k])) {
      if (!sameSoijak(current.placements[k],expected.placements[k])) return null;
      if (k==='rack') next.placements.rack = desired.placements.rack;
      else next.placements.cabin = desired.placements.cabin;
    }
  }
  for (const k of ['reply','pendingLetter'] as const) {
    if (!sameSoijak(desired[k],expected[k])) {
      if (!sameSoijak(current[k],expected[k])) {
        // A newly edited independent card becomes the waiting target of the most recent
        // successful save. Two edits of the same card were already rejected by mergeList.
        const target=k==='reply' && desired.reply?.phase==='waiting' ? desired.cards.find(c=>c.id===desired.reply?.cardId && c.revision===desired.reply?.revision) : undefined;
        const prior=target && expected.cards.find(c=>c.id===target.id);
        if (!target || (prior && sameCardContent(prior,target))) return null;
      }
      if (k==='reply') next.reply = desired.reply;
      else next.pendingLetter = desired.pendingLetter;
    }
  }
  // Keep concurrent new placements/requests from becoming dangling references.
  if (!sameSoijak(decodeSoijak(next,current.generation).memory,next)) return null;
  if (sameSoijak(next,current)) return current;
  next.version++;
  return cloneSoijak(next);
}
export interface PhotoIdentity { id: string; displayTag?: string; vp: string; slot: string }
export function normalizeSoijakPhotos(memory: SoijakMemory, photos: readonly PhotoIdentity[]): SoijakMemory {
  const result = cloneSoijak(memory);
  for (const card of result.cards) for (const f of ['A','B'] as const) {
    const source = card[f].source;
    if (source.kind === 'pinned' && !photos.some(p=>p.id===source.id && p.displayTag===source.tag)) card[f].source = blankSource(f);
  }
  return sameSoijak(result,memory) ? memory : result;
}
