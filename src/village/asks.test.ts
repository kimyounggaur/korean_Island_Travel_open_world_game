import { PerspectiveCamera } from 'three';
import { describe,expect,it } from 'vitest';
import { MemoryStore } from '../journal/store';
import { Journal } from '../journal/journal';
import { StampBook } from '../journal/stamps';
import { defaultDisplay } from '../ijak/memory';
import { makeDisplay } from '../ijak/exhibit';
import { askState, requestedPhoto, yeonokReady } from './asks';
import { VillageReturn } from './return';
import { lampAvailable,lampInView,LampCounter } from './lamp';
import { emptyVillage } from '../journal/record-box';
import type { VisitFrame } from '../ijak/visit';
import type { LightSpec } from '../world/harbor-plan';

const stamp={title:'하늘의 부탁',clock:'08:05',level:3};
const j=()=>new Journal(new MemoryStore(),new StampBook(),()=>{});
const askH=async (jr:Journal)=>{await jr.updateVillage({type:'acceptAsk',id:'haneul'});return jr.villageMemory.asks.haneul!.revision;};
const photo=(vp:string,slot:'low'|'high')=>({vp,slot,blob:new Blob(['a']),clock:'08:05',level:slot==='low'?-3:3,t:4});

describe('부탁의 현행 증거와 도장',()=>{
  it('H06 기존 오답도 수락하는 순간 알리러 가기, 반복 알림은 한 번만 저장',async()=>{
    const jr=j();
    await jr.answerQuiz({ok:false,pick:'한 번'});
    const revision=await askH(jr);
    expect(askState('haneul',jr)).toBe('ready');
    const r=await jr.updateVillage({type:'tellAsk',id:'haneul',revision,stamp});
    expect(r.ok).toBe(true);expect(r.stamp?.id).toBe('village-ask-haneul');
    expect(askState('haneul',jr)).toBe('told');
    expect((await jr.updateVillage({type:'tellAsk',id:'haneul',revision,stamp})).changed).toBe(false);
  });
  it('H07 내려놓고 재수락한 이전 리비전의 결과를 거절한다',async()=>{
    const jr=j();
    const rev1=await askH(jr);
    await jr.updateVillage({type:'dropAsk',id:'haneul',revision:rev1});
    expect(askState('haneul',jr)).toBe('new');
    const revision=await askH(jr);
    expect(revision).not.toBe(rev1);
    await jr.answerQuiz({ok:false,pick:'한 번'});
    expect((await jr.updateVillage({type:'tellAsk',id:'haneul',revision:rev1,stamp})).ok).toBe(false);
    expect(askState('haneul',jr)).toBe('ready');
  });
  it('Y01–Y03 올바른 썰물 사진을 실제 액자에 건 동안만 조건 충족, 알린 뒤 기록 유지',async()=>{
    const jr=j();
    await jr.addPhoto(photo('seungbong-beach','low'));
    await jr.addPhoto(photo('buoy-keunpulan','high'));
    await jr.updateVillage({type:'acceptAsk',id:'yeonok',route:'buoy-keunpulan'});
    expect(requestedPhoto(jr)).toBeNull();
    expect(askState('yeonok',jr)).toBe('accepted');
    await jr.addPhoto(photo('buoy-keunpulan','low'));
    expect(requestedPhoto(jr)?.vp).toBe('buoy-keunpulan');
    // Current default display can reference the actual tide slots.
    const p=requestedPhoto(jr)!;
    await jr.updateIjak({display:makeDisplay(p)});
    expect(yeonokReady(jr)).toBe(true);
    const revision=jr.villageMemory.asks.yeonok!.revision;
    const blank=defaultDisplay();
    // explicit sketch display (defaultDisplay may reference live slots).
    await jr.updateIjak({display:{...blank,left:{kind:'sketch',tide:'high'},right:{kind:'sketch',tide:'low'}}});
    expect(askState('yeonok',jr)).toBe('accepted');
    expect((await jr.updateVillage({type:'tellAsk',id:'yeonok',revision,stamp})).ok).toBe(false);
    await jr.updateIjak({display:makeDisplay(p)});
    expect((await jr.updateVillage({type:'tellAsk',id:'yeonok',revision,stamp})).ok).toBe(true);
    await jr.updateIjak({display:{left:{kind:'sketch',tide:'high'},right:{kind:'sketch',tide:'low'}}});
    expect(askState('yeonok',jr)).toBe('told');
  });
});
describe('인사와 별개로 돌아온 뒤의 풍경',()=>{
  const r=()=>({haneul:{state:'told',revision:1,returnPhase:'waiting'} as const});
  const base:VisitFrame={x:66,z:0,dt:.25,mode:'boat',moving:true,blocked:false,ground:true,inPlaza:false,pierId:null};
  it('H08 출항, 현재·직전 65m 초과, 연속 2초 이동, 그 뒤에 공개된 부탁 제외',()=>{
    const v=new VillageReturn(), records=r();
    v.act('board',{pierId:'ijak-pier',boat:{x:0,z:0}},null,records);
    // Actual motion from berth. Increments stay below 24m/s.
    for(let x=1;x<=65;x++) expect(v.tick({...base,x},records)).toEqual([]);
    expect(v.tick({...base,x:66},records)).toEqual([]);
    const after={...records,doyun:{state:'told',revision:2,returnPhase:'waiting'} as const};
    for(let x=67;x<74;x++)expect(v.tick({...base,x},after)).toEqual([]);
    expect(v.tick({...base,x:74},after)).toEqual([{id:'haneul',revision:1,phase:'away'}]);
  });
  it('H09 정상 하선 및 0.4초 마당에 머물기, 반복은 한 번',()=>{
    const v=new VillageReturn();
    const records={haneul:{state:'told',revision:3,returnPhase:'away'} as const};
    expect(v.act('land',null,'ijak-pier',records)).toEqual([{id:'haneul',revision:3,phase:'landed'}]);
    const landed={haneul:{...records.haneul,returnPhase:'landed' as const}};
    const frame:VisitFrame={...base,mode:'walk',moving:false,inPlaza:true,pierId:'ijak-pier',dt:.2};
    expect(v.tick(frame,landed)).toEqual([]);
    expect(v.tick({...frame,dt:.19},landed)).toEqual([]);
    expect(v.tick({...frame,dt:.01},landed)).toEqual([{id:'haneul',revision:3,phase:'changed'}]);
    expect(v.tick(frame,landed)).toEqual([]);
  });
  it('H10 바로 가기 도착 성공만 출항 인정, 순간 이동은 불허',()=>{
    const v=new VillageReturn(), records=r();
    const berth={pierId:'ijak-pier',boat:{x:0,z:0}};
    expect(v.relocated('soijak-pier',records)).toEqual([]);
    v.act('board',berth,null,records);
    expect(v.relocated('ijak-pier',records)).toEqual([]);
    v.act('board',berth,null,records);
    expect(v.tick({...base,x:100},records)).toEqual([]);
    expect(v.tick({...base,x:101},records)).toEqual([]);
    v.act('board',berth,null,records);
    expect(v.relocated('soijak-pier',records)).toEqual([{id:'haneul',revision:1,phase:'away'}]);
  });
  it('저장된 하선 상태를 다른 선착장이나 배에서 복원하면 다시 실제 하선을 기다림',()=>{
    const v=new VillageReturn();
    const records={haneul:{state:'told',revision:3,returnPhase:'landed'} as const};
    expect(v.tick({...base,mode:'boat'},records)).toEqual([{id:'haneul',revision:3,phase:'away'}]);
    expect(v.act('board',{pierId:'ijak-pier',boat:{x:0,z:0}},null,records)).toEqual([{id:'haneul',revision:3,phase:'away'}]);
  });
  it('다른 세대로 지운 뒤 예전 후보를 저장하지 않음',()=>{
    const v=new VillageReturn();
    v.act('board',{pierId:'ijak-pier',boat:{x:0,z:0}},null,r());
    expect(v.relocated('soijak-pier',emptyVillage().asks)).toEqual([]);
  });
});
describe('초록 등대',()=>{
  const light:LightSpec={x:0,y:0,z:0,lampY:4,yaw:0,color:'green',sec:5,of:'daeijak-bw'};
  it('D01 실제 밤과 150m 경계, 걷기 및 마른 땅',()=>{
    const c={light,walk:true,ground:true,blocked:false,uLight:.5,x:150,z:0};
    expect(lampAvailable(c)).toBe(true);
    expect(lampAvailable({...c,x:150.01})).toBe(false);
    expect(lampAvailable({...c,uLight:1})).toBe(false);
    expect(lampAvailable({...c,ground:false})).toBe(false);
    expect(lampAvailable({...c,blocked:true})).toBe(false);
    for(const patch of [{of:'other-bw'},{sec:4},{lampY:NaN}])expect(lampAvailable({...c,light:{...light,...patch}})).toBe(false);
  });
  it('관찰 중 등화가 카메라 뒤나 지형 너머일 때는 인정하지 않는다',()=>{
    const camera=new PerspectiveCamera(50,1,.1,180);
    camera.position.set(0,4,50);
    camera.updateMatrixWorld();
    expect(lampInView(camera,light,()=>0)).toBe(true);
    expect(lampInView(camera,light,(_x,z)=>z<25?10:0)).toBe(false);
    camera.lookAt(0,4,80);
    camera.updateMatrixWorld();
    expect(lampInView(camera,light,()=>0)).toBe(false);
  });
  it.each([[[0,5,10,15],'complete'],[[0,3.5,7,10.5],'complete'],[[0,6.5,13,19.5],'complete'],[[0,3,6,10.49],'retry'],[[0,6,12,19.51],'retry']] as const)('D02 실제 시간 %j → %s',(times,expected)=>{
    const c=new LampCounter();
    times.slice(0,3).forEach(t=>expect(c.tap(t)).toBe('waiting'));
    expect(c.tap(times[3])).toBe(expected);
  });
  it('중복 입력을 세지 않고 중단 후 처음부터',()=>{
    const c=new LampCounter();
    c.tap(0);expect(c.tap(0)).toBe('ignored');c.tap(5);c.reset();expect(c.count).toBe(0);expect(c.tap(15)).toBe('waiting');
  });
});

