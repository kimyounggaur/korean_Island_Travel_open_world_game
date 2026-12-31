/**
 * 항해록 저장소. 도장, 사진(JPEG), 물음 카드 답을 이 기기 안에만 저장한다. 개인정보와 실제 날짜는 넣지 않는다.
 * IndexedDB를 작은 감싸개로 쓰고, 쓸 수 없는 환경(사생활 보호 모드 등)에서는 메모리로만 돈다.
 */
import type { Stamp } from './stamps';
import { UNDERSEA_PAIR_T as UT } from '../ui/texts';
import { validUnderseaMeta, sameUnderseaMeta, samePairPose, validPairLevel, UNDERSEA_PAIR_LIMIT, UNDERSEA_FIRST_STAMP, UNDERSEA_PAIR_STAMP, type UnderseaPhotoMeta } from './undersea-record';
import {
  SEAMANSHIP_MEMORY_KEY, decodeSeamanship, emptySeamanship, mergeSeamanship, seamanshipEvidence, unchangedSeamanship,
  type SeamanshipDelta, type SeamanshipOptions, type StoredSeamanship, type SeamanshipEvidence,
} from './seamanship';
import {
  cloneVillage, decodeVillage, emptyVillage, mergeVillage, recordCounter, actionStampId, villageStorageRecord, VILLAGE_MEMORY_KEY,
  type VillageAction, type VillageMemory, type StoredVillage,
} from './record-box';
import { JOURNAL_T } from '../ui/texts';
import { applyMungapOperation, decodeMungap, isGardenPhotoRef, MUNGAP_CHANNEL, MUNGAP_MEMORY_KEY, type MungapMemory, type MungapOperation, type MungapRead, type MungapResult } from '../mungap/memory';
import { letterTemplate } from '../soijak/letters';
import { emptySoijak, cloneSoijak, decodeSoijak, mergeSoijak, normalizeSoijakPhotos, sameSoijak, SOIJAK_MEMORY_KEY, type SoijakMemory } from '../soijak/memory';
import { clearedIjak, cloneIjak, decodeIjak, IJAK_MEMORY_KEY, mergeIjak, type IjakChanges, type IjakMemory } from '../ijak/memory';
import { applySoya, decodeSoya, SOYA_MEMORY_KEY, type DecodedSoya, type SoyaMemory, type SoyaMutation, type SoyaChangeResult } from '../soya/book';

import { DEOKJEOK_MEMORY_KEY, cloneDeokjeok, decodeDeokjeok, mergeDeokjeok, sameDeokjeokValue, type DeokjeokMemory, type DeokjeokAction, type DeokjeokReason } from '../deokjeok/memory';
import { invalidCabinLinks } from '../deokjeok/links';
import { ARCHIPELAGO_MEMORY_KEY, ARCHIPELAGO_CHANNEL, applyArchipelago, decodeArchipelago, equal as archEqual,
  reconcileMungap, selectExisting, type ArchipelagoRead, type ArchipelagoMemory, type ArchipelagoOperation, type ArchipelagoResult } from '../archipelago/memory';
import { reconcileReferences } from '../archipelago/references';
import { SEONMI_MEMORY_KEY, SEONMI_CHANNEL, decodeSeonmi, applySeonmi, type SeonmiRead, type SeonmiStamp, type SeonmiOperation, type SeonmiResult } from '../seonmi/model';
import { sourceChoices } from '../seonmi/links';
import {
  applySeungbong, cloneSeungbong, decodeSeungbong, resolveSoundGreeting, resolveSoundPhoto, resolveSoijakCover,
  SEUNGBONG_MEMORY_KEY, type SeungbongExpected, type SeungbongMemory,
  type SeungbongAction, type SeungbongStatus,
} from '../seungbong/memory';

export type PhotoSlot = 'low' | 'high' | 'free';

export interface PhotoRecord {
  id: string;
  /** 관측 지점 id(앨범 사진은 사진 찍은 곳과 상관없이 빈 문자열) */
  vp: string;
  slot: PhotoSlot;
  /** 찍은 차례(큰 수가 나중) */
  seq: number;
  /** 찍을 때 게임 안 시각 'HH:MM' */
  clock: string;
  /** 찍을 때 물 높이(m) */
  level: number;
  /** 찍을 때 게임 시간(시) */
  t: number;
  blob: Blob;
  /** 전시의 고정 참조를 위한 사진 하나의 임의 표식. */
  displayTag?: string;
  /** Newly verified fixed viewpoint only; old and roaming photos have no poseVersion. */
  poseVersion?: 'soijak-v1';
  /** Dedicated pair metadata; not an ordinary viewpoint or album photo. */
  undersea?: UnderseaPhotoMeta;
}

export interface QuizAnswer {
  ok: boolean;
  pick: string;
}

export interface Saved {
  stamps: Stamp[];
  photos: PhotoRecord[];
  quiz: QuizAnswer | null;
  ijak?: unknown;
  village?: unknown;
  seamanship?: unknown;
  deokjeok?: unknown;
  soijak?: unknown;
  soya?: unknown;
  seungbong?: unknown;
}

export interface JournalStore {
  readonly kind: 'idb' | 'memory';
  load(): Promise<Saved>;
  loadSeamanship(): Promise<Pick<Saved, 'ijak' | 'seamanship'>>;
  putStamp(s: Stamp, generation?: number): Promise<void>;
  putPhoto(p: PhotoRecord, generation?: number): Promise<void>;
  deletePhoto(id: string, generation?: number): Promise<void>;
  setQuiz(q: QuizAnswer, generation?: number): Promise<void>;
  saveVillage(expected: VillageMemory, action: VillageAction): Promise<StoredVillage>;
  saveSeamanship(delta: SeamanshipDelta, options: SeamanshipOptions, reconcile?: boolean): Promise<StoredSeamanship>;
  saveIjak(expected: IjakMemory, changes: IjakChanges, pins: readonly PinCheck[]): Promise<StoreIjakResult>;
  saveDeokjeok(expected: DeokjeokMemory, action: DeokjeokAction): Promise<StoreDeokjeokResult>;
  loadMungap(): Promise<MungapRead>;
  saveMungap(expected: MungapMemory, operation: MungapOperation): Promise<MungapResult>;
  saveSoijak(expected: SoijakMemory, desired: SoijakMemory, pins: readonly PinCheck[], repair?: boolean): Promise<StoreSoijakResult>;
  writePhotoAtomic(input: PhotoWriteInput, plan: PhotoPlan, tag: string): Promise<StorePhotoResult>;
  loadSoya(): Promise<DecodedSoya>;
  saveSoya(expected: SoyaMemory, mutation: SoyaMutation): Promise<StoreSoyaResult>;
  loadSeonmi(): Promise<SeonmiRead>;
  saveSeonmi(expected:SeonmiStamp,operation:SeonmiOperation):Promise<SeonmiResult>;
  loadArchipelago(): Promise<ArchipelagoRead>;
  saveArchipelago(expected:ArchipelagoMemory,operation:ArchipelagoOperation):Promise<ArchipelagoResult>;
  saveSeungbong?(expected: SeungbongExpected, action: SeungbongAction, pin?: PinCheck): Promise<StoreSeungbongResult>;
  clear(): Promise<IjakMemory>;
}

