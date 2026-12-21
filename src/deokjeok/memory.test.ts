import { describe,it,expect } from 'vitest';
import { DEFAULT_FLAG, decodeFlagDesign, flagKey, flagSvg, greetingKey, recommendedInk, FLAG_BASES, FLAG_MOTIFS, FLAG_PLACEMENTS, FLAG_SHAPES, FLAG_INKS } from './flag';
import { activeFlag, defaultDeokjeok, decodeDeokjeok, mergeDeokjeok, type DeokjeokMemory, type DeokjeokAction } from './memory';
import { MemoryStore } from '../journal/store';
import { Journal } from '../journal/journal';
import { StampBook } from '../journal/stamps';
import { defaultIjak } from '../ijak/memory';

const change=(m:DeokjeokMemory,a:DeokjeokAction)=>{
  const r=mergeDeokjeok(m,m,a);expect(r.ok).toBe(true);return r.memory;
};
const save=(m=defaultDeokjeok(),pair=true)=>change(m,{type:'saveFlag',design:{...DEFAULT_FLAG},pair});
describe('D-5 finite flag vectors and durable specimens',()=>{
  it('uses exact supported design choices and safe markup for every combination',()=>{
    for(const shape of FLAG_SHAPES)for(const base of FLAG_BASES)for(const motif of FLAG_MOTIFS)for(const placement of FLAG_PLACEMENTS)for(const ink of FLAG_INKS){
      const d={...DEFAULT_FLAG,shape,base,motif,placement,ink};
      expect(decodeFlagDesign(d)).toEqual(d);
      expect(flagSvg(d)).toContain('viewBox="0 0 420 200"');
      expect(flagSvg(d)).not.toContain('<script');
      expect(FLAG_INKS.includes(recommendedInk(base))).toBe(true);
    }
    expect(decodeFlagDesign({...DEFAULT_FLAG,base:'<script>'})).toBeNull();
    expect(decodeFlagDesign({...DEFAULT_FLAG,motif:'reed',variation:'fan'})).toBeNull();
  });
  it('specimen only does not pair; pair existing retains the same design ID',()=>{
    const a=save(defaultDeokjeok(),false);
    expect(a.flags[0].phase).toBeNull();expect(activeFlag(a)).toBeNull();
    const duplicate=change(a,{type:'saveFlag',design:{...DEFAULT_FLAG},pair:true});
    expect(duplicate.nextFlag).toBe(a.nextFlag);
    expect(activeFlag(duplicate)?.phase).toBe('paired');
    expect(activeFlag(duplicate)?.id).toBe('dj1');
  });
  it('counts thread choice separately but greeting combo only once',()=>{
    let m=save();
    for(const [from,to] of [['paired','away'],['away','raised'],['raised','greeted']] as const)m=change(m,{type:'phase',id:'dj1',revision:1,from,to});
    const different={...DEFAULT_FLAG,ink:'dark' as const};
    expect(flagKey(different)).not.toBe(flagKey(DEFAULT_FLAG));expect(greetingKey(different)).toBe(greetingKey(DEFAULT_FLAG));
    m=change(m,{type:'saveFlag',design:different,pair:true});
    for(const [from,to] of [['paired','away'],['away','raised'],['raised','greeted']] as const)m=change(m,{type:'phase',id:'dj2',revision:1,from,to});
    expect(m.greetings).toHaveLength(1);expect(m.keepsakes.filter(v=>v==='knot')).toHaveLength(1);
    m=change(m,{type:'pair',id:'dj1'});expect(activeFlag(m)?.phase).toBe('greeted');
    m=change(m,{type:'unpair'});expect(activeFlag(m)).toBeNull();expect(m.flags[0].phase).toBe('greeted');
  });
  it('never auto-evicts a full book; explicit replacement cleans references, ID never reused',()=>{
    let m=defaultDeokjeok();
    for(const base of FLAG_BASES)for(const ink of FLAG_INKS)m=change(m,{type:'saveFlag',design:{...DEFAULT_FLAG,base,ink},pair:base==='glass'&&ink==='light'});
    expect(m.flags).toHaveLength(12);
    const design={...DEFAULT_FLAG,shape:'round' as const};
    expect(mergeDeokjeok(m,m,{type:'saveFlag',design})).toMatchObject({ok:false,reason:'full'});
    m=change(m,{type:'cabin',cabin:{...m.cabin,wallB:{kind:'flag',id:'dj1',angle:0}}});
    const next=change(m,{type:'saveFlag',design,replaceId:'dj1'});
    expect(next.flags).toHaveLength(12);expect(next.flags.at(-1)?.id).toBe('dj13');expect(next.pairId).toBeNull();expect(next.cabin.wallB).toBeNull();
    expect(m.flags[0].id).toBe('dj1');expect(m.cabin.wallB?.kind).toBe('flag');
  });
  it('locked variations require observation; malformed records are never automatically attached',()=>{
    const m=defaultDeokjeok();
    const design={...DEFAULT_FLAG,variation:'fan' as const};
    expect(mergeDeokjeok(m,m,{type:'saveFlag',design})).toMatchObject({ok:false,reason:'invalid'});
    const observed=change(m,{type:'observe',variation:'fan'});
    const next=change(observed,{type:'saveFlag',design,pair:true});
    expect(activeFlag(next)?.variation).toBe('fan');
    const bad=decodeDeokjeok({...next,flags:[next.flags[0],next.flags[0]],nextFlag:1},0);
    expect(activeFlag(bad.memory)).toBeNull();expect(bad.memory.nextFlag).toBeGreaterThan(1);
    expect(decodeDeokjeok({...next,schema:2},0).writable).toBe(false);
    expect(decodeDeokjeok('bad',0).writable).toBe(false);
    expect(decodeDeokjeok({...next,generation:-1},0).writable).toBe(false);
    expect(decodeDeokjeok({...next,generation:Number.NaN},0).writable).toBe(false);
    expect(decodeDeokjeok({...next,generation:'0'},0).writable).toBe(false);
    expect(decodeDeokjeok({...next,generation:2},1).writable).toBe(false);
    expect(decodeDeokjeok(undefined,1)).toMatchObject({writable:true,memory:{generation:1,flags:[]}});
    expect(decodeDeokjeok(null,1)).toMatchObject({writable:true,memory:{generation:1,flags:[]}});
    expect(decodeDeokjeok({...next,generation:0},1)).toMatchObject({writable:true,memory:{generation:1,flags:[]}});
  });
  it('rejects invalid phase leaps and version conflicts',()=>{
    const orig=save();
    const step={type:'phase',id:'dj1',revision:1,from:'paired',to:'away'} as const;
    const next=change(orig,step);
    expect(mergeDeokjeok(next,orig,step)).toMatchObject({ok:true,memory:next});
    expect(mergeDeokjeok(next,orig,{type:'unpair'})).toMatchObject({ok:false,reason:'conflict'});
    expect(mergeDeokjeok(orig,orig,{...step,to:'greeted'})).toMatchObject({ok:false,reason:'invalid'});
    expect(mergeDeokjeok(next,defaultDeokjeok(1),step)).toMatchObject({ok:false,reason:'conflict'});
  });
});
describe('D-12 shared Journal and store',()=>{
  it('memory store transaction reload, generation clearing and stale tab rejection',async()=>{
    const store=new MemoryStore(),baseline=defaultDeokjeok();
    const result=await store.saveDeokjeok(baseline,{type:'saveFlag',design:DEFAULT_FLAG,pair:true});
    expect(result.ok).toBe(true);
    expect((await store.load()).deokjeok).toEqual(result.memory);
    expect((await store.saveDeokjeok(baseline,{type:'unpair'})).ok).toBe(false);
    const clear=await store.clear();
    expect((await store.load()).deokjeok).toBeUndefined();
    expect((await store.saveDeokjeok(result.memory,{type:'unpair'})).reason).toBe('conflict');
    expect((await store.saveDeokjeok(defaultDeokjeok(clear.generation),{type:'saveFlag',design:DEFAULT_FLAG})).ok).toBe(true);
  });
  it('source existence checked transactionally when adding but not silently deleting an old link',async()=>{
    const store=new MemoryStore(),m=defaultDeokjeok();
    const cabin={...m.cabin,wallA:{kind:'slot',vp:'buoy-keunpulan',slot:'low',generation:0,angle:0} as const};
    expect((await store.saveDeokjeok(m,{type:'cabin',cabin})).reason).toBe('missing');
    await store.putPhoto({id:'p1',vp:'buoy-keunpulan',slot:'low',seq:1,clock:'10:00',level:0,t:10,blob:new Blob(['photo'])});
    const put=await store.saveDeokjeok(m,{type:'cabin',cabin});expect(put.ok).toBe(true);
    await store.deletePhoto('p1');
    const still=await store.saveDeokjeok(put.memory,{type:'saveFlag',design:DEFAULT_FLAG});
    expect(still.ok).toBe(true);expect(still.memory.cabin.wallA).toEqual(cabin.wallA);
  });
  it('generation is from the common Ijak metadata not the independent version',async()=>{
    const store=new MemoryStore(),initial=defaultIjak();
    await store.saveIjak(initial,{},[]);
    const r=await store.saveDeokjeok(defaultDeokjeok(),{type:'saveFlag',design:DEFAULT_FLAG});
    expect(r.ok).toBe(true);expect(r.memory.version).toBe(1);expect(r.memory.generation).toBe(0);
  });
  it('persistent failure preserves committed memory rather than pretending write succeeded',async()=>{
    class BrokenStore extends MemoryStore {
      async saveDeokjeok():Promise<never>{throw Error('quota');}
    }
    const journal=new Journal(new BrokenStore(),new StampBook(),()=>{});
    await journal.init();
    const result=await journal.updateDeokjeok({type:'saveFlag',design:DEFAULT_FLAG,pair:true});
    expect(result).toMatchObject({ok:false,reason:'save-failed'});
    expect(journal.deokjeokMemory.flags).toHaveLength(0);
  });
});


describe('여러 섬의 항해록을 함께 저장할 때',()=>{
  it('소이작도와 덕적도 기록이 서로 보존되며 함께 삭제 세대를 따른다',async()=>{
    const store=new MemoryStore(), journal=new Journal(store,new StampBook(),()=>{});
    await journal.init();
    expect(await journal.updateSoijak(journal.soijakMemory, draft=>{draft.metMinseo=true;})).toBe(true);
    expect((await journal.updateDeokjeok({type:'saveFlag',design:DEFAULT_FLAG,pair:true})).ok).toBe(true);
    const reloaded=new Journal(store,new StampBook(),()=>{}); await reloaded.init();
    expect(reloaded.soijakMemory.metMinseo).toBe(true);
    expect(activeFlag(reloaded.deokjeokMemory)).not.toBeNull();
    expect(await reloaded.clearAll()).toBe(true);
    const empty=new Journal(store,new StampBook(),()=>{}); await empty.init();
    expect(empty.soijakMemory.metMinseo).toBe(false);
    expect(activeFlag(empty.deokjeokMemory)).toBeNull();
    expect(empty.soijakMemory.generation).toBe(empty.deokjeokMemory.generation);
  });
});
