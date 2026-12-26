import { describe, expect, it } from 'vitest';
import { Journal } from './journal';
import { MemoryStore } from './store';
import { StampBook } from './stamps';
import { pinPhoto } from '../ijak/exhibit';
import type { Greeting } from '../ijak/greeting';
import { defaultSeungbong, resolveSoundGreeting, resolveSoundPhoto, type SoundRecipe } from '../seungbong/memory';

const recipe: SoundRecipe = { audioVersion: 1, seed: 37, site: 'N', focus: 'sea', seaPct: 63, tide: 'high', levelMm: 2670, minuteOfDay: 1005, weather: 'clear' };
const greeting: Greeting = { revision: 1, phase: 'waiting', keys: [1,2,3,4,5], gapsMs: [0,1500,1500,1500,1500] };
async function make(store = new MemoryStore()) {
  const j = new Journal(store,new StampBook(),()=>{});
  await j.init(); return j;
}
describe('shared journal / sound postcard lifecycle', () => {
  it('allows unrelated edits without revalidating old missing source refs', async () => {
    const store=new MemoryStore(), j=await make(store);
    await j.updateIjak({greeting});
    await j.updateSeungbong({type:'save',recipe});
    const added=await j.addPhoto({vp:'',slot:'free',blob:new Blob(['photo']),clock:'12:00',level:1,t:0});
    if(added.status!=='added') throw Error('photo');
    const cover=pinPhoto(added.photo);
    if(cover.kind!=='pinned') throw Error('pin');
    const greetingRef={generation:0,revision:1};
    expect((await j.updateSeungbong({type:'edit',id:'sb1',revision:1,cover,greetingRef})).ok).toBe(true);
    await j.updateIjak({greeting:{...greeting,revision:2}});
    expect(resolveSoundGreeting(greetingRef,j.ijakMemory)).toBeNull();
    // Replacing an existing album photo removes the pinned original.
    const saved=await store.load();
    const old=saved.photos.find(p=>p.id===cover.id)!;
    await store.putPhoto({...old,displayTag:'different-source'});
    await j.refreshSeungbong();
    expect(resolveSoundPhoto(cover,j.album)).toBeNull();
    const existing=j.seungbongMemory.cards[0];
    expect((await j.updateSeungbong({type:'edit',id:existing.id,revision:existing.revision,cover,greetingRef,handle:'wave'})).ok).toBe(true);
    expect(j.seungbongMemory.cards[0]).toMatchObject({cover,greetingRef,handle:'wave',soundRevision:1,phase:'waiting'});
    expect((await make(store)).seungbongMemory).toEqual(j.seungbongMemory);
  });
  it('failed clear recovers all durable sound records without erasing other owners', async () => {
    class FailClear extends MemoryStore {
      override async clear() { throw Error('quota'); return super.clear(); }
    }
    const store=new FailClear(),j=await make(store);
    await j.updateIjak({greeting});
    await j.updateSeungbong({type:'save',recipe});
    const expected=j.seungbongMemory;
    expect(await j.clearAll()).toBe(false);
    expect(j.seungbongMemory).toEqual(expected);
    expect(j.ijakMemory.greeting).toEqual(greeting);
    expect(j.seungbongWritable).toBe(true);
  });
  it('clear in another journal advances a shared generation and invalidates all stale sound writes', async () => {
    const store=new MemoryStore(), a=await make(store),b=await make(store);
    await a.updateIjak({greeting});
    await a.updateSeungbong({type:'save',recipe});
    await b.refreshSeungbong();
    expect(b.seungbongMemory.cards).toHaveLength(1);
    expect(await a.clearAll()).toBe(true);
    await b.refreshSeungbong();
    expect(b.seungbongMemory).toEqual(defaultSeungbong(1));
    expect(b.ijakMemory.greeting).toBeNull();
  });
  it('compares versions at commit time and rejects stale edits even when another journal already saved', async () => {
    const store=new MemoryStore(), a=await make(store), b=await make(store);
    await a.updateSeungbong({type:'save',recipe});
    await b.refreshSeungbong();
    const stale=b.seungbongMemory;
    expect((await a.updateSeungbong({type:'edit',id:'sb1',revision:1,handle:'wave'})).ok).toBe(true);
    const conflict=await b.updateSeungbong({type:'edit',id:'sb1',revision:1,handle:'needle'},stale);
    expect(conflict.status).toBe('conflict');
    expect(conflict.memory.cards[0]).toMatchObject({handle:'wave',revision:2});
    expect((await make(store)).seungbongMemory.cards[0].handle).toBe('wave');
    expect(await a.clearAll()).toBe(true);
    const late=await b.updateSeungbong({type:'save',recipe},stale);
    expect(late.status).toBe('generation');
    expect((await make(store)).seungbongMemory).toEqual(defaultSeungbong(1));
  });
  it('a recovered initially unavailable store observes a newer shared deletion generation', async () => {
    class OnceUnavailable extends MemoryStore {
      unavailable=false;
      override async load(){if(this.unavailable)throw new Error('storage access');return super.load();}
    }
    const store=new OnceUnavailable(), durable=await make(store);
    store.unavailable=true;
    const session=await make(store);
    expect((await session.updateSeungbong({type:'save',recipe})).persisted).toBe(false);
    expect(session.seungbongMemory.cards).toHaveLength(1);
    store.unavailable=false;
    await session.refreshSeungbong();
    expect(session.seungbongMemory.cards).toHaveLength(1);
    expect(await durable.clearAll()).toBe(true);
    await session.refreshSeungbong();
    expect(session.seungbongMemory).toEqual(defaultSeungbong(1));
    expect(session.seungbongWritable).toBe(true);
  });
  it('a mid-session quota error does not evict a card or install an uncommitted edit', async () => {
    class FullStore extends MemoryStore {
      blocked=false;
      override async saveSeungbong(...args:Parameters<MemoryStore['saveSeungbong']>){
        if(this.blocked)throw new Error('quota');return super.saveSeungbong(...args);
      }
    }
    const store=new FullStore(), j=await make(store);
    for(let i=0;i<12;i++)expect((await j.updateSeungbong({type:'save',recipe:{...recipe,seed:i}})).ok).toBe(true);
    const previous=j.seungbongMemory;
    store.blocked=true;
    expect((await j.updateSeungbong({type:'save',recipe,replaceId:'sb1'})).status).toBe('storage-error');
    expect(j.seungbongMemory).toEqual(previous);
    expect((await j.updateSeungbong({type:'edit',id:'sb1',revision:1,handle:'needle'})).status).toBe('storage-error');
    expect((await make(store)).seungbongMemory).toEqual(previous);
    store.blocked=false;
    const result=await j.updateSeungbong({type:'save',recipe,replaceId:'sb1'});
    expect(result.ok).toBe(true);
    expect(result.memory.cards).toHaveLength(12);
    expect(result.memory.cards.some(card=>card.id==='sb1')).toBe(false);
    expect(result.memory.cards.at(-1)?.id).toBe('sb13');
  });

});
