import {describe,expect,it} from 'vitest';
import {MemoryStore} from '../journal/store';
import {Journal} from '../journal/journal';
import {StampBook} from '../journal/stamps';
import {DEFAULT_FLAG} from '../deokjeok/flag';
import {defaultPotteryDesign} from '../mungap/pottery';
import {displayReference,examplePage} from '../soya/book';
import {ARCHIPELAGO_MEMORY_KEY,ARCHIPELAGO_LIMITS,defaultArchipelago,decodeArchipelago,type InkDraft,type BoatShoreDraft,type ArchipelagoOperation,type ArchipelagoRead,type Motifs} from './memory';
import {flagRef,inkRef,potRef,shoreRef,replyRef,patternForTarget,patternForGift,resolveSource} from './references';
const ink:InkDraft={kind:'ink',terrainRev:'dj-test-1',modelRef:'prototype-m2-s2-v1',frameRev:1,gameMinute:600,waterMm:200,direction:'join',ridge:Array.from({length:65},(_,i)=>i+1),baseline:0};
const shore:BoatShoreDraft={kind:'boat-shore',site:'soya-west-boat',terrainRev:'dj-test-1',modelRef:'prototype-m2-s2-v1',gameMinute:600,waterMm:-3000,frameRev:1,phase:'low',waterlineY:Array.from({length:33},(_,i)=>200-i)};
async function change(store:MemoryStore,operation:ArchipelagoOperation,previous?:ArchipelagoRead){
  const read=previous??await store.loadArchipelago();
  const result=await store.saveArchipelago(read.memory,operation);expect(result.ok,JSON.stringify(result.reason)).toBe(true);return result;
}
async function newDecorated(store:MemoryStore){
  let r=await change(store,{id:'ink',action:'addInk',ink});const ir=inkRef(r.memory,r.memory.inks[0]);
  r=await change(store,{id:'shore',action:'addShore',shore});
  const sr=shoreRef(r.memory,r.memory.shores[0]);
  const motifs:Motifs={ink:ir,shore:sr};
  r=await change(store,{id:'first',action:'mungap',expected:r.owners.mungap,operation:{id:'first',action:'firstWork',design:defaultPotteryDesign(),seed:123},motifs});
  return {r,ir,sr,motifs};
}
describe('덕적군도 공통 저장 Q49–Q60',()=>{
  it('Q49: legacy reads never write or migrate original records',async()=>{
    const store=new MemoryStore();
    const old=(await store.loadMungap()).memory;
    const first=await store.saveMungap(old,{id:'legacy-pot',action:'firstWork',design:defaultPotteryDesign()});
    expect(first.ok).toBe(true);
    const before=(await store.loadArchipelago());
    expect(before.memory.version).toBe(0);expect(before.owners.mungap).toEqual(first.memory);
    expect(before.memory.drawers.mungap.selection).toEqual(potRef(first.memory,first.memory.pots[0]));
    expect(before.persisted).toBe(false);
    expect((store as unknown as {archipelago?:unknown}).archipelago).toBeUndefined();
  });
  it('Q50: atomic firstWork, exact replay, conflicting operation id; stale sibling rejected',async()=>{
    const store=new MemoryStore();
    let r=await change(store,{id:'ink',action:'addInk',ink});
    const pre=r,ir=inkRef(r.memory,r.memory.inks[0]);
    const op:ArchipelagoOperation={id:'new-pot',action:'mungap',expected:r.owners.mungap,operation:{id:'new-pot',action:'firstWork',design:defaultPotteryDesign()},motifs:{ink:ir}};
    r=await change(store,op,pre);
    const a=await store.saveArchipelago(pre.memory,op);expect(a.ok).toBe(true);expect(a.changed).toBe(false);
    expect(a.memory.version).toBe(r.memory.version);expect(a.resultId).toBe(r.resultId);
    expect(a.owners.mungap.plants).toHaveLength(1);expect(a.owners.mungap.plants[0].budSerial).toBe(1);
    expect((await store.saveArchipelago(pre.memory,{...op,motifs:{}})).reason).toBe('operationReused');
    expect((await store.saveArchipelago(pre.memory,{id:'stale',action:'addShore',shore})).reason).toBe('conflict');
  });
  it('Q51: competing decorations use a strict CAS without duplicate data',async()=>{
    const store=new MemoryStore(),{r,ir,sr}=await newDecorated(store);
    const target=potRef(r.owners.mungap,r.owners.mungap.pots[0]);
    const [a,b]=await Promise.all([
      store.saveArchipelago(r.memory,{id:'a',action:'setDecoration',target,motifs:{ink:ir}}),
      store.saveArchipelago(r.memory,{id:'b',action:'setDecoration',target,motifs:{shore:sr}}),
    ]);
    expect([a.ok,b.ok]).toEqual([true,false]);expect(b.reason).toBe('conflict');
    expect((await store.loadArchipelago()).memory.layers).toHaveLength(1);
    expect(patternForTarget(await store.loadArchipelago(),target)).toEqual({ink:ink.ridge});
  });
  it('Q52: no owner mutation on any invalid cross-key transition',async()=>{
    const store=new MemoryStore();const pre=await store.loadArchipelago();
    const invalid={kind:'ink' as const,generation:0,epoch:0,id:'ink-123',revision:1};
    const r=await store.saveArchipelago(pre.memory,{id:'attempt',action:'mungap',expected:pre.owners.mungap,operation:{id:'attempt',action:'firstWork',design:defaultPotteryDesign()},motifs:{ink:invalid}});
    expect(r.ok).toBe(false);expect((await store.loadArchipelago()).memory).toEqual(pre.memory);
    expect((await store.loadMungap()).memory).toEqual(pre.owners.mungap);
  });
  it('Q53: old queued or replay operation is rejected after whole generation clear',async()=>{
    const store=new MemoryStore();const {r}=await newDecorated(store);await store.clear();
    const stale=await store.saveArchipelago(r.memory,{id:'ink',action:'addInk',ink});
    expect(stale.reason).toBe('conflict');expect(stale.memory.generation).toBe(1);
    expect(stale.memory.inks).toEqual([]);expect(stale.owners.mungap.pots).toEqual([]);
  });
  it('Q54: delete only removes live source use, not the plant, base pot, or delivered gift pattern',async()=>{
    const store=new MemoryStore(),{r,ir,sr}=await newDecorated(store);
    const m=r.owners.mungap,pot=m.pots[0],plant=m.plants[0];
    const target=potRef(m,pot);
    const dj=await store.saveDeokjeok(r.owners.deokjeok,{type:'saveFlag',design:DEFAULT_FLAG,pair:true});
    expect(dj.ok).toBe(true);
    const flag=flagRef(dj.memory,dj.memory.flags[0]);
    await change(store,{id:'flag',action:'setDecoration',target:flag,motifs:{ink:ir,shore:sr}});
    const sent=await store.saveMungap(m,{id:'send',action:'send',slot:'fork',sourceId:plant.id,sourceRevision:pot.revision,budId:plant.availableBudId!});
    expect(sent.ok).toBe(true);
    const giftId=sent.memory.gifts[0].giftId;
    expect(patternForGift(await store.loadArchipelago(),giftId)).toMatchObject({ink:ink.ridge,waves:shore.waterlineY});
    const result=await change(store,{id:'delete-ink',action:'deleteObservation',ref:ir});
    expect(result.memory.inks).toEqual([]);expect(result.memory.drawers.meok).toEqual({selection:null,manualEmpty:true});
    expect(patternForTarget(result,target)).toEqual({waves:shore.waterlineY});
    expect(patternForTarget(result,flag)).toEqual({waves:shore.waterlineY});
    expect(result.owners.mungap.pots).toEqual([pot]);expect(result.owners.mungap.plants).toHaveLength(1);
    expect(patternForGift(result,giftId)?.ink).toEqual(ink.ridge);
  });
  it('Q55: owner epoch reset removes targets and links but keeps other original sources',async()=>{
    const store=new MemoryStore(),{r}=await newDecorated(store);
    const previous=potRef(r.owners.mungap,r.owners.mungap.pots[0]);
    const reset=await store.saveMungap(r.owners.mungap,{id:'reset-old',action:'reset'});
    expect(reset.ok).toBe(true);
    const current=await store.loadArchipelago();
    expect(current.memory.layers).toHaveLength(0);expect(current.memory.exhibit).toBe(null);
    expect(current.memory.inks).toHaveLength(1);expect(current.memory.shores).toHaveLength(1);
    expect(resolveSource(current,previous)).toBe(null);
    const fresh=await store.saveMungap(reset.memory,{id:'first-again',action:'firstWork',design:defaultPotteryDesign()});
    expect(fresh.ok).toBe(true);
    expect(patternForTarget(await store.loadArchipelago(),potRef(fresh.memory,fresh.memory.pots[0]))).toEqual({});
  });
  it('Q56: legacy pot revision follows known edit, same-slot replacement clears prior reply ID',async()=>{
    const store=new MemoryStore(),{r,ir}=await newDecorated(store);
    let m=r.owners.mungap;
    const edit=await store.saveMungap(m,{id:'glaze',action:'editPot',potId:m.pots[0].id,revision:m.pots[0].revision,design:defaultPotteryDesign('square','teal')});
    expect(edit.ok).toBe(true);m=edit.memory;
    const target=potRef(m,m.pots[0]);expect(patternForTarget(await store.loadArchipelago(),target).ink).toEqual(ink.ridge);
    const send=(id:string)=>store.saveMungap(m,{id,action:'send',slot:'fork',sourceId:m.plants[0].id,sourceRevision:m.pots[0].revision,budId:m.plants[0].availableBudId!});
    m=(await send('send')).memory;
    m=(await store.saveMungap(m,{id:'leave',action:'leave'})).memory;
    m=(await store.saveMungap(m,{id:'return',action:'return'})).memory;
    expect(resolveSource(await store.loadArchipelago(),replyRef(m,m.gifts[0]))).toBe(null);
    m=(await store.saveMungap(m,{id:'inspect',action:'inspect',slot:'fork',giftId:m.gifts[0].giftId,revision:m.gifts[0].revision})).memory;
    const ref=replyRef(m,m.gifts[0]);
    let a:ArchipelagoRead=await change(store,{id:'drawer',action:'setDrawer',island:'mungap',selection:ref});
    expect(a.memory.drawers.mungap.selection).toEqual(ref);
    m=(await send('send2')).memory;
    expect(m.gifts[0].giftId).not.toEqual(ref.id);
    a=await store.loadArchipelago();
    expect(resolveSource(a,ref)).toBe(null);expect(a.memory.drawers.mungap).toEqual({selection:null,manualEmpty:true});
    expect(a.memory.inks).toContainEqual(expect.objectContaining({id:ir.id}));
  });
  it('Q56: actual soya sample can be linked, deleting it removes the link and cannot use examples',async()=>{
    const store=new MemoryStore(),{r}=await newDecorated(store);
    const e=examplePage(), {sampleId:_,...sample}=e.samples[0];
    const saved=await store.saveSoya(r.owners.soya,{kind:'save',input:{topic:e.topic,site:e.site,frameRev:e.frameRev,terrainRev:e.terrainRev,modelRef:e.modelRef,...sample}});
    expect(saved.changed).toBe(true);
    const page=saved.memory.pages[0],ref=displayReference(saved.memory,{pageId:page.pageId,sampleId:page.samples[0].sampleId})!;
    const target=potRef(r.owners.mungap,r.owners.mungap.pots[0]);
    const a=await change(store,{id:'attach-deck',action:'setDecoration',target,motifs:{shore:ref}});
    expect(patternForTarget(a,target).waves).toEqual(sample.waterlineY);
    expect(resolveSource(a,{...ref,pageId:'example',sampleId:'example-old'})).toBe(null);
  });
  it('Q57: record capacity never evicts a source; operation history is bounded',async()=>{
    const store=new MemoryStore();let r=await store.loadArchipelago();
    for(let i=0;i<24;i++){
      r=await change(store,{id:'ink'+i,action:'addInk',ink},r);
      r=await change(store,{id:'shore'+i,action:'addShore',shore},r);
    }
    const first=r.memory.inks[0],ref=inkRef(r.memory,first);
    for(let i=0;i<25;i++)r=await change(store,{id:'selection'+i,action:'setDrawer',island:'meok',selection:ref},r);
    expect(r.memory.recentOps).toHaveLength(ARCHIPELAGO_LIMITS.recentOps);
    expect((await store.saveArchipelago(r.memory,{id:'too-many',action:'addInk',ink})).reason).toBe('limit');
    expect((await store.saveArchipelago(r.memory,{id:'too-many2',action:'addShore',shore})).reason).toBe('limit');
    await change(store,{id:'delete-first',action:'deleteObservation',ref});
    const newRecord=await change(store,{id:'new',action:'addInk',ink});
    expect(newRecord.resultId).not.toBe(first.id);
  });
  it('Q58: invalid and opaque data are preserved and cannot be decoded or overwritten',async()=>{
    const store=new MemoryStore();
    const raw={...defaultArchipelago(),schema:2,extra:'future'};
    (store as unknown as {archipelago:unknown}).archipelago=raw;
    const read=await store.loadArchipelago();expect(read.writable).toBe(false);
    expect((await store.saveArchipelago(read.memory,{id:'x',action:'addInk',ink})).reason).toBe('readOnly');
    expect((store as unknown as {archipelago:unknown}).archipelago).toEqual(raw);
    for(const patch of [{ridge:Array(64).fill(1)},{ridge:Array(65)},{ridge:Array(65).fill(256)}]){
      expect(decodeArchipelago({...defaultArchipelago(),inks:[{...ink,id:'ink-1',revision:1,...patch}],nextId:2},0).writable).toBe(false);
    }
    expect(decodeArchipelago({key:ARCHIPELAGO_MEMORY_KEY,schema:99},0).writable).toBe(false);
    const corrupt={...defaultArchipelago(),shores:[{...shore,id:'shore-1',revision:1,waterlineY:[...shore.waterlineY,9]}],nextId:2};
    expect(decodeArchipelago(corrupt,0).writable).toBe(false);
  });
  it('Q59–60: memory-mode marked session-only; travel waits for journal queued writes and clear rejects stale',async()=>{
    const store=new MemoryStore(),journal=new Journal(store,new StampBook(),()=>{});
    await journal.init();const a=await journal.loadArchipelago();
    const pending=journal.saveArchipelago(a.memory,{id:'capture',action:'addInk',ink});
    expect(await journal.flushForTravel()).toBe(true);
    expect((await pending).persisted).toBe(false);
    expect((await journal.loadArchipelago()).memory.inks).toHaveLength(1);
    expect(await journal.clearAll()).toBe(true);
    expect((await journal.saveArchipelago(a.memory,{id:'capture',action:'addInk',ink})).reason).toBe('conflict');
    expect((await journal.loadArchipelago()).memory.inks).toEqual([]);
  });
  it('Q61: surviving pot revision bump also rebinds layer.flower references',async()=>{
    const store=new MemoryStore(),{r}=await newDecorated(store);
    const m=r.owners.mungap,pot=m.pots[0],ref=potRef(m,pot);
    const dj=await store.saveDeokjeok(r.owners.deokjeok,{type:'saveFlag',design:DEFAULT_FLAG,pair:true});
    expect(dj.ok).toBe(true);
    const flag=flagRef(dj.memory,dj.memory.flags[0]);
    const attached=await change(store,{id:'flower-on-flag',action:'setDecoration',target:flag,motifs:{flower:ref}});
    expect(attached.memory.layers.find(l=>l.target.kind==='flag')?.flower).toEqual(ref);
    const edited=await store.saveMungap(m,{id:'edit-pot-flower',action:'editPot',potId:pot.id,revision:pot.revision,design:defaultPotteryDesign('square','teal')});
    expect(edited.ok).toBe(true);
    const updated=await store.loadArchipelago();
    const newRef=potRef(edited.memory,edited.memory.pots[0]);
    expect(newRef.revision).not.toBe(ref.revision);
    expect(updated.memory.layers.find(l=>l.target.kind==='flag')?.flower).toEqual(newRef);
  });
});
