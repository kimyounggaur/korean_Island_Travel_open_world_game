import { describe, expect, it } from 'vitest';
import { Journal, MAX_PHOTOS, type PhotoView } from '../journal/journal';
import { MemoryStore, type Saved, type PinCheck, type StoreIjakResult } from '../journal/store';
import { StampBook } from '../journal/stamps';
import { type Greeting } from './greeting';
import { decodeIjak, defaultDisplay, defaultIjak, IJAK_BUOY, type IjakChanges, type IjakMemory } from './memory';
import { hasPair, makeDisplay, pairDisplay, pinPhoto, resolveDisplay, exhibitWillLosePhoto } from './exhibit';

const greeting: Greeting = { revision: 3, keys: [1, 3, 4, 5, 4], gapsMs: [0, 425, 425, 1070, 440], phase: 'waiting' };
const input = (slot: 'low' | 'high' | 'free' = 'free', vp = '') => ({
  slot, vp, clock: '08:00', level: 0, t: 1, blob: new Blob(['original'], { type: 'image/jpeg' }),
});
const make = async (store = new MemoryStore(), notices: string[] = []) => {
  const journal = new Journal(store, new StampBook(), notice => notices.push(notice));
  await journal.init();
  return journal;
};
async function capture(j: Journal, slot: 'low' | 'high' | 'free' = 'free', vp = ''): Promise<PhotoView> {
  const r = await j.addPhoto(input(slot, vp));
  if (r.status !== 'added') throw Error('capture failed');
  return r.photo;
}

describe('대이작도 기억의 스키마와 이전 항해록', () => {
  it('기본값이 독립적이고 깨진 가락·액자 한 칸만 복구한다', () => {
    const { memory, writable } = decodeIjak({
      schema: 1, version: 9, greeting: { ...greeting, gapsMs: [0, 1] },
      display: { left: { kind: 'slot', vp: 'other', slot: 'high' }, right: { kind: 'sketch', tide: 'high' } },
    });
    expect(writable).toBe(true);
    expect(memory).toMatchObject({ version: 9, greeting: null, display: {
      left: { kind: 'sketch', tide: 'high' }, right: { kind: 'sketch', tide: 'high' },
    } });
    expect(decodeIjak(undefined).memory).toEqual(defaultIjak());
    const future = decodeIjak({ schema: 2, version: 42, greeting });
    expect(future.memory.greeting).toBeNull();
    expect(future.writable).toBe(false);
  });

  it('기존 버전 1 사진, 도장, 답과 새 기억을 보존하고 복원한다', async () => {
    const store = new MemoryStore();
    await store.setQuiz({ ok: true, pick: 'x' });
    await store.putStamp({ id: 'x', title: '도장', clock: '01:00', level: 0 });
    await store.putPhoto({ id: 'p4', seq: 4, ...input() });
    const j = await make(store);
    const old = j.album[0];
    expect(old.displayTag).toBeUndefined();
    const pinned = pinPhoto(old);
    expect(old.displayTag).toBeUndefined(); // 선택 미리보기는 영속 기록을 수정하지 않는다.
    const display = { left: pinned, right: defaultDisplay().right };
    expect(resolveDisplay(j, display).left.kind).toBe('photo');
    expect((await j.updateIjak({ display, greeting })).ok).toBe(true);
    const data = await store.load();
    expect(data.photos).toHaveLength(1);
    expect(data.photos[0].displayTag).toMatch(/^[a-f0-9]{32}$/);
    const again = await make(store);
    expect(again.ijakMemory.greeting).toEqual(greeting);
    expect(resolveDisplay(again).left).toMatchObject({ kind: 'photo', photo: { id: 'p4' } });
    expect(again.quiz?.ok).toBe(true);
    expect(again.stamps.has('x')).toBe(true);
  });

  it('기능이 꺼진 권역은 기억을 덮어쓰지 않고 원래 사진 저장과 지우기를 유지한다', async () => {
    const store = new MemoryStore();
    const j = await make(store);
    const p = await capture(j);
    await j.updateIjak({ display: makeDisplay(p), greeting });
    const before = j.ijakMemory;
    await store.deletePhoto(p.id);
    const disabled = new Journal(store, new StampBook(), () => {}, false);
    await disabled.init();
    expect(disabled.ijakWritable).toBe(false);
    expect(disabled.ijakMemory).toEqual(before);
    expect((await disabled.updateIjak({ greeting: null })).ok).toBe(false);
    const next = await capture(disabled);
    expect(next.displayTag).not.toBe(p.displayTag);
    expect(decodeIjak((await store.load()).ijak).memory).toEqual(before);
    expect(await disabled.clearAll()).toBe(true);
    expect((await make(store)).ijakMemory.greeting).toBeNull();
  });
  it('상위 스키마는 기본 그림으로 읽고 새 변경으로 덮어쓰지 않는다', async () => {
    class FutureStore extends MemoryStore {
      override async load(): Promise<Saved> { return { ...await super.load(), ijak: { schema: 2, version: 10 } }; }
    }
    const j = await make(new FutureStore());
    expect(j.ijakWritable).toBe(false);
    const res = await j.updateIjak({ greeting });
    expect(res.ok).toBe(false);
    expect(j.ijakMemory.greeting).toBeNull();
  });
});

