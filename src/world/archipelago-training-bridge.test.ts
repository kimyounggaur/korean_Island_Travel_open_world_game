import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {decodeU16,Heightfield,type HeightfieldMeta} from './heightfield';
import {surfaceHeight} from '../render/coastal-grid';
import {buildArchipelagoTrainingBridge,checkTrainingBridgePass,checkTrainingBridgeWalk,
  TRAINING_BRIDGE_ENDS,TRAINING_BRIDGE_ID,TRAINING_BRIDGE_TERRAIN,trainingBridgePassPose,trainingBridgeWalkGate} from './archipelago-training-bridge';
import {BRIDGE_HULLS} from './deokjeok-bridge';
import {REVIEWED_DEOKJEOK_BRIDGE} from './deokjeok-access';
import {createDeokjeokBridgeVisual} from '../render/deokjeok-bridge-scene';
const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf-8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/deokjeok.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const h=(x:number,z:number)=>hf.heightAt(x,z),g=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
const ctx={terrainRev:TRAINING_BRIDGE_TERRAIN,ground:g,waterGround:h,highWater:4.03,lowWater:-4.03,limit:1880};
describe('창작 연결교 — 실제 게임 높이 지형 검수',()=>{
 it('검수되지 않은 현실 교량은 계속 닫고 현재 지형에서만 창작 구조물을 검증한다',()=>{
  expect(REVIEWED_DEOKJEOK_BRIDGE).toBeNull();
  expect(buildArchipelagoTrainingBridge({...ctx,terrainRev:'other'})).toBeNull();
  expect(buildArchipelagoTrainingBridge({...ctx,ground:()=>0})).toBeNull();
  expect(buildArchipelagoTrainingBridge({...ctx,waterGround:()=>0})).toBeNull();
  const b=buildArchipelagoTrainingBridge(ctx);
  expect(b?.plan.id).toBe(TRAINING_BRIDGE_ID);
  expect(b?.walkOpen).toBe(true);
 });
 it('최저 조위에서도 왕복 선체 통과, 최고 조위에서도 전개 선체 높이, 교각 충돌',()=>{
  const b=buildArchipelagoTrainingBridge(ctx)!;
  expect(checkTrainingBridgePass(b,h,-4.03,4.03,1880)).toBeGreaterThan(1.1);
  expect(b.beneath(trainingBridgePassPose(0),BRIDGE_HULLS.allForms)).toBe(true);
  expect(b.check(trainingBridgePassPose(0),4.03,BRIDGE_HULLS.allForms)).toBe('clear');
  const col=b.plan.obstacles[2];expect(b.check({...col.center,h:0},0,BRIDGE_HULLS.allForms)).toBe('column');
 });
 it('두 어깨 진입에서 실제 상판과 양방향 보행 · 귀환 및 난간을 검증한다',()=>{
  const b=buildArchipelagoTrainingBridge(ctx)!;
  expect(checkTrainingBridgeWalk(b,g)).toBe(true);
  const a=TRAINING_BRIDGE_ENDS.soyaAccess,c=TRAINING_BRIDGE_ENDS.soya;
  expect(trainingBridgeWalkGate(b,a.x,a.z,c.x,c.z)).toBe(true);
  expect(trainingBridgeWalkGate(b,c.x,c.z,c.x+10,c.z)).toBe(false);
  expect(b.deck.maxGrade).toBeLessThanOrEqual(.120001);
  const v=createDeokjeokBridgeVisual(b,-40)!;
  expect(v.group.name).toBe(TRAINING_BRIDGE_ID);
  expect(v.group.children.length).toBeLessThanOrEqual(5);
  v.dispose();
 });
});
