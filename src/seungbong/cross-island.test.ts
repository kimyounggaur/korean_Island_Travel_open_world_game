import { describe, expect, it } from 'vitest';
import { Journal, MAX_PHOTOS } from '../journal/journal';
import { pinPhoto } from '../ijak/exhibit';
import { MemoryStore } from '../journal/store';
import { StampBook } from '../journal/stamps';
import { blankDraft, draftOf } from '../soijak/postcard';
import { deleteCard, saveCard } from '../soijak/cards';
import { blankCard, emptySoijak } from '../soijak/memory';
import {
  availableSoijakCovers, lookupSoijakCover, resolveSoijakCover, resolveSoundGreeting,
  soundDurationMs, type SoundRecipe,
} from './memory';
import { describeCover, coverSourceKey } from './cover';

const recipe: SoundRecipe = { audioVersion: 1, seed: 4, site: 'N', focus: 'pine',
  seaPct: 60, tide: 'mid', levelMm: 1300, minuteOfDay: 930, weather: 'clear' };

describe('승봉도 실제 교차 섬 그림·인사 연결', () => {
  it('같은 ID·세대의 정확한 개정만 읽고 다른 세대·중복 ID·손상된 표지를 거부한다', () => {
    const raw = emptySoijak(7);
    const card = blankCard('s1');
    card.cover = 'B';
    card.B.border = 'wave';
    raw.cards = [card];
    const [{ ref }] = availableSoijakCovers(raw);
    expect(ref).toEqual({ kind: 'soijak', cardId: 's1', revision: 1, generation: 7, face: 'cover' });
    expect(resolveSoijakCover(ref, raw)).toMatchObject({ id: 's1', cover: 'B', B: { border: 'wave' } });
    expect(availableSoijakCovers(raw, 8)).toEqual([]);
    expect(resolveSoijakCover(ref, { ...raw, generation: 8 })).toBeNull();
    expect(resolveSoijakCover(ref, { ...raw, cards: [card, card] })).toBeNull();
    expect(resolveSoijakCover(ref, { ...raw, cards: [{ ...card, cover: 'other' }] })).toBeNull();
    const changed = { ...raw, cards: [{ ...card, revision: 2, cover: 'A' }] };
    expect(resolveSoijakCover(ref, changed)).toBeNull();
    expect(lookupSoijakCover(ref, changed)).toMatchObject({ status: 'changed', choice: { ref: { revision: 2 } } });
  });

  it('저장한 표시 원본은 다른 섬 기록과 답례를 변경하지 않고, 바뀌면 새 선택 전까지 기본 그림으로 대체한다', async () => {
    const store = new MemoryStore();
    const j = new Journal(store, new StampBook(), () => {});
    await j.init();
    expect(await j.updateIjak({ greeting: { revision: 1, phase: 'waiting', keys: [1, 4], gapsMs: [0, 425] } })).toMatchObject({ ok: true });
    const d = blankDraft(); d.cover='B'; d.B.border='wave'; d.B.stickers.push({ type:'shell',x:1000,y:1000,scale:1,rotation:0 });
    expect(await j.updateSoijak(j.soijakMemory,m=>{ if(!saveCard(m,d,null,m.generation))return false; })).toBe(true);
    const source = j.soijakMemory;
    const greeting = j.ijakMemory;
    const [{ ref }] = availableSoijakCovers(source);
    const greetingRef = { generation: greeting.generation, revision: 1 };
    await j.updateSeungbong({ type: 'save', recipe });
    expect(await j.updateSeungbong({ type: 'edit', id: 'sb1', revision: 1, cover: ref, greetingRef })).toMatchObject({ ok: true });
    await j.updateSeungbong({ type: 'display', id: 'sb1' });
    const linked = j.seungbongMemory.cards[0];
    const cover = describeCover(linked.cover,j);
    expect(cover).toMatchObject({ kind:'soijak',card: { cover:'B',B: { border:'wave',stickers:d.B.stickers } } });
    expect(soundDurationMs(resolveSoundGreeting(linked.greetingRef,j.ijakMemory))).toBe(10725);
    expect(j.soijakMemory).toEqual(source);
    expect(j.ijakMemory).toEqual(greeting);

    // An unrelated source edit does not silently migrate the destination's immutable revision link.
    const before = j.soijakMemory.cards[0], improved = draftOf(before);
    improved.cover='A';
    expect(await j.updateSoijak(j.soijakMemory,m=>{ if(!saveCard(m,improved,before,m.generation))return false; })).toBe(true);
    expect(await j.updateIjak({ greeting: { revision: 2, phase: 'waiting', keys: [1, 5], gapsMs: [0, 600] } })).toMatchObject({ok:true});
    expect(j.seungbongMemory.cards[0]).toEqual(linked);
    expect(describeCover(ref,j)).toMatchObject({kind:'changed'});
    expect(resolveSoundGreeting(greetingRef,j.ijakMemory)).toBeNull();
    expect(soundDurationMs(resolveSoundGreeting(greetingRef,j.ijakMemory))).toBe(10000);
    // Keep existing references on an independent edit.
    expect(await j.updateSeungbong({type:'edit',id:linked.id,revision:linked.revision,handle:'wave'})).toMatchObject({ok:true});
    const next = j.seungbongMemory.cards[0];
    expect(next).toMatchObject({cover:ref,greetingRef,soundRevision:linked.soundRevision,phase:linked.phase});
    // Reject a stale new reference on a different card.
    await j.updateSeungbong({type:'save',recipe});
    expect(await j.updateSeungbong({type:'edit',id:'sb2',revision:1,cover:ref})).toMatchObject({ok:false,status:'invalid'});
    expect(await j.updateSeungbong({type:'edit',id:'sb2',revision:1,greetingRef})).toMatchObject({ok:false,status:'invalid'});

    const newer = availableSoijakCovers(j.soijakMemory)[0].ref;
    expect(await j.updateSeungbong({type:'edit',id:next.id,revision:next.revision,cover:newer,greetingRef:{generation:j.ijakMemory.generation,revision:2}})).toMatchObject({ok:true});
    expect(describeCover(newer,j)).toMatchObject({kind:'soijak',card:{cover:'A',revision:2}});
    expect(await j.updateSoijak(j.soijakMemory,m=>{if(!deleteCard(m,'s1'))return false;})).toBe(true);
    expect(describeCover(newer,j)).toMatchObject({kind:'missing'});
    const restored = new Journal(store,new StampBook(),()=>{}); await restored.init();
    expect(restored.seungbongMemory.cards[0].cover).toEqual(newer);
    expect(describeCover(newer,restored)).toMatchObject({kind:'missing'});
    await j.clearAll();
    expect(await j.updateSoijak(j.soijakMemory,m=>{if(!saveCard(m,blankDraft(),null,m.generation))return false;})).toBe(true);
    expect(availableSoijakCovers(j.soijakMemory)[0].ref.cardId).toBe('s1');
    expect(describeCover(ref,j)).toMatchObject({kind:'missing'});
  });

  it('관측 칸은 새 촬영을 따르고 고정 사진은 원본이 삭제되면 같은 칸의 다른 사진도 참조하지 않는다', async () => {
    const j=new Journal(new MemoryStore(),new StampBook(),()=>{}); await j.init();
    const photo=(slot:'free'|'low',t:number)=>({vp:'buoy',slot,blob:new Blob([String(t)]),clock:'12:00',level:-1,t});
    const free=await j.addPhoto(photo('free',1));
    if(free.status!=='added')throw Error('free photo');
    const pin=pinPhoto(free.photo);
    if(pin.kind!=='pinned')throw Error('pin');
    const low=await j.addPhoto(photo('low',2));
    if(low.status!=='added')throw Error('slot photo');
    const slot={kind:'slot',vp:'buoy',slot:'low'} as const;
    await j.updateSeungbong({type:'save',recipe});
    expect(await j.updateSeungbong({type:'edit',id:'sb1',revision:1,cover:pin})).toMatchObject({ok:true});
    await j.updateSeungbong({type:'save',recipe});
    expect(await j.updateSeungbong({type:'edit',id:'sb2',revision:1,cover:slot})).toMatchObject({ok:true});
    const initialKey=coverSourceKey(slot,j), fixedKey=coverSourceKey(pin,j);
    expect(j.count()).toBe(2);
    expect(describeCover(slot,j)).toMatchObject({kind:'photo',photo:{id:low.photo.id}});
    expect(describeCover(pin,j)).toMatchObject({kind:'photo',photo:{id:pin.id,displayTag:pin.tag}});
    const changed=await j.addPhoto(photo('low',3));
    if(changed.status!=='added')throw Error('replacement photo');
    expect(changed.replaced).toBe(true);
    expect(coverSourceKey(slot,j)).not.toBe(initialKey);
    expect(coverSourceKey(pin,j)).toBe(fixedKey);
    expect(describeCover(slot,j)).toMatchObject({kind:'photo',photo:{id:changed.photo.id}});
    expect(j.count()).toBe(2);
    for(let n=2;n<MAX_PHOTOS;n++)await j.addPhoto(photo('free',n+5));
    await j.addPhoto(photo('free',999),{dropOldest:true});
    expect(j.count()).toBe(MAX_PHOTOS);
    expect(describeCover(pin,j)).toMatchObject({kind:'missing'});
    expect(j.seungbongMemory.cards[0].cover).toEqual(pin);
    expect(describeCover(slot,j)).toMatchObject({kind:'photo',photo:{id:changed.photo.id}});
  });
});