describe('전시 자료 참조', () => {
  it('같은 큰풀안 슬롯만 최신 사진을 따르고 다른 관측점은 짝이 아니다', async () => {
    const j = await make();
    await capture(j, 'high', IJAK_BUOY);
    await capture(j, 'low', 'other');
    expect(hasPair(j)).toBe(false);
    const high = j.pair(IJAK_BUOY).high!;
    expect((await j.updateIjak({ display: makeDisplay(high) })).ok).toBe(true);
    expect(resolveDisplay(j).right.kind).toBe('sketch');
    await capture(j, 'low', IJAK_BUOY);
    expect(hasPair(j)).toBe(true);
    expect(resolveDisplay(j).right.kind).toBe('sketch'); // 두 장을 자동으로 전시하지 않는다.
    await j.updateIjak({ display: pairDisplay() });
    const newer = await capture(j, 'high', IJAK_BUOY);
    expect(resolveDisplay(j).left).toMatchObject({ kind: 'photo', photo: { id: newer.id } });
    expect(j.count()).toBe(3);
  });
  it('60장에서 정리 거절 시 보존하고, 정리 수락 시 고정 액자를 그림으로 돌린다', async () => {
    const store = new MemoryStore();
    const j = await make(store);
    const oldest = await capture(j);
    await j.updateIjak({ display: makeDisplay(oldest) });
    for (let i = 1; i < MAX_PHOTOS; i++) await capture(j);
    expect(exhibitWillLosePhoto(j)).toBe(true);
    expect((await j.addPhoto(input())).status).toBe('full');
    expect(resolveDisplay(j).left.kind).toBe('photo');
    expect((await j.addPhoto(input(), { dropOldest: true })).status).toBe('added');
    expect(resolveDisplay(j).left.kind).toBe('sketch');
    expect(j.ijakMemory.display.left).toEqual(defaultDisplay().left);
    expect((await make(store)).ijakMemory.display.left).toEqual(defaultDisplay().left);
  });
  it('같은 p숫자가 재사용돼도 다른 표식의 사진이 대신 걸리지 않는다', async () => {
    const store = new MemoryStore();
    const j = await make(store);
    const p = await capture(j);
    await j.updateIjak({ display: makeDisplay(p) });
    await store.deletePhoto(p.id);
    await store.putPhoto({ ...input(), id: p.id, seq: p.seq, displayTag: 'f'.repeat(32) });
    const again = await make(store);
    expect(resolveDisplay(again).left.kind).toBe('sketch');
    expect(again.ijakMemory.display.left.kind).toBe('sketch');
  });
});

describe('동시 답례와 삭제', () => {
  it('독립적인 전시와 가락 변경을 병합하고 두 탭의 답례 사용은 한 번만 허용', async () => {
    const store = new MemoryStore();
    const a = await make(store), b = await make(store);
    const reversed = { left: defaultDisplay().right, right: defaultDisplay().left };
    expect((await a.updateIjak({ greeting: { ...greeting, phase: 'away' } })).ok).toBe(true);
    expect((await b.updateIjak({ display: reversed })).ok).toBe(true);
    const freshA = await make(store), freshB = await make(store);
    const changes = { greeting: { ...greeting, phase: 'answered' as const } };
    const results = await Promise.all([freshA.updateIjak(changes), freshB.updateIjak(changes)]);
    expect(results.filter(r => r.ok)).toHaveLength(1);
    const saved = await make(store);
    expect(saved.ijakMemory).toMatchObject({ greeting: changes.greeting, display: reversed });
  });
  it('기억 저장 진행 중 전체 삭제가 시작되면 쓰기 완료 후에도 재생 허가를 하지 않는다', async () => {
    let release!: () => void, started!: () => void;
    const waiting = new Promise<void>(r => { started = r; });
    class Slow extends MemoryStore {
      override async saveIjak(expected: IjakMemory, changes: IjakChanges, pins: readonly PinCheck[]): Promise<StoreIjakResult> {
        started();
        await new Promise<void>(r => { release = r; });
        return super.saveIjak(expected, changes, pins);
      }
    }
    const store = new Slow(), j = await make(store);
    const write = j.updateIjak({ greeting });
    await waiting;
    const clear = j.clearAll();
    expect(j.ijakMemory.greeting).toBeNull();
    release();
    expect((await write).ok).toBe(false);
    expect(await clear).toBe(true);
    expect((await make(store)).ijakMemory.greeting).toBeNull();
  });
  it('삭제 전에 연 다른 탭의 늦은 쓰기로 기억과 사진이 되살아나지 않는다', async () => {
    const store = new MemoryStore(), a = await make(store);
    await a.updateIjak({ greeting });
    await capture(a);
    const b = await make(store), c = await make(store);
    const before = b.ijakMemory;
    expect(await a.clearAll()).toBe(true);
    expect((await c.addPhoto(input())).status).toBe('cancelled');
    expect(c.count()).toBe(0);
    expect((await b.updateIjak({ greeting: { ...greeting, phase: 'away' } }, before)).ok).toBe(false);
    await expect(store.putPhoto({ ...input(), id: 'p99', seq: 99 }, before.generation)).rejects.toThrow();
    expect((await make(store)).count()).toBe(0);
    expect((await make(store)).ijakMemory.greeting).toBeNull();
  });
  it('저장 실패 시 세션 가락은 남기되 지속 저장이라 하지 않고, 삭제 실패를 구분', async () => {
    class Broken extends MemoryStore {
      override async saveIjak(): Promise<StoreIjakResult> { throw Error('quota'); }
      override async clear(): Promise<IjakMemory> { throw Error('blocked'); }
    }
    const notices: string[] = [];
    const j = await make(new Broken(), notices);
    expect(await j.updateIjak({ greeting })).toMatchObject({ ok: true, persisted: false });
    expect(j.ijakMemory.greeting).toEqual(greeting);
    expect(await j.clearAll()).toBe(false);
    expect(j.ijakMemory.greeting).toBeNull();
    expect(notices.at(-1)).toContain('기기 기록을 지우지 못했어요.');
  });
});
