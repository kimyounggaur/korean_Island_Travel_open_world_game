import { describe, expect, it } from 'vitest';
import { Journal } from './journal';
import { MemoryStore } from './store';
import { StampBook } from './stamps';
import { blankCard, emptySoijak } from '../soijak/memory';
import { defaultPotteryDesign } from '../mungap/pottery';
import { DEFAULT_FLAG } from '../deokjeok/flag';
import { activeFlag } from '../deokjeok/memory';
import { examplePage } from '../soya/book';

describe('island memories share the journal without overwriting each other', () => {
  it('validates cross-island postcard owner revision transactionally and reads it across regions',async()=>{
    const store=new MemoryStore(),author=new Journal(store,new StampBook(),()=>{});
    await author.init();const card=blankCard('s1');
    expect(await author.updateSoijak(author.soijakMemory,draft=>{draft.cards.push(card);draft.nextCard++;})).toBe(true);
    const reader=new Journal(store,new StampBook(),()=>{},false,false);await reader.init();
    expect(reader.soijakWritable).toBe(false);
    expect(reader.soijakSourceMemory?.cards[0]).toEqual(card);
    const cabin=reader.deokjeokMemory.cabin,ref={kind:'soijak',cardId:card.id,revision:card.revision,face:'cover',generation:0,angle:0} as const;
    const write=await store.saveDeokjeok(reader.deokjeokMemory,{type:'cabin',cabin:{...cabin,wallA:ref}});
    expect(write.ok).toBe(true);
    expect((await store.load()).deokjeok).toMatchObject({cabin:{wallA:ref}});
    expect(await author.updateSoijak(author.soijakMemory,draft=>{draft.cards[0].revision++;draft.cards[0].caption='변경';})).toBe(true);
    const stale=await store.saveDeokjeok(write.memory,{type:'cabin',cabin:{...write.memory.cabin,wallA:null,desk:{...ref,face:'B'}}});
    expect(stale).toMatchObject({ok:false,reason:'missing'});
    const remove=await store.saveDeokjeok(write.memory,{type:'cabin',cabin:{...write.memory.cabin,wallA:null}});
    expect(remove.ok).toBe(true);
  });
  it('keeps each island through alternating writes and rejects stale writes after a shared reset', async () => {
    const store = new MemoryStore();
    const journal = new Journal(store, new StampBook(), () => {});
    await journal.init();
    const example = examplePage();
    const {sampleId: _sampleId, ...sample} = example.samples[0];
    const baseline = (await store.loadSoya()).memory;
    const soya = await store.saveSoya(baseline, {kind:'save', input:{
      topic:example.topic, site:example.site, frameRev:example.frameRev,
      terrainRev:example.terrainRev, modelRef:example.modelRef, ...sample,
    }});
    expect(soya.status).toBe('added');
    const card = blankCard('s1');
    card.caption = 'Sea';
    expect(await journal.updateSoijak(journal.soijakMemory, draft => {
      draft.cards.push(card);
      draft.nextCard++;
    })).toBe(true);
    const first = await store.saveMungap((await store.loadMungap()).memory, {
      id: 'coexist-first', action: 'firstWork', design: defaultPotteryDesign(), seed: 17,
    });
    expect(first.ok).toBe(true);
    const deokjeok = await journal.updateDeokjeok({type:'saveFlag', design:DEFAULT_FLAG, pair:true});
    expect(deokjeok.ok).toBe(true);
    expect(await journal.updateSoijak(journal.soijakMemory, draft => {
      draft.cards[0].caption = 'Island';
      draft.cards[0].revision++;
    })).toBe(true);
    expect((await store.loadMungap()).memory).toEqual(first.memory);
    expect((await store.loadSoya()).memory.pages).toHaveLength(1);
    const second = new Journal(store, new StampBook(), () => {});
    await second.init();
    expect(second.soijakMemory.cards[0].caption).toBe('Island');
    expect(activeFlag(second.deokjeokMemory)).not.toBeNull();
    const oldSoijak = second.soijakMemory;
    await store.clear();
    expect((await store.loadMungap()).memory).toMatchObject({ generation: 1, firstWorkDone: false, pots: [] });
    expect((await store.loadSoya()).memory).toMatchObject({generation:1, pages:[]});
    expect((await store.saveSoya(soya.memory,{kind:'board',ref:null})).status).toBe('conflict');
    expect((await store.saveMungap(first.memory, { id: 'stale', action: 'leave' })).reason).toBe('conflict');
    expect((await store.saveSoijak(oldSoijak, oldSoijak, [])).ok).toBe(false);
    expect((await store.saveDeokjeok(deokjeok.memory, {type:'unpair'})).ok).toBe(false);
    const reloaded = new Journal(store, new StampBook(), () => {});
    await reloaded.init();
    expect(reloaded.soijakMemory).toEqual(emptySoijak(1));
    expect(reloaded.deokjeokMemory.generation).toBe(1);
    expect(activeFlag(reloaded.deokjeokMemory)).toBeNull();
  });
});
