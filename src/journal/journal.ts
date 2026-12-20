/**
 * 항해록: 도장, 관측 사진 짝(썰물·밀물), 앨범 사진, 물음 카드 답을 모아 두고 저장소에 맡긴다.
 * 저장이 안 되는 환경에서도 이번 접속 동안은 그대로 쓰이며, 한 번만 안내한다.
 */
import type { StampBook } from './stamps';
import { JOURNAL_T } from '../ui/texts';
import { MEMORY_NOTICE, StaleJournalError, type JournalStore, type PhotoRecord, type PhotoSlot, type QuizAnswer, type PinCheck } from './store';
import { clearedIjak, cloneIjak, decodeIjak, defaultIjak, mergeIjak, type IjakChanges, type IjakMemory, type IjakWriteResult } from '../ijak/memory';
import { availablePhotos, newDisplayTag, normalizeDisplay, proposedTagMatches } from '../ijak/exhibit';

/** 사진은 모두 합쳐 이 장수까지 저장한다 */
export const MAX_PHOTOS = 60;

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
}

export type AddResult = { status: 'added'; replaced: boolean; pairCompleted: boolean; photo: PhotoView } | { status: 'full' } | { status: 'cancelled' };

export interface Pair {
  low: PhotoView | null;
  high: PhotoView | null;
}

export class Journal {
  private readonly pairMap = new Map<string, Pair>();
  /** 앨범 사진: 가장 최근 것이 앞 */
  album: PhotoView[] = [];
  quiz: QuizAnswer | null = null;
  /** 항해록을 열어 보지 않은 새 기록 수(배지) */
  unseen = 0;
  private seq = 0;
  private warned = false;
  private writeChain: Promise<void> = Promise.resolve();
  private readonly listeners: Array<() => void> = [];
  private memory: IjakMemory = defaultIjak();
  private memoryWritable = true;
  private temporary = false;
  private life = 0;
  private clearing = false;
  private mutation = 0;
  private channel: BroadcastChannel | null = null;

