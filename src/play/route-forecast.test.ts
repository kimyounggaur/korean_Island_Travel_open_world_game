import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { StampBook } from '../journal/stamps';
import { surfaceHeight } from '../render/coastal-grid';
import { PROTOTYPE_MODEL, level } from '../tide';
import { compareTrips, forecastCopy } from '../ui/route-forecast';
import { ROUTE_T as T } from '../ui/texts';
import { makeHarbor } from '../world/harbor';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { buildPierSites, type XZ } from '../world/pier-plan';
import { isNoLanding, toGamePlaces, type Places } from '../world/places';
import { berthReady, fiveMinuteReady, sweptBoat } from './berthing';
import { GameClock } from './clock';
import { routeForecast, type RouteRequest } from './route-forecast';
import { PlaySession } from './session';

const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as HeightfieldMeta;
const raw = readFileSync('public/terrain/ijak.u16');
const hf = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), meta.hmin, meta.hmax));
const gp = toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json', 'utf8')) as Places, meta.scale);
const hAt = (x: number, z: number) => hf.heightAt(x, z);
const harbor = makeHarbor(gp, hAt);
const surface = (x: number, z: number) => Math.max(surfaceHeight(hAt, hf.size, hf.size / (hf.n - 1), x, z), harbor.raisedAt(x, z));
const high = PROTOTYPE_MODEL.z0 + PROTOTYPE_MODEL.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0);
const blocked = (x: number, z: number) => isNoLanding(gp.noLanding, x, z) || harbor.keepOut(x, z);
const sites = buildPierSites(gp.piers, surface, harbor.heightAt, {
  limit: meta.size * .47, highWater: high, blockedGround: blocked, harborPathBlocked: harbor.boatPathBlocked,
});
const origin = sites.find(p => p.id === 'ijak-pier')!;
const destination = sites.find(p => p.id === 'soijak-pier')!;
const other = sites.find(p => p.id === 'seungbong-pier')!;
const from = origin.berths[0];

function setup(hour = 17.5, comp = 60) {
  const model = PROTOTYPE_MODEL;
  const clock = new GameClock(hour - 5.87, comp, 5.87);
  const play = new PlaySession({ model, clock, heightAt:harbor.heightAt, size:hf.size, bar:null,
    pathBlocked:harbor.boatPathBlocked, formEnabled:true, pier:{sites,terrainSurface:surface},
    stamps:new StampBook(), events:{toast(){},tone(){},warn(){},missed(){}} });
  play.reset({...from.boat});
  const request: RouteRequest = {model,t:clock.t,comp,from,origin,destination,
    clearExit:(berth,w) => play.clearDeparture(berth,w)};
  return { play,clock,model,sites,request };
}

