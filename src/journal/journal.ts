/**
 * 항해록: 도장, 관측 사진 짝(썰물·밀물), 앨범 사진, 물음 카드 답을 모아 두고 저장소에 맡긴다.
 * 저장이 안 되는 환경에서도 이번 접속 동안은 그대로 쓰이며, 한 번만 안내한다.
 */
import type { StampBook } from './stamps';
import { validUnderseaMeta, sameUnderseaMeta, samePairPose, type UnderseaPhotoMeta } from './undersea-record';
import {
  BASE_SEAMANSHIP, decodeSeamanship, emptySeamanship, mergeSeamanship, seamanshipEvidence, unchangedSeamanship,
  type SeamanshipDelta, type SeamanshipMemory, type SeamanshipOptions, type SeamanshipResult, type StoredSeamanship,
} from './seamanship';
import {
  cloneVillage, decodeVillage, emptyVillage,
  type VillageAction, type VillageMemory, type VillageWriteResult,
} from './record-box';
import { JOURNAL_T } from '../ui/texts';
import { MEMORY_NOTICE, StaleJournalError, type JournalStore, type PhotoRecord, type PhotoSlot, type QuizAnswer, type PinCheck, planPhotoWrite, type PhotoPlan } from './store';
import { clearedIjak, cloneIjak, decodeIjak, defaultIjak, mergeIjak, type IjakChanges, type IjakMemory, type IjakWriteResult } from '../ijak/memory';
import { cloneDeokjeok, decodeDeokjeok, defaultDeokjeok, mergeDeokjeok, type DeokjeokAction, type DeokjeokMemory, type DeokjeokWriteResult, type DeokjeokReason } from '../deokjeok/memory';
import { cloneSoijak, decodeSoijak, emptySoijak, mergeSoijak, normalizeSoijakPhotos, sameSoijak, type SoijakMemory } from '../soijak/memory';
import { availablePhotos, newDisplayTag, normalizeDisplay, proposedTagMatches } from '../ijak/exhibit';
import { SOIJAK_JOURNAL_T } from '../ui/texts';

import { SoyaBook } from '../soya/memory';
import { decodeSoya } from '../soya/book';
import type { ArchipelagoRead,ArchipelagoMemory,ArchipelagoOperation,ArchipelagoResult } from '../archipelago/memory';
import type { SeonmiRead,SeonmiStamp,SeonmiOperation,SeonmiResult } from '../seonmi/model';
import {
  applySeungbong, cloneSeungbong, decodeSeungbong, defaultSeungbong, resolveSoundGreeting, resolveSoundPhoto, resolveSoijakCover,
  type SeungbongAction, type SeungbongExpected, type SeungbongMemory, type SeungbongStatus, type SeungbongWriteResult,
} from '../seungbong/memory';

/** 사진은 모두 합쳐 이 장수까지 저장한다 */
export { MAX_PHOTOS } from './store';

export interface PhotoView extends PhotoRecord {
  /** 화면에 보이는 데 쓰는 주소(blob:) */
  url: string;
}

export interface PhotoInput {
  vp: string;
  slot: PhotoSlot;
  blob: Blob;
  clock: string;
  level: number;
  t: number;
  poseVersion?: 'soijak-v1';
  undersea?: UnderseaPhotoMeta;
}

export type AddResult = { status: 'added'; replaced: boolean; pairCompleted: boolean; underseaPairCompleted?: boolean; photo: PhotoView } | { status: 'full' } | { status: 'cancelled' };

export interface Pair {
  low: PhotoView | null;
  high: PhotoView | null;
}

export class Journal {
  private readonly pairMap = new Map<string, Pair>();
  /** Raw records include any legacy duplicate slots; plans must compare the same set as IndexedDB. */
  private photoRecords: PhotoRecord[] = [];
  /** 앨범 사진: 가장 최근 것이 앞 */
  album: PhotoView[] = [];
  underseaPhotos: PhotoView[] = [];
  underseaPairsEnabled = false;
  get underseaPairs(): {id:string;submerged:PhotoView|null;exposed:PhotoView|null}[] {
    const pairs=new Map<string,{id:string;submerged:PhotoView|null;exposed:PhotoView|null}>();
    for(const p of this.underseaPhotos.slice().sort((a,b)=>a.seq-b.seq)){
      if(!validUnderseaMeta(p.undersea))continue;
      const id=p.undersea.mark.id, entry=pairs.get(id)??{id,submerged:null,exposed:null};
      entry[p.undersea.phase]=p;pairs.set(id,entry);
    }
    return [...pairs.values()].map(p=>p.submerged&&p.exposed&&!samePairPose(p.submerged.undersea!.mark,p.exposed.undersea!.mark)?{...p,exposed:null}:p);
  }
  quiz: QuizAnswer | null = null;
  /** 항해록을 열어 보지 않은 새 기록 수(배지) */
  unseen = 0;
  private unseenFound = false;
  private unseenPhotos = false;
  private unseenNotebook = false;
  private readonly unseenDiary = new Set<string>();
  get firstUnseenTab(): 'diary' | 'found' | 'photos' | 'notebook' {
    if (this.unseenDiary.size) return 'diary';
    if (this.unseenFound) return 'found';
    if (this.unseenPhotos) return 'photos';
    return this.unseenNotebook ? 'notebook' : 'found';
  }
  private resetUnseen():void {
    this.unseen = 0; this.unseenFound = false; this.unseenPhotos = false;
    this.unseenNotebook = false; this.unseenDiary.clear();
  }
  private removeDeletedDiaryEntries(next:SoijakMemory):void {
    for (const id of this.unseenDiary) if (!next.cards.some(card=>card.id===id)) {
      this.unseenDiary.delete(id); this.unseen=Math.max(0,this.unseen-1);
    }
  }
  /** A coalesced notebook notification gets one badge, without displacing an unread photo or stamp. */
  noteNotebookEvidence(): void {
    if(this.clearing)return;
    this.unseenNotebook=true;
    this.unseen++;this.emit();
  }
  private village = emptyVillage();
  private villageCanWrite = true;
  private craft = emptySeamanship();
  private craftCanWrite = true;
  private craftTemporary = false;
  private craftOptions: SeamanshipOptions | undefined;
  private warned = false;
  private writeChain: Promise<void> = Promise.resolve();
  private readonly listeners: Array<() => void> = [];
  private memory: IjakMemory = defaultIjak();
  private memoryWritable = true;
  private djMemory: DeokjeokMemory = defaultDeokjeok();
  private djWritable = true;
  private soijak = emptySoijak();
  private soijakCanWrite = true;
  private soundMemory: SeungbongMemory = defaultSeungbong();
  private soundWritable = true;
  private soundTemporary = false;
  private temporary = false;
  private life = 0;
  private clearing = false;
  private mutation = 0;
  private channel: BroadcastChannel | null = null;
  readonly soyaBook: SoyaBook;

