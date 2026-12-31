import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sailingFeatures } from '../play/sailing-features';
import { GameClock } from '../play/clock';
import { level, PROTOTYPE_MODEL } from '../tide';
import { surfaceHeight } from '../render/coastal-grid';
import { makeHarbor } from '../world/harbor';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { buildPierSites } from '../world/pier-plan';
import { isNoLanding, toGamePlaces, type Places } from '../world/places';
import { buildIjakLayout } from '../ijak/layout';
import { buildSoijakLayout } from '../soijak/layout';
import { IJAK, pickTidePlaces } from '../data/regions';
import { isSpatialStop, resolveCourses, type Stop, type StopId } from './courses';
import { seawayFlags } from './flags';
import { atSandbar, atStop, type ReachFrame } from './reach';
import { SeawayRun } from './run';
import { barToday, compassToday, departureWindow } from './today';
import { parseDone, SEAWAY_DONE_KEY, SeawayRecords } from './records';

const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as HeightfieldMeta;
const raw = readFileSync('public/terrain/ijak.u16');
const terrain = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), meta.hmin, meta.hmax));
const gp = toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8')) as Places, meta.scale);
const hAt = (x: number, z: number) => terrain.heightAt(x, z);
const harbor = makeHarbor(gp, hAt);
const surface = (x: number, z: number) => Math.max(surfaceHeight(hAt, terrain.size, terrain.size / (terrain.n - 1), x, z), harbor.raisedAt(x, z));
const high = PROTOTYPE_MODEL.z0 + PROTOTYPE_MODEL.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0);
const blocked = (x:number,z:number) => isNoLanding(gp.noLanding,x,z) || harbor.keepOut(x,z);
const piers = buildPierSites(gp.piers, surface, harbor.heightAt, {
  limit: meta.size * .47, highWater: high, blockedGround: blocked, harborPathBlocked: harbor.boatPathBlocked,
});
const origin = piers.find(p => p.id === 'ijak-pier')!;
const destination = piers.find(p => p.id === 'soijak-pier')!;
const {bar} = pickTidePlaces(meta.sandbars, IJAK);
const buoy = gp.viewpoints?.find(sp => sp.id === 'buoy-keunpulan');
const plaza = buildIjakLayout(origin,surface,high,blocked,harbor.walkGate,harbor.heightAt)!.zones.plaza;
const soijak = buildSoijakLayout(destination,surface,high,blocked,harbor.walkGate,harbor.heightAt)!;
// The legacy observation position is only a stand-in for the future verified
// lookout test; the actual runtime check below must omit missing geometry.
const lookout = gp.viewpoints?.find(v=>v.id==='soijak-lookout')!;
const places = {piers,bar,buoy,plaza,lookout,seamarkAvailable:true};
const [barCourse, compassCourse, inkCourse] = resolveCourses(places);
const spatial = (stop: Stop) => {
  if (!isSpatialStop(stop)) throw Error('Expected a spatial stop');
  return stop;
};
const barStop = spatial(barCourse.stops[0]), buoyStop = spatial(barCourse.stops[1]), pierStop = spatial(barCourse.stops[2]), plazaStop = spatial(barCourse.stops[3]), crossStop=spatial(compassCourse.stops[2]);
const frame = (over: Partial<ReachFrame> = {}): ReachFrame => ({
  mode:'walk', x:plaza.x,z:plaza.z,ground:10,water:1,mooredPierId:null,blocked:false,grounded:true,...over,
});

