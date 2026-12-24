import { describe, expect, it, vi } from 'vitest';
import { Journal } from './journal';
import {
  availableDeeds, BASE_SEAMANSHIP, decodeSeamanship, DEEDS, deedLines, emptySeamanship, mergeSeamanship,
  seamanshipEvidence, SKILLS, skillLevel, type SeamanshipDelta, type SeamanshipMemory,
} from './seamanship';
import { MemoryStore, type PhotoRecord } from './store';
import { StampBook } from './stamps';

const all = { rest: true, nav: true, rope: true, lesson: true };
const [ijak, soijak, seungbong] = ['ijak-pier','soijak-pier','seungbong-pier'];
const merge = (memory: SeamanshipMemory, delta: Omit<SeamanshipDelta,'generation'>, options = all) =>
  mergeSeamanship(memory, { generation: memory.generation, ...delta }, options);

describe('seamanship • experience and guidance', () => {
  it.each([
    [6, ['learning','learning','familiar','familiar','fluent','fluent']],
    [5, ['learning','learning','familiar','fluent','fluent']],
    [4, ['learning','familiar','fluent','fluent']],
    [3, ['learning','familiar','fluent']],
    [2, [undefined, undefined]],
  ] as const)('uses the thresholds for %d offered activities', (size, levels) => {
    expect(skillLevel(0,size)).toBeUndefined();
    expect(Array.from({ length:size }, (_,i) => skillLevel(i + 1,size))).toEqual(levels);
  });

  it('awards all 22 once, deriving aggregate experiences only from verified sets', () => {
    const empty = emptySeamanship(7,true);
    const claims = { deeds: ['dock.all','rope.all','nav.link','tide.cycle'] } as const;
    expect(merge(empty,{deeds:[...claims.deeds]}).changed).toBe(false);
    const first = merge(empty,{
      deeds:['nav.cross','dock.clear','dock.ladder','rope.lesson'],
      facts:{landed:[ijak,ijak,soijak,'bad'],linked:[ijak,soijak],cycles:['spring']},
    });
    expect(first.memory.facts.tied).toEqual([]);
    expect(first.memory.best.dock).toBe('familiar');
    expect(first.promoted).toEqual(['dock']);
    const next = merge(first.memory,{
      deeds:['dock.night','dock.lever','tide.bar','tide.road','tide.back','tide.pair','tide.rest',
        'nav.guess','nav.buoy','nav.home','rope.night','rope.ebb'],
      facts:{landed:[seungbong],tied:[soijak,ijak],linked:[soijak,ijak],cycles:['spring']},
    });
    expect(next.memory.deeds).toContain('dock.all');
    expect(next.memory.deeds).not.toContain('rope.all');
    expect(next.memory.deeds).not.toContain('nav.link');
    expect(next.memory.deeds).not.toContain('tide.cycle');
    expect(next.memory.delivered).not.toContain('level:tide:familiar'); // single promotion per branch
    const facts = { tied:[seungbong],linked:[seungbong,ijak],cycles:['neap' as const] };
    const last = merge(next.memory,{facts});
    expect(last.added).toEqual(['nav.link','rope.all','tide.cycle']);
    expect(last.memory.deeds).toEqual(DEEDS.filter(id=>!id.startsWith('depth.')).sort());
    expect(last.memory.deeds).toHaveLength(22);
    expect(last.memory.version).toBe(3);
    expect(SKILLS.map(skill => last.memory.best[skill])).toEqual(['fluent','fluent','fluent','fluent',undefined]);
    expect(merge(last.memory,{facts,deeds:DEEDS})).toMatchObject({
      ok:true, changed:false, memory:last.memory, added:[], promoted:[],
    });
    expect(decodeSeamanship(last.memory,7)).toEqual({writable:true, memory:last.memory});
    expect(empty).toEqual(emptySeamanship(7,true));
  });

  it('enforces offered capabilities, never promotes on a toggle or demotes after an update', () => {
    expect(SKILLS.map(s => availableDeeds(s,BASE_SEAMANSHIP).length)).toEqual([6,5,0,0,0]);
    const initial = merge(emptySeamanship(),{
      deeds:['rope.lesson','rope.ebb','nav.guess','tide.rest'],
      facts:{tied:[ijak],linked:[ijak,soijak]},notes:{near:true},
    }, BASE_SEAMANSHIP);
    expect(initial.changed).toBe(false);
    const limited = { ...all, lesson:false };
    const first = merge(initial.memory,{deeds:['rope.first','rope.ebb']}).memory;
    expect(first.best.rope).toBe('learning');
    expect(merge(first,{deeds:['rope.first','rope.lesson']},limited).changed).toBe(false);
    expect(merge(first,{deeds:['tide.bar']},limited).memory.best.rope).toBe('learning');
    const last = merge(first,{deeds:['rope.night']},limited);
    expect(last.memory.best.rope).toBe('fluent');
    expect(merge(last.memory,{deeds:['rope.lesson']}).promoted).toEqual([]);
    expect(merge(last.memory,{},BASE_SEAMANSHIP).memory).toEqual(last.memory);
  });

  it('omits unavailable old deeds from the new calculation without deleting history', () => {
    const initial = merge(emptySeamanship(),{deeds:['tide.rest','tide.pair','tide.road']});
    const result = merge(initial.memory,{deeds:['tide.bar']},BASE_SEAMANSHIP);
    expect(result.memory.best.tide).toBe('familiar');
    expect(result.memory.deeds).toContain('tide.rest');
    expect(result.promoted).toEqual([]);
  });

  it('retains the first of each help variant without awarding a second crossing', () => {
    const first = merge(emptySeamanship(), {
      deeds:['nav.cross'],notes:{resident:{target:soijak,speaker:'doyun'}},
    });
    const next = merge(first.memory, {deeds:['nav.cross'],notes:{
      resident:{target:seungbong}, solo:{target:seungbong}, guide:{target:ijak}, plain:{target:soijak},
      residentPosition:{target:ijak}, position:{target:ijak}, guidePosition:{target:soijak},
    }});
    expect(next.added).toEqual([]);
    expect(next.memory.best.nav).toBe('learning');
    const lines=deedLines(next.memory,'nav.cross');
    expect(lines).toHaveLength(7);
    expect(lines).toContain('도윤에게 길을 듣고 소이작까지 배를 몰았다.');
    expect(lines).toContain('물표만 보고 승봉으로 건너갔다.');
    expect(lines).toContain('주민에게 길을 듣고 해도에서 내 자리를 확인하며 대이작까지 갔다.');
    expect(deedLines(first.memory,'nav.buoy')).toEqual([]);
    const extra=merge(next.memory,{
      deeds:['tide.bar','nav.guess','nav.buoy'],
      notes:{bar:{speaker:'yeonok'},buoy:{},near:true},
    });
    expect(deedLines(extra.memory,'tide.bar')[0]).toContain('연옥에게');
    expect(deedLines(extra.memory,'nav.buoy')[0]).toContain('주민에게');
    expect(deedLines(extra.memory,'nav.guess')[0]).toContain('거의 맞힌');
    expect(merge(extra.memory,{notes:{near:false,buoy:{speaker:'doyun'}}}).changed).toBe(false);
    expect(decodeSeamanship(extra.memory,0)).toEqual({memory:extra.memory,writable:true});
  });

  it('never stores untrusted targets, speakers, coordinates or premature greeting claims', () => {
    const notes = {resident:{target:ijak,speaker:'other'},solo:{target:'other'},guide:{target:ijak,x:23}};
    const result = merge(emptySeamanship(), {
      deeds:['nav.cross'],facts:{linked:[ijak,ijak,'other']},notes,
      delivered:['resident:nav:fluent','entry:rope.all','not-a-key'],
    });
    expect(result.memory.notes).toEqual({});
    expect(result.memory.facts.linked).toEqual([]);
    expect(result.memory.delivered).toEqual(['entry:nav.cross','level:nav:learning']);
    expect(mergeSeamanship(result.memory,{generation:1,deeds:['nav.home']},all).ok).toBe(false);
  });
});

