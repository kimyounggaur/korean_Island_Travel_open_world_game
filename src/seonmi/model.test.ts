import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../journal/store';
import {
  applySeonmi, chooseEnding, decodeSeonmi, defaultDraft, emptySeonmi, evaluateEnding, magnification,
  paperPoint, patternComplete, project, putKey, SeonmiVisitTracker, type SeonmiOperation, type SeonmiRead,
} from './model';
describe('Seonmido projection and performances',()=>{
  it('maps the same projected location from three different planes',()=>{
    for(const d of [60,100,150]){
      const p=paperPoint(60,-36,d);
      expect(p.x*magnification(d)).toBeCloseTo(60);expect(p.y*magnification(d)).toBeCloseTo(-36);
    }
    expect([60,100,150].map(magnification)).toEqual([1.25,1.5,2]);
    const moka=defaultDraft().tracks[1],q=project(moka,moka.keys.at(-1)!);
    expect([q.pawX,q.pawY]).toEqual([48,64]);
  });
  it('all four authored endings remain valid and reject broken geometry',()=>{
    for(const ending of ['star','nap','sail','bloom'] as const) expect(evaluateEnding(defaultDraft(ending)).ok,ending).toBe(true);
    const d=defaultDraft();d.tracks[2].keys[0].x=100;
    expect(evaluateEnding(d).ok).toBe(false);
    expect(evaluateEnding(chooseEnding(defaultDraft(),'free')).ok).toBe(true);
    expect(putKey(d,d.tracks[0].id,{...d.tracks[0].keys[0],d:59})).toBe(d);
  });
});
describe('Seonmido durable operations',()=>{
  it('deduplicates saves, prevents stale rewrites and preserves first visit on edit',()=>{
    let read:SeonmiRead=decodeSeonmi(undefined,3);let n=0;
    const apply=(op:Omit<SeonmiOperation,'id'>|SeonmiOperation)=>{
      const result=applySeonmi(read,read.memory,{id:'op'+ ++n,...op} as SeonmiOperation);expect(result.ok,result.reason).toBe(true);read=result;return result;
    };
    const old=read.memory,request={id:'create',action:'publish',draft:defaultDraft()} as const;
    const result=apply(request),work=result.memory.works[0];
    expect(applySeonmi(read,old,request)).toMatchObject({ok:true,changed:false,workId:work.workId});
    expect(applySeonmi(read,old,{...request,draft:defaultDraft('nap')})).toMatchObject({ok:false,changed:false});
    expect(applySeonmi(read,old,{id:'stale',action:'draft',draft:null})).toMatchObject({ok:false,reason:'conflict'});
    apply({id:'edit',action:'publish',draft:defaultDraft('nap'),workId:work.workId,revision:1});
    expect(read.memory.visits[0]).toMatchObject({ending:'star',atRevision:1,state:'pending'});
    apply({id:'depart',action:'depart',workIds:[work.workId]});
    apply({id:'arrive',action:'arrive',workIds:[work.workId]});
    apply({id:'seen',action:'receive',workId:work.workId});expect(read.memory.unlocked).toEqual(['ladder']);
    apply({id:'delete',action:'delete',workId:work.workId,revision:2});
    expect(read.memory.works).toHaveLength(0);expect(read.memory.unlocked).toEqual(['ladder']);
    const baseline=read.memory;apply({action:'reset'});
    expect(read.memory.epoch).toBe(baseline.epoch+1);
    expect(applySeonmi(read,baseline,{id:'oldEpoch',action:'observe'}).ok).toBe(false);
  });
  it('unlocks exact constellation edges with reversible strokes',()=>{
    let read=decodeSeonmi(undefined,0);
    for(const [a,b] of [[2,1],[2,3]]){
      const result=applySeonmi(read,read.memory,{id:a+':'+b,action:'pattern',pattern:'orion',a,b});expect(result.ok).toBe(true);read=result;
    }
    expect(patternComplete(read.memory.patterns[0])).toBe(true);
    expect(applySeonmi(read,read.memory,{id:'bad',action:'pattern',pattern:'orion',a:1,b:3}).ok).toBe(false);
    expect(applySeonmi(read,read.memory,{id:'ceiling',action:'ceiling',slot:0,value:{pattern:'orion',rotation:15,brightness:50,lines:true}}).ok).toBe(true);
  });
  it('newer and corrupted schema are not silently rewritten',()=>{
    expect(decodeSeonmi({...emptySeonmi(),schema:2},0).writable).toBe(false);
    expect(decodeSeonmi({...emptySeonmi(),designs:[{id:''}]},0).writable).toBe(false);
    expect(decodeSeonmi(emptySeonmi(2),3).memory.generation).toBe(3);
  });
  it('shared journal clear blocks previous generation saves',async()=>{
    const store=new MemoryStore(),start=await store.loadSeonmi();
    const saved=await store.saveSeonmi(start.memory,{id:'first',action:'publish',draft:defaultDraft()});
    expect(saved.ok).toBe(true);await store.clear();const cleared=await store.loadSeonmi();
    expect(cleared.memory.works).toHaveLength(0);
    expect((await store.saveSeonmi(saved.memory,{id:'late',action:'observe'})).ok).toBe(false);
  });
  it('physical visit requires measured continuous movement and true reapproach',()=>{
    const read=decodeSeonmi(undefined,0);
    let result=applySeonmi(read,read.memory,{id:'publish',action:'publish',draft:defaultDraft()});
    const tracker=new SeonmiVisitTracker();tracker.prepare(result.memory);
    const update=(distance:number,command=true,valid=true)=>tracker.update({distance,dt:.1,speed:10,command,valid},result.memory);
    expect(update(5)).toBeNull();expect(update(90)).toBeNull();
    for(let i=0;i<22;i++)expect(update(90+i*.1)).toBeNull();
    // Invalid relocation cannot create a departure until a new safely-closed preparation.
    tracker.prepare(result.memory);expect(update(5)).toBeNull();
    for(let i=6;i<80;i++)expect(update(i)).toBeNull();
    for(let i=0;i<19;i++)expect(update(80+i*.1)).toBeNull();
    const departure=update(82);expect(departure?.action).toBe('depart');
    result=applySeonmi(result,result.memory,{id:'depart',...departure!});
    expect(update(10)).toBeNull(); expect(update(10)).toBeNull();
    for(let distance=11;distance<=40;distance++)expect(update(distance)).toBeNull();
    let arrival:ReturnType<SeonmiVisitTracker['update']>=null;
    for(let distance=39;distance>=25;distance--)arrival=update(distance);
    expect(arrival?.action).toBe('arrive');
  });
});

