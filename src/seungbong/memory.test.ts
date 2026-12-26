import { describe, expect, it } from 'vitest';
import { Journal } from '../journal/journal';
import { MemoryStore, type Saved, type StoreSeungbongResult } from '../journal/store';
import { StampBook } from '../journal/stamps';
import { pinPhoto } from '../ijak/exhibit';
import { type Greeting } from '../ijak/greeting';
import {
  activeSoundCard, applySeungbong, decodeRecipe, decodeSeungbong, defaultSeungbong, MAX_SOUND_CARDS, resolveSoundGreeting, resolveSoundPhoto, soundDurationMs,
  type SoundRecipe, type SeungbongExpected, type SeungbongAction,
} from './memory';

const recipe: SoundRecipe = { audioVersion: 1, seed: 3713, site: 'N', focus: 'pebble', seaPct: 63, tide: 'high', levelMm: 2670, minuteOfDay: 1005, weather: 'clear' };
async function make(store = new MemoryStore()) {
  const j = new Journal(store, new StampBook(), () => {});
  await j.init();
  return j;
}
async function save(j: Journal, r = recipe) { return j.updateSeungbong({ type: 'save', recipe: r }); }

describe('승봉도 엽서 저장 계약', () => {
  it('빈 항해록에 고정한 조합과 최초 발견을 한 번만 저장한다', async () => {
    const store = new MemoryStore();
    const j = await make(store);
    const expected = j.seungbongMemory;
    expect(expected).toEqual(defaultSeungbong());
    const [a, b] = await Promise.all([j.updateSeungbong({ type: 'save', recipe }, expected), j.updateSeungbong({ type: 'save', recipe }, expected)]);
    expect(a).toMatchObject({ ok: true, persisted: false, status: 'saved' });
    expect(b.status).toBe('conflict');
    const restored = await make(store);
    expect(restored.seungbongMemory).toMatchObject({ version: 1, nextId: 2, discovered: ['pebble'], activeCardId: 'sb1' });
    expect(activeSoundCard(restored.seungbongMemory)).toMatchObject({ recipe, phase: 'waiting', bellBeat: null, soundRevision: 1 });
    expect(j.ijakMemory.greeting).toBeNull();
  });
  it('12장 한도, 명시적 교체, 비재사용 ID와 발견 보존', async () => {
    const j = await make();
    for (let n = 0; n < MAX_SOUND_CARDS; n++) expect((await save(j)).ok).toBe(true);
    const full = j.seungbongMemory;
    expect(full.activeCardId).toBe('sb1');
    expect((await save(j)).status).toBe('full');
    expect(j.seungbongMemory).toEqual(full);
    expect((await j.updateSeungbong({ type: 'save', recipe: { ...recipe, focus: 'pine' }, replaceId: 'sb2' })).ok).toBe(true);
    expect(j.seungbongMemory.cards.map(c => c.id)).not.toContain('sb2');
    expect(j.seungbongMemory.cards.at(-1)?.id).toBe('sb13');
    const c = j.seungbongMemory.cards[0];
    await j.updateSeungbong({ type: 'display', id: c.id });
    await j.updateSeungbong({ type: 'delete', id: c.id, revision: c.revision });
    expect(j.seungbongMemory).toMatchObject({ activeCardId: null, displayCardId: null, discovered: ['pebble', 'pine'] });
  });
  it('원본 참조와 손잡이 수정은 소리 개정·방문 상태와 다른 섬 기록을 유지한다', async () => {
    const j = await make();
    const greeting: Greeting = { revision: 1, phase: 'waiting', keys: [1, 2, 3, 4, 5], gapsMs: [0, 1500, 1500, 1500, 1500] };
    await j.updateIjak({ greeting });
    await save(j);
    const input = { vp: '', slot: 'free' as const, blob: new Blob(['photo']), clock: '12:00', level: 1, t: 0 };
    const p = await j.addPhoto(input);
    if (p.status !== 'added') throw Error('photo');
    const cover = pinPhoto(p.photo);
    if (cover.kind !== 'pinned') throw Error('pin');
    expect((await j.updateSeungbong({ type: 'edit', id: 'sb1', revision: 1, handle: 'wave', cover, greetingRef: { generation: 0, revision: 1 } })).ok).toBe(true);
    const c = j.seungbongMemory.cards[0];
    expect(c).toMatchObject({ revision: 2, soundRevision: 1, phase: 'waiting', recipe, handle: 'wave' });
    expect(resolveSoundPhoto(c.cover, j.album)?.id).toBe(p.photo.id);
    expect(soundDurationMs(resolveSoundGreeting(c.greetingRef, j.ijakMemory))).toBe(16_300);
    expect(j.ijakMemory.greeting).toEqual(greeting);
    await j.updateIjak({ greeting: { ...greeting, revision: 2 } });
    expect(resolveSoundGreeting(c.greetingRef, j.ijakMemory)).toBeNull();
    const badRef = { ...cover, tag: '0123456789abcdef' };
    expect((await j.updateSeungbong({ type: 'edit', id: 'sb1', revision: 2, cover: badRef })).status).toBe('invalid');
    expect(j.seungbongMemory.cards[0]).toEqual(c);
  });
  it('답례의 실제 박을 한번만 기록하고 계절·다시듣기는 답례를 변경하지 않는다', async () => {
    const j = await make();
    await save(j);
    const target = { id: 'sb1', soundRevision: 1 };
    expect((await j.updateSeungbong({ type: 'phase', ...target, phase: 'ready' })).ok).toBe(false);
    await j.updateSeungbong({ type: 'phase', ...target, phase: 'away' });
    await j.updateSeungbong({ type: 'phase', ...target, phase: 'ready' });
    const expected = j.seungbongMemory;
    const reply = { type: 'phase', ...target, phase: 'answered', bellBeat: 14 } as const;
    expect((await j.updateSeungbong(reply, expected)).status).toBe('saved');
    const answered = j.seungbongMemory;
    expect((await j.updateSeungbong(reply, expected)).status).toBe('unchanged');
    expect(j.seungbongMemory).toEqual(answered);
    expect((await j.updateSeungbong({ ...reply, bellBeat: 13 })).ok).toBe(false);
    await j.updateSeungbong({ type: 'season', season: 'winter' });
    expect(j.seungbongMemory.cards[0]).toEqual(answered.cards[0]);
  });
  it('다른 창의 버전·초기화와 충돌하면 원래 작품을 되살리지 않는다', async () => {
    const store = new MemoryStore(), a = await make(store), b = await make(store);
    await save(a);
    expect((await save(b)).status).toBe('conflict');
    expect(b.seungbongMemory.cards).toHaveLength(1);
    const stale = b.seungbongMemory;
    await a.clearAll();
    const result = await b.updateSeungbong({ type: 'edit', id: 'sb1', revision: 1, handle: 'needle' }, stale);
    expect(result).toMatchObject({ ok: false, status: 'generation' });
    expect(result.memory.cards).toHaveLength(0);
    expect(result.memory.generation).toBe(1);
    expect((await make(store)).seungbongMemory).toEqual(defaultSeungbong(1));
  });
  it('쓰기 실패는 기존 카드와 초안 비교 버전을 변경하지 않는다', async () => {
    class QuotaStore extends MemoryStore {
      fail = false;
      override async saveSeungbong(expected: SeungbongExpected, action: SeungbongAction): Promise<StoreSeungbongResult> {
        if (this.fail) throw Error('quota');
        return super.saveSeungbong(expected, action);
      }
    }
    const store = new QuotaStore(), j = await make(store);
    await save(j);
    const original = j.seungbongMemory;
    store.fail = true;
    expect((await save(j, { ...recipe, seaPct: 13 })).status).toBe('storage-error');
    expect(j.seungbongMemory).toEqual(original);
    store.fail = false;
    expect((await j.updateSeungbong({ type: 'save', recipe }, original)).ok).toBe(true);
  });
  it('모르는 스키마를 덮어쓰지 않고 중복·손상 행은 격리한다', async () => {
    class FutureStore extends MemoryStore {
      override async load(): Promise<Saved> { return { ...await super.load(), seungbong: { schema: 2, version: 10, generation: 0, cards: [] } }; }
    }
    const future = await make(new FutureStore());
    expect(future.seungbongWritable).toBe(false);
    expect((await save(future)).status).toBe('readonly');
    const { memory } = applySeungbong(defaultSeungbong(), defaultSeungbong(), { type: 'save', recipe });
    const card = memory.cards[0];
    const damaged = decodeSeungbong({ ...memory, cards: [card, card, { ...card, id: 'sb2', recipe: { ...recipe, seaPct: -1 } }] });
    expect(damaged.writable).toBe(false);
    expect(damaged.quarantined).toBe(1);
    expect(damaged.memory.cards).toHaveLength(2);
    expect(damaged.memory.cards[1].recipe).toBeNull();
    expect(damaged.memory.cards[1].cover).toEqual({ kind: 'default' });
    expect(decodeRecipe({ ...recipe, focus: 'roofRain' })).toBeNull();
    expect(decodeRecipe({ ...recipe, audioVersion: 2 })).toMatchObject({ audioVersion: 2 });
  });
});
