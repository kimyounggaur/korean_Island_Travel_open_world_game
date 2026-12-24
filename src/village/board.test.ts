import { describe, expect, it, vi } from 'vitest';
import { Mesh, Scene } from 'three';
import { nearbyBoard } from './board';
import { BoardModels } from './models';
import type { BoardSpot } from '../ijak/spots';
import { Dwell, makeTargets, visibleHints, type HintTarget, type Sample } from './hints';
import { boardIds, boardNotes, hintName, noteState, noteText, revealed, visitedHints, visitedSightIndices, type VillageContext } from './notes';
import { emptyVillage, mergeVillage, noteTargets, noteIds, villageStampId, type NoteId } from '../journal/record-box';
import type { Journal } from '../journal/journal';
import type { IjakLayout } from '../ijak/layout';
import { buildSearchIndex } from '../data/search-index';
import { loadIslands } from '../data/islands';
import { loadChart } from '../data/incheon-chart';
import { loadRegistry } from '../data/island-registry';
import { cardHtml } from '../ui/island-card';
import { VILLAGE_T as T } from '../ui/texts';
import { ACTIVE_VILLAGE_ROUTE,villageRouteViewpoints } from './routes';

const boards: BoardSpot[] = boardIds.map(id => ({ id,x:0,z:0,y:3,yaw:1.3,valid:true }));
const at: Sample = {x:0,z:0,mode:'walk',ground:true,blocked:false};
const stamp = {clock:'18:25',level:1.5,title:'visit'};
const point = {x:0,z:0};
const layout = {zones:{
  lookout:{...point,radius:3}, music:{...point,radius:4}, largeBeach:{...point,radius:4},
}} as IjakLayout;
const spots = ['soijak-lookout','seungbong-beach','buoy-keunpulan'].map(id => ({...point,id}));
const targets = makeTargets(layout,spots);
function context(ids: readonly NoteId[] = noteIds, visit = false): VillageContext {
  let m = emptyVillage();
  for (const id of ids) {
    m = mergeVillage(m,m,{type:'readNote',id}).memory;
    const target=noteTargets[id];
    if (visit&&target) m = mergeVillage(m,m,{type:'visitHint',id:target,stamp}).memory;
  }
  return {memory:m,tides:true};
}

describe('N01 board approach', () => {
  it.each(boards)('retains only an entered prompt on $id', site => {
    let prompt: ReturnType<typeof nearbyBoard> = null;
    const show = (x:number) => {
      prompt = nearbyBoard([site],{...at,x},()=>'ok',prompt?.target);
      return !!prompt;
    };
    expect([4.27,3.51,3.50,4.27,4.9,5,5.01,4.27].map(show)).toEqual([false,false,true,true,true,true,false,false]);
    for (const state of [{...at,ground:false},{...at,mode:'boat' as const},{...at,blocked:true}]) {
      expect(nearbyBoard([site],state,()=>'ok',site.id)).toBeNull();
    }
    expect(nearbyBoard([site],at,()=>'wall',site.id)).toBeNull();
    expect(nearbyBoard([{...site,valid:false}],at,()=>'ok')).toBeNull();
  });
  it('shares one geometry and material, respects the 60m and geometry budgets, releases exactly once', () => {
    const scene = new Scene();
    const renderer = new BoardModels(scene,[...boards,{...boards[0],valid:false}]);
    expect(scene.children).toHaveLength(3);
    const mesh = scene.children[0] as Mesh;
    expect(mesh.geometry.index!.count/3).toBeLessThanOrEqual(300);
    expect(mesh.geometry.groups.length).toBe(0);
    expect((scene.children[1] as Mesh).geometry).toBe(mesh.geometry);
    expect((scene.children[2] as Mesh).material).toBe(mesh.material);
    const disposed = vi.spyOn(mesh.geometry,'dispose');
    renderer.tick({x:60,z:0});
    expect(mesh.visible).toBe(true);
    renderer.tick({x:60.01,z:0});
    expect(mesh.visible).toBe(false);
    renderer.dispose();
    expect(scene.children).toEqual([]);
    expect(disposed).toHaveBeenCalledTimes(1);
  });
});