export interface PinCheck { expected: PhotoRecord; tag: string }
export type PhotoWriteInput = Omit<PhotoRecord, 'id' | 'seq' | 'displayTag'>;
export const MAX_PHOTOS = 60;
export interface PhotoPlan {
  generation: number;
  mode: 'add' | 'replace' | 'evict' | 'blocked';
  blockedReason?: 'capacity' | 'schema' | 'pair';
  pairReplace?: string;
  remove: string[];
  /** Stable identities and dependency fingerprints: never approve a different photo or exhibition. */
  identities: string[];
  dependencies: string[];
  cards: number;
  rack: boolean;
  cabin: boolean;
  ijak: boolean;
}
export interface StorePhotoResult {
  ok: boolean;
  photos: PhotoRecord[];
  ijak: IjakMemory;
  soijak: SoijakMemory;
  ijakWritable: boolean;
  soijakWritable: boolean;
  photo?: PhotoRecord;
  replaced?: boolean;
  pairCompleted?: boolean;
  underseaPairCompleted?: boolean;
  stamps?: Stamp[];
}
export interface StoreSoijakResult { ok: boolean; memory: SoijakMemory; writable: boolean }
export interface StoreSoyaResult extends SoyaChangeResult { writable: boolean }
export interface StoreIjakResult { ok: boolean; memory: IjakMemory; writable: boolean }
export interface StoreDeokjeokResult { ok:boolean; memory:DeokjeokMemory; writable:boolean; changed?:boolean; reason?:DeokjeokReason }
function updateDeokjeokRecord(raw:unknown, ijak:unknown, soijak:unknown, photos:PhotoRecord[], expected:DeokjeokMemory, action:DeokjeokAction):StoreDeokjeokResult {
  const common=decodeIjak(ijak),generation=common.memory.generation;
  const decoded=decodeDeokjeok(raw,generation),memory=decoded.memory,writable=decoded.writable && common.writable;
  if(!writable)return {ok:false,memory,writable,reason:'readonly'};
  const result=mergeDeokjeok(memory,expected,action);
  if(!result.ok)return {...result,writable};
  // The source owner must validate new references, in the same transaction.
  // Existing lost sources remain removable instead of preventing unrelated changes.
  if(action.type==='cabin'){
    const invalid=invalidCabinLinks(result.memory.cabin,{photos,ijak,soijak},generation);
    if(invalid.some(key=>!sameDeokjeokValue(result.memory.cabin[key as keyof typeof memory.cabin], memory.cabin[key as keyof typeof memory.cabin])))return {ok:false,memory,writable,reason:'missing'};
  }
  // No Seungbong owner records in this baseline: never synthesize a new stitch.
  if(action.type==='saveFlag' && action.design.stitchRef && !memory.flags.some(f=>sameDeokjeokValue(f.stitchRef,action.design.stitchRef)))return {ok:false,memory,writable,reason:'missing'};
  return {...result,writable,changed:result.memory.version!==memory.version};
}
export interface StoreSeungbongResult { ok: boolean; memory: SeungbongMemory; writable: boolean; status: SeungbongStatus }
function changeSound(
  raw: unknown, ijakRaw: unknown, soijakRaw: unknown, expected: SeungbongExpected, action: SeungbongAction,
  photos: readonly PhotoRecord[], pin?: PinCheck,
): { result: StoreSeungbongResult; pinned?: PhotoRecord } {
  const decodedIjak = decodeIjak(ijakRaw);
  const ijak = decodedIjak.memory;
  const { memory, writable: decodedWritable } = decodeSeungbong(raw, ijak.generation);
  const writable = decodedWritable && decodedIjak.writable;
  const fail = (status: SeungbongStatus) => ({ result: { ok: false, memory, writable, status } });
  if (memory.generation !== expected.generation) return fail('generation');
  if (!writable) return fail('readonly');
  const changed = applySeungbong(memory, expected, action);
  if (changed.status !== 'saved' && changed.status !== 'unchanged') return fail(changed.status);
  let pinned: PhotoRecord | undefined;
  // 새 참조만 검사한다. 변경·삭제된 기존 원본은 그대로 보존하고 표시 때 기본 그림을 보여 준다.
  if (action.type === 'edit') {
    const current = memory.cards.find(c => c.id === action.id);
    const cover = JSON.stringify(current?.cover) === JSON.stringify(action.cover) ? undefined : action.cover;
    if (cover?.kind === 'pinned' || cover?.kind === 'slot') {
      // Match the surface-photo collection exposed by the Seungbong editor.
      // Undersea comparison frames are a separate owner and are not silently substituted.
      const surfacePhotos = photos.filter(p => !p.undersea);
      if (!resolveSoundPhoto(cover, surfacePhotos)) {
        if (cover.kind !== 'pinned' || !pin || pin.tag !== cover.tag || pin.expected.id !== cover.id) return fail('invalid');
        pinned = matchingPin(surfacePhotos.find(p => p.id === cover.id), pin) ?? undefined;
        if (!pinned) return fail('invalid');
      }
    }
    if (cover?.kind === 'soijak' && (cover.generation !== ijak.generation || !resolveSoijakCover(cover, soijakRaw))) return fail('invalid');
    if (action.greetingRef && JSON.stringify(current?.greetingRef) !== JSON.stringify(action.greetingRef) && !resolveSoundGreeting(action.greetingRef, ijak)) return fail('invalid');
  }
  return { result: { ok: true, memory: changed.memory, writable, status: changed.status }, pinned };
}
export class StaleJournalError extends Error {}
function checkGeneration(raw: unknown, generation: number | undefined): void {
  if (generation !== undefined && decodeIjak(raw).memory.generation !== generation) throw new StaleJournalError(JOURNAL_T.staleGeneration);
}
/** 새 촬영에는 항상 새로운 표식이 붙는다. 구버전 사진만 고정할 때 표식을 보강한다. */
function matchingPin(actual: PhotoRecord | undefined, check: PinCheck): PhotoRecord | null {
  if (!actual || actual.id !== check.expected.id) return null;
  if (actual.displayTag) return actual.displayTag === check.tag ? actual : null;
  const old = check.expected;
  if (old.displayTag || actual.seq !== old.seq || actual.vp !== old.vp || actual.slot !== old.slot ||
      actual.clock !== old.clock || actual.t !== old.t || actual.level !== old.level ||
      actual.poseVersion !== old.poseVersion || !sameUnderseaMeta(actual.undersea,old.undersea) || actual.blob.size !== old.blob.size || actual.blob.type !== old.blob.type) return null;
  return { ...actual, displayTag: check.tag };
}


