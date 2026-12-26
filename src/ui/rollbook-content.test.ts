import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROLLBOOK_SECTIONS, rollbookSections, MUNGAP_ROLLBOOK_SECTION, getRollbookSections, isMungapOptIn, isDeokjeokTestEnabled } from '../data/rollbook-content';
import { soijakFeatures } from '../data/soijak-content';
import { enableGimpoObservation } from '../data/neighbors';
import { SOIJAK_FEATURES } from '../data/soijak-content';
import { SEAWAY_T } from './texts';
import { resolveSeungbongFeatures } from '../seungbong/features';

describe('그림 롤북의 교육 내용과 삽화', () => {
  const cards = ROLLBOOK_SECTIONS.flatMap((section) => section.cards);
  const imageDir = resolve('public/rollbook');

  it('기능 스위치별 장 및 그림 수를 유지하며 식별자와 파일명은 중복되지 않는다', () => {
    for (const [gimpo, soijak, chapters, images] of [[true, true, 11, 34], [true, false, 10, 30], [false, true, 10, 31], [false, false, 9, 27]] as const) {
      for (const sb of [false,true]) {
      const sections = rollbookSections(gimpo, soijakFeatures({ VITE_SOIJAK_REMASTER: soijak ? '1' : '0' }), false, sb);
      expect(sections).toHaveLength(chapters + Number(sb));
      expect(sections.flatMap(s => s.cards)).toHaveLength(images + 4 * Number(sb));
      expect(sections.some(s => s.id === 'soijak-remaster')).toBe(soijak);
      expect(sections.some(s => s.id === 'gimpo-observation')).toBe(gimpo);
      expect(sections.some(s => s.id === 'seungbong-remaster')).toBe(sb);
      }
    }
    expect(ROLLBOOK_SECTIONS).toHaveLength(9 + Number(resolveSeungbongFeatures(import.meta.env).harbor) + Number(enableGimpoObservation) + Number(SOIJAK_FEATURES.remaster) + 2 * Number(import.meta.env.DEV || import.meta.env.VITE_DEOKJEOK_TEST === '1'));
    expect(cards).toHaveLength(27 + 4 * Number(resolveSeungbongFeatures(import.meta.env).harbor) + 3 * Number(enableGimpoObservation) + 4 * Number(SOIJAK_FEATURES.remaster) + 6 * Number(import.meta.env.DEV || import.meta.env.VITE_DEOKJEOK_TEST === '1'));
    expect(new Set(ROLLBOOK_SECTIONS.map((section) => section.id)).size).toBe(ROLLBOOK_SECTIONS.length);
    expect(new Set(cards.map((card) => card.id)).size).toBe(cards.length);
    expect(new Set(cards.map((card) => card.image)).size).toBe(cards.length);
    for (const section of ROLLBOOK_SECTIONS) {
      expect(section.title.trim()).not.toBe('');
      expect(section.summary.trim()).not.toBe('');
      expect(section.cards).toHaveLength(['soijak-remaster','seungbong-remaster'].includes(section.id) ? 4 : 3);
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
    const all = rollbookSections(true, soijakFeatures({}));
    const gimpo = all.find((section) => section.id === 'gimpo-observation');
    const ijak = all.find((section) => section.id === 'ijak-remaster');
    expect(gimpo?.cards.map((card) => card.id)).toEqual(['gimpo-find', 'gimpo-observe', 'gimpo-journal']);
    expect(gimpo?.cards.map((card) => card.image)).toEqual(['gimpo-find.webp', 'gimpo-observe.webp', 'gimpo-journal.webp']);
    expect(ijak?.cards.map((card) => card.id)).toEqual(['ijak-walk', 'ijak-music', 'ijak-exhibit']);
    const text = gimpo!.cards.map((card) => [card.title, card.caption, card.body, card.alt].join(' ')).join(' ');
    for (const name of ['김포', '부래도', '유도', '김포 독도', '형제섬', '백마도']) expect(text).toContain(name);
    expect(text).toContain('관찰');
  });

  it('소이작도는 네 카드로 존재하고 끈 기능의 새 조작을 약속하지 않는다', () => {
    const all = rollbookSections(true, soijakFeatures({}));
    const last = all.find(s=>s.id === 'soijak-remaster')!;
    expect(last.id).toBe('soijak-remaster');
    expect(last.cards.map(c => c.id)).toEqual(['soijak-yard', 'soijak-tides', 'soijak-views', 'soijak-mail']);
    const copy = last.cards.map(c => c.body).join(' ');
    for (const phrase of ['같은 사다리', '정상 출항', '서로 다른 지점', '민서의 연필선', '실제 물때표', '항해록 전체 삭제']) expect(copy).toContain(phrase);
    const off = rollbookSections(true, soijakFeatures({ VITE_SOIJAK_EDITOR: '0', VITE_SOIJAK_MAIL: '0', VITE_SOIJAK_PROMENADE: '0', VITE_SOIJAK_MUSIC: '0' })).find(s=>s.id === 'soijak-remaster')!.cards.map(c => c.body).join(' ');
    expect(off).toContain('연결길은 현재 열리지 않아');
    expect(off).toContain('새 엽서 만들기는 현재 열려 있지');
    expect(off).toContain('새 답례 편지를 받는 기능은 현재 열려 있지');
    for (const action of ['책갈피를 고른 뒤 저장', '한 번 답례 편지가 옵니다', '음악은 소리 설정에 따라']) expect(off).not.toContain(action);
  });

  it('승봉도 산책로 롤백 시 열린 길을 약속하지 않는다',()=>{
    const on=rollbookSections(true,soijakFeatures({}),false,true,true).find(s=>s.id==='seungbong-remaster')!.cards.map(c=>c.body).join(' ');
    const off=rollbookSections(true,soijakFeatures({}),false,true,false).find(s=>s.id==='seungbong-remaster')!.cards.map(c=>c.body).join(' ');
    expect(on).toContain('729m 산책로가 열려');expect(off).toContain('장거리 산책로는 현재 닫혀');expect(off).not.toContain('729m');
  });

  it('모든 설명에 실제 WebP 삽화가 하나씩 있고 다른 그림 파일은 없다', () => {
    // 비활성 빌드의 소이작도와 문갑도 삽화까지 포함한다.
    const expected = [...rollbookSections(true, soijakFeatures({}), undefined, true).flatMap(section => section.cards), ...MUNGAP_ROLLBOOK_SECTION.cards].map(card => card.image).sort();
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
    expect(rollbookSections(true, soijakFeatures({}), false, true).flatMap(s=>s.cards).map(c=>c.body).join(' ')).toContain('현실의 통행 여부를 판단하는 데 쓰면 안 됩니다');
  });
});

describe('문갑도 롤북 검증 범위', () => {
  it('운영에서도 명시적인 선상 체험 주소만 연다', () => {
    expect(isMungapOptIn('?terrain=deokjeok&mungap=1', true)).toBe(true);
    expect(isMungapOptIn('?terrain=deokjeok&mungap=1')).toBe(true);
    expect(isDeokjeokTestEnabled('?terrain=deokjeok&mungap=1', true)).toBe(false);
    for (const query of ['', '?mungap=1', '?terrain=ijak&mungap=1', '?terrain=deokjeok&mungap=10']) {
      expect(isMungapOptIn(query, true)).toBe(false);
    }
    expect(isMungapOptIn('?terrain=deokjeok&mungap=1', false)).toBe(false);
  });

  it('문갑도 시험과 덕적도 시험 선석은 동시에 열리지 않는다', () => {
    expect(isDeokjeokTestEnabled('', true, true)).toBe(true);
    expect(isDeokjeokTestEnabled('?terrain=deokjeok&mungap=1', true, true)).toBe(false);
    expect(isDeokjeokTestEnabled('?terrain=ijak&mungap=1', true, true)).toBe(true);
    expect(isDeokjeokTestEnabled('?terrain=deokjeok&soya=1', true, true, true)).toBe(false);
    expect(isDeokjeokTestEnabled('?terrain=deokjeok&soya=1', true, true, false)).toBe(true);
    expect(isDeokjeokTestEnabled('?terrain=deokjeok&deokjeok=0', true, true)).toBe(false);
    expect(isDeokjeokTestEnabled('', false, true)).toBe(false);
  });

  it('기존 장 순서를 보존하고 선상 세 장, 검증된 육상판만 네 장을 제공한다', () => {
    const expected = ['mungap-first-pot','mungap-share-bud','mungap-return'];
    for (const options of [{}, {mungap:false}, {land:true}, {mungap:false,land:true}, {mungap:true}]) {
      const sections = getRollbookSections(options);
      expect(sections.slice(0,-1)).toEqual(ROLLBOOK_SECTIONS);
      expect(sections.at(-1)?.id).toBe('mungap-garden');
      expect(sections.at(-1)?.cards.map(card=>card.id)).toEqual(expected);
    }
    expect(getRollbookSections({mungap:true,land:true}).at(-1)?.cards).toEqual(MUNGAP_ROLLBOOK_SECTION.cards);
    for (const card of MUNGAP_ROLLBOOK_SECTION.cards) {
      expect(card.image).toBe(`${card.id}.webp`);
      expect(card.alt.trim().length).toBeGreaterThan(9);
      expect(card.body.trim().length).toBeGreaterThan(25);
      expect(card.title.trim()).not.toBe('');
    }
    expect(new Set([...ROLLBOOK_SECTIONS, MUNGAP_ROLLBOOK_SECTION].flatMap(s=>s.cards.map(c=>c.id))).size).toBe(ROLLBOOK_SECTIONS.flatMap(s=>s.cards).length + MUNGAP_ROLLBOOK_SECTION.cards.length);
  });
});

describe('항해 놀이 롤북의 기능 조합', () => {
  it('뱃길 안내는 활성화된 경우에만 기존 삽화에 한 단락 추가한다', () => {
    const base=getRollbookSections().flatMap(s=>s.cards);
    const enabled=getRollbookSections({seaway:true}).flatMap(s=>s.cards);
    expect(enabled.map(c=>c.image)).toEqual(base.map(c=>c.image));
    expect(base.find(c=>c.id==='local-map')!.body).not.toContain(SEAWAY_T.rollbook);
    expect(enabled.find(c=>c.id==='local-map')!.body).toContain(SEAWAY_T.rollbook);
  });
  it('안개 읽기 설명은 뱃길 활성화와 안개 제공 플래그에 함께 따르고 먹빛 안내도 보존한다', () => {
    const copy = (options: Parameters<typeof getRollbookSections>[0]) =>
      getRollbookSections(options).flatMap(s=>s.cards).find(c=>c.id==='local-map')!.body;
    expect(copy({seawayFog:true})).not.toContain(SEAWAY_T.fogRollbook);
    expect(copy({seaway:true})).not.toContain(SEAWAY_T.fogRollbook);
    const enabled=copy({seaway:true,seawayFog:true,seawayInk:true,undersea:{depth:true,look:true,pair:true}});
    expect(enabled).toContain(SEAWAY_T.fogRollbook);
    expect(enabled).toContain(SEAWAY_T.rollbook);
    expect(enabled).toContain(SEAWAY_T.inkRollbook);
    expect(enabled).toContain('깊이를 재세요');
  });
  it('물 밑 읽기와 뱃길 안내를 함께 켜면 두 안내가 모두 남는다', () => {
    const sections=getRollbookSections({seaway:true,undersea:{depth:true,look:true,pair:true}});
    const body=sections.flatMap(s=>s.cards).find(c=>c.id==='local-map')!.body;
    expect(body).toContain(SEAWAY_T.rollbook);
    expect(body).toContain('깊이를 재세요');
    expect(body).toContain('물 밑 보기');
  });
  it.each([0,1,2,3,4,5,6,7])('제공하는 조작만 기존 삽화에 안내한다 (조합 %i)', mode => {
    const sailing = {
      seamarkAvailable: !!(mode & 4), craftAvailable: !!(mode & 2),
      mooringAvailable: !!(mode & 1), residentsAvailable: true,
    };
    const cards = getRollbookSections({ sailing }).flatMap(s => s.cards);
    const original = getRollbookSections().flatMap(s => s.cards);
    const body = (id: string) => cards.find(c => c.id === id)!.body;
    expect(cards.map(c => c.image)).toEqual(original.map(c => c.image));
    for (const text of ['물표 보고 가기','나침반','내 자리 짚어 보기','맞춰 보기','들은 길','길 묻기']) {
      expect(body('local-map').includes(text)).toBe(sailing.seamarkAvailable);
    }
    expect(body('incheon-map').includes('내 자리 보기')).toBe(sailing.seamarkAvailable);
    for (const text of ['손으로 배 매기','그냥 두기','매듭 배우기','게임 속 매듭 놀이']) {
      expect(body('return-boat').includes(text)).toBe(sailing.mooringAvailable);
    }
    expect(body('return-boat')).toContain('같은 사다리');
    expect(body('discovery-stamps').includes('뱃사람 수첩')).toBe(sailing.craftAvailable);
    expect(original.map(c => c.body).join(' ')).not.toMatch(/길 묻기|뱃사람 수첩|손으로 배 매기/);
  });

  it('주민이 없으면 길 설명을 안내하고 주민에게 묻거나 매듭 배우는 일은 안내하지 않는다', () => {
    const sailing = { seamarkAvailable: true, craftAvailable: true, mooringAvailable: true, residentsAvailable: false };
    const text = getRollbookSections({ sailing }).flatMap(s => s.cards).map(c => c.body).join(' ');
    expect(text).toContain('[길 설명]');
    expect(text).not.toMatch(/길 묻기|들은 길|매듭 배우기/);
    expect(text).toContain('[손으로 배 매기]');
  });
});

describe('덕적군도 선상 통합 롤북', () => {
  const options = { enabled: true, meok: true, shore: true, pottery: true, cabin: true, music: true };
  it('통합판에서는 일곱 장을 제공하고 별도 시험장과 기존 일반판은 섞이지 않는다', () => {
    const all = getRollbookSections({ mungap: true, archipelago: options });
    const integrated = all.filter(s => s.id.startsWith('arch-'));
    expect(integrated.map(s => s.title)).toEqual([
      '두 산 사이의 물빛', '물이 그린 한 줄', '배 위의 옹기', '나를 알아보는 항구', '내 배의 네 서랍', '네 섬, 네 마디', '다리와 바닷길',
    ]);
    const cards = all.flatMap(s => s.cards);
    expect(new Set(cards.map(c => c.id)).size).toBe(cards.length);
    expect(all.some(s => s.id === 'deokjeok-travel' || s.id === 'deokjeok-life')).toBe(false);
    expect(cards.find(c => c.id === 'mungap-first-pot')?.body).toContain('배로 직접 항해');
    expect(cards.find(c => c.id === 'mungap-first-pot')?.body).not.toContain('[문갑도 선상 체험]');
    expect(getRollbookSections({archipelago: {...options, enabled: false}})).toEqual(getRollbookSections());
    expect(integrated.every(s => s.cards.length === (s.id==='arch-crossings'?2:1))).toBe(true);
    const east=cards.find(c=>c.id==='arch-east-tide')!;
    expect(east.body).toContain('갓섬·간뎃섬·물푸레섬');
    expect(east.body).toContain('세 구간 모두 보행 미개방');
    for (const c of integrated.flatMap(s => s.cards)) {
      expect(c.caption).toContain('참고 삽화');
      expect(c.alt).toContain('참고 그림');
      const data = readFileSync(resolve('public/rollbook', c.image));
      expect(data.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
  });
  it('켜진 해양 활동만 조작을 안내하며 교량과 바닷길은 독립적으로 닫혀 있다', () => {
    const sections = getRollbookSections({ archipelago: options });
    const body = (id: string) => sections.find(s => s.id === id)!.cards[0].body;
    expect(body('arch-meok')).toContain('[담은 그림 보기]');
    expect(body('arch-shore')).toContain('[이전 그림과 비교]');
    expect(body('arch-pot')).toContain('아래 띠');
    expect(body('arch-harbor')).toContain('[짝으로 남기기]');
    expect(body('arch-drawers')).toContain('[네 서랍]');
    expect(body('arch-music')).toContain('[귀항곡 듣기]');
    expect(body('arch-crossings')).toContain('수로 통과는 현재 열려 있지');
    expect(body('arch-crossings')).toContain('교량 보행로는 현재 열려 있지');
    expect(body('arch-crossings')).toContain('바닷길은 현재 열려 있지');
    const off = getRollbookSections({ archipelago: {enabled: true} }).filter(s => s.id.startsWith('arch-'));
    expect(off).toHaveLength(7);
    const text = off.map(s => s.cards[0].body).join(' ');
    for (const action of ['[담은 그림 보기]', '[이전 그림과 비교]', '아래 띠', '[짝으로 남기기]', '[네 서랍]', '[귀항곡 듣기]']) expect(text).not.toContain(action);
    for (const flags of [{bridgeNavigation:true}, {bridgeWalk:true}, {tidalWalk:true}]) {
      const crossing = getRollbookSections({archipelago:{enabled:true,...flags}}).find(s=>s.id==='arch-crossings')!.cards[0].body;
      expect(crossing.includes('수로 통과는 현재 열려 있지')).toBe(!('bridgeNavigation' in flags));
      expect(crossing.includes('교량 보행로는 현재 열려 있지')).toBe(!('bridgeWalk' in flags));
      expect(crossing.includes('바닷길은 현재 열려 있지')).toBe(!('tidalWalk' in flags));
    }
  });
});
