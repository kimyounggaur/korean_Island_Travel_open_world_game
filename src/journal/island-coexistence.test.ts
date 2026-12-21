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
