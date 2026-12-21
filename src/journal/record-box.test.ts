import { describe, expect, it, vi } from 'vitest';
import { Journal } from './journal';
import { decodeVillage, emptyVillage, mergeVillage, villageStampId, type VillageAction } from './record-box';
import { StampBook } from './stamps';
import { MemoryStore } from './store';

const testStamp = { title: 'Lookout', clock: '07:30', level: 2 };
const visit = { type: 'visitHint', id: 'soijak-lookout', stamp: testStamp } as const;
const create = async (store = new MemoryStore()) => {
  const notice = vi.fn();
  const j = new Journal(store, new StampBook(), notice);
  await j.init();
  return { j, store, notice };
};

describe('village records', () => {
  it('migrates an absent key and keeps only known, reachable IDs from malformed records', () => {
    expect(decodeVillage(undefined, 5).memory).toEqual(emptyVillage(5));
    const raw = {
      schema: 1, generation: 5, version: -1, read: [6, 3, 1, 1, 4, '9'],
      hints: { 'soijak-lookout': 'visited', largeBeach: 'locked', music: 'visited' },
      heard: ['doyun-low', 'doyun-low', 'x-ebb', 'chorong-high', 'chorong-morning'],
      lastNeapDay: Infinity, location: [1, 2],
    };
    expect(decodeVillage(raw, 5).memory).toEqual({
      ...emptyVillage(5), read: [1, 4, 6], hints: { 'soijak-lookout': 'visited', largeBeach: 'open' },
      heard: ['doyun-low', 'chorong-high'],
    });
    expect(decodeVillage(raw, 6).memory).toEqual(emptyVillage(6));
    expect(decodeVillage(raw, 4).writable).toBe(false);
    expect(decodeVillage({ ...raw, schema: 2 }, 5).writable).toBe(false);
  });

  it('merges replayed intents without reopening a visited target or counting repeats', () => {
    const base = emptyVillage();
    expect(mergeVillage(base, base, visit).ok).toBe(false);
    const read = mergeVillage(base, base, { type: 'readNote', id: 6 }).memory;
    const first = mergeVillage(read, base, visit);
    const second = mergeVillage(first.memory, base, { type: 'readNote', id: 1 });
    expect(second.memory).toMatchObject({ read: [1, 6], hints: { 'soijak-lookout': 'visited' }, version: 3 });
    expect(mergeVillage(second.memory, read, visit)).toMatchObject({ changed: false, ok: true, memory: second.memory });
    expect(mergeVillage(read, second.memory, visit).ok).toBe(false);
    expect(mergeVillage(read, base, { ...visit, stamp: { ...testStamp, level: NaN } }).ok).toBe(false);
    expect(mergeVillage(read, base, { type: 'hearLine', id: 'unknown' }).ok).toBe(false);
    expect(mergeVillage(read, base, { type: 'readNote', id: 3 } as unknown as VillageAction).ok).toBe(false);
    expect(base).toEqual(emptyVillage());
  });

  it('unions heard lines and protects the latest day from delayed writes', async () => {
    const { j, notice } = await create();
    const base = j.villageMemory;
    await Promise.all(['yeonok-ebb', 'chorong-extra', 'yeonok-ebb'].map(id => j.updateVillage({ type: 'hearLine', id }, base)));
    const day = await j.updateVillage({ type: 'markNeapDay', day: 0 }, base);
    expect(day).toMatchObject({ ok: true, changed: true, persisted: false });
    expect((await j.updateVillage({ type: 'markNeapDay', day: 0 }, base)).changed).toBe(false);
    expect((await j.updateVillage({ type: 'markNeapDay', day: 3 }, base)).ok).toBe(false);
    day.memory.heard.length = 0;
    expect(j.villageMemory).toMatchObject({ version: 3, heard: ['yeonok-ebb', 'chorong-extra'], lastNeapDay: 0 });
    expect(notice).toHaveBeenCalledTimes(1);
    expect(j.unseen).toBe(0);
  });

  it('serializes two memory clients and applies one committed stamp without calling putStamp', async () => {
    const { j: a, store } = await create();
    const { j: b } = await create(store);
    const put = vi.spyOn(store, 'putStamp');
    await Promise.all([a.updateVillage({ type: 'readNote', id: 1 }), b.updateVillage({ type: 'readNote', id: 6 })]);
    const both = await Promise.all([a.updateVillage(visit), b.updateVillage(visit)]);
    expect(both.filter(r => r.changed)).toHaveLength(1);
    expect(put).not.toHaveBeenCalled();
    expect(a.unseen + b.unseen).toBe(1);
    const saved = await store.load();
    expect(saved.stamps).toEqual([{ id: villageStampId(visit.id), ...testStamp }]);
    expect(saved.village).toMatchObject({ version: 3, read: [1, 6] });
    const snapshot = b.villageMemory;
    expect(await a.clearAll()).toBe(true);
    expect((await b.updateVillage({ type: 'readNote', id: 9 }, snapshot)).ok).toBe(false);
    expect(b.villageMemory).toEqual(emptyVillage(1));
    expect(b.stamps.all()).toHaveLength(0);
    expect((await store.load()).village).toEqual(emptyVillage(1));
  });

  it('never issues a stamp on failed storage and restores records if a clear fails', async () => {
    const { j, store } = await create();
    await j.updateVillage({ type: 'readNote', id: 1 });
    vi.spyOn(store, 'saveVillage').mockRejectedValueOnce(new Error('quota'));
    expect(await j.updateVillage(visit)).toMatchObject({ ok: false, changed: false, persisted: false });
    expect(j.unseen).toBe(0);
    expect(j.villageMemory.hints[visit.id]).toBe('open');
    expect(j.stamps.all()).toHaveLength(0);
    expect((await j.updateVillage(visit)).ok).toBe(true);
    vi.spyOn(store, 'clear').mockRejectedValueOnce(new Error('abort'));
    expect(await j.clearAll()).toBe(false);
    expect(j.villageMemory.hints[visit.id]).toBe('visited');
    expect(j.stamps.all()).toHaveLength(1);
  });

  it('does not let an older refresh replace newly committed data', async () => {
    const { j, store } = await create();
    const old = await store.load();
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    vi.spyOn(store, 'load').mockImplementationOnce(async () => { await gate; return old; });
    const pending = j.refreshIjak();
    await Promise.resolve();
    await j.updateVillage({ type: 'readNote', id: 7 });
    release();
    await pending;
    expect(j.villageMemory.read).toEqual([7]);
  });

  it('opens the first unseen category and does not persist the last tab', async () => {
    const { j, store } = await create();
    const input = { vp: '', slot: 'free', blob: new Blob(['x']), clock: '12:00', level: 0, t: 1 } as const;
    expect(j.firstUnseenTab).toBe('found');
    await j.addPhoto(input);
    expect(j.firstUnseenTab).toBe('photos');
    j.stamps.add({ id: 'discover', ...testStamp });
    expect(j.firstUnseenTab).toBe('found');
    expect(j.unseen).toBe(2);
    j.markSeen();
    await j.addPhoto(input);
    expect(j.firstUnseenTab).toBe('photos');
    expect((await create(store)).j.firstUnseenTab).toBe('found');
  });
});
