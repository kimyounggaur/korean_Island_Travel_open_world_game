import {describe,expect,it} from 'vitest';
import {blankCard,emptySoijak} from './memory';
import {draftOf,blankDraft} from './postcard';
import {saveCard,deleteCard,placeCard} from './cards';
describe('소이작도 작품 전시와 수정',()=>{
  it('allocates, saves identical content without restarting the reply; increments edited revision',()=>{
    const m=emptySoijak(),draft=blankDraft();draft.bookmark='pine';
    const first=saveCard(m,draft,null,0)!;
    expect(first.id).toBe('s1');expect(m.reply).toEqual({cardId:'s1',revision:1,phase:'waiting'});
    m.reply!.phase='away';
    expect(saveCard(m,draft,first,0)).toEqual(first);expect(m.reply!.phase).toBe('away');
    expect(placeCard(m,'rack',{cardId:first.id,face:'cover',clip:'right'})).toBe(true);
    expect(placeCard(m,'cabin',{cardId:first.id,face:'A'})).toBe(true);
    const second=saveCard(m,{...draft,cover:'B'},first,0)!;
    expect(second.revision).toBe(2);expect(m.reply!.phase).toBe('waiting');
    expect(m.placements.rack!.face).toBe('cover');expect(m.placements.cabin!.face).toBe('A');
    expect(saveCard(m,draft,first,0)).toBeNull();expect(saveCard(m,draft,second,1)).toBeNull();
    m.letters.push({id:'s1-r1',cardId:first.id,revision:1,template:'pine',bookmark:'pine',read:false});
    expect(deleteCard(m,first.id)).toBe(true);expect(m.placements).toEqual({rack:null,cabin:null});expect(m.reply).toBeNull();expect(m.letters).toHaveLength(1);
  });
  it('limits new cards but accepts edits',()=>{
    const m=emptySoijak();m.cards=Array.from({length:12},(_,i)=>blankCard('s'+(i+1)));m.nextCard=13;
    expect(saveCard(m,blankDraft(),null,0)).toBeNull();
    expect(saveCard(m,{...draftOf(m.cards[0]),caption:'바다'},m.cards[0],0)?.revision).toBe(2);
    expect(placeCard(m,'rack',{cardId:'s99',face:'A'})).toBe(false);
  });
});