/** Fixed reference losses are repaired together with the photo mutation, without incrementing card revisions. */
function normalizeIjakPhotos(memory: IjakMemory, photos: readonly PhotoRecord[]): IjakMemory {
  const next = cloneIjak(memory);
  for (const k of ['left','right'] as const) {
    const ref = next.display[k];
    if (ref.kind === 'pinned' && !photos.some(p=>p.id===ref.id && p.displayTag===ref.tag))
      next.display[k] = { kind:'sketch', tide:k==='left'?'high':'low' };
  }
  return sameSoijak(next,memory) ? memory : next;
}
function identity(p: PhotoRecord): string {
  return JSON.stringify([p.id,p.displayTag,p.seq,p.vp,p.slot,p.clock,p.t,p.level,p.poseVersion,p.undersea,p.blob.size,p.blob.type]);
}
export function planPhotoWrite(input: PhotoWriteInput, photos: readonly PhotoRecord[], ijak: IjakMemory, soijak: SoijakMemory,
  writable = true): PhotoPlan {
  const mark = input.undersea;
  const valid = !mark || (input.slot==='free' && input.vp==='' && validUnderseaMeta(mark) && validPairLevel(mark,input.level));
  const pairPhotos = photos.filter(p=>validUnderseaMeta(p.undersea));
  const samePair = mark && valid ? pairPhotos.filter(p=>p.undersea!.mark.id===mark.mark.id) : [];
  const first = samePair.find(p=>p.undersea!.phase==='submerged');
  const pairInvalid = !valid || !!mark && ((first && !samePairPose(first.undersea!.mark,mark.mark)) ||
    (mark.phase==='exposed' && !first));
  const removal = mark ? samePair.filter(p=>p.undersea!.phase===mark.phase) : input.slot==='free' ? [] :
    photos.filter(p=>!p.undersea&&p.vp===input.vp&&p.slot===input.slot);
  let pairReplace: string|undefined;
  let mode: PhotoPlan['mode'] = removal.length ? 'replace':'add';
  let blockedReason: PhotoPlan['blockedReason'];
  if (pairInvalid) {mode='blocked';blockedReason='pair';}
  else if(mark && !samePair.length) {
    const oldest=pairPhotos.slice().sort((a,b)=>a.seq-b.seq).map(p=>p.undersea!.mark.id);
    if(new Set(oldest).size>=UNDERSEA_PAIR_LIMIT){
      pairReplace=oldest[0];removal.push(...pairPhotos.filter(p=>p.undersea!.mark.id===pairReplace));mode='replace';
    }
  }
  if (mode!=='blocked' && photos.length-removal.length >= MAX_PHOTOS) {
    const free = photos.filter(p=>p.slot==='free'&&!p.undersea&&!removal.some(r=>r.id===p.id)).sort((a,b)=>a.seq-b.seq);
    const count = photos.length-removal.length-MAX_PHOTOS+1;
    if (free.length < count) { mode = 'blocked'; blockedReason='capacity'; }
    else { mode = 'evict'; removal.push(...free.slice(0,count)); }
  }
  if (removal.length && !writable) { mode = 'blocked'; blockedReason='schema'; }
  const matches = (ref: {kind:string;id?:string;tag?:string;vp?:string;slot?:string}): boolean =>
    ref.kind==='pinned' ? removal.some(p=>p.id===ref.id && p.displayTag===ref.tag) :
      ref.kind==='slot' ? removal.some(p=>p.vp===ref.vp && p.slot===ref.slot) : false;
  const deps: string[] = [];
  const affected = new Set<string>();
  let ijakImpact = false, rack = false, cabin = false;
  for (const k of ['left','right'] as const) {
    if (matches(ijak.display[k])) { ijakImpact=true; deps.push(JSON.stringify(['ijak',k,ijak.display[k]])); }
  }
  for (const card of soijak.cards) for (const f of ['A','B'] as const) {
    if (!matches(card[f].source)) continue;
    affected.add(card.id);
    deps.push(JSON.stringify([card.id,f,card[f].source]));
    for (const k of ['rack','cabin'] as const) {
      const display = soijak.placements[k];
      if (display?.cardId===card.id && (display.face==='cover' ? card.cover : display.face)===f) {
        if(k==='rack') rack=true; else cabin=true;
        deps.push(JSON.stringify([k,card.id,f,display]));
      }
    }
  }
  return { generation: ijak.generation, mode, ...(blockedReason ? {blockedReason} : {}), ...(pairReplace ? {pairReplace} : {}), remove:removal.map(p=>p.id).sort(),
    identities:removal.map(identity).sort(), dependencies:deps.sort(), cards:affected.size, ijak:ijakImpact, rack,cabin };
}
function photoMutation(input: PhotoWriteInput, expected: PhotoPlan, photos: PhotoRecord[], rawIjak:unknown, rawSoijak:unknown, tag:string): StorePhotoResult {
  const a = decodeIjak(rawIjak), b = decodeSoijak(rawSoijak,a.memory.generation);
  const base = { photos, ijak:a.memory, soijak:b.memory, ijakWritable:a.writable, soijakWritable:b.writable };
  const plan = planPhotoWrite(input,photos,a.memory,b.memory,a.writable&&b.writable);
  if (!sameSoijak(plan,expected) || plan.mode==='blocked') return { ok:false,...base };
  const seq = Math.max(0,...photos.map(p=>p.seq)) + 1;
  if (!Number.isSafeInteger(seq)) return { ok:false,...base };
  const photo: PhotoRecord = { ...input, id:'p'+seq, seq, displayTag:tag };
  const newPhotos = photos.filter(p=>!plan.remove.includes(p.id));
  newPhotos.push(photo);
  if (newPhotos.length>MAX_PHOTOS) return { ok:false,...base };
  const nextIjak = plan.remove.length ? normalizeIjakPhotos(a.memory,newPhotos) : a.memory;
  const nextSoijak = plan.remove.length ? normalizeSoijakPhotos(b.memory,newPhotos) : b.memory;
  if (a.writable && !sameSoijak(nextIjak,a.memory)) nextIjak.version++;
  if (b.writable && !sameSoijak(nextSoijak,b.memory)) nextSoijak.version++;
  const had = input.slot!=='free' && photos.some(p=>p.vp===input.vp && p.slot==='low') && photos.some(p=>p.vp===input.vp && p.slot==='high');
  const has = input.slot!=='free' && newPhotos.some(p=>p.vp===input.vp && p.slot==='low') && newPhotos.some(p=>p.vp===input.vp && p.slot==='high');
  const meta=input.undersea;
  const complete=!!meta && meta.phase==='exposed' && !photos.some(p=>p.undersea?.mark.id===meta.mark.id && p.undersea.phase==='exposed');
  const candidateStamps:Stamp[]=meta?[{id:UNDERSEA_FIRST_STAMP,title:UT.stampFirst,clock:input.clock,level:input.level},
    ...(complete?[{id:UNDERSEA_PAIR_STAMP,title:UT.stampPair,clock:input.clock,level:input.level}]:[])]:[];
  return { ok:true, ...base, photos:newPhotos, ijak: a.writable?nextIjak:a.memory, soijak:b.writable?nextSoijak:b.memory, photo,
    replaced:plan.mode==='replace', pairCompleted:!had&&has, ...(meta?{underseaPairCompleted:complete,stamps:candidateStamps}: {}) };
}
function prepareSoijak(raw:unknown, rawIjak:unknown, photos:PhotoRecord[], expected:SoijakMemory, desired:SoijakMemory, pins:readonly PinCheck[], repair:boolean) {
  const { memory,writable } = decodeSoijak(raw,decodeIjak(rawIjak).memory.generation);
  const reject = { ok:false, memory,writable, records:[] as PhotoRecord[] };
  if (!writable || expected.generation!==memory.generation) return reject;
  if (repair) {
    const next = normalizeSoijakPhotos(memory,photos);
    if (next!==memory) next.version++;
    return { ok:true,memory:next,writable,records:[] as PhotoRecord[] };
  }
  const next = mergeSoijak(memory,expected,desired);
  const records = pins.map(pin=>matchingPin(photos.find(p=>p.id===pin.expected.id),pin));
  if (!next || records.some(p=>!p)) return reject;
  const actualPhotos = photos.map(p=>records.find(x=>x?.id===p.id) ?? p);
  for (const c of next.cards) for (const f of ['A','B'] as const) {
    const ref = c[f].source;
    if(ref.kind==='pinned' && !actualPhotos.some(p=>p.id===ref.id && p.displayTag===ref.tag)) return reject;
  }
  // Delivery must also agree with the photos at commit time; a slot recapture can
  // alter the eligible template without changing the player's card revision.
  const oldMail = [...memory.letters,...(memory.pendingLetter?[memory.pendingLetter]:[])];
  const newMail = [...next.letters,...(next.pendingLetter?[next.pendingLetter]:[])];
  for (const previous of oldMail) {
    const updated = newMail.find(x=>x.id===previous.id);
    if (!updated) {
      if (!previous.read || memory.pendingLetter?.id===previous.id) return reject;
    } else if (updated.cardId!==previous.cardId || updated.revision!==previous.revision || updated.template!==previous.template ||
      updated.bookmark!==previous.bookmark || (previous.read&&!updated.read) || (previous.introSeen&&!updated.introSeen)) return reject;
  }
  for (const card of next.cards) {
    const before=memory.cards.find(c=>c.id===card.id);
    if (card.answeredRevision!==(before?.answeredRevision??null)) {
      const letter=newMail.find(l=>l.cardId===card.id && l.revision===card.revision && !oldMail.some(x=>x.id===l.id));
      if (!letter || card.answeredRevision!==card.revision) return reject;
    }
  }
  for (const l of newMail) if (!oldMail.some(x=>x.id===l.id)) {
    const c=next.cards.find(x=>x.id===l.cardId && x.revision===l.revision);
    if (!c || c.answeredRevision!==c.revision || memory.reply?.phase!=='away' ||
      memory.reply.cardId!==c.id || memory.reply.revision!==c.revision ||
      next.reply?.phase!=='delivered' || next.reply.cardId!==c.id || next.reply.revision!==c.revision ||
      l.bookmark!==c.bookmark || l.template!==letterTemplate(c,actualPhotos)) return reject;
  }
  return { ok:true,memory:next,writable,records:records.filter((x):x is PhotoRecord=>x!==null) };
}

/** 저장소가 메모리로만 돌 때 한 번 알리는 안내 */
export const MEMORY_NOTICE = JOURNAL_T.memoryNotice;

/** 메시지에는 내용/사진이 아니라 저장된 세대와 버전만 넣는다. */
function notifyMungap(generation: number, epoch: number, version: number): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(MUNGAP_CHANNEL);
    channel.postMessage({generation, epoch, version});
    channel.close();
  } catch { /* CAS가 늦은 쓰기는 계속 차단한다. */ }
}
function readMungap(raw: unknown, shared: unknown): MungapRead {
  const common = decodeIjak(shared);
  const decoded = decodeMungap(raw, common.memory.generation);
  return { ...decoded, writable: decoded.writable && common.writable };
}
function updateMungap(decoded: MungapRead, expected: MungapMemory, operation: MungapOperation): MungapResult {
  if (!decoded.writable) return { ...decoded, ok: false, reason: 'readOnly' };
  return applyMungapOperation(decoded.memory, expected, operation);
}
function gardenPhotoFor(op:MungapOperation|undefined){
  return op?.action==='setGardenPhoto'&&op.photo!==null ? op.photo : null;
}
function acceptsGardenPhoto(op:MungapOperation|undefined,photo:PhotoRecord|undefined):boolean {
  const ref=gardenPhotoFor(op);
  return ref===null || isGardenPhotoRef(ref)&&!!photo&&photo.slot==='free'&&photo.id===ref.id&&photo.displayTag===ref.tag;
}
function mungapChanged(before: MungapMemory, after: MungapMemory): boolean {
  return before.generation !== after.generation || before.epoch !== after.epoch || before.version !== after.version;
}

