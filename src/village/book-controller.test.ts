import {describe,expect,it,vi} from 'vitest';
import type {IjakLayout} from '../ijak/layout';
import type {Placements} from '../ijak/residents';
import {Journal} from '../journal/journal';
import {MemoryStore} from '../journal/store';
import {StampBook} from '../journal/stamps';
import type {VillageAction} from '../journal/record-box';
import type {PlaySession} from '../play/session';
import {BookController,bookEntries,bookHtml, type BookFlags} from './book';

const all={book:true,board:true,tides:true,look:true,asks:true,tunes:true};
const layout={zones:{music:{x:0,z:0,radius:5}}} as IjakLayout;
const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
const stamp={title:'가락',clock:'12:01',level:1};
const haneul={x:50,z:20,y:6,yaw:0,visible:true,activity:'binoculars',station:'haneulFallback'} as const;
async function visit(store=new MemoryStore(),flags:BookFlags=all){
  const journal=new Journal(store,new StampBook(),()=>{});
  await journal.init();
  const notify=vi.fn();
  const book=new BookController({journal,layout,flags,notify});
  const player={mode:'walk',at:{x:50,z:0},lv:2,walkSupport:{kind:'ground',y:6},warnOn:false};
  const tick=(frames=1,placed?:Placements,blocked=false)=>{
    for(let i=0;i<frames;i++)book.tick(player as unknown as PlaySession,.1,blocked,placed);
  };
  const event=async(action:VillageAction)=>expect((await journal.updateVillage(action)).ok).toBe(true);
  tick();await flush();
  return {store,journal,notify,book,player,tick,event};
}

