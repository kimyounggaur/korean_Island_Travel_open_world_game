import { describe, expect, it } from 'vitest';
import { Journal, MAX_PHOTOS } from './journal';
import { MemoryStore, dataUrlToBlob, openJournalStore, MEMORY_NOTICE, type JournalStore } from './store';
import { StampBook } from './stamps';

const blob = (n = 1) => new Blob([new Uint8Array(n)], { type: 'image/jpeg' });
const photo = (slot: 'low' | 'high' | 'free', vp = 'buoy', level = -3) => ({ vp, slot, blob: blob(), clock: '12:00', level, t: 6 });
const stamp = (id: string) => ({ id, title: `도장 ${id}`, clock: '07:00', level: -2.1 });

async function make(store: JournalStore = new MemoryStore()) {
  const notes: string[] = [];
  const stamps = new StampBook();
  const j = new Journal(store, stamps, (m) => notes.push(m));
  await j.init();
  return { j, stamps, notes, store };
}

describe('항해록: 사진 짝', () => {
  it('썰물·밀물을 한 지점에 모두 넣으면 짝이 완성된다(한 번만)', async () => {
    const { j } = await make();
    const a = await j.addPhoto(photo('low'));
    expect(a).toMatchObject({ status: 'added', pairCompleted: false, replaced: false });
    const b = await j.addPhoto(photo('high'));
    expect(b).toMatchObject({ status: 'added', pairCompleted: true });
    const c = await j.addPhoto(photo('high'));
    expect(c).toMatchObject({ status: 'added', replaced: true, pairCompleted: false }); // 다시 찍으면 바꿔 넣을 뿐
    expect(j.pair('buoy').low).not.toBeNull();
    expect(j.pair('buoy').high).not.toBeNull();
    expect(j.count()).toBe(2);
  });

  it('지점마다 따로 짝을 맞춘다', async () => {
    const { j } = await make();
    await j.addPhoto(photo('low', 'a'));
    await j.addPhoto(photo('high', 'b'));
    expect(j.pair('a').high).toBeNull();
    expect(j.pair('b').low).toBeNull();
    expect(j.pairedIds.sort()).toEqual(['a', 'b']);
  });

  it('앨범은 가장 최근 사진이 앞에 온다', async () => {
    const { j } = await make();
    const a = await j.addPhoto(photo('free'));
    const b = await j.addPhoto(photo('free'));
    expect(a.status === 'added' && b.status === 'added').toBe(true);
    expect(j.album.map((p) => p.id)).toEqual([(b as { photo: { id: string } }).photo.id, (a as { photo: { id: string } }).photo.id]);
  });

  it('새 사진과 도장은 배지(안 본 기록)에 센다. 열어 보면 0', async () => {
    const { j, stamps } = await make();
    await j.addPhoto(photo('free'));
    stamps.add(stamp('x'));
    expect(j.unseen).toBe(2);
    j.markSeen();
    expect(j.unseen).toBe(0);
  });
});

describe('항해록: 60장 한도', () => {
  async function fill(j: Journal, n: number) {
    for (let i = 0; i < n; i++) await j.addPhoto(photo('free'));
  }

  it('60장이 차면 묻지 않고는 더 넣지 않는다', async () => {
    const { j } = await make();
    await fill(j, MAX_PHOTOS);
    expect(j.count()).toBe(60);
    expect((await j.addPhoto(photo('free'))).status).toBe('full');
    expect(j.count()).toBe(60);
  });

  it("dropOldest로 허락하면 앨범의 오래된 사진부터 지우고 넣는다", async () => {
    const { j } = await make();
    await fill(j, MAX_PHOTOS);
    const oldest = j.album[j.album.length - 1].id;
    const r = await j.addPhoto(photo('free'), { dropOldest: true });
    expect(r.status).toBe('added');
    expect(j.count()).toBe(60);
    expect(j.album.some((p) => p.id === oldest)).toBe(false);
  });

  it('짝 칸을 바꿔 찍는 것은 가득 차 있어도 된다', async () => {
    const { j } = await make();
    await j.addPhoto(photo('low'));
    await fill(j, MAX_PHOTOS - 1);
    expect(j.count()).toBe(60);
    expect((await j.addPhoto(photo('low'))).status).toBe('added');
    expect(j.count()).toBe(60);
  });
});