function notifyArchipelago(memory:Pick<ArchipelagoMemory,'generation'|'epoch'|'version'>):void {
  if(typeof window==='undefined'||typeof BroadcastChannel==='undefined')return;
  try{const c=new BroadcastChannel(ARCHIPELAGO_CHANNEL);c.postMessage({generation:memory.generation,epoch:memory.epoch,version:memory.version});c.close();}catch{/* next read will verify */}
}
function notifySeonmi(memory:Pick<SeonmiStamp,'generation'|'epoch'|'version'>):void {
  if(typeof window==='undefined'||typeof BroadcastChannel==='undefined')return;
  try{const c=new BroadcastChannel(SEONMI_CHANNEL);c.postMessage({generation:memory.generation,epoch:memory.epoch,version:memory.version});c.close();}catch{/* next read will verify */}
}
function readArchipelago(raw:unknown,shared:unknown,deokjeok:unknown,soya:unknown,mungap:unknown,persisted:boolean,project=true):ArchipelagoRead {
  const common=decodeIjak(shared),g=common.memory.generation;
  const a=decodeArchipelago(raw,g),d=decodeDeokjeok(deokjeok,g),s=decodeSoya(soya,g),m=decodeMungap(mungap,g);
  const read:ArchipelagoRead={...a,writable:a.writable&&common.writable,persisted,
    owners:{deokjeok:d.memory,soya:s.memory,mungap:m.memory},
    ownerWritable:{deokjeok:d.writable&&common.writable,soya:s.writable&&common.writable,mungap:m.writable&&common.writable}};
  if(project){reconcileReferences(read);if(read.writable)selectExisting(read);}
  return read;
}
/** If clients change an island without using the new UI, update only an existing, known
 * archipelago schema; old clients and opaque newer schemas remain usable/read-only. */
function legacyArchipelagoChange(raw:unknown,read:ArchipelagoRead,owner:keyof ArchipelagoRead['owners'],after:ArchipelagoRead['owners'][keyof ArchipelagoRead['owners']],
  op?:MungapOperation):ArchipelagoMemory|undefined {
  if(raw===undefined||!read.writable)return;
  const next=structuredClone(read);
  if(owner==='mungap'){
    next.owners.mungap=after as MungapMemory;
    if(op)reconcileMungap(read,next,op);
  }else if(owner==='deokjeok')next.owners.deokjeok=after as DeokjeokMemory;
  else next.owners.soya=after as SoyaMemory;
  reconcileReferences(next);selectExisting(next);
  if(archEqual(next.memory,read.memory))return;
  next.memory.version++;
  if(!decodeArchipelago(next.memory,next.memory.generation).writable)throw new Error('덕적군도 기록 한도를 초과했습니다.');
  return next.memory;
}
const ARCH_META_KEYS=[ARCHIPELAGO_MEMORY_KEY,IJAK_MEMORY_KEY,DEOKJEOK_MEMORY_KEY,SOYA_MEMORY_KEY,MUNGAP_MEMORY_KEY] as const;
function readArchipelagoMeta(meta:IDBObjectStore,project=true):Promise<ArchipelagoRead>{
  return Promise.all(ARCH_META_KEYS.map(key=>asPromise(meta.get(key)))).then(([raw,shared,dj,sy,mg])=>readArchipelago(raw,shared,dj,sy,mg,true,project));
}

function updateVillageRecord(raw: unknown, ijak: unknown, expected: VillageMemory, action: VillageAction,
  photos: readonly PhotoRecord[] = [], quiz: unknown = null): StoredVillage {
  const common = decodeIjak(ijak);
  const village = decodeVillage(raw, common.memory.generation);
  const writable = common.writable && village.writable;
  if (!writable) return { ok: false, changed: false, writable, memory: village.memory };
  // Check the actual durable evidence in the same transaction as the award.
  if (action.type === 'tellAsk' && village.memory.asks[action.id]?.state === 'accepted') {
    const ask = village.memory.asks[action.id]!;
    let ready = false;
    if (action.id === 'haneul') ready = !!quiz && typeof (quiz as QuizAnswer).ok === 'boolean';
    else if (action.id === 'doyun') ready = !!village.memory.lamp.method;
    else {
      const routeOK = (vp:string) => vp === ask.route || (ask.route==='soijak-lookout'&&vp==='buoy-keunpulan');
      const same = (p:PhotoRecord) => routeOK(p.vp) && p.slot === 'low' && p.level <= -2.4;
      ready = [common.memory.display.left,common.memory.display.right].some(frame =>
        frame.kind === 'slot' ? routeOK(frame.vp) && frame.slot === 'low' && photos.some(p=>p.vp===frame.vp&&same(p)) :
        frame.kind === 'pinned' ? photos.some(p => same(p) && p.id === frame.id && p.displayTag === frame.tag) : false);
    }
    if (!ready) return {ok:false,changed:false,writable,memory:village.memory};
  }
  return { ...mergeVillage(village.memory, expected, action), writable };
}

function applySeamanship(
  raw:unknown, ijak:unknown, delta:SeamanshipDelta, options:SeamanshipOptions, firstRead?:SeamanshipEvidence,
):StoredSeamanship {
  const shared=decodeIjak(ijak);
  const state=decodeSeamanship(raw,shared.memory.generation);
  const generation=(ijak as {generation?:unknown} | undefined)?.generation;
  const writable=state.writable && shared.writable &&
    (generation===undefined || generation===shared.memory.generation);
  if (!writable) return {...unchangedSeamanship(state.memory),writable};
  return {...mergeSeamanship(state.memory,delta,options,firstRead),writable};
}

function nextDeletion(ijak: unknown, village: unknown, seamanship: unknown): IjakMemory {
  const { memory } = decodeIjak(ijak);
  const previous = recordCounter((village as Partial<VillageMemory> | undefined)?.generation);
  const craft = recordCounter((seamanship as {generation?:unknown} | undefined)?.generation);
  const generation=Math.max(previous,memory.generation,craft);
  // Never wrap to zero, since an old page may still possess a generation-zero writer.
  if (generation===Number.MAX_SAFE_INTEGER) throw new StaleJournalError(JOURNAL_T.staleGeneration);
  return clearedIjak({ ...memory, generation });
}

export class MemoryStore implements JournalStore {
  private village: unknown;
  private seamanship: unknown;
  readonly kind = 'memory' as const;
  private stamps = new Map<string, Stamp>();
  private photos = new Map<string, PhotoRecord>();
  private quiz: QuizAnswer | null = null;
  private ijak: unknown;
  private seungbong: unknown;
  private deokjeok: unknown;
  private mungap: unknown;
  private soijak: unknown;
  private soya: unknown;
  private archipelago: unknown;
  private seonmi: unknown;