describe('live external material references',()=>{
  it('only verified current owner revisions can be newly linked and missing originals do not alter the work',async()=>{
    const store=new MemoryStore(),start=await store.loadSeonmi();
    const invalid={kind:'greeting' as const,generation:0,revision:1},draft=defaultDraft();
    draft.references=[invalid];
    expect((await store.saveSeonmi(start.memory,{id:'forged',action:'publish',draft})).ok).toBe(false);
    const shared=(await store.load()).ijak;
    const {decodeIjak}=await import('../ijak/memory');
    const ijak=decodeIjak(shared).memory;
    const greeting={revision:1,phase:'waiting' as const,keys:[1 as const],gapsMs:[0]};
    const owner=await store.saveIjak(ijak,{greeting},[]);
    expect(owner.ok).toBe(true);
    const valid=await store.loadSeonmi();
    expect(valid.sources?.some(s=>s.ref.kind==='greeting')).toBe(true);
    const published=await store.saveSeonmi(valid.memory,{id:'real',action:'publish',draft});
    expect(published.ok).toBe(true);
    await store.saveIjak(owner.memory,{greeting:null},[]);
    const missing=await store.loadSeonmi();
    expect(missing.sources?.some(s=>s.ref.kind==='greeting')).toBe(false);
    expect(missing.memory.works[0].references).toEqual([invalid]);
    expect(evaluateEnding(missing.memory.works[0]).ok).toBe(true);
    expect(missing.memory.works).toHaveLength(1);
  });
});