describe('항해록: 저장과 불러오기', () => {
  it('도장·사진·물음 카드 답이 저장소를 거쳐 다시 불러와진다', async () => {
    const store = new MemoryStore();
    const first = await make(store);
    first.stamps.add(stamp('a'));
    await first.j.addPhoto(photo('low'));
    await first.j.addPhoto(photo('high'));
    await first.j.addPhoto(photo('free'));
    first.j.answerQuiz({ ok: true, pick: '대개 두 번' });
    await new Promise((r) => setTimeout(r, 0)); // 저장이 끝나기를 기다린다

    const second = await make(store); // 새로고침한 것처럼 같은 저장소에서 다시 연다
    expect(second.stamps.all().map((s) => s.id)).toEqual(['a']);
    expect(second.j.pair('buoy').low).not.toBeNull();
    expect(second.j.pair('buoy').high).not.toBeNull();
    expect(second.j.album).toHaveLength(1);
    expect(second.j.quiz).toEqual({ ok: true, pick: '대개 두 번' });
    expect(second.j.count()).toBe(3);
  });

  it('물음 카드 답은 한 번만 받는다', async () => {
    const { j } = await make();
    j.answerQuiz({ ok: false, pick: '한 번' });
    j.answerQuiz({ ok: true, pick: '대개 두 번' });
    expect(j.quiz).toEqual({ ok: false, pick: '한 번' });
  });

  it('기록 지우기: 도장·사진·답이 모두 사라지고, 다시 열어도 없다', async () => {
    const store = new MemoryStore();
    const { j, stamps } = await make(store);
    stamps.add(stamp('a'));
    await j.addPhoto(photo('low'));
    await j.addPhoto(photo('free'));
    j.answerQuiz({ ok: true, pick: 'x' });
    await new Promise((r) => setTimeout(r, 0));
    await j.clearAll();
    expect(j.count()).toBe(0);
    expect(j.quiz).toBeNull();
    expect(stamps.all()).toHaveLength(0);
    const again = await make(store);
    expect(again.stamps.all()).toHaveLength(0);
    expect(again.j.count()).toBe(0);
    expect(again.j.quiz).toBeNull();
  });
});

describe('항해록: 저장이 안 되는 환경', () => {
  it('저장소를 못 열면 메모리로 돌고, 안내는 한 번만 한다', async () => {
    const store = await openJournalStore(undefined);
    expect(store.kind).toBe('memory');
    const { j, notes } = await make(store);
    await j.addPhoto(photo('free'));
    await j.addPhoto(photo('free'));
    expect(notes).toEqual([MEMORY_NOTICE]);
    expect(j.count()).toBe(2);
  });

  it('저장 도중 실패하면 이전 사진을 보존하고 다시 시도할 수 있다', async () => {
    class Broken extends MemoryStore {
      broken = false;
      override async writePhotoAtomic(...args: Parameters<MemoryStore['writePhotoAtomic']>): ReturnType<MemoryStore['writePhotoAtomic']> {
        if (this.broken) throw new Error('quota');
        return super.writePhotoAtomic(...args);
      }
    }
    const store = new Broken();
    // 불러오기는 되고 쓰기만 실패하는 저장소
    const notes: string[] = [];
    const j = new Journal(Object.assign(store, { kind: 'idb' as never }), new StampBook(), (m) => notes.push(m));
    await j.init();
    await j.addPhoto(photo('low'));
    const original = j.pair('buoy').low;
    store.broken = true;
    const a = await j.addPhoto(photo('low'));
    expect(a.status).toBe('cancelled');
    expect(j.pair('buoy').low).toBe(original);
    expect(j.count()).toBe(1);
    expect(notes.at(-1)).toContain('이전 사진은 그대로');
    store.broken = false;
    expect((await j.addPhoto(photo('low'))).status).toBe('added');
    expect(j.pair('buoy').low).not.toBe(original);
  });

  it('IndexedDB 열기가 던져도 메모리 저장소를 돌려준다', async () => {
    const factory = {
      open() {
        throw new Error('SecurityError');
      },
    } as unknown as IDBFactory;
    expect((await openJournalStore(factory)).kind).toBe('memory');
  });
});

describe('data URL 바꾸기', () => {
  it('JPEG data URL을 Blob으로 바꾼다', async () => {
    const b = dataUrlToBlob('data:image/jpeg;base64,AAEC');
    expect(b.type).toBe('image/jpeg');
    expect([...new Uint8Array(await b.arrayBuffer())]).toEqual([0, 1, 2]);
  });

  it('쉼표가 없는 잘못된 data URL은 오류를 던진다', () => {
    expect(() => dataUrlToBlob('not-a-data-url')).toThrow();
  });
});