  constructor(
    private readonly store: JournalStore,
    readonly stamps: StampBook,
    private readonly notice: (msg: string) => void,
    private readonly ijakEnabled = true,
    private readonly soijakEnabled = true,
  ) {
    this.soyaBook = new SoyaBook(store, notice);
    stamps.onAdd((s) => {
      if (this.clearing) return;
      this.mutation++;
      this.unseen++;
      this.unseenFound = true;
      const generation = this.memory.generation;
      void this.enqueue(() => this.store.putStamp(s, generation));
      this.emit();
    });
    if (store.kind === 'idb' && typeof window !== 'undefined') {
      window.addEventListener('focus', () => void this.refreshSeungbong());
      if (typeof BroadcastChannel === 'undefined') return;
      try {
        this.channel = new BroadcastChannel('iiv-journal:ijak');
        this.channel.onmessage = e => {
          if (e.data === 'changed' || e.data?.kind === 'seungbong-changed') void this.refreshSeungbong();
          else if (e.data === 'seamanship' && this.seamanshipActive) void this.refreshSeamanship();
        };
      } catch { /* 저장소 CAS가 다른 탭의 중복 쓰기를 계속 막는다. */ }
    }
  }

  get storageKind(): 'idb' | 'memory' {
    return this.store.kind;
  }

  onChange(f: () => void): () => void {
    this.listeners.push(f);
    return () => { const i = this.listeners.indexOf(f); if (i >= 0) this.listeners.splice(i, 1); };
  }
  get villageMemory(): VillageMemory { return cloneVillage(this.village); }
  get villageWritable(): boolean {
    return this.villageCanWrite && this.memoryWritable && !this.clearing && !this.temporary;
  }

  get seamanship(): SeamanshipMemory { return structuredClone(this.craft); }
  get seamanshipGeneration(): number { return this.memory.generation; }
  get seamanshipOptions(): SeamanshipOptions { return {...(this.craftOptions ?? BASE_SEAMANSHIP)}; }
  get seamanshipActive(): boolean { return !!this.craftOptions; }
  get seamanshipTemporary(): boolean { return this.craftTemporary || this.temporary || this.store.kind==='memory'; }
  get seamanshipWritable(): boolean { return this.craftCanWrite && this.memoryWritable && !this.clearing; }

  private readSeamanship(raw:unknown, refresh=false):void {
    const decoded=decodeSeamanship(raw,this.memory.generation);
    if (refresh && this.craft.generation===this.memory.generation && decoded.writable &&
        (this.craftTemporary || this.craft.version>decoded.memory.version)) return;
    this.craft=decoded.memory;
    this.craftCanWrite=decoded.writable;
    this.craftTemporary=false;
  }

  /** Only the enabled Ijak preview calls this after init. Loading a journal in a
   * different region must never start a first-use migration or an event writer. */
  async reconcileSeamanship(options: SeamanshipOptions):Promise<SeamanshipResult> {
    this.craftOptions={...options};
    // An old tab may have just been cleared. Verify a read-only result once,
    // without ever retrying a gameplay event under another generation.
    if (!this.seamanshipWritable && !this.clearing) await this.refreshIjak();
    return this.saveCraft({generation:this.memory.generation},true);
  }

  updateSeamanship(delta:SeamanshipDelta):Promise<SeamanshipResult> {
    return this.saveCraft(structuredClone(delta),false);
  }

  /** A peer's new diary entry needs two small meta rows, never the album blobs.
   * Use the full refresh only for a change affecting the shared journal. */
  async refreshSeamanship():Promise<void> {
    const life=this.life;
    try {
      await this.writeChain;
      if (life!==this.life || this.clearing) return;
      const saved=await this.store.loadSeamanship();
      if (life!==this.life || this.clearing) return;
      const shared=decodeIjak(saved.ijak);
      if (shared.memory.generation!==this.memory.generation || shared.writable!==this.memoryWritable)
        return this.refreshIjak();
      if (this.temporary) return;
      const version=this.craft.version, writable=this.craftCanWrite;
      this.readSeamanship(saved.seamanship,true);
      if (this.craft.version!==version || this.craftCanWrite!==writable) this.emit();
    } catch { /* A focus refresh or the next transaction will retry the read. */ }
  }

  private async saveCraft(request:SeamanshipDelta, reconcile:boolean):Promise<SeamanshipResult> {
    const life=this.life, generation=request.generation, options=this.craftOptions;
    const reject=():SeamanshipResult => ({
      ...unchangedSeamanship(this.seamanship), temporary:this.seamanshipTemporary,
    });
    const active=()=>life===this.life && generation===this.memory.generation &&
      options===this.craftOptions && this.seamanshipWritable;
    if (!options || !active()) return reject();
    this.mutation++;
    const task=this.writeChain.then(async ():Promise<SeamanshipResult>=>{
      if (!active()) return reject();
      const temporary=this.seamanshipTemporary;
      let stored:StoredSeamanship|undefined;
      if (!this.craftTemporary && !this.temporary) {
        try {
          stored=await this.store.saveSeamanship(request,options,reconcile);
        } catch {
          if (!active()) return reject();
          // A write may fail on quota. Keep this session usable without replacing
          // the shared journal or disabling other journal features.
          this.craftTemporary=true;
          this.warnOnce();
        }
      }
      if (!active()) return reject();
      if (!stored) {
        const evidence=reconcile ? seamanshipEvidence(this.stamps.all(),this.photoRecords) : undefined;
        stored={...mergeSeamanship(this.craft,request,options,evidence),writable:true};
      }
      if (stored.memory.generation!==generation) {
        this.resetForGeneration(stored.memory.generation);
        this.craft=stored.memory;
        this.craftCanWrite=stored.writable;
        this.emit();
        void this.refreshIjak();
        return reject();
      }
      const notify=this.craft.version!==stored.memory.version || this.craftCanWrite!==stored.writable;
      this.craftCanWrite=stored.writable;
      this.craft=stored.memory;
      if (notify || stored.changed || temporary!==this.seamanshipTemporary) this.emit();
      if (!stored.ok || !active()) return reject();
      if (stored.changed && !this.seamanshipTemporary) this.announce('seamanship');
      return {ok:true,changed:stored.changed,added:stored.added,promoted:stored.promoted,
        memory:this.seamanship,temporary:this.seamanshipTemporary};
    });
    this.writeChain=task.then(()=>{},()=>{});
    return task;
  }