describe('N02 note identity and available destinations', () => {
  it('exposes 7 notes, 6 unique targets, 3 spots and 3 unknown places only after expansion', () => {
    const ctx = context([]);
    expect(boardIds.map(id => boardNotes(id,ctx))).toEqual([[1,2,4],[6,7],[8,9]]);
    expect(visibleHints(ctx,targets)).toEqual([]);
    const open = visibleHints(context(),targets);
    expect(open).toHaveLength(6);
    expect(open.filter(h => h.spot)).toHaveLength(3);
    expect(open.flatMap(h => h.notes)).toHaveLength(7);
    expect(open.filter(h => !h.spot).every(h => h.name === h.clue && h.clue)).toBe(true);
    expect(visibleHints(context(noteIds,true),targets).every(h => h.visited && !h.name.startsWith('?'))).toBe(true);
    expect(makeTargets(null,[]).size).toBe(0);
    expect(boardNotes('daeijak',{...ctx,available:new Set(['lookout'])})).toEqual([2]);
  });
  it.each([1,6] as const)('keeps the other letter unread after reading #%i and visiting', first => {
    const second = first === 1 ? 6 : 1;
    const {memory} = context([first],true);
    expect(noteState(first,memory)).toBe('visited');
    expect(noteState(second,memory)).toBe('unread');
    const next = mergeVillage(memory,memory,{type:'readNote',id:second}).memory;
    expect(noteState(second,next)).toBe('visited');
    expect(visitedHints({memory:next,tides:true})).toEqual(['soijak-lookout']);
    expect(revealed({memory:next,tides:true}).get('soijak-lookout')).toEqual([1,6]);
  });
  it('hides #4 when tides are off without deleting it', () => {
    const ctx = context(noteIds,true);
    const off = {...ctx,tides:false};
    expect(boardNotes('daeijak',off)).toEqual([1,2]);
    expect(visitedHints(off)).not.toContain('largeBeach');
    expect(visitedHints(ctx)).toContain('largeBeach');
  });
});

describe('N03 active dwell, mode and continuous entry', () => {
  const p = targets.get('lookout')!;
  const tick = (d:Dwell,dt:number,overrides:Partial<Sample> = {}) => d.tick({...at,x:5,...overrides},dt,[p]);
  it.each([...targets.values()])('requires the correct travel mode and includes exactly the radius for $id', target => {
    const d = new Dwell();
    const radii: Record<HintTarget['id'],number> = {
      lookout:5,music:6,largeBeach:6,'soijak-lookout':12,'seungbong-beach':12,'buoy-keunpulan':14,
    };
    expect(target.radius).toBe(radii[target.id]);
    const valid = {...at,mode:target.mode,x:target.radius};
    const invalid: Sample = target.mode === 'boat' ? {...valid,mode:'walk'} : {...valid,ground:false};
    for (let i=0;i<6;i++) expect(d.tick(invalid,.1,[target])).toEqual([]);
    d.reset();
    expect([.15,.15,.10].flatMap(dt=>d.tick(valid,dt,[target]))).toEqual([target.id]);
    expect(d.tick(valid,.2,[target])).toEqual([]);
    expect(d.tick(valid,.2,[target])).toEqual([]);
  });
  it('discards 0.399s on exit, never joins two visits, triggers at 0.400s', () => {
    const d = new Dwell();
    expect(tick(d,.2)).toEqual([]);
    expect(tick(d,.199)).toEqual([]);
    tick(d,.01,{x:5.01});
    tick(d,.01);
    expect(tick(d,.2)).toEqual([]);
    tick(d,.01,{x:5.01});
    tick(d,.01);
    expect(tick(d,.2)).toEqual([]);
    expect(tick(d,.2)).toEqual(['lookout']);
  });
  it('requires re-entry when first opened inside and after a rejected write', () => {
    const d = new Dwell();
    d.tick(at,.1,[]);
    d.open(p,{x:5,z:0});
    for (let i=0;i<4;i++) expect(tick(d,.2)).toEqual([]);
    for (let i=0;i<2;i++) {
      tick(d,.02,{x:5.04});
      tick(d,.02);
      expect(tick(d,.2)).toEqual([]);
      expect(tick(d,.2)).toEqual(['lookout']);
      d.resolve('lookout',false);
      expect(tick(d,.2)).toEqual([]);
      expect(tick(d,.2)).toEqual([]);
    }
  });
  it('excludes the outside part of a running segment and cancels stale time on a pause or jump', () => {
    const d = new Dwell();
    tick(d,.1,{x:5.56});
    tick(d,.2,{x:4.44});
    expect(tick(d,.2,{x:4.44})).toEqual([]);
    expect(tick(d,.1,{x:4.44})).toEqual(['lookout']);
    d.reset();
    tick(d,.2);
    expect(tick(d,1)).toEqual([]);
    expect(tick(d,.2)).toEqual([]);
    tick(d,.1,{blocked:true});
    expect(tick(d,.2)).toEqual([]);
    tick(d,.1,{x:50});
    for (let i=0;i<6;i++) expect(tick(d,.1)).toEqual([]);
  });
});