describe('마당 머묾을 주민·세대별로 분리',()=>{
  const frame: VisitFrame={x:0,z:0,dt:.2,mode:'walk',moving:false,blocked:false,ground:true,inPlaza:true,pierId:'ijak-pier'};
  const landed={state:'told',revision:8,returnPhase:'landed'} as const;
  it('같은 번호를 가진 두 주민도 서로의 지난 시간을 빌리지 않는다',()=>{
    const v=new VillageReturn();
    expect(v.tick(frame,{haneul:landed})).toEqual([]);
    expect(v.tick(frame,{haneul:landed,yeonok:landed})).toEqual([{id:'haneul',revision:8,phase:'changed'}]);
    expect(v.tick(frame,{haneul:landed,yeonok:landed})).toEqual([{id:'yeonok',revision:8,phase:'changed'}]);
    v.reset();
    expect(v.tick(frame,{yeonok:landed})).toEqual([]);
    expect(v.tick(frame,{yeonok:landed})).toEqual([{id:'yeonok',revision:8,phase:'changed'}]);
  });
  it.each([{dt:0},{dt:.251},{dt:NaN},{x:Infinity},{ground:false},{blocked:true},{inPlaza:false}])('유효하지 않은 마당 체류 %j 뒤에 처음부터 센다',change=>{
    const v=new VillageReturn();
    const records={haneul:landed,yeonok:{...landed,revision:9},doyun:{...landed,revision:10}};
    expect(v.tick(frame,records)).toEqual([]);
    expect(v.tick({...frame,...change},records)).toEqual([]);
    expect(v.tick(frame,records)).toEqual([]);
    expect(v.tick(frame,records)).toEqual([
      {id:'haneul',revision:8,phase:'changed'},
      {id:'yeonok',revision:9,phase:'changed'},
      {id:'doyun',revision:10,phase:'changed'},
    ]);
    expect(v.tick(frame,records)).toEqual([]);
  });
});
