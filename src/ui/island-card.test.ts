import { describe, expect, it } from 'vitest';
import { CARD_IDS, EMPTY_TOUR, NOTES, PHOTO_CREDIT, REAL_DIFF, type CardId } from '../data/island-facts';
import { loadIslands, type IslandsFile } from '../data/islands';
import { aboutHtml, hasTourData } from './about';
import { cardHtml, cardTitle, CT } from './island-card';
import { TEXTS } from './texts';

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
    expect(mok).toContain(NOTES.tide);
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