describe('직접 항해와 물때 안내', () => {
  it('V01 · 7시 출항에는 소이작 하선을 약속하지 않는다', () => {
    const trip = routeForecast(setup(7).request)!;
    expect(trip.depart).toBe(true);
    expect(trip.normal.land).toBe(false);
    expect(trip.normal.short.reboard).toBe(false);
  });

  it('V02 · 17시 30분 출항 시 현지 하선과 재승선, 귀항 뒤 하선을 따로 판정한다', () => {
    const { request } = setup();
    const {normal,slower,depart} = routeForecast(request)!;
    expect(depart).toBe(true);
    expect(normal.arrival + 5.87).toBeCloseTo(18 + 35/60);
    expect(slower.arrival + 5.87).toBeCloseTo(18 + 55/60);
    expect(normal.short.reboardAt + 5.87).toBeCloseTo(18 + 50/60);
    expect(normal.short.homeAt + 5.87).toBeCloseTo(19 + 55/60);
    expect(slower.long.homeAt + 5.87).toBeCloseTo(21 + 20/60);
    expect(normal.land).toBe(true);
    expect(normal.short).toMatchObject({reboard:true,home:true});
    expect(normal.long).toMatchObject({reboard:true,home:false});
    expect(slower.short).toMatchObject({reboard:true,home:false});
    expect(slower.long).toMatchObject({reboard:false,home:false});
    const reboard29 = normal.arrival + 29 / 60;
    expect(destination.berths.some(b => berthReady(b,level(request.model,reboard29)))).toBe(true);
    expect(origin.berths.some(b => fiveMinuteReady(b,request.model,reboard29 + 65 / 60))).toBe(false);
  });

  it('배속에 따라 편도, 체류, 귀항이 함께 바뀌며 120배에서 하선 여유가 사라진다', () => {
    const slow = routeForecast(setup(17.5,30).request)!;
    const fast = routeForecast(setup(17.5,120).request)!;
    expect(slow.slower.long.home).toBe(true);
    expect(fast.normal.arrival + 5.87).toBeCloseTo(19 + 40/60);
    expect(fast.normal.land).toBe(false);
    expect(fast.normal.short.home).toBe(false);
    expect(fast.normal.long.homeAt - fast.normal.arrival).toBeCloseTo((60 + 65) / 30);
  });

  it('귀로를 맞바꿔도 출항 선석과 퇴로를 따로 확인한다', () => {
    const {request} = setup();
    const reverse = {...request,origin:destination,destination:origin,from:destination.berths[0]};
    expect(routeForecast(reverse)!.normal.land).toBe(true);
    expect(routeForecast({...reverse,from})).toBeNull();
    expect(routeForecast({...request,clearExit:b => b.pierId !== origin.id})!.depart).toBe(false);
    expect(routeForecast({...request,clearExit:b => b.pierId !== destination.id})!.normal.land).toBe(false);
    expect(routeForecast({...request,destination:other})).toBeNull();
    expect(routeForecast({...request,comp:0})).toBeNull();
  });

  it('한 선석이 다시 열려도 체류 중간에 닫혔다면 재승선 가능으로 표시하지 않는다', () => {
    const model = {z0:2.8,terms:[{name:'test',speed:360,amp:1,phase:30}]};
    const {request} = setup();
    const {normal} = routeForecast({...request,t:0,model,clearExit:()=>true})!;
    const water = level(model, normal.long.reboardAt);
    expect(destination.berths.some(b => berthReady(b,water))).toBe(true);
    expect(normal.land).toBe(true);
    expect(normal.short.reboard).toBe(true);
    expect(normal.long.reboard).toBe(false);
  });

  it('시간을 건너뛰거나 배를 바꾸지 않고 선석을 기준으로만 상세 예시를 준다', () => {
    const deps = setup();
    const { play,clock } = deps;
    const afloat = forecastCopy(deps,destination);
    expect(afloat[1].text).toBe(T.afloat);
    expect(afloat[2].text).toContain(T.unknown);
    expect(play.displayAct()).toBe('land');
    expect(play.doAct()).toBe('land');
    play.update(.2,{x:0,y:0},0);
    const berth = play.mooring?.berth;
    const before = clock.t;
    const copy = forecastCopy(deps,destination).map(x=>x.text).join('\n');
    expect(copy).toContain(T.ready);
    expect(copy).toContain(T.returnCaution);
    expect(copy).toContain(T.normalOnly);
    expect(copy).toContain('18:35');
    expect(copy).toContain(T.reboard('18:50','19:55',false));
    expect(copy).toContain(T.reboard('19:10',null,true));
    expect(copy).not.toContain('21:20');
    expect(copy).not.toContain('65초');
    expect(forecastCopy(deps,other).at(-1)!.text).toContain(T.unknown);
    expect(play.mooring?.berth).toBe(berth);
    expect(clock.t).toBe(before);
    expect(clock.skipping).toBe(false);
    clock.clockOffset += 6;
    expect(forecastCopy(deps,destination)[2].text).toContain(T.day(1,'00:35'));
    clock.skipTo(clock.t+1);
    expect(forecastCopy(deps,destination).at(-1)!.text).toBe(T.retry);
  });

  it('두 운항 예시가 맞는지에 따라 안내를 구분한다', () => {
    expect(compareTrips(true,true)).toBe(T.good);
    expect(compareTrips(true,false)).toBe(T.normalOnly);
    expect(compareTrips(false,true)).toBe(T.slowerOnly);
    expect(compareTrips(false,false)).toBe(T.retry);
  });

  it('안내 문구대로 돌아가는 네 물길이 양방향으로 열려 있고 소이작 직선은 막힌다', () => {
    const open = (a: XZ,b: XZ,water: number) => {
      const h = Math.atan2(b.x-a.x,b.z-a.z);
      return !sweptBoat(sites,{...a,h},{...b,h},water,harbor.heightAt,
        {limit:meta.size*.47,harborPathBlocked:harbor.boatPathBlocked}).blocked;
    };
    const both = (path: XZ[], water: number) => {
      for (let i=1;i<path.length;i++) {
        expect(open(path[i-1],path[i],water)).toBe(true);
        expect(open(path[i],path[i-1],water)).toBe(true);
      }
    };
    const start = from.exit.at(-1)!;
    const finish = destination.berths[0].exit.at(-1)!;
    const buoy = gp.viewpoints!.find(v=>v.id === 'buoy-keunpulan')!;
    expect(open(start,finish,high)).toBe(false);
    both([start,{x:-388.5,z:-346},{x:-594,z:-346},finish],3.5);
    both([start,{x:-385,z:-412},{x:-320,z:-470},{x:408,z:-470},other.berths[0].exit.at(-1)!],3.5);
    both([start,{x:-385,z:-342},{x:-558,z:-342},{x:-588,z:-200},{x:-620,z:-105},{x:-520,z:-5},buoy],3.5);
    both([buoy,{x:-372,z:151}],-4);
  });
});

