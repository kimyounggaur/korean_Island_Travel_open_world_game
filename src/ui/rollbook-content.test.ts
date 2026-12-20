import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROLLBOOK_SECTIONS } from '../data/rollbook-content';

describe('그림 롤북의 교육 내용과 삽화', () => {
  const cards = ROLLBOOK_SECTIONS.flatMap((section) => section.cards);
  const imageDir = resolve('public/rollbook');

  it('10개 장마다 설명 카드 3개씩, 총 30개이며 식별자와 파일명은 중복되지 않는다', () => {
    expect(ROLLBOOK_SECTIONS).toHaveLength(10);
    expect(cards).toHaveLength(30);
    expect(new Set(ROLLBOOK_SECTIONS.map((section) => section.id)).size).toBe(10);
    expect(new Set(cards.map((card) => card.id)).size).toBe(30);
    expect(new Set(cards.map((card) => card.image)).size).toBe(30);
    for (const section of ROLLBOOK_SECTIONS) {
      expect(section.title.trim()).not.toBe('');
      expect(section.summary.trim()).not.toBe('');
      expect(section.cards).toHaveLength(3);
      for (const card of section.cards) {
        expect(card.title.trim()).not.toBe('');
        expect(card.caption.trim()).not.toBe('');
        expect(card.body.trim().length).toBeGreaterThan(25);
        expect(card.alt.trim().length).toBeGreaterThan(9);
        expect(card.image).toMatch(/^[a-z][a-z-]*\.webp$/);
        // 통합 검색에서 카드 id를 파일명으로 찾아 해당 장의 정확한 위치로 이동한다.
        expect(card.image).toBe(`${card.id}.webp`);
      }
    }
  });

  it('김포 관찰 장과 기존 대이작도 장이 각각 세 카드와 고유 삽화를 유지한다', () => {
    const gimpo = ROLLBOOK_SECTIONS.find((section) => section.id === 'gimpo-observation');
    const ijak = ROLLBOOK_SECTIONS.find((section) => section.id === 'ijak-remaster');
    expect(gimpo?.cards.map((card) => card.id)).toEqual(['gimpo-find', 'gimpo-observe', 'gimpo-journal']);
    expect(gimpo?.cards.map((card) => card.image)).toEqual(['gimpo-find.webp', 'gimpo-observe.webp', 'gimpo-journal.webp']);
    expect(ijak?.cards.map((card) => card.id)).toEqual(['ijak-walk', 'ijak-music', 'ijak-exhibit']);
    const text = gimpo!.cards.map((card) => [card.title, card.caption, card.body, card.alt].join(' ')).join(' ');
    for (const name of ['김포', '부래도', '유도', '김포 독도', '형제섬', '백마도']) expect(text).toContain(name);
    expect(text).toContain('관찰');
  });

  it('모든 설명에 실제 WebP 삽화가 하나씩 있고 다른 그림 파일은 없다', () => {
    const expected = cards.map((card) => card.image).sort();
    const actual = readdirSync(imageDir).filter((path) => path.endsWith('.webp')).sort();
    expect(actual).toEqual(expected);
    for (const name of expected) {
      const data = readFileSync(resolve(imageDir, name));
      expect(data.byteLength, name).toBeGreaterThan(200);
      expect(data.subarray(0, 4).toString('ascii'), name).toBe('RIFF');
      expect(data.subarray(8, 12).toString('ascii'), name).toBe('WEBP');
    }
  });

  it('게임의 물때는 현실 여행의 판단 기준이 아니며 보호구역·현장 안내를 구분한다', () => {
    const content = cards.map((card) => card.body).join(' ');
    expect(content).toContain('실제 물때표');
    expect(content).toContain('현장 안내');
    expect(content).toContain('출입금지 구역');
    expect(content).toContain('해양보호구역');
    expect(content).toContain('현실의 통행 여부를 판단하는 데 쓰면 안 됩니다');
  });
});