describe('seaway feature grants',()=>{
  it('only exact 1, one preview, and cumulative grants in Ijak',()=>{
    const off={pick:false,guide:false,close:false,ink:false}, pick={...off,pick:true}, guide={...pick,guide:true}, close={...guide,close:true};
    expect(seawayFlags({},'','ijak')).toEqual(off);
    expect(seawayFlags({VITE_SEAWAY_PICK:1,VITE_SEAWAY_GUIDE:true},'','ijak')).toEqual(off);
    expect(seawayFlags({VITE_SEAWAY_GUIDE:'1',VITE_SEAWAY_CLOSE:'1'},'','ijak')).toEqual(off);
    expect(seawayFlags({VITE_SEAWAY_PICK:'1',VITE_SEAWAY_CLOSE:'1'},'','ijak')).toEqual(pick);
    expect(seawayFlags({},'?preview=seaway-pick','ijak')).toEqual(pick);
    expect(seawayFlags({},'?preview=seaway','ijak')).toEqual(guide);
    expect(seawayFlags({},'?preview=seaway-all','ijak')).toEqual(close);
    expect(seawayFlags({},'?preview=seaway&preview=seaway-all','ijak')).toEqual(off);
    expect(seawayFlags({},'?preview=seaway-all','deokjeok')).toEqual(off);
    expect(seawayFlags({VITE_SEAWAY_PICK:'1',VITE_SEAWAY_GUIDE:'1',VITE_SEAWAY_CLOSE:'1'},'','ijak')).toEqual(close);
  });
  it('guide previews also grant seamark; pick does not grant seamark',()=>{
    expect(sailingFeatures({},'?preview=seaway-pick','ijak').seamarkAvailable).toBe(false);
    expect(sailingFeatures({},'?preview=seaway','ijak').seamarkAvailable).toBe(true);
    expect(sailingFeatures({},'?preview=seaway-all','ijak').seamarkAvailable).toBe(true);
    expect(sailingFeatures({},'?preview=seaway-all','deokjeok').seamarkAvailable).toBe(false);
    expect(sailingFeatures({},'?preview=seaway-ink','ijak').seamarkAvailable).toBe(true);
    expect(sailingFeatures({VITE_SEAWAY_INK:'1'},'','ijak').seamarkAvailable).toBe(true);
    expect(sailingFeatures({VITE_SAILING_PREVIEW:'0'},'?preview=seaway-ink','ijak').seamarkAvailable).toBe(false);
    expect(sailingFeatures({},'?preview=seaway-ink','deokjeok').seamarkAvailable).toBe(false);
    expect(seawayFlags({PROD:true},'?preview=seaway-all','ijak')).toEqual({pick:false,guide:false,close:false,ink:false});
    expect(seawayFlags({PROD:true,VITE_ALLOW_PREVIEW:'1'},'?preview=seaway-pick','ijak')).toEqual({pick:true,guide:false,close:false,ink:false});
    expect(sailingFeatures({PROD:true},'?preview=seaway-all','ijak').seamarkAvailable).toBe(false);
    expect(sailingFeatures({PROD:true,VITE_ALLOW_PREVIEW:'1'},'?preview=seaway-all','ijak').seamarkAvailable).toBe(true);
  });
});

describe('seaway courses',()=>{
  it('resolves the two completed route plans and the card-only entry from real places',()=>{
    expect([barCourse.id,compassCourse.id,inkCourse.id]).toEqual(['bar','compass','ink']);
    expect(barCourse.stops.map(s=>s.id)).toEqual(['bar','buoy','ijak-pier','plaza']);
    expect(compassCourse.stops.map(s=>s.id)).toEqual(['ijak-pier','plaza','soijak-pier','lookout']);
    expect(compassCourse.rule).toBe('compass');
    expect(barCourse.stops.filter(s=>s.photo).map(s=>s.id)).toEqual(['bar','buoy','plaza']);
    expect(compassCourse.stops.filter(s=>s.photo).map(s=>s.id)).toEqual(['plaza','soijak-pier','lookout']);
    expect(inkCourse.stops).toEqual([]);
    for(const c of [barCourse,compassCourse]) expect(new Set(c.stops.map(s=>s.id)).size).toBe(c.stops.length);
    expect(barStop.map.id).toBe(bar?.id);
    expect(pierStop.map.id).toBe(origin.id);
    expect(buoyStop.map.id).toBe(buoy?.id);
  });
  it('drops unavailable stops and routes with fewer than two, keeps ink isolated',()=>{
    expect(resolveCourses({...places,seamarkAvailable:false}).map(c=>c.id)).toEqual(['bar','ink']);
    expect(soijak.zones.lookout).toBeUndefined();
    expect(resolveCourses({...places,lookout:soijak.zones.lookout})[1].stops.map(s=>s.id)).toEqual(['ijak-pier','plaza','soijak-pier']);
    expect(resolveCourses({piers:[],bar:null,plaza,lookout,seamarkAvailable:true}).map(c=>c.id)).toEqual(['ink']);
    expect(resolveCourses({piers:[],seamarkAvailable:false,inkAvailable:false})).toEqual([]);
  });
  it('offers the fourth fog course only with verified buoy, berth, compass and grant',()=>{
    const fogPlaces = {...places, fogAvailable:true};
    expect(resolveCourses(fogPlaces).map(c=>c.id)).toEqual(['bar','compass','ink','fog']);
    const fog=resolveCourses(fogPlaces).find(c=>c.id==='fog')!;
    expect(fog.rule).toBe('fog');
    expect(fog.region).toBe('ijak');
    expect(fog.stops.map(stop=>stop.id)).toEqual(['buoy','ijak-pier']);
    expect(fog.stops.every(stop=>!stop.photo)).toBe(true);
    for (const unavailable of [
      {fogAvailable:false}, {seamarkAvailable:false}, {buoy:null},
      {piers:[destination]}, {piers:[{...origin,berths:[]}]}, {regionId:'deokjeok'},{regionId:'practice'},
    ]) expect(resolveCourses({...fogPlaces,...unavailable}).some(c=>c.id==='fog')).toBe(false);
    expect(resolveCourses({...fogPlaces,regionId:'deokjeok',inkActive:true}).map(c=>c.id)).toEqual(['ink']);
  });
});

