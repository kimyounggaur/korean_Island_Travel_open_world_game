import { describe, expect, it } from 'vitest';
import { archipelagoGuideSpots } from '../archipelago/entry';
import { resolveCourses, isSpatialStop, type CoursePlaces, type Course } from './courses';
import { seawayFlags } from './flags';
import { atStop, atSandbar, ReachTracker, type ReachFrame } from './reach';
import { SeawayRun } from './run';
import { SEAWAY_DONE_KEY, SeawayRecords } from './records';

const places: CoursePlaces = { regionId: 'deokjeok', piers: [], seamarkAvailable: false };
const ink = resolveCourses({...places, inkActive:true})[0];
const [draw, pot, cabin] = ink.stops;
const frame: ReachFrame = { mode: 'boat', x: 0, z: 0, ground: 10, water: 1,
  mooredPierId: null, blocked: false, grounded: false };

const all = {pick:true, guide:true, close:true, ink:true};
const off = {pick:false, guide:false, close:false, ink:false};

describe('M-6 feature grant', () => {
  it.each(['ijak', 'deokjeok'])('opts in with one preview or the exact build grant in %s', region => {
    expect(seawayFlags({}, '?preview=seaway-ink', region)).toEqual(all);
    expect(seawayFlags({VITE_SEAWAY_INK:'1'}, '', region)).toEqual(all);
    expect(seawayFlags({VITE_SEAWAY_INK:1}, '', region)).toEqual(off);
    expect(seawayFlags({}, '?preview=seaway-ink&preview=seaway-ink', region)).toEqual(off);
  });
  it('does not leak the ink route to earlier previews or unsupported regions', () => {
    expect(seawayFlags({}, '?preview=seaway-all', 'deokjeok')).toEqual(off);
    for (const region of ['practice', null]) {
      expect(seawayFlags({VITE_SEAWAY_INK:'1'}, '?preview=seaway-ink', region)).toEqual(off);
      expect(resolveCourses({...places, regionId:region, inkActive:true})).toEqual([]);
    }
  });
});

describe('M-6 activity course', () => {
  it('uses real guide spots without assigning a completion coordinate or a photo', () => {
    expect(resolveCourses(places)).toEqual([]);
    expect(resolveCourses({...places, inkActive:false})).toEqual([]);
    const ijak = resolveCourses({...places, regionId:'ijak', inkActive:true});
    expect(ijak).toEqual([{id:'ink', region:'deokjeok', host:null, rule:'ink', stops:[]}]);
    expect(ink).toEqual({id:'ink', region:'deokjeok', host:null, rule:'ink', stops:[
      {id:'ink-record', kind:'activity', photo:false, map:{kind:'spot', id:'dj-a'}},
      {id:'pot-confirm', kind:'activity', photo:false, map:{kind:'spot', id:'dj-w'}},
      {id:'cabin-open', kind:'activity', photo:false, map:null},
    ]});
    const guide = archipelagoGuideSpots(true,true);
    for (const stop of ink.stops) {
      expect(isSpatialStop(stop)).toBe(false);
      if (stop.map) expect(guide.some(s => s.id === stop.map!.id)).toBe(true);
    }
  });

  it('never counts spatial proximity, dwell or initial contact as an activity', () => {
    const tracker = new ReachTracker();
    const run = new SeawayRun();
    expect(run.select(ink, frame)).toEqual([]);
    for (const stop of ink.stops) {
      expect(atSandbar(stop, {...frame, mode:'walk', grounded:true})).toBe(false);
      expect(atStop(stop, frame)).toBe(false);
      expect(tracker.hit(stop, frame, 100)).toBe(false);
    }
    expect(run.tick(frame, 100)).toEqual([]);
    expect(run.tick({...frame, mode:'walk', mooredPierId:'dj-w', grounded:true}, 1)).toEqual([]);
    expect(run.status).toBe('going');
    expect([...run.visited]).toEqual([]);
  });

  it('counts explicit activities once in any order and guides the first outstanding stop', () => {
    const run = new SeawayRun();
    expect(run.recordActivity('ink-record')).toEqual([]);
    expect(run.select(ink)).toEqual([]);
    expect(run.next).toBe(draw);
    expect(run.recordActivity('cabin-open')).toEqual([cabin]);
    expect(run.recordActivity('cabin-open')).toEqual([]);
    expect(run.next).toBe(draw);
    expect(run.recordActivity('ink-record')).toEqual([draw]);
    expect(run.next).toBe(pot);
    expect(run.borrowCompass).toBe(false);
    expect(run.recordActivity('pot-confirm')).toEqual([pot]);
    expect(run.status).toBe('complete');
    expect(run.next).toBeNull();
    expect([...run.visited]).toEqual(['cabin-open','ink-record','pot-confirm']);
    expect(run.recordActivity('pot-confirm')).toEqual([]);
    expect(run.reset()).toEqual([]);
    expect([...run.visited]).toEqual([]);
    expect(run.status).toBe('going');
    run.quit();
    expect(run.status).toBe('idle');
    expect(run.recordActivity('pot-confirm')).toEqual([]);
  });

  it('rejects activity events on another route and leaves the cross-sea card unplayable', () => {
    const run = new SeawayRun();
    const legacy: Course = { id:'bar', region:'ijak', host:'haneul', rule:'slow', stops: [
      {id:'bar', kind:'bar', x:0,z:0,photo:true,map:{kind:'bar',id:'pul-deung'}},
      {id:'buoy', kind:'boat', x:10,z:10,photo:true,map:{kind:'spot',id:'buoy-keunpulan'}},
    ] };
    run.select(legacy);
    expect(run.recordActivity('ink-record')).toEqual([]);
    expect(run.status).toBe('going');
    run.quit();
    expect(run.select({...ink,stops:[]})).toEqual([]);
    expect(run.status).toBe('idle');
  });
});

describe('M-6 cross-sea completed records', () => {
  const memory = () => {
    const map = new Map<string,string>();
    return { getItem:(k:string)=>map.get(k)??null, setItem:(k:string,v:string)=>{map.set(k,v);} };
  };
  it('preserves other completed routes, canonical order, and an explicit clear across tabs', () => {
    const storage = memory();
    const ijak = new SeawayRecords(storage), deokjeok = new SeawayRecords(storage);
    deokjeok.add('ink');
    ijak.add('bar');
    expect(storage.getItem(SEAWAY_DONE_KEY)).toBe('["bar","ink"]');
    expect([...deokjeok.ids]).toEqual(['bar','ink']);
    ijak.clear();
    expect([...deokjeok.ids]).toEqual([]);
    deokjeok.add('ink');
    expect([...new SeawayRecords(storage).ids]).toEqual(['ink']);
  });
  it('retains unsaved ink progress and recovers a cleared book on a later successful write', () => {
    const backing = memory();
    backing.setItem(SEAWAY_DONE_KEY,'["bar"]');
    let blocked = true;
    const records = new SeawayRecords({ getItem: backing.getItem, setItem(k,v) {
      if (blocked) throw new Error('no storage');
      backing.setItem(k,v);
    } });
    expect(records.add('ink')).toBe(false);
    expect([...records.ids]).toEqual(['bar','ink']);
    expect(records.clear()).toBe(false);
    expect([...records.ids]).toEqual([]);
    blocked = false;
    expect(records.add('ink')).toBe(true);
    expect([...records.ids]).toEqual(['ink']);
    expect(backing.getItem(SEAWAY_DONE_KEY)).toBe('["ink"]');
  });
});