  constructor(
    private readonly store: JournalStore,
    readonly stamps: StampBook,
    private readonly notice: (msg: string) => void,
    private readonly ijakEnabled = true,
  ) {
    stamps.onAdd((s) => {
      if (this.clearing) return;
      this.mutation++;
      this.unseen++;
      const generation = this.memory.generation;
      void this.enqueue(() => this.store.putStamp(s, generation));
      this.emit();
    });
    if (ijakEnabled && store.kind === 'idb' && typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel('iiv-journal:ijak');
        this.channel.onmessage = e => {
          if (e.data === 'changed') void this.refreshIjak();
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
  get isClearing(): boolean { return this.clearing; }
  get ijakMemory(): IjakMemory { return cloneIjak(this.memory); }
  get ijakWritable(): boolean { return this.ijakEnabled && this.memoryWritable; }
  get ijakPersistent(): boolean { return !this.temporary && this.store.kind === 'idb'; }
  /** 다른 탭의 저장/삭제를 확인해 오래된 답례를 재생하지 않는다. */
  private async refreshIjak(): Promise<void> {
    if (this.temporary || this.clearing) return;
    try {
      await this.writeChain;
      const life = this.life, mutation = this.mutation;
      if (this.temporary || this.clearing) return;
      const saved = await this.store.load();
      if (life !== this.life || mutation !== this.mutation || this.clearing) return;
      const { memory, writable } = decodeIjak(saved.ijak);
      if (memory.generation < this.memory.generation || (memory.generation === this.memory.generation && memory.version < this.memory.version)) return;
      const newGeneration = memory.generation !== this.memory.generation;
      this.memory = memory;
      this.memoryWritable = writable;
      if (newGeneration) this.life++;
      // 같은 사진 인스턴스의 주소를 계속 쓰고, 지워지거나 교체된 기록만 새로 만든다.
      this.reconcilePhotos(saved.photos);
      this.stamps.load(saved.stamps);
      this.quiz = saved.quiz;
      if (newGeneration) this.unseen = 0;
      this.emit();
      await this.normalizeIjak();
    } catch { /* 읽기 오류는 다음 쓰기 때 다시 확인한다. */ }
  }
  private reconcilePhotos(records: readonly PhotoRecord[]): void {
    const old = new Map(availablePhotos(this).map(p => [p.id, p]));
    const kept: PhotoRecord[] = [];
    const slots = new Map<string, PhotoRecord>();
    for (const p of [...records].sort((a, b) => a.seq - b.seq)) {
      if (p.slot === 'free') kept.push(p);
      else slots.set(p.vp + ':' + p.slot, p);
    }
    kept.push(...slots.values());
    this.album = [];
    this.pairMap.clear();
    for (const p of kept.sort((a, b) => a.seq - b.seq)) {
      this.seq = Math.max(this.seq, p.seq);
      const prior = old.get(p.id);
      const same = prior && (prior.displayTag === p.displayTag || !prior.displayTag) &&
        prior.seq === p.seq && prior.vp === p.vp && prior.slot === p.slot && prior.t === p.t &&
        prior.clock === p.clock && prior.level === p.level && prior.blob.size === p.blob.size && prior.blob.type === p.blob.type;
      const v = same ? prior : { ...p, url: URL.createObjectURL(p.blob) };
      if (same) { v.displayTag = p.displayTag; old.delete(p.id); }
      if (p.slot === 'free') this.album.unshift(v);
      else this.pair(p.vp)[p.slot] = v;
    }
    for (const p of old.values()) URL.revokeObjectURL(p.url);
  }
  private announce(): void {
    try {
      if (this.channel) this.channel.postMessage('changed');
      // 다른 권역에서 기록을 지워도 활성화된 대이작도 탭은 알아야 한다. 구독은 만들지 않는다.
      else if (this.store.kind === 'idb' && typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('iiv-journal:ijak');
        channel.postMessage('changed');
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
        const view = availablePhotos(this).find(p => p.id === ref.id && proposedTagMatches(p, ref.tag));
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
              this.life++;
              this.clearViews();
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
        const view = availablePhotos(this).find(p => p.id === pin.expected.id && proposedTagMatches(p, pin.tag));
        if (view) view.displayTag = pin.tag;
      }
      this.memory = next;
      this.emit();
      return { ok: true, persisted: this.ijakPersistent, memory: this.ijakMemory };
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
            this.life++;
            this.clearViews();
            this.memory = defaultIjak(this.memory.version, this.memory.generation);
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
    if (this.store.kind === 'memory') this.warnOnce();
    let saved;
    try {
      saved = await this.store.load();
    } catch {
      this.temporary = true;
      this.warnOnce();
      return;
    }
    const decoded = decodeIjak(saved.ijak);
    this.memory = decoded.memory;
    this.memoryWritable = decoded.writable;
    const earned = this.stamps.all().filter((s) => !saved.stamps.some((x) => x.id === s.id));
    this.stamps.load([...saved.stamps, ...earned]);
    for (const s of earned) {
      const generation = this.memory.generation;
      void this.enqueue(() => this.store.putStamp(s, generation));
    }
    this.restorePhotos(saved.photos);
    this.quiz = saved.quiz;
    await this.normalizeIjak();
    this.emit();
  }

  private restorePhotos(records: readonly PhotoRecord[]): void {
    const photos = [...records].sort((a, b) => a.seq - b.seq);
    for (const p of photos) {
      this.seq = Math.max(this.seq, p.seq);
      const v: PhotoView = { ...p, url: URL.createObjectURL(p.blob) };
      if (p.slot === 'free') this.album.unshift(v);
      else {
        const pair = this.pair(p.vp);
        const old = pair[p.slot];
        pair[p.slot] = v; // 같은 칸에 여럿이면 나중 것만 남긴다
        if (old) this.discard(old);
      }
    }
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
    let n = this.album.length;
    for (const p of this.pairMap.values()) n += (p.low ? 1 : 0) + (p.high ? 1 : 0);
    return n;
  }

  /** 사진 하나를 넣는다. 가득 찼으면 'full'. dropOldest가 참이면 앨범의 오래된 사진부터 지우고 넣는다. */
  async addPhoto(inp: PhotoInput, opts: { dropOldest?: boolean } = {}): Promise<AddResult> {
    if (this.clearing) return { status: 'cancelled' };
    const life = this.life;
    const generation = this.memory.generation;
    const pair = inp.slot === 'free' ? null : this.pair(inp.vp);
    const old = pair && inp.slot !== 'free' ? pair[inp.slot] : null;
    if (!old && this.count() >= MAX_PHOTOS) {
      if (!opts.dropOldest) return { status: 'full' };
      while (this.count() >= MAX_PHOTOS && this.album.length > 0) {
        const last = this.album.pop()!;
        this.discard(last);
      }
      if (this.count() >= MAX_PHOTOS) return { status: 'full' };
    }
    this.mutation++;
    const had = !!(pair && pair.low && pair.high);
    const rec: PhotoRecord = { id: `p${++this.seq}`, vp: inp.vp, slot: inp.slot, seq: this.seq, clock: inp.clock, level: inp.level, t: inp.t, blob: inp.blob, displayTag: newDisplayTag() };
    const view: PhotoView = { ...rec, url: URL.createObjectURL(inp.blob) };
    if (pair && inp.slot !== 'free') {
      pair[inp.slot] = view;
      if (old) this.discard(old);
    } else {
      this.album.unshift(view);
    }
    this.unseen++;
    this.emit(); // 이전 사진의 주소가 폐기되면 전시도 즉시 바뀐다.
    // 기존 저장소(사진·도장)는 동일한 직렬 큐를 사용한다.
    const accepted = await this.enqueue(() => this.store.putPhoto(rec, generation));
    if (!accepted || life !== this.life) return { status: 'cancelled' };
    await this.normalizeIjak();
    if (life !== this.life) return { status: 'cancelled' };
    this.emit();
    if (this.ijakPersistent) this.announce();
    return { status: 'added', replaced: !!old, pairCompleted: !!(pair && pair.low && pair.high) && !had, photo: view };
  }

  /** 지워진 사진: 저장소에서 빼고 화면용 주소를 돌려준다 */
  private discard(v: PhotoView): void {
    URL.revokeObjectURL(v.url);
    const generation = this.memory.generation;
    void this.enqueue(() => this.store.deletePhoto(v.id, generation));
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
    this.unseen = 0;
    this.emit();
  }

  private clearViews(): void {
    for (const p of this.pairMap.values()) {
      if (p.low) URL.revokeObjectURL(p.low.url);
      if (p.high) URL.revokeObjectURL(p.high.url);
    }
    for (const a of this.album) URL.revokeObjectURL(a.url);
    this.pairMap.clear();
    this.album = [];
    this.quiz = null;
    this.unseen = 0;
    this.stamps.clear();
  }

  /** 지우기 시작 즉시 사진·연주를 무효화한다. 실제 저장소 삭제 실패는 성공으로 보고하지 않는다. */
  async clearAll(): Promise<boolean> {
    if (this.clearing) return false;
    this.clearing = true;
    this.mutation++;
    this.life++;
    this.clearViews();
    this.memory = clearedIjak(this.memory);
    this.emit();
    const task = this.writeChain.then(async () => {
      try {
        const next = await this.store.clear();
        this.memory = next;
        this.memoryWritable = true;
        this.temporary = false;
        this.announce();
        return true;
      } catch {
        this.temporary = true; // 실패한 삭제 이전의 기록을 현재 화면에 다시 가져오지 않는다.
        this.notice(JOURNAL_T.clearFailed);
        return false;
      }
    });
    this.writeChain = task.then(() => {}, () => {});
    try { return await task; }
    finally {
      this.clearing = false;
      this.clearViews();
      this.emit();
    }
  }
}
