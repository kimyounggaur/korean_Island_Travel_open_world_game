/**
 * 항해록 저장소. 도장, 사진(JPEG), 물음 카드 답을 이 기기 안에만 저장한다. 개인정보와 실제 날짜는 넣지 않는다.
 * IndexedDB를 작은 감싸개로 쓰고, 쓸 수 없는 환경(사생활 보호 모드 등)에서는 메모리로만 돈다.
 */
import type { Stamp } from './stamps';
import { JOURNAL_T } from '../ui/texts';
import { clearedIjak, cloneIjak, decodeIjak, IJAK_MEMORY_KEY, mergeIjak, type IjakChanges, type IjakMemory } from '../ijak/memory';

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
}

export interface JournalStore {
  readonly kind: 'idb' | 'memory';
  load(): Promise<Saved>;
  putStamp(s: Stamp, generation?: number): Promise<void>;
  putPhoto(p: PhotoRecord, generation?: number): Promise<void>;
  deletePhoto(id: string, generation?: number): Promise<void>;
  setQuiz(q: QuizAnswer, generation?: number): Promise<void>;
  saveIjak(expected: IjakMemory, changes: IjakChanges, pins: readonly PinCheck[]): Promise<StoreIjakResult>;
  clear(): Promise<IjakMemory>;
}

export interface PinCheck { expected: PhotoRecord; tag: string }
export interface StoreIjakResult { ok: boolean; memory: IjakMemory; writable: boolean }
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
      actual.blob.size !== old.blob.size || actual.blob.type !== old.blob.type) return null;
  return { ...actual, displayTag: check.tag };
}

/** 저장소가 메모리로만 돌 때 한 번 알리는 안내 */
export const MEMORY_NOTICE = JOURNAL_T.memoryNotice;

export class MemoryStore implements JournalStore {
  readonly kind = 'memory' as const;
  private stamps = new Map<string, Stamp>();
  private photos = new Map<string, PhotoRecord>();
  private quiz: QuizAnswer | null = null;
  private ijak: unknown;

  async load(): Promise<Saved> {
    return { stamps: [...this.stamps.values()], photos: [...this.photos.values()], quiz: this.quiz, ijak: this.ijak ? structuredClone(this.ijak) : undefined };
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
  async clear(): Promise<IjakMemory> {
    this.stamps.clear();
    this.photos.clear();
    this.quiz = null;
    const next = clearedIjak(decodeIjak(this.ijak).memory);
    this.ijak = cloneIjak(next);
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
    const [stamps, photos, quiz, ijak] = await Promise.all([
      asPromise(tx.objectStore(S_STAMPS).getAll() as IDBRequest<Stamp[]>),
      asPromise(tx.objectStore(S_PHOTOS).getAll() as IDBRequest<PhotoRecord[]>),
      asPromise(tx.objectStore(S_META).get('quiz') as IDBRequest<{ key: string; ok: boolean; pick: string } | undefined>),
      asPromise(tx.objectStore(S_META).get(IJAK_MEMORY_KEY)),
    ]);
    return { stamps, photos, quiz: quiz ? { ok: quiz.ok, pick: quiz.pick } : null, ijak };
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
  async clear(): Promise<IjakMemory> {
    const tx = this.db.transaction([S_STAMPS, S_PHOTOS, S_META], 'readwrite');
    const done = txDone(tx);
    const meta = tx.objectStore(S_META);
    try {
      const next = clearedIjak(decodeIjak(await asPromise(meta.get(IJAK_MEMORY_KEY))).memory);
      tx.objectStore(S_STAMPS).clear();
      tx.objectStore(S_PHOTOS).clear();
      meta.clear();
      // 개인정보가 아닌 삭제 버전만 남겨 다른 탭의 늦은 쓰기를 차단한다.
      meta.put({ key: IJAK_MEMORY_KEY, ...next });
      await done;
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
