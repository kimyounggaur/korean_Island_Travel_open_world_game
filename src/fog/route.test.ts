import { describe, expect, it } from 'vitest';
import actualPlaces from '../../public/terrain/ijak.places.json';
import { pierEnds, toGamePlaces, type Places } from '../world/places';
import { FOG_ROUTE, FOG_ROUTE_T, makeFogRoutePlan, readFogRoute, type FogRoutePlan, type FogRouteRun } from './route';

const gp = toGamePlaces(actualPlaces as Places, .25);
const lamps = gp.breakwaters!.filter(p => p.light).map(p => ({
  of: p.id, x: p.pts.at(-1)![0], z: p.pts.at(-1)![1],
}));
const gamePlan = makeFogRoutePlan('ijak', gp, gp.viewpoints, lamps)!;
const sample = (x: number, z: number, aboard = true, h = Math.PI) => ({ x, z, aboard, h });
// 물리 시험과 별도의 표시 시험. 아래는 쉽게 읽기 위한 가상 점들이다.
const plan: FogRoutePlan = { port: { x: 0, z: 0 }, buoy: { x: 0, z: 280 }, lamp: { x: 20, z: 5 } };
const outbound: FogRouteRun = {fogSegment:'outbound'};
const returning: FogRouteRun = {fogSegment:'return'};
const inactive: FogRouteRun = {fogSegment:null};
const hidden = {visibility:null,compass:false,next:null,signals:[]};
describe('안개 뱃길 장소 자료', () => {
  it('대이작도 판의 기존 게임 위치를 재사용한다', () => {
    const pier = gp.piers.find(p => p.id === 'ijak-pier')!;
    const ends = pierEnds(pier);
    const buoy = gp.viewpoints.find(p => p.id === 'buoy-keunpulan')!;
    const lamp = lamps.find(p => p.of === 'daeijak-bw')!;
    expect(gamePlan.port).toEqual({ x: ends.x1, z: ends.z1 });
    expect(gamePlan.buoy).toEqual({ x: buoy.x, z: buoy.z });
    expect(gamePlan.lamp).toEqual({ x: lamp.x, z: lamp.z });
    expect(FOG_ROUTE_T.signalNotice).toContain('실제 부표·등대의 신호가 아니에요');
  });
  it('다른 권역, 누락·중복·잘못된 대상에선 체험을 열지 않는다', () => {
    for (const candidate of [
      makeFogRoutePlan('deokjeok', gp, gp.viewpoints, lamps),
      makeFogRoutePlan('ijak', null, gp.viewpoints, lamps),
      makeFogRoutePlan('ijak', gp, [], lamps),
      makeFogRoutePlan('ijak', gp, gp.viewpoints, []),
      makeFogRoutePlan('ijak', gp, gp.viewpoints, [...lamps, ...lamps]),
      makeFogRoutePlan('ijak', gp, gp.viewpoints.map(p => ({...p, z:NaN})), lamps),
    ]) {
      expect(candidate).toBeNull();
      expect(readFogRoute(candidate, outbound, sample(100,100))).toEqual(hidden);
    }
  });
});

describe('M-3 규칙을 빌려 쓰는 안개 뱃길 표시', () => {
  it('M-3가 안개 구간을 열지 않으면 아무것도 바꾸지 않는다', () => {
    expect(readFogRoute(plan,inactive,sample(0,280))).toEqual(hidden);
  });
  it('출항은 부표, 돌아오는 구간은 포구를 읽는다', () => {
    const p = sample(0,90);
    expect(readFogRoute(plan,outbound,p)).toMatchObject({compass:true,next:FOG_ROUTE_T.buoy});
    expect(readFogRoute(plan,returning,p)).toMatchObject({compass:true,next:FOG_ROUTE_T.departure});
    expect(readFogRoute(plan,returning,sample(0,280))).toMatchObject({visibility:120,compass:true,next:FOG_ROUTE_T.departure});
  });
  it('완주·취소·건너뛰기 등 M-3의 구간 종료 후 즉시 표시 반환', () => {
    expect(readFogRoute(plan,returning,sample(0,90)).compass).toBe(true);
    expect(readFogRoute(plan,inactive,sample(0,90))).toEqual(hidden);
  });
  it('걷거나 포구 가까이에서는 짙은 안개를 얹지 않는다', () => {
    expect(readFogRoute(plan,outbound,sample(0,280,false))).toEqual(hidden);
    expect(readFogRoute(plan,returning,sample(0,0))).toMatchObject({visibility:null,compass:false,signals:[]});
    expect(readFogRoute(plan,outbound,sample(NaN,0))).toEqual(hidden);
  });
  it('신호 거리 안에서만 짙은 안개와 표시. 멀어지면 자유 항해의 화면 복구', () => {
    const far = readFogRoute(plan,outbound,sample(1000,1000));
    expect(far).toEqual({visibility:null,compass:false,next:FOG_ROUTE_T.buoy,signals:[]});
    for (const position of [sample(100,120),sample(0,260),sample(0,580)]) {
      const reading = readFogRoute(plan,outbound,position);
      expect(reading.visibility).toBeGreaterThanOrEqual(FOG_ROUTE.denseFar);
      expect(reading.visibility).toBeLessThanOrEqual(FOG_ROUTE.mistFar);
      expect(reading.compass).toBe(true);
      expect(reading.signals.length).toBeGreaterThanOrEqual(1);
    }
    const close = readFogRoute(plan,outbound,sample(0,260));
    const distant = readFogRoute(plan,outbound,sample(0,580));
    expect(close.visibility).toBeLessThan(distant.visibility!);
    expect(close.signals.find(s=>s.id==='buoy')!.strength).toBeGreaterThan(distant.signals.find(s=>s.id==='buoy')!.strength);
    expect(readFogRoute(plan,outbound,sample(0,680)).signals.map(s=>s.id)).toEqual(['buoy']);
    expect(readFogRoute(plan,outbound,sample(0,680.01)).signals).toEqual([]);
  });
  it('화면 방향은 배의 뱃머리 기준이며 신호 자체가 없어지면 표시도 없음', () => {
    expect(readFogRoute(plan,returning,sample(0,90,true,0)).signals.find(s=>s.id==='buoy')!.relative).toBeCloseTo(0);
    expect(readFogRoute(plan,returning,sample(0,90,true,Math.PI)).signals.find(s=>s.id==='buoy')!.relative).toBeCloseTo(Math.PI);
    expect(readFogRoute(plan,returning,sample(-20,280,true,Math.PI)).signals.find(s=>s.id==='buoy')!.relative).toBeCloseTo(Math.PI/2);
    expect(readFogRoute(plan,returning,sample(20,280,true,Math.PI)).signals.find(s=>s.id==='buoy')!.relative).toBeCloseTo(-Math.PI/2);
    expect(readFogRoute(plan,returning,sample(0,90,false)).signals).toEqual([]);
  });
  it('매 프레임 읽더라도 M-3 객체와 위치는 바뀌지 않음', () => {
    const r=Object.freeze({fogSegment:'outbound' as const});
    const p=Object.freeze(sample(0,200));
    expect(readFogRoute(plan,r,p)).toEqual(readFogRoute(plan,r,p));
    expect(r.fogSegment).toBe('outbound');
  });
});
