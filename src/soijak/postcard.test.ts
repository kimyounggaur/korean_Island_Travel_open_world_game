import { describe,expect,it } from 'vitest';
import { blankDraft,captionLength,draftOf,fitPhoto,normalizeCaption,photoSourceKey,resolvePhotoSource,sourceForPhoto } from './postcard';
import { blankCard,cleanCaption } from './memory';
import type { PhotoView } from '../journal/journal';
function photo(id:string,vp:string,slot:PhotoView['slot'],seq:number):PhotoView{
  return {id,vp,slot,seq,clock:'08:05',level:0,t:0,blob:new Blob(),url:'blob:'+seq};
}
describe('postcard document',()=>{
  it('starts with a pair of independent drawings and can edit a deep clone',()=>{
    const card=blankCard('s1'),draft=draftOf(card);
    expect(draft).toEqual(blankDraft());
    draft.A.strokes.push({color:'ink',width:3,points:[[10,10]]});expect(card.A.strokes).toEqual([]);
    expect(draft.B.strokes).toEqual([]);
  });
  it('fits all photo pixels, never crops non-4:3 photographs',()=>{
    expect(fitPhoto(960,720)).toEqual([0,0,960,720]);
    expect(fitPhoto(1920,720)).toEqual([0,180,960,360]);
    expect(fitPhoto(720,960)).toEqual([210,0,540,720]);
  });
  it('normalizes IME/graphemes and CRLF with the persisted caption rule',()=>{
    const caption='한글👩‍👧 <좋아요>\r\n오늘\n다음';
    expect(normalizeCaption(caption)).toBe('한글👩‍👧 <좋아요>\n오늘');
    const repeated='👩‍👧'.repeat(31)+'\n한글';
    expect(captionLength(normalizeCaption(repeated))).toBe(32);
    expect(normalizeCaption(repeated)).toBe(cleanCaption(repeated));
  });
  it('keeps lookout references live, but album pins use both ID and tag',()=>{
    const lookout=photo('p1','soijak-lookout','low',1),lot=sourceForPhoto(lookout);
    const p2=photo('p2','soijak-lookout','low',2);
    expect(resolvePhotoSource(lot,[p2])).toEqual(p2);
    expect(photoSourceKey(lot,[lookout])).not.toBe(photoSourceKey(lot,[p2]));
    const album=photo('p3','','free',3),pin=sourceForPhoto(album);
    expect(pin.kind).toBe('pinned');expect(resolvePhotoSource(pin,[album])).toEqual(album);
    expect(resolvePhotoSource(pin,[{...album}])).toBeNull();
    expect(resolvePhotoSource(pin,[])).toBeNull();
  });
});
