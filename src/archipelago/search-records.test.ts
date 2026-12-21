import {it,expect} from 'vitest';
import {MemoryStore} from '../journal/store';
import {personalArchipelagoEntries} from './search-records';
import {resolveSource} from './references';
it('indexes only saved and intact personal records and drops them after clear',async()=>{
 const store=new MemoryStore(),initial=await store.loadArchipelago();
 expect(personalArchipelagoEntries(initial)).toEqual([]);
 const r=await store.saveArchipelago(initial.memory,{id:'ink-search',action:'addInk',ink:{kind:'ink',terrainRev:'dj-test-1',modelRef:'prototype-m2-s2-v1',frameRev:1,gameMinute:600,waterMm:200,direction:'join',ridge:Array.from({length:65},(_,i)=>i+1),baseline:0}});
 expect(r.ok).toBe(true);
 const entries=personalArchipelagoEntries(r);
 expect(entries).toHaveLength(1);
 expect(entries[0].title).toContain('먹도');
 const ref=entries[0].archipelagoRef!;
 expect(resolveSource(r,ref)).not.toBeNull();
 await store.clear();
 const after=await store.loadArchipelago();
 expect(resolveSource(after,ref)).toBeNull();
 expect(personalArchipelagoEntries(after)).toEqual([]);
});
