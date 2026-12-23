import { describe, expect, it } from 'vitest';
import { CARD_IDS, EMPTY_TOUR, NOTES, PHOTO_CREDIT, REAL_DIFF, tideNote, type CardId } from '../data/island-facts';
import { loadIslands, type IslandsFile } from '../data/islands';
import { loadPortal } from '../data/island-portal';
import { EMPTY_REGISTRY, type RegistryFile } from '../data/island-registry';
import { aboutHtml, hasTourData } from './about';
import { NO_INFO, cardHtml, cardTitle, CT, infoLines, soijakActivityHtml, type CardInfo } from './island-card';
import { TEXTS } from './texts';
import { soijakFeatures } from '../data/soijak-content';

const empty = (): IslandsFile => loadIslands();
/** 시험용으로 지어낸 자료(실제 관광공사 자료가 아님) */
const sample = (): IslandsFile => ({
  format: 'iiv-islands',
  version: 1,
  asOf: '2026년 12월',
  islands: {
    daeijak: {
      intro: ['시험용 소개 문장입니다.', '두 번째 시험 문장입니다.'],
      sights: [{ name: '시험 해수욕장', type: 12 }, { name: '시험 축제 <b>', type: 15 }],
      photo: { url: 'https://example.invalid/a.jpg', kogl: 1, title: '시험 "사진"' },
    },
    soijak: { intro: [], sights: [], photo: null },
    seungbong: { intro: [], sights: [], photo: null },
    'pul-deung': { intro: [], sights: [], photo: null },
    'mokseom-road': { intro: [], sights: [], photo: null },
  },
});

