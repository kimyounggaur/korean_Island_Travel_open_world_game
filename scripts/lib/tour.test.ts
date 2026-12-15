import { describe, expect, it } from 'vitest';
import { CARD_IDS } from '../../src/data/island-facts';
import { validateIslands } from '../../src/data/islands';
import { DEFAULT_BASE, DEFAULT_PARAMS, asOfText, buildIslandData, buildIslands, buildTourUrl, firstSentences, groupRaw, headerError, isKogl1, itemsOf, matchesCard, parseRawName, pickPhoto, rawName, selectForDetail, stripHtml, summarizeIslands, toHttps, type CardRaw, type RawFile, type TourItem } from './tour';
import { redact } from './env';

// 아래 자료는 시험용으로 지어낸 것이다(실제 관광공사 응답이 아님). 항목 이름은 TourAPI에서 흔히 쓰이는 이름을 본뜬 것이다.
const RULE = { field: 'cpyrhtDivCd', ok: 'Type1' };
const item = (o: Partial<TourItem> & { title: string }): TourItem => ({ contentid: '1', contenttypeid: '12', addr1: '인천광역시 옹진군 자월면 이작리', ...o });
const empty = (): CardRaw => ({ list: [], common: new Map(), images: new Map() });
const ok = (items: unknown) => ({ response: { header: { resultCode: '0000', resultMsg: 'OK' }, body: { items: { item: items }, numOfRows: 10, pageNo: 1, totalCount: 1 } } });