describe('N04–05 search and island cards', () => {
  it('indexes read bodies once, keeps unopened answers hidden, filters disabled stamps', () => {
    const journal = {stamps:{all:()=>['lookout','largeBeach'].map(id => ({...stamp,id:'village-hint-'+id}))}, pairedIds:[],album:[]} as unknown as Journal;
    const index = (ctx?:VillageContext) => buildSearchIndex(loadRegistry(),loadChart(),loadIslands(),journal,
      [],null,[],[],undefined,ctx).filter(e=>e.kind==='journal');
    expect(index()).toEqual([]);
    const read = index(context([2]));
    expect(read).toHaveLength(1);
    expect(read[0].text).toContain(noteText(2));
    expect(JSON.stringify(read)).not.toContain(hintName('lookout'));
    const visited = index({...context([2,4],true),tides:false});
    expect(visited.map(e=>e.id)).toEqual(['village-note-2',villageStampId('lookout')]);
  });
  it('renders visits on the destination island even without tourism data, never marks ambiguous sights or the buoy', () => {
    const data = loadIslands();
    data.islands.soijak = {intro:[],sights:[],photo:null};
    const options = {village:()=>context([1,9],true),openHint:vi.fn()};
    const html = cardHtml('soijak',data,undefined,options);
    expect(html).toContain(T.visitedTitle);
    expect(html).toContain(hintName('soijak-lookout'));
    expect(html).not.toContain(hintName('buoy-keunpulan'));
    expect(cardHtml('daeijak',data,undefined,options)).toContain(hintName('buoy-keunpulan'));
    expect(cardHtml('seungbong',data,undefined,options)).not.toContain(T.visitedTitle);
    expect(visitedSightIndices(['buoy-keunpulan'],['큰풀안'])).toEqual(new Set());
    expect(visitedSightIndices(['lookout'],['부아산','부아산 휴게소'])).toEqual(new Set());
    expect(visitedSightIndices(['lookout'],['전망대','부 아 산'])).toEqual(new Set([1]));
  });
});

describe('expanded board route and gating',()=>{
  it('기존 좌표가 있어도 미승인 전망대를 신규 목적지로 노출하지 않는다',()=>{
    expect(ACTIVE_VILLAGE_ROUTE).toEqual({profile:'buoy',photo:'buoy-keunpulan',firstPaper:'studio'});
    for (const route of ['buoy','lookout'] as const) {
      const active=makeTargets(layout,villageRouteViewpoints(spots,route));
      expect(active.has('soijak-lookout')).toBe(false);
      expect(active.has('buoy-keunpulan')).toBe(true);
    }
  });
  it('shows five starting notes at Daeijak and never assigns a false map target',()=>{
    const ctx:VillageContext={memory:emptyVillage(),tides:true,asks:true,chain:true,route:'buoy',available:new Set(targets.keys())};
    expect(boardNotes('daeijak',ctx)).toEqual([1,2,3,4,11]);
    expect(boardNotes('seungbong',ctx)).toEqual([8,9,10]);
    for (const n of [1,6,9] as const) ctx.memory=mergeVillage(ctx.memory,ctx.memory,{type:'readNote',id:n,target:'buoy-keunpulan'}).memory;
    ctx.memory=mergeVillage(ctx.memory,ctx.memory,{type:'readNote',id:3}).memory;
    ctx.memory=mergeVillage(ctx.memory,ctx.memory,{type:'readNote',id:11}).memory;
    expect(ctx.memory.chain.state).toBe('first');
    expect(revealed(ctx).get('buoy-keunpulan')).toEqual([1,6,9]);
    expect(revealed(ctx).size).toBe(1);
  });
  it('keeps old lookout visits historical and reopens a changed destination only upon rereading',()=>{
    const ctx={...context([1,6],true),route:'buoy' as const};
    expect(noteState(1,ctx.memory,'buoy')).toBe('unread');
    expect(revealed(ctx).size).toBe(0);
    ctx.memory=mergeVillage(ctx.memory,ctx.memory,{type:'readNote',id:1,target:'buoy-keunpulan'}).memory;
    expect(ctx.memory.hints['soijak-lookout']).toBe('visited');
    expect(ctx.memory.hints['buoy-keunpulan']).toBe('open');
    expect(revealed(ctx).get('buoy-keunpulan')).toEqual([1]);
  });
});

it('omits requests whose underlying activity is unavailable and indexes only accepted tasks',()=>{
  const memory=emptyVillage();
  memory.asks.yeonok={state:'changed',revision:1};
  const context={memory,tides:true,asks:true,chain:true,doyun:false,yeonok:false};
  expect(boardNotes('daeijak',context)).toEqual([1,2,4,11]);
  expect(boardNotes('seungbong',context)).not.toContain(10);
  const tasks=[{id:'village-task-haneul',title:'하늘',detail:'물음 카드'}];
  const index=(asks:boolean)=>buildSearchIndex(loadRegistry(),loadChart(),loadIslands(),null,[],null,[],[],undefined,context,{asks},[],tasks);
  expect(index(false).some(x=>x.id===tasks[0].id)).toBe(false);
  expect(index(true).filter(x=>x.id===tasks[0].id)).toMatchObject([{kind:'journal',title:'하늘'}]);
  expect(index(true).some(x=>x.id.startsWith('village-task-yeonok'))).toBe(false);
});
