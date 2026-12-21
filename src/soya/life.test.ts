import { describe,expect,it } from 'vitest';
import { CAMP_DEFAULT, CAMP_LAYOUT_REV, CAMP_CENTER, CampEditor, campExitPoint, restoreCamp, validateCamp, SeasonSelection, SEASON_IDS, SEASONS, StarDrawing, STAR_CARDS, STAR_IDS, starLighting, type CampItem, type CampMemory, type StarMemory } from './life';
const ground=()=>15.129;
const memory=(items:readonly CampItem[]=CAMP_DEFAULT):CampMemory=>({revision:1,layoutRev:CAMP_LAYOUT_REV,items:items.map(i=>({...i}))});
const tent={id:'tent',kind:'floor',u4:3,v4:-7,turn:0} as const;
const chair={id:'chair',kind:'floor',u4:-6,v4:7,turn:18} as const;
const table={id:'table',kind:'floor',u4:-1,v4:9,turn:0} as const;
const radio={id:'radio',kind:'socket',parent:'table',socket:'right'} as const;
const lantern={id:'lantern',kind:'socket',parent:'table',socket:'left'} as const;
describe('SY-9 camp data and geometry',()=>{
  it('all eight default props pass on a level, verified test site and exits remain reachable',()=>{
    expect(validateCamp(CAMP_DEFAULT,ground)).toEqual({ok:true});
    for(const id of ['tent','chair','mat'] as const)expect(campExitPoint(id,CAMP_DEFAULT,ground)).not.toBeNull();
  });
  it('rejects bounds, east-west route, overlap, rotation, slope and orphaned supports',()=>{
    expect(validateCamp([{...tent,u4:14}],ground)).toMatchObject({ok:false,reason:expect.stringContaining('경계')});
    expect(validateCamp([{...tent,v4:0}],ground)).toMatchObject({ok:false,reason:expect.stringContaining('통로')});
    expect(validateCamp([tent,{...chair,u4:3,v4:-7,turn:1}],ground)).toMatchObject({ok:false,reason:expect.stringContaining('간격')});
    expect(validateCamp([{...tent,turn:24}],ground)).toMatchObject({ok:false});
    expect(validateCamp([tent],(x)=>15+(x-CAMP_CENTER.x)*.2)).toMatchObject({ok:false,reason:expect.stringContaining('평평')});
    expect(validateCamp([radio],ground)).toMatchObject({ok:false,reason:expect.stringContaining('소켓')});
  });
  it('invalid edits leave draft and saved state untouched; cancel and confirm are separate',()=>{
    const editor=new CampEditor(memory([chair]),ground);
    expect(editor.move('chair',0,-7).ok).toBe(false);expect(editor.items[0]).toEqual(chair);
    expect(editor.rotate('chair',1).ok).toBe(true);expect(editor.items[0]).toMatchObject({turn:19});
    expect(editor.saved.items[0]).toEqual(chair);expect(editor.confirm()).toMatchObject({revision:2,items:[{turn:19}]});
    editor.cancel();expect(editor.items).toEqual([chair]);expect(editor.canUndo).toBe(false);
  });
  it('removing table stows attached items, undo restores them; no phantom radio state is stored',()=>{
    const editor=new CampEditor(memory([table,radio,lantern]),ground);
    expect(editor.remove('table').ok).toBe(true);expect(editor.items).toEqual([]);
    expect(editor.undo()).toBe(true);expect(editor.items).toEqual([table,radio,lantern]);
    expect(editor.undo()).toBe(false);
  });
  it('restores only still valid objects and preserves unrelated originals',()=>{
    const original=memory([tent,chair,table,radio]);const changed=(x:number,z:number)=>z<CAMP_CENTER.z-1?15+(x-CAMP_CENTER.x)*.3:15;
    const result=restoreCamp(original,changed);
    expect(result.inventory.map(i=>i.id)).toEqual(['tent']);expect(result.placed.map(i=>i.id)).toEqual(['chair','table','radio']);
    expect(original.items).toHaveLength(4);
  });
  it('keeps only ten undo snapshots and ignores invalid changes',()=>{
    const editor=new CampEditor(memory([{id:'telescope',kind:'fixed',turn:0}]),ground);
    for(let i=0;i<12;i++)expect(editor.rotate('telescope',1).ok).toBe(true);
    for(let i=0;i<10;i++)expect(editor.undo()).toBe(true);expect(editor.undo()).toBe(false);expect(editor.items).toEqual([{id:'telescope',kind:'fixed',turn:2}]);
  });
});
describe('SY-10 fictional constellation paper',()=>{
  it('all three paper cards can finish by reversed edges with no duplicate credit',()=>{
    let memories:StarMemory[]=[];
    for(const id of STAR_IDS){const drawing=new StarDrawing(id);for(const [a,b] of STAR_CARDS[id].edges){drawing.selectPoint(b);drawing.selectPoint(a);drawing.selectPoint(a);expect(drawing.selectPoint(b)).toBe('duplicate');}
      expect(drawing.complete).toBe(true);memories=drawing.finish(memories);expect(drawing.finish(memories)).toEqual(memories);}
    expect(memories).toEqual([{id:'toes',sources:['paper']},{id:'boat',sources:['paper']},{id:'pine',sources:['paper']}]);
  });
  it('wrong line does not erase, hint and undo work and switching sky to paper preserves edges',()=>{
    const d=new StarDrawing('toes','sky');d.selectPoint(1);d.selectPoint(0);d.selectPoint(0);expect(d.selectPoint(2)).toBe('wrong');expect(d.edges).toEqual([[1,0]]);
    expect(d.hint()).toEqual([1,2]);d.fallbackToPaper();expect(d.selected).toBeNull();expect(d.edges).toEqual([[1,0]]);
    expect(d.trace()).toBe('added');expect(d.undo()).toBe(true);expect(d.edges).toEqual([[1,0]]);d.trace();d.trace();
    expect(d.finish([])).toEqual([{id:'toes',sources:['paper']}]);
  });
  it('two sources remain one picture, incomplete picture cannot earn memory',()=>{
    const d=new StarDrawing('pine','sky');const original:StarMemory[]=[{id:'pine',sources:['paper']}];
    expect(d.finish(original)).toEqual(original);while(!d.complete)d.trace();
    expect(d.finish(original)).toEqual([{id:'pine',sources:['paper','sky']}]);expect(original).toEqual([{id:'pine',sources:['paper']}]);
  });
  it('night/dusk/dawn remain continuous across midnight; no artificial date needed',()=>{
    expect(starLighting(17)).toMatchObject({brightness:0,skyAllowed:false});expect(starLighting(18.5).brightness).toBe(.5);
    expect(starLighting(20)).toMatchObject({brightness:1,skyAllowed:true});expect(starLighting(24)).toEqual(starLighting(0));
    expect(starLighting(5)).toMatchObject({brightness:1,skyAllowed:false});expect(starLighting(5.5).brightness).toBe(.5);expect(starLighting(6).brightness).toBe(0);
  });
});
describe('SY-11 season state',()=>{
  it('preview all four seasons and cancel without mutation; summer is default',()=>{
    const state=new SeasonSelection();for(const season of SEASON_IDS){state.preview(season);expect(state.previewSeason).toBe(season);expect(state.current).toBe('summer');expect(SEASONS[season].note).toBeTruthy();state.cancel();}
    expect(state.previewSeason).toBe('summer');
  });
  it('blocks other changes while pending; save failure leaves previous state intact',async()=>{
    const state=new SeasonSelection();state.preview('winter');let release:(ok:boolean)=>void=()=>undefined;
    const applying=state.applyAsync(()=>new Promise<boolean>(resolve=>{release=resolve;}));
    state.preview('spring');state.cancel();expect(state.previewSeason).toBe('winter');expect(state.current).toBe('summer');expect(await state.applyAsync(()=>true)).toBe(false);
    release(false);expect(await applying).toBe(false);expect(state.current).toBe('summer');state.cancel();
    state.preview('autumn');expect(await state.applyAsync(()=>true)).toBe(true);expect(state.current).toBe('autumn');
  });
  it('disallows applying during another priority action and rolls back thrown save errors',async()=>{
    const s=new SeasonSelection('spring');s.preview('winter');expect(s.apply(false)).toBe(false);
    expect(await s.applyAsync(()=>{throw new Error('temporary');})).toBe(false);expect(s.current).toBe('spring');
  });
});
