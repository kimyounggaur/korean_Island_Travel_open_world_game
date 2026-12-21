import {describe,it,expect} from 'vitest';
import { activeDeokjeokPierIds, REVIEWED_DEOKJEOK_PIERS, REVIEWED_DEOKJEOK_BRIDGE, reviewedPierPlaces, IslandBicycle, type PierReview } from './deokjeok-access';
import { buildPierSites, pierPoint } from './pier-plan';

const terrain=(_x:number,z:number)=>z<0?.5:z<3?2+3.1*z/3:5.1;
const p={id:'reviewed-simulation-only',name:'합성 시험',x:0,z:0,len:30,dirDeg:0};
const site=buildPierSites([p],terrain,terrain,{limit:94})[0];
const end=site.ramp!.inlandPath.at(-1)!;
const review:PierReview={region:'deokjeok',island:'deokjeok',terrainRev:'test',pier:p,sourceRefs:['fixture'],grade:1,
 reviewed:true,geometryVerified:true,approachVerified:true,returnVerified:true,routeVerified:true,supportVerified:true,returnPoint:pierPoint(site,end.s,end.t)};
describe('정식 선착장과 접근 검수',()=>{
 it('이번 공개 지형에는 검수된 부두와 교량이 없으므로 빈 집합이다',()=>{
  expect(REVIEWED_DEOKJEOK_BRIDGE).toBeNull();
  expect([...activeDeokjeokPierIds(REVIEWED_DEOKJEOK_PIERS,'test',[site])]).toEqual([]);
 });
 it('현재 지형·실제 검수·같은 승선 경로·유효 선석이 갖추어진 뒤에만 등록한다',()=>{
  expect(reviewedPierPlaces([review],'wrong')).toEqual([]);
  expect(reviewedPierPlaces([{...review,returnVerified:false}],'test')).toEqual([]);
  expect(reviewedPierPlaces([{...review,pier:{...p,id:'deokjeok-pier'}}],'test')).toEqual([]);
  expect(reviewedPierPlaces([review,{...review}],'test')).toEqual([]);
  expect(reviewedPierPlaces([review],'test')).toEqual([p]);
  expect([...activeDeokjeokPierIds([review],'test',[site])]).toEqual([p.id]);
  expect([...activeDeokjeokPierIds([review],'test',[{...site,ramp:null}])]).toEqual([]);
  expect([...activeDeokjeokPierIds([{...review,returnPoint:{x:100,z:100}}],'test',[site])]).toEqual([]);
  expect([...activeDeokjeokPierIds([review],'test',[{...site,len:31}])]).toEqual([]);
 });
});
describe('검증 전 자전거 제외, 닫힌 구간 앞 감속과 재승선 안전 위치',()=>{
 const route={reviewed:true,canMount:(x:number,z:number)=>Math.abs(x)<=2&&z>=0&&z<=12,
  canRide:(a:{x:number;z:number},b:{x:number;z:number})=>Math.abs(a.x)<=2&&Math.abs(b.x)<=2&&b.z>=0&&b.z<=12};
 it('미검수 노선에는 올라탈 수 없다',()=>{
  expect(new IslandBicycle({...route,reviewed:false}).mount({x:0,z:0},0)).toBe(false);
 });
 it('가속 제한과 폐쇄 경계, 마지막 도보 저장점을 지킨다',()=>{
  const b=new IslandBicycle(route);
  expect(b.mount({x:0,z:0},0)).toBe(true);
  for(let i=0;i<90;i++)b.tick(.05,1,0);
  expect(b.sample!.z).toBeLessThanOrEqual(12);expect(b.sample!.speed).toBeLessThanOrEqual(5);
  expect(b.safeSavePoint()).toEqual({x:0,z:0});
  for(let i=0;i<40;i++)b.tick(.05,0,0);
  expect(b.dismount()).toEqual(b.safeSavePoint());
  expect(b.sample!.mounted).toBe(false);
 });
});