  async updateVillage(action: VillageAction, expected = this.villageMemory): Promise<VillageWriteResult> {
    const life = this.life, request = structuredClone(action), baseline = cloneVillage(expected);
    const reject = (): VillageWriteResult =>
      ({ ok: false, changed: false, persisted: false, memory: this.villageMemory });
    if (!this.villageWritable || baseline.generation !== this.memory.generation) return reject();
    this.mutation++;
    const task = this.writeChain.then(async (): Promise<VillageWriteResult> => {
      if (life !== this.life || !this.villageWritable) return reject();
      let stored;
      try {
        stored = await this.store.saveVillage(baseline, request);
      } catch {
        // Do not apply either half of a failed visit, even as a provisional stamp.
        if (life === this.life && !this.clearing) void this.refreshIjak();
        return reject();
      }
      if (life !== this.life || this.clearing) return reject();
      if (stored.memory.generation !== this.memory.generation) {
        this.resetForGeneration(stored.memory.generation);
        this.emit();
        void this.refreshIjak();
        return reject();
      }
      this.villageCanWrite = stored.writable;
      const updated = this.village.version !== stored.memory.version || !stored.writable;
      this.village = stored.memory;
      const stampAdded = stored.stamp && this.stamps.applyStored(stored.stamp);
      if (stored.changed && stampAdded) {
        this.unseen++;
        this.unseenFound = true;
      }
      if (updated || stampAdded) this.emit();
      if (!stored.ok) return reject();
      if (stored.changed) this.announce();
      return { ok: true, changed: stored.changed, persisted: this.store.kind === 'idb',
        memory: this.villageMemory, stamp: stored.stamp };
    });
    this.writeChain = task.then(() => {}, () => {});
    return task;
  }

  get isClearing(): boolean { return this.clearing; }
  get ijakMemory(): IjakMemory { return cloneIjak(this.memory); }
  get ijak(): IjakMemory {return this.ijakMemory;}
  get deokjeokMemory(): DeokjeokMemory { return cloneDeokjeok(this.djMemory); }
  get deokjeokWritable(): boolean { return this.djWritable && !this.clearing && !this.temporary; }
  get deokjeokPersistent(): boolean { return this.store.kind==='idb' && !this.temporary; }
  /** Region handoff must wait for the shared writer. Initial memory-only stores remain
   * valid for same-page handoff; a failed persistent write is not silently treated as a save. */
  async flushForTravel(): Promise<boolean> {
    await this.writeChain;
    const soya=await this.soyaBook.flush();
    await this.writeChain;
    return soya&&!this.clearing&&!this.temporary;
  }
  async loadSeonmi():Promise<SeonmiRead>{
    await this.writeChain;
    const life=this.life;
    if(this.clearing)throw new StaleJournalError(JOURNAL_T.staleGeneration);
    const read=await this.store.loadSeonmi();
    if(life!==this.life||this.clearing)throw new StaleJournalError(JOURNAL_T.staleGeneration);
    if(read.memory.generation!==this.memory.generation)void this.refreshIjak();
    return {...read,writable:read.writable&&!this.temporary,persisted:read.persisted&&!this.temporary};
  }
  saveSeonmi(expected:SeonmiStamp,operation:SeonmiOperation):Promise<SeonmiResult>{
    const baseline=structuredClone(expected),request=structuredClone(operation),life=this.life;
    this.mutation++;
    const task=this.writeChain.then(async():Promise<SeonmiResult>=>{
      if(life!==this.life||this.clearing){
        const current=await this.store.loadSeonmi();
        return {...current,ok:false,changed:false,reason:'conflict'};
      }
      if(this.temporary){
        const current=await this.store.loadSeonmi();
        return {...current,writable:false,persisted:false,ok:false,changed:false,reason:'saveFailed'};
      }
      const result=await this.store.saveSeonmi(baseline,request);
      if(life!==this.life||this.clearing)return {...result,ok:false,changed:false,reason:'conflict'};
      if(result.memory.generation!==this.memory.generation){void this.refreshIjak();return {...result,ok:false,changed:false,reason:'conflict'};}
      if(result.ok&&result.changed){this.emit();this.announce();}
      return result;
    });
    this.writeChain=task.then(()=>{},()=>{});
    return task;
  }
  /** A single durable snapshot of all source owners, without loading photographs. */
  async loadArchipelago():Promise<ArchipelagoRead>{
    await this.writeChain;
    const life=this.life;
    if(this.clearing)throw new StaleJournalError(JOURNAL_T.staleGeneration);
    const read=await this.store.loadArchipelago();
    if(life!==this.life||this.clearing)throw new StaleJournalError(JOURNAL_T.staleGeneration);
    if(read.memory.generation!==this.memory.generation)void this.refreshIjak();
    return {...read,writable:read.writable&&!this.temporary,persisted:read.persisted&&!this.temporary};
  }
  saveArchipelago(expected:ArchipelagoMemory,operation:ArchipelagoOperation):Promise<ArchipelagoResult>{
    const baseline=structuredClone(expected),request=structuredClone(operation),life=this.life;
    this.mutation++;
    const task=this.writeChain.then(async():Promise<ArchipelagoResult>=>{
      if(life!==this.life||this.clearing){
        const current=await this.store.loadArchipelago();
        return {...current,ok:false,reason:'conflict'};
      }
      if(this.temporary){
        const current=await this.store.loadArchipelago();
        return {...current,writable:false,persisted:false,ok:false,reason:'saveFailed'};
      }
      // Storage abort is an explicit failure. Do not make an unsaved object a
      // permanent-looking source or fall back to a separate owner transaction.
      const result=await this.store.saveArchipelago(baseline,request);
      if(life!==this.life||this.clearing)return {...result,ok:false,reason:'conflict'};
      if(result.memory.generation!==this.memory.generation){void this.refreshIjak();return {...result,ok:false,reason:'conflict'};}
      if(result.ok&&result.changed){this.emit();this.announce();}
      return result;
    });
    this.writeChain=task.then(()=>{},()=>{});
    return task;
  }
  async refreshDeokjeok():Promise<void> { await this.refreshIjak(); }
  async updateDeokjeok(action:DeokjeokAction, expected=this.deokjeokMemory):Promise<DeokjeokWriteResult>{
    const life=this.life,baseline=cloneDeokjeok(expected),request=structuredClone(action);
    const rejected=(reason:DeokjeokReason):DeokjeokWriteResult=>({ok:false,persisted:false,memory:this.deokjeokMemory,reason});
    if(!this.deokjeokWritable)return rejected(this.temporary?'save-failed':'readonly');
    this.mutation++;
    const task=this.writeChain.then(async():Promise<DeokjeokWriteResult>=>{
      if(life!==this.life||!this.deokjeokWritable)return rejected('conflict');
      const preview=mergeDeokjeok(this.djMemory,baseline,request);
      if(!preview.ok)return rejected(preview.reason??'conflict');
      try{
        const stored=await this.store.saveDeokjeok(baseline,request);
        if(life!==this.life||this.clearing)return rejected('conflict');
        this.djMemory=stored.memory;this.djWritable=stored.writable;
        if(stored.memory.generation!==this.memory.generation){
          this.resetForGeneration(stored.memory.generation);
          this.djMemory=stored.memory;this.djWritable=stored.writable;
          this.emit();void this.refreshIjak();
          return rejected('conflict');
        }
        if(!stored.ok){
          this.emit();void this.refreshIjak();return rejected(stored.reason??'conflict');
        }
        this.emit();this.announce();
        return {ok:true,persisted:this.deokjeokPersistent,changed:stored.changed,memory:this.deokjeokMemory};
      }catch{
        // A quota/I/O failure must retain the last applied state and return failure.
        return rejected('save-failed');
      }
    });
    this.writeChain=task.then(()=>{},()=>{});
    return task;
  }
  get soijakMemory(): SoijakMemory { return cloneSoijak(this.soijak); }
  /** Read an owner source across regions even if its editor is not mounted. */
  get soijakSourceMemory(): SoijakMemory | undefined { return this.soijakCanWrite ? this.soijakMemory : undefined; }
  get soijakExhibited(): boolean { return !!this.soijak.placements.rack; }
  get soijakWritable(): boolean { return this.soijakEnabled && this.soijakCanWrite; }
  get soijakReadonly(): boolean { return !this.soijakWritable; }
  get soijakPersistent(): boolean { return !this.temporary && this.store.kind === 'idb'; }
  get photos(): PhotoView[] { return availablePhotos(this,this.underseaPairsEnabled); }
  get ijakWritable(): boolean { return this.ijakEnabled && this.memoryWritable; }
  get ijakPersistent(): boolean { return !this.temporary && this.store.kind === 'idb'; }
  get seungbongMemory(): SeungbongMemory { return cloneSeungbong(this.soundMemory); }
  get seungbongWritable(): boolean { return this.soundWritable && this.memoryWritable && !this.clearing; }
  get seungbongPersistent(): boolean { return !this.soundTemporary && this.store.kind === 'idb'; }
  get soijakSoundSource(): unknown { return this.soijak ? structuredClone(this.soijak) : undefined; }

