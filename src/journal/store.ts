/**
 * 항해록 저장소. 도장, 사진(JPEG), 물음 카드 답을 이 기기 안에만 저장한다. 개인정보와 실제 날짜는 넣지 않는다.
 * IndexedDB를 작은 감싸개로 쓰고, 쓸 수 없는 환경(사생활 보호 모드 등)에서는 메모리로만 돈다.
 */
import type { Stamp } from './stamps';
import { JOURNAL_T } from '../ui/texts';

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
}

export interface QuizAnswer {
  ok: boolean;
  pick: string;
}

export interface Saved {
  stamps: Stamp[];
  photos: PhotoRecord[];
  quiz: QuizAnswer | null;
}

export interface JournalStore {
  readonly kind: 'idb' | 'memory';
  load(): Promise<Saved>;
  putStamp(s: Stamp): Promise<void>;
  putPhoto(p: PhotoRecord): Promise<void>;
  deletePhoto(id: string): Promise<void>;
  setQuiz(q: QuizAnswer): Promise<void>;
  clear(): Promise<void>;
}

/** 저장소가 메모리로만 돌 때 한 번 알리는 안내 */
export const MEMORY_NOTICE = JOURNAL_T.memoryNotice;

export class MemoryStore implements JournalStore {
  readonly kind = 'memory' as const;
  private stamps = new Map<string, Stamp>();
  private photos = new Map<string, PhotoRecord>();
  private quiz: QuizAnswer | null = null;

  async load(): Promise<Saved> {
    return { stamps: [...this.stamps.values()], photos: [...this.photos.values()], quiz: this.quiz };
  }
  async putStamp(s: Stamp): Promise<void> {
    this.stamps.set(s.id, { ...s });
  }
  async putPhoto(p: PhotoRecord): Promise<void> {
    this.photos.set(p.id, p);
  }
  async deletePhoto(id: string): Promise<void> {
    this.photos.delete(id);
  }
  async setQuiz(q: QuizAnswer): Promise<void> {
    this.quiz = { ...q };
  }
  async clear(): Promise<void> {
    this.stamps.clear();
    this.photos.clear();
    this.quiz = null;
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

  private async write(store: string, fn: (s: IDBObjectStore) => void): Promise<void> {
    const tx = this.db.transaction(store, 'readwrite');
    fn(tx.objectStore(store));
    await txDone(tx);
  }

  async load(): Promise<Saved> {
    const tx = this.db.transaction([S_STAMPS, S_PHOTOS, S_META], 'readonly');
    const [stamps, photos, quiz] = await Promise.all([
      asPromise(tx.objectStore(S_STAMPS).getAll() as IDBRequest<Stamp[]>),
      asPromise(tx.objectStore(S_PHOTOS).getAll() as IDBRequest<PhotoRecord[]>),
      asPromise(tx.objectStore(S_META).get('quiz') as IDBRequest<{ key: string; ok: boolean; pick: string } | undefined>),
    ]);
    return { stamps, photos, quiz: quiz ? { ok: quiz.ok, pick: quiz.pick } : null };
  }
  putStamp(s: Stamp): Promise<void> {
    return this.write(S_STAMPS, (st) => void st.put(s));
  }
  putPhoto(p: PhotoRecord): Promise<void> {
    return this.write(S_PHOTOS, (st) => void st.put(p));
  }
  deletePhoto(id: string): Promise<void> {
    return this.write(S_PHOTOS, (st) => void st.delete(id));
  }
  setQuiz(q: QuizAnswer): Promise<void> {
    return this.write(S_META, (st) => void st.put({ key: 'quiz', ok: q.ok, pick: q.pick }));
  }
  async clear(): Promise<void> {
    const tx = this.db.transaction([S_STAMPS, S_PHOTOS, S_META], 'readwrite');
    tx.objectStore(S_STAMPS).clear();
    tx.objectStore(S_PHOTOS).clear();
    tx.objectStore(S_META).clear();
    await txDone(tx);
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