describe('항해록: 비동기 쓰기 완료와 clearAll 직렬화', () => {
  it('addPhoto는 원자적 저장소 쓰기가 끝날 때까지 기다린다', async () => {
    let finishWrite!: () => void;
    let written = false;
    class SlowStore extends MemoryStore {
      override writePhotoAtomic(...args: Parameters<MemoryStore['writePhotoAtomic']>): ReturnType<MemoryStore['writePhotoAtomic']> {
        return new Promise(r => {
          finishWrite = async () => {
            const saved=await super.writePhotoAtomic(...args);
            written = true;
            r(saved);
          };
        });
      }
    }
    const store = new SlowStore();
    const { j } = await make(store);
    let resolved = false;
    const p = j.addPhoto(photo('free')).then((r) => {
      resolved = true;
      return r;
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(resolved).toBe(false);
    finishWrite();
    const res = await p;
    expect(res.status).toBe('added');
    expect(written).toBe(true);
  });

  it('느린 도장·사진 쓰기 직후 clearAll을 불러도 clear가 나중에 실행되어 저장소가 깨끗이 비워진다', async () => {
    class DelayedStore extends MemoryStore {
      override async putStamp(s: Parameters<MemoryStore['putStamp']>[0]): Promise<void> {
        await new Promise((r) => setTimeout(r, 15));
        await super.putStamp(s);
      }
      override async writePhotoAtomic(...args: Parameters<MemoryStore['writePhotoAtomic']>): ReturnType<MemoryStore['writePhotoAtomic']> {
        await new Promise((r) => setTimeout(r, 15));
        return super.writePhotoAtomic(...args);
      }
    }
    const store = new DelayedStore();
    const { j, stamps } = await make(store);
    stamps.add(stamp('slow'));
    const addP = j.addPhoto(photo('free'));
    await j.clearAll();
    await addP;
    const loaded = await store.load();
    expect(loaded.stamps).toEqual([]);
    expect(loaded.photos).toEqual([]);
  });

  it('다른 탭의 clearAll 뒤 updateSoijak 세대 충돌이 발생해도 djMemory가 구세대에 고착되지 않는다', async () => {
    const store = new MemoryStore();
    const { j } = await make(store);
    const savedDj = await j.updateDeokjeok({ type: 'observe', variation: 'fan' });
    expect(savedDj.ok).toBe(true);
    expect(j.deokjeokMemory.version).toBeGreaterThan(0);

    const staleSoijak = j.soijakMemory;
    await store.clear();
    const ok = await j.updateSoijak(staleSoijak, (d) => { d.metMinseo = true; });
    expect(ok).toBe(false);
    await new Promise((r) => setTimeout(r, 10));
    await j.refreshIjak();
    expect(j.deokjeokMemory.generation).toBe(1);
    expect(j.deokjeokMemory.version).toBe(0);
    expect(j.deokjeokMemory.seenPatterns).toEqual([]);
    expect(j.deokjeokWritable).toBe(true);
  });

  it('clearAll 저장소 실패 뒤 읽기 복구에 성공하면 soyaBook도 저장된 값으로 복원된다', async () => {
    class FailingClearStore extends MemoryStore {
      override async clear(): ReturnType<MemoryStore['clear']> {
        throw new Error('clear failed');
      }
    }
    const store = new FailingClearStore();
    const { j } = await make(store);
    const saved = await j.soyaBook.updateSettings({ paper: true });
    expect(saved.status).toBe('updated');
    expect(j.soyaBook.paper).toBe(true);
    expect(await j.clearAll()).toBe(false);
    expect(j.soyaBook.paper).toBe(true);
    expect(j.soyaBook.writable).toBe(true);
  });

  it('temporary 상태에서 seamanshipActive여도 refreshSeungbong은 최신 승봉도·소이작 세대를 반영한다', async () => {
    class FlakyStampStore extends MemoryStore {
      failOnce = false;
      override async putStamp(s: Parameters<MemoryStore['putStamp']>[0], g?: number): Promise<void> {
        if (this.failOnce) { this.failOnce = false; throw new Error('quota'); }
        await super.putStamp(s, g);
      }
    }
    const store = new FlakyStampStore();
    const { j, stamps } = await make(store);
    await j.reconcileSeamanship({ rest: false, lesson: false, nav: false, rope: false, depth: false, underseaLook: false, underseaPair: false });
    store.failOnce = true;
    stamps.add(stamp('temp-trigger'));
    await new Promise((r) => setTimeout(r, 10));
    await store.clear();
    await j.refreshSeungbong();
    expect(j.seungbongMemory.generation).toBe(1);
    expect(j.soijakMemory.generation).toBe(1);
  });
});