  /** 채널이 없는 환경에서도 화면 복귀·편집·재생 전에 최신 버전/세대를 다시 확인한다. */
  async refreshSeungbong(): Promise<void> {
    if (this.clearing) return;
    if (!this.temporary) { await this.refreshIjak(); return; }
    // 기존 사진 등의 일시 보관과 승봉도 CAS는 독립적이다. 저장소에 다시
    // 접근할 수 있다면 소리의 최신 자료와 삭제 세대를 확인하되, 같은 세대의
    // 아직 저장 못 한 기존 사진을 덮어쓰지 않는다.
    try {
      await this.writeChain;
      const life = this.life, mutation = this.mutation;
      const saved = await this.store.load();
      if (this.clearing || life !== this.life || mutation !== this.mutation) return;
      const ijak = decodeIjak(saved.ijak);
      if (ijak.memory.generation < this.memory.generation) return;
      const changedGeneration = ijak.memory.generation !== this.memory.generation;
      if (changedGeneration) {
        this.resetForGeneration(ijak.memory.generation);
        this.memory = ijak.memory;
        this.memoryWritable = ijak.writable;
        this.readSeamanship(saved.seamanship,true);
        const village = decodeVillage(saved.village, ijak.memory.generation);
        this.village = village.memory; this.villageCanWrite = village.writable;
        const dj = decodeDeokjeok(saved.deokjeok, ijak.memory.generation);
        this.djMemory = dj.memory; this.djWritable = dj.writable && this.memoryWritable;
        this.reconcilePhotos(saved.photos);
        this.stamps.load(saved.stamps);
        this.quiz = saved.quiz;
        this.temporary = false;
        this.soundTemporary = false;
        void this.soyaBook.refresh();
      }
      const sound = decodeSeungbong(saved.seungbong, ijak.memory.generation);
      if (changedGeneration || (!this.soundTemporary && (!sound.writable || sound.memory.version >= this.soundMemory.version))) {
        this.soundMemory = sound.memory;
        this.soundWritable = sound.writable && ijak.writable;
      }
      // Source changes must be observed even if the sound postcard has not changed.
      // An initially unavailable store can recover; only a new shared generation
      // may replace the temporary postcard collection.
      const so = decodeSoijak(saved.soijak, ijak.memory.generation);
      if (changedGeneration || !so.writable || so.memory.version >= this.soijak.version) {
        this.removeDeletedDiaryEntries(so.memory);
        this.soijak = so.memory;
        this.soijakCanWrite = so.writable;
      }
      this.emit();
    } catch { /* 다음 읽기나 쓰기에서 다시 검증한다. */ }
  }