describe('seaway reach and run',()=>{
  it('matches actual support height, boat distance, berth identity and walking radii',()=>{
    const atBar = frame({x:barStop.x,z:barStop.z,ground:barStop.crest!,water:barStop.crest!-.1});
    expect(atSandbar(barStop,atBar)).toBe(true);
    expect(atStop(barStop,{...atBar,x:barStop.x+350})).toBe(true);
    expect(atStop(barStop,{...atBar,x:barStop.x+350.1})).toBe(false);
    expect(atStop(barStop,{...atBar,ground:barStop.crest!+.11})).toBe(false);
    expect(atStop(barStop,{...atBar,grounded:false})).toBe(false);
    expect(atStop(barStop,{...atBar,mode:'boat'})).toBe(false);
    expect(atStop(buoyStop,frame({mode:'boat',x:buoyStop.x+14,z:buoyStop.z}))).toBe(true);
    expect(atStop(buoyStop,frame({mode:'walk',x:buoyStop.x,z:buoyStop.z}))).toBe(false);
    expect(atStop(pierStop,frame({mooredPierId:origin.id}))).toBe(true);
    expect(atStop(pierStop,frame({mooredPierId:destination.id}))).toBe(false);
    expect(atStop(plazaStop,frame({x:plaza.x+4}))).toBe(true);
    expect(atStop(plazaStop,frame({x:plaza.x+4.1}))).toBe(false);
    expect(atStop(compassCourse.stops[3],frame({x:lookout.x+12,z:lookout.z}))).toBe(true);
    expect(atStop(compassCourse.stops[3],frame({x:lookout.x+12.1,z:lookout.z}))).toBe(false);
  });
  it('counts continuous .4 seconds, resets on blocked frames and departure, accepts initial contact immediately',()=>{
    const run = new SeawayRun();
    expect(run.select(barCourse)).toEqual([]);
    const atBuoy=frame({mode:'boat',x:buoyStop.x,z:buoyStop.z});
    expect(run.tick(atBuoy,.39)).toEqual([]);
    expect(run.tick({...atBuoy,blocked:true},2)).toEqual([]);
    expect(run.tick(atBuoy,.1)).toEqual([]);
    expect(run.tick({...atBuoy,x:buoyStop.x+15},.1)).toEqual([]);
    expect(run.tick(atBuoy,.3)).toEqual([]);
    expect(run.tick(atBuoy,.1)).toEqual([buoyStop]);
    expect(run.next?.id).toBe('bar');
    expect(run.tick(atBuoy,.4)).toEqual([]);
    expect(run.select(barCourse,atBuoy)).toEqual([buoyStop]);
    expect(run.reset()).toEqual([]);
    expect([...run.visited]).toEqual([]);
    expect(run.course).toBe(barCourse);
  });
  it('accepts an out-of-order completion and a real port shortcut; ending and resetting release borrowed compass',()=>{
    const run = new SeawayRun();
    expect(run.select(compassCourse,frame({mooredPierId:origin.id})).map(s=>s.id)).toEqual(['ijak-pier','plaza']);
    expect(run.borrowCompass).toBe(true);
    expect(run.tick(frame({x:lookout.x,z:lookout.z}),.4).map(s=>s.id)).toEqual(['lookout']);
    expect(run.next?.id).toBe('soijak-pier');
    expect(run.tick(frame({mooredPierId:destination.id}),0)).toEqual([crossStop]);
    expect(run.status).toBe('complete');
    expect([...run.visited]).toEqual(['ijak-pier','plaza','lookout','soijak-pier'] satisfies StopId[]);
    expect(run.borrowCompass).toBe(false);
    run.reset();
    expect(run.status).toBe('going');
    expect(run.borrowCompass).toBe(false);
    run.quit();
    expect(run.status).toBe('idle');
    expect(run.select(inkCourse)).toEqual([]);
    expect(run.status).toBe('idle');
  });
  it('requires live ordered buoy observation and actual harbor return for fog',()=>{
    const fog = resolveCourses({...places,fogAvailable:true}).find(c=>c.id==='fog')!;
    const run = new SeawayRun();
    const harbor = frame({mooredPierId:origin.id});
    const atBuoy = frame({mode:'boat',x:buoyStop.x,z:buoyStop.z});
    expect(run.select(fog,harbor)).toEqual([]);
    expect(run.fogSegment).toBe('outbound');
    expect(run.borrowCompass).toBe(true);
    expect(run.tick(harbor,2)).toEqual([]);
    expect(run.tick(atBuoy,.39)).toEqual([]);
    expect(run.tick({...atBuoy,blocked:true},1)).toEqual([]);
    expect(run.tick(atBuoy,.2)).toEqual([]);
    expect(run.tick(atBuoy,.2).map(s=>s.id)).toEqual(['buoy']);
    expect(run.fogSegment).toBe('return');
    expect(run.borrowCompass).toBe(true);
    expect(run.tick(frame({x:pierStop.x,z:pierStop.z,mooredPierId:null}),2)).toEqual([]);
    expect(run.tick({...harbor,blocked:true},1)).toEqual([]);
    expect(run.tick(harbor,0).map(s=>s.id)).toEqual(['ijak-pier']);
    expect(run.status).toBe('complete');
    expect([...run.visited]).toEqual(['buoy','ijak-pier']);
    expect(run.fogSegment).toBeNull();
    expect(run.borrowCompass).toBe(false);
  });
  it('does not complete fog on selection or restart and releases compass on quit or switch',()=>{
    const fog=resolveCourses({...places,fogAvailable:true}).find(c=>c.id==='fog')!;
    const run=new SeawayRun();
    const atBuoy=frame({mode:'boat',x:buoyStop.x,z:buoyStop.z});
    expect(run.select(fog,atBuoy)).toEqual([]);
    expect(run.tick(atBuoy,.4).map(s=>s.id)).toEqual(['buoy']);
    expect(run.fogSegment).toBe('return');
    expect(run.reset(atBuoy)).toEqual([]);
    expect(run.fogSegment).toBe('outbound');
    run.quit();
    expect(run.status).toBe('idle');
    expect(run.fogSegment).toBeNull();
    expect(run.borrowCompass).toBe(false);
    run.select(fog);
    run.select(barCourse);
    expect(run.fogSegment).toBeNull();
    expect(run.borrowCompass).toBe(false);
  });
});

