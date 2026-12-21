import { expect, test } from '@playwright/test';
import type { MungapMemory, MungapOperation } from '../../src/mungap/memory';

// Two actual tabs sharing the same IndexedDB, without graphics or test-only production hooks.
test('Mungap IndexedDB allows exactly one concurrent bud send and rejects stale drafts after clearing', async ({page,context})=> {
  await context.route('**/mungap-memory-probe',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Mungap storage probe</title>'}));
  const second=await context.newPage();
  await Promise.all([page.goto('/mungap-memory-probe'),second.goto('/mungap-memory-probe')]);
  const initial=await page.evaluate(async()=>{
    const s='/src/journal/store.ts',p='/src/mungap/pottery.ts';
    const {openJournalStore}=await import(s) as typeof import('../../src/journal/store');
    const {defaultPotteryDesign}=await import(p) as typeof import('../../src/mungap/pottery');
    const store=await openJournalStore();
    await store.setQuiz({ok:true,pick:'before Mungap'});
    await store.putPhoto({id:'p1',seq:1,vp:'',slot:'free',t:0,clock:'12:00',level:1,blob:new Blob(['fixture'],{type:'image/jpeg'})});
    const {memory}=await store.loadMungap();
    const result=await store.saveMungap(memory,{id:'first',action:'firstWork',design:defaultPotteryDesign()});
    return {kind:store.kind,ok:result.ok,memory:result.memory};
  });
  expect(initial.kind).toBe('idb');expect(initial.ok).toBe(true);
  const read=()=>second.evaluate(async()=>{
    const path='/src/journal/store.ts';const {openJournalStore}=await import(path) as typeof import('../../src/journal/store');const store=await openJournalStore();return {kind:store.kind,memory:(await store.loadMungap()).memory};
  });
  const other=await read();expect(other.kind).toBe('idb');expect(other.memory).toEqual(initial.memory);
  const send=(m:MungapMemory,slot:'fork'|'bench'):MungapOperation=>({id:slot,action:'send',slot,sourceId:m.plants[0].id,sourceRevision:m.pots[0].revision,budId:m.plants[0].availableBudId!});
  const write=async ({expected,op}:{expected:MungapMemory;op:MungapOperation})=>{
    const path='/src/journal/store.ts';const {openJournalStore}=await import(path) as typeof import('../../src/journal/store');const store=await openJournalStore();return store.saveMungap(expected,op);
  };
  const results=await Promise.all([page.evaluate(write,{expected:initial.memory,op:send(initial.memory,'fork')}),second.evaluate(write,{expected:other.memory,op:send(other.memory,'bench')})]);
  expect(results.filter(r=>r.ok)).toHaveLength(1);
  expect(results.find(r=>!r.ok)?.reason).toBe('conflict');
  const after=await read();expect(after.memory.gifts).toHaveLength(1);expect(after.memory.plants[0].availableBudId).toBeNull();
  const retained=await page.evaluate(async()=>{
    const path='/src/journal/store.ts';const {openJournalStore}=await import(path) as typeof import('../../src/journal/store');const store=await openJournalStore();const data=await store.load();return {photos:data.photos.length,quiz:data.quiz?.pick};
  });
  expect(retained).toEqual({photos:1,quiz:'before Mungap'});
  // Full journal clear is available even when the Mungap feature is disabled in this tab.
  await second.evaluate(async()=>{
    const path='/src/journal/store.ts';const {openJournalStore}=await import(path) as typeof import('../../src/journal/store');await (await openJournalStore()).clear();
  });
  const oldWrite=await page.evaluate(write,{expected:after.memory,op:({id:'late',action:'leave'} satisfies MungapOperation)});
  expect(oldWrite.ok).toBe(false);expect(oldWrite.reason).toBe('conflict');
  const cleared=await read();expect(cleared.memory.generation).toBe(initial.memory.generation+1);expect(cleared.memory.pots).toHaveLength(0);expect(cleared.memory.gifts).toHaveLength(0);
  await second.close();
});