  async load(): Promise<Saved> {
    return structuredClone({
      stamps: [...this.stamps.values()], photos: [...this.photos.values()], quiz: this.quiz,
      village: this.village, ijak: this.ijak, seungbong: this.seungbong, deokjeok: this.deokjeok, soijak: this.soijak, soya: this.soya,
      seamanship:this.seamanship,
    });
  }
  async loadSeamanship(): Promise<Pick<Saved, 'ijak' | 'seamanship'>> {
    return structuredClone({ijak:this.ijak, seamanship:this.seamanship});
  }
  async putStamp(s: Stamp, generation?: number): Promise<void> {
    checkGeneration(this.ijak, generation);
    this.stamps.set(s.id, { ...s });
  }
  async putPhoto(p: PhotoRecord, generation?: number): Promise<void> {
    checkGeneration(this.ijak, generation);
    this.photos.set(p.id, p);
  }
  async deletePhoto(id: string, generation?: number): Promise<void> {
    checkGeneration(this.ijak, generation);
    this.photos.delete(id);
  }
  async setQuiz(q: QuizAnswer, generation?: number): Promise<void> {
    checkGeneration(this.ijak, generation);
    this.quiz = { ...q };
  }
  async saveSeamanship(delta:SeamanshipDelta, options:SeamanshipOptions, reconcile=false):Promise<StoredSeamanship> {
    const evidence=reconcile ? seamanshipEvidence([...this.stamps.values()], [...this.photos.values()]) : undefined;
    const result=applySeamanship(this.seamanship,this.ijak,delta,options,evidence);
    if (result.changed) this.seamanship=structuredClone(result.memory);
    return result;
  }
  async saveVillage(expected: VillageMemory, action: VillageAction): Promise<StoredVillage> {
    const result = updateVillageRecord(this.village, this.ijak, expected, action, [...this.photos.values()], this.quiz);
    if (result.changed) {
      this.village = cloneVillage(result.memory);
      if (result.stamp) this.stamps.set(result.stamp.id, { ...result.stamp });
    } else if (result.ok && actionStampId(action)) {
      result.stamp = structuredClone(this.stamps.get(actionStampId(action)!));
    }
    return result;
  }
  async saveIjak(expected: IjakMemory, changes: IjakChanges, pins: readonly PinCheck[]): Promise<StoreIjakResult> {
    const { memory, writable } = decodeIjak(this.ijak);
    const next = writable ? mergeIjak(memory, expected, changes) : null;
    if (!next) return { ok: false, memory, writable };
    const records = pins.map(pin => matchingPin(this.photos.get(pin.expected.id), pin));
    if (records.some(p => !p)) return { ok: false, memory, writable };
    for (const p of records) if (p) this.photos.set(p.id, p);
    this.ijak = cloneIjak(next);
    return { ok: true, memory: next, writable };
  }
  async saveDeokjeok(expected:DeokjeokMemory,action:DeokjeokAction):Promise<StoreDeokjeokResult>{
    const result=updateDeokjeokRecord(this.deokjeok,this.ijak,this.soijak,[...this.photos.values()],expected,action);
    if(result.ok&&result.changed){
      const a=this.archipelago===undefined?undefined:legacyArchipelagoChange(this.archipelago,this.archipelagoRead(false),'deokjeok',result.memory);
      if(a)this.archipelago=a;
      this.deokjeok=cloneDeokjeok(result.memory);
    }
    return result;
  }
  async loadMungap(): Promise<MungapRead> { return readMungap(this.mungap, this.ijak); }
  async saveMungap(expected: MungapMemory, operation: MungapOperation): Promise<MungapResult> {
    // 메모리 모드도 단일 동기 구간에서 검증하고 불변 스냅샷을 남긴다.
    const decoded = readMungap(this.mungap, this.ijak);
    const photo=gardenPhotoFor(operation);
    if(decoded.writable&&!acceptsGardenPhoto(operation,isGardenPhotoRef(photo)?this.photos.get(photo.id):undefined))
      return {...decoded,ok:false,reason:'ineligible'};
    const result = updateMungap(decoded, expected, operation);
    if(result.ok&&mungapChanged(decoded.memory,result.memory)){
      const a=this.archipelago===undefined?undefined:legacyArchipelagoChange(this.archipelago,this.archipelagoRead(false),'mungap',result.memory,operation);
      if(a)this.archipelago=a;
      this.mungap=structuredClone(result.memory);
    }
    return result;
  }
  async saveSoijak(expected: SoijakMemory, desired: SoijakMemory, pins: readonly PinCheck[], repair = false): Promise<StoreSoijakResult> {
    const result = prepareSoijak(this.soijak,this.ijak,[...this.photos.values()],expected,desired,pins,repair);
    if (result.ok) {
      const photos = new Map(this.photos);
      for (const p of result.records) photos.set(p.id,p);
      this.photos = photos;
      this.soijak = cloneSoijak(result.memory);
    }
    return result;
  }
  async writePhotoAtomic(input: PhotoWriteInput, plan: PhotoPlan, tag: string): Promise<StorePhotoResult> {
    const result = photoMutation(input,plan,[...this.photos.values()],this.ijak,this.soijak,tag);
    if (result.ok) {
      const photos = new Map(result.photos.map(p=>[p.id,p]));
      if (result.ijakWritable && !sameSoijak(decodeIjak(this.ijak).memory,result.ijak)) this.ijak = cloneIjak(result.ijak);
      if (result.soijakWritable && !sameSoijak(decodeSoijak(this.soijak,result.ijak.generation).memory,result.soijak)) this.soijak = cloneSoijak(result.soijak);
      this.photos = photos;
      if(result.stamps){result.stamps=result.stamps.filter(s=>!this.stamps.has(s.id));for(const s of result.stamps)this.stamps.set(s.id,{...s});}
    }
    return result;
  }
  async loadSoya(): Promise<DecodedSoya> {
    return decodeSoya(this.soya, decodeIjak(this.ijak).memory.generation);
  }
  async saveSoya(expected: SoyaMemory, mutation: SoyaMutation): Promise<StoreSoyaResult> {
    // 메모리 모드도 DB와 동일한 세대·버전 규칙을 쓴다(이 동기 구간에는 await가 없다).
    const decoded = decodeSoya(this.soya, decodeIjak(this.ijak).memory.generation);
    const change = decoded.writable ? applySoya(decoded.memory, expected, mutation) :
      { status: 'readonly' as const, memory: decoded.memory, changed: false };
    if(change.changed){
      const a=this.archipelago===undefined?undefined:legacyArchipelagoChange(this.archipelago,this.archipelagoRead(false),'soya',change.memory);
      if(a)this.archipelago=a;
      this.soya=structuredClone(change.memory);
    }
    return { ...change, writable: decoded.writable };
  }
  private seonmiRead():SeonmiRead{
    const shared=decodeIjak(this.ijak),read=decodeSeonmi(this.seonmi,shared.memory.generation,false);
    return {...read,writable:read.writable&&shared.writable,sources:sourceChoices(this.ijak,this.soijak,this.soya,this.mungap,[...this.photos.values()])};
  }
  async loadSeonmi():Promise<SeonmiRead>{return this.seonmiRead();}
  async saveSeonmi(expected:SeonmiStamp,operation:SeonmiOperation):Promise<SeonmiResult>{
    const result=applySeonmi(this.seonmiRead(),expected,operation);
    if(result.ok&&result.changed)this.seonmi=structuredClone(result.memory);
    return result;
  }
  private archipelagoRead(project=true):ArchipelagoRead{return readArchipelago(this.archipelago,this.ijak,this.deokjeok,this.soya,this.mungap,false,project)}
  async loadArchipelago():Promise<ArchipelagoRead>{return this.archipelagoRead()}
  async saveArchipelago(expected:ArchipelagoMemory,operation:ArchipelagoOperation):Promise<ArchipelagoResult>{
    const current=this.archipelagoRead(),op=operation.action==='mungap'?operation.operation:undefined,photo=gardenPhotoFor(op);
    if(!acceptsGardenPhoto(op,isGardenPhotoRef(photo)?this.photos.get(photo.id):undefined))return {...current,ok:false,reason:'missing'};
    const result=applyArchipelago(current,expected,operation);
    if(result.ok&&result.changed){
      // No await between validation and installation; identical to one meta transaction.
      this.archipelago=structuredClone(result.memory);
      if(mungapChanged(current.owners.mungap,result.owners.mungap))this.mungap=structuredClone(result.owners.mungap);
    }
    return result;
  }
  async saveSeungbong(expected: SeungbongExpected, action: SeungbongAction, pin?: PinCheck): Promise<StoreSeungbongResult> {
    const { result, pinned } = changeSound(this.seungbong, this.ijak, this.soijak, expected, action, [...this.photos.values()], pin);
    if (result.ok && result.status === 'saved') {
      if (pinned) this.photos.set(pinned.id, pinned);
      this.seungbong = cloneSeungbong(result.memory);
    }
    return result;
  }
  async clear(): Promise<IjakMemory> {
    const next = nextDeletion(this.ijak, this.village, this.seamanship);
    this.deokjeok=undefined;
    this.archipelago=undefined;
    this.seonmi=undefined;
    this.soya = undefined;
    this.stamps.clear();
    this.photos.clear();
    this.quiz = null;
    this.mungap = undefined;
    this.seamanship = emptySeamanship(next.generation,true);
    this.village = emptyVillage(next.generation);
    this.seungbong = undefined;
    this.ijak = cloneIjak(next);
    this.soijak = emptySoijak(next.generation);
    return next;
  }
}