describe('seaway tide recommendations',()=>{
  const clock=new GameClock(1.13,60,5.87);
  it('uses actual first-day crest and tide, recognizes low water and no exposure',()=>{
    const today=barToday(PROTOTYPE_MODEL,clock.t,bar!.crest);
    expect(today.kind).toBe('later');
    if(today.kind==='later') expect(clock.clockText(today.at)).toBe('09:57');
    expect(barToday(PROTOTYPE_MODEL,6,bar!.crest).kind).toBe('now');
    expect(barToday({z0:0,terms:[]},0,-2).kind).toBe('none');
    expect(barToday(PROTOTYPE_MODEL,clock.t,null).kind).toBe('none');
    expect(level(PROTOTYPE_MODEL,clock.t)).toBeGreaterThan(bar!.crest);
  });
  it('intersects berth windows using both speeds and the five-minute landing margin',()=>{
    const at = (h:number,m=0) => h+m/60;
    const a=departureWindow([at(16,17),at(20,3)],[at(16,37),at(19,43)],60)!;
    expect(a[0]).toBeCloseTo(at(16,17));
    expect(a[1]).toBeCloseTo(at(18,13));
    expect(departureWindow([at(7),at(7,45)],[at(7),at(7,26)],60)).toBeNull();
    expect(departureWindow([at(16,17),at(20,3)],[at(16,37),at(19,43)],30)![1]).toBeGreaterThan(a[1]);
    expect(departureWindow([at(16,17),at(20,3)],[at(16,37),at(19,43)],120)![1]).toBeLessThan(a[1]);
  });
  it('uses actual berth data for the next good crossing and its active window',()=>{
    const today=compassToday(PROTOTYPE_MODEL,clock.t,60,origin,destination);
    expect(today).toMatchObject({kind:'later'});
    if(today.kind!=='later') throw new Error('missing departure');
    expect(clock.clockText(today.at)).toBe('16:17');
    expect(clock.clockText(today.until)).toBe('18:13');
    const active=compassToday(PROTOTYPE_MODEL,17-5.87,60,origin,destination);
    expect(active.kind).toBe('now');
    if(active.kind==='now') expect(clock.clockText(active.until)).toBe('18:13');
    expect(compassToday(PROTOTYPE_MODEL,clock.t,60,null,destination).kind).toBe('none');
    expect(compassToday({z0:-20,terms:[]},clock.t,60,origin,destination).kind).toBe('none');
  });
});