const photo = (vp:string,slot:PhotoRecord['slot'],id:string):PhotoRecord => ({
  vp,slot,id,seq:slot==='high'?2:1,clock:'08:00',level:1,t:2,blob:new Blob(['image']),
});
const stamp = (id:string) => ({id,level:1,title:id,clock:'08:00'});
const load = async (store = new MemoryStore(), enabled=true) => {
  const notice=vi.fn();
  const j=new Journal(store,new StampBook(),notice,false,false);
  await j.init();
  const result=enabled ? await j.reconcileSeamanship(all) : undefined;
  return {j,store,notice,result};
};

describe('seamanship • first use and legacy evidence', () => {
  it('S01 ignores practice bar stamps, island visits and quiz answers until a live observation', async () => {
    const store=new MemoryStore();
    for (const id of ['bar-found','bar-top','visit-soijak']) await store.putStamp(stamp(id));
    await store.setQuiz({ok:true,pick:'answer'});
    const {j}=await load(store);
    expect(j.seamanship).toEqual({...emptySeamanship(0,true),version:1});
    expect((await j.updateSeamanship({generation:0,deeds:['tide.bar']})).added).toEqual(['tide.bar']);
    expect(j.stamps.all()).toHaveLength(3);
  });

  it.each(['buoy-keunpulan','soijak-lookout','seungbong-beach'])('S02 silently restores a pair at %s and the road once', async vp => {
    const store=new MemoryStore();
    await store.putStamp(stamp('road-found'));
    await store.putPhoto(photo(vp,'low','lb'));
    await store.putPhoto(photo(vp,'high','hb'));
    const {j,result}=await load(store);
    expect(result).toMatchObject({ok:true,changed:true,added:[],promoted:[]});
    expect(j.seamanship).toMatchObject({
      reconciled:true,version:1,deeds:['tide.pair','tide.road'],best:{tide:'learning'},
    });
    expect(JSON.stringify((await store.load()).seamanship)).not.toMatch(/clock|blob|08:00|photo|lb|hb/);
    await store.deletePhoto('lb');
    const again=await load(store);
    expect(again.result?.changed).toBe(false);
    expect(again.j.seamanship).toEqual(j.seamanship);
    expect(again.j.pair(vp).low).toBeNull();
  });

  it('S02 requires two different main photo slots of a single point', () => {
    const low=photo('buoy-keunpulan','low','a');
    for (const photos of [
      [low], [low,photo('soijak-lookout','high','b')], [low,photo(low.vp,'high',low.id)],
      [low,photo(low.vp,'free','b')], [photo('buoy','low','a'),photo('buoy','high','b')],
      [low,photo(low.vp,'high','b'),{...low,id:'b',seq:3}],
    ]) expect(seamanshipEvidence([],photos).pair).toBe(false);
  });

  it('S03 never migrates while disabled and never backfills the disabled interval', async () => {
    const {store,j:off}=await load(undefined,false);
    expect(off.seamanshipActive).toBe(false);
    expect((await off.updateSeamanship({generation:0,deeds:['dock.first']})).ok).toBe(false);
    expect((await store.load()).seamanship).toBeUndefined();
    const {j:on}=await load(store);
    await on.updateSeamanship({generation:0,deeds:['dock.first']});
    const {j}=await load(store,false);
    j.stamps.add(stamp('road-found'));
    await j.refreshIjak();
    expect(j.stamps.has('road-found')).toBe(true);
    const after=await load(store);
    expect(after.j.seamanship).toEqual(on.seamanship);
    expect(after.result?.changed).toBe(false);
  });
});

