import { describe, expect, it, vi } from 'vitest';
import { Journal } from './journal';
import { decodeVillage, emptyVillage, mergeVillage, villageStorageRecord, villageStampId, type VillageAction } from './record-box';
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
      ...emptyVillage(5), read: [1, 4, 6], hints: { 'soijak-lookout': 'visited', largeBeach: 'open' }, bindings:{1:'soijak-lookout',4:'largeBeach',6:'soijak-lookout'},
      heard: ['doyun-low', 'chorong-high'],
    });
    expect(decodeVillage(raw, 6).memory).toEqual(emptyVillage(6));
    expect(decodeVillage(raw, 4).writable).toBe(false);
    expect(decodeVillage({ ...raw, schema: 3 }, 5).writable).toBe(false);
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
    expect(mergeVillage(read, base, { type: 'readNote', id: 13 } as unknown as VillageAction).ok).toBe(false);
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

  it('coalesced notebook badge preserves photo/stamp precedence and clears on opening',async()=>{
    const {j}=await create();
    j.noteNotebookEvidence();
    expect(j.unseen).toBe(1);
    expect(j.firstUnseenTab).toBe('notebook');
    await j.addPhoto({vp:'',slot:'free',blob:new Blob(['x']),clock:'12:00',level:0,t:1});
    expect(j.firstUnseenTab).toBe('photos');
    j.noteNotebookEvidence();
    expect(j.firstUnseenTab).toBe('photos');
    j.stamps.add({id:'book-test',...testStamp});
    expect(j.firstUnseenTab).toBe('found');
    j.markSeen();expect(j.unseen).toBe(0);
    j.noteNotebookEvidence();expect(j.firstUnseenTab).toBe('notebook');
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

describe('integrated village memory V2',()=>{
  it('keeps accepted revision stable, rejects late prior acceptances, and commits an earned lamp quest once',async()=>{
    const {j,store}=await create();
    await j.updateVillage({type:'acceptAsk',id:'doyun'});
    const old=j.villageMemory.asks.doyun!.revision;
    await j.updateVillage({type:'dropAsk',id:'doyun',revision:old});
    await j.updateVillage({type:'acceptAsk',id:'doyun'});
    const revision=j.villageMemory.asks.doyun!.revision;
    expect(revision).not.toBe(old);
    expect((await j.updateVillage({type:'tellAsk',id:'doyun',revision,stamp:testStamp})).ok).toBe(false);
    await j.updateVillage({type:'observeLamp'});
    await j.updateVillage({type:'finishLamp',method:'interval'});
    expect((await j.updateVillage({type:'tellAsk',id:'doyun',revision:old,stamp:testStamp})).ok).toBe(false);
    const tell={type:'tellAsk',id:'doyun',revision,stamp:testStamp} as const;
    expect((await j.updateVillage(tell)).changed).toBe(true);
    expect((await j.updateVillage(tell)).changed).toBe(false);
    expect((await j.updateVillage({type:'returnAsk',id:'doyun',revision,phase:'changed'})).ok).toBe(false);
    for(const phase of ['away','landed','changed'] as const)expect((await j.updateVillage({type:'returnAsk',id:'doyun',revision,phase})).ok).toBe(true);
    expect(j.villageMemory.asks.doyun).toMatchObject({state:'changed',revision});
    expect((await store.load()).stamps).toEqual([{id:'village-ask-doyun',...testStamp}]);
  });
  it('supports independent monotone observation, evidence and tune data with no duplicate stamp',async()=>{
    const {j,store}=await create();
    const base=j.villageMemory;
    await Promise.all([
      j.updateVillage({type:'observeLook',id:'k11:left',phase:'low'},base),
      j.updateVillage({type:'observeLook',id:'k11:right',phase:'high'},base),
      j.updateVillage({type:'addEvidence',id:'b03',kind:'heard',source:'line:doyun-low'},base),
    ]);
    expect(j.villageMemory.looked).toEqual({'k11:left':{any:true,low:true},'k11:right':{any:true,high:true}});
    for(const id of ['daeijak','soijak'] as const){
      await j.updateVillage({type:'hearTune',id});
      await j.updateVillage({type:'learnTune',id});
      await j.updateVillage({type:'carryTune',from:id,to:'seungbong',stamp:testStamp});
    }
    expect(j.villageMemory.tunes.carried).toEqual(['daeijak>seungbong','soijak>seungbong']);
    expect((await store.load()).stamps).toEqual([{id:'village-tune-seungbong',...testStamp}]);
    const fresh=(await create(store)).j;
    expect(fresh.villageMemory).toEqual(j.villageMemory);
    expect(await fresh.clearAll()).toBe(true);
    expect((await j.updateVillage({type:'observeLook',id:'k01'},base)).ok).toBe(false);
  });
  it('restores historical and new routes from a minimal V2 record without rewriting the journal',async()=>{
    const {j}=await create();
    for(const id of [1,2,4,6,7,8,9] as const)
      await j.updateVillage({type:'readNote',id,target:id===1?'buoy-keunpulan':undefined});
    const m=j.villageMemory,record=villageStorageRecord(m);
    expect(record.bindings).toEqual({1:'buoy-keunpulan'});
    expect(m.bindings[6]).toEqual('soijak-lookout');
    expect(decodeVillage(record,m.generation)).toEqual({memory:m,writable:true});
  });
  it('atomically records the second paper at low water and rejects a stale return',async()=>{
    const {j,store}=await create();
    const read={type:'readAndFinishChain',stamp:testStamp} as const;
    expect((await j.updateVillage(read)).ok).toBe(false);
    await j.updateVillage({type:'readNote',id:11});
    await j.updateVillage({type:'readChain',from:'first'});
    const start=j.villageMemory;
    expect((await j.updateVillage({...read,stamp:{...testStamp,level:NaN}})).ok).toBe(false);
    expect((await j.updateVillage(read)).changed).toBe(true);
    expect(j.villageMemory).toMatchObject({version:start.version+1,chain:{state:'awaitDaeijak',returnPhase:'away'}});
    expect((await j.updateVillage(read,start)).changed).toBe(false);
    expect((await store.load()).stamps).toEqual([{id:'village-chain-tidal-path',...testStamp}]);
    await j.updateVillage({type:'returnChain',phase:'landed'});
    const landed=j.villageMemory;
    await j.updateVillage({type:'returnChain',phase:'away'});
    expect((await j.updateVillage({type:'returnChain',phase:'returned'},landed)).ok).toBe(false);
    expect(j.villageMemory.chain.returnPhase).toEqual('away');
    await j.clearAll();
    expect((await j.updateVillage(read,start)).ok).toBe(false);
    expect((await store.load()).stamps).toHaveLength(0);
  });
  it('advances a chain only in order and leaves one terminal stamp',async()=>{
    const {j,store}=await create();
    expect((await j.updateVillage({type:'readChain',from:'second'})).ok).toBe(false);
    await j.updateVillage({type:'readNote',id:11});
    expect(j.villageMemory.chain.state).toBe('first');
    await j.updateVillage({type:'readChain',from:'first'});
    await j.updateVillage({type:'readChain',from:'second'});
    expect((await j.updateVillage({type:'finishChain',stamp:testStamp})).ok).toBe(true);
    expect((await j.updateVillage({type:'finishChain',stamp:testStamp})).changed).toBe(false);
    expect((await j.updateVillage({type:'returnChain',phase:'returned'})).ok).toBe(false);
    await j.updateVillage({type:'returnChain',phase:'landed'});
    await j.updateVillage({type:'returnChain',phase:'returned'});
    expect(j.villageMemory.chain.state).toBe('returned');
    expect((await store.load()).stamps).toEqual([{id:'village-chain-tidal-path',...testStamp}]);
  });
});

describe('durable evidence and cross-tab changes',()=>{
  it('accepts a pre-existing wrong quiz answer and does not duplicate the Haneul award',async()=>{
    const {j,store}=await create();
    await j.answerQuiz({ok:false,pick:'아무 때나'});
    await j.updateVillage({type:'acceptAsk',id:'haneul'});
    const revision=j.villageMemory.asks.haneul!.revision;
    const action={type:'tellAsk',id:'haneul',revision,stamp:testStamp} as const;
    expect((await j.updateVillage(action)).changed).toBe(true);
    expect((await j.updateVillage(action)).changed).toBe(false);
    expect((await store.load()).stamps).toEqual([{id:'village-ask-haneul',...testStamp}]);
  });
  it('checks latest display and low photo, rejects a stale display even if the other tab saw it',async()=>{
    const {j,store}=await create();
    const low={vp:'buoy-keunpulan',slot:'low',clock:'12:00',level:-2.4,t:6,blob:new Blob(['x'])} as const;
    await j.addPhoto(low);
    await j.updateVillage({type:'acceptAsk',id:'yeonok'});
    const revision=j.villageMemory.asks.yeonok!.revision;
    const tell={type:'tellAsk',id:'yeonok',revision,stamp:testStamp} as const;
    expect((await j.updateVillage(tell)).ok).toBe(false);
    const display={left:{kind:'slot',vp:'buoy-keunpulan',slot:'low'},right:{kind:'sketch',tide:'high'}} as const;
    expect((await j.updateIjak({display})).ok).toBe(true);
    const tab=(await create(store)).j;
    expect(tab.ijakMemory.display).toEqual(display);
    await j.updateIjak({display:{left:{kind:'sketch',tide:'low'},right:{kind:'sketch',tide:'high'}}});
    expect((await tab.updateVillage(tell)).ok).toBe(false);
    expect((await j.updateIjak({display})).ok).toBe(true);
    expect((await tab.updateVillage(tell)).ok).toBe(true);
    expect((await store.load()).stamps).toContainEqual({id:'village-ask-yeonok',...testStamp});
  });
});
