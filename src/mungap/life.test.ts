import { describe,it,expect } from 'vitest';
import { MemoryStore } from '../journal/store';
import { applyMungapOperation,defaultMungap,decodeMungap,SECRET_ANSWERS,SECRET_PATTERN,type MungapMemory,type MungapOperation } from './memory';
import { activeGardenItems,storedGardenItems,gardenBlocksPoint,isSavedGardenItem,validateSavedGarden,type SavedGardenItem } from './garden';
const bench:SavedGardenItem={id:'garden-bench',kind:'bench',variant:'wood',revision:1,mode:'grid',c:2,r:2,w:4,d:2,rotation:0,insetCm:3};
const floor:SavedGardenItem={id:'garden-floor',kind:'floor',variant:'grass',revision:1,mode:'grid',c:1,r:8,w:2,d:2,rotation:0,insetCm:3};
const table:SavedGardenItem={id:'table',kind:'table',variant:'wood',revision:1,mode:'grid',c:11,r:2,w:3,d:3,rotation:0,insetCm:3};
const vase:SavedGardenItem={id:'vase',kind:'vase',variant:'honey',revision:1,mode:'grid',c:12,r:3,w:1,d:1,rotation:0,surface:'table',parentId:'table',insetCm:3};
const apply=(m:MungapMemory,op:MungapOperation)=>{const r=applyMungapOperation(m,m,op);expect(r.ok).toBe(true);return r.memory;};
describe('MG-9 persistent garden design',()=>{
 it('validates canonical catalog, preserves records across save/read and increments changed item revision only',async()=>{
   const store=new MemoryStore(),before=(await store.loadMungap()).memory;
   expect(validateSavedGarden([bench,floor,table,vase])).toBe(true);
   const saved=await store.saveMungap(before,{id:'place',action:'setGarden',items:[bench,floor,table,vase]});
   expect(saved.ok).toBe(true);
   expect(activeGardenItems((await store.loadMungap()).memory)).toHaveLength(4);
   const next=await store.saveMungap(saved.memory,{id:'paint',action:'setGarden',items:[{...bench,variant:'white'},floor,table,vase]});
   expect(activeGardenItems(next.memory).find(p=>p.id===bench.id)).toMatchObject({variant:'white',revision:2});
   expect(activeGardenItems(next.memory).find(p=>p.id===table.id)?.revision).toBe(1);
   expect((await store.saveMungap(saved.memory,{id:'old',action:'setGarden',items:[bench,floor,table,vase]})).reason).toBe('conflict');
   expect(decodeMungap(next.memory,0).writable).toBe(true);
 });
 it('rejects path, duplicate ids, overlapping items, invalid catalog and parent; retains original state',()=>{
   const m=defaultMungap();
   const badItems:SavedGardenItem[][]=[
    [{...bench,c:7}], [bench,{...bench}], [bench,{...bench,id:'collision'}],
    [{...bench,kind:'undefined'}], [{...vase}], [{...vase,surface:'wall'}], [{...bench,variant:'bad'}]
   ];
   for(const [i,items] of badItems.entries()){
      const r=applyMungapOperation(m,m,{id:'bad'+i,action:'setGarden',items});expect(r.ok).toBe(false);expect(r.memory).toEqual(m);
   }
 });
 it('stores and restores tables and children without deleting owned designs; saved furniture can be gifted',()=>{
   let m=apply(defaultMungap(),{id:'place',action:'setGarden',items:[bench,table,vase]});
   m=apply(m,{id:'store',action:'setGarden',items:[bench,{...table,stored:true},{...vase,stored:true}]});
   expect(activeGardenItems(m)).toEqual([bench]);expect(storedGardenItems(m)).toHaveLength(2);
   expect(applyMungapOperation(m,m,{id:'delete',action:'setGarden',items:[bench]}).ok).toBe(false);
   const stored=storedGardenItems(m).map(p=>{const copy={...p};delete copy.stored;return copy;});
   m=apply(m,{id:'restore',action:'setGarden',items:[bench,...stored]});
   expect(activeGardenItems(m)).toHaveLength(3);
   expect(gardenBlocksPoint(m,-501.5,1213)).toBe(true);
   expect(gardenBlocksPoint(m,-499,1215)).toBe(false);
   m=apply(m,{id:'gift',action:'send',slot:'seat',sourceId:bench.id,sourceRevision:bench.revision});
   expect(m.gifts[0].slot).toBe('seat');expect(m.placements).toHaveLength(3);
 });
 it('rejects corrupted saved placement and leaves older design-only records readable',()=>{
   const m=defaultMungap();const legacy={id:'old',kind:'bench',revision:1,variant:'wood'};
   m.placements=[legacy];expect(decodeMungap(m,0).writable).toBe(true);
   m.placements=[{...bench,mode:'free'}];expect(decodeMungap(m,0).writable).toBe(false);
   expect(isSavedGardenItem({...bench,variant:'bad'})).toBe(false);
 });
});
describe('MG-11/13 local secret and actual source identity',()=>{
 it('requires all three answers, is idempotent and never creates visits, plants or gifts',()=>{
   let m=defaultMungap();
   expect(applyMungapOperation(m,m,{id:'wrong',action:'completeSecret',answers:['pine','wind','three']}).ok).toBe(false);
   m=apply(m,{id:'secret',action:'completeSecret',answers:SECRET_ANSWERS});
   const v=m.version;
   m=apply(m,{id:'second',action:'completeSecret',answers:SECRET_ANSWERS});
   expect(m.version).toBe(v);expect(m.patternsUnlocked).toEqual([SECRET_PATTERN]);expect(m.discoveredSlots).toEqual([]);expect(m.gifts).toEqual([]);
 });
 it('pins a reference only, preserves user-owned records and can clear it independently',()=>{
   let m=defaultMungap();const photo={kind:'garden-photo' as const,id:'p1',tag:'abc1234567890-def'};
   m=apply(m,{id:'photo',action:'setGardenPhoto',photo});
   expect(m.references).toEqual([photo]);expect(m.pots).toHaveLength(0);
   expect(applyMungapOperation(m,m,{id:'bad',action:'setGardenPhoto',photo:{...photo,tag:'short'}}).ok).toBe(false);
   m=apply(m,{id:'clear',action:'setGardenPhoto',photo:null});expect(m.references).toHaveLength(0);
 });
 it('validates real photo identity in MemoryStore, not only the reducer; source deletion leaves the reference harmless',async()=>{
   const store=new MemoryStore(),m=(await store.loadMungap()).memory;
   const ref={kind:'garden-photo' as const,id:'p1',tag:'abc1234567890-def'};
   const op:MungapOperation={id:'pin-photo',action:'setGardenPhoto',photo:ref};
   expect((await store.saveMungap(m,op)).reason).toBe('ineligible');
   const photo={id:'p1',slot:'free' as const,vp:'',seq:1,clock:'00:00',level:0,t:0,blob:new Blob([]),displayTag:ref.tag};
   await store.putPhoto({...photo,slot:'low'});expect((await store.saveMungap(m,op)).reason).toBe('ineligible');
   await store.putPhoto({...photo,displayTag:'different-1234567890'});expect((await store.saveMungap(m,op)).reason).toBe('ineligible');
   await store.putPhoto(photo);const pinned=await store.saveMungap(m,op);expect(pinned.ok).toBe(true);
   await store.deletePhoto(photo.id);
   expect((await store.saveMungap(pinned.memory,{...op,id:'another'})).reason).toBe('ineligible');
   expect((await store.loadMungap()).memory.references).toEqual([ref]);
   expect((await store.load()).photos).toHaveLength(0);
   expect((await store.saveMungap(pinned.memory,{id:'clear-pin',action:'setGardenPhoto',photo:null})).ok).toBe(true);
 });

});