  /** 다른 탭의 저장/삭제를 확인해 오래된 답례를 재생하지 않는다. */
  async refreshIjak(): Promise<void> {
    if (this.clearing || (this.temporary && !this.seamanshipActive)) return;
    try {
      await this.writeChain;
      const life = this.life, mutation = this.mutation;
      if (this.clearing) return;
      const saved = await this.store.load();
      if (life !== this.life || mutation !== this.mutation || this.clearing) return;
      const { memory, writable } = decodeIjak(saved.ijak);
      // Preserve unsaved work during quota failures, but never across a clear
      // from another tab. The shared generation remains authoritative.
      if (this.temporary && memory.generation<=this.memory.generation) return;
      const so = decodeSoijak(saved.soijak,memory.generation);
      const village = decodeVillage(saved.village, memory.generation);
      if (village.writable && village.memory.generation === this.village.generation &&
          village.memory.version < this.village.version) return;
      if (memory.generation < this.memory.generation || (memory.generation === this.memory.generation && memory.version < this.memory.version) ||
        (so.memory.generation===this.soijak.generation && so.memory.version<this.soijak.version && so.writable)) return;
      const newGeneration = memory.generation !== this.memory.generation;
      if (newGeneration) this.temporary=false;
      this.memory = memory;
      this.memoryWritable = writable;
      this.readSeamanship(saved.seamanship,true);
      this.village = village.memory; this.villageCanWrite = village.writable;
      const dj=decodeDeokjeok(saved.deokjeok,memory.generation);
      if(newGeneration||dj.memory.generation!==this.djMemory.generation||dj.memory.version>=this.djMemory.version){
        this.djMemory=dj.memory; this.djWritable=dj.writable && this.memoryWritable;
      }
      this.removeDeletedDiaryEntries(so.memory);
      this.soijak = so.memory;
      this.soijakCanWrite = so.writable;
      const sound = decodeSeungbong(saved.seungbong, memory.generation);
      if (newGeneration || (!this.soundTemporary && (!sound.writable || sound.memory.version >= this.soundMemory.version))) {
        this.soundMemory = sound.memory;
        this.soundWritable = sound.writable && this.memoryWritable;
        if (newGeneration) this.soundTemporary = false;
      }
      if (newGeneration) this.life++;
      // 같은 사진 인스턴스의 주소를 계속 쓰고, 지워지거나 교체된 기록만 새로 만든다.
      this.reconcilePhotos(saved.photos);
      this.stamps.load(saved.stamps);
      this.quiz = saved.quiz;
      if (newGeneration) this.resetUnseen();
      this.emit();
      await this.normalizeIjak();
      await this.repairSoijak();
    } catch { /* 읽기 오류는 다음 쓰기 때 다시 확인한다. */ }
  }
  private reconcilePhotos(records: readonly PhotoRecord[]): void {
    this.photoRecords=records.map(p=>({...p}));
    const old = new Map(availablePhotos(this,true).map(p => [p.id, p]));
    const kept: PhotoRecord[] = [];
    const slots = new Map<string, PhotoRecord>();
    const waterSlots = new Map<string, PhotoRecord>();
    for (const p of [...records].sort((a, b) => a.seq - b.seq)) {
      if(p.undersea){if(validUnderseaMeta(p.undersea))waterSlots.set(p.undersea.mark.id+':'+p.undersea.phase,p);}
      else if (p.slot === 'free') kept.push(p);
      else slots.set(p.vp + ':' + p.slot, p);
    }
    kept.push(...slots.values(),...waterSlots.values());
    this.album = [];
    this.underseaPhotos=[];
    this.pairMap.clear();
    for (const p of kept.sort((a, b) => a.seq - b.seq)) {
      const prior = old.get(p.id);
      const same = prior && (prior.displayTag === p.displayTag || (!prior.displayTag && !!p.displayTag && proposedTagMatches(prior,p.displayTag))) &&
        prior.seq === p.seq && prior.vp === p.vp && prior.slot === p.slot && prior.t === p.t &&
        prior.clock === p.clock && prior.level === p.level && prior.poseVersion === p.poseVersion && sameUnderseaMeta(prior.undersea,p.undersea) && prior.blob.size === p.blob.size && prior.blob.type === p.blob.type;
      const v = same ? prior : { ...p, url: URL.createObjectURL(p.blob) };
      if (same) { v.displayTag = p.displayTag; old.delete(p.id); }
      if (p.undersea) this.underseaPhotos.unshift(v);
      else if (p.slot === 'free') this.album.unshift(v);
      else this.pair(p.vp)[p.slot] = v;
    }
    for (const p of old.values()) URL.revokeObjectURL(p.url);
  }
  private announce(message: 'changed' | 'seamanship' | { kind: 'seungbong-changed'; generation: number; version: number } = 'changed'): void {
    try {
      if (this.channel) this.channel.postMessage(message);
      // 다른 권역에서 기록을 지워도 활성화된 대이작도 탭은 알아야 한다. 구독은 만들지 않는다.
      else if (this.store.kind === 'idb' && typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('iiv-journal:ijak');
        channel.postMessage(message);
        channel.close();
      }
    } catch { /* 기기 내 알림만 */ }
  }

  async updateIjak(changes: IjakChanges, expected = this.ijakMemory): Promise<IjakWriteResult> {
    const life = this.life;
    const rejected = (): IjakWriteResult => ({ ok: false, persisted: false, memory: this.ijakMemory });
    if (this.clearing || !this.ijakWritable) return rejected();
    this.mutation++;
    const patch = structuredClone(changes);
    const baseline = cloneIjak(expected);
    const task = this.writeChain.then(async (): Promise<IjakWriteResult> => {
      if (life !== this.life || this.clearing || !this.ijakWritable) return rejected();
      const localNext = mergeIjak(this.memory, baseline, patch);
      if (!localNext) return rejected();
      const pins: PinCheck[] = [];
      if (patch.display) for (const ref of Object.values(patch.display)) {
        if (ref.kind !== 'pinned') continue;
        const view = availablePhotos(this,true).find(p => p.id === ref.id && proposedTagMatches(p, ref.tag));
        if (!view) return rejected();
        if (!pins.some(p => p.expected.id === view.id)) {
          const { url: _url, ...record } = view;
          pins.push({ expected: record, tag: ref.tag });
        }
      }
      let next = localNext;
      if (!this.temporary) {
        try {
          const stored = await this.store.saveIjak(baseline, patch, pins);
          if (life !== this.life || this.clearing) return rejected();
          this.memoryWritable = stored.writable;
          if (!stored.ok) {
            if (stored.memory.generation !== this.memory.generation) {
              // 오래된 탭의 사진과 인사를 즉시 숨기고 최신 세대를 읽는다.
              this.resetForGeneration(stored.memory.generation);
              this.memory = stored.memory;
            } else this.memory = stored.memory;
            this.emit();
            void this.refreshIjak();
            return rejected();
          }
          next = stored.memory;
          this.announce();
        } catch {
          if (life !== this.life || this.clearing) return rejected();
          this.temporary = true;
          this.warnOnce();
        }
      }
      if (life !== this.life || this.clearing) return rejected();
      for (const pin of pins) {
        const view = availablePhotos(this,true).find(p => p.id === pin.expected.id && proposedTagMatches(p, pin.tag));
        if (view) {
          view.displayTag = pin.tag;
          const raw=this.photoRecords.find(p=>p.id===view.id); if(raw) raw.displayTag=pin.tag;
        }
      }
      this.memory = next;
      this.emit();
      return { ok: true, persisted: this.ijakPersistent, memory: this.ijakMemory };
    });
    this.writeChain = task.then(() => {}, () => {});
    return task;
  }

