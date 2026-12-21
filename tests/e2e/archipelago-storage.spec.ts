import {test,expect} from '@playwright/test';
import type {ArchipelagoMemory,ArchipelagoOperation} from '../../src/archipelago/memory';

test('Q50–Q53: actual IndexedDB transaction abort rolls back both owner and links, two tabs cannot duplicate, clear fences stale writes',async({page,context})=>{
  await context.route('**/archipelago-storage-probe',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Archipelago journal probe</title>'}));
  const second=await context.newPage();
  await Promise.all([page.goto('/archipelago-storage-probe'),second.goto('/archipelago-storage-probe')]);
  const pre=await page.evaluate(async()=>{
    const storePath='/src/journal/store.ts',potPath='/src/mungap/pottery.ts',refPath='/src/archipelago/references.ts';
    const {openJournalStore}=await import(storePath) as typeof import('../../src/journal/store');
    const {defaultPotteryDesign}=await import(potPath) as typeof import('../../src/mungap/pottery');
    const {inkRef}=await import(refPath) as typeof import('../../src/archipelago/references');
    const store=await openJournalStore();
    const a=await store.loadArchipelago();
    const add=await store.saveArchipelago(a.memory,{id:'ink-probe',action:'addInk',ink:{kind:'ink',terrainRev:'dj-test-1',modelRef:'prototype-m2-s2-v1',frameRev:1,gameMinute:600,waterMm:195,direction:'join',ridge:Array(65).fill(70),baseline:0}});
    const op:ArchipelagoOperation={id:'first-probe',action:'mungap',expected:add.owners.mungap,operation:{id:'first-probe',action:'firstWork',design:defaultPotteryDesign()},motifs:{ink:inkRef(add.memory,add.memory.inks[0])}};
    // Original archipelago put is enqueued, then the owner's second put
    // synchronously fails. A successful abort must discard both writes.
    const original=IDBObjectStore.prototype.put;
    let threw=false;
    IDBObjectStore.prototype.put=function(value:unknown,key?:IDBValidKey){
      if(this.name==='meta'&&typeof value==='object'&&value&&'key' in value&&value.key==='mungap:memory:v1')throw new DOMException('test quota','QuotaExceededError');
      return original.call(this,value,key);
    };
    try{await store.saveArchipelago(add.memory,op);}catch{threw=true;}
    finally{IDBObjectStore.prototype.put=original;}
    const after=await store.loadArchipelago();
    return {kind:store.kind,add,op,after,threw};
  });
  expect(pre.kind).toBe('idb');expect(pre.threw).toBe(true);expect(pre.after.memory).toEqual(pre.add.memory);expect(pre.after.owners.mungap.pots).toHaveLength(0);
  const write=async({memory,operation}:{memory:ArchipelagoMemory;operation:ArchipelagoOperation})=>{
    const module='/src/journal/store.ts';const{openJournalStore}=await import(module) as typeof import('../../src/journal/store');
    return (await openJournalStore()).saveArchipelago(memory,operation);
  };
  const results=await Promise.all([page.evaluate(write,{memory:pre.add.memory,operation:pre.op}),second.evaluate(write,{memory:pre.add.memory,operation:pre.op})]);
  expect(results.every(r=>r.ok)).toBe(true);expect(results.filter(r=>r.changed)).toHaveLength(1);
  expect(results[0].resultId).toBe(results[1].resultId);
  await second.reload();
  const reloaded=await second.evaluate(async()=>{
    const module='/src/journal/store.ts';const{openJournalStore}=await import(module) as typeof import('../../src/journal/store');
    return (await openJournalStore()).loadArchipelago();
  });
  expect(reloaded.owners.mungap.pots).toHaveLength(1);expect(reloaded.owners.mungap.plants[0].budSerial).toBe(1);expect(reloaded.memory.layers).toHaveLength(1);
  const other=await second.evaluate(async()=>{
    const module='/src/journal/store.ts';const{openJournalStore}=await import(module) as typeof import('../../src/journal/store');
    const store=await openJournalStore();await store.clear();return store.loadArchipelago();
  });
  expect(other.memory.generation).toBe(reloaded.memory.generation+1);expect(other.memory.layers).toEqual([]);
  const late=await page.evaluate(write,{memory:pre.add.memory,operation:pre.op});
  expect(late.reason).toBe('conflict');expect(late.memory.inks).toHaveLength(0);
  await second.close();
});