describe('응답 읽기', () => {
  it('항목이 하나면 객체, 여럿이면 배열, 없으면 빈 문자열로 온다', () => {
    expect(itemsOf(ok({ a: 1 }))).toEqual([{ a: 1 }]);
    expect(itemsOf(ok([{ a: 1 }, { a: 2 }]))).toHaveLength(2);
    expect(itemsOf({ response: { header: {}, body: { items: '' } } })).toEqual([]);
    expect(itemsOf(null)).toEqual([]);
  });

  it('머리의 결과 코드: 0000이면 통과, 아니면 문장을 돌려준다', () => {
    expect(headerError(ok([]))).toBeNull();
    expect(headerError({ response: { header: { resultCode: '30', resultMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } })).toContain('SERVICE_KEY');
    expect(headerError({})).toContain('header');
  });
});

describe('글 정리', () => {
  it('HTML 글자와 줄바꿈을 걷어 낸다', () => {
    expect(stripHtml('첫째<br />둘째 &amp; <b>셋째</b>&nbsp;끝')).toBe('첫째 둘째 & 셋째 끝');
  });

  it('소개는 앞 3문장까지, 너무 짧거나 긴 문장과 연-월-일이 든 문장은 건너뛴다', () => {
    const t = `인천 앞바다에 있는 섬입니다. 짧다. ${'가'.repeat(170)}. 2019-05-01에 문을 열었습니다. 썰물에는 모래톱이 드러납니다. 해변이 아름답습니다. 다섯째 문장입니다 정말로.`;
    expect(firstSentences(t)).toEqual(['인천 앞바다에 있는 섬입니다.', '썰물에는 모래톱이 드러납니다.', '해변이 아름답습니다.']);
    expect(firstSentences('')).toEqual([]);
  });

  it('http 주소는 https로, 그 밖의 주소는 버린다', () => {
    expect(toHttps('http://tong.visitkorea.or.kr/a.jpg')).toBe('https://tong.visitkorea.or.kr/a.jpg');
    expect(toHttps('https://x.org/a.jpg')).toBe('https://x.org/a.jpg');
    expect(toHttps('ftp://x/a.jpg')).toBeNull();
    expect(toHttps('a.jpg')).toBeNull();
    expect(toHttps('')).toBeNull();
  });
});

describe('사진: 공공누리 제1유형만', () => {
  it('제1유형을 뜻하는 값만 받는다', () => {
    for (const v of ['Type1', 'type1', 'Type 1', '1', 1, '제1유형', 'KOGL1']) expect(isKogl1(v)).toBe(true);
    for (const v of ['Type3', 'Type2', 'Type4', '3', '', null, undefined, 'Type11', 'Type0']) expect(isKogl1(v)).toBe(false);
  });

  it('제1유형 사진만 고른다(작은 사진 주소 우선, http는 https로)', () => {
    const imgs = [
      { cpyrhtDivCd: 'Type3', originimgurl: 'https://x.org/3.jpg', smallimageurl: 'https://x.org/3s.jpg' },
      { cpyrhtDivCd: 'Type1', originimgurl: 'http://x.org/1.jpg', smallimageurl: 'http://x.org/1s.jpg', imgname: '해변 <b>전경</b>' },
    ];
    expect(pickPhoto(imgs, RULE)).toEqual({ url: 'https://x.org/1s.jpg', kogl: 1, title: '해변 전경' });
  });

  it('유형 항목이 없거나 제1유형이 아니면 사진을 쓰지 않는다', () => {
    expect(pickPhoto([{ originimgurl: 'https://x.org/a.jpg' }], RULE)).toBeNull();
    expect(pickPhoto([{ cpyrhtDivCd: 'Type3', originimgurl: 'https://x.org/a.jpg' }], RULE)).toBeNull();
    expect(pickPhoto([{ other: 'Type1', originimgurl: 'https://x.org/a.jpg' }], RULE)).toBeNull();
    expect(pickPhoto([], RULE)).toBeNull();
    // 항목 이름을 바꿔 쓰는 경우(.env.local의 TOUR_PHOTO_TYPE_FIELD)
    expect(pickPhoto([{ kogl: 'Type1', originimgurl: 'https://x.org/a.jpg' }], { field: 'kogl', ok: 'Type1' })?.url).toBe('https://x.org/a.jpg');
  });
});

describe('카드별 정리', () => {
  it('섬과 관련 있는 항목: 이름이나 주소에 낱말, 주소가 있다면 인천', () => {
    expect(matchesCard(item({ title: '대이작도 해변' }), 'daeijak')).toBe(true);
    expect(matchesCard(item({ title: '풀등 체험' }), 'daeijak')).toBe(true);
    expect(matchesCard(item({ title: '해변', addr1: '인천광역시 옹진군 자월면 대이작도길 1' }), 'daeijak')).toBe(true);
    expect(matchesCard(item({ title: '대이작도 같은 이름', addr1: '충청남도 태안군' }), 'daeijak')).toBe(false);
    expect(matchesCard(item({ title: '소이작도 선착장' }), 'daeijak')).toBe(false);
    expect(matchesCard(item({ title: '승봉도 이일레해수욕장' }), 'seungbong')).toBe(true);
  });

  it('소개·볼거리·사진을 만든다. 볼거리는 5개까지, 대표 항목은 볼거리에서 뺀다', () => {
    const list: TourItem[] = [
      item({ contentid: '10', title: '대이작도', contenttypeid: '12' }),
      ...['큰풀안해수욕장', '작은풀안해수욕장', '송이산', '부아산', '계남 전망', '넷째 볼거리 여섯째'].map((t, i) =>
        item({ contentid: String(20 + i), title: t, contenttypeid: i === 1 ? '28' : '12', addr1: '인천광역시 옹진군 자월면 대이작도' }),
      ),
    ];
    const raw: CardRaw = {
      list,
      common: new Map([['10', { overview: '인천 옹진군에 속한 섬입니다.<br>썰물에는 풀등이 드러납니다. 해수욕장이 있습니다. 넷째 문장도 있습니다.' }]]),
      images: new Map([['10', [{ cpyrhtDivCd: 'Type3', originimgurl: 'https://x.org/no.jpg' }, { cpyrhtDivCd: 'Type1', smallimageurl: 'http://x.org/yes.jpg' }]]]),
    };
    const d = buildIslandData('daeijak', raw, RULE);
    expect(d.intro).toEqual(['인천 옹진군에 속한 섬입니다.', '썰물에는 풀등이 드러납니다.', '해수욕장이 있습니다.']);
    expect(d.sights.map((x) => x.name)).toEqual(['큰풀안해수욕장', '작은풀안해수욕장', '송이산', '부아산', '계남 전망']);
    expect(d.sights[1].type).toBe(28);
    expect(d.photo).toEqual({ url: 'https://x.org/yes.jpg', kogl: 1 });
  });

  it('숙박·음식점·쇼핑·여행코스 항목은 볼거리에 넣지 않는다', () => {
    const list = [32, 39, 38, 25].map((t, i) => item({ contentid: String(i), title: `대이작도 ${t}`, contenttypeid: String(t) }));
    const d = buildIslandData('daeijak', { ...empty(), list }, RULE);
    expect(d.sights).toEqual([]);
  });

  it('유형을 알 수 없는 사진뿐이면 사진은 비운다. 목록의 대표 사진도 유형이 확인돼야 쓴다', () => {
    const list = [item({ contentid: '1', title: '소이작도', firstimage: 'http://x.org/f.jpg' })];
    expect(buildIslandData('soijak', { ...empty(), list }, RULE).photo).toBeNull();
    const list2 = [item({ contentid: '1', title: '소이작도', firstimage: 'http://x.org/f.jpg', cpyrhtDivCd: 'Type1' })];
    expect(buildIslandData('soijak', { ...empty(), list: list2 }, RULE).photo?.url).toBe('https://x.org/f.jpg');
  });

  it('관련 항목이 없으면 빈 자료', () => {
    expect(buildIslandData('seungbong', empty(), RULE)).toEqual({ intro: [], sights: [], photo: null });
  });
});

describe('원문 묶기와 전체 정리', () => {
  const files = (): RawFile[] => [
    { kind: 'list', key: 'daeijak', sub: '대이작도', seq: 1, json: ok([{ contentid: 10, contenttypeid: 12, title: '대이작도', addr1: '인천광역시 옹진군' }]) },
    { kind: 'list', key: 'daeijak', sub: '대이작도', seq: 2, json: ok([{ contentid: 10, contenttypeid: 12, title: '대이작도', addr1: '인천광역시 옹진군' }, { contentid: 11, contenttypeid: 12, title: '풀등 전망', addr1: '인천광역시 옹진군' }]) },
    { kind: 'common', key: '10', seq: 3, json: ok({ contentid: '10', overview: '풀등이 유명한 섬입니다. 배를 타고 갑니다.' }) },
    { kind: 'image', key: '10', seq: 4, json: ok([{ cpyrhtDivCd: 'Type1', smallimageurl: 'https://x.org/a.jpg' }]) },
    { kind: 'list', key: 'soijak', sub: '소이작도', seq: 5, json: { response: { header: { resultCode: '30', resultMsg: '키 오류' } } } },
  ];

  it('같은 호출을 여러 번 받았으면 가장 나중 것만 쓰고, 오류 응답은 건너뛴다', () => {
    const g = groupRaw(files());
    expect(g.daeijak.list.map((x) => x.title)).toEqual(['대이작도', '풀등 전망']);
    expect(g.soijak.list).toEqual([]);
    expect(g.daeijak.common.get('10')?.overview).toContain('풀등');
  });

  it('전체를 정리하면 검사를 통과하고, 기준일은 연·월만이다', () => {
    const { file, errors } = buildIslands(files(), RULE, new Date(2026, 11, 20));
    expect(errors).toEqual([]);
    expect(file.asOf).toBe('2026년 12월');
    expect(file.islands.daeijak.intro).toEqual(['풀등이 유명한 섬입니다.', '배를 타고 갑니다.']);
    expect(file.islands.daeijak.sights).toEqual([{ name: '풀등 전망', type: 12 }]);
    expect(file.islands.daeijak.photo?.url).toBe('https://x.org/a.jpg');
    expect(validateIslands(file)).toEqual([]);
  });

  it('받은 것이 아무것도 없으면 기준일도 비운다', () => {
    const { file, errors } = buildIslands([], RULE, new Date(2026, 11, 20));
    expect(errors).toEqual([]);
    expect(file.asOf).toBeNull();
    for (const id of CARD_IDS) expect(file.islands[id]).toEqual({ intro: [], sights: [], photo: null });
  });

  it('기준일 글자', () => {
    expect(asOfText(new Date(2027, 0, 5))).toBe('2027년 1월');
  });
});

describe('받기 도우미', () => {
  it('요청 주소: 인증키는 Decoding 값을 그대로 쓰고, 이미 인코딩된 값이면 한 번 풀어서 쓴다', () => {
    const plain = buildTourUrl(DEFAULT_BASE, 'searchKeyword2', 'ab+c/d==', DEFAULT_PARAMS, { keyword: '대이작도' });
    const url = new URL(plain);
    expect(url.pathname).toBe('/B551011/KorService2/searchKeyword2');
    expect(url.searchParams.get('serviceKey')).toBe('ab+c/d==');
    expect(url.searchParams.get('keyword')).toBe('대이작도');
    expect(url.searchParams.get('_type')).toBe('json');
    expect(url.searchParams.get('MobileOS')).toBe('ETC');
    const enc = new URL(buildTourUrl(`${DEFAULT_BASE}/`, 'detailImage2', 'ab%2Bc%2Fd%3D%3D', 'MobileOS=ETC', { contentId: 123, imageYN: 'Y' }));
    expect(enc.searchParams.get('serviceKey')).toBe('ab+c/d==');
    expect(enc.pathname).toBe('/B551011/KorService2/detailImage2');
    expect(enc.searchParams.get('contentId')).toBe('123');
  });

  it('기록에 찍을 주소에서는 인증키를 가린다', () => {
    const u = buildTourUrl(DEFAULT_BASE, 'searchKeyword2', 'SECRETKEY123', DEFAULT_PARAMS);
    expect(redact(u)).not.toContain('SECRETKEY123');
    expect(redact(u)).toContain('serviceKey=***');
  });

  it('저장 파일 이름을 만들고 다시 읽는다', () => {
    const a = { kind: 'list' as const, key: 'daeijak', sub: '대이작도', seq: 1734310000000 };
    expect(rawName(a)).toBe('list__daeijak__대이작도__1734310000000.json');
    expect(parseRawName(rawName(a))).toEqual(a);
    const b = { kind: 'common' as const, key: '2765000', seq: 5 };
    expect(rawName(b)).toBe('common__2765000____5.json');
    expect(parseRawName(rawName(b))).toEqual(b);
    const c = { kind: 'list' as const, key: 'mokseom-road', sub: '목섬', seq: 9 };
    expect(parseRawName(rawName(c))).toEqual(c);
    expect(parseRawName('readme.txt')).toBeNull();
  });

  it('더 받을 항목은 이름이 같은 것을 앞에, 카드마다 3개까지', () => {
    const list = ['큰풀안해수욕장', '대이작도', '송이산', '부아산'].map((t, i) => item({ contentid: String(i), title: t, addr1: '인천광역시 옹진군 자월면 대이작도' }));
    expect(selectForDetail(list, 'daeijak').map((x) => x.title)).toEqual(['대이작도', '큰풀안해수욕장', '송이산']);
    expect(selectForDetail([item({ title: '대이작도 숙소', contenttypeid: '32' })], 'daeijak')).toEqual([]);
  });

  it('요약 줄: 어느 카드에 무엇이 붙었는지', () => {
    const { file } = buildIslands([], RULE, new Date(2026, 11, 1));
    file.islands.daeijak = { intro: ['한 문장입니다 정말로.'], sights: [{ name: '큰풀안해수욕장', type: 12 }], photo: null };
    const lines = summarizeIslands(file);
    expect(lines).toHaveLength(CARD_IDS.length);
    expect(lines[0]).toContain('큰풀안해수욕장');
    expect(lines[0]).toContain('사진 없음');
    expect(lines[1]).toContain('볼거리 0곳');
  });
});