  /** A draft captures its baseline. Only changed components are merged against the current durable state. */
  async updateSoijak(expected: SoijakMemory, mutate:(draft:SoijakMemory)=>void|false): Promise<boolean> {
    if (this.clearing || !this.soijakWritable) return false;
    const baseline = cloneSoijak(expected);
    let desired = cloneSoijak(expected);
    try {
      if(mutate(desired)===false) return false;
      desired=cloneSoijak(desired);
    } catch { return false; }
    const life = this.life;
    this.mutation++;
    const task = this.writeChain.then(async () => {
      if (life!==this.life || this.clearing || !this.soijakWritable || !mergeSoijak(this.soijak,baseline,desired)) return false;
      const pins: PinCheck[] = [];
      for (const card of desired.cards) for (const f of ['A','B'] as const) {
        const ref = card[f].source;
        if (ref.kind!=='pinned') continue;
        const prior = baseline.cards.find(c=>c.id===card.id)?.[f].source;
        if (sameSoijak(prior,ref)) continue;
        const view = availablePhotos(this,true).find(p=>p.id===ref.id && proposedTagMatches(p,ref.tag));
        if (!view) return false;
        if (!pins.some(p=>p.expected.id===view.id)) {
          const { url:_url,...record } = view;
          pins.push({expected:record,tag:ref.tag});
        }
      }
      try {
        const result = await this.store.saveSoijak(baseline,desired,pins);
        if (life!==this.life || this.clearing) return false;
        this.soijakCanWrite = result.writable;
        if (!result.ok) {
          if (this.soijak.generation!==result.memory.generation) {
            this.resetForGeneration(result.memory.generation);
          }
          this.removeDeletedDiaryEntries(result.memory);
          this.soijak = result.memory;
          this.emit();
          void this.refreshIjak();
          return false;
        }
        for(const p of pins) {
          const view=availablePhotos(this,true).find(x=>x.id===p.expected.id && proposedTagMatches(x,p.tag));
          if(view) {
            view.displayTag=p.tag;
            const raw=this.photoRecords.find(record=>record.id===view.id);if(raw)raw.displayTag=p.tag;
          }
        }
        this.removeDeletedDiaryEntries(result.memory);
        // Only the successfully saved, user-authored card content is new diary
        // material. Placements, photo repairs and automated replies are not.
        for (const card of desired.cards) {
          const before=baseline.cards.find(x=>x.id===card.id);
          const saved=result.memory.cards.find(x=>x.id===card.id);
          if (saved && card.revision!==before?.revision && !this.unseenDiary.has(card.id)) {
            this.unseenDiary.add(card.id); this.unseen++;
          }
        }
        this.soijak = result.memory;
        this.emit();
        this.announce();
        return true;
      } catch {
        if(life===this.life && !this.clearing) {
          this.notice(SOIJAK_JOURNAL_T.updateSoijak_task);
          void this.refreshIjak();
        }
        return false;
      }
    });
    this.writeChain = task.then(()=>{},()=>{});
    return task;
  }

  /** Store-side check distinguishes a deleted photo from a transient image decoding error. */
  private async repairSoijak(): Promise<void> {
    if (!this.soijakWritable || this.clearing) return;
    const baseline=this.soijakMemory;
    if (normalizeSoijakPhotos(baseline,this.photoRecords)===baseline) return;
    const life=this.life;
    this.mutation++;
    const task=this.writeChain.then(async()=>{
      if(life!==this.life || this.clearing) return;
      try {
        const result=await this.store.saveSoijak(baseline,baseline,[],true);
        if(life!==this.life || this.clearing) return;
        if(result.ok) { this.soijak=result.memory; this.emit(); this.announce(); }
        else void this.refreshIjak();
      } catch { /* retain reference until storage is reachable; renderer may show a sketch meanwhile */ }
    });
    this.writeChain=task.then(()=>{},()=>{});
    await task;
  }

  async updateSeungbong(action: SeungbongAction, expected: SeungbongExpected = this.seungbongMemory): Promise<SeungbongWriteResult> {
    const life = this.life;
    const fail = (status: SeungbongStatus): SeungbongWriteResult =>
      ({ ok: false, persisted: false, status, memory: this.seungbongMemory });
    if (this.clearing) return fail('generation');
    if (!this.seungbongWritable) return fail('readonly');
    this.mutation++;
    const patch = structuredClone(action);
    const baseline = { generation: expected.generation, version: expected.version };
    const task = this.writeChain.then(async (): Promise<SeungbongWriteResult> => {
      if (life !== this.life || this.clearing) return fail('generation');
      if (!this.seungbongWritable) return fail('readonly');
      const current = patch.type === 'edit' ? this.soundMemory.cards.find(c => c.id === patch.id) : undefined;
      const newCover = patch.type === 'edit' && JSON.stringify(current?.cover) !== JSON.stringify(patch.cover) ? patch.cover : undefined;
      const newGreeting = patch.type === 'edit' && JSON.stringify(current?.greetingRef) !== JSON.stringify(patch.greetingRef) ? patch.greetingRef : undefined;
      let pin: PinCheck | undefined;
      if (patch.type === 'edit' && newCover?.kind === 'pinned') {
        const ref = newCover;
        const view = availablePhotos(this).find(p => p.id === ref.id && proposedTagMatches(p, ref.tag));
        if (!view) return fail('invalid');
        const { url: _url, ...record } = view;
        pin = { expected: record, tag: ref.tag };
      }
      if (this.soundTemporary || !this.store.saveSeungbong) {
        // 초기 저장소 열기 실패만 세션 보관으로 대체한다. 사용 중 저장 공간 부족은 실패로 남긴다.
        if (!this.soundTemporary && this.store.kind === 'idb') return fail('storage-error');
        if (patch.type === 'edit') {
          if (newCover?.kind === 'slot' && !resolveSoundPhoto(newCover, availablePhotos(this))) return fail('invalid');
          if (newCover?.kind === 'soijak' && (newCover.generation !== this.memory.generation || !resolveSoijakCover(newCover, this.soijak))) return fail('invalid');
          if (newGreeting && !resolveSoundGreeting(newGreeting, this.memory)) return fail('invalid');
        }
        const changed = applySeungbong(this.soundMemory, baseline, patch);
        if (changed.status !== 'saved' && changed.status !== 'unchanged') return fail(changed.status);
        this.soundMemory = changed.memory;
        if (pin) {
          const view = availablePhotos(this).find(p => p.id === pin!.expected.id && proposedTagMatches(p, pin!.tag));
          if (view) {
            view.displayTag = pin.tag;
            const raw = this.photoRecords.find(p => p.id === view.id); if (raw) raw.displayTag = pin.tag;
          }
        }
        this.emit();
        return { ok: true, persisted: false, status: changed.status, memory: this.seungbongMemory };
      }
      try {
        const stored = await this.store.saveSeungbong(baseline, patch, pin);
        if (life !== this.life || this.clearing) return fail('generation');
        if (stored.memory.generation !== this.memory.generation) {
          this.resetForGeneration(stored.memory.generation);
          this.temporary = false;
        }
        this.soundWritable = stored.writable;
        this.soundMemory = stored.memory;
        if (stored.ok && pin) {
          const view = availablePhotos(this).find(p => p.id === pin!.expected.id && proposedTagMatches(p, pin!.tag));
          if (view) {
            view.displayTag = pin.tag;
            const raw = this.photoRecords.find(p => p.id === view.id); if (raw) raw.displayTag = pin.tag;
          }
        }
        this.emit();
        if (!stored.ok) { void this.refreshIjak(); return fail(stored.status); }
        if (stored.status === 'saved' && this.seungbongPersistent) {
          this.announce({ kind: 'seungbong-changed', generation: this.soundMemory.generation, version: this.soundMemory.version });
        }
        return { ok: true, persisted: this.seungbongPersistent, status: stored.status, memory: this.seungbongMemory };
      } catch {
        return fail(life !== this.life || this.clearing ? 'generation' : 'storage-error');
      }
    });
    this.writeChain = task.then(() => {}, () => {});
    return task;
  }

