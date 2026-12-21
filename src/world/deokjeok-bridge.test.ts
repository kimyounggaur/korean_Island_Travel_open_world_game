import { describe,it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeU16, Heightfield, type HeightfieldMeta } from './heightfield';
import { BRIDGE_HULLS, BRIDGE_LIMITS, DEOKJEOK_CHANNEL_SECTION, reviewedBridge, bridgeTideRange, wetSectionWidth, type BridgePlan, type BridgeReviewContext, type BridgeSection } from './deokjeok-bridge';
import { walkSupport, type Support } from './pier-surface';
import { PROTOTYPE_MODEL, level } from '../tide';
import { sweptBoat } from '../play/berthing';
import { PlaySession } from '../play/session';
import { GameClock } from '../play/clock';
import { StampBook } from '../journal/stamps';
import { createDeokjeokBridgeVisual } from '../render/deokjeok-bridge-scene';
import { Box3 } from 'three';

const row=(x:number, deckY=6,underside=5.1):BridgeSection=>({
  left:{x,z:-2,y:deckY}, center:{x,z:0,y:deckY}, right:{x,z:2,y:deckY}, underside,
});
const plan:BridgePlan={
  id:'synthetic-bridge',region:'deokjeok',terrainRev:'test-1',sourceRefs:['synthetic-test-only'],
  reviewed:true,navigationReviewed:true,walkReviewed:true,endpointsReviewed:[true,true],returnReviewed:true,
  width:4,sections:[row(-15),row(0),row(15)],
  obstacles:[{center:{x:-9,z:0},heading:0,length:2,width:2},{center:{x:9,z:0},heading:0,length:2,width:2}],
};
const terrain=(x:number)=>Math.abs(x)>=15?6:-5;
const context:BridgeReviewContext={terrainRev:'test-1',ground:terrain,waterGround:terrain,highWater:4.03,limit:94};
const bridge=()=>reviewedBridge(plan,context)!;
const hull=BRIDGE_HULLS.survey;
const pose=(x=0,z=0,h=0)=>({x,z,h});

