import { describe, expect, it } from 'vitest';
import { blankCard, cloneSoijak, decodeSoijak, emptySoijak, mergeSoijak } from './memory';
import { Journal, type PhotoInput } from '../journal/journal';
import { MemoryStore, type Saved } from '../journal/store';
import type { IjakMemory } from '../ijak/memory';
import { StampBook } from '../journal/stamps';
import { makeDisplay, pinPhoto } from '../ijak/exhibit';
import { deliverReply, removeReadLetter, readLetter } from './letters';

const photo = (slot: PhotoInput['slot']='free',vp=''): PhotoInput => ({
  vp,slot,blob:new Blob(['test'], {type:'image/jpeg'}),clock:'12:00',level:slot==='high'?2:-3,t:6,
});
async function journal(store=new MemoryStore()) { const j=new Journal(store,new StampBook(),()=>{}); await j.init(); return j; }
async function addCard(j:Journal, pin?:boolean) {
  const base=j.soijakMemory, card=blankCard('s'+base.nextCard);
  card.caption='오늘은 바람이 먼저 왔다';
  card.A.strokes.push({ color:'ink',width:3,points:[[1,2],[3,4]] });
  if(pin) {
    const pinned=pinPhoto(j.album[0]);
    if(pinned.kind!=='pinned') throw Error('pin required');
    card.A.source=pinned; card.B.source=pinned;
  }
  expect(await j.updateSoijak(base,draft=>{
    draft.cards.push(card); draft.nextCard++;
    draft.reply={cardId:card.id,revision:1,phase:'waiting'};
  })).toBe(true);
  return card;
}
describe('소이작도 메타 판독 및 버전',()=>{
  it('높은 schema는 읽기 전용, 빈 기록은 삭제 세대 상속',()=>{
    expect(decodeSoijak({schema:3,generation:7},7).writable).toBe(false);
    expect(decodeSoijak(undefined,7).memory).toEqual(emptySoijak(7));
  });
  it('손상된 한 획만 제외하고 잘못된 전시와 그림을 복구',()=>{
    const m=emptySoijak(); m.nextCard=2;
    const c=blankCard('s1');
    const raw={...m,cards:[{...c,A:{...c.A,source:{kind:'alien'}, strokes:[{color:'ink',width:3,points:[[2,3]]},{color:'ink',width:3,points:[[1,-1]]}]}}],
      placements:{rack:{cardId:'s9',face:'cover',clip:'left'},cabin:null}};
    const d=decodeSoijak(raw).memory;
    expect(d.cards[0].A.source).toEqual({kind:'sketch',art:'horizon'});
    expect(d.cards[0].A.strokes).toHaveLength(1);
    expect(d.placements.rack).toBeNull();
  });
  it('비정상 새 기록은 조용히 축약해 저장하지 않음',()=>{
    const m=emptySoijak(), x=cloneSoijak(m);
    const c=blankCard('s1'); c.caption='a'.repeat(33); x.cards.push(c);x.nextCard++;
    expect(mergeSoijak(m,m,x)).toBeNull();
  });
  it('카드 12개 제한 및 동일 저장 시 version 불변',async()=>{
    const j=await journal();
    for(let i=0;i<12;i++) await addCard(j);
    const base=j.soijakMemory;
    expect(await j.updateSoijak(base,d=>{d.cards.push(blankCard('s13'));d.nextCard++;})).toBe(false);
    expect(await j.updateSoijak(base,()=>{})).toBe(true);
    expect(j.soijakMemory.version).toBe(base.version);
    expect(await j.updateSoijak(base,d=>{d.cards[0].caption='수정';d.cards[0].revision++;})).toBe(true);
    expect(j.soijakMemory.cards).toHaveLength(12);
  });
});
describe('공용 사진·소이작도 CAS',()=>{
  it('태그가 맞는 같은 카드 양면은 한 장으로 집계하고 두 섬의 전시를 함께 복구',async()=>{
    const store=new MemoryStore(), j=await journal(store);
    await j.addPhoto(photo());
    const first=j.album[0], card=await addCard(j,true);
    await j.updateIjak({display:makeDisplay(first)});
    expect(await j.updateSoijak(j.soijakMemory,d=>{
      d.placements.rack={cardId:card.id,face:'A',clip:'left'};
      d.placements.cabin={cardId:card.id,face:'cover'};
    })).toBe(true);
    for(let i=1;i<60;i++) await j.addPhoto(photo());
    const before=j.soijakMemory, plan=j.photoPlan(photo());
    expect(plan).toMatchObject({mode:'evict',cards:1,rack:true,cabin:true,ijak:true});
    expect((await j.addPhoto(photo())).status).toBe('full');
    expect(j.soijakMemory).toEqual(before);
    expect((await j.addPhoto(photo(),{dropOldest:true,plan})).status).toBe('added');
    const c=j.soijakMemory.cards[0];
    expect(c.A.source).toEqual({kind:'sketch',art:'horizon'});
    expect(c.B.source).toEqual({kind:'sketch',art:'sandbar'});
    expect(c.A.strokes).toEqual(card.A.strokes);
    expect(c.caption).toBe(card.caption);
    expect(c.revision).toBe(1);
    expect(j.ijakMemory.display.left.kind).toBe('sketch');
    expect((await journal(store)).soijakMemory).toEqual(j.soijakMemory);
  });
  it('승인 중 다른 탭 전시 변경 또는 사진 교체를 감지하고 새 승인 없이 지우지 않음',async()=>{
    const store=new MemoryStore(), a=await journal(store);
    await a.addPhoto(photo('low','soijak-lookout'));
    await addCard(a);
    expect(await a.updateSoijak(a.soijakMemory,d=>{d.cards[0].A.source={kind:'slot',vp:'soijak-lookout',slot:'low'};d.cards[0].revision++;d.reply={cardId:'s1',revision:2,phase:'waiting'};})).toBe(true);
    const plan=a.photoPlan(photo('low','soijak-lookout')), b=await journal(store);
    expect(await b.updateSoijak(b.soijakMemory,d=>{d.placements.rack={cardId:'s1',face:'cover',clip:'right'};})).toBe(true);
    const stale=await a.addPhoto(photo('low','soijak-lookout'),{plan});
    expect(stale.status).toBe('cancelled');
    expect(a.photos[0].seq).toBe(1);
    const current=a.photoPlan(photo('low','soijak-lookout'));
    expect(current.rack).toBe(true);
    expect((await a.addPhoto(photo('low','soijak-lookout'),{plan:current})).status).toBe('added');
    expect(a.soijakMemory.cards[0].A.source.kind).toBe('slot');
  });
  it('다른 탭의 무관한 편지 읽음과 카드 편집을 병합하고 같은 카드 충돌을 거절',async()=>{
    const store=new MemoryStore(), a=await journal(store);
    await addCard(a);
    expect(await a.updateSoijak(a.soijakMemory,d=>{d.reply!.phase='away';})).toBe(true);
    expect(await a.updateSoijak(a.soijakMemory,d=>{const result=deliverReply(d,{kind:'answer',generation:0,cardId:'s1',revision:1});if(!result)return false;Object.assign(d,result);})).toBe(true);
    const b=await journal(store), c=await journal(store);
    expect(await b.updateSoijak(b.soijakMemory,d=>{d.letters[0].read=true;})).toBe(true);
    expect(await a.updateSoijak(a.soijakMemory,d=>{d.cards[0].caption='다른 글';d.cards[0].revision++;d.reply={cardId:'s1',revision:2,phase:'waiting'};})).toBe(true);
    expect(await c.updateSoijak(c.soijakMemory,d=>{d.cards[0].caption='충돌';d.cards[0].revision++;d.reply={cardId:'s1',revision:2,phase:'waiting'};})).toBe(false);
    const saved=await journal(store);
    expect(saved.soijakMemory.letters[0].read).toBe(true);
    expect(saved.soijakMemory.cards[0].caption).toBe('다른 글');
  });
  it('공용 삭제 세대가 이전 사진/카드 쓰기 복원을 막음',async()=>{
    const store=new MemoryStore(), a=await journal(store);
    await addCard(a);
    const b=await journal(store), base=b.soijakMemory;
    expect(await a.clearAll()).toBe(true);
    expect(await b.updateSoijak(base,d=>{d.cards[0].caption='늦은 저장';d.cards[0].revision++;d.reply={cardId:'s1',revision:2,phase:'waiting'};})).toBe(false);
    expect((await journal(store)).soijakMemory).toEqual(emptySoijak(1));
  });
  it('동일한 두 탭 배달은 편지와 확정 도장을 한 번만 발행한다',async()=>{
    const store=new MemoryStore(), a=await journal(store);
    await addCard(a);
    expect(await a.updateSoijak(a.soijakMemory,d=>{d.reply!.phase='away';})).toBe(true);
    const b=await journal(store), req={kind:'answer' as const,generation:0,cardId:'s1',revision:1};
    const answers=await Promise.all([a,b].map(j=>j.updateSoijak(j.soijakMemory,d=>{
      const next=deliverReply(d,req);if(!next)return false;Object.assign(d,next);
    })));
    expect(answers.filter(Boolean)).toHaveLength(1);
    const saved=await journal(store);
    expect(saved.soijakMemory.letters).toHaveLength(1);
    expect(saved.soijakMemory.cards[0].answeredRevision).toBe(1);
  });
  it('기존 태그 없는 사진 고정과 실제 사라진 참조만 복구',async()=>{
    const store=new MemoryStore();
    await store.putPhoto({...photo(),id:'p1',seq:1});
    const a=await journal(store);
    expect(a.photos[0].displayTag).toBeUndefined();
    await addCard(a,true);
    expect((await store.load()).photos[0].displayTag).toMatch(/^[0-9a-f]{32}$/);
    await store.deletePhoto('p1');
    await store.putPhoto({...photo(),id:'p1',seq:1,displayTag:'a'.repeat(32)});
    const b=await journal(store);
    expect(b.soijakMemory.cards[0].A.source).toEqual({kind:'sketch',art:'horizon'});
    expect(b.soijakMemory.cards[0].revision).toBe(1);
  });
  it('전체 삭제가 실패하면 실제 남아 있는 확정본을 다시 읽고 복원한다',async()=>{
    class Blocked extends MemoryStore { override async clear():Promise<IjakMemory>{throw Error('blocked');} }
    const a=await journal(new Blocked());
    await a.addPhoto(photo());
    await addCard(a,true);
    const previous=a.soijakMemory;
    expect(await a.clearAll()).toBe(false);
    expect(a.soijakMemory).toEqual(previous);
    expect(a.count()).toBe(1);
  });
  it('미래 schema 읽기 전용이면 소이작도 내용 쓰기는 거절한다',async()=>{
    class Future extends MemoryStore {
      override async load():Promise<Saved>{return {...await super.load(),soijak:{schema:2,generation:0,version:7}};}
    }
    const a=await journal(new Future());
    expect(a.soijakReadonly).toBe(true);
    expect(await a.updateSoijak(a.soijakMemory,d=>{d.metMinseo=true;})).toBe(false);
  });
  it('받은 편지는 읽기 전 삭제 불가, 읽고 제거해도 답장 재발행 불가',async()=>{
    const a=await journal();
    await addCard(a);
    await a.updateSoijak(a.soijakMemory,d=>{d.reply!.phase='away';});
    const req={kind:'answer' as const,generation:0,cardId:'s1',revision:1};
    expect(await a.updateSoijak(a.soijakMemory,d=>{Object.assign(d,deliverReply(d,req));})).toBe(true);
    expect(await a.updateSoijak(a.soijakMemory,d=>{d.letters=[];})).toBe(false);
    expect(await a.updateSoijak(a.soijakMemory,d=>{Object.assign(d,readLetter(d,'s1-r1'));})).toBe(true);
    expect(await a.updateSoijak(a.soijakMemory,d=>{Object.assign(d,removeReadLetter(d,'s1-r1'));})).toBe(true);
    expect(a.soijakMemory.letters).toHaveLength(0);
    expect(a.soijakMemory.cards[0].answeredRevision).toBe(1);
    expect(deliverReply(a.soijakMemory,req)).toBeNull();
  });

  it('구버전 중복 관측칸은 최신 사진을 보여주고 다음 촬영에서 같은 칸만 원자적으로 교체',async()=>{
    const store=new MemoryStore(), p=photo('low','soijak-lookout');
    await store.putPhoto({...p,id:'p1',seq:1});
    await store.putPhoto({...p,id:'p2',seq:2});
    const a=await journal(store);
    expect(a.pair('soijak-lookout').low?.seq).toBe(2);
    const plan=a.photoPlan(p);
    expect(plan.remove).toEqual(['p1','p2']);
    expect((await a.addPhoto(p,{plan})).status).toBe('added');
    expect((await store.load()).photos.map(x=>x.seq)).toEqual([3]);
  });

});