const DB_NAME = 'iiv-journal';
const DB_VERSION = 1;
const S_STAMPS = 'stamps';
const S_PHOTOS = 'photos';
const S_META = 'meta';

const asPromise = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB 요청 실패'));
  });

const txDone = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 저장 실패'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 저장 취소'));
  });

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(DB_NAME, DB_VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    let settled = false;
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(S_STAMPS)) db.createObjectStore(S_STAMPS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(S_PHOTOS)) db.createObjectStore(S_PHOTOS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(S_META)) db.createObjectStore(S_META, { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      reject(req.error ?? new Error('IndexedDB를 열지 못했습니다'));
    };
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error('IndexedDB가 막혀 있습니다'));
    };
  });
}

class IdbStore implements JournalStore {
  readonly kind = 'idb' as const;
  constructor(private readonly db: IDBDatabase) {}

  private async write(store: string, fn: (s: IDBObjectStore) => void, generation?: number): Promise<void> {
    const tx = this.db.transaction(store === S_META ? [S_META] : [store, S_META], 'readwrite');
    const done = txDone(tx);
    try {
      if (generation !== undefined) {
        const raw = await asPromise(tx.objectStore(S_META).get(IJAK_MEMORY_KEY));
        checkGeneration(raw, generation);
      }
      fn(tx.objectStore(store));
      await done;
    } catch (e) {
      try { tx.abort(); } catch { /* 이미 종료 */ }
      await done.catch(() => {});
      throw e;
    }
  }

  async load(): Promise<Saved> {
    const tx = this.db.transaction([S_STAMPS, S_PHOTOS, S_META], 'readonly');
    const [stamps, photos, quiz, ijak, seungbong, deokjeok, soijak, soya, village, seamanship] = await Promise.all([
      asPromise(tx.objectStore(S_STAMPS).getAll() as IDBRequest<Stamp[]>),
      asPromise(tx.objectStore(S_PHOTOS).getAll() as IDBRequest<PhotoRecord[]>),
      asPromise(tx.objectStore(S_META).get('quiz') as IDBRequest<{ key: string; ok: boolean; pick: string } | undefined>),
      asPromise(tx.objectStore(S_META).get(IJAK_MEMORY_KEY)),
      asPromise(tx.objectStore(S_META).get(SEUNGBONG_MEMORY_KEY)),
      asPromise(tx.objectStore(S_META).get(DEOKJEOK_MEMORY_KEY)),
      asPromise(tx.objectStore(S_META).get(SOIJAK_MEMORY_KEY)),
      asPromise(tx.objectStore(S_META).get(SOYA_MEMORY_KEY)),
      asPromise(tx.objectStore(S_META).get(VILLAGE_MEMORY_KEY)),
      asPromise(tx.objectStore(S_META).get(SEAMANSHIP_MEMORY_KEY)),
    ]);
    return { stamps, photos, quiz: quiz ? { ok: quiz.ok, pick: quiz.pick } : null, ijak, seungbong, deokjeok, soijak, soya, village, seamanship };
  }
  async loadSeamanship(): Promise<Pick<Saved, 'ijak' | 'seamanship'>> {
    const meta=this.db.transaction(S_META,'readonly').objectStore(S_META);
    const [ijak,seamanship]=await Promise.all([
      asPromise(meta.get(IJAK_MEMORY_KEY)),asPromise(meta.get(SEAMANSHIP_MEMORY_KEY)),
    ]);
    return {ijak,seamanship};
  }
  putStamp(s: Stamp, generation?: number): Promise<void> {
    return this.write(S_STAMPS, (st) => void st.put(s), generation);
  }
  putPhoto(p: PhotoRecord, generation?: number): Promise<void> {
    return this.write(S_PHOTOS, (st) => void st.put(p), generation);
  }
  deletePhoto(id: string, generation?: number): Promise<void> {
    return this.write(S_PHOTOS, (st) => void st.delete(id), generation);
  }
  setQuiz(q: QuizAnswer, generation?: number): Promise<void> {
    return this.write(S_META, (st) => void st.put({ key: 'quiz', ok: q.ok, pick: q.pick }), generation);
  }
  async saveSeamanship(delta:SeamanshipDelta, options:SeamanshipOptions, reconcile=false):Promise<StoredSeamanship> {
    // Only a first-use reconciliation reads photos. The generation, original
    // evidence and new "reconciled" bit belong to the same atomic transaction.
    const tx=this.db.transaction(reconcile ? [S_META,S_STAMPS,S_PHOTOS] : [S_META], 'readwrite');
    const done=txDone(tx), meta=tx.objectStore(S_META);
    try {
      const [raw,ijak]=await Promise.all([asPromise(meta.get(SEAMANSHIP_MEMORY_KEY)),asPromise(meta.get(IJAK_MEMORY_KEY))]);
      let evidence: SeamanshipEvidence|undefined;
      if (reconcile) {
        if (raw?.reconciled === true) evidence={road:false,pair:false};
        else {
          const [road,photos]=await Promise.all([
            asPromise(tx.objectStore(S_STAMPS).get('road-found') as IDBRequest<Stamp|undefined>),
            asPromise(tx.objectStore(S_PHOTOS).getAll() as IDBRequest<PhotoRecord[]>),
          ]);
          evidence=seamanshipEvidence(road ? [road] : [],photos);
        }
      }
      const result=applySeamanship(raw,ijak,delta,options,evidence);
      if (result.changed) meta.put({key:SEAMANSHIP_MEMORY_KEY,...result.memory});
      await done;
      return result;
    } catch (error) {
      try { tx.abort(); } catch { /* transaction ended */ }
      await done.catch(()=>{});
      throw error;
    }
  }
  async saveVillage(expected: VillageMemory, action: VillageAction): Promise<StoredVillage> {
    const tx = this.db.transaction(action.type==='tellAsk' ? [S_META,S_STAMPS,S_PHOTOS] : [S_META,S_STAMPS], 'readwrite');
    const done = txDone(tx), meta = tx.objectStore(S_META), stamps = tx.objectStore(S_STAMPS);
    try {
      const [raw, ijak, photos, quiz] = await Promise.all([
        asPromise(meta.get(VILLAGE_MEMORY_KEY)), asPromise(meta.get(IJAK_MEMORY_KEY)),
        action.type==='tellAsk' && action.id==='yeonok' ? asPromise(tx.objectStore(S_PHOTOS).getAll() as IDBRequest<PhotoRecord[]>) : Promise.resolve([]),
        action.type==='tellAsk' && action.id==='haneul' ? asPromise(meta.get('quiz')) : Promise.resolve(null),
      ]);
      const result = updateVillageRecord(raw, ijak, expected, action, photos, quiz);
      if (result.changed) {
        meta.put({ key: VILLAGE_MEMORY_KEY, ...villageStorageRecord(result.memory) });
        if (result.stamp) stamps.put(result.stamp);
      } else if (result.ok && actionStampId(action)) {
        result.stamp = await asPromise(stamps.get(actionStampId(action)!));
      }
      await done;
      return result;
    } catch (error) {
      try { tx.abort(); } catch { /* transaction ended */ }
      await done.catch(() => {});
      throw error;
    }
  }
  async saveIjak(expected: IjakMemory, changes: IjakChanges, pins: readonly PinCheck[]): Promise<StoreIjakResult> {
    // 사진 표시의 확인과 구버전 표식 보강, 버전 비교, 메타 쓰기를 한 트랜잭션으로 완료한다.
    const tx = this.db.transaction([S_META, S_PHOTOS], 'readwrite');
    const done = txDone(tx);
    const meta = tx.objectStore(S_META), photos = tx.objectStore(S_PHOTOS);
    try {
      const [raw, ...existing] = await Promise.all([
        asPromise(meta.get(IJAK_MEMORY_KEY)),
        ...pins.map(pin => asPromise(photos.get(pin.expected.id) as IDBRequest<PhotoRecord | undefined>)),
      ]);
      const { memory, writable } = decodeIjak(raw);
      const next = writable ? mergeIjak(memory, expected, changes) : null;
      const records = pins.map((pin, i) => matchingPin(existing[i], pin));
      if (!next || records.some(p => !p)) {
        await done;
        return { ok: false, memory, writable };
      }
      for (const p of records) if (p) photos.put(p);
      meta.put({ key: IJAK_MEMORY_KEY, ...next });
      await done;
      return { ok: true, memory: next, writable };
    } catch (e) {
      try { tx.abort(); } catch { /* 이미 종료 */ }
      await done.catch(() => {});
      throw e;
    }
  }
  async saveDeokjeok(expected:DeokjeokMemory,action:DeokjeokAction):Promise<StoreDeokjeokResult>{
    const tx=this.db.transaction([S_META,S_PHOTOS],'readwrite'),done=txDone(tx),meta=tx.objectStore(S_META);
    try {
      const [raw,ijak,soijak,photos]=await Promise.all([
        asPromise(meta.get(DEOKJEOK_MEMORY_KEY)),asPromise(meta.get(IJAK_MEMORY_KEY)),
        action.type==='cabin'?asPromise(meta.get(SOIJAK_MEMORY_KEY)):Promise.resolve(undefined),
        action.type==='cabin'?asPromise(tx.objectStore(S_PHOTOS).getAll() as IDBRequest<PhotoRecord[]>):Promise.resolve([] as PhotoRecord[]),
      ]);
      const result=updateDeokjeokRecord(raw,ijak,soijak,photos,expected,action);
      let arch:ArchipelagoMemory|undefined;
      if(result.ok&&result.changed){
        const a=await asPromise(meta.get(ARCHIPELAGO_MEMORY_KEY));
        if(a!==undefined){
          const [s,m]=await Promise.all([asPromise(meta.get(SOYA_MEMORY_KEY)),asPromise(meta.get(MUNGAP_MEMORY_KEY))]);
          arch=legacyArchipelagoChange(a,readArchipelago(a,ijak,raw,s,m,true,false),'deokjeok',result.memory);
        }
        if(arch)meta.put(arch);
        meta.put({key:DEOKJEOK_MEMORY_KEY,...result.memory});
      }
      await done;if(arch)notifyArchipelago(arch);return result;
    }catch(e){
      try{tx.abort();}catch{/* already complete */}
      await done.catch(()=>{});throw e;
    }
  }
  async loadMungap(): Promise<MungapRead> {
    const tx = this.db.transaction(S_META, 'readonly');
    const done = txDone(tx);
    const meta = tx.objectStore(S_META);
    try {
      const [raw, shared] = await Promise.all([asPromise(meta.get(MUNGAP_MEMORY_KEY)), asPromise(meta.get(IJAK_MEMORY_KEY))]);
      await done;
      return readMungap(raw, shared);
    } catch (e) { await done.catch(() => {}); throw e; }
  }
  async saveMungap(expected: MungapMemory, operation: MungapOperation): Promise<MungapResult> {
    // 공통 세대·초기화·수정 번호·소비/발급·요청 장부의 검증과 쓰기가 한 거래다.
    const ref=gardenPhotoFor(operation);
    const tx = this.db.transaction(ref?[S_META,S_PHOTOS]:S_META, 'readwrite');
    const done = txDone(tx);
    const meta = tx.objectStore(S_META);
    try {
      const [raw, shared] = await Promise.all([asPromise(meta.get(MUNGAP_MEMORY_KEY)), asPromise(meta.get(IJAK_MEMORY_KEY))]);
      const decoded = readMungap(raw,shared);
      const photo=isGardenPhotoRef(ref)?await asPromise(tx.objectStore(S_PHOTOS).get(ref.id) as IDBRequest<PhotoRecord|undefined>):undefined;
      if(decoded.writable&&!acceptsGardenPhoto(operation,photo)){await done;return {...decoded,ok:false,reason:'ineligible'};}
      const result = updateMungap(decoded,expected,operation);
      const changed = result.ok && mungapChanged(decoded.memory,result.memory);
      let arch:ArchipelagoMemory|undefined;
      if(changed){
        const a=await asPromise(meta.get(ARCHIPELAGO_MEMORY_KEY));
        if(a!==undefined){
          const [d,s]=await Promise.all([asPromise(meta.get(DEOKJEOK_MEMORY_KEY)),asPromise(meta.get(SOYA_MEMORY_KEY))]);
          arch=legacyArchipelagoChange(a,readArchipelago(a,shared,d,s,raw,true,false),'mungap',result.memory,operation);
        }
        if(arch)meta.put(arch);
        meta.put(result.memory);
      }
      await done;
      if(changed)notifyMungap(result.memory.generation,result.memory.epoch,result.memory.version);
      if(arch)notifyArchipelago(arch);
      return result;
    } catch (e) {
      try {tx.abort();} catch { /* 이미 종료 */ }
      await done.catch(() => {});
      throw e;
    }
  }
  async loadSoya(): Promise<DecodedSoya> {
    const tx = this.db.transaction(S_META, 'readonly');
    const [raw, ijak] = await Promise.all([
      asPromise(tx.objectStore(S_META).get(SOYA_MEMORY_KEY)),
      asPromise(tx.objectStore(S_META).get(IJAK_MEMORY_KEY)),
    ]);
    return decodeSoya(raw, decodeIjak(ijak).memory.generation);
  }
  async saveSoya(expected: SoyaMemory, mutation: SoyaMutation): Promise<StoreSoyaResult> {
    // 공통 삭제 세대와 소야도 최신판을 같은 meta readwrite 트랜잭션에서 확인한다.
    const tx = this.db.transaction(S_META, 'readwrite');
    const done = txDone(tx), meta = tx.objectStore(S_META);
    try {
      const [raw, ijak] = await Promise.all([
        asPromise(meta.get(SOYA_MEMORY_KEY)),
        asPromise(meta.get(IJAK_MEMORY_KEY)),
      ]);
      const decoded = decodeSoya(raw, decodeIjak(ijak).memory.generation);
      const change = decoded.writable ? applySoya(decoded.memory, expected, mutation) :
        { status: 'readonly' as const, memory: decoded.memory, changed: false };
      let arch:ArchipelagoMemory|undefined;
      if(change.changed){
        const a=await asPromise(meta.get(ARCHIPELAGO_MEMORY_KEY));
        if(a!==undefined){
          const [d,m]=await Promise.all([asPromise(meta.get(DEOKJEOK_MEMORY_KEY)),asPromise(meta.get(MUNGAP_MEMORY_KEY))]);
          arch=legacyArchipelagoChange(a,readArchipelago(a,ijak,d,raw,m,true,false),'soya',change.memory);
        }
        if(arch)meta.put(arch);
        meta.put(change.memory);
      }
      await done;if(arch)notifyArchipelago(arch);
      return { ...change, writable: decoded.writable };
    } catch (e) {
      try { tx.abort(); } catch { /* 이미 종료 */ }
      await done.catch(() => {});
      throw e;
    }
  }

