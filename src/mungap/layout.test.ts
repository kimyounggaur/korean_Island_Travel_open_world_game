import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites, PIER } from '../world/pier-plan';
import { berthReady, assessReturn } from '../play/berthing';
import { loadRegistry } from '../data/island-registry';
import {
  MUNGAP_POINTS, MUNGAP_WORKSITE, MUNGAP_PIER_GEOMETRY, MUNGAP_TEST_PIER,
  MUNGAP_REGISTRY_ID, isMungapWorkshopEnabled, allowMungapLanding,
  mungapLandingExcluded, minMungapHullDepth, MungapWorksiteGate, type MungapWorksiteInput,
} from './layout';
import { MUNGAP_ROUTES, measureMungapRoute, inspectMungapRoutes, reachableMungapRoutes } from './routes';

const meta = JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
const raw = readFileSync('public/terrain/deokjeok.u16');
const hf = new Heightfield(meta, decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength / 2),meta.hmin,meta.hmax));
const ground = (x: number,z: number) => hf.heightAt(x,z);
const surface = (x: number,z: number) => surfaceHeight(ground,hf.size,hf.size/(hf.n-1),x,z);

const initial: MungapWorksiteInput = {
  active: true, x: MUNGAP_POINTS.W.x, z: MUNGAP_POINTS.W.z, speed: 0,
  minHullDepth: 1, normalBoat: true, leverNeutral: true, directionActive: false,
  grounded: false, pushing: false, transforming: false, timeSkipping: false,
  warning: false, panelOpen: false, berthing: false,
};

describe('MG-1: 정식 하선과 분리된 작업 수역', () => {
  it('검수 전 현재 명부와 시험용 주소는 선상 작업과 하선 허가를 구분한다',()=>{
    const row = loadRegistry().islands.find(i => i.id === MUNGAP_REGISTRY_ID)!;
    expect(row).toMatchObject({reviewed:false,grade:2,region:null});
    expect(allowMungapLanding(row)).toBe(false);
    expect(allowMungapLanding()).toBe(false);
    expect(allowMungapLanding({reviewed:true,grade:1,region:'deokjeok'})).toBe(false);
    expect(mungapLandingExcluded('deokjeok')).toBe(true);
    expect(mungapLandingExcluded('ijak')).toBe(false);
    expect(isMungapWorkshopEnabled('deokjeok',false)).toBe(false);
    expect(isMungapWorkshopEnabled('deokjeok',true)).toBe(true);
    expect(isMungapWorkshopEnabled('ijak',true)).toBe(false);
  });

  it('현재 512 지형의 저조에서 북쪽 268m 접근 및 W 안쪽 선체 수심을 직접 계산한다',()=>{
    let worst = Infinity;
    for (let z = MUNGAP_WORKSITE.approach.z; z <= MUNGAP_POINTS.W.z; z += .25)
      worst = Math.min(worst,minMungapHullDepth({x:MUNGAP_POINTS.W.x,z,h:0},-4.03,ground,hf.size*.47));
    expect(worst).toBeGreaterThan(4.8);
    expect(minMungapHullDepth({...MUNGAP_POINTS.W,h:0},-4.03,ground)).toBeGreaterThan(4.8);
    // 표시 중심의 값만 안전하고 선체 옆에서 위험한 경우는 통과시키지 않는다.
    expect(minMungapHullDepth({x:0,z:0,h:0},0,(x)=>x > 1 ? -.2 : -6)).toBeCloseTo(.2);
    expect(minMungapHullDepth({x:0,z:0,h:0},0,()=>NaN)).toBe(-Infinity);
    expect(minMungapHullDepth({x:10,z:0,h:0},0,()=>-6,10)).toBe(-Infinity);
  },30000);

  it('시험 잔교 및 양면 후보가 설계 원자료와 축척에 일치한다',()=>{
    expect(MUNGAP_TEST_PIER.x * meta.scale).toBe(MUNGAP_PIER_GEOMETRY.root.x);
    expect(MUNGAP_TEST_PIER.z * meta.scale).toBe(MUNGAP_PIER_GEOMETRY.root.z);
    expect(MUNGAP_TEST_PIER.len * meta.scale).toBe(90);
    expect(MUNGAP_PIER_GEOMETRY.sides.map(s=>s.side)).toEqual([-1,1]);
    expect(MUNGAP_PIER_GEOMETRY.end.z-MUNGAP_POINTS.W.z).toBe(80);
  });

  it('실험 잔교 양쪽 정적 수위와 반대 발판 거절을 기존 접안 검사기에 대조한다',()=>{
    const raw=MUNGAP_TEST_PIER;
    // 실제 장소 파일은 등록하지 않고 독립 수치 시험에만 사용한다.
    const [site]=buildPierSites([{...raw,x:raw.x*meta.scale,z:raw.z*meta.scale,len:raw.len*meta.scale}],surface,ground,{
      limit:hf.size*.47,highWater:4.03,
    });
    expect(site.ramp?.length).toBe(14);
    for(const berth of site.berths) {
      expect(berth.enabled).toBe(true);
      expect(berthReady(berth,2.076)).toBe(false);
      expect(berthReady(berth,2.077)).toBe(true);
      expect(berthReady(berth,4.677)).toBe(true);
      expect(berthReady(berth,4.678)).toBe(false);
      const support={kind:'deck' as const,y:PIER.DECK_Y,pierId:site.id};
      const wrong=site.berths.find(b=>b.side===-berth.side)!;
      // 두 승선 반경이 겹치지만 반대 면은 거절한다.
      expect(Math.hypot(berth.foot.x-wrong.foot.x,berth.foot.z-wrong.foot.z)).toBeLessThan(PIER.BOARD_R);
      expect(assessReturn(site,berth,wrong.foot,support,3).action).toBeNull();
      expect(assessReturn(site,berth,berth.foot,support,3).action).toBe('board');
    }
    expect(allowMungapLanding()).toBe(false);
  });

  it.each([30,60,120])('정지 %sHz에서 연속 0.8초 전에는 준비되지 않는다',(hz)=>{
    const gate = new MungapWorksiteGate();
    const frames = hz * .8;
    for(let i=1;i<frames;i++) expect(gate.update(initial,1/hz).ready).toBe(false);
    expect(gate.update(initial,1/hz)).toMatchObject({ready:true,visible:true,reason:'ready'});
    expect(gate.update({...initial,directionActive:true},1/hz)).toMatchObject({ready:false,stillSeconds:0,reason:'moving'});
    expect(gate.update(initial,1/hz).ready).toBe(false);
    expect(gate.update(initial,1).stillSeconds).toBe(0);
  });

  it('35m 표시/45m 해제, 10m 시작, 수심·속력 경계와 모든 금지 상태를 구분한다',()=>{
    const gate = new MungapWorksiteGate();
    expect(gate.update({...initial,x:initial.x+36},.1).visible).toBe(false);
    expect(gate.update({...initial,x:initial.x+35},.1)).toMatchObject({visible:true,ready:false,reason:'outside'});
    expect(gate.update({...initial,x:initial.x+45},.1).visible).toBe(true);
    expect(gate.update({...initial,x:initial.x+45.01},.1).visible).toBe(false);
    for(let i=0;i<4;i++) gate.update({...initial,x:initial.x+10,speed:-.1,minHullDepth:.95},.2);
    expect(gate.update({...initial,x:initial.x+10,speed:-.1,minHullDepth:.95},0).ready).toBe(true);
    for (const key of ['grounded','pushing','transforming','timeSkipping','warning','panelOpen','berthing'] as const) {
      expect(gate.update({...initial,[key]:true},.1)).toMatchObject({ready:false,stillSeconds:0,reason:'busy'});
    }
    expect(gate.update({...initial,normalBoat:false},.1).reason).toBe('wrong-form');
    expect(gate.update({...initial,minHullDepth:.9499},.1).reason).toBe('shallow');
    expect(gate.update({...initial,speed:.1001},.1).reason).toBe('moving');
    expect(gate.update({...initial,leverNeutral:false},.1).reason).toBe('moving');
    expect(gate.update({...initial,active:false},.1)).toMatchObject({visible:false,ready:false,stillSeconds:0});
  });
});