describe('덕적소야교 — 검수 전 실제 장소 개방 금지',()=>{
 it('자료 없는 상태·다른 지형·검토 누락·볼록하지 않은 상판·높이 역전은 모형 자체를 만들지 않는다',()=>{
  expect(reviewedBridge(null,context)).toBeNull();
  expect(reviewedBridge(plan,{...context,terrainRev:'wrong'})).toBeNull();
  expect(reviewedBridge({...plan,reviewed:false},context)).toBeNull();
  expect(reviewedBridge({...plan,navigationReviewed:false},context)).toBeNull();
  expect(reviewedBridge({...plan,sourceRefs:[]},context)).toBeNull();
  expect(reviewedBridge({...plan,sections:[row(-15),row(-15)]},context)).toBeNull();
  expect(reviewedBridge({...plan,sections:[row(-15,3,4),row(15,3,4)]},context)).toBeNull();
 });
 it('다리 아래 수직 간격을 0.29/0.30 m로 재현하고 전개 형상의 크기도 확인한다',()=>{
  const b=bridge(),w0=5.1-hull.top-hull.motion;
  expect(b.check(pose(),w0-.29,hull)).toBe('overhead');
  expect(b.check(pose(),w0-.30,hull)).toBe('clear');
  expect(b.check(pose(),0,BRIDGE_HULLS.allForms)).toBe('clear');
  expect(b.check(pose(0,0),.02,BRIDGE_HULLS.allForms)).toBe('overhead');
  expect(b.check(pose(-5.92),0,hull)).toBe('clear');
  expect(b.check(pose(-5.92),0,BRIDGE_HULLS.allForms)).toBe('column');
  expect(BRIDGE_LIMITS.overhead).toBe(.30);
 });
 it('거리와 회전 중간 전체 외곽을 검사하고 기존 선석 목록이 비어도 교각은 막는다',()=>{
  const b=bridge(),a=pose(-9,-9),z=pose(-9,9);
  expect(b.check(a,0,hull)).toBe('clear');expect(b.check(z,0,hull)).toBe('clear');
  expect(b.sweep(a,z,0,hull)).toBe('column');
  const r=sweptBoat([],a,z,0,()=>-8,{bridgeBlocked:(p,q,w)=>b.sweep(p,q,w,hull)!=='clear',need:.95});
  expect(r.blocked).toBe(true);expect(r.pose.z).toBeLessThan(0);
  expect(sweptBoat([],pose(0,-9),pose(0,9),0,()=>-8,{bridgeBlocked:(p,q,w)=>b.sweep(p,q,w,hull)!=='clear',need:.95}).blocked).toBe(false);
  expect(b.sweep(pose(-5,0,0),pose(-5,0,Math.PI),0,hull)).toBe('column');
 });
 it('진입 전에 예상 고조를 함께 검사하지만 현재 수심이 충분하면 밖으로 후진할 수 있다',()=>{
  const b=bridge(),from=pose(0,-7),under=pose(0,-2);
  expect(b.permits(from,under,0,hull,1)).toBe(false);
  expect(b.permits(from,under,0,hull,.2)).toBe(true);
  expect(b.permits(under,from,0,hull,1)).toBe(true);
  const rr=bridgeTideRange(PROTOTYPE_MODEL,-.1,.1)!;
  expect(rr[1]).toBeCloseTo(4.03,5);
  for(let i=0;i<=200;i++){const w=level(PROTOTYPE_MODEL,-.1+i*.001);expect(w).toBeGreaterThanOrEqual(rr[0]-1e-8);expect(w).toBeLessThanOrEqual(rr[1]+1e-8);}
 });
 it('검수된 마른 이음새로만 올라가고 상판을 양방향으로 걷고 원래 쪽으로 되돌릴 수 있다',()=>{
  const b=bridge();
  expect(b.walkOpen).toBe(true);
  const g:Support={kind:'ground',y:6};
  const a={x:-15.1,z:0},mid={x:0,z:0},c={x:15.1,z:0};
  const top=walkSupport([],terrain,g,a,mid,null,b)!;
  expect(top).toEqual({kind:'bridge',y:6,bridgeId:plan.id,entry:0});
  expect(walkSupport([],terrain,top,mid,c,null,b)).toEqual(g);
  const reverse=walkSupport([],terrain,g,c,mid,null,b)!;
  expect(reverse).toEqual({kind:'bridge',y:6,bridgeId:plan.id,entry:1});
  expect(walkSupport([],terrain,reverse,mid,a,null,b)).toEqual(g);
  expect(walkSupport([],terrain,top,mid,{x:0,z:3},null,b)).toBeNull();
  expect(walkSupport([],terrain,{kind:'ground',y:-5},{x:0,z:2.2},mid,null,b)).toBeNull();
  const blocked=reviewedBridge({...plan,returnReviewed:false},context)!;
  expect(blocked.walkOpen).toBe(false);
  expect(walkSupport([],terrain,g,a,mid,null,blocked)).toBeNull();
  b.closeWalk();
  expect(walkSupport([],terrain,top,mid,c,null,b)).toBeNull();
  expect(walkSupport([],terrain,top,mid,a,null,b)).toEqual(g);
 });
 it('시각 구조물의 실제 상판과 하부가 같은 검증 도면을 쓰고 미검수 도면은 숨긴다',()=>{
  expect(createDeokjeokBridgeVisual(null,-6)).toBeNull();
  const b=bridge(),v=createDeokjeokBridgeVisual(b,-6)!;
  const bounds=new Box3().setFromObject(v.group);
  expect(bounds.min.y).toBeCloseTo(-6,3);
  expect(bounds.max.y).toBeCloseTo(6+b.deck.railHeight+.04,2);
  expect(bounds.min.x).toBeCloseTo(-15,0);
  expect(bounds.max.x).toBeCloseTo(15,0);
  v.dispose();
 });
 it('세션에 선석을 하나도 넣지 않아도 속도, 시간 건너뛰기, 선박 전개를 막는다',()=>{
  const b=bridge(),model={z0:0,terms:[]},clock=new GameClock(0,60);
  const events={toast(){},tone(){},warn(){},missed(){}};
  const p=new PlaySession({model,clock,events,stamps:new StampBook(),heightAt:()=>-5,size:200,bar:null,bridge:b,formEnabled:true});
  p.reset(pose(-9,-12));
  for(let i=0;i<200;i++)p.update(.05,{x:0,y:1},0);
  expect(p.boat.z).toBeLessThan(-4.8);
  p.reset(pose(0,0));
  expect(p.trySkip(1)).toBe(false);
  expect(p.requestForm()).toEqual({ok:false,reason:'structure'});
  expect(p.canRelocateTo(-9,0,0,0,0,0)).toBe(false);
  p.reset(pose(0,-20));expect(p.trySkip(1)).toBe(true);
 });
});

describe('§7.2 실제 게임 지형 단면',()=>{
 const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf-8')) as HeightfieldMeta;
 const raw=readFileSync('public/terrain/deokjeok.u16');
 const values=new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2);
 const hf=new Heightfield(meta,decodeU16(values,meta.hmin,meta.hmax));
 const {a,b}=DEOKJEOK_CHANNEL_SECTION;
 it.each([[-4.03,13.36,11.39],[-2,32.14,30.33],[0,51.33,49.26]])('수위 %s에서 좁은 물길 폭을 계산한다',(w,d1,d2)=>{
  expect(wetSectionWidth((x,z)=>hf.heightAt(x,z),a,b,w,.7)).toBeCloseTo(d1,0);
  expect(wetSectionWidth((x,z)=>hf.heightAt(x,z),a,b,w,.9)).toBeCloseTo(d2,0);
 });
});