describe('seaway completed-course storage',()=>{
  it('keeps only known course numbers and handles duplicate, missing and malformed values',()=>{
    expect([...parseDone('["bar","ink","compass","bar",1]')]).toEqual(['bar','ink','compass']);
    expect([...parseDone('{}')]).toEqual([]);
    expect([...parseDone('bad')]).toEqual([]);
    let raw:string|null=null;
    const store={getItem:(k:string)=>{expect(k).toBe(SEAWAY_DONE_KEY);return raw;},setItem:(k:string,v:string)=>{expect(k).toBe(SEAWAY_DONE_KEY);raw=v;}};
    const r=new SeawayRecords(store);
    expect(r.add('bar')).toBe(true);
    r.add('bar');r.add('ink');r.add('compass');
    expect(raw).toBe('["bar","compass","ink"]');
    expect([...new SeawayRecords(store).ids]).toEqual(['bar','compass','ink']);
    r.clear();
    expect(raw).toBe('[]');
    r.add('compass'); r.add('bar');
    expect(raw).toBe('["bar","compass"]');
  });
  it('keeps the current session working when access or writing fails',()=>{
    const r=new SeawayRecords(null);
    expect(r.add('bar')).toBe(false);
    expect([...r.ids]).toEqual(['bar']);
    expect(r.persistent).toBe(false);
    const blocked=new SeawayRecords({getItem(){throw Error();},setItem(){throw Error();}});
    expect(blocked.add('compass')).toBe(false);
    expect([...blocked.ids]).toEqual(['compass']);
    expect(blocked.clear()).toBe(false);
    expect(blocked.ids.size).toBe(0);
  });
  it('shares deduplicated fog records with all existing route IDs and supports explicit cross-tab clear',()=>{
    let raw:string|null='["ink","bar"]';
    const store={getItem:(k:string)=>{expect(k).toBe(SEAWAY_DONE_KEY);return raw;},setItem:(k:string,v:string)=>{expect(k).toBe(SEAWAY_DONE_KEY);raw=v;}};
    const ijak=new SeawayRecords(store), other=new SeawayRecords(store);
    expect(ijak.add('fog')).toBe(true);
    ijak.add('fog');
    expect(raw).toBe('["bar","ink","fog"]');
    expect([...other.ids]).toEqual(['bar','ink','fog']);
    other.add('compass');
    expect([...ijak.ids]).toEqual(['bar','compass','ink','fog']);
    ijak.clear();
    expect([...other.ids]).toEqual([]);
    expect([...parseDone('["fog","fog","ink",1]')]).toEqual(['fog','ink']);
  });
});
