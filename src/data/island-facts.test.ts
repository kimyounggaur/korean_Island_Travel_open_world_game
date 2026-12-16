import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Places } from '../world/places';
import { CARD_IDS, EMPTY_TOUR, FACTS, GRADE, NOTES, PHOTO_CREDIT, REAL_DIFF, TOUR_SOURCE, isCardId, tideNote } from './island-facts';

describe('섬 카드의 고정 내용', () => {
  it('카드 다섯 곳 모두 이름, 등급, 낱말이 있다', () => {
    expect(CARD_IDS).toHaveLength(5);
    for (const id of CARD_IDS) {
      const f = FACTS[id];
      expect(f.id).toBe(id);
      expect(f.name.length).toBeGreaterThan(0);
      expect(f.keywords.length).toBeGreaterThan(0);
      expect([1, 3]).toContain(f.grade); // 이 게임에서 카드가 되는 곳은 ① 걷는 섬과 ③ 물때에 걷는 곳뿐
    }
  });

  it('등급 표시: 세 섬은 ①, 풀등과 목섬 바닷길은 ③(구상 발전안 7-1)', () => {
    for (const id of ['daeijak', 'soijak', 'seungbong'] as const) expect(GRADE[FACTS[id].grade].mark + GRADE[FACTS[id].grade].name).toBe('①걷는 섬');
    for (const id of ['pul-deung', 'mokseom-road'] as const) expect(GRADE[FACTS[id].grade].mark + GRADE[FACTS[id].grade].name).toBe('③물때에 걷는 곳');
  });

  it('안전·보호 문구는 설계서의 문장 그대로다', () => {
    expect(NOTES.protect).toBe('풀등 일대는 해양보호구역입니다. 생물과 모래를 가져가지 마세요.');
    expect(NOTES.tide).toBe('풀등은 썰물 때만 드러납니다. 물때를 확인하고, 안개가 끼면 일행과 떨어지지 마세요.');
    expect(tideNote('pul-deung')).toBe(NOTES.tide);
    expect(tideNote('mokseom-road')).toContain('목섬 바닷길은');
    expect(tideNote('mokseom-road')).not.toContain('풀등은');
    expect(NOTES.coast).toHaveLength(3);
  });

  it('③ 카드(물때에 걷는 곳)에는 해양경찰 요령이 모두 붙고, 풀등에는 보호구역 문구도 붙는다', () => {
    for (const id of ['pul-deung', 'mokseom-road'] as const) {
      expect(FACTS[id].notes).toContain('coast');
      expect(FACTS[id].notes).toContain('tide');
    }
    expect(FACTS['pul-deung'].notes).toContain('protect');
    expect(FACTS.daeijak.notes).toContain('protect'); // 풀등이 대이작도 앞바다에 있으므로
  });

  it('고지 문구', () => {
    expect(REAL_DIFF).toContain('실제와 다릅니다');
    expect(EMPTY_TOUR).toContain('아직 받지 않아');
    expect(PHOTO_CREDIT).toBe('사진: 한국관광공사 · 공공누리 제1유형');
    expect(TOUR_SOURCE).toBe('한국관광공사, 국문 관광정보 서비스');
  });

  it('카드 id 판별', () => {
    expect(isCardId('daeijak')).toBe(true);
    expect(isCardId('daeijakdo')).toBe(false);
    expect(isCardId(3)).toBe(false);
  });

  it('장소 파일의 카드 구역 id는 모두 카드 id이고, 카드마다 구역이 있다', () => {
    for (const f of ['ijak']) {
      const p = JSON.parse(readFileSync(`public/terrain/${f}.places.json`, 'utf8')) as Places;
      const ids = (p.cards ?? []).map((c) => c.id);
      for (const id of ids) expect(isCardId(id), id).toBe(true);
      for (const id of CARD_IDS) expect(ids, id).toContain(id);
    }
  });
});
