import { describe, expect, it, vi } from 'vitest';
import { ROLLBOOK_SECTIONS } from './rollbook-content';
import { CARD_IDS, FACTS } from './island-facts';
import { loadRegistry } from './island-registry';
import { loadChart } from './incheon-chart';
import { loadIslands } from './islands';
import { loadNeighbors } from './neighbors';
import neighborChart from '../../tests/fixtures/gimpo/chart.json';
import { buildSearchIndex, normalizeSearch, searchEntries } from './search-index';
import type { Journal } from '../journal/journal';
import type { ObsSpot } from '../photo/flow';
import { soijakFeatures, soijakCardAliases, soijakSpotAliases } from './soijak-content';

const registry = loadRegistry();
const chart = loadChart();
const islands = loadIslands();

describe('통합 검색 색인', () => {
  const index = buildSearchIndex(registry, chart, islands, null);

  it('섬 명부, 롤북, 섬 카드의 모든 항목을 고유 ID로 수록하고 개인 기록은 만들지 않는다', () => {
    const named = index.filter((entry) => entry.kind === 'island');
    expect(named).toHaveLength(registry.islands.length);
    expect(new Set(named.map((entry) => entry.id)).size).toBe(named.length);
    expect(index.filter((entry) => entry.kind === 'rollbook')).toHaveLength(ROLLBOOK_SECTIONS.flatMap((section) => section.cards).length + 3);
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

  it('소이작 새 안내를 기존 카드, 두 관측점, 롤북 네 카드로 색인하며 관측점 수를 늘리지 않는다', () => {
    const spots: ObsSpot[] = [
      { id: 'soijak-lookout', name: '소이작도 풀등전망대', type: 'post', x: 1, z: 2, lookX: 3, lookZ: 4 },
      { id: 'buoy-keunpulan', name: '큰풀안 앞 관측 부표', type: 'buoy', x: 1, z: 2, lookX: 3, lookZ: 4 },
    ];
    const entries = buildSearchIndex(registry, chart, islands, null, spots);
    for (const query of ['화실', '민서']) expect(searchEntries(entries, query, 'card').map(r => r.id)).toEqual(['soijak']);
    expect(searchEntries(entries, '두 물때', 'observation')[0]?.id).toBe('soijak-lookout');
    expect(searchEntries(entries, '두 시선', 'observation').map(r => r.id)).toEqual(['buoy-keunpulan']);
    expect(searchEntries(entries, '큰풀안', 'observation').map(r => r.id)).toEqual(['buoy-keunpulan']);
    expect(searchEntries(entries, '책갈피', 'rollbook')).toContainEqual(expect.objectContaining({ id: 'soijak-yard', section: 'soijak-remaster' }));
    expect(searchEntries(entries, '우체통', 'rollbook')).toContainEqual(expect.objectContaining({ id: 'soijak-mail', section: 'soijak-remaster' }));
    expect(entries.filter(r => r.kind === 'observation')).toHaveLength(2);
    expect(entries.filter(r => r.kind === 'island')).toHaveLength(197);
    expect(entries.filter(r => r.kind === 'card')).toHaveLength(CARD_IDS.length);
    expect(buildSearchIndex(registry, chart, islands, null).filter(r => r.kind === 'observation')).toHaveLength(0);
  });

  it('전체 비활성 시 새 장·별칭을 색인하지 않고 하위 비활성 시 조작별 별칭이 사라진다', async () => {
    const off = soijakFeatures({ VITE_SOIJAK_REMASTER: '0' });
    expect(soijakCardAliases(off)).toEqual([]);
    expect(soijakSpotAliases('soijak-lookout', off)).toEqual([]);
    expect(soijakSpotAliases('buoy-keunpulan', off)).toEqual([]);
    const partial = soijakCardAliases(soijakFeatures({ VITE_SOIJAK_EDITOR: '0', VITE_SOIJAK_MAIL: '0' })).join(' ');
    expect(partial).toContain('민서');
    expect(partial).not.toContain('책갈피');
    expect(partial).not.toContain('우체통');
    vi.stubEnv('VITE_SOIJAK_REMASTER', '0');
    vi.resetModules();
    try {
      const disabled = await import('./search-index');
      const rows = disabled.buildSearchIndex(registry, chart, islands, null);
      expect(rows.some(r => r.section === 'soijak-remaster')).toBe(false);
      expect(disabled.searchEntries(rows, '민서', 'card')).toHaveLength(0);
      expect(rows.filter(r => r.kind === 'island')).toHaveLength(197);
      expect(rows.some(r => r.kind === 'card' && r.id === 'soijak')).toBe(true);
    } finally { vi.unstubAllEnvs(); vi.resetModules(); }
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

describe('문갑도 선상 체험판 검색', () => {
  const build = (enabled: boolean, benchReplySeen = false, land = false) =>
    buildSearchIndex(registry, chart, islands, null, [], null, [], [], {enabled, benchReplySeen, land});
  it('일반 색인에서도 선상 안내를 찾되 개인 답례나 육상 안내는 만들지 않는다', () => {
    const original = buildSearchIndex(registry, chart, islands, null);
    expect(build(false, true, true)).toEqual(original);
    expect(original.filter(entry=>entry.section === 'mungap-garden').map(entry=>entry.id)).toEqual(['mungap-first-pot','mungap-share-bud','mungap-return']);
    expect(searchEntries(original, '모종', 'rollbook').some(entry=>entry.id==='mungap-share-bud')).toBe(true);
    expect(searchEntries(build(false,true,true), '빈 의자', 'journal')).toEqual([]);
    expect(searchEntries(original, '문갑도')[0]).toMatchObject({kind:'island',id:'287201010',hasPoint:true});
  });
  it('선상 체험에서도 설명 세 장과 섬 이름의 지도 결과를 유지한다', () => {
    const index = build(true);
    expect(index.filter(entry=>entry.section === 'mungap-garden').map(entry=>entry.id)).toEqual([
      'mungap-first-pot', 'mungap-share-bud', 'mungap-return',
    ]);
    expect(searchEntries(index, '문갑도')[0]).toMatchObject({kind:'island',id:'287201010'});
    for (const term of ['해당화', '꽃길', '모종', '옹기', '정원', '선물', '빈 의자']) {
      expect(searchEntries(index, term, 'rollbook').some(entry=>entry.section === 'mungap-garden'), term).toBe(true);
    }
    expect(searchEntries(index,'빈 의자','journal')).toEqual([]);
  });
  it('답례를 확인한 기록만 빈 의자 검색의 맨 앞에 나오고 육상 도움말은 별도 검증 뒤 열린다', () => {
    expect(searchEntries(build(true,true), '빈 의자')[0]).toMatchObject({
      kind:'journal', id:'mungap-bench-reply', mungapReply:true,
    });
    expect(build(true,false,true).filter(entry=>entry.section === 'mungap-garden')).toHaveLength(4);
  });
});

it('롤북과 같은 제공 조건으로 뱃사람 수첩과 해도·계류 도움말만 색인한다', () => {
  const entries = (available: boolean) => buildSearchIndex(registry, chart, islands, null, [], null, [], [], undefined,
    undefined, undefined, [], [], { seamarkAvailable: available, craftAvailable: available, mooringAvailable: available, residentsAvailable: false });
  const off = entries(false), on = entries(true);
  for (const [query, id] of [['내 자리 짚어 보기','local-map'], ['뱃사람 수첩','discovery-stamps'], ['그냥 두기','return-boat']]) {
    expect(searchEntries(off, query, 'rollbook')).toEqual([]);
    expect(searchEntries(on, query, 'rollbook').map(e => e.id)).toEqual([id]);
  }
  expect(searchEntries(on, '매듭 배우기', 'rollbook')).toEqual([]);
});

describe('덕적군도 통합 선상판 검색', () => {
  const archipelago = {enabled:true, meok:true, shore:true, pottery:true, cabin:true, music:true};
  const build = () => buildSearchIndex(registry,chart,islands,null,[],null,[],[],{enabled:true,archipelago});
  it('설계서의 일곱 장과 모든 예시 키워드를 조작 안내로만 찾는다', () => {
    const rows = build();
    expect(rows.filter(r => r.section?.startsWith('arch-'))).toHaveLength(8);
    const examples = [
      ['arch-meok','먹도','검은 섬','먹빛','윤곽'],
      ['arch-shore','소야도','물결','물때','도감'],
      ['arch-pot','문갑도','화분','해당화','모종'],
      ['arch-harbor','덕적도','도윤','깃발'],
      ['arch-drawers','문갑','전시','기념품'],
      ['arch-music','음악','귀항곡','무음'],
      ['arch-crossings','덕적소야교','갓섬','물푸레섬'],
    ];
    for (const [section, ...words] of examples) for (const query of words) {
      expect(searchEntries(rows,query,'rollbook')).toContainEqual(expect.objectContaining({kind:'rollbook',section}));
    }
    expect(rows.filter(r => r.kind === 'journal')).toHaveLength(0);
    expect(searchEntries(rows,'먹도','journal')).toEqual([]);
    expect(searchEntries(rows,'빈 의자','journal')).toEqual([]);
    expect(rows.filter(r=>r.kind==='island')).toEqual(buildSearchIndex(registry,chart,islands,null).filter(r=>r.kind==='island'));
  });
  it('전체 끔은 안내를 추가하지 않고 하위 기능 끔도 허위 조작·개인 자료를 검색에 넣지 않는다', () => {
    const off = buildSearchIndex(registry,chart,islands,null,[],null,[],[],{enabled:true,archipelago:{...archipelago,enabled:false}});
    expect(off.some(r=>r.section?.startsWith('arch-'))).toBe(false);
    const partial = buildSearchIndex(registry,chart,islands,null,[],null,[],[],{enabled:true,archipelago:{enabled:true}});
    for (const query of ['담은 그림 보기','이전 그림과 비교','귀항곡 듣기']) expect(searchEntries(partial, query, 'rollbook').filter(r=>r.section?.startsWith('arch-'))).toEqual([]);
    const seen = buildSearchIndex(registry,chart,islands,null,[],null,[],[],{enabled:true,archipelago,benchReplySeen:true});
    expect(searchEntries(seen,'빈 의자','journal').map(r=>r.id)).toEqual(['mungap-bench-reply']);
  });
});

it('통합판 육상 도움말은 검증된 게임 창작 동선이 열릴 때에만 안내한다',()=>{
  const index=(flags:{landDeokjeok?:boolean;landSoya?:boolean;landMungap?:boolean})=>buildSearchIndex(registry,chart,islands,null,[],null,[],[],{enabled:true,archipelago:{enabled:true,...flags}});
  const open=index({landDeokjeok:true,landSoya:true,landMungap:true});
  const closed=index({});
  for(const [section,phrase] of [['arch-harbor','도윤 공방'],['arch-shore','별빛 관측 장소'],['arch-pot','문갑도 창작 잔교']]){
    expect(open.some(e=>e.section===section&&e.text.includes(phrase))).toBe(true);
    expect(closed.some(e=>e.section===section&&e.text.includes(phrase))).toBe(false);
  }
});


describe('선미도 개발판 롤북',()=>{
  it('선미도 안내 다섯 장을 활성 조건에서만 색인하며 개인 기록으로 만들지 않는다',()=>{
    const base={enabled:true,meok:true,shore:true};
    const on=buildSearchIndex(registry,chart,islands,null,[],null,[],[],{enabled:true,archipelago:{...base,seonmi:true}});
    const off=buildSearchIndex(registry,chart,islands,null,[],null,[],[],{enabled:true,archipelago:{...base,seonmi:false}});
    expect(on.filter(r=>r.section==='seonmi-theater')).toHaveLength(5);
    expect(off.filter(r=>r.section==='seonmi-theater')).toHaveLength(0);
    for(const keyword of ['선미도','등대','망원경','그림자극','모카','열두 박','오르골','별 그림','두리'])
      expect(searchEntries(on,keyword,'rollbook')).toContainEqual(expect.objectContaining({kind:'rollbook',section:'seonmi-theater'}));
    expect(on.filter(r=>r.kind==='journal')).toHaveLength(0);
  });
});
