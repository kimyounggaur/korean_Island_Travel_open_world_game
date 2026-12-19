import { describe, expect, it } from 'vitest';
import { ROLLBOOK_SECTIONS } from './rollbook-content';
import { CARD_IDS, FACTS } from './island-facts';
import { loadRegistry } from './island-registry';
import { loadChart } from './incheon-chart';
import { loadIslands } from './islands';
import { buildSearchIndex, normalizeSearch, searchEntries } from './search-index';
import type { Journal } from '../journal/journal';

const registry = loadRegistry();
const chart = loadChart();
const islands = loadIslands();

describe('통합 검색 색인', () => {
  const index = buildSearchIndex(registry, chart, islands, null);

  it('섬 명부, 롤북, 섬 카드의 모든 항목을 고유 ID로 수록하고 개인 기록은 만들지 않는다', () => {
    const named = index.filter((entry) => entry.kind === 'island');
    expect(named).toHaveLength(registry.islands.length);
    expect(new Set(named.map((entry) => entry.id)).size).toBe(named.length);
    expect(index.filter((entry) => entry.kind === 'rollbook')).toHaveLength(ROLLBOOK_SECTIONS.flatMap((section) => section.cards).length);
    expect(index.filter((entry) => entry.kind === 'card').map((entry) => entry.id).sort()).toEqual([...CARD_IDS].sort());
    expect(index.filter((entry) => entry.kind === 'journal')).toHaveLength(0);
    for (const entry of named) expect(entry.hasPoint).toBe(chart.islands.some((point) => point.id === entry.id));
  });

  it('본문까지 찾고 공백·한글 유니코드 표현을 정규화하며 카테고리로 결과를 구분한다', () => {
    expect(normalizeSearch('  ＡBC  물때  ')).toBe('abc 물때');
    const plain = searchEntries(index, '물때', 'rollbook');
    const decomposed = searchEntries(index, '물때'.normalize('NFD'), 'rollbook');
    expect(plain.length).toBeGreaterThan(0);
    expect(decomposed).toEqual(plain);
    expect(plain.every((entry) => entry.kind === 'rollbook')).toBe(true);
    expect(searchEntries(index, '  ', 'all')).toEqual([]);
    expect(searchEntries(index, '검색불가능한낱말_74198')).toEqual([]);
    expect(searchEntries(index, '출입금지 구역', 'rollbook').some((entry) => entry.text.includes('출입금지 구역'))).toBe(true);
    expect(searchEntries(index, '대이작도', 'island').some((entry) => entry.title === '대이작도')).toBe(true);
    expect(searchEntries(index, FACTS['pul-deung'].name, 'card').length).toBeGreaterThan(0);
  });

  it('현재 권역의 선착장은 중복 없이 별칭으로 검색된다', () => {
    const piers = [
      {id:'ijak-pier',name:'대이작 선착장',cardId:'daeijak'},
      {id:'soijak-pier',name:'소이작 선착장',cardId:'soijak'},
      {id:'seungbong-pier',name:'승봉도 선착장',cardId:'seungbong'},
    ].map(p => ({ ...p,x0:0,z0:0,x1:0,z1:25,sides:[] }));
    const entries = buildSearchIndex(registry,chart,islands,null,[],null,[...piers,piers[0]]);
    for (const [q,id] of [['대이작 선착장','ijak-pier'],['대이작도 부두','ijak-pier'],['승봉 선착장','seungbong-pier'],['소이작 잔교','soijak-pier']]) {
      expect(searchEntries(entries,q,'pier').map(p=>p.id)).toEqual([id]);
    }
    expect(searchEntries(index,'선착장','pier')).toEqual([]);
  });

  it('새로 획득한 로컬 도장·사진만 색인하며 검색 결과에 Blob 또는 사진 원본을 넣지 않는다', () => {
    const journal = {
      stamps: { all: () => [{ id: 'stamp-x', title: '비밀 발견 도장', clock: '12:34', level: 0 }] },
      pairedIds: ['spot-a'],
      pair: () => ({ low: { id: 'photo-a', clock: '09:00', blob: new Blob(['private']) }, high: null }),
      album: [],
    } as unknown as Journal;
    const withJournal = buildSearchIndex(registry, chart, islands, journal);
    expect(searchEntries(withJournal, '비밀 발견', 'journal').map((entry) => entry.id)).toEqual(['stamp-x']);
    expect(searchEntries(withJournal, '썰물 사진', 'journal').map((entry) => entry.id)).toEqual(['photo-a']);
    expect(JSON.stringify(withJournal.filter((entry) => entry.kind === 'journal'))).not.toContain('private');
    expect(buildSearchIndex(registry, chart, islands, null).filter((entry) => entry.kind === 'journal')).toHaveLength(0);
  });
});
