import { describe, it, expect } from 'vitest';
import { Journal } from '../journal/journal';
import { MemoryStore } from '../journal/store';
import { StampBook } from '../journal/stamps';
import { BASE_SEAMANSHIP, decodeSeamanship, emptySeamanship, mergeSeamanship, availableDeeds } from '../journal/seamanship';
import { bookEntries,bookSlots,deriveBookEvidence } from '../village/book';
import { decodeVillage,emptyVillage,mergeVillage } from '../journal/record-box';
import { availablePhotos,makeDisplay,resolveDisplay } from '../ijak/exhibit';
import { canCaptureExposedPair,canCaptureUnderseaPair,commitUnderseaPhoto,underseaPairCamera,underseaPhotoInput,underseaPairEligible,type PairMark } from './undersea-pair';
const mark=(id='m1',x=-425):PairMark=>({id,region:'ijak',x,z:378,bottom:-2.07,heading:0,clock:'07:00'});
const blob=new Blob(['x'],{type:'image/jpeg'});
const input=(m:PairMark,phase:'submerged'|'exposed'='submerged')=>underseaPhotoInput(m,phase,blob,phase==='submerged'?'07:00':'12:01',phase==='submerged'?3.38:-4.03,7);
async function journal(store=new MemoryStore()){
  const j=new Journal(store,new StampBook(),()=>{});await j.init();return j;
}

describe('물 밑과 드러난 모습의 같은 눈자리',()=>{
  it('확인 위치, 거리, 물 높이, 속도와 낮 조건을 구분한다',()=>{
    const m=mark();expect(underseaPairEligible(m)).toBe(true);
    expect(underseaPairEligible({...m,region:'deokjeok'})).toBe(false);
    expect(underseaPairEligible({...m,bottom:-4})).toBe(false);
    expect(canCaptureUnderseaPair(m,m.x+8,m.z,2.19,3.38,true)).toBe(true);
    expect(canCaptureUnderseaPair(m,m.x+8.1,m.z,0,3.38,true)).toBe(false);
    expect(canCaptureUnderseaPair(m,m.x,m.z,-2.2,3.38,true)).toBe(false);
    expect(canCaptureUnderseaPair(m,m.x,m.z,0,3.38,false)).toBe(false);
    expect(canCaptureExposedPair(m,m.x+6,m.z,-4.03,true)).toBe(true);
    expect(canCaptureExposedPair(m,m.x,m.z,-2.3,true)).toBe(false);
    expect(canCaptureExposedPair(m,m.x,m.z,-4.03,false)).toBe(false);
    const a=underseaPairCamera(m),b=underseaPairCamera({...m,clock:'12:01'});
    expect(a.position.x).toBe(m.x);expect(a.position.y).toBeCloseTo(8.53);expect(a.position.z).toBe(m.z-13);
    expect(a.matrixWorld.toArray()).toEqual(b.matrixWorld.toArray());
  });
  it('사진·짝·도장이 독립하며 새로고침과 삭제에 안전하다',async()=>{
    const store=new MemoryStore(),j=await journal(store),m=mark();
    expect(await commitUnderseaPhoto(j,input(m,'exposed'),()=>true)).toMatchObject({status:'cancelled'});
    expect(await commitUnderseaPhoto(j,input(m),()=>true)).toMatchObject({status:'added',pairCompleted:false});
    expect(await commitUnderseaPhoto(j,input({...m,x:m.x+1},'exposed'),()=>true)).toMatchObject({status:'cancelled'});
    expect(await commitUnderseaPhoto(j,input(m,'exposed'),()=>true)).toMatchObject({status:'added',underseaPairCompleted:true,pairCompleted:false});
    expect(j.count()).toBe(2);expect(j.album).toHaveLength(0);expect(j.pairedIds).toHaveLength(0);
    expect(availablePhotos(j)).toHaveLength(0);expect(availablePhotos(j,true)).toHaveLength(2);
    const display=makeDisplay(j.underseaPairs[0].submerged);
    expect((await j.updateIjak({display})).ok).toBe(true);
    expect(resolveDisplay(j).left).toMatchObject({kind:'photo',photo:{undersea:{phase:'submerged'}}});
    expect(j.underseaPairs[0].exposed).not.toBeNull();
    expect(j.stamps.all().map(s=>s.id).sort()).toEqual(['undersea-first','undersea-pair']);
    const next=await journal(store);expect(next.underseaPairs[0].submerged?.undersea?.mark).toEqual(m);
    expect(next.stamps.has('undersea-pair')).toBe(true);await next.clearAll();
    expect((await journal(store)).underseaPairs).toHaveLength(0);
  });
  it('4번째는 가장 오래된 짝 전체를 확인 뒤 교체하며 새 승인을 요구한다',async()=>{
    const store=new MemoryStore(),j=await journal(store);
    for(let i=0;i<3;i++){const m=mark('m'+i,-425+i*15);await commitUnderseaPhoto(j,input(m),()=>true);await commitUnderseaPhoto(j,input(m,'exposed'),()=>true);}
    const fresh=input(mark('m4',-365));let asked='';
    expect(await commitUnderseaPhoto(j,fresh,m=>{asked=m;return false;})).toMatchObject({status:'cancelled'});
    expect(asked).toContain('세 곳');expect(j.count()).toBe(6);
    expect(await commitUnderseaPhoto(j,fresh,()=>true)).toMatchObject({status:'added'});
    expect(j.underseaPairs.map(p=>p.id)).toEqual(['m1','m2','m4']);expect(j.count()).toBe(5);
    const other=await journal(store),proposed=j.photoPlan(input(mark('m5',-350)));
    await commitUnderseaPhoto(other,input(mark('m6',-335)),()=>true);
    expect(await j.addPhoto(input(mark('m5',-350)),{plan:proposed,replacePair:proposed.pairReplace})).toMatchObject({status:'cancelled'});
  });
  it('일반 사진 60장 한도에 포함하고 물 밑 사진을 자동 삭제하지 않는다',async()=>{
    const j=await journal();await commitUnderseaPhoto(j,input(mark()),()=>true);
    for(let i=0;i<59;i++) await j.addPhoto({vp:'',slot:'free',blob,clock:'07:00',level:3.38,t:7});
    expect(j.count()).toBe(60);
    expect(await commitUnderseaPhoto(j,input(mark(),'exposed'),()=>false)).toMatchObject({status:'cancelled'});
    expect(await commitUnderseaPhoto(j,input(mark(),'exposed'),()=>true)).toMatchObject({status:'added',underseaPairCompleted:true});
    expect(j.count()).toBe(60);expect(j.underseaPhotos).toHaveLength(2);expect(j.album).toHaveLength(58);
    await j.addPhoto({vp:'',slot:'free',blob,clock:'12:00',level:2,t:12},{dropOldest:true});
    expect(j.underseaPhotos).toHaveLength(2);
  });
});

