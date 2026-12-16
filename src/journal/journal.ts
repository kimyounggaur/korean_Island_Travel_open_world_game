/**
 * 항해록: 도장, 관측 사진 짝(썰물·밀물), 앨범 사진, 물음 카드 답을 모아 두고 저장소에 맡긴다.
 * 저장이 안 되는 환경에서도 이번 접속 동안은 그대로 쓰이며, 한 번만 안내한다.
 */
import type { StampBook } from './stamps';
import { MEMORY_NOTICE, type JournalStore, type PhotoRecord, type PhotoSlot, type QuizAnswer } from './store';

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

export type AddResult = { status: 'added'; replaced: boolean; pairCompleted: boolean; photo: PhotoView } | { status: 'full' };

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

  constructor(
    private readonly store: JournalStore,
    readonly stamps: StampBook,
    private readonly notice: (msg: string) => void,
  ) {
    stamps.onAdd((s) => {
      this.unseen++;
      void this.enqueue(() => this.store.putStamp(s));
      this.emit();
    });
  }

  get storageKind(): 'idb' | 'memory' {
    return this.store.kind;
  }

  onChange(f: () => void): void {
    this.listeners.push(f);
  }

  private emit(): void {
    for (const f of this.listeners) f();
  }

  private warnOnce(): void {
    if (this.warned) return;
    this.warned = true;
    this.notice(MEMORY_NOTICE);
  }

  private enqueue(fn: () => Promise<void>): Promise<void> {
    const next = this.writeChain.then(fn).catch(() => this.warnOnce());
    this.writeChain = next;
    return next;
  }

  /** 저장된 기록을 불러온다. 저장소가 메모리뿐이면 한 번 안내한다. */
  async init(): Promise<void> {
    if (this.store.kind === 'memory') this.warnOnce();
    let saved;
    try {
      saved = await this.store.load();
    } catch {
      this.warnOnce();
      return;
    }
    const earned = this.stamps.all().filter((s) => !saved.stamps.some((x) => x.id === s.id));
    this.stamps.load([...saved.stamps, ...earned]);
    for (const s of earned) void this.enqueue(() => this.store.putStamp(s));
    const photos = [...saved.photos].sort((a, b) => a.seq - b.seq);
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
    this.quiz = saved.quiz;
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
    let n = this.album.length;
    for (const p of this.pairMap.values()) n += (p.low ? 1 : 0) + (p.high ? 1 : 0);
    return n;
  }

  /** 사진 하나를 넣는다. 가득 찼으면 'full'. dropOldest가 참이면 앨범의 오래된 사진부터 지우고 넣는다. */
  async addPhoto(inp: PhotoInput, opts: { dropOldest?: boolean } = {}): Promise<AddResult> {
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
    const had = !!(pair && pair.low && pair.high);
    const rec: PhotoRecord = { id: `p${++this.seq}`, vp: inp.vp, slot: inp.slot, seq: this.seq, clock: inp.clock, level: inp.level, t: inp.t, blob: inp.blob };
    const view: PhotoView = { ...rec, url: URL.createObjectURL(inp.blob) };
    if (pair && inp.slot !== 'free') {
      pair[inp.slot] = view;
      if (old) this.discard(old);
    } else {
      this.album.unshift(view);
    }
    this.unseen++;
    await this.enqueue(() => this.store.putPhoto(rec));
    this.emit();
    return { status: 'added', replaced: !!old, pairCompleted: !!(pair && pair.low && pair.high) && !had, photo: view };
  }

  /** 지워진 사진: 저장소에서 빼고 화면용 주소를 돌려준다 */
  private discard(v: PhotoView): void {
    URL.revokeObjectURL(v.url);
    void this.enqueue(() => this.store.deletePhoto(v.id));
  }

  async answerQuiz(q: QuizAnswer): Promise<void> {
    if (this.quiz) return;
    this.quiz = { ...q };
    // 답을 보여 준 직후 새로고침해도 기록이 남도록 쓰기 완료 후 알린다.
    await this.enqueue(() => this.store.setQuiz(q));
    this.emit();
  }

  markSeen(): void {
    if (this.unseen === 0) return;
    this.unseen = 0;
    this.emit();
  }

  /** 항해록 전체를 지운다(도장, 사진, 물음 카드 답) */
  async clearAll(): Promise<void> {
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
    await this.enqueue(() => this.store.clear());
    this.emit();
  }
}
