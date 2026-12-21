import {describe,it,expect} from 'vitest';
import {MemoryStore} from '../journal/store';
import {SoyaBook} from './memory';
import {
 applySoya,compareSamples,decodeSoya,defaultSoya,examplePage,getSample,pageCategories,resolveDisplay,displayReference,
 splitWaterline,WATERLINE_EXAMPLE_A,WATERLINE_EXAMPLE_B,type SoyaMemory,type SoyaSampleInput,
} from './book';

const page=examplePage();
function input(index=0,patch:Partial<SoyaSampleInput>={}):SoyaSampleInput{
 const {sampleId:_id,...s}=page.samples[index];
 return {topic:page.topic,site:page.site,frameRev:page.frameRev,terrainRev:page.terrainRev,modelRef:page.modelRef,...s,...patch};
}
const add=(memory:SoyaMemory,i:SoyaSampleInput)=>applySoya(memory,memory,{kind:'save',input:i});
describe('소야도 두 물선 SY-8',()=>{
 it('SY-8-01: 설계서 A의 실제 33열 예시: 29 공통열, 중앙값 85, 높이차 1445',()=>{
  expect(WATERLINE_EXAMPLE_A).toHaveLength(33);expect(WATERLINE_EXAMPLE_B).toHaveLength(33);
  const c=compareSamples(page,page.samples[0],page,page.samples[1]);
  expect(c).toMatchObject({mode:'overlay',practice:true,deltaMm:1445,medianPx:85,commonColumns:29,spotChanged:true,recommend:true});
 });
 it('SY-8-02: 비교 문턱은 600mm / 24px / F·B 드러남 전환을 각각 만족',()=>{
  const a={...page.samples[0],heightMm:1000,waterlineY:Array(33).fill(100)};
  const b={...page.samples[1],heightMm:1599,waterlineY:Array(33).fill(123)};
  expect(compareSamples(page,a,page,b).recommend).toBe(false);
  expect(compareSamples(page,a,page,{...b,heightMm:1600}).recommend).toBe(true);
  expect(compareSamples(page,a,page,{...b,waterlineY:Array(33).fill(124)}).recommend).toBe(true);
  expect(compareSamples(page,{...a,heightMm:2678},page,{...b,heightMm:2828}).spotChanged).toBe(true);
  expect(compareSamples(page,{...a,heightMm:2679},page,{...b,heightMm:2828}).spotChanged).toBe(false);
 });
 it('SY-8-03: 공통 7열이면 단면 우선, 8열에서 중앙값; 점프·가림은 끊김',()=>{
  const a={...page.samples[0],waterlineY:[...Array(7).fill(100),...Array(26).fill(null)]};
  const b={...page.samples[1],waterlineY:Array(33).fill(130)};
  expect(compareSamples(page,a,page,b)).toMatchObject({commonColumns:7,medianPx:null,sectionFirst:true});
  expect(compareSamples(page,{...a,waterlineY:[...Array(8).fill(100),...Array(25).fill(null)]},page,b)).toMatchObject({commonColumns:8,medianPx:30});
  expect(splitWaterline([100,101,null,220,221,300,301,...Array(26).fill(null)]).map(p=>p.length)).toEqual([2,2,2]);
 });
 it('SY-8-05: 이전 구도/지형/모형은 나란히만, 자기 자신은 한 장',()=>{
  for(const p of [{...page,frameRev:2},{...page,terrainRev:'other'},{...page,modelRef:'other'},{...page,site:'other'}]){
   expect(compareSamples(page,page.samples[0],p,page.samples[1])).toMatchObject({mode:'parallel',recommend:false});
  }
  expect(compareSamples(page,page.samples[0],page,page.samples[0]).mode).toBe('single');
 });
});
describe('소야도 도감 SY-7/13',()=>{
 it('현장 자국·물새 한 장과 두 갈래, 실제 컷만 저장',()=>{
  let m=add(defaultSoya(),input()).memory;expect(m.pages[0].title).toBe('먼저 다녀간 발');
  m=add(m,input(1)).memory;expect(m.pages).toHaveLength(1);expect(m.pages[0].samples).toHaveLength(2);
  expect(pageCategories(m.pages[0])).toEqual(['발자국','바닷새','물때 변화']);
  expect(m.pages[0].pair).toEqual(['s1','s2']);
  expect(add(m,input(1,{site:'example'})).status).toBe('invalid');
  expect(add(m,input(0,{evidence:'trace',spot:'F',pointPx:[0,0]})).status).toBe('invalid');
  expect(add(m,input(0,{evidence:'trace',action:'trace-board',spot:null,pointPx:null})).status).toBe('added');
 });
 it('같은 수위/동작 중복은 version 유지, 다른 확인 동작만 추가',()=>{
  const first=add(defaultSoya(),input(1));
  const dup=add(first.memory,input(1,{clockMinute:1200,heightMm:3300}));
  expect(dup.status).toBe('duplicate');expect(dup.memory.version).toBe(first.memory.version);
  const next=add(dup.memory,input(1,{action:'preen'}));expect(next.status).toBe('added');
  expect(next.memory.pages[0].samples).toHaveLength(2);
 });
 it('최대 8컷, 32장: 확인 없이 삭제하지 않음',()=>{
  let m=defaultSoya();
  for(const action of ['idle','step3','look','peck','preen','retreat','lift','glide'])m=add(m,input(1,{action})).memory;
  expect(m.pages[0].samples).toHaveLength(8);
  const full=add(m,input(1,{action:'land'}));expect(full.status).toBe('full');expect(full.memory).toEqual(m);
  const replace=applySoya(m,m,{kind:'save',input:input(1,{action:'land'}),replace:{pageId:'sy1',sampleId:'s2'}});
  expect(replace.status).toBe('added');expect(replace.memory.pages[0].samples).toHaveLength(8);
  expect(replace.memory.pages[0].samples.some(s=>s.sampleId==='s2')).toBe(false);expect(replace.memory.pages[0].samples.at(-1)?.sampleId).toBe('s9');
  for(let i=1;i<32;i++)m=add(m,input(1,{site:'site-'+i})).memory;
  const last=add(m,input(1,{site:'site-extra'}));expect(last.status).toBe('full');expect(last.memory.pages).toHaveLength(32);
 });
 it('전시, 비교 삭제시 해제; 외부 참조가 삭제된 번호·세대를 되살리지 않음',()=>{
  let m=add(defaultSoya(),input()).memory;m=add(m,input(1)).memory;
  const ref={pageId:'sy1',sampleId:'s1'},tag=displayReference(m,ref)!;
  m=applySoya(m,m,{kind:'board',ref}).memory;expect(getSample(m,ref)).not.toBeNull();
  m=applySoya(m,m,{kind:'delete',ref}).memory;
  expect(m.board).toBeNull();expect(m.pages[0].pair).toBeNull();expect(m.pages[0].first).toBe('s2');expect(resolveDisplay(m,tag)).toBeNull();
  m=applySoya(m,m,{kind:'reset'}).memory;m=add(m,input()).memory;
  expect(resolveDisplay(m,tag)).toBeNull();expect(m.epoch).toBe(1);
 });
 it('새 스키마와 손상 컷은 격리, 유효한 그림 유지',()=>{
  const m=add(defaultSoya(2),input(1)).memory;
  expect(decodeSoya(m,2)).toEqual({memory:m,writable:true});
  expect(decodeSoya({...m,schema:2},2).writable).toBe(false);
  const bad=structuredClone(m);bad.pages[0].samples[0].waterlineY=[5];
  const decoded=decodeSoya(bad,2);expect(decoded.writable).toBe(false);
  expect(decoded.memory.pages[0].samples[0].action).toBe('look');expect(decoded.memory.pages[0].samples[0].waterlineY).toEqual(Array(33).fill(null));
 });
 it('다른 탭의 독립적인 장 저장만 병합; 같은 판 전시 충돌, epoch와 generation 보호',async()=>{
  const store=new MemoryStore();
  const a=new SoyaBook(store),b=new SoyaBook(store);await a.init();await b.init();
  const baseline=b.memory;
  const first=await a.save(input());expect(first.status).toBe('added');expect(first.persisted).toBe(false);
  expect((await b.save(input(1,{site:'other'}),baseline)).status).toBe('added');
  const ref={pageId:'sy1',sampleId:'s1'},other={pageId:'sy2',sampleId:'s2'};
  expect((await a.setBoard(ref)).status).toBe('updated');
  expect((await b.setBoard(other)).status).toBe('conflict');
  const old=b.memory;expect((await b.reset()).status).toBe('updated');
  expect((await b.save(input(),old)).status).toBe('conflict');
  const oldEpoch=b.memory;await store.clear();
  expect((await b.save(input(),oldEpoch)).status).toBe('conflict');
  expect((await store.loadSoya()).memory.pages).toHaveLength(0);
 });
 it('자동 물때 짝은 가장 차이가 큰 컷으로 갱신, 사용자 지정은 보존',()=>{
  let m=add(defaultSoya(),input()).memory;m=add(m,input(1)).memory;
  m=add(m,input(1,{heightMm:3990})).memory;
  expect(m.pages[0].pair).toEqual(['s1','s3']);
  m=applySoya(m,m,{kind:'pair',a:{pageId:'sy1',sampleId:'s1'},b:{pageId:'sy1',sampleId:'s2'}}).memory;
  m=add(m,input(1,{heightMm:-4010,action:'preen'})).memory;
  expect(m.pages[0].pair).toEqual(['s1','s2']);
 });
 it('독립 계절과 캠프 수정은 병합, 같은 캠프 변경과 부착물 부모 없는 자료는 거절',()=>{
  const base=defaultSoya(),changed=applySoya(base,base,{kind:'settings',patch:{season:'winter'}}).memory;
  const camp={...base.camp,revision:1,items:[{id:'table',kind:'floor',u4:0,v4:8,turn:0} as const]};
  const next=applySoya(changed,base,{kind:'settings',patch:{camp}});expect(next.status).toBe('updated');expect(next.memory.season).toBe('winter');
  expect(applySoya(next.memory,base,{kind:'settings',patch:{camp}}).status).toBe('conflict');
  expect(applySoya(next.memory,next.memory,{kind:'settings',patch:{camp:{...camp,revision:2,items:[{id:'radio',kind:'socket',parent:'table',socket:'right'}]}}}).status).toBe('invalid');
 });
 it('사진 저장 쿼터와 무관하게 생태 컷 두 번 저장',async()=>{
  const store=new MemoryStore();
  for(let i=1;i<=60;i++)await store.putPhoto({id:'p'+i,vp:'',slot:'free',seq:i,clock:'08:00',level:1,t:2,blob:new Blob(['x'])});
  const book=new SoyaBook(store);await book.init();
  await book.save(input());expect((await book.save(input())).status).toBe('duplicate');expect(book.memory.pages[0].samples).toHaveLength(1);
  expect((await store.load()).photos).toHaveLength(60);
 });
});