describe('바다 수첩 기록과 저장',()=>{
  it('한 접속에서 실제 항해록 변경과 네 주민 관찰로 8항목 24칸을 채우고 다시 읽어도 늘지 않는다',async()=>{
    const {journal:j,book,store,player,tick,event}=await visit();
    for(const id of [1,3,4,7,8,10] as const)await event({type:'readNote',id});
    await event({type:'hearLine',id:'doyun-low'});
    await event({type:'observeLamp'});
    await event({type:'finishLamp',method:'interval'});
    for(const phase of ['low','high'] as const)await event({type:'observeLook',id:'k01',phase});
    await event({type:'observeLook',id:'k03'});
    await event({type:'hearTune',id:'soijak'});
    await event({type:'learnTune',id:'soijak'});
    await event({type:'carryTune',from:'soijak',to:'daeijak',stamp});
    for(const vp of ['buoy-keunpulan','seungbong-beach'])for(const slot of ['low','high'] as const){
      const photo=await j.addPhoto({vp,slot,blob:new Blob([vp]),clock:'12:00',level:slot==='low'?-3:3,t:2});
      expect(photo.status).toBe('added');
    }
    await j.answerQuiz({ok:false,pick:'한 번'});
    tick();await flush();
    expect(j.villageMemory.book.b05).toEqual({heard:'note:7',sure:'look:k03'});
    expect(j.villageMemory.book.b07).toEqual({heard:'note:4'});
    for(const pose of [
      {haneul},
      {doyun:{...haneul,station:'doyun',activity:'rope'}},
      {chorong:{...haneul,station:'chorong',activity:'point'}},
      {sol:{...haneul,station:'sol',activity:'crouch'}}
    ] as const){
      tick(10,pose);await flush();tick();await flush();
    }
    player.at.x=5;tick(2);await flush();tick();
    expect(j.villageMemory.book).toEqual({
      b01:{heard:'note:1',seen:'photo:buoy-keunpulan',sure:'pair:buoy-keunpulan'},
      b02:{heard:'note:10',seen:'look:k01',sure:'quiz'},
      b03:{heard:'line:doyun-low',seen:'look:k01',sure:'compare:k01'},
      b04:{heard:'note:3',seen:'lamp:seen',sure:'lamp:interval'},
      b05:{heard:'note:7',seen:'music',sure:'look:k03'},
      b06:{heard:'note:8',seen:'photo:seungbong-beach',sure:'pair:seungbong-beach'},
      b07:{heard:'note:4',seen:'resident:haneul',sure:'residents:all'},
      b08:{heard:'tune:soijak',seen:'learn:soijak',sure:'carry:soijak>daeijak'}
    });
    expect(bookEntries(j.villageMemory,all).filter(e=>e.complete)).toHaveLength(8);
    const saved=j.villageMemory;
    book.dispose();
    const off=await visit(store,{book:true});
    expect(bookEntries(off.journal.villageMemory,{book:true}).map(e=>[e.id,e.slots.length]))
      .toEqual([['b01',2],['b02',1],['b05',1],['b06',2]]);
    expect(bookHtml(off.journal.villageMemory,{book:false})).toBe('');
    off.book.dispose();
    const reloaded=await visit(store);
    await reloaded.journal.refreshIjak();reloaded.tick();await flush();reloaded.tick();
    expect(reloaded.journal.villageMemory).toEqual(saved);
    expect(reloaded.journal.unseen).toBe(0);
    expect(reloaded.notify).not.toHaveBeenCalled();
    reloaded.book.dispose();
  });
  it('N03 예정 자리와 잘못된 동작, 경고 전후에 나눈 1초를 제외하고 실제 대체 자리의 기록은 재접속해도 남긴다',async()=>{
    const {store,journal,book,tick}=await visit();
    tick(12);
    tick(12,{haneul:{...haneul,visible:false}});
    tick(12,{haneul:{...haneul,station:'forest'}});
    tick(12,{haneul:{...haneul,activity:'work'}});
    tick(12,{haneul:{...haneul,z:20.01}});
    tick(9,{haneul});tick(1,{haneul},true);tick(9,{haneul});
    await flush();
    expect(journal.villageMemory.residents).toEqual([]);
    tick(1,{haneul});await flush();tick();await flush();
    expect(journal.villageMemory.book.b07).toEqual({seen:'resident:haneul'});
    book.dispose();
    const reloaded=await visit(store);
    reloaded.tick(12,{haneul});await flush();
    expect(reloaded.journal.villageMemory.residents).toEqual(['haneul']);
    expect(reloaded.notify).not.toHaveBeenCalled();
    reloaded.book.dispose();
  });
  it('쪽지를 읽지 않고 입장해도 실제 음악 구역만 인정하고 경고가 끝날 때 한 번만 알린다',async()=>{
    const {journal:j,notify,book,player,tick,event}=await visit();
    player.at.x=5.01;tick(3);await flush();
    player.at.x=5;player.mode='boat';tick(2);player.mode='walk';
    player.walkSupport.kind='deck';tick(2);player.walkSupport.kind='ground';
    player.lv=7;tick(2);player.lv=2;tick(2,undefined,true);await flush();
    expect(j.villageMemory.book).toEqual({});
    await event({type:'observeLook',id:'k01',phase:'low'});
    await event({type:'observeLook',id:'k03'});
    // Tick between writes, so a completed music visit cannot notify separately.
    const save=j.onChange(()=>tick());
    tick();await flush();save();
    expect(j.villageMemory.book.b05).toEqual({seen:'music',sure:'look:k03'});
    player.warnOn=true;tick(5);
    expect(j.unseen).toBe(0);expect(notify).not.toHaveBeenCalled();
    player.warnOn=false;tick(3);await flush();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(j.unseen).toBe(1);expect(j.firstUnseenTab).toBe('notebook');
    j.markSeen();await j.refreshIjak();tick(5);await flush();tick();
    expect(j.unseen).toBe(0);expect(notify).toHaveBeenCalledTimes(1);
    book.dispose();
  });
  it('이미 있는 자료를 조용히 복원하고 지우기와 겹친 기록을 되살리지 않는다',async()=>{
    const off=await visit(new MemoryStore(),{...all,book:false});
    await off.event({type:'readNote',id:7});
    off.tick(12,{haneul});await flush();
    expect(off.journal.villageMemory.residents).toEqual([]);
    expect(off.journal.villageMemory.book).toEqual({});
    off.book.dispose();
    const {event,book,tick,notify,journal:j}=await visit(off.store);
    tick();
    expect(j.villageMemory.book.b05).toEqual({heard:'note:7'});
    expect(notify).not.toHaveBeenCalled();
    await event({type:'observeLook',id:'k01'});
    tick();
    expect(await j.clearAll()).toBe(true);
    await flush();await j.refreshIjak();tick();await flush();tick();
    expect(j.villageMemory.book).toEqual({});
    expect(j.unseen).toBe(0);expect(notify).not.toHaveBeenCalled();
    book.dispose();
  });
});
