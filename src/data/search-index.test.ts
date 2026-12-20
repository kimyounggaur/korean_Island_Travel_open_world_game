import { describe, expect, it } from 'vitest';
import { ROLLBOOK_SECTIONS } from './rollbook-content';
import { CARD_IDS, FACTS } from './island-facts';
import { loadRegistry } from './island-registry';
import { loadChart } from './incheon-chart';
import { loadIslands } from './islands';
import { loadNeighbors } from './neighbors';
import neighborChart from '../../tests/fixtures/gimpo/chart.json';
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

  it('김포 관찰 롤북을 네 섬과 별칭으로 검색해 해당 장·카드를 찾는다', () => {
    for (const [query, card] of [
      ['김포', 'gimpo-find'],
      ['부래도', 'gimpo-observe'],
      ['유도', 'gimpo-observe'],
      ['저어새', 'gimpo-observe'],
      ['백마도', 'gimpo-observe'],
      ['형제섬', 'gimpo-journal'],
      ['독도', 'gimpo-journal'],
    ]) {
      expect(searchEntries(index, query, 'rollbook')).toContainEqual(expect.objectContaining({
        id: card, section: 'gimpo-observation', kind: 'rollbook',
      }));
    }
    expect(searchEntries(index, '대이작', 'rollbook').some((entry) => entry.section === 'ijak-remaster')).toBe(true);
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

describe('이웃 섬 검색', () => {
  const stories = loadNeighbors(undefined, { ...neighborChart, islands: [] });
  const index = buildSearchIndex(registry, chart, islands, null, [], null, [], stories);
  const ids = (query: string) => searchEntries(index, query, 'neighbor').map((row) => row.id);

  it('선착장과 김포 섬 검색을 함께 사용한다', () => {
    const pier = { id: 'ijak-pier', name: '대이작 선착장', cardId: 'daeijak', x0: 0, z0: 0, x1: 0, z1: 25, sides: [] };
    const combined = buildSearchIndex(registry, chart, islands, null, [], null, [pier], stories);
    expect(searchEntries(combined, '대이작 선착장', 'pier').map((row) => row.id)).toEqual(['ijak-pier']);
    expect(searchEntries(combined, '형제섬', 'neighbor').map((row) => row.id)).toEqual(['gp-dokdo']);
  });

  it('기존 여섯 인수와 빈 목록의 결과가 같고 인천의 197개 행과 정렬을 유지한다', () => {
    const legacy = buildSearchIndex(registry, chart, islands, null, [], null);
    expect(buildSearchIndex(registry, chart, islands, null, [], null, [])).toEqual(legacy);
    expect(index.filter((row) => row.kind !== 'neighbor')).toEqual(legacy);
    expect(index.filter((row) => row.kind === 'island')).toHaveLength(197);
    expect(ids('김포').sort()).toEqual(['gp-baengmado', 'gp-buraedo', 'gp-dokdo', 'gp-yudo']);
    expect(ids('   ')).toEqual([]);
  });

  it('김포 독도의 여러 이름과 띄어쓰기를 같은 ID로 찾으며 전달받은 이야기만 한 번씩 넣는다', () => {
    for (const query of ['김포 독도', '김포독도', '독도', '형제섬', '獨島', '지명 기록', '형제섬'.normalize('NFD')]) {
      expect(ids(query)).toEqual(['gp-dokdo']);
    }
    const subset = stories.filter((item) => item.id === 'gp-dokdo');
    const partial = buildSearchIndex(registry, chart, islands, null, [], null, [], [...subset, ...subset]);
    expect(partial.filter((entry) => entry.kind === 'neighbor')).toEqual([
      expect.objectContaining({ id: 'gp-dokdo', title: '김포 독도', description: '경기 김포 · 한강 · 지명 기록', hasPoint: false }),
    ]);
  });

  it('정확한 제목은 부분 일치보다 먼저 나오며 지역과 주제어도 검색된다', () => {
    const matches = searchEntries(index, '유도');
    expect(matches[0]).toMatchObject({ id: 'gp-yudo', title: '유도' });
    expect(matches.some((row) => row.kind === 'island' && row.title === '영종용유도')).toBe(true);
    expect(ids('저어새')).toEqual(['gp-yudo']);
    expect(ids('염하 갯벌')).toEqual(['gp-buraedo']);
    expect(ids('강변 쉼터')).toEqual(['gp-baengmado']);
  });

  it('위치 유무만 반영하고 정답·출처·좌표는 색인하지 않는다', () => {
    const withPoints = loadNeighbors(undefined, neighborChart);
    const mapped = buildSearchIndex(registry, chart, islands, null, [], null, [], withPoints);
    const rows = mapped.filter((row) => row.kind === 'neighbor');
    expect(rows).toHaveLength(4);
    expect(rows).toEqual(index.filter((row) => row.kind === 'neighbor').map((row) => ({ ...row, hasPoint: true })));
    for (const story of withPoints) {
      const text = rows.find((row) => row.id === story.id)!.text;
      for (const value of [story.id, story.answer, 'https://', ...story.sourceIds, ...story.at!.map(String)]) {
        expect(text).not.toContain(value);
      }
    }
  });
});