// §12.2 input fixture. Steering, tide, collision, ladders and both transfers use the live session.
function crossAndReturn(hour: number, comp: number, stay: number) {
  const {play, clock} = setup(hour,comp);
  const to = destination.berths[1];
  const path: (XZ & { h?:number })[] = [from.boat,from.exit.at(-1)!,
    {x:-388.5,z:-346},{x:-594,z:-346},to.exit.at(-1)!,to.boat];
  const boat = play.boat;
  const clamp = (v:number) => Math.min(1,Math.max(-1,v));
  const turn = (h:number) => Math.atan2(Math.sin(h-boat.h),Math.cos(h-boat.h));
  const tick = (x=0,y=0) => {
    clock.advance(.05);
    play.update(.05,{x,y},0);
  };
  const wait = (duration:number) => {
    for (let i=0;i<duration*20;i++) tick();
  };
  const act = () => {
    play.displayAct();
    const at = clock.hourOfDay(), water = play.lv;
    const reason = play.pierAssessment()?.reason ?? play.approachAssessment()?.reason;
    const result = play.doAct();
    wait(.4);
    return {at,water,result,reason};
  };
  const control = (h:number,v:number) => {
    const target = (v-boat.v)*3+boat.v*.55;
    tick(clamp(-turn(h)*7)*(boat.v<-.2?-1:1),clamp(target/(target>0?4.6:3.4)));
  };
  const sail = (outbound: boolean) => {
    for (let i=1;i<path.length;i++) {
      const goal = path[i], last = i === path.length-1;
      for (let n=0;n<=1100;n++) {
        if (n===1100) throw Error('Blocked on leg '+i);
        const x = goal.x-boat.x, z = goal.z-boat.z, d = Math.hypot(x,z);
        // At morning low water the hull cannot reach the berth. Try the normal action when
        // both the approach and the near-berth check say the destination is too shallow.
        if (outbound && last && play.approachAssessment()?.reason==='shallow' && play.pierAssessment()?.reason==='shallow') break;
        if (last && d<.3 && Math.abs(boat.v)<.44) {
          for (let j=0;j<22;j++) control(goal.h!,0);
          break;
        }
        if (!last && d < (i===path.length-2 ? .12 : 1.7)) break;
        const h = last && d<=5.5 ? goal.h! : Math.atan2(x,z)+(last ? Math.PI : 0);
        const v = Math.min(last?1.35:8.1,d*1.4,Math.sqrt(d*4.6))*(last?-1:1);
        control(h,v*Math.max(0,1-Math.abs(turn(h))*.98));
      }
    }
    return act();
  };
  expect(act().result).toBe('land');
  expect(act().result).toBe('board');
  const land = sail(true);
  if (land.result!=='land') return {land,moored:!!play.mooring};
  wait(stay);
  const board = act();
  if (board.result!=='board') return {land,board,moored:!!play.mooring};
  path.reverse();
  const home = sail(false);
  return {land,board,home,moored:!!play.mooring};
}

describe('첫날 0.05초 간격 실제 입력 재현', () => {
  it.each([[7,60],[17.5,120]])('V01 · %s시 %s배 출발, 소이작 접근만으로 하선하지 않는다',(hour,comp)=>{
    const trip = crossAndReturn(hour,comp,14);
    expect(trip.land.result).toBeNull();
    expect(['shallow','wait']).toContain(trip.land.reason);
    expect(trip.moored).toBe(false);
    expect(trip.home).toBeUndefined();
  });
  it.each([[14,2.53,19+55/60],[29,2.11,20+10/60]])('V02 · 17시 30분 출항, %s초 체류 후 귀항 수위를 대조한다',(stay,water,at)=>{
    const trip = crossAndReturn(17.5,60,stay);
    expect(trip.land.result).toBe('land');
    expect(trip.board?.result).toBe('board');
    expect(trip.home?.at).toBeCloseTo(at,1);
    expect(trip.home?.water).toBeCloseTo(water,1);
    expect(trip.home?.result).toBe(stay===14?'land':null);
    expect(trip.moored).toBe(stay===14);
  });
});