describe('MG-3: 길의 폭 방향과 경사 검증 (개방하지 않음)',()=>{
  it('I-F 원래 21.24% 횡단 문제를 재현하므로 실제 도로 보정 전에는 열지 않는다',()=>{
    const opts={ground:surface,waterGround:ground,highWater:4.03,blocked:()=>false,walkGate:()=>'ok'};
    const reports=inspectMungapRoutes(opts);
    const original=reports.find(r=>r.route.id==='I-F')!;
    expect(original.maxCross).toBeCloseTo(.2124,2);
    expect(original.passes).toBe(false);
    expect(original.reason).toBe('cross');
    expect(reports.some(r=>!r.passes)).toBe(true);
  });
  it('접안이 검증되기 전이나 떨어진 통로는 열린 것으로 나타내지 않는다',()=>{
    const opts={ground:()=>6,waterGround:()=>6,highWater:4.03,blocked:()=>false,walkGate:()=>'ok'};
    const reports=inspectMungapRoutes(opts);
    expect([...reachableMungapRoutes(reports,false).nodes]).toEqual([]);
    expect(reachableMungapRoutes(reports,true).nodes.has('O')).toBe(true);
    const closed=reports.map(r=>r.route.from==='I'||r.route.to==='I'?{...r,passes:false}:r);
    expect([...reachableMungapRoutes(closed,true).nodes]).toEqual(['I']);
    expect(reachableMungapRoutes(closed,true).routes).toEqual([]);
  });
  it('평면 지형은 통과하지만 물리 지면이 젖거나 역방향/가로 폭이 막히면 거절한다',()=>{
    const route=MUNGAP_ROUTES[0];
    const good={ground:()=>6,waterGround:()=>6,highWater:4.03,blocked:()=>false,walkGate:()=>'ok'};
    expect(measureMungapRoute(route,good).passes).toBe(true);
    expect(measureMungapRoute(route,{...good,waterGround:()=>4}).reason).toBe('wet');
    expect(measureMungapRoute(route,{...good,walkGate:(x0,_z0,x1)=>x1>x0?'ok':'blocked'}).reason).toBe('blocked');
    expect(measureMungapRoute({...route,width:1.5},good).reason).toBe('width');
  });
});
