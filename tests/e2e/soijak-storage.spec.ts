import { expect, test } from '@playwright/test';

test('소이작도 IDB 양쪽 탭: 원자적 사진 교체·편지 중복 방지·공용 삭제 세대', async ({page})=>{
  await page.route('**/soijak-store-probe',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><title>소이작도 기록 시험</title>'}));
  await page.goto('/soijak-store-probe');
  const result=await page.evaluate(async()=>{
    const p='/src/journal/store.ts',j='/src/journal/journal.ts',s='/src/journal/stamps.ts',m='/src/soijak/memory.ts',
      e='/src/ijak/exhibit.ts',l='/src/soijak/letters.ts';
    const {openJournalStore}=await import(p) as typeof import('../../src/journal/store');
    const {Journal}=await import(j) as typeof import('../../src/journal/journal');
    const {StampBook}=await import(s) as typeof import('../../src/journal/stamps');
    const {blankCard}=await import(m) as typeof import('../../src/soijak/memory');
    const {pinPhoto,makeDisplay}=await import(e) as typeof import('../../src/ijak/exhibit');
    const {deliverReply}=await import(l) as typeof import('../../src/soijak/letters');
    const store=await openJournalStore(), otherStore=await openJournalStore();
    const a=new Journal(store,new StampBook(),()=>{}), b=new Journal(otherStore,new StampBook(),()=>{});
    await a.init();
    const inp={vp:'seungbong-beach',slot:'low' as const,blob:new Blob(['old'],{type:'image/jpeg'}),clock:'12:00',level:-3,t:6};
    await a.addPhoto(inp);
    const original=a.photos[0], pin=pinPhoto(original);
    if(pin.kind!=='pinned')throw Error('pin');
    const card=blankCard('s1');
    card.A.source=pin;card.B.source=pin;
    card.caption='오늘은 바람이 먼저 왔다';
    card.A.strokes=[{color:'ink',width:3,points:[[10,20],[30,40]]}];
    const cardSaved=await a.updateSoijak(a.soijakMemory,d=>{d.cards.push(card);d.nextCard++;d.reply={cardId:'s1',revision:1,phase:'away'};});
    await a.updateIjak({display:makeDisplay(original)});
    await b.init();
    const plan=a.photoPlan(inp);
    const newExhibit=await b.updateSoijak(b.soijakMemory,d=>{d.placements.rack={cardId:'s1',face:'cover',clip:'right'};});
    const stale=await a.addPhoto(inp,{plan});
    await a.refreshIjak();
    const approved=a.photoPlan(inp);
    const broken=await a.addPhoto({...inp,blob:new Proxy(new Blob(['new'],{type:'image/jpeg'}),{})},{plan:approved});
    const rollback=(await store.load()).photos[0]?.displayTag===original.displayTag && a.photos[0].url===original.url;
    const good=await a.addPhoto({...inp,blob:new Blob(['new'],{type:'image/jpeg'})},{plan:approved});
    const repaired=a.soijakMemory.cards[0], repairedIjak=a.ijakMemory.display.left.kind;
    await b.refreshIjak();
    const req={kind:'answer' as const,generation:0,cardId:'s1',revision:1};
    const answers=await Promise.all([a,b].map(x=>x.updateSoijak(x.soijakMemory,d=>{
      const r=deliverReply(d,req,x.photos);if(!r)return false;Object.assign(d,r);
    })));
    await b.refreshIjak();
    const before=b.soijakMemory, cleared=await a.clearAll();
    const late=await b.updateSoijak(before,d=>{d.metMinseo=true;});
    const c=new Journal(await openJournalStore(),new StampBook(),()=>{});await c.init();
    return {kind:store.kind,cardSaved,newExhibit,stale:stale.status,broken:broken.status,rollback,good:good.status,
      repaired:[repaired.A.source,repaired.B.source],caption:repaired.caption,revision:repaired.revision,strokes:repaired.A.strokes.length,
      ij:good.status==='added'&&repairedIjak,answerCount:answers.filter(Boolean).length,
      letterCount:before.letters.length,cleared,late,remaining:c.photos.length,generation:c.soijakMemory.generation,cards:c.soijakMemory.cards.length};
  });
  expect(result).toMatchObject({kind:'idb',cardSaved:true,newExhibit:true,stale:'cancelled',broken:'cancelled',rollback:true,good:'added',
    repaired:[{kind:'sketch',art:'horizon'},{kind:'sketch',art:'sandbar'}],caption:'오늘은 바람이 먼저 왔다',revision:1,strokes:1,ij:'sketch',
    answerCount:1,letterCount:1,cleared:true,late:false,remaining:0,generation:1,cards:0});
});