  private async normalizeIjak(): Promise<void> {
    if (!this.ijakWritable) return;
    const expected = this.ijakMemory;
    const display = normalizeDisplay(this, expected.display);
    if (JSON.stringify(display) !== JSON.stringify(expected.display)) {
      await this.updateIjak({ display }, expected);
    }
  }

  private emit(): void {
    for (const f of [...this.listeners]) f();
  }

  private warnOnce(): void {
    if (this.warned) return;
    this.warned = true;
    this.notice(MEMORY_NOTICE);
  }

  private enqueue(fn: () => Promise<void>): Promise<boolean> {
    const next = this.writeChain.then(async () => {
      try { await fn(); return true; }
      catch (e) {
        if (e instanceof StaleJournalError) {
          // 다른 탭에서 전체 삭제한 뒤에는 오래된 사진 저장 완료 표시도 허용하지 않는다.
          if (!this.clearing) {
            this.resetForGeneration(this.memory.generation);
            this.soundWritable = false;
            this.emit();
            void this.refreshIjak();
          }
          return false;
        }
        this.temporary = true;
        this.warnOnce(); // 기존처럼 영속 저장 실패 시 이번 접속의 사진은 사용할 수 있다.
        return true;
      }
    });
    this.writeChain = next.then(() => {}, () => {});
    return next;
  }

  /** 저장된 기록을 불러온다. 저장소가 메모리뿐이면 한 번 안내한다. */
  async init(): Promise<void> {
    await this.soyaBook.init();
    if (this.store.kind === 'memory') this.warnOnce();
    let saved;
    try {
      saved = await this.store.load();
    } catch {
      this.temporary = true;
      this.soundTemporary = true;
      this.warnOnce();
      return;
    }
    const decoded = decodeIjak(saved.ijak);
    this.memory = decoded.memory;
    this.memoryWritable = decoded.writable;
    this.readSeamanship(saved.seamanship);
    const village = decodeVillage(saved.village, this.memory.generation);
    this.village = village.memory; this.villageCanWrite = village.writable;
    const dj=decodeDeokjeok(saved.deokjeok,decoded.memory.generation);
    this.djMemory=dj.memory;this.djWritable=dj.writable && this.memoryWritable;
    const so=decodeSoijak(saved.soijak,this.memory.generation);
    this.soijak=so.memory; this.soijakCanWrite=so.writable;
    const sound = decodeSeungbong(saved.seungbong, this.memory.generation);
    this.soundMemory = sound.memory;
    this.soundWritable = sound.writable && this.memoryWritable;
    const earned = this.stamps.all().filter((s) => !saved.stamps.some((x) => x.id === s.id));
    this.stamps.load([...saved.stamps, ...earned]);
    for (const s of earned) {
      const generation = this.memory.generation;
      void this.enqueue(() => this.store.putStamp(s, generation));
    }
    this.reconcilePhotos(saved.photos);
    this.quiz = saved.quiz;
    await this.normalizeIjak();
    await this.repairSoijak();
    this.emit();
  }

  pair(vp: string): Pair {
    let p = this.pairMap.get(vp);
    if (!p) {
      p = { low: null, high: null };
      this.pairMap.set(vp, p);
    }
    return p;
  }

  /** 짝 칸이 하나라도 차 있는 관측 지점 id들 */
  get pairedIds(): string[] {
    return [...this.pairMap.entries()].filter(([, p]) => p.low || p.high).map(([id]) => id);
  }

  /** 저장된 사진 수(짝 칸 + 앨범) */
  count(): number {
    let n = this.album.length+this.underseaPhotos.length;
    for (const p of this.pairMap.values()) n += (p.low ? 1 : 0) + (p.high ? 1 : 0);
    return n;
  }