describe('seamanship • revisions, deletion and recovery', () => {
  it('S04 merges two clients and derives a new level and the last landing exactly once', async () => {
    const {j:a,store}=await load();
    const {j:b}=await load(store);
    await Promise.all([
      a.updateSeamanship({generation:0,deeds:['dock.clear'],facts:{landed:[ijak],cycles:['spring']}}),
      b.updateSeamanship({generation:0,deeds:['dock.ladder'],facts:{landed:[soijak],cycles:['neap']}}),
    ]);
    const both=(d:SeamanshipDelta)=>Promise.all([a.updateSeamanship(d),b.updateSeamanship(d)]);
    const first=await both({generation:0,facts:{landed:[seungbong]}});
    expect(first.flatMap(change=>change.added)).toEqual(['dock.all']);
    expect(first.filter(change=>change.changed)).toHaveLength(1);
    expect(a.seamanship).toEqual(b.seamanship);
    expect(a.seamanship).toMatchObject({version:4,best:{dock:'familiar',tide:'learning'},
      deeds:['dock.all','dock.clear','dock.first','dock.ladder','tide.cycle']});
    const greeting=await both({generation:0,delivered:['resident:dock:familiar']});
    expect(greeting.filter(change=>change.changed)).toHaveLength(1);
    expect((await load(store)).j.seamanship.version).toBe(5);
    const copy=a.seamanship;
    copy.deeds.length=0;
    expect(b.seamanship.deeds).toHaveLength(5);
    expect(a.seamanship).toEqual(b.seamanship);
  });

  it('S04 ignores a stale refresh and freezes the caller’s delta at enqueue time', async () => {
    const {j,store}=await load();
    const old=await store.load();
    let release!:()=>void;
    const gate=new Promise<void>(r=>{ release=r; });
    vi.spyOn(store,'load').mockImplementationOnce(async()=>{ await gate; return old; });
    const refresh=j.refreshIjak();
    await Promise.resolve();
    const delta={generation:0, facts:{landed:[ijak]}};
    const task=j.updateSeamanship(delta);
    delta.facts.landed[0]=soijak;
    await task;
    release();
    await refresh;
    expect(j.seamanship.facts.landed).toEqual([ijak]);
  });

  it('S04 only reads meta for a peer entry, but refreshes the whole journal on a generation change', async () => {
    const {j:a,store}=await load();
    const {j:b}=await load(store);
    const full=vi.spyOn(store,'load'), small=vi.spyOn(store,'loadSeamanship');
    const notice=vi.fn();
    b.onChange(notice);
    await a.updateSeamanship({generation:0,deeds:['dock.first']});
    await b.refreshSeamanship();
    await b.refreshSeamanship();
    expect(b.seamanship).toEqual(a.seamanship);
    expect(small).toHaveBeenCalledTimes(2);
    expect(full).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledTimes(1);
    await a.clearAll();
    await b.refreshSeamanship();
    expect(full).toHaveBeenCalledTimes(1);
    expect(b.seamanship).toEqual(emptySeamanship(1,true));
  });

  it('S05 clear resets the whole record and sends the new generation to observers without an active village', async () => {
    const {j:a,store}=await load();
    const {j:b}=await load(store);
    await a.updateSeamanship({generation:0,deeds:['nav.guess'],notes:{near:true},facts:{cycles:['spring']}});
    await b.refreshIjak();
    expect(b.seamanship.notes.near).toBe(true);
    const observed:number[]=[];
    b.onChange(()=>observed.push(b.seamanshipGeneration));
    expect(await a.clearAll()).toBe(true);
    await b.refreshIjak();
    expect(observed).toContain(1);
    expect(b.seamanship).toEqual(emptySeamanship(1,true));
    expect((await load(store)).j.seamanship).toEqual(b.seamanship);
    expect((await b.updateSeamanship({generation:1,deeds:['tide.road']})).ok).toBe(true);
  });

  it.each([true,false])('S06 discards a pending write on clear (same tab %s)', async local => {
    const {j:a,store}=await load();
    const {j:b}=await load(store);
    const original=store.saveSeamanship.bind(store);
    let release!:()=>void, started!:()=>void;
    const gate=new Promise<void>(r=>{release=r;});
    const writing=new Promise<void>(r=>{started=r;});
    vi.spyOn(store,'saveSeamanship').mockImplementationOnce(async (...args)=>{
      started();
      await gate;
      return original(...args);
    });
    const pending=a.updateSeamanship({generation:0,deeds:['dock.first']});
    await writing;
    const clear=(local?a:b).clearAll();
    if (!local) await clear;
    else {
      expect(a.seamanshipWritable).toBe(false);
      expect((await a.updateSeamanship({generation:1,deeds:['nav.home']})).ok).toBe(false);
    }
    release();
    expect(await pending).toMatchObject({ok:false,changed:false,added:[],promoted:[]});
    expect(await clear).toBe(true);
    expect(a.seamanshipGeneration).toBe(1);
    expect((await a.updateSeamanship({generation:0,deeds:['dock.night']})).ok).toBe(false);
    expect((await load(store)).j.seamanship).toEqual(emptySeamanship(1,true));
  });

  it('S07 falls back on quota failure, keeps prior durable state and observes a remote clear', async () => {
    const store=new MemoryStore();
    Object.defineProperty(store,'kind',{value:'idb'});
    const {j:a,notice}=await load(store);
    const {j:b}=await load(store);
    const initial=await a.updateSeamanship({generation:0,deeds:['dock.first']});
    expect(initial.temporary).toBe(false);
    vi.spyOn(store,'saveSeamanship').mockRejectedValueOnce(new Error('quota'));
    const changed=await a.updateSeamanship({generation:0,deeds:['dock.night']});
    expect(changed).toMatchObject({ok:true, changed:true,temporary:true,added:['dock.night']});
    await a.updateSeamanship({generation:0,deeds:['dock.clear']});
    await a.refreshIjak();
    expect(a.seamanship.best.dock).toBe('familiar');
    expect((await store.load()).seamanship).toEqual(initial.memory);
    expect(notice).toHaveBeenCalledTimes(1);
    await b.clearAll();
    await a.refreshIjak();
    expect(a.seamanship).toEqual(emptySeamanship(1,true));
    expect(a.seamanshipTemporary).toBe(false);
  });

  it('S07 notices a remote clear even if a different journal write put this tab in temporary mode', async () => {
    const {j:a,store}=await load();
    const {j:b}=await load(store);
    vi.spyOn(store,'putStamp').mockRejectedValueOnce(new Error('quota'));
    a.stamps.add(stamp('temporary'));
    await a.updateSeamanship({generation:0,deeds:['tide.bar']});
    await a.refreshIjak();
    expect(a.seamanship.deeds).toEqual(['tide.bar']);
    expect(a.stamps.has('temporary')).toBe(true);
    await b.clearAll();
    await a.refreshIjak();
    expect(a.seamanship).toEqual(emptySeamanship(1,true));
    expect(a.stamps.has('temporary')).toBe(false);
  });

  it('S07 restores durable contents after failed clear, or blocks writes if the store also becomes unreadable', async () => {
    const {j,store}=await load();
    const {memory}=await j.updateSeamanship({generation:0,deeds:['tide.road']});
    vi.spyOn(store,'clear').mockRejectedValue(new Error('abort'));
    expect(await j.clearAll()).toBe(false);
    expect(j.seamanship).toEqual(memory);
    expect(j.seamanshipWritable).toBe(true);
    vi.spyOn(store,'load').mockRejectedValueOnce(new Error('offline'));
    expect(await j.clearAll()).toBe(false);
    expect(j.seamanshipWritable).toBe(false);
    expect((await j.updateSeamanship({generation:j.seamanshipGeneration,deeds:['tide.bar']})).ok).toBe(false);
    expect((await store.load()).seamanship).toEqual(memory);
  });

  it('S08 collapses duplicates and does not silently overwrite unknown or incompatible data', async () => {
    const raw={...emptySeamanship(0,true),deeds:['dock.first','dock.first'],best:{dock:'learning'}};
    const clean=decodeSeamanship(raw,0);
    expect(clean.writable).toBe(true);
    expect(clean.memory.deeds).toEqual(['dock.first']);
    for (const variant of [
      {...raw,schema:2}, {...raw,deeds:['dock.first','other']}, {...raw,generation:NaN},
      {...raw,notes:{unfamiliar:true}}, {...raw,anotherKey:true}, {...raw,generation:1},
    ]) {
      const store=new MemoryStore();
      Object.assign(store,{seamanship:variant});
      const {j,result}=await load(store);
      expect(result?.ok).toBe(false);
      expect(j.seamanshipWritable).toBe(false);
      expect((await j.updateSeamanship({generation:0,deeds:['dock.night']})).ok).toBe(false);
      expect((await store.load()).seamanship).toEqual(variant);
    }
  });

  it('S08 clears beyond the greatest known generation, with no wraparound at the integer limit', async () => {
    const store=new MemoryStore();
    Object.assign(store,{seamanship:emptySeamanship(9),village:{generation:5}});
    const {j}=await load(store,false);
    expect(await j.clearAll()).toBe(true);
    expect(j.seamanship).toEqual(emptySeamanship(10,true));
    Object.assign(store,{seamanship:emptySeamanship(Number.MAX_SAFE_INTEGER)});
    await expect(store.clear()).rejects.toThrow();
    expect((await store.load()).seamanship).toEqual(emptySeamanship(Number.MAX_SAFE_INTEGER));
  });

  it('S08 refuses a malformed shared generation instead of treating it as generation zero', async () => {
    const store=new MemoryStore();
    Object.assign(store,{ijak:{schema:1,generation:-1,version:0}});
    const {j,result}=await load(store);
    expect(result?.ok).toBe(false);
    expect(j.seamanshipWritable).toBe(false);
    expect((await store.load()).seamanship).toBeUndefined();
  });
});