describe('섬 카드 본문', () => {
  it('자료가 비어 있어도 접근 등급, 비었다는 안내, 실제와 다름, 기준일 안내가 나온다', () => {
    for (const id of CARD_IDS) {
      const h = cardHtml(id, empty());
      expect(h).toContain(EMPTY_TOUR);
      expect(h).toContain(REAL_DIFF);
      expect(h).toContain(CT.noAsOf);
      expect(h).not.toContain('<img');
      expect(h).not.toContain('가볼 만한 곳');
    }
  });

  it('접근 등급: 세 섬은 ① 걷는 섬, 풀등과 목섬 바닷길은 ③ 물때에 걷는 곳', () => {
    for (const id of ['daeijak', 'soijak', 'seungbong'] as CardId[]) expect(cardHtml(id, empty())).toContain('① 걷는 섬');
    for (const id of ['pul-deung', 'mokseom-road'] as CardId[]) expect(cardHtml(id, empty())).toContain('③ 물때에 걷는 곳');
  });

  it('소이작도에만 창작 활동과 실제 저장 여부를 보여 주고 비활성 시 숨긴다', () => {
    expect(cardHtml('soijak', empty(), NO_INFO, { soijakExhibited: () => true, openSoijakGuide: () => {} })).toContain('그림대 전시: 내 작품이 있어요.');
    const h = cardHtml('soijak', empty(), NO_INFO, { soijakExhibited: () => false });
    expect(h).toContain('섬에서 할 일');
    expect(h).toContain('게임 속 창작 활동 · 실제 시설과 다릅니다.');
    expect(h).toContain('그림대 전시: 아직 내 작품이 없어요.');
    for (const id of CARD_IDS.filter(id => id !== 'soijak')) expect(cardHtml(id, empty())).not.toContain('섬에서 할 일');
    expect(soijakActivityHtml(soijakFeatures({ VITE_SOIJAK_REMASTER: '0' }), true, true)).toBe('');
    const partial = soijakActivityHtml(soijakFeatures({ VITE_SOIJAK_EDITOR: '0', VITE_SOIJAK_MAIL: '0', VITE_SOIJAK_PROMENADE: '0' }));
    expect(partial).not.toContain('엽서를 만들 수');
    expect(partial).not.toContain('우체통');
    expect(partial).toContain('전망대 연결길은 현재 닫혀');
  });

  it('안전·보호 문구: 풀등은 보호·물때·해경 요령 전부, 대이작도는 보호 문구, 목섬 바닷길은 물때·해경 요령', () => {
    const pul = cardHtml('pul-deung', empty());
    expect(pul).toContain(NOTES.protect);
    expect(pul).toContain(NOTES.tide);
    expect(pul).toContain(NOTES.coastTitle);
    for (const t of NOTES.coast) expect(pul).toContain(t);
    expect(pul).toContain(NOTES.coastFast);
    const dae = cardHtml('daeijak', empty());
    expect(dae).toContain(NOTES.protect);
    expect(dae).not.toContain(NOTES.coastTitle);
    const mok = cardHtml('mokseom-road', empty());
    expect(mok).not.toContain(NOTES.protect);
    expect(mok).toContain(tideNote('mokseom-road'));
    expect(mok).not.toContain('풀등은');
    expect(mok).toContain(NOTES.coastTitle);
    expect(cardHtml('soijak', empty())).not.toContain('callout');
  });

  it('자료가 있으면 소개, 볼거리, 사진과 출처 표시, 기준일이 나온다', () => {
    const h = cardHtml('daeijak', sample());
    expect(h).toContain('시험용 소개 문장입니다. 두 번째 시험 문장입니다.');
    expect(h).toContain('가볼 만한 곳');
    expect(h).toContain('시험 해수욕장');
    expect(h).toContain('관광지');
    expect(h).toContain('축제·행사');
    expect(h).toContain(`src="https://example.invalid/a.jpg"`);
    expect(h).toContain(PHOTO_CREDIT);
    expect(h).toContain('자료 기준일: 2026년 12월');
    expect(h).not.toContain(EMPTY_TOUR);
  });

  it('바깥에서 온 글은 HTML로 쓰기 전에 걸러 낸다', () => {
    const s = sample();
    s.islands.daeijak.intro = ['<img src=x onerror=alert(1)> 시험 문장입니다 정말로.'];
    s.islands.daeijak.photo = { url: 'https://example.invalid/a.jpg?x="onerror="a()', kogl: 1, title: '<script>x</script>' };
    const h = cardHtml('daeijak', s);
    expect(h).not.toContain('<script>');
    expect(h).not.toContain('<img src=x');
    expect(h).not.toContain('"onerror="');
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('제목은 카드 이름', () => {
    expect(cardTitle('mokseom-road')).toBe('목섬 바닷길');
    expect(CT.open('대이작도')).toContain('대이작도');
  });
});

describe('정보 화면', () => {
  it('비영리 고지, 실제와 다름, 개인정보, 글꼴 라이선스가 늘 있다', () => {
    const h = aboutHtml({ tideReal: false, tour: empty() });
    for (const t of [TEXTS.nonProfit, TEXTS.noSponsor, TEXTS.realDiff, TEXTS.model, TEXTS.privacy, TEXTS.fonts, TEXTS.islands, TEXTS.coast]) expect(h).toContain(t);
    expect(h).toContain('SIL Open Font License');
  });

  it('받지 않은 자료는 받은 것처럼 적지 않는다', () => {
    const h = aboutHtml({ tideReal: false, tour: empty() });
    expect(h).toContain(TEXTS.tideModel);
    expect(h).not.toContain('TideBED');
    expect(h).toContain(TEXTS.tourEmpty);
    expect(h).not.toContain('이용허락 범위 제한 없음');
  });

  it('받았으면 출처 문구와 기준일을 적는다', () => {
    const h = aboutHtml({ tideReal: true, tour: sample() });
    expect(h).toContain(TEXTS.tideReal);
    expect(h).not.toContain(TEXTS.tideModel);
    expect(h).toContain(TEXTS.tour);
    expect(h).toContain('자료 기준일: 2026년 12월');
    expect(h).not.toContain(TEXTS.tourEmpty);
  });

  it('관광 자료가 있는지 판단', () => {
    expect(hasTourData(empty())).toBe(false);
    expect(hasTourData(sample())).toBe(true);
  });

  it('고지 문구는 기관 로고나 후원처럼 보이는 표현을 쓰지 않는다', () => {
    const h = aboutHtml({ tideReal: true, tour: sample() });
    expect(h).not.toMatch(/후원사|공식 파트너|제공:|주최|주관/);
    expect(h).not.toContain('<img');
  });
});

/** 시험용 명부 두 줄(명부 CSV의 대이작도·목섬 행과 같은 모양) */
const reg = (): RegistryFile => ({
  format: 'iiv-island-registry',
  version: 1,
  asOf: '2026년 12월',
  islands: [
    { id: '287201019', name: '대이작도', people: '유인', sigungu: '옹진군', eupmyeon: null, mgmt: null, linked: '미연결', ferry: '운항', region: null, grade: 1, why: 'game', reviewed: false, hasPoint: true },
    { id: '인천-옹진-26-05', name: '목섬', people: '무인', sigungu: '옹진군', eupmyeon: '자월면', mgmt: '미지정', linked: null, ferry: null, region: null, grade: 3, why: 'game', reviewed: false, hasPoint: true },
  ],
});

describe('섬 카드의 섬 정보 칸', () => {
  const portal = loadPortal()!;

  it('명부 한 줄과 섬포털 사실 한 줄. 명부에 육지 연결이 있으면 연륙 여부는 겹쳐서 뺀다', () => {
    expect(infoLines('daeijak', reg().islands[0], portal.islands['287201019'])).toEqual(['유인도 · 육지 연결 미연결 · 여객선 운항', '면적 2.59㎢ · 인구 278명(2023년 4월 기준)']);
  });

  it('명부가 없으면 섬포털의 연륙 여부를 쓴다', () => {
    expect(infoLines('daeijak', null, portal.islands['287201019'])).toEqual(['면적 2.59㎢ · 인구 278명(2023년 4월 기준) · 비연륙']);
  });

  it('목섬 바닷길 카드는 목섬의 행을 이름과 함께 쓴다', () => {
    expect(infoLines('mokseom-road', reg().islands[1], null)).toEqual(['목섬: 무인도서 · 관리유형 미지정']);
  });

  it('승봉도는 면적 없이 인구와 연륙 여부만', () => {
    expect(infoLines('seungbong', null, portal.islands['287201021'])).toEqual(['인구 233명(2022년 4월 기준) · 비연륙']);
  });

  it('카드 본문: 섬 정보 칸과 출처 줄. 풀등과 정보가 없는 카드는 칸이 없다', () => {
    const info: CardInfo = { registry: reg(), portal };
    const h = cardHtml('daeijak', empty(), info);
    expect(h).toContain(`<h3>${CT.infoH}</h3>`);
    expect(h).toContain('면적 2.59㎢');
    expect(h).toContain(CT.registrySrc('2026년 12월'));
    expect(h).toContain(CT.portalSrc(portal.checked));
    expect(cardHtml('pul-deung', empty(), info)).not.toContain(CT.infoH);
    expect(cardHtml('daeijak', empty())).not.toContain(CT.infoH);
    expect(cardHtml('daeijak', empty(), NO_INFO)).not.toContain(CT.infoH);
    // 명부 없이 섬포털 사실만 있으면 명부 출처 줄은 없다
    const h2 = cardHtml('soijak', empty(), { registry: EMPTY_REGISTRY, portal });
    expect(h2).toContain('면적 1.41㎢');
    expect(h2).not.toContain('섬 목록:');
    expect(h2).toContain(CT.portalSrc(portal.checked));
  });

  it('명부의 글도 걸러서 쓴다', () => {
    const r = reg();
    r.islands[0].ferry = '<b>운항</b>';
    const h = cardHtml('daeijak', empty(), { registry: r, portal: null });
    expect(h).toContain('&lt;b&gt;운항&lt;/b&gt;');
    expect(h).not.toContain('<b>운항');
  });

  it('정보 화면: 섬포털 섬정보는 싣는 동안만, 섬 목록은 명부를 만든 뒤에만 적는다', () => {
    expect(aboutHtml({ tideReal: false, tour: empty() })).not.toContain(TEXTS.portal);
    const h = aboutHtml({ tideReal: false, tour: empty(), portal: true });
    expect(h).toContain(TEXTS.portal);
    expect(h).not.toContain(TEXTS.registry);
    expect(aboutHtml({ tideReal: false, tour: empty(), portal: true, registry: true })).toContain(TEXTS.registry);
    // 김포 섬의 자리 출처는 해도에 점이 있을 때만 적는다
    expect(h).not.toContain(TEXTS.gimpoPoint);
    expect(aboutHtml({ tideReal: false, tour: empty(), neighborPoints: true })).toContain(TEXTS.gimpoPoint);
  });
});
