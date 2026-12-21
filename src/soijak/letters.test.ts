import { describe, expect, it } from 'vitest';
import { blankCard, emptySoijak, type Letter, type SoijakMemory } from './memory';
import {
  claimIntro, deliverReply, letterLink, letterList, LETTER_CAPACITY, letterTemplate,
  markAway, readLetter, removeReadLetter, unreadLetterCount, type PhotoEvidence,
} from './letters';
import type { VisitRequest } from './visit';

const base: SoijakMemory = {
  ...emptySoijak(1), nextCard: 2, cards: [blankCard('s1')],
  reply: { phase: 'away', cardId: 's1', revision: 1 },
};
const req: VisitRequest = { kind: 'answer', generation: 1, cardId: 's1', revision: 1 };
const letter = (id: string, read = false): Letter => ({
  id: `${id}-r1`, cardId: id, revision: 1, template: 'boat', bookmark: 'boat', read,
});
const low: PhotoEvidence = { id: 'p1', seq: 1, vp: 'soijak-lookout', slot: 'low', poseVersion: 'soijak-v1', displayTag: '1' };
const high: PhotoEvidence = { ...low, id: 'p2', seq: 2, slot: 'high', displayTag: '2' };
const sea: PhotoEvidence = { ...high, id: 'p3', seq: 3, vp: 'buoy-keunpulan', displayTag: '3' };

describe('우체통 원자 연산 (Q29~31)', () => {
  it('도장·편지·완료가 동시에 바뀌고 같은 발행은 재실행할 수 없음', () => {
    const m = deliverReply(base, req)!;
    expect(m.cards[0].answeredRevision).toBe(1);
    expect(m.reply?.phase).toBe('delivered');
    expect(m.letters).toEqual([letter('s1')]);
    expect(base.cards[0].answeredRevision).toBeNull();
    expect(base.letters).toHaveLength(0);
    expect(m.placements).toEqual(base.placements);
    expect(deliverReply(m, req)).toBeNull();
    expect(deliverReply({ ...m, letters: [], reply: base.reply }, req)).toBeNull();
    expect(deliverReply({ ...base, letters: [letter('s1')] }, req)).toBeNull();
    expect(deliverReply({ ...base, generation: 2 }, req)).toBeNull();
    expect(deliverReply({ ...base, cards: [blankCard('s2')] }, req)).toBeNull();
    expect(deliverReply({ ...base, cards: [{ ...blankCard('s1'), revision: 2 }] }, req)).toBeNull();
  });
  it('실제 관측 메타로만 네 주제를 고르고 잘못된 고정 표식/구도에는 겹치기를 약속하지 않음', () => {
    const c = blankCard('s1'); c.bookmark = 'pine';
    c.A.source = { kind: 'slot', vp: 'soijak-lookout', slot: 'low' };
    c.B.source = { kind: 'slot', vp: 'soijak-lookout', slot: 'high' };
    expect(letterTemplate(c)).toBe('pine');
    expect(letterTemplate(c, [low, high])).toBe('two_tides');
    expect(letterTemplate(c, [low, { ...high, poseVersion: undefined }])).toBe('pine');
    c.B.source = { kind: 'pinned', id: 'p3', tag: '3' };
    expect(letterTemplate(c, [sea, low])).toBe('two_views');
    c.B.source.tag = 'wrong';
    expect(letterTemplate(c, [sea, low])).toBe('pine');
    c.bookmark = 'boat';
    expect(letterTemplate(c, [sea, low])).toBe('boat');
  });
  it('본문 열기와 읽음 분리, 읽음/소개/삭제는 한 번만', () => {
    const m = deliverReply(base, req)!;
    expect(unreadLetterCount(m)).toBe(1);
    const intro = claimIntro(m, 's1-r1')!;
    expect(intro.letters[0].read).toBe(false);
    expect(intro.letters[0].introSeen).toBe(true);
    expect(claimIntro(intro, 's1-r1')).toBeNull();
    expect(removeReadLetter(intro, 's1-r1')).toBeNull();
    const read = readLetter(intro, 's1-r1')!;
    expect(unreadLetterCount(read)).toBe(0);
    expect(readLetter(read, 's1-r1')).toBeNull();
    expect(removeReadLetter(read, 's1-r1')?.letters).toHaveLength(0);
  });
  it('24통+대기 1통, 다음 대상 away 허용, 대기 이동만으로 신규 발행 없음', () => {
    const full = { ...base, letters: Array.from({ length: LETTER_CAPACITY }, (_, i) => letter('s'+(i+2), i===0)) };
    const delivered = deliverReply(full, req)!;
    expect(delivered.letters).toHaveLength(LETTER_CAPACITY);
    expect(delivered.pendingLetter).toEqual(letter('s1'));
    const newer: SoijakMemory = { ...delivered, cards: [blankCard('s30'), ...delivered.cards], reply: { cardId: 's30', revision: 1, phase: 'waiting' } };
    const away = markAway(newer, { ...req, kind: 'away', cardId: 's30' })!;
    expect(deliverReply(away, { ...req, cardId: 's30' })).toBeNull();
    const room = removeReadLetter(away, 's2-r1')!;
    expect(room.pendingLetter).toBeNull();
    expect(room.letters.at(-1)).toEqual(letter('s1'));
    expect(room.reply?.phase).toBe('away');
    const delivered2 = deliverReply(room, { ...req, cardId: 's30' })!;
    expect(delivered2.pendingLetter).toEqual(letter('s30'));
    expect(delivered2.letters).toHaveLength(LETTER_CAPACITY);
  });
  it('목록 미개봉 먼저 같은 그룹 최신순, 원본 변경/삭제와 편지 분리', () => {
    const m = { ...base, letters: [letter('s1'), letter('s2', true), letter('s3'), letter('s4', true)] };
    expect(letterList(m).map(l => l.cardId)).toEqual(['s3','s1','s4','s2']);
    expect(letterLink(m,m.letters[0]).label).toBe('뒷면 보기');
    expect(letterLink({ ...m, cards: [{ ...m.cards[0], revision: 2 }] }, m.letters[0]).label).toBe('지금 엽서 보기');
    expect(letterLink({ ...m, cards: [] }, m.letters[0])).toEqual({card:null,label:'편지만 읽기'});
  });
});
