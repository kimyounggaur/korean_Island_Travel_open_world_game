import { describe,it,expect } from 'vitest';
import { Journal } from '../journal/journal';
import { MemoryStore } from '../journal/store';
import { StampBook } from '../journal/stamps';
import { blankDraft,draftOf } from '../soijak/postcard';
import { saveCard,deleteCard } from '../soijak/cards';
import { availableSoijakCovers,displayedSoundCard,type SoundRecipe } from './memory';
import { cabinSource } from './cabin';

const recipe:SoundRecipe={audioVersion:1,seed:4,site:'N',focus:'pine',seaPct:60,tide:'mid',levelMm:1300,minuteOfDay:930,weather:'clear'};
describe('승봉도 선실의 뒷면 원본',()=>{
  it('기본 표지에는 뒷면을 만들지 않고 연결된 정확한 소이작 원본만 읽는다',async()=>{
    const j=new Journal(new MemoryStore(),new StampBook(),()=>{});await j.init();
    await j.updateSeungbong({type:'save',recipe});
    await j.updateSeungbong({type:'display',id:'sb1'});
    const displayed=()=>displayedSoundCard(j.seungbongMemory)!;
    expect(cabinSource(j,displayed()).back).toBeNull();
    const d=blankDraft();d.cover='B';
    await j.updateSoijak(j.soijakMemory,m=>{if(!saveCard(m,d,null,m.generation))return false;});
    const linked=availableSoijakCovers(j.soijakMemory)[0].ref;
    await j.updateSeungbong({type:'edit',id:'sb1',revision:1,cover:linked});
    const before=j.soijakMemory;
    const source=cabinSource(j,displayed());
    expect(source.back).toBe('A');expect(j.soijakMemory).toEqual(before);
    const old=before.cards[0],draft=draftOf(old);draft.cover='A';
    await j.updateSoijak(j.soijakMemory,m=>{if(!saveCard(m,draft,old,m.generation))return false;});
    expect(cabinSource(j,displayed())).toMatchObject({cover:{kind:'changed'},back:null});
    await j.updateSoijak(j.soijakMemory,m=>{if(!deleteCard(m,'s1'))return false;});
    expect(cabinSource(j,displayed())).toMatchObject({cover:{kind:'missing'},back:null});
    expect(j.seungbongMemory.cards[0].cover).toEqual(linked);
    expect(j.count()).toBe(0);
  });
});
