import {describe,expect,it} from 'vitest';
import {SeonmiStopGate,scopeAim,scopeVisible,scopeAligned} from './navigation';
import {blinkLevel,lampLevel} from '../render/harbor-lamp';
describe('선미도 관측 SM-1~4',()=>{
 it('35m 진입·45m 이탈, 10m 중립 0.8초, 긴 프레임 및 위험 시 초기화',()=>{const g=new SeonmiStopGate();expect(g.update(36,true,.1).near).toBe(false);expect(g.update(35,true,.1).near).toBe(true);expect(g.update(44,true,.1).near).toBe(true);expect(g.update(46,true,.1).near).toBe(false);for(let i=0;i<7;i++)expect(g.update(10,true,.1).ready).toBe(false);expect(g.update(10,true,.1).ready).toBe(true);expect(g.update(10,true,.251).ready).toBe(false);expect(g.update(5,false,.1).ready).toBe(false);});
 it('수면과 지형 가림, 각도 1.5도 경계',()=>{const a={x:0,y:3,z:0},b={x:0,y:10,z:300};expect(scopeVisible(a,b,()=>0,0)).toBe(true);expect(scopeVisible(a,b,(_x,z)=>z>140&&z<160?20:0,0)).toBe(false);const t=scopeAim(a,b);expect(scopeAligned({...t,pitch:t.pitch+1.5*Math.PI/180},t,8)).toBe(true);expect(scopeAligned({...t,pitch:t.pitch+1.6*Math.PI/180},t,8)).toBe(false);});
 it('흰 등화 12초 주기와 저동작',()=>{expect(blinkLevel(.25,12)).toBe(1);expect(blinkLevel(1.5,12)).toBe(.08);expect(blinkLevel(12.25,12)).toBe(1);expect(lampLevel(1,0,12,false)).toBe(0);expect(lampLevel(.35,5,12,true)).toBe(.6);});
});

import {readFileSync} from 'node:fs';
import {Heightfield,decodeU16,type HeightfieldMeta} from '../world/heightfield';
import {surfaceHeight} from '../render/coastal-grid';
import {minMungapHullDepth} from '../mungap/layout';
import {SEONMI_START,SEONMI_SITE,SEONMI_TOWER,seonmiDistance} from './navigation';
import {PlaySession} from '../play/session';
import {GameClock} from '../play/clock';
import {StampBook} from '../journal/stamps';
describe('선미도 실제 게임 지형의 W→S 접근 검증',()=>{
 const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
 const bytes=readFileSync('public/terrain/deokjeok.u16');
 const hf=new Heightfield(meta,decodeU16(new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2),meta.hmin,meta.hmax));
 const h=(x:number,z:number)=>hf.heightAt(x,z);
 const g=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
 it('탑 모델 지면과 전 선체 안전한 관측·출발 위치',()=>{
  expect(g(SEONMI_TOWER.x,SEONMI_TOWER.z)).toBeCloseTo(54.475,1);
  for(const water of [-4.03,0,4.03]){
   expect(minMungapHullDepth(SEONMI_START,water,h,1880)).toBeGreaterThanOrEqual(.95);
   expect(minMungapHullDepth({...SEONMI_SITE,h:Math.PI/2},water,h,1880)).toBeGreaterThanOrEqual(.95);
   expect(scopeVisible({x:SEONMI_SITE.x,y:water+3,z:SEONMI_SITE.z},{...SEONMI_TOWER,y:g(SEONMI_TOWER.x,SEONMI_TOWER.z)+8},g,water)).toBe(true);
  }
 });
 for(const water of [-4.03,0,4.03])it('직접 항해와 중립 정지, 수위 '+water,()=>{
  const p=new PlaySession({model:{z0:water,terms:[]},clock:new GameClock(0,30),heightAt:h,size:hf.size,bar:null,stamps:new StampBook(),noLanding:()=>true,events:{toast(){},tone(){},warn(){},missed(){}}});
  p.reset(SEONMI_START);
  let n=0;while(p.boat.x< -1260&&n++<2000&&!p.boat.grounded)p.update(.05,{x:0,y:.7},0);
  for(let i=0;i<200;i++)p.update(.05,{x:0,y:0},0);
  expect(n).toBeLessThan(2000);expect(p.boat.grounded).toBe(false);expect(seonmiDistance(p.boat)).toBeLessThanOrEqual(10);expect(Math.abs(p.boat.v)).toBeLessThanOrEqual(.1);
 });
});