  async saveSeungbong(expected: SeungbongExpected, action: SeungbongAction, pin?: PinCheck): Promise<StoreSeungbongResult> {
    // 세대와 버전·원본 참조·메타 쓰기를 기존 항해록과 같은 트랜잭션에서 처리한다.
    const tx = this.db.transaction([S_META, S_PHOTOS], 'readwrite');
    const done = txDone(tx);
    const meta = tx.objectStore(S_META), photos = tx.objectStore(S_PHOTOS);
    try {
      const [raw, ijakRaw, soijakRaw, records] = await Promise.all([
        asPromise(meta.get(SEUNGBONG_MEMORY_KEY)), asPromise(meta.get(IJAK_MEMORY_KEY)),
        asPromise(meta.get(SOIJAK_MEMORY_KEY)),
        action.type === 'edit' && action.cover && (action.cover.kind === 'pinned' || action.cover.kind === 'slot')
          ? asPromise(photos.getAll() as IDBRequest<PhotoRecord[]>) : Promise.resolve([] as PhotoRecord[]),
      ]);
      const { result, pinned } = changeSound(raw, ijakRaw, soijakRaw, expected, action, records, pin);
      if (result.ok && result.status === 'saved') {
        if (pinned) photos.put(pinned);
        meta.put({ key: SEUNGBONG_MEMORY_KEY, ...result.memory });
      }
      await done;
      return result;
    } catch (e) {
      try { tx.abort(); } catch { /* 이미 종료 */ }
      await done.catch(() => {});
      throw e;
    }
  }
  async saveSoijak(expected: SoijakMemory, desired: SoijakMemory, pins: readonly PinCheck[], repair = false): Promise<StoreSoijakResult> {
    const tx = this.db.transaction([S_META,S_PHOTOS],'readwrite'), done = txDone(tx);
    const meta = tx.objectStore(S_META), photos = tx.objectStore(S_PHOTOS);
    try {
      const [raw, rawIjak, all] = await Promise.all([asPromise(meta.get(SOIJAK_MEMORY_KEY)),asPromise(meta.get(IJAK_MEMORY_KEY)),
        asPromise(photos.getAll() as IDBRequest<PhotoRecord[]>)]);
      const result = prepareSoijak(raw,rawIjak,all,expected,desired,pins,repair);
      if (result.ok) {
        for (const p of result.records) photos.put(p);
        if (!sameSoijak(decodeSoijak(raw,decodeIjak(rawIjak).memory.generation).memory,result.memory)) meta.put(result.memory);
      }
      await done;
      return result;
    } catch(e) {
      try { tx.abort(); } catch { /* already inactive */ }
      await done.catch(()=>{});
      throw e;
    }
  }
  async writePhotoAtomic(input: PhotoWriteInput, plan: PhotoPlan, tag: string): Promise<StorePhotoResult> {
    const tx = this.db.transaction([S_META,S_PHOTOS,S_STAMPS],'readwrite'), done = txDone(tx);
    const meta = tx.objectStore(S_META), photos = tx.objectStore(S_PHOTOS), stamps=tx.objectStore(S_STAMPS);
    try {
      const [rawIjak, rawSoijak, all] = await Promise.all([asPromise(meta.get(IJAK_MEMORY_KEY)),asPromise(meta.get(SOIJAK_MEMORY_KEY)),
        asPromise(photos.getAll() as IDBRequest<PhotoRecord[]>)]);
      const result = photoMutation(input,plan,all,rawIjak,rawSoijak,tag);
      if (result.ok && result.photo) {
        for (const id of plan.remove) photos.delete(id);
        photos.put(result.photo);
        const fresh:Stamp[]=[];
        for(const stamp of result.stamps??[]){if(!await asPromise(stamps.get(stamp.id))){stamps.put(stamp);fresh.push(stamp);}}
        if(result.stamps)result.stamps=fresh;
        if (result.ijakWritable && !sameSoijak(decodeIjak(rawIjak).memory,result.ijak)) meta.put({ key:IJAK_MEMORY_KEY,...result.ijak });
        if (result.soijakWritable && !sameSoijak(decodeSoijak(rawSoijak,result.ijak.generation).memory,result.soijak)) meta.put(result.soijak);
      }
      await done;
      return result;
    } catch(e) {
      try { tx.abort(); } catch { /* already inactive */ }
      await done.catch(()=>{});
      throw e;
    }
  }
  private async readSeonmiMeta(meta:IDBObjectStore,photoStore:IDBObjectStore):Promise<SeonmiRead>{
    const [raw,ijak,soijak,soya,mungap,photos]=await Promise.all([asPromise(meta.get(SEONMI_MEMORY_KEY)),asPromise(meta.get(IJAK_MEMORY_KEY)),
      asPromise(meta.get(SOIJAK_MEMORY_KEY)),asPromise(meta.get(SOYA_MEMORY_KEY)),asPromise(meta.get(MUNGAP_MEMORY_KEY)),asPromise(photoStore.getAll() as IDBRequest<PhotoRecord[]>)]);
    const shared=decodeIjak(ijak),read=decodeSeonmi(raw,shared.memory.generation,true);
    return {...read,writable:read.writable&&shared.writable,sources:sourceChoices(ijak,soijak,soya,mungap,photos)};
  }
  async loadSeonmi():Promise<SeonmiRead>{
    const tx=this.db.transaction([S_META,S_PHOTOS],'readonly'),done=txDone(tx);
    try{const current=await this.readSeonmiMeta(tx.objectStore(S_META),tx.objectStore(S_PHOTOS));await done;return current;}
    catch(e){await done.catch(()=>{});throw e;}
  }
  async saveSeonmi(expected:SeonmiStamp,operation:SeonmiOperation):Promise<SeonmiResult>{
    const tx=this.db.transaction([S_META,S_PHOTOS],'readwrite'),done=txDone(tx),meta=tx.objectStore(S_META);
    try{
      const current=await this.readSeonmiMeta(meta,tx.objectStore(S_PHOTOS)),result=applySeonmi(current,expected,operation);
      if(result.ok&&result.changed)meta.put(result.memory);
      await done;
      if(result.ok&&result.changed)notifySeonmi(result.memory);
      return result;
    }catch(e){try{tx.abort();}catch{/* already complete */}await done.catch(()=>{});throw e;}
  }
  async loadArchipelago():Promise<ArchipelagoRead>{
    const tx=this.db.transaction(S_META,'readonly'),done=txDone(tx);
    try{const result=await readArchipelagoMeta(tx.objectStore(S_META));await done;return result;}
    catch(e){await done.catch(()=>{});throw e;}
  }
  async saveArchipelago(expected:ArchipelagoMemory,operation:ArchipelagoOperation):Promise<ArchipelagoResult>{
    const op=operation.action==='mungap'?operation.operation:undefined,ref=gardenPhotoFor(op);
    const tx=this.db.transaction(ref?[S_META,S_PHOTOS]:S_META,'readwrite'),done=txDone(tx),meta=tx.objectStore(S_META);
    try{
      const current=await readArchipelagoMeta(meta),photo=isGardenPhotoRef(ref)?await asPromise(tx.objectStore(S_PHOTOS).get(ref.id) as IDBRequest<PhotoRecord|undefined>):undefined;
      if(!acceptsGardenPhoto(op,photo)){await done;return {...current,ok:false,reason:'missing'};}
      const result=applyArchipelago(current,expected,operation);
      const changed=result.ok&&result.changed,mungap=changed&&mungapChanged(current.owners.mungap,result.owners.mungap);
      if(changed){
        meta.put(result.memory);
        if(mungap)meta.put(result.owners.mungap);
      }
      await done;
      if(changed)notifyArchipelago(result.memory);
      if(mungap){const m=result.owners.mungap;notifyMungap(m.generation,m.epoch,m.version);}
      return result;
    }catch(e){try{tx.abort();}catch{/* complete */}await done.catch(()=>{});throw e;}
  }
  async clear(): Promise<IjakMemory> {
    const tx = this.db.transaction([S_STAMPS, S_PHOTOS, S_META], 'readwrite');
    const done = txDone(tx);
    const meta = tx.objectStore(S_META);
    try {
      const [ijak, village, seamanship] = await Promise.all([
        asPromise(meta.get(IJAK_MEMORY_KEY)), asPromise(meta.get(VILLAGE_MEMORY_KEY)),
        asPromise(meta.get(SEAMANSHIP_MEMORY_KEY)),
      ]);
      const next = nextDeletion(ijak, village, seamanship);
      tx.objectStore(S_STAMPS).clear();
      tx.objectStore(S_PHOTOS).clear();
      meta.clear();
      // 개인정보가 아닌 삭제 버전만 남겨 다른 탭의 늦은 쓰기를 차단한다.
      meta.put({ key: IJAK_MEMORY_KEY, ...next });
      meta.put({ key: VILLAGE_MEMORY_KEY, ...emptyVillage(next.generation) });
      meta.put({ key: SEAMANSHIP_MEMORY_KEY, ...emptySeamanship(next.generation,true) });
      await done;
      notifyMungap(next.generation, 0, 0);
      notifyArchipelago({generation:next.generation,epoch:0,version:0});
      notifySeonmi({generation:next.generation,epoch:0,version:0});
      return next;
    } catch (e) {
      try { tx.abort(); } catch { /* 이미 종료 */ }
      await done.catch(() => {});
      throw e;
    }
  }
}

/** IndexedDB 저장소를 연다. 못 열면(사생활 보호 모드, 오래된 브라우저) 메모리 저장소를 돌려준다. */
export async function openJournalStore(factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB): Promise<JournalStore> {
  if (!factory) return new MemoryStore();
  try {
    return new IdbStore(await openDb(factory));
  } catch {
    return new MemoryStore();
  }
}

/** data URL(JPEG)을 Blob으로 */
export function dataUrlToBlob(url: string): Blob {
  const i = url.indexOf(',');
  if (i < 0) throw new Error('잘못된 data URL입니다');
  const head = url.slice(0, i);
  const mime = /^data:([^;,]+)/.exec(head)?.[1] ?? 'image/jpeg';
  const bin = atob(url.slice(i + 1));
  const u8 = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
  return new Blob([u8], { type: mime });
}