describe('깊이 읽기 수첩·새 바다 수첩 쪽',()=>{
  it('스위치에 맞춰 가능한 경험만 저장하고 기존 세대와 수준을 보존한다',()=>{
    const enabled={...BASE_SEAMANSHIP,depth:true,underseaLook:true,underseaPair:true};
    const deeds=availableDeeds('depth',enabled);expect(deeds).toHaveLength(6);
    const base=emptySeamanship(0,true),r=mergeSeamanship(base,{generation:0,deeds},enabled);
    expect(r.memory.best.depth).toBe('fluent');expect(decodeSeamanship(r.memory,0).writable).toBe(true);
    expect(availableDeeds('depth',BASE_SEAMANSHIP)).toEqual([]);
    expect(mergeSeamanship(r.memory,{generation:0,deeds},BASE_SEAMANSHIP).memory.best.depth).toBe('fluent');
    expect(availableDeeds('depth',{...BASE_SEAMANSHIP,depth:true})).toHaveLength(4);
  });
  it('b09 수첩은 켜짐 조건에만 나타나고 이전 책의 자료를 보존한다',()=>{
    const old=emptyVillage();old.book.b01={seen:'stamp:bar-found'};old.heard=['haneul-high'];
    const seen=mergeVillage(old,old,{type:'addEvidence',id:'b09',kind:'seen',source:'undersea:look'}).memory;
    const flags={book:true,tides:true,undersea:true};
    const actions=deriveBookEvidence({memory:seen,pair:()=>({low:null,high:null}),stamp:id=>id==='undersea-pair',quiz:false},flags).filter(a=>a.id==='b09');
    expect(actions.map(a=>a.kind)).toEqual(['heard','sure']);
    const completed=actions.reduce((m,a)=>mergeVillage(m,m,a).memory,seen);
    const migrated=decodeVillage(completed,0).memory;
    expect(migrated.book.b01).toEqual(old.book.b01);
    expect(bookSlots('b09',{book:true})).toEqual([]);
    expect(bookEntries(migrated,flags).some(p=>p.id==='b09'&&p.complete)).toBe(true);
  });
});