  /** Preview uses the same plan calculation as the atomic store transaction. */
  photoPlan(inp: PhotoInput): PhotoPlan {
    return planPhotoWrite(inp, this.photoRecords, this.memory,this.soijak,this.memoryWritable&&this.soijakCanWrite);
  }
  async addPhoto(inp: PhotoInput, opts: { dropOldest?: boolean; plan?: PhotoPlan; replacePair?: string } = {}): Promise<AddResult> {
    if (this.clearing) return {status:'cancelled'};
    const input={...inp};
    const plan=structuredClone(opts.plan ?? this.photoPlan(input));
    if(plan.mode==='blocked' || (plan.mode==='evict' && !opts.dropOldest) || (plan.pairReplace && plan.pairReplace!==opts.replacePair)) return {status:'full'};
    const life=this.life;
    this.mutation++;
    const task=this.writeChain.then(async ():Promise<AddResult>=>{
      if(life!==this.life||this.clearing) return {status:'cancelled'};
      try {
        const saved=await this.store.writePhotoAtomic(input,plan,newDisplayTag());
        if(life!==this.life||this.clearing) return {status:'cancelled'};
        const generationChanged=saved.ijak.generation!==this.memory.generation;
        if(generationChanged) { this.resetForGeneration(saved.ijak.generation); }
        this.memory=saved.ijak; this.soijak=saved.soijak;
        this.memoryWritable=saved.ijakWritable; this.soijakCanWrite=saved.soijakWritable;
        this.reconcilePhotos(saved.photos);
        if(!saved.ok||!saved.photo) {
          this.emit();
          void this.refreshIjak();
          this.notice(SOIJAK_JOURNAL_T.addPhoto_task);
          return {status:'cancelled'};
        }
        const view=availablePhotos(this,true).find(p=>p.id===saved.photo!.id && p.displayTag===saved.photo!.displayTag);
        if(!view) return {status:'cancelled'};
        this.unseen++;
        this.unseenPhotos=true;
        for(const stamp of saved.stamps??[])if(this.stamps.applyStored(stamp)){this.unseen++;this.unseenFound=true;}
        this.emit(); this.announce();
        return {status:'added',replaced:!!saved.replaced,pairCompleted:!!saved.pairCompleted, ...(input.undersea?{underseaPairCompleted:!!saved.underseaPairCompleted}:{}),photo:view};
      } catch {
        if(life===this.life && !this.clearing) {
          this.notice(SOIJAK_JOURNAL_T.addPhoto_task_2);
          void this.refreshIjak();
        }
        return {status:'cancelled'};
      }
    });
    this.writeChain=task.then(()=>{},()=>{});
    return task;
  }

  async answerQuiz(q: QuizAnswer): Promise<void> {
    if (this.quiz || this.clearing) return;
    this.mutation++;
    this.quiz = { ...q };
    // 답을 보여 준 직후 새로고침해도 기록이 남도록 쓰기 완료 후 알린다.
    const generation = this.memory.generation;
    await this.enqueue(() => this.store.setQuiz(q, generation));
    this.emit();
  }

  markSeen(): void {
    if (this.unseen === 0) return;
    this.resetUnseen();
    this.emit();
  }

  private clearViews(): void {
    for (const p of this.pairMap.values()) {
      if (p.low) URL.revokeObjectURL(p.low.url);
      if (p.high) URL.revokeObjectURL(p.high.url);
    }
    for (const a of [...this.album,...this.underseaPhotos]) URL.revokeObjectURL(a.url);
    this.pairMap.clear();
    this.album = [];
    this.underseaPhotos=[];
    this.photoRecords=[];
    this.quiz = null;
    this.resetUnseen();
    this.village = emptyVillage(this.memory.generation);
    this.craft=emptySeamanship(this.memory.generation,true);
    this.craftTemporary=false;
    this.stamps.clear();
  }

  private resetForGeneration(generation: number): void {
    this.life++;
    this.clearViews();
    this.memory = defaultIjak(0, generation);
    this.temporary = false;
    this.village = emptyVillage(generation);
    this.craft=emptySeamanship(generation,true);
    this.djMemory = defaultDeokjeok(generation);
    this.djWritable = false;
    this.soijak = emptySoijak(generation);
    this.soundMemory = defaultSeungbong(generation); this.soundWritable = false; this.soundTemporary = false;
    void this.soyaBook.refresh();
  }

  /** 지우기 시작 즉시 사진·연주를 무효화한다. 실제 저장소 삭제 실패는 성공으로 보고하지 않는다. */
  async clearAll(): Promise<boolean> {
    if (this.clearing) return false;
    this.clearing = true;
    this.soyaBook.beginClear();
    this.mutation++;
    this.life++;
    this.clearViews();
    this.memory = clearedIjak(this.memory);
    this.village = emptyVillage(this.memory.generation);
    this.craft=emptySeamanship(this.memory.generation,true);
    this.djMemory=defaultDeokjeok(this.memory.generation);this.djWritable=false;
    this.soijak = emptySoijak(this.memory.generation);
    this.soundMemory = defaultSeungbong(this.memory.generation);
    this.emit();
    const task = this.writeChain.then(async () => {
      try {
        const next = await this.store.clear();
        this.memory = next;
        this.village = emptyVillage(next.generation); this.villageCanWrite = true;
        this.craft=emptySeamanship(next.generation,true); this.craftCanWrite=true;
        this.djMemory=defaultDeokjeok(next.generation);this.djWritable=true;
        this.soyaBook.finishClear(next.generation, true);
        this.memoryWritable = true;
        this.soijak = emptySoijak(next.generation); this.soijakCanWrite=true;
        this.soundMemory = defaultSeungbong(next.generation);
        this.soundWritable = true;
        this.soundTemporary = false;
        this.temporary = false;
        this.announce();
        return true;
      } catch {
        // The transaction failed: restore the actual durable snapshot if accessible.
        let restored = false;
        try {
          const saved = await this.store.load();
          const a=decodeIjak(saved.ijak), b=decodeSoijak(saved.soijak,a.memory.generation);
          this.memory=a.memory; this.memoryWritable=a.writable;
          this.readSeamanship(saved.seamanship);
          const village = decodeVillage(saved.village, a.memory.generation);
          this.village = village.memory; this.villageCanWrite = village.writable;
          const dj=decodeDeokjeok(saved.deokjeok,a.memory.generation);
          this.djMemory=dj.memory; this.djWritable=dj.writable && a.writable;
          this.soijak=b.memory; this.soijakCanWrite=b.writable;
          const sound=decodeSeungbong(saved.seungbong,a.memory.generation);
          this.soundMemory = sound.memory; this.soundWritable = sound.writable && a.writable; this.soundTemporary = false;
          const soya = decodeSoya(saved.soya, a.memory.generation);
          this.soyaBook.restore(soya.memory, soya.writable && a.writable);
          this.reconcilePhotos(saved.photos); this.stamps.load(saved.stamps); this.quiz=saved.quiz;
          this.temporary=false;
          restored = true;
        } catch {
          this.temporary=true; this.memoryWritable=false; this.soijakCanWrite=false; this.djWritable=false; this.soundWritable=false;
          this.notice(SOIJAK_JOURNAL_T.clearAll_task);
        }
        if (!restored) this.soyaBook.finishClear(this.memory.generation, false);
        this.notice(JOURNAL_T.clearFailed);
        return false;
      }
    });
    this.writeChain = task.then(() => {}, () => {});
    try { return await task; }
    finally {
      this.clearing = false;
      this.emit();
    }
  }
}
